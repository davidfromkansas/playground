#!/usr/bin/env python3
"""Snowglobe video: turn a walk-around video into a trained 3D Gaussian splat.

usage: video.py VIDEO [-o OUT_DIR] [--frames 200] [--iters N] [--matcher sequential|exhaustive]

Pipeline
  1. frames   ffmpeg pulls ~3x the wanted number of candidate frames, then keeps the sharpest
              frame in each slice of the timeline (variance of the Laplacian) and drops blurry ones.
  2. poses    pycolmap: SIFT features, sequential (or exhaustive) matching, incremental mapping,
              then undistortion to a PINHOLE camera.
  3. train    msplat (Metal) on Apple Silicon, gsplat when CUDA is present.
  4. export   OUT_DIR/scene.ply, a standard 3DGS PLY (positions, SH, opacity, scale, rotation).

If poses or training can't run, it falls back to the single-photo pipeline (splat.py) on the
sharpest frame, so a video always produces something.
"""
import argparse, json, os, platform, shutil, subprocess, sys, time
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
VIDEO_EXTS = {".mov", ".mp4", ".m4v", ".avi", ".mkv", ".webm", ".mts", ".m2ts", ".3gp", ".hevc"}
TIMES = {}


def log(*a):
    print("[video]", *a, file=sys.stderr, flush=True)


class stage:
    def __init__(self, name):
        self.name = name

    def __enter__(self):
        self.t = time.time()
        log(f"{self.name} ...")

    def __exit__(self, *exc):
        TIMES[self.name] = TIMES.get(self.name, 0.0) + time.time() - self.t


def ram_gb():
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    except (ValueError, OSError, AttributeError):
        return 8.0


def backend():
    """msplat on Apple Silicon, gsplat on CUDA, else None (-> single-photo fallback)."""
    if sys.platform == "darwin" and platform.machine() == "arm64":
        try:
            import msplat  # noqa: F401
            return "msplat"
        except ImportError:
            log("msplat not installed (pip install msplat)")
    try:
        import torch
        if torch.cuda.is_available():
            import gsplat  # noqa: F401
            return "gsplat"
    except ImportError:
        pass
    return None


def default_iters(be):
    if be == "gsplat":
        return 30000
    if be == "msplat":
        return 30000 if ram_gb() >= 64 else 15000 if ram_gb() >= 24 else 7000
    return 7000


# ---------------------------------------------------------------- 1. frames
def probe(video):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets",
                          "-show_entries", "stream=nb_read_packets,avg_frame_rate:format=duration",
                          "-of", "json", str(video)], capture_output=True, text=True, check=True)
    j = json.loads(out.stdout)
    dur = float(j["format"]["duration"])
    num, den = j["streams"][0]["avg_frame_rate"].split("/")
    fps = float(num) / max(float(den), 1)
    return dur, fps


def sharpness(path):
    im = Image.open(path).convert("L")
    g = np.asarray(im.resize((480, max(2, round(480 * im.height / im.width)))), np.float32)
    lap = g[1:-1, 1:-1] * 4 - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]
    return float(lap.var())


def extract_frames(video, work, want, max_side):
    """Candidates at ~3x the wanted rate, then the sharpest per timeline slice."""
    cand = work / "candidates"; imgs = work / "frames"
    for d in (cand, imgs):
        shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True)
    dur, fps = probe(video)
    rate = min(fps, max(1.0, 3 * want / max(dur, 1e-3)))
    # tone-map HDR (iPhone HLG/Dolby Vision) to SDR when the ffmpeg build can; plain scale otherwise
    scale = f"scale='if(gt(iw,ih),min({max_side},iw),-2)':'if(gt(iw,ih),-2,min({max_side},ih))':flags=lanczos"
    hdr = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,"
    for vf in (hdr + f"fps={rate},{scale}", f"fps={rate},{scale}"):
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf", vf, "-q:v", "2",
                            str(cand / "c%05d.jpg")], capture_output=True, text=True)
        if r.returncode == 0 and any(cand.iterdir()):
            break
        for f in cand.iterdir():
            f.unlink()
    files = sorted(cand.glob("*.jpg"))
    if not files:
        raise RuntimeError("ffmpeg could not decode any frames: " + r.stderr[-400:])
    s = np.array([sharpness(f) for f in files])
    bins = np.array_split(np.arange(len(files)), min(want, len(files)))
    keep = [b[np.argmax(s[b])] for b in bins if len(b)]
    floor = 0.35 * np.median(s[keep])  # motion-blurred frames hurt SfM and training
    keep = [i for i in keep if s[i] >= floor]
    for n, i in enumerate(keep):
        shutil.move(str(files[i]), imgs / f"{n:05d}.jpg")
    shutil.rmtree(cand, ignore_errors=True)
    best = imgs / f"{int(np.argmax(s[keep])):05d}.jpg"
    log(f"{dur:.1f}s video @ {fps:.0f} fps -> {len(files)} candidates -> {len(keep)} sharp frames")
    return imgs, best


# ---------------------------------------------------------------- 2. poses
def solve_poses(imgs, work, matcher):
    import pycolmap
    db = work / "database.db"; sparse = work / "sparse"; dense = work / "colmap"
    for p in (db,):
        p.unlink(missing_ok=True)
    shutil.rmtree(sparse, ignore_errors=True); shutil.rmtree(dense, ignore_errors=True)
    sparse.mkdir(parents=True)
    ext = pycolmap.FeatureExtractionOptions()
    ext.sift.max_num_features = 8192
    reader = pycolmap.ImageReaderOptions(); reader.camera_model = "OPENCV"
    pycolmap.extract_features(db, imgs, camera_mode=pycolmap.CameraMode.SINGLE, reader_options=reader, extraction_options=ext)
    n = len(list(imgs.iterdir()))
    if matcher == "exhaustive" or (matcher == "auto" and n <= 120):
        pycolmap.match_exhaustive(db)
    else:
        pairing = pycolmap.SequentialPairingOptions(); pairing.overlap = 30; pairing.quadratic_overlap = True
        pycolmap.match_sequential(db, pairing_options=pairing)
    # global SfM (GLOMAP-style) first: 1.6x faster than incremental on a 150-frame clip, same
    # registration. When it leaves frames out, also run incremental and keep whichever connects more.
    cands = []
    if hasattr(pycolmap, "global_mapping"):
        try:
            g = sparse / "global"; g.mkdir()
            cands += [(g / str(k), r) for k, r in pycolmap.global_mapping(db, imgs, g).items()]
        except Exception as e:
            log(f"global mapping failed ({type(e).__name__}); trying incremental")
    if not cands or max(r.num_reg_images() for _, r in cands) < 0.7 * n:
        i = sparse / "incremental"; i.mkdir()
        cands += [(i / str(k), r) for k, r in pycolmap.incremental_mapping(db, imgs, i).items()]
    if not cands:
        raise RuntimeError("COLMAP could not register the frames (too little texture or motion?)")
    model_dir, rec = max(cands, key=lambda c: c[1].num_reg_images())
    log(f"registered {rec.num_reg_images()}/{n} frames, {rec.num_points3D()} points "
        f"({model_dir.parent.name}, largest of {len(cands)} models)")
    # a long walk-through (several rooms, lens switches) may only connect in parts: train the
    # largest connected part rather than giving up on the video
    if rec.num_reg_images() < max(20, 0.25 * n):
        raise RuntimeError(f"only {rec.num_reg_images()} of {n} frames got a pose")
    if rec.num_reg_images() < 0.7 * n:
        log(f"note: only {rec.num_reg_images()}/{n} frames connect into one scene; training that part")
    pycolmap.undistort_images(dense, model_dir, imgs, output_type="COLMAP")
    # trainers look for sparse/0
    s0 = dense / "sparse" / "0"; s0.mkdir(parents=True, exist_ok=True)
    for f in list((dense / "sparse").glob("*.bin")):
        shutil.move(str(f), s0 / f.name)
    return dense, rec.num_reg_images(), rec.num_points3D()


# ---------------------------------------------------------------- 3. train
def train_msplat(dataset_dir, out_ply, iters):
    import msplat
    ds = msplat.load_dataset(str(dataset_dir))
    cfg = msplat.TrainingConfig(iterations=iters, num_downscales=2 if iters > 7000 else 1,
                                resolution_schedule=min(3000, iters // 4), bg_color=[0.0, 0.0, 0.0],
                                output=str(out_ply))
    tr = msplat.GaussianTrainer(ds, cfg)
    t0 = time.time()

    def cb(s):
        log(f"  step {s.iteration}/{iters}  {s.splat_count:,} gaussians  {s.ms_per_step:.0f} ms/step  ({time.time() - t0:.0f}s)")
    tr.train(cb, callback_every=max(500, iters // 20))
    tr.export_ply(str(out_ply))
    # msplat recentres/rescales the scene: take the poses in its frame (OpenGL -> OpenCV axes)
    flip = np.diag([1.0, -1.0, -1.0, 1.0])
    write_cameras(out_ply.with_name("cameras.json"), dataset_dir,
                  [(np.asarray(ds.camera_pose(i), np.float64) @ flip).tolist() for i in range(ds.num_train)])
    return tr.splat_count


def write_cameras(path, dataset_dir, c2w):
    import pycolmap
    rec = pycolmap.Reconstruction(str(dataset_dir / "sparse" / "0"))
    cam = next(iter(rec.cameras.values()))
    intr = dict(f=float(cam.params[0]), w=int(cam.width), h=int(cam.height))
    path.write_text(json.dumps(dict(c2w=c2w, intrinsics=intr)))


def train_gsplat(dataset_dir, out_ply, iters):
    """Compact gsplat trainer (CUDA). Mirrors gsplat's simple_trainer defaults."""
    import torch, pycolmap, torch.nn.functional as F
    from gsplat import rasterization
    from gsplat.strategy import DefaultStrategy
    dev = "cuda"
    rec = pycolmap.Reconstruction(str(dataset_dir / "sparse" / "0"))
    cams = []
    for im in rec.images.values():
        cam = rec.cameras[im.camera_id]
        fx, fy, cx, cy = cam.params[:4] if len(cam.params) >= 4 else (cam.params[0], cam.params[0], cam.params[1], cam.params[2])
        w2c = np.eye(4); w2c[:3] = im.cam_from_world().matrix()
        rgb = torch.from_numpy(np.asarray(Image.open(dataset_dir / "images" / im.name).convert("RGB"), np.float32) / 255)
        K = torch.tensor([[fx, 0, cx], [0, fy, cy], [0, 0, 1]], dtype=torch.float32)
        cams.append((torch.tensor(w2c, dtype=torch.float32), K, rgb))
    pts = np.array([p.xyz for p in rec.points3D.values()], np.float32)
    col = np.array([p.color for p in rec.points3D.values()], np.float32) / 255
    N = len(pts)
    d = torch.cdist(torch.from_numpy(pts[: min(N, 20000)]), torch.from_numpy(pts)).topk(4, largest=False).values[:, 1:].mean(1)
    scale0 = torch.log(torch.full((N,), float(d.median()))).clamp(max=0)
    sh = torch.zeros(N, 16, 3); sh[:, 0] = torch.from_numpy((col - 0.5) / 0.28209479177387814)
    scene_scale = float(np.linalg.norm(pts - pts.mean(0), axis=1).mean())
    params = torch.nn.ParameterDict({
        "means": torch.nn.Parameter(torch.from_numpy(pts)),
        "scales": torch.nn.Parameter(scale0[:, None].repeat(1, 3)),
        "quats": torch.nn.Parameter(torch.tensor([[1.0, 0, 0, 0]]).repeat(N, 1)),
        "opacities": torch.nn.Parameter(torch.logit(torch.full((N,), 0.1))),
        "sh0": torch.nn.Parameter(sh[:, :1].clone()),
        "shN": torch.nn.Parameter(sh[:, 1:].clone()),
    }).to(dev)
    lrs = dict(means=1.6e-4 * scene_scale, scales=5e-3, quats=1e-3, opacities=5e-2, sh0=2.5e-3, shN=2.5e-3 / 20)
    opts = {k: torch.optim.Adam([{"params": params[k], "lr": lr, "name": k}], eps=1e-15) for k, lr in lrs.items()}
    strategy = DefaultStrategy(refine_stop_iter=min(15000, iters // 2))
    strategy.check_sanity(params, opts)
    state = strategy.initialize_state(scene_scale=scene_scale)
    sched = torch.optim.lr_scheduler.ExponentialLR(opts["means"], 0.01 ** (1 / iters))
    for step in range(iters):
        w2c, K, gt = cams[np.random.randint(len(cams))]
        H, W = gt.shape[:2]
        colors = torch.cat([params["sh0"], params["shN"]], 1)
        img, alpha, info = rasterization(params["means"], F.normalize(params["quats"], dim=-1), torch.exp(params["scales"]),
                                         torch.sigmoid(params["opacities"]), colors, w2c[None].to(dev), K[None].to(dev), W, H,
                                         sh_degree=min(3, step // 1000))
        strategy.step_pre_backward(params, opts, state, step, info)
        loss = 0.8 * (img[0] - gt.to(dev)).abs().mean()
        try:
            from fused_ssim import fused_ssim
            loss = loss + 0.2 * (1 - fused_ssim(img[0].permute(2, 0, 1)[None], gt.to(dev).permute(2, 0, 1)[None]))
        except ImportError:
            pass
        loss.backward()
        for o in opts.values():
            o.step(); o.zero_grad(set_to_none=True)
        sched.step()
        strategy.step_post_backward(params, opts, state, step, info)
        if step % 1000 == 0:
            log(f"  step {step}/{iters}  {len(params['means']):,} gaussians  loss {loss.item():.4f}")
    write_cameras(out_ply.with_name("cameras.json"), dataset_dir,
                  [np.linalg.inv(np.vstack([im.cam_from_world().matrix(), [0, 0, 0, 1]])).tolist()
                   for im in sorted(rec.images.values(), key=lambda i: i.name)])
    p = {k: v.detach().cpu().numpy() for k, v in params.items()}
    n = len(p["means"])
    data = np.concatenate([p["means"], np.zeros_like(p["means"]), p["sh0"].reshape(n, -1),
                           p["shN"].transpose(0, 2, 1).reshape(n, -1), p["opacities"][:, None], p["scales"], p["quats"]], 1).astype(np.float32)
    names = ["x", "y", "z", "nx", "ny", "nz"] + [f"f_dc_{i}" for i in range(3)] + [f"f_rest_{i}" for i in range(45)] + \
            ["opacity", "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"]
    with open(out_ply, "wb") as fh:
        fh.write(f"ply\nformat binary_little_endian 1.0\nelement vertex {n}\n".encode())
        fh.write("".join(f"property float {k}\n" for k in names).encode() + b"end_header\n")
        fh.write(data.tobytes())
    return n


def ply_count(path):
    with open(path, "rb") as fh:
        for line in fh:
            if line.startswith(b"element vertex"):
                return int(line.split()[-1])
            if line.startswith(b"end_header"):
                break
    return 0


# ---------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("-o", "--out", help="output folder (default: <video>-splat next to the video)")
    ap.add_argument("--frames", type=int, default=200, help="frames to keep for poses + training (150-300)")
    ap.add_argument("--max-side", type=int, default=1600, help="downscale frames to this long side")
    ap.add_argument("--iters", type=int, help="training iterations (auto from hardware: 7k-30k)")
    ap.add_argument("--matcher", choices=["auto", "sequential", "exhaustive"], default="auto")
    ap.add_argument("--keep-work", action="store_true", help="keep frames and COLMAP files in OUT/work")
    a = ap.parse_args(argv)

    t0 = time.time()
    src = Path(a.video).expanduser().resolve()
    out = Path(a.out).expanduser().resolve() if a.out else src.with_name(src.stem + "-splat")
    work = out / "work"
    work.mkdir(parents=True, exist_ok=True)
    be = backend()
    iters = a.iters or default_iters(be)
    log(f"trainer: {be or 'none (single-photo fallback)'}, {iters} iterations")

    with stage("frames"):
        imgs, best = extract_frames(src, work, a.frames, a.max_side)
    ply = out / "scene.ply"
    report = dict(video=str(src), trainer=be, iterations=iters, frames=len(list(imgs.iterdir())))
    try:
        if be is None:
            raise RuntimeError("no splat trainer for this machine (needs Apple Silicon + msplat, or CUDA + gsplat)")
        with stage("poses"):
            dataset, nreg, npts = solve_poses(imgs, work, a.matcher)
        report.update(registered=nreg, sfm_points=npts)
        with stage("train"):
            n = (train_msplat if be == "msplat" else train_gsplat)(dataset, ply, iters)
        report["gaussians"] = n or ply_count(ply)
        with stage("viewer"):
            import plyscene
            cj = json.loads((out / "cameras.json").read_text())
            plyscene.write_viewer(out / "index.html", plyscene.build_scene(ply, cj["c2w"], cj["intrinsics"], src.stem))
    except Exception as e:
        log(f"multi-view reconstruction failed: {e}")
        log(f"falling back to the single-photo pipeline on the sharpest frame ({best.name})")
        report["fallback"] = str(e)
        keep = work / "best.jpg"; shutil.copy(best, keep)
        # separate process: torch and pycolmap each bring their own OpenMP runtime
        with stage("single-photo"):
            subprocess.run([sys.executable, str(HERE / "splat.py"), str(keep), "-o", str(out)], check=True)
        report["gaussians"] = ply_count(ply)
    report["stages"] = {k: round(v, 1) for k, v in TIMES.items()}
    report["total_s"] = round(time.time() - t0, 1)
    (out / "report.json").write_text(json.dumps(report, indent=2))
    if not a.keep_work:
        shutil.rmtree(work, ignore_errors=True)
    log("stage times: " + ", ".join(f"{k} {v:.0f}s" for k, v in TIMES.items()))
    log(f"{report.get('gaussians', 0):,} gaussians -> {ply}  (done in {time.time() - t0:.0f}s)")
    print(out / "index.html")


if __name__ == "__main__":
    main()
