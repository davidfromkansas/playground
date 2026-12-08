#!/usr/bin/env python3
"""Snowglobe: turn one photo into a navigable 3D Gaussian splat.

usage: splat.py IMAGE [-o OUT_DIR] [--model vitl|vitb|vits] [--res 1400]
       splat.py VIDEO [-o OUT_DIR] [--frames 200] [--iters N]   (handed to video.py)

Writes OUT_DIR/index.html (self-contained viewer) and OUT_DIR/scene.ply
(standard 3D Gaussian Splatting PLY).
"""
import argparse, base64, io, json, os, sys, time, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
MODEL_URLS = {
    "depth_vits": "https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits_dynamic.onnx",
    "depth_vitb": "https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vitb_dynamic.onnx",
    "depth_vitl": "https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vitl_dynamic.onnx",
    "lama": "https://github.com/Sanster/models/releases/download/add_big_lama/big-lama.pt",
    "esrgan": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth",
}
VIDEO_EXTS = {".mov", ".mp4", ".m4v", ".avi", ".mkv", ".webm", ".mts", ".m2ts", ".3gp", ".hevc"}
CACHE = Path(os.environ.get("SNOWGLOBE_CACHE", Path.home() / ".cache" / "snowglobe"))


def log(*a):
    print("[splat]", *a, file=sys.stderr, flush=True)


TIMES = {}


class stage:
    """with stage("depth"): ...  -- accumulates wall time per pipeline stage."""

    def __init__(self, name):
        self.name = name

    def __enter__(self):
        self.t = time.time()

    def __exit__(self, *exc):
        TIMES[self.name] = TIMES.get(self.name, 0.0) + time.time() - self.t


# ---------------------------------------------------------------- depth
def fetch(key):
    url = MODEL_URLS[key]
    p = CACHE / url.rsplit("/", 1)[1]
    if not p.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        log(f"downloading {p.name} (one time) ...")
        tmp = p.with_suffix(".part")
        urllib.request.urlretrieve(url, tmp)
        tmp.rename(p)
    return p


def torch_device():
    try:
        import torch
    except ImportError:
        return None
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def ram_gb():
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    except (ValueError, OSError, AttributeError):
        return 8.0


# Quality tiers: the stronger the machine, the bigger the models and the denser the splat.
TIERS = {
    "max":    dict(model="vitl", res=1800, depth_res=1274, ai_res=1536, esrgan=True),
    "high":   dict(model="vitl", res=1500, depth_res=1008, ai_res=1024, esrgan=True),
    "medium": dict(model="vitb", res=1200, depth_res=770, ai_res=768, esrgan=True),
    "low":    dict(model="vits", res=900, depth_res=518, ai_res=512, esrgan=False),
}


def pick_tier(device):
    ram = ram_gb()
    if device in ("cuda", "mps") and ram >= 24:
        return "max"
    if ram >= 14:
        return "high"
    if ram >= 7:
        return "medium"
    return "low"


def run_depth(sess, im, width):
    w = int(round(width / 14)) * 14
    h = int(round(w * im.height / im.width / 14)) * 14
    x = np.asarray(im.resize((w, h), Image.BICUBIC), np.float32) / 255
    x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    x = x.transpose(2, 0, 1)[None].astype(np.float32)
    d = sess.run(None, {"image": x})[0][0]
    d2 = sess.run(None, {"image": x[..., ::-1].copy()})[0][0][:, ::-1]  # flip TTA
    return (d + d2) / 2


HF_DEPTH = {"vits": "depth-anything/Depth-Anything-V2-Small-hf",
            "vitb": "depth-anything/Depth-Anything-V2-Base-hf",
            "vitl": "depth-anything/Depth-Anything-V2-Large-hf"}


def depth_torch(im, model, width, device):
    """Depth Anything V2 in PyTorch on the GPU (Apple MPS / CUDA). Same weights as the ONNX
    export; on Apple Silicon this is ~18x faster than onnxruntime-CPU and uses ~1 GB instead of
    ~11 GB. (onnxruntime's CoreML provider gets the process killed for out-of-memory on vitl.)"""
    import torch
    from transformers import AutoModelForDepthEstimation
    from transformers.utils import logging as hf_logging
    hf_logging.set_verbosity_error()
    dtype = torch.float16  # fp16 vs fp32: 0.02% mean disparity difference, 4x faster on MPS
    net = AutoModelForDepthEstimation.from_pretrained(HF_DEPTH[model]).eval().to(device, dtype)
    w = int(round(width / 14)) * 14
    h = int(round(w * im.height / im.width / 14)) * 14
    x = np.asarray(im.resize((w, h), Image.BICUBIC), np.float32) / 255
    x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    x = torch.from_numpy(x.transpose(2, 0, 1)[None].astype(np.float32))
    with torch.no_grad():
        d = net(pixel_values=torch.cat([x, x.flip(-1)]).to(device, dtype)).predicted_depth.float()  # flip TTA
    return ((d[0] + d[1].flip(-1)) / 2).cpu().numpy()


def depth_onnx(im, model, width):
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    path = str(fetch("depth_" + model))
    avail = ort.get_available_providers()
    # CoreML is left out on purpose: on the vitl graph it runs the machine out of memory and the
    # process is SIGKILLed (no exception to fall back from). Apple Silicon uses depth_torch instead.
    accel = [p for p in ("CUDAExecutionProvider", "DmlExecutionProvider") if p in avail]
    for providers in ([accel[0], "CPUExecutionProvider"], ["CPUExecutionProvider"]) if accel else (["CPUExecutionProvider"],):
        try:
            sess = ort.InferenceSession(path, opts, providers=providers)
            return run_depth(sess, im, width)
        except Exception as e:  # accelerator can't run this graph -> CPU
            log(f"{providers[0]} failed ({type(e).__name__}), falling back to CPU")
    raise RuntimeError("depth estimation failed")


def estimate_disparity(im, model, width, device=None):
    d = None
    if device in ("mps", "cuda"):
        try:
            d = depth_torch(im, model, width, device)
        except ImportError:
            log("transformers not installed: depth on onnxruntime instead")
        except Exception as e:
            log(f"depth on {device} failed ({type(e).__name__}: {e}); using onnxruntime")
    if d is None:
        d = depth_onnx(im, model, width)
    d = np.maximum(d, 0)
    return d / max(d.max(), 1e-6)


# ---------------------------------------------------------------- AI fill-in and sharpening
class Inpainter:
    """LaMa: fills masked regions with plausible content (hidden surfaces, border outpainting)."""

    def __init__(self, device, max_side):
        import torch
        self.torch = torch
        self.device = device
        self.max_side = max_side
        self.net = torch.jit.load(str(fetch("lama")), map_location="cpu").eval()
        try:
            self.net = self.net.to(device)
        except Exception:
            self.device = "cpu"

    def __call__(self, rgb, mask):
        """rgb HxWx3 float 0..1, mask HxW bool (True = fill). Returns filled rgb."""
        if not mask.any():
            return rgb
        torch = self.torch
        H, W = mask.shape
        s = min(1.0, self.max_side / max(H, W))
        w8, h8 = int(np.ceil(W * s / 8) * 8), int(np.ceil(H * s / 8) * 8)
        small = np.asarray(Image.fromarray((rgb * 255).astype(np.uint8)).resize((w8, h8), Image.BICUBIC), np.float32) / 255
        m = np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).resize((w8, h8), Image.BILINEAR)) > 0
        x = torch.from_numpy(small).permute(2, 0, 1)[None]
        mm = torch.from_numpy(m.astype(np.float32))[None, None]
        out = None
        t = time.time()
        for dev in ([self.device, "cpu"] if self.device != "cpu" else ["cpu"]):
            try:
                with torch.no_grad():
                    out = self.net.to(dev)(x.to(dev), mm.to(dev))[0].permute(1, 2, 0).float().cpu().numpy()
                break
            except Exception as e:
                log(f"inpaint on {dev} failed ({type(e).__name__}), retrying on CPU")
        TIMES["inpaint"] = TIMES.get("inpaint", 0.0) + time.time() - t
        big = np.asarray(Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
        return np.where(mask[..., None], big, rgb)


def ai_upscale(im, device, target):
    """Real-ESRGAN x4 when the photo is smaller than the splat grid."""
    if max(im.size) * 1.2 >= target:
        return im
    sys.path.insert(0, str(HERE))
    import esrgan
    try:
        net = esrgan.load(fetch("esrgan"), device)
        half = device in ("mps", "cuda")  # fp16 on GPU: same PSNR vs the CPU result, ~2x faster
        out = esrgan.upscale(net, np.asarray(im, np.float32) / 255, device, tile=512 if half else 256, half=half)
    except Exception as e:
        log(f"upscale on {device} failed ({type(e).__name__}); using CPU")
        net = esrgan.load(fetch("esrgan"), "cpu")
        out = esrgan.upscale(net, np.asarray(im, np.float32) / 255, "cpu")
    return Image.fromarray((out * 255).round().astype(np.uint8))


# ---------------------------------------------------------------- calibration
def _normals(P):
    du = np.zeros_like(P); dv = np.zeros_like(P)
    du[:, 1:-1] = P[:, 2:] - P[:, :-2]
    dv[1:-1] = P[2:] - P[:-2]
    n = np.cross(du, dv)
    return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12)


def _manhattan_score(d, fov, b):
    H, W = d.shape
    f = (W / 2) / np.tan(np.radians(fov) / 2)
    u, v = np.meshgrid(np.arange(W) - W / 2 + 0.5, np.arange(H) - H / 2 + 0.5)
    Z = 1 / (d + b)
    P = np.stack([u * Z / f, v * Z / f, Z], -1)
    n = _normals(P)[2:-2, 2:-2].reshape(-1, 3)
    g = np.hypot(*np.gradient(d))[2:-2, 2:-2].reshape(-1)
    n = n[g < np.percentile(g, 85)]
    w = np.ones(len(n)); cs = []
    for _ in range(3):
        M = (n * w[:, None]).T @ n
        c = np.linalg.eigh(M)[1][:, -1]
        cs.append(c)
        w = w * (np.abs(n @ c) < np.cos(np.radians(30)))
        if w.sum() < 50:
            return 9.0
    inl = sum(np.mean(np.abs(n @ c) > np.cos(np.radians(12))) for c in cs)
    o = abs(cs[0] @ cs[1]) + abs(cs[0] @ cs[2]) + abs(cs[1] @ cs[2])
    return o - 0.5 * inl


def calibrate(disp, fov=None, shift=None):
    """Pick horizontal FOV and disparity shift so the room looks most box-like."""
    from scipy.ndimage import zoom
    dl = zoom(disp, 160 / disp.shape[1], order=1)
    fovs = [fov] if fov else range(45, 91, 5)
    shifts = [shift] if shift else np.geomspace(0.05, 1.5, 24)
    best = min((_manhattan_score(dl, f, b), f, b) for f in fovs for b in shifts)
    return float(best[1]), float(best[2])


# ---------------------------------------------------------------- layers
def sharpen_depth_edges(disp, r=2):
    """Snap blurred edge pixels to the nearer of the two sides (kills flying pixels)."""
    from scipy.ndimage import maximum_filter, minimum_filter
    mx = maximum_filter(disp, 2 * r + 1)
    mn = minimum_filter(disp, 2 * r + 1)
    edge = (mx - mn) > 0.06 * mx
    snap = np.where(mx - disp < disp - mn, mx, mn)
    return np.where(edge, snap, disp)


def shifts8():
    return [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def roll(a, dy, dx, fill):
    out = np.full_like(a, fill)
    H, W = a.shape[:2]
    ys = slice(max(dy, 0), H + min(dy, 0)); yd = slice(max(-dy, 0), H + min(-dy, 0))
    xs = slice(max(dx, 0), W + min(dx, 0)); xd = slice(max(-dx, 0), W + min(-dx, 0))
    out[yd, xd] = a[ys, xs]
    return out


def occluder_region(lz, reach):
    from scipy.ndimage import binary_dilation, maximum_filter
    near_edge = np.zeros(lz.shape, bool)
    for dy, dx in [(0, 1), (1, 0), (0, -1), (-1, 0)]:
        near_edge |= (roll(lz, dy, dx, np.nan) - lz) > 0.06  # neighbour clearly farther -> occluding edge
    region = binary_dilation(near_edge, iterations=reach)
    return region & ((maximum_filter(lz, 2 * reach + 1) - lz) > 0.06)


def background_layer(rgb, z, reach, inpaint=None):
    """Synthesize the surfaces hidden behind foreground edges.
    Geometry: push the far side's depth inward, then smooth.  Colour: AI inpainting."""
    from scipy.ndimage import gaussian_filter
    lz = np.log(z)
    region = occluder_region(lz, reach)
    known = ~region
    bz = np.where(known, z, 0.0)
    bc = np.where(known[..., None], rgb, 0.0)
    filled = known.copy()
    for _ in range(reach + 2):
        acc_z = np.zeros_like(z); acc_c = np.zeros_like(rgb); cnt = np.zeros_like(z)
        for dy, dx in shifts8():
            fz = roll(bz, dy, dx, 0.0); ff = roll(filled, dy, dx, False)
            ok = ff & ~filled & (fz > z * 1.04)
            acc_z += np.where(ok, fz, 0); cnt += ok
            if inpaint is None:
                acc_c += np.where(ok[..., None], roll(bc, dy, dx, 0.0), 0)
        new = cnt > 0
        if not new.any():
            break
        bz[new] = acc_z[new] / cnt[new]
        if inpaint is None:
            bc[new] = acc_c[new] / cnt[new, None]
        filled |= new
    mask = filled & region & (bz > z * 1.04)
    # smooth the synthesized geometry (removes propagation streaks)
    lb = np.where(mask, np.log(np.maximum(bz, 1e-6)), 0)
    num = gaussian_filter(lb, 3.0); den = gaussian_filter(mask.astype(np.float64), 3.0)
    bz = np.where(mask, np.exp(num / np.maximum(den, 1e-6)), z)
    mask &= bz > z * 1.03
    if inpaint is not None:
        # let the inpainter see a wider occluder footprint so fg colours don't leak in
        big = occluder_region(lz, int(reach * 1.6)) | mask
        bc = inpaint(rgb, big)
    else:
        blur = np.stack([gaussian_filter(np.where(mask, bc[..., k], 0), 2.0) for k in range(3)], -1)
        wsum = gaussian_filter(mask.astype(np.float32), 2.0)[..., None]
        bc = np.where(mask[..., None], blur / np.maximum(wsum, 1e-3), bc)
    return mask, bc, bz


def pad_scene(rgb, d, pad, inpaint=None):
    """Extrapolate past the photo's border so orbiting doesn't reveal a hard edge.
    Inverse depth is linear in image space on planes, so extend it linearly."""
    from scipy.ndimage import gaussian_filter
    if pad <= 0:
        return rgb, d, np.ones(d.shape, np.float32)
    H, W = d.shape
    k = 12
    def ext(a, n, axis, lin, cap=1.0):
        # extend array a by n samples past the end of `axis`
        a = np.moveaxis(a, axis, 0)
        last = a[-1]; slope = (a[-1] - a[-1 - k]) / k if lin else 0 * last
        t = np.arange(1, n + 1).reshape((-1,) + (1,) * (a.ndim - 1))
        e = last + slope * t
        if lin:  # never come closer than the photo's edge (walls would swing into the camera)
            e = np.minimum(e, last * cap)
        return np.moveaxis(np.concatenate([a, e]), 0, axis)
    def ext2(a, lin):
        a = ext(a, pad, 0, lin, 1.15)  # bottom: floors may keep coming closer a little
        a = np.flip(ext(np.flip(a, 0), pad, 0, lin), 0)
        a = ext(a, pad, 1, lin)
        a = np.flip(ext(np.flip(a, 1), pad, 1, lin), 1)
        return a
    ring = np.concatenate([d[:3].ravel(), d[-3:].ravel(), d[:, :3].ravel(), d[:, -3:].ravel()])
    # never extrapolate closer than the photo's own border (would put walls in front of the camera)
    d2 = np.clip(ext2(d, True), 0.6 * ring.min(), ring.max())
    # smooth the extrapolated band (per-row slopes are noisy)
    yy0, xx0 = np.mgrid[0:H + 2 * pad, 0:W + 2 * pad]
    outside = (yy0 < pad) | (yy0 >= H + pad) | (xx0 < pad) | (xx0 >= W + pad)
    d2 = np.where(outside, gaussian_filter(d2, pad / 6), d2)
    c2 = ext2(rgb, False)
    yy, xx = np.mgrid[0:H + 2 * pad, 0:W + 2 * pad]
    dist = np.maximum(np.maximum(pad - yy, yy - (H + pad - 1)), np.maximum(pad - xx, xx - (W + pad - 1))).clip(0)
    if inpaint is not None:
        c2 = inpaint(c2, dist > 0)
        alpha = np.clip(1 - dist / pad, 0, 1) ** 0.8
        return c2, d2, alpha.astype(np.float32)
    # blur the replicated colour more the farther it is from the photo
    for s in (2, 5, 10):
        bl = np.stack([gaussian_filter(c2[..., i], s) for i in range(3)], -1)
        w = np.clip(dist / pad * 3 - (s / 5 - 0.4), 0, 1)[..., None]
        c2 = c2 * (1 - w) + bl * w
    alpha = np.clip(1 - dist / pad, 0, 1) ** 1.5
    return c2, d2, alpha.astype(np.float32)


def compress_far(z):
    """Pull outliers (views out of windows) toward the room so they act as a backdrop."""
    zc = 1.25 * np.percentile(z, 90)
    return np.where(z > zc, zc + (z - zc) * 0.3, z)


# ---------------------------------------------------------------- encode / gaussians
def encode_layer(rgb, z, mask, znear, zfar):
    q = (1 / z - 1 / zfar) / (1 / znear - 1 / zfar)
    q = np.clip(np.round(q * 65535), 0, 65535).astype(np.uint16)
    geo = np.stack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), (np.clip(mask, 0, 1) * 255).astype(np.uint8) if mask.dtype != bool else mask.astype(np.uint8) * 255], -1)
    cbuf = io.BytesIO(); Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8)).save(cbuf, "WEBP", quality=94, method=6)
    gbuf = io.BytesIO(); Image.fromarray(geo).save(gbuf, "PNG", compress_level=6)  # lossless either way; optimize=True cost ~3s
    return base64.b64encode(cbuf.getvalue()).decode(), base64.b64encode(gbuf.getvalue()).decode()


def gaussians(rgb, z, mask, f, cx, cy, k, alpha=None):
    """Per-pixel surface-aligned gaussians. Mirrors buildLayer() in viewer.html."""
    H, W = z.shape
    u, v = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
    P = np.stack([(u - cx) * z / f, (v - cy) * z / f, z], -1)

    def tangent(axis):
        fwd = np.roll(P, -1, axis) - P; bwd = P - np.roll(P, 1, axis)
        zf = np.roll(z, -1, axis); zb = np.roll(z, 1, axis)
        okf = np.abs(zf - z) < 0.03 * z; okb = np.abs(zb - z) < 0.03 * z
        fall = np.zeros_like(P); fall[..., 1 - axis] = z / f  # fronto-parallel pixel footprint
        return np.where(okf[..., None], fwd, np.where(okb[..., None], bwd, fall))

    tu = tangent(1); tv = tangent(0)
    n = np.cross(tu, tv); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    eps = (0.15 * z / f)[..., None, None]
    S = k * k * (tu[..., :, None] * tu[..., None, :] + tv[..., :, None] * tv[..., None, :]) + eps ** 2 * n[..., :, None] * n[..., None, :]
    sel = mask.reshape(-1)
    al = np.ones(z.shape, np.float32) if alpha is None else alpha
    return P.reshape(-1, 3)[sel], S.reshape(-1, 3, 3)[sel], rgb.reshape(-1, 3)[sel], al.reshape(-1)[sel]


def write_ply(path, layers):
    P = np.concatenate([l[0] for l in layers]); S = np.concatenate([l[1] for l in layers]); C = np.concatenate([l[2] for l in layers])
    e, V = np.linalg.eigh(S)
    V[np.linalg.det(V) < 0, :, 0] *= -1
    from scipy.spatial.transform import Rotation
    q = Rotation.from_matrix(V).as_quat()  # x y z w
    q = np.concatenate([q[:, 3:], q[:, :3]], 1)
    scale = 0.5 * np.log(np.maximum(e, 1e-14))
    dc = (C - 0.5) / 0.28209479177387814
    A = np.clip(np.concatenate([l[3] for l in layers]), 1e-4, 1 - 1e-4)
    op = np.log(A / (1 - A))[:, None]
    data = np.concatenate([P, np.zeros_like(P), dc, op, scale, q], 1).astype(np.float32)
    names = ["x", "y", "z", "nx", "ny", "nz", "f_dc_0", "f_dc_1", "f_dc_2", "opacity", "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"]
    with open(path, "wb") as fh:
        fh.write(("ply\nformat binary_little_endian 1.0\nelement vertex %d\n" % len(P)).encode())
        for nme in names:
            fh.write(f"property float {nme}\n".encode())
        fh.write(b"end_header\n")
        fh.write(data.tobytes())
    return len(P)


# ---------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("image")
    ap.add_argument("-o", "--out", help="output folder (default: <image>-splat next to the image)")
    ap.add_argument("--quality", choices=list(TIERS) + ["auto"], default="auto",
                    help="auto picks from your RAM and GPU (Apple Silicon / CUDA)")
    ap.add_argument("--model", choices=["vits", "vitb", "vitl"], help="override depth model size")
    ap.add_argument("--res", type=int, help="override splat grid size (long side, px)")
    ap.add_argument("--no-ai", action="store_true", help="skip AI upscaling and inpainting (depth only)")
    ap.add_argument("--fov", type=float, help="horizontal field of view in degrees (auto)")
    ap.add_argument("--shift", type=float, help="disparity shift (auto)")
    ap.add_argument("--pad", type=float, default=0.22, help="extrapolated border, fraction of the short side")
    ap.add_argument("--reach", type=float, default=0.08, help="how far hidden surfaces are synthesized, fraction of width")
    ap.add_argument("--no-ply", action="store_true")
    args = sys.argv[1:] if argv is None else argv
    if any(not x.startswith("-") and Path(x).suffix.lower() in VIDEO_EXTS for x in args):
        sys.path.insert(0, str(HERE))
        import video  # a video gets real multi-view training instead of the single-photo trick
        return video.main(args)
    a = ap.parse_args(argv)

    t0 = time.time()
    src = Path(a.image).expanduser().resolve()
    out = Path(a.out).expanduser().resolve() if a.out else src.with_name(src.stem + "-splat")
    out.mkdir(parents=True, exist_ok=True)
    from PIL import ImageOps
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    device = None if a.no_ai else torch_device()
    tier = pick_tier(device) if a.quality == "auto" else a.quality
    cfg = dict(TIERS[tier]); cfg["model"] = a.model or cfg["model"]; cfg["res"] = a.res or cfg["res"]
    if device is None and not a.no_ai:
        log("PyTorch not installed: skipping AI upscaling/inpainting")
    log(f"quality '{tier}' on {device or 'cpu'}: depth {cfg['model']}, grid {cfg['res']}px")

    if device and cfg["esrgan"]:
        log("upscaling ...")
        with stage("upscale"):
            im = ai_upscale(im, device, cfg["res"])
    log("estimating depth ...")
    with stage("depth"):
        disp = estimate_disparity(im, cfg["model"], cfg["depth_res"], device)
    with stage("calibrate"):
        fov, b = calibrate(disp, a.fov, a.shift)
    log(f"fov {fov:.0f} deg, shift {b:.3f}")

    # splat grid
    scale = cfg["res"] / max(im.size)
    W, H = int(round(im.width * scale)), int(round(im.height * scale))
    big = im.resize((W, H), Image.LANCZOS)
    if scale > 1.5 and not device:
        big = big.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    rgb = np.asarray(big, np.float32) / 255
    d = np.asarray(Image.fromarray(disp.astype(np.float32)).resize((W, H), Image.BICUBIC))
    d = sharpen_depth_edges(np.clip(d, 0, 1))
    pad = int(round(a.pad * min(W, H)))
    with stage("inpaint"):
        inpaint = Inpainter(device, cfg["ai_res"]) if device else None
    log("filling hidden surfaces ...")
    with stage("border"):
        rgb, d, alpha = pad_scene(rgb, d, pad, inpaint)
    z = compress_far(1 / (d + b))
    f = (W / 2) / np.tan(np.radians(fov) / 2)
    cx, cy = W / 2 + pad, H / 2 + pad
    iw, ih = W, H
    H, W = z.shape
    zfar = float(z.max()); znear = float(z.min())

    reach = int(a.reach * iw)
    with stage("hidden"):
        bmask, bcol, bz = background_layer(rgb, z, reach, inpaint)
    log(f"grid {W}x{H}, {bmask.sum()} hidden-surface pixels")

    k = 0.6
    with stage("encode"):
        fg = encode_layer(rgb, z, alpha, znear, zfar)
        bg = encode_layer(bcol, bz, bmask, znear, zfar)
    meta = dict(w=W, h=H, iw=iw, ih=ih, pad=pad, f=f, cx=cx, cy=cy, znear=znear, zfar=zfar, k=k, fov=fov,
                zmed=float(np.median(z)), name=src.stem,
                bg=[int(v) for v in (np.median(rgb.reshape(-1, 3), 0) * 255)])
    html = (HERE / "viewer.html").read_text()
    payload = json.dumps(dict(meta=meta, layers=[dict(color=fg[0], geo=fg[1]), dict(color=bg[0], geo=bg[1])]))
    html = html.replace("/*__SCENE__*/null", payload)
    (out / "index.html").write_text(html)

    if not a.no_ply:
        with stage("ply"):
            L = [gaussians(rgb, z, alpha > 0, f, cx, cy, k, alpha), gaussians(bcol, bz, bmask, f, cx, cy, k)]
            n = write_ply(out / "scene.ply", L)
        log(f"wrote {n} gaussians to scene.ply")
    log("stage times: " + ", ".join(f"{k} {v:.1f}s" for k, v in TIMES.items()))
    log(f"done in {time.time() - t0:.0f}s -> {out / 'index.html'}")
    print(out / "index.html")


if __name__ == "__main__":
    main()
