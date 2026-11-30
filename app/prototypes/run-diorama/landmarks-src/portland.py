"""Portland, Oregon: the downtown Willamette bridges and two downtown icons.

Built to published dimensions (Wikipedia, Multnomah County bridge pages,
the Historic American Engineering Record). Proportions the sources leave out
follow Wikimedia Commons reference photos. Bridges run along x (west → east)
with the origin between their two moving-span towers or piers.
"""

import math

from lm_lib import arch_cutter, box, cyl, dome, frustum, gable, mat, prism, pyramid, text, tube, windows

from nyc_brooklyn import _lattice


def _truss_span(x0, x1, y, z0, h, material, r=0.3, curved=False):
    """A through truss on one side: chords, verticals and diagonals. `curved`
    raises the top chord in a Parker arc."""
    n = max(4, int(abs(x1 - x0) / 8))
    top = []
    for i in range(n + 1):
        t = i / n
        hh = h * (0.7 + 0.3 * math.sin(math.pi * t)) if curved else h
        top.append((x0 + (x1 - x0) * t, y, z0 + hh))
    tube([(x0, y, z0), (x1, y, z0)], r * 1.4, material, seg=4, name="bottom-chord")
    tube(top, r * 1.4, material, seg=4, name="top-chord")
    for i in range(n + 1):
        x, _, zt = top[i]
        tube([(x, y, z0), (x, y, zt)], r, material, seg=4, name="vertical")
        if i < n:
            a, b = (top[i], (top[i + 1][0], y, z0)) if i < n / 2 else ((x, y, z0), top[i + 1])
            tube([a, b], r, material, seg=4, name="diagonal")
    tube([(x0, y, z0), top[0]], r * 1.3, material, seg=4)
    tube([(x1, y, z0), top[-1]], r * 1.3, material, seg=4)


def _lift_tower(x, w, h, z_deck, steel, cap, name="tower"):
    """A vertical-lift tower: two braced legs either side of the deck, a
    machinery house on top, and the counterweight hanging inside."""
    for y in (-w / 2, w / 2):
        for dx in (-2.5, 2.5):
            box(1.0, 1.0, h, at=(x + dx, y, 0), material=steel, name="leg")
        for z in range(int(z_deck), int(h) - 3, 6):
            tube([(x - 2.5, y, z), (x + 2.5, y, z + 6)], 0.2, steel, seg=4)
            tube([(x + 2.5, y, z), (x - 2.5, y, z + 6)], 0.2, steel, seg=4)
        box(6.4, 3.0, 5.0, at=(x, y, h - 14), material=cap, name="counterweight")
    box(7, w + 3, 1.0, at=(x, 0, h - 1), material=steel, name="tower-top")
    for z in (z_deck + 10, h - 6):
        box(1.0, w, 1.0, at=(x, 0, z), material=steel, name="portal")
    box(6, w * 0.4, 3.2, at=(x, 0, h), material=cap, name="machinery-house")


def hawthorne_bridge():
    """1910, Waddell & Harrington. The oldest vertical-lift bridge in use: five
    Pratt through-truss spans and a 74 m lift span between two 50 m towers,
    the deck about 15 m above the river. Painted green, with red trim."""
    green = mat("hw-green", "#3f6b4c", 0.6, 0.3)
    red = mat("hw-red", "#9c3b2f", 0.6, 0.2)
    concrete = mat("hw-concrete", "#a9a398", 0.9)
    road = mat("hw-road", "#4d4b48", 0.95)
    walk = mat("hw-walk", "#9b968c", 0.9)
    zd, W, span = 15.0, 18.0, 74.0
    spans = [(-span * 1.5, -span / 2)] + [(-span / 2 + 0.0, span / 2)] + [(span / 2 + i * 72.0, span / 2 + (i + 1) * 72.0) for i in range(4)]
    for k, (a, b) in enumerate(spans):
        for y in (-W / 2 + 2.5, W / 2 - 2.5):
            _truss_span(a + 1, b - 1, y, zd - 0.6, 12.0 if k != 1 else 11.0, green, r=0.28, curved=(k != 1))
        for z in (zd + 11.5,):
            for i in range(int((b - a) / 9)):
                box(0.4, W - 5, 0.4, at=(a + 4 + i * 9, 0, z), material=green, name="sway")
    # Piers between the spans.
    for x in [a for a, b in spans] + [spans[-1][1]]:
        box(8, W + 2, zd - 1.4, at=(x, 0, 0), material=concrete, name="pier")
    x0, x1 = spans[0][0] - 30, spans[-1][1] + 40
    L = x1 - x0
    box(L, W - 5, 0.9, at=((x0 + x1) / 2, 0, zd - 0.9), material=green, name="deck")
    box(L, W - 6, 0.12, at=((x0 + x1) / 2, 0, zd), material=road, name="road")
    for s in (-1, 1):
        # Cantilevered sidewalks outside the trusses.
        box(L, 3.2, 0.3, at=((x0 + x1) / 2, s * (W / 2 + 0.8), zd - 0.2), material=walk, name="walk")
        box(L, 0.12, 1.2, at=((x0 + x1) / 2, s * (W / 2 + 2.4), zd), material=green, name="rail")
    # Approach girders on concrete bents at both ends.
    for x in list(range(int(x0), int(spans[0][0]), 12)) + list(range(int(spans[-1][1]) + 12, int(x1), 12)):
        box(2, W - 4, zd - 1, at=(x, 0, 0), material=concrete, name="bent")
    for x in (-span / 2, span / 2):
        _lift_tower(x, W - 3, 50.0, zd, green, red)


def morrison_bridge():
    """1958. A double-leaf Chicago-type bascule, 86.6 m between its two big
    concrete piers, each with a small operator's house; the deck 21 m above the
    river on steel girder spans. Grey steel and pale concrete."""
    steel = mat("mo-steel", "#8f979b", 0.55, 0.4)
    concrete = mat("mo-concrete", "#c3bdb1", 0.9)
    road = mat("mo-road", "#4d4b48", 0.95)
    glass = mat("mo-glass", "#4a5458", 0.3, 0.2)
    zd, W, main = 21.0, 27.0, 86.6
    for s in (-1, 1):
        x = s * (main / 2 + 14)
        box(28, W + 4, zd - 2.5, at=(x, 0, 0), material=concrete, name="bascule-pier")
        box(28.6, W + 4.6, 1.2, at=(x, 0, zd - 3.7), material=concrete, name="pier-cornice")
        # Operator house on the upstream side.
        box(7, 6, 5, at=(x, -(W / 2 + 3), zd), material=concrete, name="operator")
        box(7.2, 0.2, 1.6, at=(x, -(W / 2 + 6.05), zd + 2.6), material=glass, name="operator-win")
        box(8, 7, 0.5, at=(x, -(W / 2 + 3), zd + 5), material=steel, name="operator-roof")
    # Bascule leaves: deep plate girders, closed, meeting at mid-span.
    for s in (-1, 1):
        for y in (-W / 2 + 2, -4, 4, W / 2 - 2):
            box(main / 2 + 1, 0.6, 4.2, at=(s * main / 4, y, zd - 4.2), material=steel, name="leaf-girder")
    # Approach spans on concrete columns.
    for s in (-1, 1):
        x = s * (main / 2 + 28)
        while abs(x) < 200:
            for y in (-W / 2 + 3, W / 2 - 3):
                cyl(1.2, zd - 2.2, at=(x, y, 0), material=concrete, seg=10)
            box(3, W, 1.2, at=(x, 0, zd - 3.4), material=concrete, name="cap")
            x += s * 30
    box(400, W, 1.0, at=(0, 0, zd - 1.0), material=steel, name="deck")
    box(400, W - 6, 0.12, at=(0, 0, zd), material=road, name="road")
    for y in (-W / 2, W / 2):
        box(400, 0.3, 1.2, at=(0, y, zd), material=concrete, name="parapet")


def burnside_bridge():
    """1926. A double-leaf bascule of 77 m with two Italian Renaissance
    operator towers (tan concrete, red tile roofs) on its piers, ornate lamp
    posts, and steel deck-truss approaches; the deck about 20 m up."""
    steel = mat("bu-steel", "#7f888c", 0.55, 0.4)
    concrete = mat("bu-concrete", "#cfc2a6", 0.9)
    tile = mat("bu-tile", "#4f6e5a", 0.8)
    road = mat("bu-road", "#4d4b48", 0.95)
    glass = mat("bu-glass", "#3c4549", 0.3, 0.2)
    lamp = mat("bu-lamp", "#2f3332", 0.6, 0.4)
    light = mat("bu-light", "#f1e6c4", 0.4, glow=1.0)
    zd, W, main = 20.0, 26.0, 77.0
    for s in (-1, 1):
        x = s * (main / 2 + 12)
        box(24, W + 4, zd - 2, at=(x, 0, 0), material=concrete, name="pier")
        # Operator tower on the downstream (+y) side of each pier... and upstream on the other.
        ty = (W / 2 + 3.0) * s
        box(7.5, 7.5, 14, at=(x, ty, zd - 2), material=concrete, name="operator-tower")
        for k in range(3):
            w = arch_cutter(1.4, 3.0, 0.3, at=(x - 2.2 + k * 2.2, ty - 3.8 * (1 if s > 0 else -1), zd + 7), pointed=False, axis="y")
            w.data.materials.append(glass)
        box(8.3, 8.3, 0.7, at=(x, ty, zd + 12), material=concrete, name="tower-cornice")
        pyramid(9.2, 9.2, 3.6, at=(x, ty, zd + 12.7), material=tile, name="tower-roof")
        # Balconied loggia under the eaves.
        box(7.9, 7.9, 0.4, at=(x, ty, zd + 4.6), material=concrete, name="string")
    for s in (-1, 1):
        for y in (-W / 2 + 2.5, -5, 5, W / 2 - 2.5):
            box(main / 2 + 1, 0.6, 5.0, at=(s * main / 4, y, zd - 5.0), material=steel, name="leaf-girder")
    # The bascule leaves read as a shallow arch from the river.
    for y in (-W / 2 + 2.5, W / 2 - 2.5):
        pts = [(-main / 2 + main * t, y, zd - 5.0 - 6.0 * (1 - (2 * t - 1) ** 2) * -1 - 6.0) for t in [k / 16 for k in range(17)]]
        tube(pts, 0.5, steel, seg=4, name="leaf-arch")
        for k in range(1, 16):
            x, _, za = pts[k]
            tube([(x, y, za), (x, y, zd - 5.0)], 0.2, steel, seg=3)
    # Deck-truss approaches.
    for s in (-1, 1):
        a = s * (main / 2 + 24)
        b = s * 260
        for y in (-W / 2 + 2, W / 2 - 2):
            _lattice(min(a, b), max(a, b), y, zd - 8, 7, 8, steel, r=0.3)
        x = a
        while abs(x) <= 260:
            box(3, W - 2, zd - 8, at=(x, 0, 0), material=concrete, name="bent")
            x += s * 52
    box(540, W, 1.0, at=(0, 0, zd - 1.0), material=steel, name="deck")
    box(540, W - 7, 0.12, at=(0, 0, zd), material=road, name="road")
    for y in (-W / 2, W / 2):
        box(540, 0.5, 1.1, at=(0, y, zd), material=concrete, name="balustrade")
        for k in range(-12, 13):
            if abs(k * 20) < main / 2 + 25 and abs(k * 20) > main / 2 - 5:
                continue
            cyl(0.18, 6.0, at=(k * 20, y, zd + 1.1), material=lamp, seg=6)
            dome(0.45, at=(k * 20, y, zd + 7.1), material=light, squash=1.4, seg=8)


def steel_bridge():
    """1912. A double-deck vertical-lift through truss: rails below, road above,
    a 64 m lift span between two towers about 63 m tall, the lower deck 8 m and
    the upper 22 m above the river. Dark painted steel."""
    steel = mat("st-steel", "#3d4446", 0.6, 0.35)
    cap = mat("st-cap", "#4c5457", 0.6, 0.35)
    concrete = mat("st-concrete", "#a9a398", 0.9)
    road = mat("st-road", "#4d4b48", 0.95)
    rail = mat("st-rail", "#6b5a4a", 0.9)
    zl, zu, W, lift = 8.0, 22.0, 18.0, 64.0
    spans = [(-lift / 2 - 88, -lift / 2), (-lift / 2, lift / 2), (lift / 2, lift / 2 + 88)]
    for k, (a, b) in enumerate(spans):
        for y in (-W / 2 + 1, W / 2 - 1):
            _truss_span(a + 1, b - 1, y, zl, zu - zl + 4 + (6 if k != 1 else 0), steel, r=0.35, curved=(k != 1))
        box(b - a, W - 2, 0.8, at=((a + b) / 2, 0, zl - 0.8), material=steel, name="lower-deck")
        box(b - a, W - 2, 0.8, at=((a + b) / 2, 0, zu - 0.8), material=steel, name="upper-deck")
        box(b - a, W - 4, 0.12, at=((a + b) / 2, 0, zu), material=road, name="upper-road")
        for y in (-3, 3):
            box(b - a, 2.6, 0.2, at=((a + b) / 2, y, zl), material=rail, name="track")
    for x in [a for a, b in spans] + [spans[-1][1]]:
        box(10, W + 4, zl - 0.8, at=(x, 0, 0), material=concrete, name="pier")
    for x in (-lift / 2, lift / 2):
        _lift_tower(x, W - 1, 63.0, zu, steel, cap)
    # Approaches.
    for s in (-1, 1):
        box(60, W - 2, 0.8, at=(s * (lift / 2 + 118), 0, zu - 0.8), material=steel, name="approach")
        for k in range(3):
            box(2, W - 4, zu - 1, at=(s * (lift / 2 + 96 + k * 20), 0, 0), material=concrete, name="bent")


def white_stag_sign():
    """The Portland Oregon sign (1940, the White Stag sign since 1959) on the
    roof of the White Stag Building at the west end of the Burnside Bridge: a
    leaping white stag over an outline of Oregon, the words PORTLAND OREGON,
    on a steel frame facing the bridge (+x). The building is four storeys of
    brick."""
    brick = mat("ws-brick", "#8f4a36", 0.9)
    trim = mat("ws-trim", "#d9cfbd", 0.85)
    glass = mat("ws-glass", "#3a4347", 0.3, 0.2)
    frame = mat("ws-frame", "#2d2f30", 0.6, 0.4)
    neon_w = mat("ws-neon-white", "#f4f2ea", 0.4, glow=1.2)
    neon_r = mat("ws-neon-red", "#d63c2f", 0.4, glow=1.2)
    green = mat("ws-oregon", "#7bbf4a", 0.5, glow=0.9)
    gold = mat("ws-gold", "#e0b24a", 0.5, glow=0.8)
    L, D, H = 30.0, 60.0, 17.0
    box(L, D, H, at=(0, 0, 0), material=brick, name="building")
    box(L + 0.6, D + 0.6, 0.8, at=(0, 0, H - 0.8), material=trim, name="cornice")
    windows(L, D, 0, 4, 4.0, 6, 12, 1.6, 2.4, glass, sill=1.0)
    box(L - 0.4, D - 0.4, 0.3, at=(0, 0, H), material=mat("ws-roof", "#6a6763", 0.85), name="roof")
    # The sign: a scaffold of steel on the roof, the face toward +x (the bridge).
    sx = L / 2 - 5
    zb = H + 3.0
    for y in range(-12, 13, 3):
        tube([(sx - 2, y, H), (sx - 2, y, zb + 15)], 0.15, frame, seg=4)
    for z in range(int(H), int(zb + 16), 3):
        box(0.2, 24, 0.2, at=(sx - 2, 0, z), material=frame, name="scaffold-rail")
    for y in range(-12, 12, 3):
        tube([(sx - 2, y, H), (sx - 2, y + 3, zb + 15)], 0.08, frame, seg=3)
    # Outline of Oregon in yellow bulbs.
    ore = [(-11, 0), (-11, 9), (-9, 13), (-6, 14), (10, 14), (11, 12), (9.5, 9), (11, 5), (11, 0)]
    tube([(sx - 1.6, y, zb + z) for y, z in ore] + [(sx - 1.6, -11, zb)], 0.3, gold, seg=4, name="oregon")
    text("Portland", 4.0, at=(sx - 1.3, 0, zb + 8.0), material=green, depth=0.4, face="x+")
    text("Oregon", 4.0, at=(sx - 1.3, 0.8, zb + 3.0), material=green, depth=0.4, face="x+")
    # OLD TOWN in red neon on a capsule below.
    box(0.4, 13, 2.2, at=(sx - 1.4, 0, zb - 1.6), material=neon_r, name="old-town")
    text("OLD TOWN", 1.4, at=(sx - 1.1, 0, zb - 1.2), material=neon_w, depth=0.2, face="x+")
    # The leaping stag on top.
    st = sx - 1.6
    z0 = zb + 15.5
    b = cyl(1.1, 5.0, at=(0, 0, 0), material=neon_w, seg=8)
    b.rotation_euler = (math.radians(75), 0, 0)
    b.location = (st, -2.5, z0 + 0.6)
    tube([(st, 2.0, z0 + 1.0), (st, 3.3, z0 + 2.8)], 0.55, neon_w, seg=6)
    dome(0.75, at=(st, 3.7, z0 + 2.9), material=neon_w, seg=8)
    for dy in (-0.4, 0.4):
        tube([(st, 3.5 + dy, z0 + 3.3), (st, 3.0 + dy * 3, z0 + 5.0), (st, 2.4 + dy * 4, z0 + 5.6)], 0.12, neon_w, seg=4)
    tube([(st, 2.0, z0 + 0.2), (st, 4.4, z0 - 1.0)], 0.22, neon_w, seg=4)
    tube([(st, 1.6, z0 + 0.2), (st, 3.8, z0 - 1.6)], 0.22, neon_w, seg=4)
    tube([(st, -2.0, z0 + 0.4), (st, -4.8, z0 - 0.8)], 0.22, neon_w, seg=4)
    tube([(st, -2.4, z0 + 0.4), (st, -5.4, z0 - 0.2)], 0.22, neon_w, seg=4)


def pioneer_courthouse_square():
    """'Portland's living room' (1984): one 61 m block of red brick paving that
    steps down in a quarter-round amphitheatre toward the southeast corner,
    with the colonnade, the glass pavilions (TriMet, Starbucks), the
    weather-machine column and the milepost sign. Paving is set into the street level."""
    brick = mat("pcs-brick", "#a65a43", 0.9)
    brick_lt = mat("pcs-brick-light", "#b9725a", 0.9)
    stone = mat("pcs-stone", "#cfc6b5", 0.85)
    glass = mat("pcs-glass", "#7c95a0", 0.2, 0.3)
    steel = mat("pcs-steel", "#7f8486", 0.5, 0.5)
    leaf = mat("pcs-leaf", "#4a7a3c", 0.85)
    gold = mat("pcs-gold", "#c9a14a", 0.4, 0.6)
    S = 61.0
    box(S, S, 0.3, at=(0, 0, 0), material=brick, name="paving")
    # Brick grid lines.
    for k in range(-5, 6):
        box(S, 0.25, 0.04, at=(0, k * 5.5, 0.3), material=brick_lt, name="grid")
        box(0.25, S, 0.04, at=(k * 5.5, 0, 0.3), material=brick_lt, name="grid")
    # Amphitheatre steps: quarter rings centred on the low (southeast, +x −y) corner.
    cx, cy = S / 2 - 6, -S / 2 + 6
    for k in range(8):
        r0 = 10 + k * 2.6
        pts = [(cx - (r0 + 2.6) * math.cos(a), cy + (r0 + 2.6) * math.sin(a)) for a in [i * (math.pi / 2) / 12 for i in range(13)]]
        pts += [(cx - r0 * math.cos(a), cy + r0 * math.sin(a)) for a in [i * (math.pi / 2) / 12 for i in range(12, -1, -1)]]
        prism(pts[::-1], 0.45 * (k + 1), z0=0.3, material=brick if k % 2 else brick_lt, name="step")
    # The upper terrace on the northwest: colonnade of columns along the west and north edges.
    for i in range(10):
        cyl(0.55, 5.5, at=(-S / 2 + 3 + i * 5.8, S / 2 - 3, 3.9), material=stone, seg=10)
        cyl(0.55, 5.5, at=(-S / 2 + 3, S / 2 - 3 - i * 5.8, 3.9), material=stone, seg=10)
    box(S - 4, 1.2, 0.8, at=(0, S / 2 - 3, 9.4), material=stone, name="lintel")
    box(1.2, S - 4, 0.8, at=(-S / 2 + 3, 0, 9.4), material=stone, name="lintel")
    prism([(-S / 2, S / 2), (-S / 2, -S / 2 + 10), (S / 2 - 10, S / 2)], 3.6, z0=0.3, material=brick, name="terrace")
    # Glass pavilions on the east side.
    for y in (S / 2 - 12, -S / 2 + 22):
        box(10, 8, 4.6, at=(S / 2 - 6, y, 0.3), material=glass, name="pavilion")
        box(10.6, 8.6, 0.5, at=(S / 2 - 6, y, 4.9), material=steel, name="pavilion-roof")
    # The weather machine column and the milepost.
    cyl(0.4, 9, at=(-4, -4, 3.9), material=steel, seg=8)
    dome(1.2, at=(-4, -4, 12.9), material=gold, squash=1.2, seg=10)
    cyl(0.12, 6, at=(6, -16, 0.3), material=steel, seg=6)
    for k in range(5):
        box(2.4, 0.15, 0.4, at=(6.8, -16, 2.6 + k * 0.7), material=stone, rot=k * 0.6, name="milepost-sign")
    # Street trees round the edge.
    for k in range(7):
        for x, y in ((-S / 2 - 2, -S / 2 + 5 + k * 8.5), (-S / 2 + 5 + k * 8.5, -S / 2 - 2)):
            cyl(0.2, 4, at=(x, y, 0), material=mat("pdx-trunk", "#5a4636", 0.9), seg=5)
            dome(2.6, at=(x, y, 4.0), material=leaf, squash=1.2, seg=8)


MODELS = {
    "hawthorne-bridge": hawthorne_bridge,
    "morrison-bridge": morrison_bridge,
    "burnside-bridge": burnside_bridge,
    "steel-bridge": steel_bridge,
    "white-stag-sign": white_stag_sign,
    "pioneer-courthouse-square": pioneer_courthouse_square,
}
