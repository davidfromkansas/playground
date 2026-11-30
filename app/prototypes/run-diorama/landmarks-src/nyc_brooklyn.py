"""Brooklyn Heights and DUMBO landmarks, built to published dimensions.

Sources: Wikipedia and Structurae (Brooklyn and Manhattan bridges), Ateliers
Jean Nouvel and Front Inc. (Jane's Carousel), Brownstoner and Wikipedia
(Borough Hall), 6sqft and CityRealty (25–30 Columbia Heights). Where the
sources are silent, proportions follow photographs from memory.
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
    mat,
    pyramid,
    text,
    tube,
    windows,
)


def _lattice(x0, x1, y, z0, h, step, material, r=0.18):
    """A Warren truss: top and bottom chords with zig-zag diagonals."""
    L = x1 - x0
    box(L, 0.5, 0.6, at=((x0 + x1) / 2, y, z0), material=material, name="chord")
    box(L, 0.5, 0.6, at=((x0 + x1) / 2, y, z0 + h - 0.6), material=material, name="chord")
    n = max(1, int(L / step))
    for i in range(n):
        a = x0 + i * L / n
        b = x0 + (i + 1) * L / n
        lo, hi = (z0 + 0.3, z0 + h - 0.3) if i % 2 == 0 else (z0 + h - 0.3, z0 + 0.3)
        tube([(a, y, lo), (b, y, hi)], r, material, seg=3, name="web")


def _cables(tx, side, top, end_z, deck_z, ys, sag, material, r, hanger_step, stays=0, stay_reach=0.0):
    """Main cables, vertical suspenders and (optionally) diagonal stays."""
    for y in ys:
        main = catenary((-tx, y, top), (tx, y, top), sag, n=48)
        tube(main, r, material, seg=6, name="cable")
        sides = []
        for s in (-1, 1):
            pts = catenary((s * tx, y, top), (s * (tx + side), y, end_z), sag * 0.16, n=24)
            tube(pts, r, material, seg=6, name="cable")
            sides.append(pts)

        def z_at(pts, x):
            for a, b in zip(pts, pts[1:]):
                if min(a[0], b[0]) <= x <= max(a[0], b[0]):
                    t = (x - a[0]) / (b[0] - a[0]) if b[0] != a[0] else 0
                    return a[2] + (b[2] - a[2]) * t
            return None

        x = -tx + hanger_step
        while x < tx - 1:
            z = z_at(main, x)
            if z and z > deck_z + 1.5:
                tube([(x, y, deck_z), (x, y, z)], 0.06, material, seg=3, name="hanger")
            x += hanger_step
        for s, pts in zip((-1, 1), sides):
            x = s * tx + s * hanger_step
            while abs(x) < tx + side - 2:
                z = z_at(pts, x)
                if z and z > deck_z + 1.5:
                    tube([(x, y, deck_z), (x, y, z)], 0.06, material, seg=3, name="hanger")
                x += s * hanger_step
        # The diagonal stays that fan from each tower top down to the deck.
        for s in (-1, 1):
            for k in range(1, stays + 1):
                d = k * stay_reach / stays
                for toward in (-1, 1):
                    tube([(s * tx, y, top - 3), (s * tx + toward * d, y, deck_z + 0.5)], 0.06, material, seg=3, name="stay")


def brooklyn_bridge():
    """1883. Main span 486.3 m, side spans 283.5 m, towers 84.7 m above high water,
    deck 38.7 m above the water, 25.9 m wide, four 0.40 m cables, ~400 stays."""
    granite = mat("bb-granite", "#c8b797", 0.92)
    granite_dark = mat("bb-granite-shadow", "#9f8d71", 0.92)
    limestone = mat("bb-anchorage", "#b9a888", 0.92)
    steel = mat("bb-steel", "#a08467", 0.65, 0.15)
    road = mat("bb-road", "#4d4b48", 0.95)
    boards = mat("bb-promenade", "#8f7354", 0.9)
    cable = mat("bb-cable", "#cfcabd", 0.5, 0.3)
    lamp = mat("bb-lamp", "#2f3a33", 0.6, 0.4)
    deck_z = 38.7
    tx = 486.3 / 2
    side = 283.5
    arch_floor = 36.35

    for s in (-1, 1):
        x = s * tx
        # Footing at the water line, then the tower with a slight batter.
        box(46, 21, 3, at=(x, 0, -1), material=granite_dark, name="footing")
        t = frustum(18.0, 42.7, 16.4, 40.6, 82.0, at=(x, 0, 2), material=granite, name="tower")
        # The two pointed gothic arches the roadways pass through.
        for y in (-10.4, 10.4):
            cut(t, arch_cutter(10.29, 35.7, 30, at=(x, y, arch_floor), pointed=True, axis="x"))
        # Buttress piers standing proud of both faces, between and beside the arches.
        for y in (-19.2, 0, 19.2):
            w = 4.8 if y == 0 else 3.6
            frustum(19.6, w, 17.6, w * 0.9, 70, at=(x, y, 2), material=granite, name="buttress")
        # Blind pointed niches above each arch and a deep cornice.
        for y in (-10.4, 10.4):
            for face in (-1, 1):
                n = arch_cutter(3.2, 9, 1.2, at=(x + face * 8.6, y, 73.5), pointed=True, axis="x")
                n.data.materials.append(granite_dark)
        # River faces (photos): corner piers framing a recessed centre panel.
        for fy in (-1, 1):
            box(9.0, 0.25, 66, at=(x, fy * 21.0, 8), material=granite_dark, name="recess")
            box(4.6, 0.25, 66, at=(x, fy * 21.2, 8), material=granite_dark, name="recess-deep")
        # Corbel table under the cornice on all four faces.
        for i in range(9):
            for fx in (-1, 1):
                box(0.8, 1.6, 0.9, at=(x + fx * 8.6, -17.6 + i * 4.4, 79.7), material=granite, name="corbel")
        box(19.2, 43.6, 1.4, at=(x, 0, 80.6), material=granite_dark, name="cornice")
        box(18.4, 42.4, 2.6, at=(x, 0, 82.0), material=granite, name="parapet")
        # Saddle houses where the four cables cross the top.
        for y in (-12.9, -3.0, 3.0, 12.9):
            box(5, 2.6, 2.2, at=(x, y, 84.6), material=granite_dark, name="saddle")
        # Stepped caps over the three piers.
        for y in (-19.2, 0, 19.2):
            box(17.0, 5.4, 1.2, at=(x, y, 84.6), material=granite, name="pier-cap")

    # Anchorages: trapezoidal limestone blocks, 39.3 × 36.3 m at the base, 26.2 m tall.
    for s in (-1, 1):
        ax = s * (tx + side + 19.6)
        frustum(39.3, 36.3, 35.7, 31.7, 24.4, at=(ax, 0, 0), material=limestone, name="anchorage")
        box(36.5, 32.5, 1.8, at=(ax, 0, 24.4), material=granite_dark, name="anchorage-cap")
        for y in (-9, 9):
            a = box(39.6, 6, 12, at=(ax, y, 0), material=limestone, name="vault")
            cut(a, arch_cutter(5, 11, 42, at=(ax, y, 0), pointed=False, axis="y"))

    # Deck: concrete roadways, four lattice trusses rising to the raised promenade.
    x0, x1 = -(tx + side), tx + side
    L = x1 - x0
    box(L, 25.9, 1.0, at=(0, 0, deck_z - 1.0), material=steel, name="floor")
    for y in (-8.0, 8.0):
        box(L, 8.6, 0.12, at=(0, y, deck_z), material=road, name="roadway")
    for y in (-12.9, -3.0, 3.0, 12.9):
        _lattice(x0, x1, y, deck_z - 4.6, 10.1, 7.6, steel)
    box(L, 4.6, 0.3, at=(0, 0, deck_z + 5.5), material=boards, name="promenade")
    for y in (-2.4, 2.4):
        box(L, 0.12, 1.1, at=(0, y, deck_z + 5.8), material=steel, name="rail")
    # Promenade lamp posts.
    x = x0 + 20
    while x < x1:
        if abs(abs(x) - tx) > 12:
            for y in (-2.3, 2.3):
                cyl(0.12, 3.6, at=(x, y, deck_z + 5.8), material=lamp, seg=5)
                cyl(0.35, 0.6, at=(x, y, deck_z + 9.4), material=mat("bb-glass", "#f3e7c4", 0.3, glow=1.2), seg=6)
        x += 30

    _cables(tx, side, 84.0, 24.0, deck_z + 5, (-12.9, -3.0, 3.0, 12.9), 41, cable, 0.32, 6.1, stays=10, stay_reach=137)


def manhattan_bridge():
    """1909. Main span 448 m, side spans 221 m, steel towers 102 m (finials 110 m),
    four 0.53 m cables over four 7.3 m Warren trusses, double deck 37 m wide."""
    steel = mat("mb-steel", "#7f9ab0", 0.6, 0.3)
    steel_dark = mat("mb-steel-shadow", "#5e778d", 0.6, 0.3)
    stone = mat("mb-stone", "#b7ae9f", 0.92)
    road = mat("mb-road", "#4d4b48", 0.95)
    rail = mat("mb-tracks", "#5c4a3d", 0.9)
    tx = 448.1 / 2
    side = 221.0
    deck_bottom = 41.1
    deck_top = deck_bottom + 7.3
    ys = (-14.5, -6.0, 6.0, 14.5)

    for s in (-1, 1):
        x = s * tx
        # Masonry pier, 21 × 41 m, 7 m above high water.
        box(21, 41, 8, at=(x, 0, -1), material=stone, name="pier")
        # Four columns, 1.5 m wide across the bridge, 9.8 m along it tapering to 3 m.
        for y in ys:
            box(5.5, 3.2, 1.2, at=(x, y, 7), material=stone, name="pedestal")
            frustum(9.8, 1.5, 3.0, 1.5, 94, at=(x, y, 8.2), material=steel, name="column")
            cyl(1.2, 2.4, at=(x, y, 102.2), material=steel_dark, seg=8)
            dome(1.6, at=(x, y, 104.6), material=steel, squash=1.0, seg=12, name="finial")
        # Diagonal bracing in panels between the columns, above and below the deck.
        # Each leg (outer + inner column) is laced with dense X bracing, ~7.5 m panels.
        for ya, yb in ((-14.5, -6.0), (6.0, 14.5)):
            z = 10.0
            while z < 96:
                z2 = min(z + 7.5, 98)
                if not (deck_bottom - 2 < z < deck_top + 2):
                    tube([(x, ya, z), (x, yb, z2)], 0.3, steel_dark, seg=4, name="brace")
                    tube([(x, yb, z), (x, ya, z2)], 0.3, steel_dark, seg=4, name="brace")
                box(2.0, abs(yb - ya), 0.7, at=(x, (ya + yb) / 2, z), material=steel, name="strut")
                z = z2
        # The two great round arches between the legs: one over the upper roadway,
        # one under the deck, each a solid steel portal with its arch cut out.
        crown = box(2.4, 12, 30, at=(x, 0, 68), material=steel, name="crown")
        cut(crown, arch_cutter(11.0, 26, 4, at=(x, 0, 68), pointed=False, axis="x"))
        low = box(2.4, 12, 14, at=(x, 0, 24), material=steel, name="lower-portal")
        cut(low, arch_cutter(11.0, 13, 4, at=(x, 0, 24), pointed=False, axis="x"))
        box(2.8, 13, 1.0, at=(x, 0, 96.5), material=steel_dark, name="crown-cornice")
        # Flared cast bases of the columns down to the masonry pier.
        for y in ys:
            frustum(11.5, 3.6, 9.8, 1.5, 6, at=(x, y, 8.2), material=steel_dark, name="column-foot")
        box(3.4, 31, 1.2, at=(x, 0, 100.6), material=steel_dark, name="cornice")
        # Iron and copper hoods over the walkway and bikeway.
        for y in (-17.5, 17.5):
            box(6, 3.4, 4, at=(x, y, deck_top), material=steel, name="hood")
            pyramid(6.4, 3.8, 1.6, at=(x, y, deck_top + 4), material=mat("mb-copper", "#5d8c7b", 0.6, 0.3))

    # Anchorages: 72 × 55 × 41 m, sloped buttresses and a colonnade on top.
    for s in (-1, 1):
        ax = s * (tx + side + 36)
        frustum(72, 55, 64, 49, 29, at=(ax, 0, 0), material=stone, name="anchorage")
        box(64, 49, 1.5, at=(ax, 0, 29), material=stone, name="anchorage-deck")
        for i in range(6):
            y = -22 + i * 8.8
            cyl(1.1, 9, at=(ax - s * 24, y, 30.5), material=stone, seg=10)
            cyl(1.1, 9, at=(ax + s * 24, y, 30.5), material=stone, seg=10)
        box(52, 49, 1.8, at=(ax, 0, 39.5), material=stone, name="entablature")

    # Double deck inside the trusses: roadways on top, roadway and subway below.
    x0, x1 = -(tx + side), tx + side
    L = x1 - x0
    for y in ys:
        _lattice(x0, x1, y, deck_bottom, 7.3, 7.3, steel, r=0.3)
    box(L, 29.6, 0.8, at=(0, 0, deck_top - 0.4), material=steel_dark, name="upper-floor")
    for y in (-10.3, 10.3):
        box(L, 7.0, 0.12, at=(0, y, deck_top + 0.4), material=road, name="upper-road")
    box(L, 10.5, 0.12, at=(0, 0, deck_bottom + 1.0), material=road, name="lower-road")
    box(L, 29.6, 0.8, at=(0, 0, deck_bottom + 0.2), material=steel_dark, name="lower-floor")
    for y in (-10.3, 10.3):
        for t in (-1.0, 1.0):
            box(L, 0.4, 0.25, at=(0, y + t, deck_bottom + 1.0), material=rail, name="track")
    for y in (-17.5, 17.5):
        box(L, 3.4, 0.3, at=(0, y, deck_top), material=mat("mb-walk", "#9c9a93", 0.9), name="walkway")
        box(L, 0.1, 1.2, at=(0, y + math.copysign(1.7, y), deck_top + 0.3), material=steel, name="fence")

    _cables(tx, side, 101.5, 38.0, deck_top, ys, 52, steel, 0.42, 6.1)


def watchtower():
    """25 and 30 Columbia Heights (12 and 13 stories, buff brick and concrete),
    joined by a skybridge, with the 4.6 m red rooftop sign facing Manhattan."""
    brick = mat("wt-brick", "#c9a07a", 0.95)
    brick_dark = mat("wt-brick-dark", "#a8805c", 0.95)
    concrete = mat("wt-concrete", "#d6cfbf", 0.9)
    glass = mat("wt-glass", "#33404c", 0.35, 0.1)
    red = mat("wt-sign", "#d1261c", 0.5, glow=1.6)
    # 30 Columbia Heights: the taller block, sign on its roof (x faces the river).
    box(66, 30, 4.5, at=(0, -4, 0), material=concrete, name="base")
    # Photos from the river: the shaft rises to the 10th floor, then two
    # set-back storeys in the same buff brick (a stepped, ziggurat-like top).
    box(64, 28, 35, at=(0, -4, 4.5), material=brick, name="block-30")
    windows(64, 28, 4.5, 10, 3.5, 16, 7, 2.6, 2.1, glass, sill=0.8, cy=-4)
    for i in range(17):
        box(0.7, 28.6, 35, at=(-32 + i * 4, -4, 4.5), material=brick_dark, name="pier")
    box(64.6, 28.6, 0.8, at=(0, -4, 39.5), material=concrete, name="setback-coping")
    box(58, 24, 11, at=(0, -4, 39.5), material=brick, name="setback")
    windows(58, 24, 39.5, 3, 3.5, 14, 6, 2.6, 2.1, glass, sill=0.8, cy=-4)
    box(59, 25, 1.2, at=(0, -4, 50.5), material=concrete, name="cornice")
    box(20, 12, 5, at=(-18, -6, 51.7), material=brick, name="bulkhead")
    # The rooftop sign on a steel frame.
    frame = mat("wt-frame", "#3a3a3a", 0.7, 0.4)
    for i in range(7):
        box(0.3, 0.3, 6.5, at=(-6 + i * 4, 6, 51.7), material=frame, name="frame")
    box(26, 0.3, 0.3, at=(6, 6, 57.9), material=frame, name="frame")
    text("Welcome", 5.0, at=(6, 5.6, 52.6), material=red, depth=0.5, face="y-")
    # Water tank.
    cyl(2.6, 4.6, at=(14, -12, 54.4), material=mat("wt-tank", "#6e5845", 0.9), seg=12)
    pyramid(5.6, 5.6, 2.0, at=(14, -12, 59), material=mat("wt-tank-roof", "#4a3b2e", 0.9))
    for dx, dy in ((-1.8, -1.8), (1.8, -1.8), (-1.8, 1.8), (1.8, 1.8)):
        box(0.3, 0.3, 2.7, at=(14 + dx, -12 + dy, 51.7), material=frame, name="leg")
    # 25 Columbia Heights behind it (12 stories), joined by a skybridge.
    box(48, 22, 36, at=(-6, 30, 0), material=brick, name="block-25")
    windows(48, 22, 2, 10, 3.5, 12, 6, 2.6, 2.1, glass, sill=0.8, cx=-6, cy=30)
    box(48.6, 22.6, 0.8, at=(-6, 30, 36), material=concrete, name="setback-25")
    box(40, 16, 7, at=(-6, 30, 36), material=brick, name="top-25")
    windows(40, 16, 36, 2, 3.5, 10, 4, 2.6, 2.1, glass, sill=0.8, cx=-6, cy=30)
    box(41, 17, 1.2, at=(-6, 30, 43), material=concrete, name="cornice-25")
    box(8, 8, 9, at=(-20, 30, 43), material=brick, name="stair-tower")
    box(6, 12, 7, at=(-6, 13, 26), material=concrete, name="skybridge")
    windows(6, 12, 26, 1, 4, 1, 3, 4.6, 4.0, glass, sill=1.2, cx=-6, cy=13, sides="ew")


def borough_hall():
    """Brooklyn Borough Hall (1848, Gamaliel King): Tuckahoe marble Greek Revival,
    three stories over a basement, six fluted columns under a pediment at the top
    of a broad stair, and the 1898 cast-iron cupola with Justice on top."""
    marble = mat("bh-marble", "#ebe6da", 0.85)
    marble_shadow = mat("bh-marble-shadow", "#d4cebf", 0.85)
    glass = mat("bh-glass", "#3a4248", 0.35, 0.1)
    copper = mat("bh-copper", "#3f6b55", 0.55, 0.35)
    iron = mat("bh-iron", "#f1ede2", 0.6)
    # Main block: long axis north–south (y), portico on the north end.
    W, D, H = 32.0, 50.0, 18.5
    box(W + 1.2, D + 1.2, 3.2, at=(0, 0, 0), material=marble_shadow, name="basement")
    box(W, D, H - 3.2, at=(0, 0, 3.2), material=marble, name="block")
    windows(W, D, 3.2, 3, 4.9, 7, 11, 1.5, 2.6, glass, sill=1.1, sides="ew")
    windows(W, D, 3.2, 3, 4.9, 7, 11, 1.5, 2.6, glass, sill=1.1, sides="s")
    # Pilasters on the long walls.
    for i in range(12):
        y = -D / 2 + i * D / 11
        for s in (-1, 1):
            box(0.4, 0.9, H - 3.2, at=(s * (W / 2 + 0.2), y, 3.2), material=marble, name="pilaster")
    box(W + 1.8, D + 1.8, 1.4, at=(0, 0, H), material=marble, name="cornice")
    box(W + 0.6, D + 0.6, 1.2, at=(0, 0, H + 1.4), material=marble_shadow, name="parapet")
    # Portico: six fluted columns on a podium reached by a broad stair.
    py = D / 2 + 5
    box(15, 10, 3.2, at=(0, py, 0), material=marble_shadow, name="podium")
    for i in range(6):
        x = -6.5 + i * 2.6
        cyl(0.62, 12.6, at=(x, py + 2.5, 3.2), material=marble, seg=16)
        box(1.6, 1.6, 0.6, at=(x, py + 2.5, 15.8), material=marble, name="capital")
        box(1.5, 1.5, 0.5, at=(x, py + 2.5, 3.2), material=marble, name="base")
    box(15, 10, 2.2, at=(0, py, 16.4), material=marble, name="entablature")
    gable(15, 10.4, 3.0, at=(0, py - 0.2, 18.6), material=marble, along_y=True, name="pediment")
    for k in range(9):
        box(17, 1.0, 3.2 - k * 0.355, at=(0, py + 5.5 + k * 1.0, 0), material=marble, name="step")
    # Front wall windows either side of the portico, three floors.
    for sx in (-1, 1):
        for i in range(4):
            for f in range(3):
                box(1.3, 0.12, 2.5, at=(sx * (8.6 + i * 2.15), D / 2 + 0.06, 4.3 + f * 4.9), material=glass, name="win")
    # The cast-iron cupola: square base, arched lantern with clocks, copper dome, Justice.
    cz = H + 2.6
    box(10, 10, 4, at=(0, 6, cz), material=iron, name="cupola-base")
    clock = mat("bh-clock", "#f8f4e8", 0.5)
    for dx, dy in ((0, -5.05), (0, 5.05)):
        box(2.6, 0.2, 2.6, at=(dx, 6 + dy, cz + 0.7), material=clock, name="clock")
    for dx in (-5.05, 5.05):
        box(0.2, 2.6, 2.6, at=(dx, 6, cz + 0.7), material=clock, name="clock")
    oct_r = 4.2
    cyl(oct_r, 7, at=(0, 6, cz + 4), material=iron, seg=8)
    for a in range(8):
        t = a / 8 * 2 * math.pi + math.pi / 8
        cyl(0.35, 6, at=(oct_r * 1.08 * math.cos(t), 6 + oct_r * 1.08 * math.sin(t), cz + 4.4), material=iron, seg=6)
        box(1.4, 0.3, 4.2, at=(oct_r * math.cos(t + math.pi / 8), 6 + oct_r * math.sin(t + math.pi / 8), cz + 5.4), material=glass, rot=t + math.pi / 8 + math.pi / 2, name="arch-window")
    cyl(oct_r + 0.5, 0.8, at=(0, 6, cz + 11), material=iron, seg=8)
    dome(oct_r, at=(0, 6, cz + 11.8), material=copper, squash=1.25, seg=16)
    cyl(0.9, 2.2, at=(0, 6, cz + 17), material=iron, seg=8)
    # Lady Justice.
    cyl(0.45, 2.0, at=(0, 6, cz + 19.2), material=mat("bh-gilt", "#c9a54a", 0.4, 0.6), seg=8, r2=0.25)
    dome(0.3, at=(0, 6, cz + 21.2), material=mat("bh-gilt", "#c9a54a", 0.4, 0.6), seg=8)


def janes_carousel():
    """Jean Nouvel's 2011 pavilion: 21.95 m square, 8.23 m tall, on a 1.83 m flood
    plinth, 114 mm clear acrylic walls (seven 3 m panels a side), four round steel
    columns, a 15.24 m round skylight over the 1922 PTC carousel of the same size."""
    concrete = mat("jc-plinth", "#b9b4aa", 0.9)
    acrylic = mat("jc-acrylic", "#d8e8ee", 0.08, 0.0, alpha=0.22)
    gasket = mat("jc-gasket", "#b9cfc8", 0.3, 0.6)
    roof = mat("jc-roof", "#c9d6d6", 0.8)
    steel = mat("jc-steel", "#d8dbdd", 0.3, 0.8)
    S, P, H = 21.95, 1.83, 8.23
    box(S + 3, S + 3, P, at=(0, 0, 0), material=concrete, name="plinth")
    for k in range(5):
        box(S + 3, 1.0, P - k * 0.36, at=(0, -S / 2 - 1.5 - k * 1.0, 0), material=concrete, name="step")
    # Folded shutter panels stacked at each corner (pale green-grey, photos).
    shutter = mat("jc-shutter", "#b9cfc8", 0.5, 0.3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(0.9, 2.4, H - P - 0.6, at=(sx * (S / 2 + 0.5), sy * (S / 2 - 1.2), P), material=shutter, name="shutter")
            box(2.4, 0.9, H - P - 0.6, at=(sx * (S / 2 - 1.2), sy * (S / 2 + 0.5), P), material=shutter, name="shutter")
    top = P
    wall_h = H - P - 0.6
    for s in (-1, 1):
        box(0.114, S, wall_h, at=(s * S / 2, 0, top), material=acrylic, name="wall")
        box(S, 0.114, wall_h, at=(0, s * S / 2, top), material=acrylic, name="wall")
        for i in range(8):
            u = -S / 2 + i * S / 7
            box(0.16, 0.16, wall_h, at=(s * S / 2, u, top), material=gasket, name="joint")
            box(0.16, 0.16, wall_h, at=(u, s * S / 2, top), material=gasket, name="joint")
    for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        cyl(0.305, wall_h, at=(x * (S / 2 - 1.98), y * (S / 2 - 1.98), top), material=steel, seg=12)
    r = box(S + 0.4, S + 0.4, 0.6, at=(0, 0, H - 0.6), material=roof, name="roof")
    cut(r, cyl(15.24 / 2, 3, at=(0, 0, H - 2), seg=32))
    cyl(15.24 / 2, 0.2, at=(0, 0, H - 0.3), material=mat("jc-skylight", "#cfe3ea", 0.05, alpha=0.35), seg=32)
    for a in range(12):
        t = a / 12 * 2 * math.pi
        tube([(0, 0, H - 0.1), (7.6 * math.cos(t), 7.6 * math.sin(t), H - 0.1)], 0.06, steel, seg=3, name="spoke")
    # The carousel: platform, 48 horses in three rings, scalloped canopy, mirrored drum.
    cyl(7.62, 0.5, at=(0, 0, top), material=mat("jc-deck", "#8a4b2c", 0.7), seg=32)
    cyl(1.6, 4.2, at=(0, 0, top + 0.5), material=mat("jc-mirror", "#d8d2c4", 0.15, 0.7), seg=16)
    colors = ["#f4efe3", "#c0392b", "#d9a441", "#2e5e8c", "#3f3a36", "#f4efe3"]
    for ring, (rad, count) in enumerate(((6.6, 20), (5.2, 16), (3.8, 12))):
        for a in range(count):
            t = (a + ring * 0.3) / count * 2 * math.pi
            c = mat(f"jc-horse-{a % len(colors)}", colors[a % len(colors)], 0.6)
            box(1.5, 0.42, 0.9, at=(rad * math.cos(t), rad * math.sin(t), top + 1.3 - ring * 0.1 + 0.25 * (a % 2)), material=c, rot=t + math.pi / 2, name="horse")
            cyl(0.04, 2.6, at=(rad * math.cos(t), rad * math.sin(t), top + 0.5), material=mat("jc-brass", "#d6b25e", 0.3, 0.8), seg=4)
    for a in range(24):
        t0 = a / 24 * 2 * math.pi
        c = mat("jc-canopy-red", "#c0392b", 0.6) if a % 2 else mat("jc-canopy-cream", "#f2e8d2", 0.6)
        box(2.0, 0.15, 0.9, at=(7.7 * math.cos(t0), 7.7 * math.sin(t0), top + 3.1), material=c, rot=t0 + math.pi / 2, name="valance")
    gold = mat("jc-gold", "#d9a441", 0.45, 0.4)
    cream = mat("jc-canopy-cream", "#f2e8d2", 0.6)
    cyl(7.9, 1.1, at=(0, 0, top + 3.0), material=gold, seg=24, name="rounding-board")
    for a in range(18):
        t0 = a / 18 * 2 * math.pi
        box(1.6, 0.2, 0.7, at=(8.0 * math.cos(t0), 8.0 * math.sin(t0), top + 4.05), material=gold if a % 2 else mat("jc-mirror-panel", "#7fb3c9", 0.3), rot=t0 + math.pi / 2, name="crest")
    cyl(7.8, 1.2, at=(0, 0, top + 4.1), material=cream, seg=24, r2=2.0)
    cyl(2.0, 0.5, at=(0, 0, top + 5.3), material=gold, seg=16)


MODELS = {
    "brooklyn-bridge": brooklyn_bridge,
    "manhattan-bridge": manhattan_bridge,
    "watchtower-dumbo": watchtower,
    "brooklyn-borough-hall": borough_hall,
    "janes-carousel": janes_carousel,
}
