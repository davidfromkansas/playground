"""
Small modelling kit for the Run Diorama landmarks, run inside Blender
(the `bpy` module). Units are meters. Blender's x runs along the landmark's
main axis (east before it is turned), y is north and z is up; the glTF
export turns that into the diorama's frame (x east, y up, z south).

Every model sits with its footprint centred on the origin and its base on
z = 0 (ground, or the water for bridges).
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

_materials: dict[str, bpy.types.Material] = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()


def mat(name: str, color: str, rough: float = 0.8, metal: float = 0.0, glow: float = 0.0, alpha: float = 1.0):
    """A plain colour material, made once per name. `color` is #rrggbb (sRGB)."""
    key = name
    if key in _materials:
        return _materials[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    c = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    # Blender wants linear colour.
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    bsdf.inputs["Base Color"].default_value = (*lin, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*lin, 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except AttributeError:
            m.blend_method = "BLEND"
    _materials[key] = m
    return m


def _obj(name, bm, material):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if material:
        ob.data.materials.append(material)
    return ob


def box(w, d, h, at=(0, 0, 0), material=None, rot=0.0, name="box"):
    """A box `w` long (x), `d` deep (y), `h` tall, its base centred on `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    if rot:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return _obj(name, bm, material)


def prism(points, h, z0=0.0, material=None, name="prism"):
    """An upright prism from a 2D outline (counter-clockwise), from z0 up h."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, z0)) for x, y in points]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, h), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


def cyl(r, h, at=(0, 0, 0), material=None, seg=24, r2=None, name="cyl"):
    """A cylinder (or cone when r2 is given) standing on `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h
    )
    bmesh.ops.translate(bm, vec=(at[0], at[1], at[2] + h / 2), verts=bm.verts)
    return _obj(name, bm, material)


def pyramid(w, d, h, at=(0, 0, 0), material=None, name="pyramid"):
    """A four-sided pyramid on a w × d base."""
    bm = bmesh.new()
    x, y = w / 2, d / 2
    base = [bm.verts.new((at[0] + a, at[1] + b, at[2])) for a, b in ((-x, -y), (x, -y), (x, y), (-x, y))]
    tip = bm.verts.new((at[0], at[1], at[2] + h))
    bm.faces.new(base[::-1])
    for i in range(4):
        bm.faces.new((base[i], base[(i + 1) % 4], tip))
    return _obj(name, bm, material)


def dome(r, at=(0, 0, 0), material=None, squash=1.0, seg=24, name="dome"):
    """A half sphere sitting on `at`."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context="VERTS")
    bmesh.ops.scale(bm, vec=(1, 1, squash), verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return _obj(name, bm, material)


def gable(w, d, h, at=(0, 0, 0), material=None, along_y=False, name="gable"):
    """A pitched roof (ridge along x, or y) on a w × d base."""
    bm = bmesh.new()
    x, y = w / 2, d / 2
    a = [bm.verts.new(p) for p in ((-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, 0, h), (x, 0, h))]
    for f in ((a[0], a[1], a[5], a[4]), (a[2], a[3], a[4], a[5]), (a[0], a[4], a[3]), (a[1], a[2], a[5]), (a[3], a[2], a[1], a[0])):
        bm.faces.new(f)
    if along_y:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return _obj(name, bm, material)


def tube(points, r, material=None, seg=6, name="tube"):
    """A thin round tube through 3D points (cables, rails)."""
    bm = bmesh.new()
    rings = []
    pts = [Vector(p) for p in points]
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        a = t.cross(up).normalized()
        b = t.cross(a).normalized()
        rings.append([bm.verts.new(p + (a * math.cos(k / seg * 2 * math.pi) + b * math.sin(k / seg * 2 * math.pi)) * r) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    return _obj(name, bm, material)


def cut(target, cutter):
    """Removes `cutter` from `target` (a boolean difference) and deletes it."""
    m = target.modifiers.new("cut", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.solver = "EXACT"
    m.object = cutter
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    return target


def arch_cutter(w, h, depth, at=(0, 0, 0), pointed=True, axis="y", name="arch"):
    """A doorway-shaped solid (rectangle with a round or pointed top) to cut arches."""
    spring = h - (w * 0.85 if pointed else w / 2)
    pts = [(-w / 2, 0), (w / 2, 0), (w / 2, spring)]
    n = 10
    for i in range(1, n):
        t = i / n * math.pi
        if pointed:
            # Two arcs meeting at a point (a gothic arch).
            if t < math.pi / 2:
                a = t / (math.pi / 2) * math.radians(58)
                pts.append((-w / 2 + w * math.cos(a), spring + w * math.sin(a)))
            else:
                a = (1 - (t - math.pi / 2) / (math.pi / 2)) * math.radians(58)
                pts.append((w / 2 - w * math.cos(a), spring + w * math.sin(a)))
        else:
            pts.append((w / 2 * math.cos(t), spring + w / 2 * math.sin(t)))
    pts.append((-w / 2, spring))
    bm = bmesh.new()
    vs = [bm.verts.new((x, -depth / 2, z)) for x, z in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if axis == "x":
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return _obj(name, bm, None)


def catenary(a, b, sag, n=24):
    """Points of a hanging cable from a to b, dipping `sag` meters mid-span."""
    a, b = Vector(a), Vector(b)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(tuple(p))
    return pts


def array(fn, count, step, start=(0, 0, 0)):
    """Calls fn(position) for `count` positions spaced by `step`."""
    out = []
    for i in range(count):
        out.append(fn((start[0] + step[0] * i, start[1] + step[1] * i, start[2] + step[2] * i)))
    return out


def export(path: str):
    """Joins everything into one mesh per material and writes a .glb."""
    bpy.ops.object.select_all(action="SELECT")
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    # Flat-shaded, toy-like faces; merge duplicate points from the pieces.
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_flat()
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_draco_mesh_compression_enable=False,
        export_materials="EXPORT",
    )
    dims = ob.dimensions
    return {"tris": sum(len(p.vertices) - 2 for p in ob.data.polygons), "size": [round(dims.x, 1), round(dims.y, 1), round(dims.z, 1)]}


def text(s, size, at=(0, 0, 0), material=None, depth=0.3, face="y-", name="text"):
    """Solid letters standing upright, reading toward `face` (y- = toward the viewer at -y)."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = s
    cu.size = size
    cu.extrude = depth / 2
    cu.align_x = "CENTER"
    cu.resolution_u = 2
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    ob.rotation_euler = (math.pi / 2, 0, {"y-": 0, "y+": math.pi, "x+": math.pi / 2, "x-": -math.pi / 2}[face])
    ob.location = at
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    if material:
        ob.data.materials.clear()
        ob.data.materials.append(material)
    ob.select_set(False)
    return ob


def windows(w, d, z0, floors, floor_h, bays_w, bays_d, win_w, win_h, material, sill=0.9, proud=0.12, sides="nsew", cx=0.0, cy=0.0):
    """Rows of window panes on the four walls of a w × d block starting at z0."""
    out = []
    for f in range(floors):
        z = z0 + f * floor_h + sill
        if "s" in sides or "n" in sides:
            for i in range(bays_w):
                x = cx - w / 2 + (i + 0.5) * w / bays_w
                if "s" in sides:
                    out.append(box(win_w, proud, win_h, at=(x, cy - d / 2 - proud / 2, z), material=material, name="win"))
                if "n" in sides:
                    out.append(box(win_w, proud, win_h, at=(x, cy + d / 2 + proud / 2, z), material=material, name="win"))
        if "e" in sides or "w" in sides:
            for i in range(bays_d):
                y = cy - d / 2 + (i + 0.5) * d / bays_d
                if "e" in sides:
                    out.append(box(proud, win_w, win_h, at=(cx + w / 2 + proud / 2, y, z), material=material, name="win"))
                if "w" in sides:
                    out.append(box(proud, win_w, win_h, at=(cx - w / 2 - proud / 2, y, z), material=material, name="win"))
    return out


def frustum(w0, d0, w1, d1, h, at=(0, 0, 0), material=None, name="frustum"):
    """A tapered block: w0 × d0 at the base, w1 × d1 at the top."""
    bm = bmesh.new()
    lo = [bm.verts.new((at[0] + a * w0 / 2, at[1] + b * d0 / 2, at[2])) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    hi = [bm.verts.new((at[0] + a * w1 / 2, at[1] + b * d1 / 2, at[2] + h)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    return _obj(name, bm, material)


def loft(lo, hi, z0, z1, material=None, name="loft"):
    """A solid between two outlines with the same number of corners (counter-clockwise),
    `lo` at height z0 and `hi` at z1: tapers, twists and chamfers."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y, z0)) for x, y in lo]
    b = [bm.verts.new((x, y, z1)) for x, y in hi]
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    n = len(a)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    return _obj(name, bm, material)


def ngon(r, n, rot=0.0, cx=0.0, cy=0.0):
    """Corners of a regular n-sided outline of radius r (counter-clockwise)."""
    return [(cx + r * math.cos(rot + i * 2 * math.pi / n), cy + r * math.sin(rot + i * 2 * math.pi / n)) for i in range(n)]
