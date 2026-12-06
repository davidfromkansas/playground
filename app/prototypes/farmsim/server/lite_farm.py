"""Builds the phone ("lite") edition of RoboFarm One: same bodies, joints, robots and physics,
lighter visuals. Only meshes that nothing collides with are simplified, and textures are shrunk,
so the simulation behaves the same while the browser downloads and draws far less."""
import os

import mujoco
import numpy as np

KEEP = float(os.environ.get("LITE_KEEP", "0.12"))     # fraction of triangles kept on visual-only meshes
FOLIAGE_KEEP = float(os.environ.get("LITE_FOLIAGE_KEEP", "0.3"))
MIN_TRIS = 24
TEX_MAX = int(os.environ.get("LITE_TEX", "128"))     # longest texture side


def _quat_rot(q):
  w, x, y, z = q
  return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                   [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                   [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def _simplify(pos, nrm, uv, faces, keep):
  import meshoptimizer as mo
  idx = faces.reshape(-1).astype(np.uint32)
  target = max(MIN_TRIS * 3, int(len(idx) * keep) // 3 * 3)
  if target >= len(idx):
    return pos, nrm, uv, faces
  out = np.zeros(len(idx), np.uint32)
  # Positions drive the error; normals and UVs are carried by the kept vertices.
  ext = float(np.ptp(pos, axis=0).max()) or 1.0
  # error is relative to the mesh size: cap it at ~1.5 cm so big merged meshes keep small parts
  n = mo.simplify(out, idx, pos.astype(np.float32), target_index_count=target, target_error=min(0.05, float(os.environ.get("LITE_ERR_M", "0.015")) / ext))
  if n < 3:
    return pos, nrm, uv, faces
  tri = out[:n].reshape(-1, 3)
  used, inv = np.unique(tri.reshape(-1), return_inverse=True)
  return pos[used], (nrm[used] if nrm is not None else None), (uv[used] if uv is not None else None), inv.reshape(-1, 3)


def _area(pos, faces):
  a, b, c = pos[faces[:, 0]], pos[faces[:, 1]], pos[faces[:, 2]]
  return 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1).sum()


def _mesh_arrays(m, i):
  """Per-corner unified vertex arrays (position, normal, uv) for compiled mesh i."""
  va, fa, fn = m.mesh_vertadr[i], m.mesh_faceadr[i], m.mesh_facenum[i]
  na, ta = m.mesh_normaladr[i], m.mesh_texcoordadr[i]
  f = m.mesh_face[fa:fa + fn]
  corners_v = f.reshape(-1)
  pos = m.mesh_vert[va + corners_v]
  nrm = m.mesh_normal[na + m.mesh_facenormal[fa:fa + fn].reshape(-1)] if na >= 0 else None
  uv = m.mesh_texcoord[ta + m.mesh_facetexcoord[fa:fa + fn].reshape(-1)] if ta >= 0 and m.mesh_texcoordnum[i] > 0 else None
  # weld identical corners
  key = [pos]
  if nrm is not None:
    key.append(np.round(nrm, 3))
  if uv is not None:
    key.append(np.round(uv, 5))
  k = np.concatenate(key, axis=1)
  _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
  return pos[first], (nrm[first] if nrm is not None else None), (uv[first] if uv is not None else None), inv.reshape(-1, 3)


def make_lite(spec, model, tex_dir):
  m = model
  is_mesh = m.geom_type == mujoco.mjtGeom.mjGEOM_MESH
  coll = (m.geom_contype != 0) | (m.geom_conaffinity != 0)
  vis_only = np.ones(m.nmesh, bool)
  used = np.zeros(m.nmesh, bool)
  for g in np.flatnonzero(is_mesh):
    used[m.geom_dataid[g]] = True
    if coll[g] or m.geom_group[g] >= 3:
      vis_only[m.geom_dataid[g]] = False
  smeshes = {mesh.name: mesh for mesh in spec.meshes}
  before = after = 0
  for i in np.flatnonzero(vis_only & used):
    name = mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_MESH, int(i))
    sm = smeshes.get(name)
    if sm is None or m.mesh_facenum[i] <= MIN_TRIS * 2:
      continue
    pos, nrm, uv, faces = _mesh_arrays(m, i)
    before += len(faces)
    a0 = _area(pos, faces)
    # Foliage is thousands of small separate leaves: thinning it removes leaves, which reads fine on a
    # phone. Everything else must keep its shape.
    foliage = "_pl_" in name or "foliage" in name
    pos2, nrm2, uv2, faces2 = _simplify(pos, nrm, uv, faces, FOLIAGE_KEEP if foliage else KEEP)
    if _area(pos2, faces2) < (0.2 if foliage else 0.6) * a0:      # simplification ate the shape: keep the original
      after += len(faces)
      continue
    pos, nrm, uv, faces = pos2, nrm2, uv2, faces2
    after += len(faces)
    # back to the mesh's own frame (the compiler re-centres vertices on mesh_pos / mesh_quat)
    R = _quat_rot(m.mesh_quat[i])
    pos = pos @ R.T + m.mesh_pos[i]
    if nrm is not None:
      nrm = nrm @ R.T
    # A fresh mesh: a compiled file mesh keeps its loaded data even after `file` is cleared.
    props = dict(material=sm.material, maxhullvert=sm.maxhullvert, inertia=sm.inertia)
    spec.delete(sm)
    nm = spec.add_mesh(name=name)
    for k, v in props.items():
      setattr(nm, k, v)
    nm.uservert = pos.astype(np.float64).reshape(-1).tolist()
    nm.userface = faces.astype(np.int32).reshape(-1).tolist()
    if nrm is not None:
      nm.usernormal = nrm.reshape(-1).tolist()
      nm.userfacenormal = nm.userface
    if uv is not None:
      nm.usertexcoord = uv.reshape(-1).tolist()
      nm.userfacetexcoord = nm.userface
  _shrink_textures(spec, tex_dir)
  return before, after


def _shrink_textures(spec, tex_dir):
  from PIL import Image
  os.makedirs(tex_dir, exist_ok=True)
  texdir = spec.compiler.texturedir or ""
  for t in list(spec.textures):
    if not t.file or t.type != mujoco.mjtTexture.mjTEXTURE_2D:
      continue
    src = t.file if os.path.isabs(t.file) else os.path.join(spec.modelfiledir or os.getcwd(), texdir, t.file)
    if not os.path.isfile(src):
      continue
    im = Image.open(src)
    if max(im.size) <= TEX_MAX:
      continue
    im.thumbnail((TEX_MAX, TEX_MAX), Image.LANCZOS)
    out = os.path.join(tex_dir, f"{t.name or abs(hash(src))}.png")
    im.save(out)
    # a fresh texture: a compiled one keeps its loaded pixels even if `file` changes
    props = dict(name=t.name, type=t.type, colorspace=t.colorspace, hflip=t.hflip, vflip=t.vflip, nchannel=t.nchannel)
    spec.delete(t)
    spec.add_texture(file=out, **props)
