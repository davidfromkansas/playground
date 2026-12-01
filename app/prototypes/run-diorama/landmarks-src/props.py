"""
Moving-life props for Run Diorama (cars, boats, trains, people, birds,
aircraft, chimneys), modelled in Blender's Python module as playful,
video-game toys rather than exact replicas.

    blender-venv/bin/python props.py            # writes public/run-diorama/props.glb
    PREVIEW_DIR=/tmp/p blender-venv/bin/python props.py   # also renders a line-up

Conventions the app relies on (see ../props.ts):
- One object per prop, named by its id. Blender x is forward, y is left,
  z is up; the base sits on z = 0. Sizes are meters at real scale; the app
  rescales.
- Material "paint" is tinted per instance (the car or hull colour).
- Materials named "glow_*" light up after dark (headlights, windows).
- Material "wing" marks bird wing vertices that flap.
"""

import math
import os
import sys

import bpy  # noqa: I001 (bpy must load before bmesh)
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
import lm_lib
from lm_lib import mat

OUT = os.path.join(os.path.dirname(__file__), "../../../../public/run-diorama/props.glb")


def M():
    """The shared palette."""
    return {
        "paint": mat("paint", "#ffffff", rough=0.32, metal=0.15),
        "glass": mat("glass", "#1d2a36", rough=0.08, metal=0.3),
        "tire": mat("tire", "#222326", rough=0.9),
        "hub": mat("hub", "#c9ced4", rough=0.3, metal=0.6),
        "trim": mat("trim", "#3a3e44", rough=0.6),
        "chrome": mat("chrome", "#dfe3e8", rough=0.2, metal=0.8),
        "head": mat("glow_head", "#fff4cc", rough=0.2),
        "tail": mat("glow_tail", "#e0302a", rough=0.3),
        "window": mat("glow_window", "#ffd98a", rough=0.2),
        "white": mat("white", "#f6f4ef", rough=0.45),
        "cream": mat("cream", "#efe7d6", rough=0.55),
        "deck": mat("deck", "#b07a4a", rough=0.8),
        "red": mat("red", "#d8392f", rough=0.45),
        "yellow": mat("yellow", "#f5c21b", rough=0.35, metal=0.1),
        "blue": mat("blue", "#2f6fc0", rough=0.45),
        "navy": mat("navy", "#1f3350", rough=0.5),
        "orange": mat("orange", "#f07a2a", rough=0.45),
        "green": mat("green", "#2f8a55", rough=0.5),
        "grey": mat("grey", "#8e959c", rough=0.6),
        "dark": mat("dark", "#2b2e33", rough=0.6),
        "sail": mat("sail", "#fbfaf6", rough=0.7),
        "skin": mat("skin", "#e9b98f", rough=0.7),
        "hair": mat("hair", "#3a2a20", rough=0.8),
        "wing": mat("wing", "#f4f4f0", rough=0.7),
        "beak": mat("beak", "#f2a93b", rough=0.5),
        "brick": mat("brick", "#a24c36", rough=0.85),
        "wicker": mat("wicker", "#9a6a3c", rough=0.9),
    }


# ---------------------------------------------------------------- helpers


def _bevel(ob, width, segments=2):
    """Rounds an object's edges so it catches light like a game asset."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=width,
        segments=segments,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def rbox(w, d, h, at=(0, 0, 0), material=None, r=0.08, seg=1, rot=0.0):
    """A box with rounded edges, base centred on `at`."""
    ob = lm_lib.box(w, d, h, at=at, material=material, rot=rot)
    return _bevel(ob, min(r, w / 2.2, d / 2.2, h / 2.2), seg)


def taper(w0, d0, w1, d1, h, at=(0, 0, 0), material=None, r=0.05, shift=0.0):
    """A frustum (narrower top), its top shifted back by `shift` along x."""
    bm = bmesh.new()
    x, y, z = at
    lo = [(x - w0 / 2, y - d0 / 2), (x + w0 / 2, y - d0 / 2), (x + w0 / 2, y + d0 / 2), (x - w0 / 2, y + d0 / 2)]
    hi = [(x - w1 / 2 + shift, y - d1 / 2), (x + w1 / 2 + shift, y - d1 / 2), (x + w1 / 2 + shift, y + d1 / 2), (x - w1 / 2 + shift, y + d1 / 2)]
    a = [bm.verts.new((p[0], p[1], z)) for p in lo]
    b = [bm.verts.new((p[0], p[1], z + h)) for p in hi]
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bm.normal_update()
    ob = lm_lib._obj("taper", bm, material)
    return _bevel(ob, r, 1) if r else ob


def wheel(x, y, r, w, m, z=None):
    """A tyre with a hubcap, axle along y."""
    z = r if z is None else z
    t = lm_lib.cyl(r, w, at=(0, 0, 0), material=m["tire"], seg=10)
    _bevel(t, r * 0.15, 1)
    h = lm_lib.cyl(r * 0.55, w * 1.08, at=(0, 0, 0), material=m["hub"], seg=6)
    for ob in (t, h):
        ob.data.transform(Matrix.Translation((0, 0, -w * (0.5 if ob is t else 0.54))))
        ob.data.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
        ob.data.transform(Matrix.Translation((x, y, z)))
    return [t, h]


def sphere(r, at, material, sx=1.0, sy=1.0, sz=1.0, seg=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return lm_lib._obj("sphere", bm, material)


def hull(length, beam, depth, at=(0, 0, 0), material=None, bow=0.35, sheer=0.15):
    """A boat hull: flat stern, pointed raised bow, flared sides, V bottom."""
    bm = bmesh.new()
    x0, y0, z0 = at
    n = 9
    rings = []
    for i in range(n):
        t = i / (n - 1)  # 0 stern .. 1 bow
        x = x0 - length / 2 + t * length
        # Full width aft, curving to a point at the bow.
        k = 1.0 if t < 1 - bow else max(0.0, math.cos(((t - (1 - bow)) / bow) * math.pi / 2)) ** 0.8
        half = beam / 2 * max(0.02, k)
        top = z0 + depth + sheer * depth * (t ** 2) * 2
        keel = z0 + depth * 0.35 * (t ** 3)
        rings.append(
            [
                bm.verts.new((x, y0, keel)),
                bm.verts.new((x, y0 - half * 0.75, z0 + depth * 0.35)),
                bm.verts.new((x, y0 - half, top)),
                bm.verts.new((x, y0 + half, top)),
                bm.verts.new((x, y0 + half * 0.75, z0 + depth * 0.35)),
            ]
        )
    for i in range(n - 1):
        a, b = rings[i], rings[i + 1]
        for j in range(5):
            k = (j + 1) % 5
            bm.faces.new([a[j], a[k], b[k], b[j]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return lm_lib._obj("hull", bm, material)


def finish(name, parts):
    """Joins a prop's parts into one object called `name`."""
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    bpy.ops.object.shade_flat()
    return ob


# ---------------------------------------------------------------- vehicles


def car(name, m, *, length=4.4, width=1.85, body_h=0.62, cabin=(2.3, 1.6), cabin_h=0.6,
        cabin_x=-0.15, wheel_r=0.36, body=None, extra=()):
    """A chunky toy car. `cabin` is (bottom length, top length)."""
    body = body or m["paint"]
    z0 = wheel_r * 0.8
    parts = [
        rbox(length, width, body_h, at=(0, 0, z0), material=body, r=0.16, seg=2),
        # Bumpers and a dark sill line give it weight.
        rbox(0.18, width * 0.96, 0.22, at=(length / 2 - 0.02, 0, z0 + 0.04), material=m["trim"], r=0.06),
        rbox(0.18, width * 0.96, 0.22, at=(-length / 2 + 0.02, 0, z0 + 0.04), material=m["trim"], r=0.06),
        # Glasshouse: tinted glass under a painted roof.
        taper(cabin[0], width * 0.9, cabin[1], width * 0.78, cabin_h, at=(cabin_x, 0, z0 + body_h - 0.02),
              material=m["glass"], r=0.06, shift=-0.12),
        rbox(cabin[1] * 0.96, width * 0.8, 0.09, at=(cabin_x - 0.12, 0, z0 + body_h + cabin_h - 0.06),
             material=body, r=0.04),
        # Lamps.
        rbox(0.08, 0.42, 0.16, at=(length / 2 + 0.02, width / 2 - 0.32, z0 + body_h * 0.55), material=m["head"], r=0.03),
        rbox(0.08, 0.42, 0.16, at=(length / 2 + 0.02, -width / 2 + 0.32, z0 + body_h * 0.55), material=m["head"], r=0.03),
        rbox(0.08, 0.38, 0.14, at=(-length / 2 - 0.02, width / 2 - 0.3, z0 + body_h * 0.6), material=m["tail"], r=0.03),
        rbox(0.08, 0.38, 0.14, at=(-length / 2 - 0.02, -width / 2 + 0.3, z0 + body_h * 0.6), material=m["tail"], r=0.03),
        # Wing mirrors.
        rbox(0.12, 0.18, 0.1, at=(cabin_x + cabin[0] / 2 - 0.1, width / 2 + 0.06, z0 + body_h), material=body, r=0.03),
        rbox(0.12, 0.18, 0.1, at=(cabin_x + cabin[0] / 2 - 0.1, -width / 2 - 0.06, z0 + body_h), material=body, r=0.03),
    ]
    ax = length / 2 - 0.85
    for x in (ax, -ax):
        for s in (1, -1):
            parts += wheel(x, s * (width / 2 - 0.12), wheel_r, 0.3, m)
    parts += list(extra)
    return finish(name, parts)


def build_cars(m):
    car("car_sedan", m)
    car("car_hatch", m, length=3.8, cabin=(2.2, 1.7), cabin_x=-0.35, cabin_h=0.62)
    car("car_suv", m, length=4.6, width=1.95, body_h=0.78, cabin=(2.9, 2.6), cabin_h=0.62, cabin_x=-0.4, wheel_r=0.42,
        extra=[rbox(2.2, 1.5, 0.06, at=(-0.5, 0, 0.42 * 0.8 + 0.78 + 0.62 + 0.03), material=m["dark"], r=0.02)])
    # Taxi: fixed yellow with a roof sign and a checker stripe.
    car("car_taxi", m, body=m["yellow"], extra=[
        rbox(0.5, 0.9, 0.22, at=(-0.27, 0, 0.36 * 0.8 + 0.62 + 0.6 + 0.02), material=m["white"], r=0.05),
        rbox(3.6, 1.88, 0.1, at=(0, 0, 0.36 * 0.8 + 0.3), material=m["dark"], r=0.02),
    ])
    # Pickup: cab forward, open bed behind.
    z0 = 0.4 * 0.8
    car("car_pickup", m, length=5.0, width=1.95, body_h=0.72, cabin=(1.7, 1.4), cabin_x=0.55, cabin_h=0.66, wheel_r=0.42,
        extra=[rbox(2.0, 1.75, 0.08, at=(-1.35, 0, z0 + 0.72), material=m["trim"], r=0.02)])
    # Van: one tall box with a sloping nose.
    car("car_van", m, length=4.9, width=1.95, body_h=0.75, cabin=(4.1, 3.6), cabin_h=0.95, cabin_x=-0.3, wheel_r=0.38)
    # City bus: long, tall, a glowing window band and a route sign.
    bus = []
    L, W, H = 11.5, 2.5, 2.7
    zb = 0.35
    bus.append(rbox(L, W, H, at=(0, 0, zb), material=m["paint"], r=0.22, seg=2))
    bus.append(rbox(L * 0.94, W + 0.04, 0.85, at=(-0.2, 0, zb + 1.35), material=m["window"], r=0.05))
    bus.append(rbox(0.1, W * 0.86, 1.3, at=(L / 2 + 0.02, 0, zb + 1.0), material=m["glass"], r=0.05))
    bus.append(rbox(0.12, 1.6, 0.25, at=(L / 2 + 0.03, 0, zb + 2.3), material=m["orange"], r=0.04))
    bus.append(rbox(L * 0.6, W * 0.7, 0.25, at=(-1.0, 0, zb + H), material=m["grey"], r=0.08))
    for s in (1, -1):
        bus.append(rbox(0.08, 0.35, 0.2, at=(L / 2 + 0.03, s * 0.9, zb + 0.45), material=m["head"], r=0.03))
        bus.append(rbox(0.08, 0.3, 0.3, at=(-L / 2 - 0.03, s * 0.95, zb + 0.6), material=m["tail"], r=0.03))
        for x in (L / 2 - 2.3, -L / 2 + 2.6):
            bus += wheel(x, s * (W / 2 - 0.15), 0.5, 0.35, m)
    finish("car_bus", bus)
    # Box truck: painted cab, white cargo box.
    tr = []
    zt = 0.4
    tr.append(rbox(2.0, 2.3, 1.9, at=(2.6, 0, zt), material=m["paint"], r=0.18, seg=2))
    tr.append(taper(0.1, 2.1, 0.1, 2.0, 0.8, at=(3.62, 0, zt + 1.0), material=m["glass"], r=0, shift=-0.25))
    tr.append(rbox(5.4, 2.45, 2.6, at=(-1.0, 0, zt + 0.15), material=m["white"], r=0.12))
    tr.append(rbox(5.2, 2.5, 0.35, at=(-1.0, 0, zt + 1.4), material=m["paint"], r=0.04))
    tr.append(rbox(7.6, 1.4, 0.3, at=(0.2, 0, zt - 0.1), material=m["dark"], r=0.05))
    for s in (1, -1):
        tr.append(rbox(0.08, 0.35, 0.2, at=(3.62, s * 0.85, zt + 0.5), material=m["head"], r=0.03))
        tr.append(rbox(0.08, 0.3, 0.25, at=(-3.72, s * 0.95, zt + 0.5), material=m["tail"], r=0.03))
        for x in (2.7, -2.0, -3.0):
            tr += wheel(x, s * 1.0, 0.48, 0.4, m)
    finish("car_truck", tr)


# ---------------------------------------------------------------- boats


def build_boats(m):
    # Speedboat: sleek white hull, painted stripe, raked windscreen, outboard.
    p = [
        hull(8, 2.6, 1.1, material=m["white"], bow=0.45, sheer=0.25),
        rbox(6.6, 2.62, 0.22, at=(-0.4, 0, 0.62), material=m["paint"], r=0.05),
        rbox(4.8, 2.0, 0.12, at=(-0.9, 0, 1.0), material=m["deck"], r=0.03),
        taper(0.5, 1.9, 0.12, 1.7, 0.55, at=(0.9, 0, 1.08), material=m["glass"], r=0, shift=-0.3),
        rbox(1.0, 0.7, 0.45, at=(-0.2, 0.45, 1.08), material=m["cream"], r=0.08),
        rbox(1.0, 0.7, 0.45, at=(-0.2, -0.45, 1.08), material=m["cream"], r=0.08),
        rbox(1.6, 1.8, 0.4, at=(-2.6, 0, 1.08), material=m["cream"], r=0.1),
        rbox(0.5, 0.6, 1.0, at=(-4.2, 0, 0.5), material=m["dark"], r=0.12),
        rbox(0.08, 0.2, 0.12, at=(3.9, 0, 1.3), material=m["head"], r=0.02),
    ]
    finish("boat_speed", p)
    # Sailboat: hull, cabin top, mast, boom, mainsail and jib.
    p = [
        hull(10, 3.0, 1.0, material=m["paint"], bow=0.4, sheer=0.2),
        rbox(9.4, 3.02, 0.18, at=(0, 0, 0.82), material=m["white"], r=0.04),
        rbox(6.0, 2.4, 0.1, at=(-0.6, 0, 1.0), material=m["deck"], r=0.02),
        rbox(3.2, 1.8, 0.55, at=(-0.2, 0, 1.05), material=m["white"], r=0.15),
        rbox(1.6, 1.82, 0.14, at=(-0.2, 0, 1.3), material=m["window"], r=0.02),
        lm_lib.cyl(0.09, 12, at=(0.9, 0, 1.0), material=m["chrome"], seg=8),
        lm_lib.cyl(0.07, 4.2, at=(0, 0, 0), material=m["chrome"], seg=8),
    ]
    boom = p[-1]
    boom.data.transform(Matrix.Rotation(-math.pi / 2, 4, "Y"))
    boom.data.transform(Matrix.Translation((0.9, 0, 2.6)))

    def sail(pts, material):
        bm = bmesh.new()
        vs = [bm.verts.new(v) for v in pts]
        bm.faces.new(vs)
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.06)
        return lm_lib._obj("sail", bm, material)

    p.append(sail([(0.8, 0, 2.7), (-3.2, 0, 2.7), (0.8, 0, 12.6)], m["sail"]))
    p.append(sail([(1.0, 0, 2.0), (4.6, 0, 1.4), (1.0, 0, 11.0)], m["sail"]))
    p.append(rbox(0.6, 0.06, 0.3, at=(0.8, 0, 12.4), material=m["red"], r=0.01))
    finish("boat_sail", p)
    # Yacht: two white decks with a dark glass band and a navy hull.
    p = [
        hull(16, 4.4, 1.8, material=m["paint"], bow=0.4, sheer=0.15),
        rbox(15.0, 4.42, 0.3, at=(0, 0, 1.55), material=m["white"], r=0.06),
        rbox(9.0, 3.8, 1.3, at=(-1.2, 0, 1.85), material=m["white"], r=0.25, seg=2),
        rbox(8.6, 3.84, 0.55, at=(-1.0, 0, 2.2), material=m["glass"], r=0.06),
        rbox(5.2, 3.2, 1.0, at=(-1.8, 0, 3.15), material=m["white"], r=0.25, seg=2),
        rbox(4.8, 3.24, 0.4, at=(-1.6, 0, 3.45), material=m["glass"], r=0.06),
        rbox(4.0, 3.6, 0.12, at=(-2.4, 0, 4.15), material=m["dark"], r=0.03),
        lm_lib.cyl(0.08, 1.6, at=(-1.4, 0, 4.2), material=m["chrome"], seg=6),
        rbox(3.0, 3.4, 0.12, at=(-6.2, 0, 1.85), material=m["deck"], r=0.02),
        rbox(1.6, 0.1, 0.4, at=(-2.8, 1.93, 2.0), material=m["window"], r=0.02),
        rbox(1.6, 0.1, 0.4, at=(-2.8, -1.93, 2.0), material=m["window"], r=0.02),
    ]
    finish("boat_yacht", p)
    # Tug: chunky red hull, black fenders, white wheelhouse, a striped stack.
    p = [
        hull(13, 5.0, 2.0, material=m["paint"], bow=0.3, sheer=0.12),
        rbox(12.4, 5.3, 0.6, at=(0, 0, 1.4), material=m["dark"], r=0.28, seg=2),
        rbox(10.4, 4.4, 0.12, at=(0, 0, 2.0), material=m["deck"], r=0.02),
        rbox(4.6, 3.4, 1.8, at=(0.6, 0, 2.05), material=m["white"], r=0.15),
        rbox(2.8, 3.0, 1.4, at=(1.2, 0, 3.85), material=m["white"], r=0.15),
        rbox(2.84, 3.04, 0.55, at=(1.2, 0, 4.4), material=m["window"], r=0.05),
        rbox(3.2, 3.4, 0.15, at=(1.2, 0, 5.25), material=m["dark"], r=0.04),
        lm_lib.cyl(0.55, 2.4, at=(-1.6, 0, 3.8), material=m["yellow"], seg=12),
        lm_lib.cyl(0.57, 0.5, at=(-1.6, 0, 5.4), material=m["dark"], seg=12),
        rbox(0.7, 0.7, 0.6, at=(-4.6, 0, 2.1), material=m["red"], r=0.12),
    ]
    finish("boat_tug", p)
    # Ferry: wide hull, two cabin decks ringed with lit windows, wheelhouse, funnel.
    p = [
        hull(40, 10, 3.0, material=m["paint"], bow=0.22, sheer=0.08),
        rbox(39, 10.1, 0.6, at=(0, 0, 2.6), material=m["white"], r=0.15),
        rbox(30, 9.0, 2.6, at=(-1, 0, 3.2), material=m["white"], r=0.4, seg=2),
        rbox(29.6, 9.04, 1.1, at=(-1, 0, 4.0), material=m["window"], r=0.08),
        rbox(22, 8.0, 2.4, at=(-2, 0, 5.8), material=m["white"], r=0.4, seg=2),
        rbox(21.6, 8.04, 1.0, at=(-2, 0, 6.5), material=m["window"], r=0.08),
        rbox(23, 8.6, 0.2, at=(-2, 0, 8.2), material=m["navy"], r=0.05),
        rbox(4.0, 6.0, 1.8, at=(7.5, 0, 8.2), material=m["white"], r=0.3),
        rbox(4.04, 6.04, 0.7, at=(7.5, 0, 8.9), material=m["glass"], r=0.05),
        lm_lib.cyl(1.0, 3.2, at=(-5, 0, 8.2), material=m["white"], seg=14, r2=0.85),
        lm_lib.cyl(1.02, 0.6, at=(-5, 0, 10.0), material=m["navy"], seg=14),
        rbox(38.6, 10.2, 0.5, at=(0, 0, 1.4), material=m["navy"], r=0.1),
    ]
    finish("boat_ferry", p)


# ---------------------------------------------------------------- trains


def build_trains(m):
    L, W, H = 20.0, 3.0, 3.6
    for name, cab in (("train_cab", True), ("train_car", False)):
        p = [
            rbox(L - (1.2 if cab else 0), W, H, at=(-0.6 if cab else 0, 0, 0.9), material=m["paint"], r=0.3, seg=2),
            rbox(L - (1.4 if cab else 0.4), W + 0.04, 0.9, at=(-0.7 if cab else 0, 0, 2.6), material=m["window"], r=0.06),
            rbox(L - (1.4 if cab else 0.4), W + 0.03, 0.25, at=(-0.7 if cab else 0, 0, 1.5), material=m["white"], r=0.04),
            rbox(L * 0.8, W * 0.75, 0.3, at=(0, 0, 4.45), material=m["grey"], r=0.1),
            rbox(L - 2, W * 0.8, 0.6, at=(0, 0, 0.35), material=m["dark"], r=0.08),
        ]
        for x in (L / 2 - 2.8, -L / 2 + 2.8):
            p.append(rbox(2.6, W * 0.85, 0.5, at=(x, 0, 0.25), material=m["dark"], r=0.08))
            for dx in (-0.7, 0.7):
                for s in (1, -1):
                    p += wheel(x + dx, s * 1.1, 0.42, 0.22, m, z=0.42)
        # Doors.
        for x in (-L / 4, L / 4):
            for s in (1, -1):
                p.append(rbox(1.2, 0.06, 2.4, at=(x, s * (W / 2 + 0.01), 1.3), material=m["grey"], r=0.03))
        if cab:
            # A rounded nose with a wide windscreen and headlamps.
            p.append(taper(2.4, W, 0.9, W * 0.85, H - 0.2, at=(L / 2 - 1.2, 0, 0.9), material=m["paint"], r=0.25, shift=-0.6))
            p.append(taper(0.9, W * 0.9, 0.3, W * 0.8, 1.0, at=(L / 2 - 0.6, 0, 3.0), material=m["glass"], r=0.05, shift=-0.35))
            p.append(rbox(0.3, W * 0.9, 0.35, at=(L / 2 + 0.05, 0, 1.0), material=m["yellow"], r=0.08))
            for s in (1, -1):
                p.append(rbox(0.12, 0.4, 0.3, at=(L / 2 + 0.18, s * 0.9, 1.6), material=m["head"], r=0.05))
            p.append(lm_lib.cyl(0.05, 1.2, at=(-2, 0, 4.7), material=m["dark"], seg=6))
        finish(name, p)


# ---------------------------------------------------------------- people


def build_people(m):
    # Body: shirt (painted), arms, head with hair. Legs are separate so they can step.
    p = [
        rbox(0.34, 0.46, 0.62, at=(0, 0, 0.82), material=m["paint"], r=0.12, seg=2),
        rbox(0.14, 0.14, 0.55, at=(0, 0.3, 0.86), material=m["paint"], r=0.06),
        rbox(0.14, 0.14, 0.55, at=(0, -0.3, 0.86), material=m["paint"], r=0.06),
        sphere(0.07, (0, 0.3, 0.84), m["skin"]),
        sphere(0.07, (0, -0.3, 0.84), m["skin"]),
        sphere(0.17, (0, 0, 1.6), m["skin"], sz=1.08),
        sphere(0.18, (-0.03, 0, 1.66), m["hair"], sx=1.0, sy=1.02, sz=0.8),
        rbox(0.12, 0.2, 0.08, at=(0, 0, 1.42), material=m["skin"], r=0.03),
    ]
    finish("person_body", p)
    legs = [
        rbox(0.18, 0.17, 0.82, at=(0, 0.11, 0.06), material=m["paint"], r=0.06),
        rbox(0.18, 0.17, 0.82, at=(0, -0.11, 0.06), material=m["paint"], r=0.06),
        rbox(0.3, 0.18, 0.1, at=(0.05, 0.11, 0), material=m["dark"], r=0.04),
        rbox(0.3, 0.18, 0.1, at=(0.05, -0.11, 0), material=m["dark"], r=0.04),
    ]
    finish("person_legs", legs)


# ---------------------------------------------------------------- birds and sky


def build_sky(m):
    # Gull: plump body, head, beak, tail and long bent wings (span 1.4 m).
    b = [
        sphere(0.11, (0, 0, 0), m["white"], sx=2.2, sz=0.9),
        sphere(0.08, (0.2, 0, 0.04), m["white"]),
        rbox(0.12, 0.04, 0.04, at=(0.31, 0, 0.02), material=m["beak"], r=0.01),
        taper(0.2, 0.16, 0.2, 0.04, 0.03, at=(-0.27, 0, 0.0), material=m["white"], r=0),
    ]
    for s in (1, -1):
        bm = bmesh.new()
        pts = [(0.08, 0.05 * s), (-0.1, 0.05 * s), (-0.08, 0.38 * s), (-0.16, 0.72 * s), (0.02, 0.4 * s)]
        vs = [bm.verts.new((x, y, 0.02)) for x, y in pts]
        bm.faces.new(vs if s > 0 else list(reversed(vs)))
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.02)
        w = lm_lib._obj("wing", bm, m["wing"])
        b.append(w)
        b.append(rbox(0.06, 0.12, 0.02, at=(-0.13, 0.66 * s, 0.015), material=m["dark"], r=0.005))
    finish("bird", b)

    # Airliner (about 38 m): white body, blue tail, engines, lit windows.
    a = [
        lm_lib.cyl(1.9, 30, at=(0, 0, 0), material=m["white"], seg=16),
        sphere(1.9, (15, 0, 0), m["white"], sx=2.0, seg=16),
        sphere(1.9, (-15, 0, 0), m["white"], sx=2.4, sz=0.8, seg=16),
    ]
    a[0].data.transform(Matrix.Translation((0, 0, -15)))
    a[0].data.transform(Matrix.Rotation(math.pi / 2, 4, "Y"))
    a.append(taper(7.0, 34, 2.5, 34, 0.35, at=(0.5, 0, -0.9), material=m["grey"], r=0.1, shift=-3.0))
    a.append(taper(3.0, 12, 1.4, 12, 0.25, at=(-17, 0, 0.6), material=m["grey"], r=0.05, shift=-1.0))
    a.append(taper(6.0, 0.35, 2.4, 0.35, 7, at=(-16, 0, 1.0), material=m["blue"], r=0.08, shift=-3.0))
    a.append(rbox(24, 3.84, 0.35, at=(-0.5, 0, 0.35), material=m["window"], r=0.05))
    a.append(rbox(26, 3.86, 0.25, at=(-0.5, 0, -0.5), material=m["blue"], r=0.05))
    for s in (1, -1):
        e = lm_lib.cyl(0.9, 4.2, at=(0, 0, 0), material=m["grey"], seg=12)
        e.data.transform(Matrix.Translation((0, 0, -2.1)))
        e.data.transform(Matrix.Rotation(math.pi / 2, 4, "Y"))
        e.data.transform(Matrix.Translation((2.5, s * 6.5, -1.7)))
        a.append(e)
        a.append(rbox(0.4, 0.4, 0.4, at=(-1.5, s * 16.8, -0.9), material=m["tail"] if s > 0 else m["green"], r=0.1))
    finish("plane", a)

    # Hot-air balloon (about 20 m): striped envelope, ropes, wicker basket.
    stripes = [m["red"], m["yellow"], m["blue"], m["white"], m["green"], m["orange"]]
    parts = []
    n = 12
    for i in range(n):
        bm = bmesh.new()
        prof = [(0.0, 20.0), (3.6, 19.3), (6.2, 17.2), (7.3, 14.2), (7.0, 11.0), (5.6, 8.0), (3.4, 5.6), (1.6, 4.4)]
        a0, a1 = i / n * 2 * math.pi, (i + 1) / n * 2 * math.pi
        cols = []
        for a_ in (a0, (a0 + a1) / 2, a1):
            cols.append([bm.verts.new((r * math.cos(a_), r * math.sin(a_), z)) for r, z in prof])
        for c in range(2):
            for k in range(len(prof) - 1):
                bm.faces.new([cols[c][k], cols[c + 1][k], cols[c + 1][k + 1], cols[c][k + 1]])
        bm.normal_update()
        parts.append(lm_lib._obj("gore", bm, stripes[i % len(stripes)]))
    for k in range(4):
        a_ = k * math.pi / 2 + math.pi / 4
        parts.append(lm_lib.tube([(1.5 * math.cos(a_), 1.5 * math.sin(a_), 4.4), (0.7 * math.cos(a_), 0.7 * math.sin(a_), 1.4)], 0.05, material=m["dark"], seg=4))
    parts.append(rbox(1.6, 1.6, 1.3, at=(0, 0, 0), material=m["wicker"], r=0.12))
    parts.append(rbox(1.7, 1.7, 0.15, at=(0, 0, 1.25), material=m["dark"], r=0.05))
    finish("balloon", parts)

    # Factory chimney (1 m tall when built; the app stretches it): brick,
    # a red-and-white banded top and a dark lip.
    c = [
        lm_lib.cyl(0.5, 1.0, at=(0, 0, 0), material=m["brick"], seg=16, r2=0.36),
        lm_lib.cyl(0.39, 0.05, at=(0, 0, 0.84), material=m["white"], seg=16),
        lm_lib.cyl(0.385, 0.05, at=(0, 0, 0.9), material=m["red"], seg=16),
        lm_lib.cyl(0.38, 0.03, at=(0, 0, 0.98), material=m["dark"], seg=16),
        lm_lib.cyl(0.7, 0.06, at=(0, 0, 0), material=m["grey"], seg=16),
    ]
    finish("chimney", c)


# ---------------------------------------------------------------- run


def preview(path):
    """Renders every prop in a grid, paint shown red, for checking by eye."""
    sc = bpy.context.scene
    paint = bpy.data.materials["paint"].node_tree.nodes["Principled BSDF"]
    paint.inputs["Base Color"].default_value = (0.7, 0.05, 0.04, 1)
    obs = [o for o in sc.objects if o.type == "MESH"]
    cols = 7
    for i, o in enumerate(obs):
        s = 3.6 / max(o.dimensions)
        o.scale = (s, s, s)
        o.location = ((i % cols) * 5.0, -(i // cols) * 5.0, 0)
        o.rotation_euler = (0, 0, 0.5)
    rows = (len(obs) + cols - 1) // cols
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = cols * 5.0
    c = Vector(((cols - 1) * 2.5, -(rows - 1) * 2.5, 0.5))
    d = Vector((0.0, -1, 0.9)).normalized()
    cam.location = c + d * 80
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_end = 300
    sc.collection.objects.link(cam)
    sc.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (0.6, 0.3, 0.9)
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("w")
    w.color = (0.8, 0.82, 0.85)
    sc.world = w
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 24
    sc.cycles.device = "CPU"
    sc.render.resolution_x = 2100
    sc.render.resolution_y = int(2100 * rows / cols * 0.8)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    lm_lib.reset()
    m = M()
    build_cars(m)
    build_boats(m)
    build_trains(m)
    build_people(m)
    build_sky(m)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(OUT),
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in obs:
        print(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(v, 2) for v in o.dimensions])
    print("kb", os.path.getsize(OUT) // 1024)
    if os.environ.get("PREVIEW_DIR"):
        preview(os.path.join(os.environ["PREVIEW_DIR"], "props.png"))
