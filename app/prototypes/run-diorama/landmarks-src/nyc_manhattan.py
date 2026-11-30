"""Manhattan, the Williamsburg waterfront and the Hudson County shore.

Built to published dimensions (Wikipedia, the NPS, KPF, SHoP, Heatherwick
Studio, Renzo Piano Building Workshop and Structurae). Where the sources are
silent, proportions follow photographs from memory.

Most of these sit on the Manhattan street grid, which is turned about 29°
clockwise from true north. A model's x axis runs either "up" an avenue
(heading 61° in landmarks.ts) or crosstown toward the East River (heading
-29°); y is then 90° to the left of x.
"""

import math

from lm_lib import (
    arch_cutter,
    box,
    catenary,
    cut,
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

from nyc_brooklyn import _lattice


def _glass(name="glass", color="#3d4f5e", alpha=1.0):
    return mat(f"mh-{name}", color, 0.15, 0.3, alpha=alpha)


def _trees(points, h, material_leaf, material_trunk=None, r=None):
    """Simple round-headed street trees."""
    trunk = material_trunk or mat("mh-trunk", "#5a4636", 0.9)
    for x, y, z in points:
        cyl(0.18, h * 0.45, at=(x, y, z), material=trunk, seg=5)
        dome(r or h * 0.35, at=(x, y, z + h * 0.4), material=material_leaf, squash=1.3, seg=8)


def _rails(x0, x1, y0, y1, z, material, h=1.1):
    """A thin railing round a rectangle."""
    for y in (y0, y1):
        box(x1 - x0, 0.08, 0.08, at=((x0 + x1) / 2, y, z + h), material=material, name="rail")
    for x in (x0, x1):
        box(0.08, y1 - y0, 0.08, at=(x, (y0 + y1) / 2, z + h), material=material, name="rail")


# ---------------------------------------------------------------- Lower Manhattan


def one_wtc():
    """One World Trade Center (SOM, 2014): a 61 m square, 57 m windowless podium
    with glass fins, then a tower whose corners chamfer into eight tall triangles
    so the 417 m roof is a square turned 45°; parapet, spire to 541 m."""
    glass = mat("wtc-glass", "#9bb3c6", 0.08, 0.5)
    glass_dark = mat("wtc-glass-dark", "#7890a4", 0.1, 0.5)
    fin = mat("wtc-fin", "#c9d3da", 0.25, 0.7)
    steel = mat("wtc-steel", "#d9dde0", 0.3, 0.8)
    beacon = mat("wtc-beacon", "#f3f7ff", 0.3, glow=4.0)
    S = 61.0
    box(S, S, 57, material=fin, name="podium")
    for i in range(41):
        u = -S / 2 + i * S / 40
        for s in (-1, 1):
            box(0.25, 0.9, 52, at=(u, s * (S / 2 + 0.4), 3), material=glass_dark, name="fin")
            box(0.9, 0.25, 52, at=(s * (S / 2 + 0.4), u, 3), material=glass_dark, name="fin")
    # Lobby glazing at the foot.
    for s in (-1, 1):
        box(S - 8, 0.3, 8, at=(0, s * S / 2, 0), material=glass, name="lobby")
        box(0.3, S - 8, 8, at=(s * S / 2, 0, 0), material=glass, name="lobby")
    # The tapering tower: base square corners, top square turned 45°, as an
    # eight-sided loft (base corners doubled so the triangles show).
    h0, h1 = 57.0, 417.0
    # Base: corners doubled; top: each base corner is flanked by the two top
    # corners on its neighbouring mid-edges.
    lo = []
    hi = []
    half = S / 2
    t = 45.7 / math.sqrt(2)  # distance from centre to a top corner (rotated square)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        corner = (half * math.sqrt(2) * math.cos(a), half * math.sqrt(2) * math.sin(a))
        lo += [corner, corner]
        hi += [(t * math.cos(a - math.pi / 4), t * math.sin(a - math.pi / 4)), (t * math.cos(a + math.pi / 4), t * math.sin(a + math.pi / 4))]
    loft(lo, hi, h0, h1, material=glass, name="tower")
    # Faint floor lines up the faces.
    for z in range(int(h0) + 4, int(h1), 16):
        f = (z - h0) / (h1 - h0)
        lo2 = [(x * (1 - f) + xh * f, y * (1 - f) + yh * f) for (x, y), (xh, yh) in zip(lo, hi)]
        loft([(x * 1.004, y * 1.004) for x, y in lo2], [(x * 1.004, y * 1.004) for x, y in lo2], z, z + 0.35, material=glass_dark, name="band")
    # Parapet and the round spire on its ring.
    top = [(x * 1.02, y * 1.02) for x, y in hi[1::2]]
    loft(top, top, h1, h1 + 4, material=fin, name="parapet")
    cyl(6.5, 6, at=(0, 0, h1), material=steel, seg=16)
    cyl(3.2, 8, at=(0, 0, h1 + 6), material=steel, seg=12)
    for z, r in ((h1 + 14, 2.4), (h1 + 40, 1.9), (h1 + 66, 1.5), (h1 + 92, 1.1)):
        cyl(r, 26, at=(0, 0, z), material=steel, seg=10, r2=r * 0.85)
        cyl(r + 0.8, 0.6, at=(0, 0, z), material=steel, seg=10)
    cyl(0.6, 6, at=(0, 0, 535), material=beacon, seg=8)


def oculus():
    """The Oculus (Santiago Calatrava, 2016). Photos: a white, bird-like hall
    107 m long; a central spine that arches along its length (low at both
    beak-like ends, highest mid-way), split by a skylight slot; from the spine
    two banks of white steel ribs rise outward in a V, like raised wings,
    longest in the middle where their tips reach about 50 m."""
    white = mat("oc-white", "#f4f3ee", 0.35, 0.1)
    shade = mat("oc-white-shade", "#dcdcd6", 0.4, 0.1)
    glass = mat("oc-glass", "#9fb4c0", 0.1, 0.2, alpha=0.6)
    stone = mat("oc-plaza", "#d9d5cc", 0.9)
    L, W = 107.0, 35.0
    box(L + 30, W + 40, 0.4, material=stone, name="plaza")

    def e(x):
        return math.sqrt(max(0.0, 1 - (2 * x / L) ** 2))

    def spine_z(x):
        return 3.0 + 19.0 * e(x) ** 0.7

    # Low oval hall wall under everything.
    loft([(L / 2 * math.cos(t), W / 2 * math.sin(t)) for t in [k / 32 * 2 * math.pi for k in range(32)]],
         [(L / 2 * 0.96 * math.cos(t), W / 2 * 0.9 * math.sin(t)) for t in [k / 32 * 2 * math.pi for k in range(32)]],
         0.4, 6.0, material=shade, name="hall")
    # The arched spine, in two halves either side of the skylight slot.
    n = 41
    for side in (-1, 1):
        for i in range(n - 1):
            x0 = -L / 2 + i * L / (n - 1)
            x1 = x0 + L / (n - 1)
            z0, z1 = spine_z(x0), spine_z(x1)
            loft([(x0, side * 1.0), (x1, side * 1.0), (x1, side * 3.4), (x0, side * 3.4)][:: side],
                 [(x0, side * 1.0), (x1, side * 1.0), (x1, side * 3.4), (x0, side * 3.4)][:: side],
                 0.4, (z0 + z1) / 2, material=white, name="spine")
    box(L * 0.8, 2.0, 0.3, at=(0, 0, spine_z(0) - 1.0), material=glass, name="skylight")
    # The ribs: the wings, a V of white ribs rising out of each side of the spine.
    n = 71
    for i in range(n):
        x = -L / 2 + 3 + i * (L - 6) / (n - 1)
        ee = e(x)
        z0 = spine_z(x)
        length = 10 + 40 * ee ** 0.8
        ang = math.radians(40 + 22 * (1 - ee))   # steeper toward the ends
        lean = x * 0.45                          # the end ribs splay along the length too
        for side in (-1, 1):
            base = (x, side * 2.6, z0 - 1.5)
            tip = (x + lean * length / 44, side * (2.6 + length * math.cos(ang)), z0 + length * math.sin(ang))
            mid = tuple(base[k] + (tip[k] - base[k]) * 0.3 for k in range(3))
            tube([base, mid], 0.75, white, seg=5, name="rib-root")
            tube([mid, tip], 0.5, white, seg=5, name="rib")


def memorial_pools():
    """The National 9/11 Memorial (Michael Arad, 2011): two 53.6 m square pools in
    the towers' footprints, bronze parapets with the names, water falling 9 m to
    a basin and a smaller square void; the Snøhetta museum pavilion between them,
    and the plaza of swamp white oaks."""
    stone = mat("mp-granite", "#5d5f62", 0.6)
    plaza = mat("mp-plaza", "#bdb8ad", 0.9)
    bronze = mat("mp-bronze", "#3b3026", 0.5, 0.6)
    water = mat("mp-water", "#2b3b46", 0.1, 0.2)
    fall = mat("mp-fall", "#e8eef0", 0.3, glow=0.4)
    void = mat("mp-void", "#0e1113", 0.9)
    leaf = mat("mp-oak", "#4f6e3b", 0.9)
    pav_glass = _glass("pavilion", "#7f9aaa")
    box(250, 130, 0.3, material=plaza, name="plaza")
    for cx, cy in ((62, 8), (-62, -8)):
        P = 53.6
        # Parapet with name panels (bronze, angled), then the dark granite walls
        # showing as an inner band, the falling-water sheet, the pool and the void.
        for s in (-1, 1):
            box(P + 2.4, 1.2, 1.0, at=(cx, cy + s * (P / 2 + 0.6), 0.3), material=bronze, name="parapet")
            box(1.2, P + 2.4, 1.0, at=(cx + s * (P / 2 + 0.6), cy, 0.3), material=bronze, name="parapet")
        box(P, P, 0.32, at=(cx, cy, 0.0), material=stone, name="wall")
        box(P - 1.6, P - 1.6, 0.34, at=(cx, cy, 0.0), material=fall, name="falls")
        box(P - 3.2, P - 3.2, 0.36, at=(cx, cy, 0.0), material=water, name="pool")
        box(19.5, 19.5, 0.38, at=(cx, cy, 0.0), material=fall, name="void-falls")
        box(18, 18, 0.4, at=(cx, cy, 0.0), material=void, name="void")
    # Museum pavilion: a leaning glass and steel box with a striped atrium.
    pav = mat("mp-pavilion", "#c7cbcc", 0.4, 0.6)
    loft([(-14, -9), (16, -11), (18, 9), (-12, 11)], [(-12, -7), (18, -9), (20, 11), (-10, 13)], 0.3, 21, material=pav, name="pavilion")
    for i in range(10):
        box(0.4, 0.2, 18, at=(-10 + i * 3, -11.2, 1.3), material=pav_glass, name="stripe")
    # Swamp white oaks in rows, skipping the pools and the pavilion.
    pts = []
    for i in range(-11, 12):
        for j in range(-5, 6):
            x, y = i * 10.5, j * 10.5
            if abs(x - 62) < 33 and abs(y - 8) < 33:
                continue
            if abs(x + 62) < 33 and abs(y + 8) < 33:
                continue
            if abs(x) < 24 and abs(y) < 16:
                continue
            pts.append((x, y, 0.3))
    _trees(pts, 9, leaf)


def castle_clinton():
    """Castle Clinton (1811): a round red-brownstone fort 56 m across with 2.4 m
    walls and 28 gun ports, flat on the side facing Manhattan where the sally
    port opens."""
    stone = mat("cc-stone", "#8f5a46", 0.95)
    stone_top = mat("cc-coping", "#a77a62", 0.9)
    dark = mat("cc-port", "#2a2420", 0.9)
    lawn = mat("cc-lawn", "#6f8f4f", 0.95)
    gravel = mat("cc-yard", "#a3a19b", 0.95)
    R, T, H = 28.0, 2.4, 8.5
    # The ring as a 28-sided outline cut flat on the east (+x) side.
    outer = [p for p in ngon(R, 56) if p[0] < R * 0.83] + []
    inner = [p for p in ngon(R - T, 56) if p[0] < R * 0.83 - T]
    wall = prism([(min(x, R * 0.83), y) for x, y in ngon(R, 56)], H, material=stone, name="wall")
    cut(wall, prism([(min(x, R * 0.83 - T), y) for x, y in ngon(R - T, 56)], H + 2, z0=-1))
    # Gun ports round the curved part.
    for i in range(28):
        a = math.pi * (0.25 + 1.5 * i / 27)
        x, y = R * math.cos(a), R * math.sin(a)
        box(1.0, 0.3, 1.4, at=(x * 1.004, y * 1.004, 3.2), material=dark, rot=a + math.pi / 2, name="port")
    # Coping round the top.
    ring = prism([(min(x, R * 0.83 + 0.3), y) for x, y in ngon(R + 0.3, 56)], 0.5, z0=H, material=stone_top, name="coping")
    cut(ring, prism([(min(x, R * 0.83 - T - 0.3), y) for x, y in ngon(R - T - 0.3, 56)], 3, z0=H - 1))
    # Sally port and the yard.
    door = arch_cutter(3.4, 4.2, 4.0, at=(R * 0.83, 0, 0), pointed=False, axis="x")
    cut(wall, door)
    box(3.4, 3.4, 0.2, at=(R * 0.83, 0, 0), material=gravel, name="threshold")
    cyl(R - T, 0.15, at=(0, 0, 0), material=gravel, seg=56)
    # Photos (2010s aerial): a grey covered gallery rings the inside of the wall,
    # two octagonal ticket kiosks with dark pyramid roofs stand in the yard,
    # and the sally port has a raised stone portal.
    slate = mat("cc-gallery-roof", "#7b7e80", 0.8)
    gal = prism([(min(x, R * 0.83 - T), y) for x, y in ngon(R - T, 56)], 0.6, z0=H - 1.2, material=slate, name="gallery-roof")
    cut(gal, prism([(min(x, R * 0.83 - T - 7), y) for x, y in ngon(R - T - 7, 56)], 3, z0=H - 2.5))
    for a in range(10):
        t = math.pi * (0.3 + 1.4 * a / 9)
        cyl(0.18, H - 1.2, at=((R - T - 6.6) * math.cos(t), (R - T - 6.6) * math.sin(t), 0), material=stone_top, seg=5)
    for ky in (-6, 6):
        prism(ngon(2.6, 8, cx=-4, cy=ky), 3.0, material=mat("cc-kiosk", "#c9c2b4", 0.8), name="kiosk")
        loft(ngon(3.0, 8, cx=-4, cy=ky), ngon(0.2, 8, cx=-4, cy=ky), 3.0, 5.2, material=mat("cc-kiosk-roof", "#3d4a4c", 0.7), name="kiosk-roof")
    portal = box(1.2, 6.4, H + 1.2, at=(R * 0.83 + 0.4, 0, 0), material=stone_top, name="portal")
    cut(portal, arch_cutter(3.4, 4.2, 4.0, at=(R * 0.83, 0, 0), pointed=False, axis="x"))
    # Battery Park lawn outside.
    box(90, 80, 0.1, at=(0, 0, -0.05), material=lawn, name="lawn")
    # Flagpole.
    cyl(0.15, 16, at=(-10, 0, 0), material=mat("cc-pole", "#e7e5df", 0.4, 0.6), seg=6)
    box(2.8, 0.05, 1.6, at=(-8.5, 0, 14), material=mat("cc-flag", "#b22234", 0.7), name="flag")


def pier_17():
    """Pier 17 (SHoP, 2018): a four-storey glass box on the East River pier with
    a steel-framed rooftop, the concert stage canopy and the Seaport's old
    tall ship Wavertree moored alongside."""
    deck = mat("p17-deck", "#8d8478", 0.9)
    glass = _glass("p17", "#9fb4b2")
    frame = mat("p17-frame", "#4a4d50", 0.5, 0.6)
    roof = mat("p17-roof", "#9fa39f", 0.9)
    canopy = mat("p17-canopy", "#f2f1ec", 0.6)
    wood = mat("p17-plank", "#8a6a4c", 0.9)
    # Pier deck, x pointing out into the river.
    box(170, 92, 2.0, material=deck, name="pier")
    box(170, 92, 0.2, at=(0, 0, 2.0), material=wood, name="planks")
    _rails(-85, 85, -46, 46, 2.2, frame)
    # The building: 4 floors, 120 × 58, glass with a dark steel grid, open passage through the middle.
    W, D = 120.0, 58.0
    # Photos: pale sea-green glass in tall folded (accordion) panels, a recessed
    # timber-clad ground floor behind slim columns, and a light steel frame that
    # rises above the roof edge.
    wood_wall = mat("p17-timber", "#7d5a3e", 0.85)
    fin = mat("p17-fin", "#b4c6c2", 0.2, 0.3)
    for xs, w in ((-34, 52), (34, 52)):
        box(w - 2, D - 2, 5, at=(xs + 6, 0, 2.2), material=wood_wall, name="ground")
        box(w, D, 15, at=(xs + 6, 0, 7.2), material=glass, name="block")
        for i in range(int(w / 2) + 1):
            x = xs + 6 - w / 2 + i * 2
            box(0.5, D + 0.9, 15, at=(x, 0, 7.2), material=fin, name="fold")
        for i in range(int(w / 8) + 1):
            x = xs + 6 - w / 2 + i * 8
            for sy in (-1, 1):
                box(0.5, 0.5, 25.5, at=(x, sy * (D / 2 + 0.7), 2.2), material=frame, name="column")
        for z in (12.2, 17.2):
            box(w + 0.4, D + 0.4, 0.35, at=(xs + 6, 0, z), material=frame, name="floor")
        for sy in (-1, 1):
            box(w, 0.4, 0.4, at=(xs + 6, sy * (D / 2 + 0.7), 27.3), material=frame, name="top-rail")
        for sx in (-1, 1):
            box(0.4, D + 1.4, 0.4, at=(xs + 6 + sx * w / 2, 0, 27.3), material=frame, name="top-rail")
    box(W, D, 1.2, at=(6, 0, 22.2), material=roof, name="roof")
    # Rooftop: lawn, steel pergolas and the stage under a tensile canopy.
    box(50, 40, 0.3, at=(-18, 0, 23.4), material=mat("p17-lawn", "#6f9a4d", 0.95), name="roof-lawn")
    for i in range(6):
        box(0.4, 40, 0.4, at=(10 + i * 8, 0, 31), material=frame, name="pergola")
        for s in (-1, 1):
            box(0.4, 0.4, 7.6, at=(10 + i * 8, s * 19.5, 23.4), material=frame, name="post")
    loft([(-12, -14), (12, -14), (12, 14), (-12, 14)], [(-4, -4), (4, -4), (4, 4), (-4, 4)], 32, 38, material=canopy, name="tent")
    box(26, 30, 0.3, at=(50, 0, 31.6), material=canopy, name="stage-roof")
    # Wavertree: iron sailing ship moored on the north side, three masts.
    hull = mat("p17-hull", "#2b2b2b", 0.8)
    loft([(-40, 48), (34, 48), (44, 54), (34, 60), (-40, 60)], [(-42, 47.5), (36, 47.5), (48, 54), (36, 60.5), (-42, 60.5)], -2, 4, material=hull, name="hull")
    box(80, 12, 0.3, at=(-2, 54, 4), material=wood, name="ship-deck")
    for mx in (-24, 2, 26):
        cyl(0.4, 38, at=(mx, 54, 4), material=wood, seg=6, r2=0.2)
        for z in (14, 22, 30, 36):
            box(0.3, 18 - (z - 14) * 0.35, 0.3, at=(mx, 54, z), material=wood, name="yard")
    tube([(-40, 54, 6), (-24, 54, 40), (2, 54, 42), (26, 54, 40), (50, 54, 6)], 0.06, frame, seg=3)


def pier_25_26():
    """Hudson River Park's Pier 25 (mini golf, volleyball, lawn and play area)
    and Pier 26 (lawn, the tide deck of rocks and marsh, and its science
    playground), side by side off Tribeca."""
    deck = mat("p25-deck", "#b9b6ae", 0.9)
    lawn = mat("p25-lawn", "#76a050", 0.95)
    sand = mat("p25-sand", "#e2cfa2", 0.95)
    golf = mat("p25-golf", "#4f8f3c", 0.8)
    wood = mat("p25-wood", "#9a7754", 0.9)
    rail = mat("p25-rail", "#4a4d50", 0.5, 0.6)
    rock = mat("p25-rock", "#8f8b82", 0.95)
    marsh = mat("p25-marsh", "#9aa35e", 0.95)
    leaf = mat("p25-leaf", "#4e7a3a", 0.9)
    # x points out into the river (west), so +y is south: Pier 25 at +y, Pier 26 at -y. Shore at x = -150.
    # Photos: both piers are paved in a pale grey checkerboard; Pier 26's deck
    # stops short and its tide deck steps down toward the water at the end.
    for y0, L, w in ((60, 300, 34), (-60, 198, 40)):
        box(L, w, 2.0, at=(-150 + L / 2, y0, 0), material=deck, name="pier")
        _rails(-150, -150 + L, y0 - w / 2, y0 + w / 2, 2.0, rail)
        tile = mat("p25-tile", "#8f8c86", 0.9)
        for i in range(int(L / 6)):
            for j in range(int(w / 6)):
                if (i + j) % 2:
                    box(6, 6, 0.06, at=(-150 + 3 + i * 6, y0 - w / 2 + 3 + j * 6, 2.0), material=tile, name="tile")
    # Pier 25: lawn, two volleyball courts, mini golf, play area, timber shade.
    box(80, 26, 0.2, at=(-100, 60, 2.0), material=lawn, name="lawn")
    for i in range(3):
        box(16, 9, 0.25, at=(-30 + i * 19, 60, 2.0), material=sand, name="court")
        box(0.1, 9, 1.0, at=(-30 + i * 19, 60, 2.25), material=rail, name="net")
    box(44, 24, 0.25, at=(40, 60, 2.0), material=golf, name="minigolf")
    for i in range(9):
        box(3, 3, 0.6, at=(24 + (i % 3) * 14, 52 + (i // 3) * 8, 2.0), material=rock, name="hazard")
    box(40, 26, 0.25, at=(100, 60, 2.0), material=wood, name="play")
    for i in range(4):
        box(5, 4, 3.5, at=(88 + i * 8, 60, 2.2), material=mat("p25-play", "#d6542c", 0.7), name="playset")
    # Pier 26: big lawn, trees, the tide deck at the far end (rocks and marsh,
    # stepping down to the river) and the science play structure.
    box(110, 30, 0.2, at=(-80, -60, 2.0), material=lawn, name="lawn26")
    _trees([(-140 + i * 12, -60 + s * 16, 2.0) for i in range(12) for s in (-1, 1)], 7, leaf)
    for k in range(5):
        box(40, 40 - k * 6, 1.6 - k * 0.3, at=(70 - k * 3, -60, 0.4), material=marsh if k % 2 else rock, name="tide")
    for i in range(16):
        box(2.2, 1.8, 1.0, at=(56 + (i % 4) * 7, -74 + (i // 4) * 8, 1.6), material=rock, name="boulder")
    box(20, 18, 0.3, at=(20, -60, 2.0), material=wood, name="science-deck")
    for i in range(5):
        cyl(0.25, 6, at=(14 + i * 3, -56, 2.3), material=mat("p25-play2", "#2f7fb0", 0.6), seg=6)


# ---------------------------------------------------------------- Village and Chelsea


def washington_square_arch():
    """Washington Square Arch (McKim, Mead & White, 1892): Tuckahoe marble,
    22.4 m tall and 17 m wide, the opening 9.1 m wide and 14 m high, the two
    Washington statues against the north face of the piers; the fountain on the
    same axis in the middle of the park."""
    marble = mat("wsa-marble", "#eeebe2", 0.8)
    shade = mat("wsa-marble-shade", "#d8d3c6", 0.85)
    paving = mat("wsa-paving", "#bdb6aa", 0.95)
    water = mat("wsa-water", "#8fb7c4", 0.1, 0.1)
    spray = mat("wsa-spray", "#f2f7f8", 0.4, glow=0.2)
    # x runs up Fifth Avenue (the arch faces north–south along x); y across.
    W, D, H = 17.0, 5.2, 22.4
    a = box(D, W, H - 4.2, material=marble, name="arch")
    cut(a, arch_cutter(9.1, 14.0, D + 2, at=(0, 0, 0), pointed=False, axis="x"))
    box(D + 0.8, W + 0.8, 1.6, at=(0, 0, 0), material=shade, name="plinth")
    box(D + 0.7, W + 0.7, 1.2, at=(0, 0, H - 5.4), material=marble, name="cornice")
    box(D, W, 3.0, at=(0, 0, H - 4.2), material=marble, name="attic")
    box(D + 0.3, W + 0.3, 0.6, at=(0, 0, H - 1.2), material=shade, name="coping")
    box(D + 0.2, W * 0.6, 0.6, at=(0, 0, H - 0.6), material=marble, name="balustrade")
    # Spandrel figures and the frieze of stars, as raised panels.
    for s in (-1, 1):
        box(0.3, 3.2, 3.6, at=(s * (D / 2 + 0.15), 0, 14.4), material=shade, name="keystone")
        for side in (-1, 1):
            box(0.25, 3.0, 2.2, at=(s * (D / 2 + 0.12), side * 5.6, 14.6), material=shade, name="spandrel")
    # Photos: a carved frieze band above the arch, round medallions high on
    # both piers, the eagle over the keystone and an inscription panel in the attic.
    for s in (-1, 1):
        box(0.2, W, 1.6, at=(s * (D / 2 + 0.1), 0, 15.6), material=shade, name="frieze")
        for side in (-1, 1):
            m = cyl(1.3, 0.25, at=(s * (D / 2 + 0.12), side * 6.6, 10.6), material=shade, seg=16)
            m.rotation_euler = (0, math.pi / 2, 0)
        box(0.25, 2.4, 1.2, at=(s * (D / 2 + 0.2), 0, 16.0), material=marble, name="eagle")
        box(0.15, W * 0.62, 1.8, at=(s * (D / 2 + 0.08), 0, H - 3.6), material=shade, name="inscription")
    # The two Washingtons in niches on the north (+x) face, one per pier.
    for side in (-1, 1):
        box(1.2, 3.4, 1.8, at=(D / 2 + 0.6, side * 6.5, 1.6), material=shade, name="pedestal")
        cyl(0.55, 3.6, at=(D / 2 + 0.6, side * 6.5, 3.4), material=marble, seg=8, r2=0.4)
        dome(0.35, at=(D / 2 + 0.6, side * 6.5, 7.0), material=marble, seg=8)
        box(1.0, 1.6, 0.6, at=(D / 2 + 0.6, side * 6.5, 6.4), material=marble, name="figure")
    # Plaza and the fountain 80 m south on the same axis.
    box(130, 60, 0.15, at=(-50, 0, 0), material=paving, name="plaza")
    cyl(15.0, 0.6, at=(-80, 0, 0), material=shade, seg=40)
    cyl(14.2, 0.7, at=(-80, 0, 0), material=water, seg=40)
    cyl(1.6, 0.9, at=(-80, 0, 0), material=shade, seg=12)
    cyl(0.9, 6.0, at=(-80, 0, 0.9), material=spray, seg=8, r2=0.2)
    for i in range(12):
        t = i / 12 * 2 * math.pi
        cyl(0.4, 2.4, at=(-80 + 12 * math.cos(t), 12 * math.sin(t), 0.6), material=spray, seg=5, r2=0.1)


def little_island():
    """Little Island (Heatherwick Studio, 2021): 132 concrete 'tulip' pots on piles
    in the Hudson, their tops joined into a rolling park that climbs from 4.6 m
    at the east to 18.9 m at the south-west corner, with the amphitheatre facing
    the river and two gangways to the shore."""
    concrete = mat("li-concrete", "#cfcac0", 0.9)
    concrete_dark = mat("li-concrete-dark", "#aaa498", 0.9)
    lawn = mat("li-lawn", "#6e9a47", 0.95)
    leaf = mat("li-leaf", "#4b7537", 0.9)
    leaf2 = mat("li-leaf2", "#7a9440", 0.9)
    meadow = mat("li-meadow", "#9a9354", 0.95)
    shrub = mat("li-shrub", "#5d7f3e", 0.95)
    seats = mat("li-seats", "#c9b28c", 0.9)
    # x out into the river (west), y along the shore. Grid of pots 12 × 11.
    nx, ny, step = 12, 11, 8.6

    def height(x, y):
        # Lowest at the shore side (east, -x), highest at the south-west (+x, +y; +y is south).
        u = (x / (nx * step) + 0.5)
        v = (0.5 + y / (ny * step))
        return 4.6 + 14.3 * max(0.0, min(1.0, 0.35 * u + 0.65 * u * v + 0.25 * v * v))

    for i in range(nx):
        for j in range(ny):
            x = -nx * step / 2 + (i + 0.5) * step
            y = -ny * step / 2 + (j + 0.5) * step
            # Photos/aerials: a rounded, irregular outline, not a square grid.
            u, v = (i + 0.5) / nx * 2 - 1, (j + 0.5) / ny * 2 - 1
            if u * u + v * v > 1.05 or (u > 0.6 and v < -0.6):
                continue
            h = height(x, y)
            cyl(0.75, h - 3.2, at=(x, y, 0), material=concrete_dark, seg=8)
            # The pot: flares from the stem to a near-square top (4 lobes, like a tulip).
            loft(ngon(1.0, 8, math.pi / 8, x, y), [(x + px, y + py) for px, py in [
                (4.3, 0), (3.6, 3.6), (0, 4.3), (-3.6, 3.6), (-4.3, 0), (-3.6, -3.6), (0, -4.3), (3.6, -3.6)]], h - 3.2, h, material=concrete, name="tulip")
            box(step, step, 0.5, at=(x, y, h), material=(lawn, meadow, shrub)[(i * 7 + j * 3) % 3], name="top")
    # Trees and planting over the top.
    pts = []
    for i in range(0, nx, 2):
        for j in range(1, ny, 3):
            x = -nx * step / 2 + (i + 0.5) * step
            y = -ny * step / 2 + (j + 0.5) * step
            pts.append((x, y, height(x, y) + 0.5))
    _trees(pts, 7, leaf)
    _trees([(p[0] + 4, p[1] + 3, p[2]) for p in pts], 5, leaf2)
    _trees([(p[0] - 3, p[1] - 3.5, p[2]) for p in pts[1::2]], 4, mat("li-leaf3", "#8a6f3c", 0.9))
    # The old pier's timber piles left standing in the water round the island.
    pile = mat("li-pile", "#3b342c", 0.95)
    for k in range(90):
        a = k * 2.399
        r = 0.62 + 0.25 * ((k * 37) % 11) / 11
        cyl(0.25, 1.6 + (k % 3) * 0.4, at=(r * nx * step * 0.62 * math.cos(a), r * ny * step * 0.62 * math.sin(a), -0.4), material=pile, seg=5)
    # Amphitheatre in the south-west corner (+x, +y), stepping down to the stage.
    cx, cy = nx * step / 2 - 30, ny * step / 2 - 30
    for k in range(7):
        r = 22 - k * 2.4
        z = height(cx, cy) - k * 1.6
        cyl(r * 0.8, 0.6, at=(cx + 6, cy + 6, max(4.5, z)), material=seats, seg=20)
    # Two gangways to the shore (-x).
    for y in (-28, 28):
        box(36, 6, 0.6, at=(-nx * step / 2 - 18, y, 4.2), material=concrete, name="gangway")


def whitney():
    """Whitney Museum of American Art (Renzo Piano, 2015): blue-grey steel panels,
    a tall, angled west wall to the river, the east side stepping down in
    terraces toward the High Line, and the glazed entrance under a cantilever
    on Gansevoort Street."""
    steel = mat("wh-steel", "#c8d0d5", 0.45, 0.45)
    steel_dark = mat("wh-steel-dark", "#a9b3b9", 0.45, 0.45)
    glass = _glass("whitney", "#6f8794")
    deck = mat("wh-terrace", "#b9b2a6", 0.9)
    # x runs crosstown toward the east; the river is at -x, the High Line at +x.
    # Gansevoort Street is the south side (-y).
    box(30, 54, 53, at=(-30, 2, 0), material=steel, name="west-block")
    loft([(-45, -25), (-15, -25), (-15, 29), (-45, 29)], [(-45, -25), (-17, -25), (-17, 29), (-41, 29)], 53, 57, material=steel_dark, name="crown")
    # Main galleries: floors stepping down eastward.
    box(36, 52, 44, at=(3, 3, 6), material=steel, name="galleries")
    for x, w, h in ((27, 12, 36), (36, 8, 28), (43, 8, 20)):
        box(w, 46, h, at=(x, 4, 6), material=steel, name="step")
        box(w + 0.2, 46, 0.4, at=(x, 4, 6 + h), material=deck, name="terrace")
        box(0.3, 44, 2.6, at=(x - w / 2 - 0.15 + w, 4, 6 + h + 0.4), material=glass, name="terrace-glass")
    # Ribbon windows and the stair outside the east face.
    # Photos: one deep glass band wraps the upper galleries, the roof slopes
    # down toward the east in a big tilted plane, and a tall glazed stair core
    # rises at the west end.
    box(36.4, 52.4, 6.5, at=(3, 3, 30), material=glass, name="glass-band")
    for i in range(10):
        box(0.4, 52.8, 6.5, at=(-15 + i * 4, 3, 30), material=steel_dark, name="band-mullion")
    loft([(-15, -23), (21, -23), (21, 29), (-15, 29)], [(-15, -23), (-6, -23), (-6, 29), (-15, 29)], 50, 60, material=steel, name="sloped-roof")
    box(9, 12, 66, at=(-40, 22, 0), material=_glass("whitney-core", "#5d6f78"), name="stair-core")
    for z in range(4, 66, 4):
        box(9.4, 12.4, 0.4, at=(-40, 22, z), material=steel_dark, name="core-floor")
    for i in range(30):
        box(0.15, 52.6, 44, at=(-14.5 + i * 1.2, 3, 6), material=steel_dark, name="rib")
    for k in range(4):
        tube([(46, -14 + k * 3, 26 - k * 8), (52, -14 + k * 3, 18 - k * 8)], 0.6, steel_dark, seg=4)
    # Cantilevered entrance over the plaza on Gansevoort (south).
    box(46, 20, 6, at=(-6, -30, 0), material=glass, name="lobby")
    box(64, 24, 4, at=(-10, -30, 6), material=steel_dark, name="cantilever")
    for x in (-32, -6, 18):
        cyl(0.5, 6, at=(x, -40, 0), material=steel_dark, seg=8)


def high_line():
    """The High Line's south end: the 1934 steel viaduct 9 m above the street on
    riveted girders, planted beds and concrete plank paths, the wooden sundeck
    lounge chairs; runs up the grid from Gansevoort Street."""
    steel = mat("hl-steel", "#3d4446", 0.6, 0.5)
    steel_rust = mat("hl-rust", "#6a4a38", 0.8, 0.3)
    plank = mat("hl-plank", "#c6c4bd", 0.9)
    grass = mat("hl-grass", "#6c8c43", 0.95)
    grass2 = mat("hl-grass2", "#93a35a", 0.95)
    leaf = mat("hl-leaf", "#4f7a3a", 0.9)
    wood = mat("hl-wood", "#9a6c45", 0.85)
    L, W, Z = 250.0, 11.0, 9.0
    # Columns every 18 m, cross girders, deep side girders with rivet ribs.
    for i in range(int(L / 18) + 1):
        x = -L / 2 + i * 18
        for s in (-1, 1):
            box(0.8, 0.8, Z - 1.6, at=(x, s * (W / 2 - 1.2), 0), material=steel, name="column")
        box(1.0, W, 1.0, at=(x, 0, Z - 1.6), material=steel, name="cap")
    for s in (-1, 1):
        box(L, 0.5, 1.6, at=(0, s * W / 2, Z - 1.6), material=steel, name="girder")
        for i in range(int(L / 2)):
            box(0.12, 0.6, 1.6, at=(-L / 2 + i * 2, s * W / 2, Z - 1.6), material=steel_rust, name="stiffener")
        box(L, 0.15, 1.1, at=(0, s * (W / 2 - 0.1), Z), material=steel, name="railing")
    box(L, W - 1, 0.4, at=(0, 0, Z - 0.4), material=plank, name="deck")
    # Planting beds either side of a weaving path.
    for i in range(25):
        x = -L / 2 + 5 + i * 10
        off = 1.8 * math.sin(i * 0.7)
        box(8.5, 3.2, 0.5, at=(x, 3.0 + off * 0.3, Z), material=grass if i % 2 else grass2, name="bed")
        box(8.5, 2.6, 0.5, at=(x, -3.2 + off * 0.3, Z), material=grass2 if i % 2 else grass, name="bed")
    _trees([(-L / 2 + 12 + i * 22, (-1) ** i * 3.4, Z + 0.5) for i in range(11)], 5, leaf)
    # Sundeck lounge chairs near the north end.
    for i in range(8):
        box(1.0, 2.2, 0.5, at=(L / 2 - 40 + i * 2.4, -2.5, Z), material=wood, rot=0.0, name="chaise")
    # Stair at the Gansevoort end.
    for k in range(12):
        box(2.4, 3.0, Z - k * 0.75, at=(-L / 2 - 1 - k * 0.9, 0, 0), material=plank, name="stair")


def flatiron():
    """Flatiron Building (Daniel Burnham, 1902): 22 floors, 87 m, a triangle with
    a 58 m Fifth Avenue side, a 26.8 m base on 22nd Street and a rounded 2 m
    prow on 23rd; rusticated limestone base, terracotta shaft, heavy cornice."""
    lime = mat("fi-limestone", "#e4d9c3", 0.85)
    terra = mat("fi-terracotta", "#dccdb0", 0.85)
    shade = mat("fi-shade", "#c2b08f", 0.85)
    glass = _glass("flatiron", "#38454f")
    copper = mat("fi-cornice", "#c9b997", 0.8)
    # x up Fifth Avenue (prow at +x); +y is west (Fifth Avenue side).
    tri = [(-29, -13.4), (-29, 13.4), (27.5, 13.4), (29, 12.2), (28.6, 11.0)]
    prism(tri, 14, material=lime, name="base")
    prism(tri, 66, z0=14, material=terra, name="shaft")
    prism([(x * 1.015, y * 1.03) for x, y in tri], 5, z0=80, material=lime, name="crown")
    prism([(x * 1.03, y * 1.06) for x, y in tri], 1.4, z0=85, material=copper, name="cornice")
    prism([(x * 0.98, y * 0.98) for x, y in tri], 1.2, z0=86.4, material=shade, name="parapet")
    # Window bays: Fifth side (straight) and the 22nd Street base.
    for f in range(21):
        z = 2 + f * 3.95
        for i in range(17):
            box(1.7, 0.15, 2.2, at=(-27 + i * 3.3, 13.5, z + 0.9), material=glass, name="win")
        for i in range(8):
            box(0.15, 1.7, 2.2, at=(-29.1, -11.5 + i * 3.3, z + 0.9), material=glass, name="win")
    # Broadway side: angled from (-29, -13.4) to (28.6, 11.0).
    ang = math.atan2(11.0 + 13.4, 28.6 + 29)
    L = math.hypot(57.6, 24.4)
    for f in range(21):
        z = 2 + f * 3.95
        for i in range(19):
            u = (i + 0.5) / 19
            x, y = -29 + 57.6 * u, -13.4 + 24.4 * u
            box(1.7, 0.15, 2.2, at=(x + 0.08 * math.sin(ang), y - 0.08 * math.cos(ang), z + 0.9), material=glass, rot=ang, name="win")
    # Shallow oriels (the bays bowed out on the Fifth and Broadway faces).
    for i in range(3):
        box(4.2, 0.8, 60, at=(-18 + i * 18, 13.6, 18), material=terra, name="oriel")
    # The one-storey prow extension at the tip.
    prism([(25, 11.2), (29, 12.2), (31.5, 12.6), (29.5, 13.4), (25, 13.4)], 5, material=glass, name="prow")
    for z in range(14, 80, 4):
        prism([(x * 1.008, y * 1.012) for x, y in tri], 0.25, z0=z, material=shade, name="string")


def chelsea_piers():
    """Chelsea Piers: the four 1910 piers (59–62) with their long sheds, the
    Pier 59 golf club's four tiers of bays facing a netted driving range, and
    the headhouse along West Street."""
    shed = mat("cp-shed", "#d7d2c6", 0.85)
    shed_roof = mat("cp-roof", "#8d9396", 0.8, 0.2)
    deck = mat("cp-deck", "#8f8a80", 0.9)
    head = mat("cp-head", "#c9b9a0", 0.85)
    turf = mat("cp-turf", "#5f9a4a", 0.9)
    net = mat("cp-net", "#e8e8e8", 0.9, alpha=0.18)
    pole = mat("cp-pole", "#5a5f63", 0.5, 0.6)
    glass = _glass("cp", "#506878")
    # x out into the Hudson (west), shore/headhouse at x = -130.
    L = 250.0
    for k, y in enumerate((90, 30, -30, -90)):
        box(L, 44, 1.8, at=(-130 + L / 2, y, 0), material=deck, name="pier")
        if k == 0:
            continue  # Pier 59 (south, +y) is the driving range, below.
        box(L - 20, 36, 12, at=(-130 + L / 2 - 10, y, 1.8), material=shed, name="shed")
        loft([(-130 + 5, y - 18), (-130 + L - 25, y - 18), (-130 + L - 25, y + 18), (-130 + 5, y + 18)],
             [(-130 + 5, y - 6), (-130 + L - 25, y - 6), (-130 + L - 25, y + 6), (-130 + 5, y + 6)], 13.8, 18.5, material=shed_roof, name="roof")
        for i in range(22):
            box(4.2, 36.2, 3.2, at=(-120 + i * 10.4, y, 7), material=glass, name="clerestory")
    # Pier 59: golf club building at the shore end, range out to the west, nets on poles.
    y = 90
    box(40, 44, 16, at=(-110, y, 1.8), material=shed, name="golf-club")
    for t in range(4):
        box(3, 40, 0.4, at=(-88.5, y, 4 + t * 3.6), material=head, name="bay-tier")
        box(0.3, 40, 2.6, at=(-90, y, 4.4 + t * 3.6), material=glass, name="bay-glass")
    box(L - 40, 44, 0.3, at=(-90 + (L - 40) / 2, y, 1.8), material=turf, name="range")
    for i in range(11):
        x = -90 + i * (L - 40) / 10
        for s in (-1, 1):
            cyl(0.45, 48, at=(x, y + s * 22, 1.8), material=pole, seg=6)
        box(0.1, 44, 46, at=(x, y, 2.0), material=net, name="net") if i == 10 else None
    for s in (-1, 1):
        box(L - 40, 0.1, 46, at=(-90 + (L - 40) / 2, y + s * 22, 2.0), material=net, name="net")
    box(L - 40, 44, 0.1, at=(-90 + (L - 40) / 2, y, 48), material=net, name="net-top")
    # Headhouse along West Street joining the piers.
    box(26, 230, 14, at=(-143, 0, 0), material=head, name="headhouse")
    for i in range(23):
        box(0.3, 4.8, 6, at=(-156.2, -110 + i * 10, 4), material=glass, name="arch-window")
    text("CHELSEA PIERS", 4.0, at=(-156.5, 0, 9.2), material=mat("cp-sign", "#1f3b5a", 0.6), depth=0.4, face="x-")


def empire_state():
    """Empire State Building (Shreve, Lamb & Harmon, 1931): Indiana limestone with
    aluminium spandrels and steel mullions in vertical stripes, the five-storey
    base filling the 129 × 57 m lot, setbacks to the 86th-floor observatory,
    the art-deco mooring mast to the 381 m roof and the antenna to 443 m, the
    top lit at night."""
    lime = mat("es-limestone", "#d6cebd", 0.85)
    shade = mat("es-shade", "#a9a190", 0.85)
    strip = mat("es-strip", "#a3a7a6", 0.4, 0.5)
    # Photos: from any distance the faces read as pale limestone piers with
    # narrow silver-grey window strips, not dark glass.
    win_strip = mat("es-window-strip", "#7f878b", 0.4, 0.4)
    glass = _glass("empire", "#343e47")
    light = mat("es-crown", "#f4f1ea", 0.5, glow=2.2)
    antenna = mat("es-antenna", "#bfc4c8", 0.4, 0.7)
    # x crosstown along 34th Street (129 m, Fifth Avenue at +x), y uptown (57 m).
    tiers = [
        (129, 57, 0, 25),     # base, 5 floors
        (113, 52, 25, 85),    # to the 21st-floor setback
        (95, 47, 85, 101),
        (80, 43, 101, 123),   # 30th floor
        (61, 41, 123, 320),   # the shaft to the 72nd floor
        (46, 32, 320, 345),
        (36, 26, 345, 364),   # 86th-floor observatory parapet
    ]
    for w, d, z0, z1 in tiers:
        box(w, d, z1 - z0, at=(0, 0, z0), material=lime, name="tier")
        box(w + 0.6, d + 0.6, 0.8, at=(0, 0, z1 - 0.8), material=shade, name="setback")
        # Vertical stripes of windows and metal spandrels.
        n_w, n_d = int(w / 3.4), int(d / 3.4)
        for i in range(n_w):
            x = -w / 2 + (i + 0.5) * w / n_w
            for s in (-1, 1):
                box(1.0, 0.2, z1 - z0 - 2, at=(x, s * (d / 2 + 0.05), z0 + 1), material=strip if i % 2 else win_strip, name="stripe")
        for i in range(n_d):
            y = -d / 2 + (i + 0.5) * d / n_d
            for s in (-1, 1):
                box(0.2, 1.0, z1 - z0 - 2, at=(s * (w / 2 + 0.05), y, z0 + 1), material=strip if i % 2 else win_strip, name="stripe")
    # The shaft's recessed corners and the slim wings on the long faces.
    for sx in (-1, 1):
        box(8, 49, 197, at=(sx * 26, 0, 123), material=lime, name="wing")
    # 86th-floor observatory, 102nd floor and the mast.
    box(34, 24, 3, at=(0, 0, 364), material=glass, name="observatory")
    box(30, 20, 9, at=(0, 0, 367), material=lime, name="upper")
    cyl(9.5, 6, at=(0, 0, 376), material=light, seg=8)
    for a in range(8):
        t = a / 8 * 2 * math.pi + math.pi / 8
        box(1.2, 1.2, 16, at=(10.2 * math.cos(t), 10.2 * math.sin(t), 368), material=strip, name="fin")
    cyl(7, 4, at=(0, 0, 382), material=light, seg=8, r2=5.8)
    cyl(5.8, 4, at=(0, 0, 386), material=strip, seg=8, r2=3.8)
    cyl(3.6, 4, at=(0, 0, 390), material=lime, seg=8, r2=2.2)
    cyl(1.6, 10, at=(0, 0, 394), material=antenna, seg=8, r2=1.1)
    cyl(1.0, 39, at=(0, 0, 404), material=antenna, seg=6, r2=0.25)
    # Fifth Avenue entrance (the +x, east end).
    box(1.2, 12, 9, at=(129 / 2 + 0.6, 0, 0), material=shade, name="entrance")
    box(0.3, 8, 6, at=(129 / 2 + 1.3, 0, 0), material=glass, name="doors")


# ---------------------------------------------------------------- Hudson Yards and Midtown


def vessel():
    """Vessel (Heatherwick Studio, 2019): a 46 m honeycomb of 154 interlocking
    flights of stairs and 80 landings, 15 m across at the base and 46 m at the
    top, clad underneath in copper-coloured steel."""
    copper = mat("ve-copper", "#a5643c", 0.35, 0.8)
    steel = mat("ve-steel", "#d6d0c7", 0.5, 0.3)
    plaza = mat("ve-plaza", "#c9c3b7", 0.9)
    leaf = mat("ve-leaf", "#4d7539", 0.9)
    box(80, 80, 0.3, material=plaza, name="plaza")
    levels, n = 16, 16
    H = 45.7
    ring = []
    for k in range(levels + 1):
        z = 0.3 + k * H / levels
        r = 7.6 + (23.0 - 7.6) * (k / levels) ** 1.15
        off = (k % 2) * math.pi / n
        ring.append([(r * math.cos(off + i * 2 * math.pi / n), r * math.sin(off + i * 2 * math.pi / n), z) for i in range(n)])
    for k in range(levels):
        for i in range(n):
            a = ring[k][i]
            for j in (i, (i - 1) % n) if k % 2 == 0 else (i, (i + 1) % n):
                b = ring[k + 1][j]
                # A flight of stairs: a flat copper underside with a steel top.
                # Photos: wide flights with copper undersides and bright
                # balustrades; landings read as stacked zig-zag bands.
                tube([a, b], 1.25, copper, seg=4, name="flight")
                tube([(a[0], a[1], a[2] + 1.5), (b[0], b[1], b[2] + 1.5)], 0.3, steel, seg=4, name="rail")
        for p in ring[k + 1]:
            t = math.atan2(p[1], p[0])
            box(2.6, 4.4, 0.6, at=(p[0], p[1], p[2] - 0.3), material=copper, rot=t, name="landing")
            box(0.2, 4.4, 1.1, at=(p[0] + 1.2 * math.cos(t), p[1] + 1.2 * math.sin(t), p[2] + 0.3), material=steel, rot=t, name="landing-rail")
    _trees([(math.cos(t) * 34, math.sin(t) * 34, 0.3) for t in [i * math.pi / 6 for i in range(12)]], 8, leaf)


def edge_30hy():
    """30 Hudson Yards (KPF, 2019) with Edge: a 387 m glass tower whose top is
    cut at a slant, and the triangular open-air deck at 335 m that juts about
    24 m out from the 100th floor, anchored to the south and east faces."""
    glass = mat("hy-glass", "#8aa0b0", 0.08, 0.6)
    glass_dark = mat("hy-glass-dark", "#5e7486", 0.1, 0.5)
    fin = mat("hy-fin", "#c7cfd4", 0.3, 0.7)
    deck_glass = mat("hy-deck-glass", "#d8ecf2", 0.05, alpha=0.35)
    deck = mat("hy-deck", "#e3e3e0", 0.5, 0.3)
    # x crosstown east, y uptown north. Footprint ~ 60 × 46, slanted top.
    lo = [(-30, -23), (30, -23), (30, 23), (-30, 23)]
    loft(lo, [(-29, -22), (29, -22), (29, 22), (-29, 22)], 0, 300, material=glass, name="shaft")
    # The slanted crown: high to the north-west, low to the south-east.
    import bmesh  # noqa: F401 (kept local: the crown is a wedge)
    loft([(-29, -22), (29, -22), (29, 22), (-29, 22)], [(-27, -20), (27, -20), (27, 20), (-27, 20)], 300, 340, material=glass, name="upper")
    prism([(-27, -20), (27, -20), (27, 20), (-27, 20)], 1, z0=340, material=fin, name="roofline")
    loft([(-27, 6), (27, 6), (27, 20), (-27, 20)], [(-27, 18), (27, 18), (27, 20), (-27, 20)], 341, 387, material=glass_dark, name="crown")
    for i in range(31):
        u = -30 + i * 2
        for s in (-1, 1):
            box(0.25, 0.7, 300, at=(u, s * 23.2, 0), material=glass_dark, name="fin")
    # Edge: a triangle on the south-east corner (+x, -y) at 335 m.
    cx, cy, z = 30, -23, 335
    tri = [(cx - 32, cy + 6), (cx + 24, cy - 24), (cx - 6, cy + 32)]
    prism(tri, 1.6, z0=z - 1.6, material=deck, name="edge-deck")
    prism([(x, y) for x, y in tri], 0.2, z0=z - 1.8, material=deck_glass, name="glass-floor")
    a, b, c = tri
    for p, q in ((a, b), (b, c)):
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        ang = math.atan2(q[1] - p[1], q[0] - p[0])
        box(L, 0.15, 2.7, at=((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z), material=deck_glass, rot=ang, name="glass-wall")
        tube([(p[0], p[1], z + 2.7), (q[0], q[1], z + 2.7)], 0.12, fin, seg=4)
    # The underside, a steel wedge back to the building.
    loft([(cx - 20, cy + 4), (cx + 14, cy - 14), (cx - 4, cy + 20)], [(cx - 4, cy + 2), (cx + 2, cy - 2), (cx - 2, cy + 4)], z - 16, z - 1.6, material=fin, name="bracket")


def grand_central():
    """Grand Central Terminal (Reed & Stem / Warren & Wetmore, 1913): the 42nd
    Street facade with three great arched windows between paired columns, the
    Glory of Commerce group with its 4 m Tiffany clock, the green copper roof
    over the Main Concourse, and the Park Avenue Viaduct round the building."""
    stone = mat("gc-limestone", "#cfc5b0", 0.85)
    shade = mat("gc-shade", "#bcb19c", 0.85)
    copper = mat("gc-copper", "#6f9b88", 0.6, 0.3)
    glass = _glass("gc", "#3b4852")
    glass_lit = mat("gc-window", "#56676b", 0.3, 0.2, glow=0.1)  # photos: dark green-grey window grids by day
    clock = mat("gc-clock", "#f3e6c3", 0.4, glow=0.8)
    gilt = mat("gc-gilt", "#b7a26a", 0.5, 0.5)
    road = mat("gc-viaduct", "#6c6a66", 0.9)
    # x crosstown east (Lexington side), y uptown; the 42nd Street facade faces -y.
    W, D, H = 92.0, 140.0, 30.0
    box(W, D, H, at=(0, 0, 0), material=stone, name="block")
    box(W + 1.2, D + 1.2, 1.6, at=(0, 0, H - 1.6), material=shade, name="cornice")
    box(W - 4, D - 6, 4, at=(0, 0, H), material=stone, name="attic")
    # The concourse roof: a long copper hip roof with the skylight strip.
    loft([(-38, -40), (38, -40), (38, 50), (-38, 50)], [(-14, -30), (14, -30), (14, 40), (-14, 40)], H + 4, H + 14, material=copper, name="roof")
    box(20, 64, 0.5, at=(0, 5, H + 14), material=copper, name="ridge")
    # 42nd Street facade: three arched windows, paired columns, the clock group.
    face = -D / 2
    for i in (-1, 0, 1):
        x = i * 22
        win = box(13, 1.2, 22, at=(x, face + 0.3, 6), material=glass_lit, name="window")
        cut(win, box(15, 2, 4, at=(x, face + 0.3, 28.6)))
        cyl(6.5, 1.2, at=(x, face + 0.3, 27.5), material=glass_lit, seg=16)
        for k in range(5):
            box(0.4, 1.4, 22, at=(x - 5.2 + k * 2.6, face + 0.2, 6), material=shade, name="mullion")
    for i in range(4):
        x = -33 + i * 22
        for dx in (-1.6, 1.6):
            cyl(1.0, 20, at=(x + dx, face - 1.2, 6), material=stone, seg=12)
            box(2.4, 2.4, 0.8, at=(x + dx, face - 1.2, 26), material=shade, name="capital")
        box(5.6, 3, 6, at=(x, face - 1.0, 0), material=shade, name="pier-base")
    box(W, 3.2, 4, at=(0, face - 1.0, 26.8), material=stone, name="entablature")
    # The sculpture group on top: Mercury flanked by Hercules and Minerva, the clock below.
    box(26, 4, 6, at=(0, face, H + 2), material=stone, name="group-base")
    cyl(2.0, 0.5, at=(0, face - 2.1, H + 0.2), material=clock, seg=20)
    for dx, h in ((-6, 6), (0, 8.5), (6, 6)):
        cyl(1.1, h, at=(dx, face + 0.5, H + 6), material=gilt, seg=8, r2=0.6)
        dome(0.8, at=(dx, face + 0.5, H + 6 + h), material=gilt, seg=8)
    box(2.4, 0.2, 2.4, at=(0, face - 2.2, H + 2.5), material=clock, name="clock-face")
    # Side wings and the arched side windows.
    for s in (-1, 1):
        for j in range(5):
            win = box(1.2, 9, 14, at=(s * (W / 2 + 0.1), -40 + j * 22, 8), material=glass, name="side-window")
    # Park Avenue Viaduct: ramps round both sides of the building onto 42nd Street.
    for s in (-1, 1):
        box(14, D + 10, 1.2, at=(s * (W / 2 + 7), 0, 7.5), material=road, name="viaduct")
        for j in range(8):
            box(1.2, 1.2, 7.5, at=(s * (W / 2 + 7), -D / 2 + j * 20, 0), material=shade, name="viaduct-pier")
    box(W + 28, 12, 1.2, at=(0, face - 8, 7.5), material=road, name="viaduct-front")
    for j in range(9):
        box(1.2, 1.2, 7.5, at=(-56 + j * 14, face - 8, 0), material=shade, name="viaduct-pier")


def chrysler():
    """Chrysler Building (William Van Alen, 1930): 319 m, white and grey brick with
    stainless-steel ornament, the eagle gargoyles on the 61st floor, and the
    crown of seven diminishing terraced arches pierced with triangular windows,
    lit white at night, ending in the needle spire."""
    brick = mat("ch-brick", "#dedad2", 0.85)
    grey = mat("ch-grey", "#a3a6a8", 0.8)
    steel = mat("ch-steel", "#d9dde1", 0.25, 0.6)
    glass = _glass("chrysler", "#56616a")
    lit = mat("ch-lit", "#f7f4e6", 0.4, glow=1.4)
    # x crosstown along 42nd Street (Lexington at +x); y uptown.
    tiers = [
        (62, 60, 0, 60),      # base to the 16th floor
        (52, 50, 60, 90),
        (44, 42, 90, 120),    # 31st floor: the radiator-cap urns
        (30, 30, 120, 245),   # shaft to the 61st floor
        (27, 27, 245, 252),
    ]
    for w, d, z0, z1 in tiers:
        box(w, d, z1 - z0, at=(0, 0, z0), material=brick, name="tier")
        # Grey brick bands under the windows every floor; windows in rows.
        nfl = int((z1 - z0) / 3.8)
        for f in range(nfl):
            z = z0 + f * 3.8
            box(w + 0.15, d + 0.15, 0.6, at=(0, 0, z + 0.4), material=grey, name="band")
        n_w = int(w / 3.2)
        for i in range(n_w):
            x = -w / 2 + (i + 0.5) * w / n_w
            for s in (-1, 1):
                # Photos: white brick reads first, the window strips are slim.
                box(1.1, 0.15, z1 - z0 - 2, at=(x, s * (d / 2 + 0.1), z0 + 1), material=glass, name="windows")
                box(0.15, 1.1, z1 - z0 - 2, at=(s * (w / 2 + 0.1), x * d / w, z0 + 1), material=glass, name="windows")
    # Corner urns (radiator caps) on the 31st-floor setback.
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(1.4, 3.0, at=(sx * 20, sy * 19, 120), material=steel, seg=10, r2=1.8)
            dome(1.8, at=(sx * 20, sy * 19, 123), material=steel, seg=10)
    # Eagle gargoyles on the 61st-floor corners.
    for a in range(4):
        t = math.pi / 4 + a * math.pi / 2
        box(7, 1.4, 1.6, at=(17.5 * math.cos(t), 17.5 * math.sin(t), 245), material=steel, rot=t, name="eagle")
    # The crown: seven tiers of arches, each a steel shell with triangular windows.
    z = 252.0
    for k in range(7):
        w = 26 - k * 3.3
        h = 6.5 - k * 0.35
        box(w, w, h, at=(0, 0, z), material=steel, name="crown-tier")
        for s in (-1, 1):
            for axis in ("x", "y"):
                pts = []
                for j in range(13):
                    u = j / 12 * math.pi
                    a = w / 2 * math.cos(u)
                    b = h * 0.9 * math.sin(u)
                    pts.append((a, s * (w / 2 + 0.3), z + h * 0.6 + b) if axis == "x" else (s * (w / 2 + 0.3), a, z + h * 0.6 + b))
                tube(pts, 0.6, steel, seg=4, name="arch")
                # Triangular windows radiating in the arch.
                for m in range(5):
                    u = (m + 0.5) / 5 * math.pi
                    a = w * 0.32 * math.cos(u)
                    b = h * 0.55 * math.sin(u)
                    if axis == "x":
                        box(0.9, 0.2, 1.6, at=(a, s * (w / 2 + 0.25), z + h * 0.35 + b), material=lit, rot=0, name="tri")
                    else:
                        box(0.2, 0.9, 1.6, at=(s * (w / 2 + 0.25), a, z + h * 0.35 + b), material=lit, name="tri")
        z += h
    # Needle spire.
    cyl(2.0, 6, at=(0, 0, z), material=steel, seg=8, r2=1.2)
    cyl(1.2, 24, at=(0, 0, z + 6), material=steel, seg=8, r2=0.05)
    # 42nd Street entrance (south, -y).
    box(10, 1.4, 10, at=(0, -31, 0), material=grey, name="entrance")


# ---------------------------------------------------------------- Williamsburg


def williamsburg_bridge():
    """Williamsburg Bridge (Leffert Buck, 1903): a 488 m main span between two
    101 m all-steel lattice towers, four main cables, a 36 m wide double-level
    deck on 12 m deep stiffening trusses 41 m above the water, the side spans
    on truss piers. Photos (2020s): painted light grey all over; each tower leg
    is an open lattice of four columns X-braced on every face; the deep
    stiffening trusses rise well above the roadway along the whole length."""
    paint = mat("wb-paint", "#9ba5ab", 0.7, 0.3)
    paint_dark = mat("wb-paint-dark", "#737d84", 0.7, 0.3)
    black = mat("wb-black", "#62696e", 0.7, 0.3)
    cable = mat("wb-cable", "#7d8489", 0.6, 0.4)
    road = mat("wb-road", "#55565a", 0.9)
    stone = mat("wb-stone", "#a79f92", 0.9)
    tx = 244.0  # half the main span
    side = 182.0
    deck_z = 41.0
    top = 101.0
    W = 36.0
    # Towers: four legs each (two per cable plane pair), heavy lattice bracing.
    for sx in (-1, 1):
        x = sx * tx
        box(30, 52, 8, at=(x, 0, 0), material=stone, name="caisson")
        for sy in (-1, 1):
            yc = sy * 13.5

            def hx(z):  # half-width of the leg along the bridge, tapering upward
                return 7.0 - 4.0 * (z - 8) / (top - 8)

            for dx in (-1, 1):
                for dy in (-3.5, 3.5):
                    tube([(x + dx * hx(8), yc + dy, 8), (x + dx * hx(top), yc + dy, top)], 0.9, paint, seg=4, name="column")
            z = 8.0
            while z < top - 4:
                z2 = min(z + 9.0, top)
                for dy in (-3.5, 3.5):  # X bracing in the faces along the bridge
                    tube([(x - hx(z), yc + dy, z), (x + hx(z2), yc + dy, z2)], 0.3, paint_dark, seg=3)
                    tube([(x + hx(z), yc + dy, z), (x - hx(z2), yc + dy, z2)], 0.3, paint_dark, seg=3)
                for dx in (-1, 1):  # and across
                    tube([(x + dx * hx(z), yc - 3.5, z), (x + dx * hx(z2), yc + 3.5, z2)], 0.25, paint_dark, seg=3)
                    tube([(x + dx * hx(z), yc + 3.5, z), (x + dx * hx(z2), yc - 3.5, z2)], 0.25, paint_dark, seg=3)
                box(2 * hx(z2) + 1, 8, 0.6, at=(x, yc, z2), material=paint, name="strut")
                z = z2
        for z in (deck_z + 16, top - 18, top - 4):
            box(4, 34, 3.2, at=(x, 0, z), material=paint, name="portal")
            tube([(x, -10, z - 14), (x, 10, z)], 0.4, paint_dark, seg=3)
            tube([(x, 10, z - 14), (x, -10, z)], 0.4, paint_dark, seg=3)
        box(8, 38, 3, at=(x, 0, top), material=black, name="saddle")
    # Deck and trusses across the whole length.
    L = 2 * (tx + side)
    box(L, W, 1.2, at=(0, 0, deck_z), material=road, name="deck")
    box(L, W - 10, 0.8, at=(0, 0, deck_z - 5.5), material=road, name="lower-deck")
    for y in (-W / 2, -6, 6, W / 2):
        _lattice(-L / 2, L / 2, y, deck_z - 4.5, 12, 7, paint, r=0.32)
        _lattice(-L / 2, L / 2, y, deck_z - 4.5, 12, 14, paint_dark, r=0.22)
    # Subway tracks down the middle of the lower level.
    for y in (-2, 2):
        box(L, 0.2, 0.2, at=(0, y, deck_z - 4.6), material=black, name="rail")
    # Side spans rest on steel trestle piers.
    for sx in (-1, 1):
        for k in range(1, 4):
            x = sx * (tx + k * side / 3.5)
            for y in (-W / 2 + 2, W / 2 - 2):
                box(2.4, 2.4, deck_z - 10.8, at=(x, y, 0), material=paint_dark, name="trestle")
            box(3, W, 1.6, at=(x, 0, deck_z - 12.4), material=paint_dark, name="cap")
        box(24, W + 6, deck_z - 10, at=(sx * (tx + side), 0, 0), material=stone, name="anchorage")
    # Four main cables: catenary across the main span, straight back over the side spans.
    for y in (-17.0, -10.0, 10.0, 17.0):
        tube(catenary((-tx, y, top), (tx, y, top), top - deck_z - 3, n=48), 0.45, cable, seg=6)
        for sx in (-1, 1):
            tube([(sx * tx, y, top), (sx * (tx + side), y, deck_z - 2)], 0.45, cable, seg=6)
        main = catenary((-tx, y, top), (tx, y, top), top - deck_z - 3, n=48)
        for i in range(2, len(main) - 2, 2):
            p = main[i]
            tube([p, (p[0], y, deck_z + 1.2)], 0.08, cable, seg=3)


def domino():
    """Domino Sugar Refinery (1884) and Domino Park: the brick filter, pan and
    finishing houses with their chimney, now offices under a barrel-vaulted
    glass roof, the restored yellow DOMINO SUGARS sign back on top, and the
    park's blue gantry crane and syrup tanks along the river."""
    brick = mat("do-brick", "#975036", 0.95)
    brick_dark = mat("do-brick-dark", "#6e3828", 0.95)
    glass = _glass("domino", "#6d8796", alpha=1.0)
    frame = mat("do-frame", "#2f3336", 0.5, 0.5)
    sign = mat("do-sign", "#f4c21b", 0.5, glow=2.0)
    blue = mat("do-crane", "#2c5e9e", 0.6, 0.3)
    tank = mat("do-tank", "#b8b4ab", 0.6, 0.4)
    deck = mat("do-park", "#bdb5a6", 0.9)
    lawn = mat("do-lawn", "#6f9a4b", 0.95)
    win = _glass("domino-win", "#2e353b")
    # x along Kent Avenue heading south; the river (west) is then at -y.
    for x, w, h in ((-22, 24, 36), (2, 26, 44), (26, 22, 32)):
        box(w, 38, h, at=(x, 0, 0), material=brick, name="house")
        box(w + 0.6, 38.6, 1.2, at=(x, 0, h - 1.2), material=brick_dark, name="cornice")
        n = int(w / 3.6)
        for f in range(int(h / 4.4)):
            for i in range(n):
                xx = x - w / 2 + (i + 0.5) * w / n
                for s in (-1, 1):
                    b = box(1.5, 0.3, 2.8, at=(xx, s * 19.05, 1.2 + f * 4.4), material=win, name="win")
    # Photos (2023): a tall glass barrel vault runs front-to-back over the centre
    # house, its arched end facing the river carries the gold DOMINO SUGAR sign,
    # and the brick chimney stands against the river front, rising past it.
    vault_glass = mat("do-vault", "#9cc0cc", 0.08, 0.5)
    outline = [(13 * math.cos(a), 15 * math.sin(a)) for a in [k / 16 * math.pi for k in range(17)]]
    v = prism(outline, 38, material=vault_glass, name="vault")
    v.rotation_euler = (math.pi / 2, 0, 0)
    v.location = (2, 19, 44)
    for y in range(-18, 20, 4):
        tube([(2 + 13.15 * math.cos(a), y, 44 + 15.15 * math.sin(a)) for a in [k / 16 * math.pi for k in range(17)]], 0.25, frame, seg=4)
    text("Domino", 5.0, at=(2, -19.5, 49.5), material=sign, depth=0.5, face="y-")
    text("SUGAR", 3.0, at=(2, -19.5, 45.6), material=sign, depth=0.4, face="y-")
    cyl(2.8, 66, at=(-11, -21.5, 0), material=brick_dark, seg=12, r2=2.1)
    # Domino Park between the refinery and the river.
    box(110, 30, 0.3, at=(0, -40, 0), material=deck, name="park")
    box(40, 16, 0.35, at=(-20, -38, 0), material=lawn, name="lawn")
    # The blue gantry crane over the walk and four syrup tanks.
    for x in (20, 36):
        for y in (-48, -30):
            box(1.2, 1.2, 14, at=(x, y, 0.3), material=blue, name="crane-leg")
        box(1.4, 20, 1.6, at=(x, -39, 14.3), material=blue, name="crane-beam")
    box(18, 1.4, 1.6, at=(28, -39, 15.9), material=blue, name="crane-bridge")
    for i in range(4):
        cyl(2.4, 10, at=(-44 + i * 6.5, -44, 0.3), material=tank, seg=14)
        dome(2.4, at=(-44 + i * 6.5, -44, 10.3), material=tank, squash=0.5, seg=14)


# ---------------------------------------------------------------- Hoboken and Jersey City


def pier_a_park():
    """Pier A Park, Hoboken: a lawn oval on a 1950s pier with a paved loop path,
    benches, the flagpole and the railings round the edge. Photos: the London
    planes are now mature and form a tall canopy over red brick paver paths
    edged with grey granite."""
    deck = mat("pa-deck", "#a19a8d", 0.9)
    lawn = mat("pa-lawn", "#72a24f", 0.95)
    path = mat("pa-path", "#a06e5e", 0.95)
    granite = mat("pa-granite", "#9c9a94", 0.9)
    rail = mat("pa-rail", "#3d4146", 0.5, 0.6)
    leaf = mat("pa-leaf", "#4f7c3a", 0.9)
    # x out into the Hudson (east); shore at x = -90.
    L, W = 180.0, 76.0
    box(L, W, 2.0, at=(0, 0, 0), material=deck, name="pier")
    _rails(-L / 2, L / 2, -W / 2, W / 2, 2.0, rail)
    cyl(30, 0.25, at=(0, 0, 2.0), material=path, seg=40)
    lawn_oval = cyl(27, 0.3, at=(0, 0, 2.0), material=lawn, seg=40)
    lawn_oval.scale = (1.9, 1.0, 1.0)
    box(L - 10, 6, 0.25, at=(0, -W / 2 + 5, 2.0), material=path, name="promenade")
    box(L - 10, 6, 0.25, at=(0, W / 2 - 5, 2.0), material=path, name="promenade")
    for s in (-1, 1):
        box(L - 10, 0.6, 0.7, at=(0, s * (W / 2 - 8.3), 2.0), material=granite, name="curb")
    _trees([(-80 + i * 9, s * (W / 2 - 11.5), 2.0) for i in range(18) for s in (-1, 1)], 13, leaf, r=4.6)
    cyl(0.18, 18, at=(L / 2 - 8, 0, 2.0), material=mat("pa-pole", "#ececec", 0.4, 0.6), seg=6)
    box(3, 0.05, 1.8, at=(L / 2 - 6.4, 0, 18), material=mat("pa-flag", "#b22234", 0.7), name="flag")
    for i in range(12):
        box(2.0, 0.6, 0.5, at=(-60 + i * 11, -W / 2 + 8.4, 2.0), material=mat("pa-bench", "#7a5a3c", 0.9), name="bench")


def hoboken_terminal():
    """Hoboken Terminal (Kenneth Murchison, 1907): the copper-clad ferry
    building on the Hudson with its arched slip openings, the Beaux-Arts
    waiting room behind, and the rebuilt 69 m steel clock tower carrying
    the LACKAWANNA letters."""
    copper = mat("ht-copper", "#5d8c7a", 0.55, 0.35)
    copper_dark = mat("ht-copper-dark", "#4f7f6d", 0.6, 0.3)
    stone = mat("ht-stone", "#c8bfae", 0.85)
    glass = _glass("ht", "#3b4a52")
    lit = mat("ht-letters", "#f6efd9", 0.4, glow=1.8)
    frame = mat("ht-frame", "#3e5a50", 0.6, 0.5)
    dock = mat("ht-dock", "#857d70", 0.9)
    # x along the river (north), y west; the river is at -y.
    L = 160.0
    # Photos from the river: a row of six great round-arched slip openings in a
    # copper-green front with LACKAWANNA along the parapet, low hipped roofs,
    # and the solid, dark brown clock tower (green top, four dials, spire).
    box(L, 30, 20, at=(0, -15, 0), material=copper, name="ferry-house")
    box(L - 4, 0.3, 17, at=(0, -30.1, 0), material=mat("ht-slip-dark", "#1f2624", 0.9), name="slip-shadow")
    front = box(L, 1.6, 22, at=(0, -30.6, 0), material=copper, name="front")
    for i in range(6):
        x = -L / 2 + 14 + i * 26.4
        cut(front, arch_cutter(19, 17, 4, at=(x, -30.6, -0.1), pointed=False, axis="y"))
        tube([(x + 9.8 * math.cos(t), -31.5, 7.6 + 9.8 * math.sin(t)) for t in [k / 12 * math.pi for k in range(13)]], 0.5, copper_dark, seg=4)
    for i in range(7):
        box(2.4, 2.2, 22, at=(-L / 2 + 0.8 + i * 26.4, -31.2, 0), material=copper_dark, name="pier")
    box(L + 1, 2.4, 1.4, at=(0, -31, 22), material=copper_dark, name="cornice")
    for i in range(6):
        x = -L / 2 + 14 + i * 26.4
        pyramid(24, 28, 3.5, at=(x, -15, 22), material=copper_dark)
    # Waiting room behind (west): stone with big arched windows and a skylit roof.
    box(70, 40, 18, at=(-20, 20, 0), material=stone, name="waiting-room")
    for i in range(5):
        box(6, 0.3, 10, at=(-46 + i * 13, 40.15, 5), material=glass, name="window")
    gable(70, 40, 6, at=(-20, 20, 18), material=copper_dark, name="roof")
    # Clock tower at the south end.
    brown = mat("ht-tower", "#62402f", 0.8)
    tx, ty = L / 2 - 10, -18
    box(9, 9, 48, at=(tx, ty, 22), material=brown, name="tower")
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(1.2, 1.2, 48, at=(tx + sx * 4.2, ty + sy * 4.2, 22), material=mat("ht-tower-dark", "#4a2f22", 0.8), name="corner")
    box(10, 10, 9, at=(tx, ty, 70), material=copper, name="clock-room")
    for dx, dy, rx, rz in ((0, -5.1, math.pi / 2, 0), (0, 5.1, math.pi / 2, 0), (-5.1, 0, math.pi / 2, math.pi / 2), (5.1, 0, math.pi / 2, math.pi / 2)):
        dial = cyl(3.0, 0.2, at=(0, 0, -0.1), material=lit, seg=20)
        dial.rotation_euler = (rx, 0, rz)
        dial.location = (tx + dx, ty + dy, 74.5)
    box(11, 11, 1.2, at=(tx, ty, 79), material=copper_dark, name="clock-cornice")
    box(7, 7, 4, at=(tx, ty, 80.2), material=copper, name="lantern")
    pyramid(8, 8, 9, at=(tx, ty, 84.2), material=copper_dark)
    text("LACKAWANNA", 3.2, at=(0, -32.4, 23.5), material=lit, depth=0.4, face="y-")
    # Ferry slips: piers into the river.
    for i in range(6):
        x = -L / 2 + 14 + i * 26.4
        for s in (-1, 1):
            box(1.6, 40, 2.4, at=(x + s * 10, -52, 0), material=dock, name="slip-wall")


def colgate_clock():
    """The Colgate Clock (1924): an octagonal clock 15.2 m across on a steel
    frame by the Jersey City waterfront, facing Manhattan; red rim of lights,
    white face, black numerals and hands."""
    red = mat("cg-red", "#c8202a", 0.5, glow=1.2)
    face = mat("cg-face", "#f3f1ea", 0.6, glow=0.4)
    black = mat("cg-black", "#151515", 0.6)
    steel = mat("cg-steel", "#5b6066", 0.5, 0.6)
    base = mat("cg-base", "#a39d92", 0.9)
    # The face stands upright, facing -y (east, across the Hudson).
    R = 7.6
    cz = 2.0 + R
    box(16, 6, 2.0, material=base, name="base")
    rim = prism(ngon(R, 8, math.pi / 8), 0.5, material=mat("cg-rim", "#2e2f31", 0.6, 0.4), name="rim")  # photos: dark steel octagon
    rim.rotation_euler = (math.pi / 2, 0, 0)
    rim.location = (0, -1.0, cz)
    disc = prism(ngon(R - 0.6, 8, math.pi / 8), 0.6, material=face, name="face")
    disc.rotation_euler = (math.pi / 2, 0, 0)
    disc.location = (0, -1.1, cz)
    for h in range(12):
        a = math.pi / 2 - h * math.pi / 6
        box(0.5 if h % 3 else 0.9, 0.2, 1.4 if h % 3 else 2.0, at=((R - 1.8) * math.cos(a), -1.8, cz + (R - 1.8) * math.sin(a) - 0.7), material=red, rot=0, name="mark")
    # Hands at 10:10.
    for ang, ln in ((math.radians(150), 4.0), (math.radians(30), 6.0)):
        tube([(0, -1.9, cz), (ln * math.cos(ang), -1.9, cz + ln * math.sin(ang))], 0.25, black, seg=4)
    text("Colgate", 1.6, at=(0, -1.9, cz + 2.0), material=red, depth=0.15, face="y-")
    # Steel frame behind.
    for x in (-5, 5):
        box(0.6, 0.6, cz + R - 2, at=(x, 1.0, 2.0), material=steel, name="post")
        tube([(x, 1.0, 2.0), (x, 3.0, 2.0)], 0.3, steel, seg=4)
        tube([(x, 3.0, 2.0), (x, 1.0, cz + 4)], 0.25, steel, seg=4)
    for z in (cz - 4, cz, cz + 4):
        box(11, 0.4, 0.4, at=(0, 1.0, z), material=steel, name="rail")


MODELS = {
    "one-world-trade-center": one_wtc,
    "oculus": oculus,
    "911-memorial": memorial_pools,
    "castle-clinton": castle_clinton,
    "pier-17": pier_17,
    "pier-25-26": pier_25_26,
    "washington-square-arch": washington_square_arch,
    "little-island": little_island,
    "whitney": whitney,
    "high-line": high_line,
    "flatiron": flatiron,
    "chelsea-piers": chelsea_piers,
    "empire-state": empire_state,
    "vessel": vessel,
    "edge-hudson-yards": edge_30hy,
    "grand-central": grand_central,
    "chrysler": chrysler,
    "williamsburg-bridge": williamsburg_bridge,
    "domino-refinery": domino,
    "pier-a-park": pier_a_park,
    "hoboken-terminal": hoboken_terminal,
    "colgate-clock": colgate_clock,
}
