"""Hong Kong landmarks: Central, Sheung Wan, Sai Ying Pun and West Kowloon.

Built to published dimensions (Wikipedia, Foster + Partners, Pei Cobb Freed,
Cesar Pelli, Herzog & de Meuron, the Antiquities and Monuments Office).
Proportions the sources leave out follow Wikimedia Commons reference photos.
"""

import math

import bmesh

from lm_lib import (
    _obj,
    arch_cutter,
    box,
    cyl,
    dome,
    frustum,
    gable,
    loft,
    mat,
    ngon,
    prism,
    pyramid,
    text,
    tube,
    windows,
)


def solid(bottom, z0, tops, material, name="solid"):
    """An upright solid over a 2D outline (counter-clockwise) whose top corners
    each have their own height: sloped and wedge-shaped roofs."""
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, z0)) for x, y in bottom]
    hi = [bm.verts.new((x, y, z)) for (x, y), z in zip(bottom, tops)]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    n = len(lo)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


def _trees(points, h, leaf, r=None):
    trunk = mat("hk-trunk", "#5a4636", 0.9)
    for x, y, z in points:
        cyl(0.2, h * 0.45, at=(x, y, z), material=trunk, seg=5)
        dome(r or h * 0.35, at=(x, y, z + h * 0.4), material=leaf, squash=1.2, seg=8)


# ---------------------------------------------------------------- Sheung Wan and Sai Ying Pun


def western_market():
    """1906. An Edwardian market hall of red brick banded with granite, about
    41 × 26 m and three storeys, with a square corner tower at each corner."""
    brick = mat("wm-brick", "#a8482f", 0.9)
    stone = mat("wm-stone", "#e2d8c4", 0.85)
    roof = mat("wm-roof", "#6f6a63", 0.8)
    glass = mat("wm-glass", "#3a4447", 0.3, 0.2)
    L, D, H = 41.0, 26.0, 15.0
    box(L, D, H, at=(0, 0, 0), material=brick, name="hall")
    box(L + 0.4, D + 0.4, 1.4, at=(0, 0, 0), material=stone, name="plinth")
    for z in (5.0, 10.0, H - 1.0):
        box(L + 0.3, D + 0.3, 0.6 if z < H - 1 else 1.0, at=(0, 0, z), material=stone, name="band")
    # Arched windows with stone keystones on all faces, three floors.
    for f, (z0, h) in enumerate(((1.6, 3.0), (6.0, 3.2), (11.0, 2.8))):
        for i in range(8):
            x = -L / 2 + 6 + i * (L - 12) / 7
            for fy in (-1, 1):
                w = arch_cutter(1.6, h, 0.3, at=(x, fy * (D / 2 + 0.05), z0), pointed=False, axis="y")
                w.data.materials.append(glass)
                box(2.2, 0.2, 0.4, at=(x, fy * (D / 2 + 0.12), z0 + h), material=stone, name="keystone")
        for i in range(4):
            y = -D / 2 + 6 + i * (D - 12) / 3
            for fx in (-1, 1):
                w = arch_cutter(1.6, h, 0.3, at=(fx * (L / 2 + 0.05), y, z0), pointed=False, axis="x")
                w.data.materials.append(glass)
    # Main entrance arch on the long front.
    box(8, 0.6, 9, at=(0, -D / 2 - 0.3, 0), material=stone, name="portal")
    e = arch_cutter(4.2, 6.5, 0.4, at=(0, -D / 2 - 0.65, 0), pointed=False, axis="y")
    e.data.materials.append(glass)
    # Hipped roof and four corner towers with stone quoins and caps.
    frustum(L - 1, D - 1, L - 12, 4, 4.5, at=(0, 0, H), material=roof, name="roof")
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * (L / 2 - 2.6), sy * (D / 2 - 2.6)
            box(5.6, 5.6, H + 4.5, at=(cx, cy, 0), material=brick, name="tower")
            for k in (-1, 1):
                for kk in (-1, 1):
                    box(0.6, 0.6, H + 4.5, at=(cx + k * 2.7, cy + kk * 2.7, 0), material=stone, name="quoin")
            box(6.2, 6.2, 0.8, at=(cx, cy, H + 4.5), material=stone, name="tower-cornice")
            frustum(5.8, 5.8, 3.0, 3.0, 2.0, at=(cx, cy, H + 5.3), material=roof, name="tower-cap")
            cyl(0.8, 1.0, at=(cx, cy, H + 7.3), material=stone, seg=8)
            dome(0.8, at=(cx, cy, H + 8.3), material=stone, seg=8)


def sun_yat_sen_park():
    """Sun Yat Sen Memorial Park on the Sai Ying Pun waterfront: lawns, a
    promenade along the harbour (+y), palms and banyans, the bronze statue and
    the low sports centre and pool at the east end."""
    lawn = mat("sys-lawn", "#5f9446", 0.9)
    path = mat("sys-path", "#c9bfae", 0.9)
    deck = mat("sys-deck", "#a7a29a", 0.9)
    rail = mat("sys-rail", "#d9d9d4", 0.6, 0.3)
    leaf = mat("sys-leaf", "#3f6d36", 0.85)
    palm = mat("sys-palm", "#4f7a3c", 0.85)
    bronze = mat("sys-bronze", "#5b4a36", 0.5, 0.5)
    white = mat("sys-white", "#ecebe6", 0.8)
    glass = mat("sys-glass", "#5c7584", 0.2, 0.3)
    pool = mat("sys-pool", "#5fb3c9", 0.2)
    prism([(-110, -30), (60, -30), (60, 22), (-110, 22)], 0.2, material=lawn, name="lawn")
    box(240, 8, 0.4, at=(-20, 26, 0), material=path, name="promenade")
    box(240, 0.15, 1.1, at=(-20, 30, 0.4), material=rail, name="rail")
    for x in range(-100, 60, 40):
        box(1.4, 52, 0.25, at=(x + 5, -4, 0.05), material=path, name="walk")
    # Statue of Dr Sun Yat-sen on a plinth.
    cyl(5, 0.3, at=(-40, 0, 0.2), material=white, seg=20)
    box(2.4, 2.4, 4.2, at=(-40, 0, 0.5), material=mat("sys-granite", "#8d8d89", 0.8), name="plinth")
    cyl(0.75, 3.0, at=(-40, 0, 4.7), material=bronze, seg=8, r2=0.55)
    dome(0.45, at=(-40, 0, 7.9), material=bronze, seg=8)
    # Sports centre and pool at the east end.
    box(46, 34, 14, at=(86, -6, 0), material=white, name="sports-centre")
    box(46.2, 34.2, 4, at=(86, -6, 6), material=glass, name="sports-glass")
    frustum(46, 34, 40, 28, 3, at=(86, -6, 14), material=mat("sys-roof", "#9fa5a6", 0.7), name="roof")
    box(25, 14, 0.3, at=(40, -14, 0.2), material=pool, name="pool")
    box(28, 17, 0.2, at=(40, -14, 0.05), material=deck, name="pool-deck")
    # Banyans along the paths and palms on the promenade.
    _trees([(x, y, 0.2) for x in range(-100, 40, 16) for y in (-24, 14)], 11, leaf, r=4.6)
    for x in range(-130, 100, 12):
        cyl(0.25, 9, at=(x, 23, 0.4), material=mat("hk-trunk", "#5a4636", 0.9), seg=5)
        dome(2.4, at=(x, 23, 9.4), material=palm, squash=0.45, seg=8)


# ---------------------------------------------------------------- Central


def two_ifc():
    """2003, Cesar Pelli. 412 m, 88 storeys: a square of about 57 m with
    chamfered corners, stepping in four times toward a crown of upright fins
    round an open top. Silvery glass with pale vertical mullion stripes."""
    glass = mat("ifc-glass", "#b4c0c8", 0.15, 0.45)
    stripe = mat("ifc-stripe", "#dfe3e4", 0.45, 0.4)
    crown = mat("ifc-crown", "#e7e8e6", 0.45, 0.4)

    def plan(h, c):
        return [(h - c, -h), (h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h)]

    stages = [(0, 250, 28.5, 7.0), (250, 290, 27.0, 7.5), (290, 322, 25.0, 7.5), (322, 350, 23.0, 7.5), (350, 374, 21.0, 7.0), (374, 395, 18.5, 6.0)]
    for z0, z1, h, c in stages:
        loft(plan(h, c), plan(h, c), z0, z1, material=glass, name="stage")
        # Vertical stripes up each face and at the chamfers.
        for k in range(-3, 4):
            u = k * (h - c) / 3.4
            for x, y, rx in ((u, -h - 0.1, 0), (u, h + 0.1, 0), (-h - 0.1, u, 1), (h + 0.1, u, 1)):
                box(0.6 if not rx else 0.25, 0.25 if not rx else 0.6, z1 - z0, at=(x, y, z0), material=stripe, name="mullion")
        loft(plan(h + 0.4, c), plan(h + 0.4, c), z1 - 1.0, z1, material=stripe, name="setback")
    # The crown: tall fins round the top, leaning out slightly, like an open hand.
    h = 18.5
    for i, (x, y) in enumerate(plan(h, 6.0)):
        nx, ny = plan(h, 6.0)[(i + 1) % 8]
        for t in (0.2, 0.5, 0.8):
            px, py = x + (nx - x) * t, y + (ny - y) * t
            tube([(px, py, 395), (px * 1.06, py * 1.06, 412)], 0.7, crown, seg=4, name="fin")
    loft(plan(17, 5.5), plan(17, 5.5), 395, 398, material=crown, name="crown-ring")
    # The podium (the IFC mall) at the foot.
    box(90, 70, 22, at=(0, -10, 0), material=mat("ifc-podium", "#c4c7c6", 0.6), name="podium")


def the_center():
    """1998. 346 m, 73 storeys: a steel-framed square tower with stepped,
    notched corners, dark blue-grey glass and white floor bands, a stepped
    crown and a mast. At night its bands glow in colour."""
    glass = mat("tc-glass", "#4a5f73", 0.15, 0.45)
    band = mat("tc-band", "#d6dadc", 0.5, 0.4, glow=0.15)
    steel = mat("tc-steel", "#b7bcbf", 0.45, 0.6)
    h = 24.0
    n = 5  # notch depth in steps

    def plan(h, notch):
        p = []
        for qx, qy in ((1, -1), (1, 1), (-1, 1), (-1, -1)):
            # Each corner is stepped in: a re-entrant notch.
            p += [(qx * h, qy * (h - notch)), (qx * (h - notch), qy * (h - notch)), (qx * (h - notch), qy * h)] if qx * qy < 0 else [(qx * (h - notch), qy * h), (qx * (h - notch), qy * (h - notch)), (qx * h, qy * (h - notch))]
        return p

    outline = plan(h, 4.5)
    prism(outline, 300, material=glass, name="shaft")
    for z in range(8, 300, 12):
        prism(plan(h + 0.15, 4.5), 0.6, z0=z, material=band, name="band")
    # Stepped crown and the mast.
    prism(plan(h - 2, 4), 14, z0=300, material=glass, name="crown1")
    prism(plan(h - 5, 3.5), 10, z0=314, material=glass, name="crown2")
    prism(plan(h - 8, 3), 8, z0=324, material=steel, name="crown3")
    for z in (313.4, 323.4):
        prism(plan(h - 1.6 - (z - 313.4) * 0.3, 4), 0.6, z0=z, material=band, name="crown-band")
    cyl(1.0, 16, at=(0, 0, 332), material=steel, seg=8, r2=0.3)


def observation_wheel():
    """2014. A 60 m white wheel with 42 gondolas on the Central harbourfront.
    The wheel turns in the x–z plane."""
    white = mat("ow-white", "#eef0ef", 0.4, 0.4)
    steel = mat("ow-steel", "#b9bfc2", 0.45, 0.6)
    gondola = mat("ow-gondola", "#e6e8e6", 0.3, 0.2)
    glass = mat("ow-glass", "#5e7583", 0.2, 0.3)
    base = mat("ow-base", "#b7b0a5", 0.85)
    R, hub = 30.0, 34.0
    for y in (-1.6, 1.6):
        ring = [(R * math.cos(a), y, hub + R * math.sin(a)) for a in [i * 2 * math.pi / 48 for i in range(49)]]
        tube(ring, 0.45, white, seg=6, name="rim")
        for i in range(21):
            a = i * 2 * math.pi / 21
            tube([(0, y * 0.4, hub), (R * math.cos(a), y, hub + R * math.sin(a))], 0.12, steel, seg=4, name="spoke")
    for i in range(42):
        a = i * 2 * math.pi / 42
        x, z = R * math.cos(a), hub + R * math.sin(a)
        box(2.4, 2.6, 2.6, at=(x, 0, z - 3.0), material=gondola, name="gondola")
        box(2.5, 2.7, 1.2, at=(x, 0, z - 2.4), material=glass, name="gondola-glass")
    hubd = cyl(5.0, 1.2, at=(0, 0, 0), material=white, seg=24)
    hubd.rotation_euler = (math.pi / 2, 0, 0)
    hubd.location = (0, 0.6, hub)
    for s in (-1, 1):
        for y in (-5, 5):
            tube([(s * 22, y * 1.6, 0), (0, y * 0.4, hub)], 0.9, white, seg=8, name="leg")
    box(40, 22, 3, at=(0, -14, 0), material=base, name="terminal")


def hsbc_main_building():
    """1985, Foster Associates. 178.8 m. Eight steel masts in two rows carry
    five tiers of suspension trusses ('coat hangers'); three bays step down
    from the tallest in the middle. Grey steel and glass; open plaza
    underneath. Front faces −y (Statue Square)."""
    steel = mat("hsbc-steel", "#d5d9db", 0.45, 0.5)
    steel_dk = mat("hsbc-steel-dk", "#a9b0b4", 0.5, 0.5)
    glass = mat("hsbc-glass", "#8d9ba3", 0.15, 0.45)
    plaza = mat("hsbc-plaza", "#b9b6ae", 0.9)
    W, D = 72.0, 55.0
    # Bays across the front (x), each with its own height.
    bays = [(-24, 16, 132), (0, 32, 179), (24, 16, 156)]
    tiers = [(36, 48), (60, 72), (84, 96), (108, 120), (132, 144), (156, 168)]
    prism([(-W / 2 - 4, -D / 2 - 14), (W / 2 + 4, -D / 2 - 14), (W / 2 + 4, D / 2 + 2), (-W / 2 - 4, D / 2 + 2)], 0.3, material=plaza, name="plaza")
    for cx, w, top in bays:
        # The floors hang from 12 m above the plaza (the open public space under the building).
        box(w, D, top - 12, at=(cx, 0, 12), material=glass, name="bay")
        box(w + 0.4, D + 0.4, 1.2, at=(cx, 0, top - 1.2), material=steel, name="bay-top")
    # Masts: two rows (front, back) of four, each a pair of tubes.
    mx = [-28, -12, 12, 28]
    for x in mx:
        for y in (-D / 2 - 1.2, D / 2 + 1.2):
            top = 179 if abs(x) < 20 else (132 if x < 0 else 156)
            for dx in (-1.1, 1.1):
                cyl(0.9, top + 2, at=(x + dx, y, 0), material=steel, seg=8)
            # Rungs between the pair.
            for z in range(6, int(top), 6):
                box(2.2, 0.5, 0.4, at=(x, y, z), material=steel_dk, name="rung")
    # Coat-hanger trusses spanning between the masts at each tier, front and back.
    for z0, z1 in tiers:
        for y in (-D / 2 - 1.6, D / 2 + 1.6):
            for a, b in ((-28, -12), (-12, 12), (12, 28)):
                tx = (a + b) / 2
                top = 179 if abs(tx) < 20 else (132 if tx < 0 else 156)
                if z1 > top:
                    continue
                tube([(a, y, z1), (b, y, z1)], 0.6, steel, seg=6, name="chord")
                tube([(a, y, z1), (tx, y, z0)], 0.55, steel, seg=6, name="hanger")
                tube([(b, y, z1), (tx, y, z0)], 0.55, steel, seg=6, name="hanger")
                tube([(tx, y, z0), (tx, y, z1)], 0.4, steel, seg=6, name="post")
            # Cantilevers out to the building edges.
            for a, b in ((-28, -W / 2 + 0.5), (28, W / 2 - 0.5)):
                if z1 <= (132 if a < 0 else 156):
                    tube([(a, y, z1), (b, y, z0 + 4)], 0.45, steel, seg=6, name="cantilever")
    # Crane and helipad structures on top of the middle bay.
    box(12, 12, 6, at=(0, 6, 179), material=steel_dk, name="plant")
    tube([(0, -10, 185), (0, 18, 185)], 0.35, steel, seg=6)


def bank_of_china_tower():
    """1990, I. M. Pei. 315 m roof, 367 m to the mast tips. A 52 m square split on
    its diagonals into four triangular shafts that stop at different heights,
    each ending in a sloped glass top; giant white X braces on every face."""
    glass = mat("boc-glass", "#8fb0c4", 0.12, 0.5)
    frame = mat("boc-frame", "#eceeed", 0.4, 0.4)
    stone = mat("boc-granite", "#a8a39c", 0.85)
    h = 26.0
    c = (0.0, 0.0)
    # Quadrants: (corner A, corner B), top height, which corner the slope climbs to.
    quads = [
        (((-h, -h), (h, -h)), 128.0),  # south
        (((h, -h), (h, h)), 178.0),  # east
        (((-h, h), (-h, -h)), 230.0),  # west
        (((h, h), (-h, h)), 305.0),  # north: the tallest
    ]
    for (a, b), top in quads:
        pts = [c, a, b]
        # The top slopes up toward the centre (a triangular glass roof).
        solid(pts, 0, [top + 10, top - 6, top - 6], glass, name="shaft")
    # The tallest shaft's sloping top rises to the roof and the two masts.
    for dx in (-3.5, 3.5):
        cyl(0.9, 52, at=(dx, 3, 315), material=frame, seg=8, r2=0.25)
    # Outer frame: corner columns and the X braces, one X per 13-storey module.
    face_tops = {"s": 128, "e": 178, "w": 230, "n": 305}
    faces = {
        "s": ((-h, -h - 0.2), (h, -h - 0.2)),
        "e": ((h + 0.2, -h), (h + 0.2, h)),
        "n": ((h, h + 0.2), (-h, h + 0.2)),
        "w": ((-h - 0.2, h), (-h - 0.2, -h)),
    }
    # A face belongs to two shafts' heights only along its own triangle; the tower's
    # faces read their full width up to that quadrant's top.
    for k, ((ax, ay), (bx, by)) in faces.items():
        top = face_tops[k]
        z = 0.0
        step = 52.0
        while z + 8 < top - 6:
            z1 = min(z + step, top - 6)
            tube([(ax, ay, z), (bx, by, z1)], 0.55, frame, seg=4, name="brace")
            tube([(bx, by, z), (ax, ay, z1)], 0.55, frame, seg=4, name="brace")
            tube([(ax, ay, z1), (bx, by, z1)], 0.5, frame, seg=4, name="ring")
            z = z1
    for (x, y), top in (((-h, -h), 230), ((h, -h), 178), ((h, h), 305), ((-h, h), 305)):
        box(1.4, 1.4, top - 6, at=(x, y, 0), material=frame, name="corner")
    # X braces on the inner (diagonal) faces too, where a shaft rises above its neighbour.
    for (a_, b_), top in quads:
        for p, q in ((c, a_), (b_, c)):
            z = 0.0
            while z + 8 < top - 6:
                z1 = min(z + 52.0, top - 6)
                tube([(p[0], p[1], z), (q[0], q[1], z1)], 0.5, frame, seg=4, name="brace")
                tube([(q[0], q[1], z), (p[0], p[1], z1)], 0.5, frame, seg=4, name="brace")
                z = z1
    # Diagonal frame lines where the shafts meet.
    for (x, y), top in (((-h, -h), 128), ((h, -h), 178), ((h, h), 305), ((-h, h), 230)):
        tube([(x, y, top - 6), (0, 0, top + 10)], 0.45, frame, seg=4, name="ridge")
    # Granite podium.
    prism([(-38, -38), (38, -38), (38, 38), (-38, 38)], 9, material=stone, name="podium")


def m_plus():
    """2021, Herzog & de Meuron. An inverted T: a wide floating podium about
    130 × 100 m and 20 m up, carrying a thin slab tower 66 m tall and 110 m
    long, clad in dark green terracotta louvres; the tower's harbour face
    (−y) is an LED screen."""
    louvre = mat("mp-louvre", "#4e6a5c", 0.7)
    louvre_dk = mat("mp-louvre-dk", "#3c5549", 0.7)
    glass = mat("mp-glass", "#3d4d54", 0.2, 0.3)
    screen = mat("mp-screen", "#2a3238", 0.5, glow=0.15)
    concrete = mat("mp-concrete", "#b9b5ad", 0.85)
    # Lifted podium on a recessed glass ground floor.
    box(110, 80, 7, at=(0, 0, 0), material=glass, name="ground")
    box(130, 100, 13, at=(0, 0, 7), material=louvre, name="podium")
    for i in range(65):
        x = -64 + i * 2
        box(0.25, 100.4, 12.2, at=(x, 0, 7), material=louvre_dk, name="louvre")
    box(130.4, 100.4, 0.6, at=(0, 0, 19.4), material=concrete, name="podium-roof")
    # The slab tower, set toward the back.
    box(110, 13, 46, at=(0, 12, 20), material=louvre, name="tower")
    for i in range(55):
        x = -54 + i * 2
        box(0.25, 13.4, 45.4, at=(x, 12, 20), material=louvre_dk, name="louvre")
    box(104, 0.3, 40, at=(0, 12 - 6.7, 23), material=screen, name="screen")
    box(110.4, 13.4, 0.6, at=(0, 12, 66), material=concrete, name="tower-roof")


MODELS = {
    "western-market": western_market,
    "sun-yat-sen-park": sun_yat_sen_park,
    "two-ifc": two_ifc,
    "the-center-hk": the_center,
    "hk-observation-wheel": observation_wheel,
    "hsbc-main-building": hsbc_main_building,
    "bank-of-china-tower": bank_of_china_tower,
    "m-plus": m_plus,
}
