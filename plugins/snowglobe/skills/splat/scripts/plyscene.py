"""Any standard 3DGS .ply -> self-contained Snowglobe viewer page.

Used for trained splats (video.py) and for engines that predict gaussians directly (SHARP).
The page embeds one gzip'd binary buffer, base64'd, laid out exactly like the viewer's GPU
texture: per gaussian 8 x uint32 =
    x, y, z (float32) | r g b a (uint8) | cov xx,xy | cov xz,yy | cov yz,zz (half pairs) | 0
The viewer inflates it with DecompressionStream, so the page works straight from file://.

usage: python plyscene.py scene.ply [-o index.html] [--cameras cameras.json] [--name NAME]
"""
import argparse, base64, gzip, json, sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SH_C0 = 0.28209479177387814


def read_ply(path):
    """Returns dict of float32 arrays from a binary little-endian 3DGS PLY."""
    with open(path, "rb") as fh:
        n, props = 0, []
        while True:
            line = fh.readline().decode("ascii", "ignore").strip()
            if line.startswith("format") and "binary_little_endian" not in line:
                raise ValueError("only binary_little_endian PLY is supported")
            if line.startswith("element vertex"):
                n = int(line.split()[-1]); props = []; in_vertex = True
            elif line.startswith("element"):
                in_vertex = False
            elif line.startswith("property") and in_vertex:
                _, typ, name = line.split()[:3]
                props.append((name, {"float": "<f4", "float32": "<f4", "double": "<f8", "uchar": "u1", "uint8": "u1",
                                     "int": "<i4", "uint": "<u4", "short": "<i2", "ushort": "<u2"}[typ]))
            elif line == "end_header":
                break
        data = np.frombuffer(fh.read(n * np.dtype(props).itemsize), dtype=props, count=n)
    return {k: data[k].astype(np.float32) for k, _ in props}


def gaussians_from_ply(path):
    v = read_ply(path)
    P = np.stack([v["x"], v["y"], v["z"]], 1)
    if "f_dc_0" in v:
        C = 0.5 + SH_C0 * np.stack([v["f_dc_0"], v["f_dc_1"], v["f_dc_2"]], 1)
    else:
        C = np.stack([v["red"], v["green"], v["blue"]], 1) / 255.0
    A = 1 / (1 + np.exp(-v["opacity"])) if "opacity" in v else np.ones(len(P), np.float32)
    S = np.exp(np.stack([v["scale_0"], v["scale_1"], v["scale_2"]], 1))
    q = np.stack([v["rot_0"], v["rot_1"], v["rot_2"], v["rot_3"]], 1)  # w x y z
    q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-12
    w, x, y, z = q.T
    R = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
                  2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
                  2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3)
    M = R * S[:, None, :]
    cov = M @ M.transpose(0, 2, 1)
    return P, cov, np.clip(C, 0, 1), A


def view_frame(cameras):
    """World -> viewer frame (x right, y down, z forward, home camera at the origin).
    cameras: list of 4x4 OpenCV cam-to-world matrices, or None (PLY already in camera space)."""
    if not cameras:
        return np.eye(3), np.zeros(3), None
    C = np.asarray(cameras, np.float64)
    home = C[len(C) // 2]
    down = C[:, :3, 1].mean(0); down /= np.linalg.norm(down)  # level the horizon with the average camera
    fwd = home[:3, 2] - down * (home[:3, 2] @ down); fwd /= np.linalg.norm(fwd)
    right = np.cross(down, fwd)
    Rw = np.stack([right, down, fwd])  # rows: viewer axes in world coordinates
    return Rw, home[:3, 3], C


def build_scene(ply, cameras=None, intrinsics=None, name="", max_gaussians=6_000_000):
    P, cov, C, A = gaussians_from_ply(ply)
    keep = (A > 1 / 255) & np.isfinite(P).all(1) & np.isfinite(cov).all((1, 2))
    if keep.sum() > max_gaussians:  # keep the most opaque, largest ones
        score = A * np.cbrt(np.abs(np.linalg.det(cov)) + 1e-30)
        keep &= score >= np.partition(score[keep], -max_gaussians)[-max_gaussians]
    P, cov, C, A = P[keep], cov[keep], C[keep], A[keep]
    Rw, origin, cams = view_frame(cameras)
    P = (P - origin) @ Rw.T
    cov = Rw @ cov @ Rw.T
    front = P[:, 2] > 0
    zmed = float(np.median(P[front, 2])) if front.sum() > 100 else float(np.median(np.linalg.norm(P, axis=1)))
    # half floats need the covariances in a sane range
    cov_scale = 1.0 / max(float(np.median(np.trace(cov, axis1=1, axis2=2))), 1e-12)
    c = np.clip(cov * cov_scale, -65000, 65000).astype(np.float16).view(np.uint16).astype(np.uint32)
    n = len(P)
    buf = np.zeros((n, 8), np.uint32)
    buf[:, 0:3] = P.astype(np.float32).view(np.uint32)
    rgba = np.concatenate([C, A[:, None]], 1)
    rgba = np.clip(np.round(rgba * 255), 0, 255).astype(np.uint32)
    buf[:, 3] = rgba[:, 0] | (rgba[:, 1] << 8) | (rgba[:, 2] << 16) | (rgba[:, 3] << 24)
    buf[:, 4] = c[:, 0, 0] | (c[:, 0, 1] << 16)
    buf[:, 5] = c[:, 0, 2] | (c[:, 1, 1] << 16)
    buf[:, 6] = c[:, 1, 2] | (c[:, 2, 2] << 16)
    # f/iw: the home view's horizontal field of view (60 deg when unknown)
    f, iw, ih = (intrinsics or {}).get("f"), (intrinsics or {}).get("w"), (intrinsics or {}).get("h")
    if not f:
        iw, ih = 1600, 1000; f = iw / 2 / np.tan(np.radians(30))
    path = None
    if cams is not None:  # the recorded camera path, in viewer coordinates (for a fly-through later)
        path = [[round(float(x), 4) for x in (Rw @ (c_[:3, 3] - origin))] for c_ in cams[:: max(1, len(cams) // 60)]]
    meta = dict(type="gs", name=name, count=n, zmed=zmed, covScale=cov_scale, f=float(f), iw=int(iw), ih=int(ih),
                bg=[int(v) for v in np.median(C[A > 0.5] if (A > 0.5).sum() > 100 else C, 0) * 255], path=path)
    blob = base64.b64encode(gzip.compress(buf.tobytes(), compresslevel=6, mtime=0)).decode()
    return dict(meta=meta, gs=blob)


def write_viewer(out_html, scene):
    html = (HERE / "viewer.html").read_text()
    html = html.replace("/*__SCENE__*/null", json.dumps(scene))
    Path(out_html).write_text(html)
    return out_html


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ply")
    ap.add_argument("-o", "--out", help="output html (default: index.html next to the ply)")
    ap.add_argument("--cameras", help="cameras.json from video.py (cam-to-world, OpenCV)")
    ap.add_argument("--name", default="")
    a = ap.parse_args(argv)
    cams = intr = None
    if a.cameras:
        j = json.loads(Path(a.cameras).read_text()); cams, intr = j["c2w"], j.get("intrinsics")
    scene = build_scene(a.ply, cams, intr, a.name or Path(a.ply).parent.name)
    out = a.out or str(Path(a.ply).with_name("index.html"))
    write_viewer(out, scene)
    print(out)


if __name__ == "__main__":
    main()
