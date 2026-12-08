#!/usr/bin/env python3
"""Snowglobe: turn one photo into a navigable 3D Gaussian splat.

usage: splat.py IMAGE [-o OUT_DIR] [--model vitl|vitb|vits] [--res 1400]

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
CACHE = Path(os.environ.get("SNOWGLOBE_CACHE", Path.home() / ".cache" / "snowglobe"))


def log(*a):
    print("[splat]", *a, file=sys.stderr, flush=True)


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


def estimate_disparity(im, model, width):
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    path = str(fetch("depth_" + model))
    avail = ort.get_available_providers()
    accel = [p for p in ("CUDAExecutionProvider", "CoreMLExecutionProvider", "DmlExecutionProvider") if p in avail]
    d = None
    for providers in ([accel[0], "CPUExecutionProvider"], ["CPUExecutionProvider"]) if accel else (["CPUExecutionProvider"],):
        try:
            sess = ort.InferenceSession(path, opts, providers=providers)
            d = run_depth(sess, im, width)
            break
        except Exception as e:  # accelerator can't run this graph -> CPU
            log(f"{providers[0]} failed ({type(e).__name__}), falling back to CPU")
    if d is None:
        raise RuntimeError("depth estimation failed")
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
        for dev in ([self.device, "cpu"] if self.device != "cpu" else ["cpu"]):
            try:
                with torch.no_grad():
                    out = self.net.to(dev)(x.to(dev), mm.to(dev))[0].permute(1, 2, 0).float().cpu().numpy()
                break
            except Exception as e:
                log(f"inpaint on {dev} failed ({type(e).__name__}), retrying on CPU")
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
        out = esrgan.upscale(net, np.asarray(im, np.float32) / 255, device)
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


def background_candidates(D, reach):
    """For every pixel in front of a depth edge: disparity of the hidden surface behind it,
    extrapolated linearly (planes are linear in disparity) from the far side of the edge."""
    from scipy.ndimage import distance_transform_edt
    H, W = D.shape
    lz = -np.log(D)
    far_edge = np.zeros(D.shape, bool)
    for dy, dx in [(0, 1), (1, 0), (0, -1), (-1, 0)]:
        far_edge |= (lz - roll(lz, dy, dx, np.inf)) > 0.06  # a neighbour is clearly nearer than me
    if not far_edge.any():
        return np.zeros(D.shape, bool), D
    dist, (iy, ix) = distance_transform_edt(~far_edge, return_indices=True)
    yy, xx = np.mgrid[0:H, 0:W]
    L = np.maximum(dist, 1.0)
    uy, ux = (yy - iy) / L, (xx - ix) / L
    Dq = D[iy, ix]
    best = np.zeros_like(D); wsum = np.zeros_like(D)
    for s in (max(4, reach // 10), max(8, reach // 5)):  # look past the edge on the far side
        sy = np.clip(np.round(iy - uy * s), 0, H - 1).astype(int)
        sx = np.clip(np.round(ix - ux * s), 0, W - 1).astype(int)
        Ds = D[sy, sx]
        ok = np.abs(Ds - Dq) < 0.2 * Dq
        best += np.where(ok, (Dq - Ds) / s, 0.0); wsum += 1
    slope = best / wsum
    Db = np.clip(Dq + slope * dist, 0.6 * Dq, 1.8 * Dq)
    cand = (dist > 0) & (dist <= reach) & (Db < D * 0.96)
    return cand, Db


def background_layer(rgb, z, reach, inpaint=None, drop=None):
    """Synthesize the surfaces hidden behind foreground objects.
    Geometry: extend the far surface under the occluder.  Colour: AI inpainting.
    `drop` marks mixed fg/bg pixels on depth edges; they are replaced by this layer."""
    from scipy.ndimage import gaussian_filter, binary_dilation
    D = 1.0 / z
    mask, Db = background_candidates(D, reach)
    # smooth the synthesized geometry (per-pixel slopes are noisy)
    for sig in (2.0, 5.0):
        num = gaussian_filter(np.where(mask, Db, 0.0), sig); den = gaussian_filter(mask.astype(np.float64), sig)
        Db = np.where(mask, num / np.maximum(den, 1e-6), Db)
    Db = np.minimum(Db, D * 0.97)
    bz = np.where(mask, 1.0 / Db, z)
    # colour fringe on the far side of every edge is contaminated by the object in front
    lz = np.log(z); far_edge = np.zeros(z.shape, bool)
    for dy, dx in [(0, 1), (1, 0), (0, -1), (-1, 0)]:
        far_edge |= (lz - roll(lz, dy, dx, np.inf)) > 0.06
    fringe = binary_dilation(far_edge, iterations=2) & ~mask
    extra = fringe if drop is None else (fringe | (drop & ~mask))
    if inpaint is not None:
        big, _ = background_candidates(D, int(reach * 1.5))  # hide whole occluders from the inpainter
        bc = inpaint(rgb, binary_dilation(big | mask | extra, iterations=3))
    else:
        from scipy.ndimage import distance_transform_edt
        _, (iy, ix) = distance_transform_edt(mask | extra, return_indices=True)
        bc = rgb[iy, ix]
        bc = np.stack([gaussian_filter(bc[..., k], 3.0) for k in range(3)], -1)
    return mask | extra, bc, bz, extra


def cut_sheets(z, f, cx, cy):
    """Pixels on a blurred depth edge form a 'rubber sheet' joining foreground to background.
    They are nearly parallel to the viewing ray; find them so they can be dropped."""
    H, W = z.shape
    u, v = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
    P = np.stack([(u - cx) * z / f, (v - cy) * z / f, z], -1)
    n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    ray = P / np.linalg.norm(P, axis=-1, keepdims=True)
    return np.abs((n * ray).sum(-1)) < 0.045


def guided_depth(d, rgb, r, eps=2e-4):
    """Guided filter: make depth edges follow the photo's colour edges."""
    from scipy.ndimage import uniform_filter
    g = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    k = 2 * r + 1
    mg, md = uniform_filter(g, k), uniform_filter(d, k)
    cov = uniform_filter(g * d, k) - mg * md
    var = uniform_filter(g * g, k) - mg * mg
    a = cov / (var + eps); b = md - a * mg
    return uniform_filter(a, k) * g + uniform_filter(b, k)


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


def flatten_openings(d):
    """Windows/doorways show far-away content through a small hole.  Single-view parallax
    there tears badly, so seat that content just behind the surrounding wall, like a backdrop."""
    from scipy.ndimage import gaussian_filter, binary_opening, binary_dilation
    H, W = d.shape
    sig = max(H, W) / 14
    far = (d < 0.06) & (d < 0.35 * gaussian_filter(d, sig))  # near-"infinite" depth: outdoors seen through an opening
    far = binary_opening(far, iterations=2)
    if far.mean() < 0.002:
        return d
    ring = binary_dilation(far, iterations=max(3, int(max(H, W) / 150))) & ~far
    w = ring.astype(np.float64)
    fill = d.copy()
    for s in (sig / 8, sig / 4, sig / 2, sig):  # normalized convolution from the surrounding wall
        num = gaussian_filter(np.where(ring, d, 0.0), s); den = gaussian_filter(w, s)
        est = num / np.maximum(den, 1e-9)
        fill = np.where(far & (den > 1e-4) & (fill == d), est, fill)
    target = np.minimum(d, 0.0) + 0.93 * fill  # slightly behind the wall plane
    # keep the original relief inside the opening, but compressed hard
    rel = d - gaussian_filter(np.where(far, d, 0), 3) / np.maximum(gaussian_filter(far.astype(float), 3), 1e-6)
    out = np.where(far, np.maximum(target + 0.1 * rel, 0.3 * target), d)
    return gaussian_filter(out, 1.0) * far + d * ~far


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
    gbuf = io.BytesIO(); Image.fromarray(geo).save(gbuf, "PNG", optimize=True)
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
    ap.add_argument("--reach", type=float, default=0.14, help="how far hidden surfaces are synthesized, fraction of width")
    ap.add_argument("--no-ply", action="store_true")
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
        im = ai_upscale(im, device, cfg["res"])
    log("estimating depth ...")
    disp = estimate_disparity(im, cfg["model"], cfg["depth_res"])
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
    d = flatten_openings(np.clip(d, 0, 1))
    d = sharpen_depth_edges(np.clip(guided_depth(d, rgb, max(2, W // 300)), 0, 1), r=max(2, W // 400))
    pad = int(round(a.pad * min(W, H)))
    inpaint = Inpainter(device, cfg["ai_res"]) if device else None
    log("filling hidden surfaces ...")
    rgb, d, alpha = pad_scene(rgb, d, pad, inpaint)
    z = compress_far(1 / (d + b))
    f = (W / 2) / np.tan(np.radians(fov) / 2)
    cx, cy = W / 2 + pad, H / 2 + pad
    iw, ih = W, H
    H, W = z.shape

    # 'rubber sheet' pixels on blurred depth edges are mixed fg/bg: move them to the far
    # surface and let the synthesized layer redraw them
    from scipy.ndimage import maximum_filter
    drop = np.zeros(z.shape, bool)
    for _ in range(3):
        sheet = cut_sheets(z, f, cx, cy)
        if sheet.mean() < 1e-4:
            break
        drop |= sheet
        z = np.where(sheet, maximum_filter(z, 2 * max(2, iw // 400) + 1), z)
    reach = int(a.reach * iw)
    bmask, bcol, bz, extra = background_layer(rgb, z, reach, inpaint, drop)
    alpha = np.where(extra, 0.0, alpha).astype(np.float32)
    zfar = float(max(z.max(), bz.max())); znear = float(z.min())
    # how far the eye may travel sideways/up/down before it would enter near walls or furniture
    u_, v_ = np.meshgrid(np.arange(W) + 0.5 - cx, np.arange(H) + 0.5 - cy)
    zm = float(np.median(z)); solid = alpha > 0.5
    X, Y = u_ * z / f, v_ * z / f
    R = np.sqrt(X * X + Y * Y + z * z)
    def room(sel, default):  # distance from the photo's eye to the nearest geometry on that side
        r = R[sel & solid]
        return float(min(default, 0.55 * np.percentile(r, 1))) if r.size > 500 else default
    box = dict(xl=room(X < 0, 0.34 * zm), xr=room(X > 0, 0.34 * zm), yu=room(Y < 0, 0.22 * zm), yd=room(Y > 0, 0.16 * zm))
    thumb = Image.fromarray((rgb * 255).astype(np.uint8)).resize((48, max(1, round(48 * H / W))), Image.BILINEAR)
    tb = io.BytesIO(); thumb.save(tb, "JPEG", quality=70)
    log(f"grid {W}x{H}, {bmask.sum()} hidden-surface pixels")

    k = 0.6
    fg = encode_layer(rgb, z, alpha, znear, zfar)
    bg = encode_layer(bcol, bz, bmask, znear, zfar)
    meta = dict(w=W, h=H, iw=iw, ih=ih, pad=pad, f=f, cx=cx, cy=cy, znear=znear, zfar=zfar, k=k, fov=fov,
                zmed=float(np.median(z)), name=src.stem,
                bg=[int(v) for v in (np.median(rgb.reshape(-1, 3), 0) * 255)], box=box,
                backdrop="data:image/jpeg;base64," + base64.b64encode(tb.getvalue()).decode())
    html = (HERE / "viewer.html").read_text()
    payload = json.dumps(dict(meta=meta, layers=[dict(color=fg[0], geo=fg[1]), dict(color=bg[0], geo=bg[1])]))
    html = html.replace("/*__SCENE__*/null", payload)
    (out / "index.html").write_text(html)

    if not a.no_ply:
        L = [gaussians(rgb, z, alpha > 0, f, cx, cy, k, alpha), gaussians(bcol, bz, bmask, f, cx, cy, k)]  # noqa
        n = write_ply(out / "scene.ply", L)
        log(f"wrote {n} gaussians to scene.ply")
    log(f"done in {time.time() - t0:.0f}s -> {out / 'index.html'}")
    print(out / "index.html")


if __name__ == "__main__":
    main()
