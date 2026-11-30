"""Landmarks from single cities: Houston, Amsterdam, Singapore, Shanghai,
Santa Barbara and Redmond.

Built to published dimensions (Wikipedia and the owners' pages); proportions
the sources leave out follow Wikimedia Commons reference photos.
"""

import math

from lm_lib import arch_cutter, box, cut, cyl, dome, frustum, gable, loft, mat, ngon, prism, pyramid, text, tube, windows


def _trees(points, h, leaf, r=None):
    trunk = mat("w-trunk", "#5a4636", 0.9)
    for x, y, z in points:
        cyl(0.2, h * 0.45, at=(x, y, z), material=trunk, seg=5)
        dome(r or h * 0.35, at=(x, y, z + h * 0.4), material=leaf, squash=1.2, seg=8)


def _palm(x, y, z, h, leaf):
    cyl(0.22, h, at=(x, y, z), material=mat("w-palm-trunk", "#7a6a55", 0.9), seg=5, r2=0.16)
    dome(2.2, at=(x, y, z + h), material=leaf, squash=0.45, seg=8)


# ---------------------------------------------------------------- Houston


def lovett_hall():
    """Rice University's Lovett Hall (1912, Cram, Goodhue & Ferguson): a long
    three-storey Mediterranean-Byzantine block of pinkish-buff brick with
    marble trim, an arcade along the ground floor, a red tile roof, and the
    great triple-height Sallyport arch through its middle. Front faces −y."""
    brick = mat("lh-brick", "#c58a6c", 0.88)
    stone = mat("lh-stone", "#e8dfcf", 0.85)
    tile = mat("lh-tile", "#a6513a", 0.85)
    glass = mat("lh-glass", "#3c4549", 0.3, 0.2)
    shade = mat("lh-shade", "#5a4a3f", 0.9)
    L, D, H = 100.0, 15.0, 15.0
    hall = box(L, D, H, at=(0, 0, 0), material=brick, name="hall")
    # The Sallyport: a tall round arch right through the middle.
    cut(hall, arch_cutter(9.0, 11.5, D + 2, at=(0, 0, 0), pointed=False, axis="y"))
    box(16, D + 1.2, H + 3, at=(0, 0, 0), material=brick, name="centre-bay")
    for fy in (-1, 1):
        a = arch_cutter(9.0, 11.5, 0.6, at=(0, fy * (D / 2 + 0.6), 0), pointed=False, axis="y")
        a.data.materials.append(shade)
        # Marble frame and the band of small arched windows above the arch.
        box(11, 0.3, 0.8, at=(0, fy * (D / 2 + 0.75), 12.2), material=stone, name="arch-band")
        for k in range(-3, 4):
            w = arch_cutter(0.9, 2.2, 0.3, at=(k * 1.8, fy * (D / 2 + 0.7), 13.6), pointed=False, axis="y")
            w.data.materials.append(glass)
    box(16.8, D + 2.0, 0.8, at=(0, 0, H + 3), material=stone, name="centre-cornice")
    gable(16.8, D + 2.4, 3.4, at=(0, 0, H + 3.8), material=tile, name="centre-roof")
    # Ground-floor arcade along the front, windows above.
    for side in (-1, 1):
        for i in range(10):
            x = side * (11 + i * 4.0)
            a = arch_cutter(2.6, 3.8, 0.4, at=(x, -D / 2 - 0.05, 0.4), pointed=False, axis="y")
            a.data.materials.append(shade)
            for z in (6.0, 10.5):
                w = arch_cutter(1.3, 2.4, 0.3, at=(x, -D / 2 - 0.05, z), pointed=False, axis="y")
                w.data.materials.append(glass)
                w2 = arch_cutter(1.3, 2.4, 0.3, at=(x, D / 2 + 0.05, z), pointed=False, axis="y")
                w2.data.materials.append(glass)
    for z in (5.0, 9.6):
        box(L + 0.3, D + 0.3, 0.35, at=(0, 0, z), material=stone, name="band")
    box(L + 1.4, D + 1.4, 0.6, at=(0, 0, H - 0.3), material=stone, name="eave")
    frustum(L + 1.2, D + 1.2, L - 6, 1.0, 3.2, at=(0, 0, H + 0.3), material=tile, name="roof")
    # Small belvedere towers at the ends of the centre bay.
    for s in (-1, 1):
        box(4, 4, 6, at=(s * 6, 0, H + 3.8), material=brick, name="belvedere")
        pyramid(4.8, 4.8, 2.0, at=(s * 6, 0, H + 9.8), material=tile, name="belvedere-roof")


def st_lukes_tower():
    """St. Luke's Medical Tower in the Texas Medical Center (1990, Cesar Pelli):
    twin 29-storey towers, 137 m to their pointed tops, with chamfered square
    plans, light stone bands and blue-green glass, each crowned by a pyramidal
    spire. They stand together on one podium."""
    stone = mat("sl-stone", "#d8d1c3", 0.85)
    glass = mat("sl-glass", "#58707a", 0.15, 0.45)
    spire = mat("sl-spire", "#5d7a78", 0.4, 0.5)

    def plan(h, c, cx):
        return [(cx + h - c, -h), (cx + h, -h + c), (cx + h, h - c), (cx + h - c, h), (cx - h + c, h), (cx - h, h - c), (cx - h, -h + c), (cx - h + c, -h)]

    box(90, 45, 12, at=(0, 0, 0), material=stone, name="podium")
    for cx in (-21, 21):
        loft(plan(13, 3.5, cx), plan(13, 3.5, cx), 12, 112, material=glass, name="tower")
        for z in range(16, 112, 4):
            loft(plan(13.15, 3.5, cx), plan(13.15, 3.5, cx), z, z + 1.4, material=stone, name="band")
        for x, y in ((cx - 13.2, 0), (cx + 13.2, 0), (cx, -13.2), (cx, 13.2)):
            box(2.6 if abs(y) > 1 else 0.4, 0.4 if abs(y) > 1 else 2.6, 100, at=(x, y, 12), material=stone, name="pier")
        loft(plan(13.4, 3.6, cx), plan(13.4, 3.6, cx), 112, 114, material=stone, name="cornice")
        loft(plan(12.5, 3.3, cx), [(cx + 0.3, -0.3), (cx + 0.3, -0.2), (cx + 0.3, 0.2), (cx + 0.3, 0.3), (cx - 0.3, 0.3), (cx - 0.3, 0.2), (cx - 0.3, -0.2), (cx - 0.3, -0.3)], 114, 137, material=spire, name="spire")
    box(6, 10, 4, at=(0, 0, 40), material=glass, name="skybridge")


# ---------------------------------------------------------------- Amsterdam


def munttoren():
    """The Munttoren on Muntplein: the brick base of the medieval Regulierspoort
    with sandstone bands, an octagonal timber upper stage (1620, Hendrick de
    Keyser) with four clock faces, an open bell lantern and an ogee spire,
    about 33 m in all; the small stepped-gable guardhouse beside it."""
    brick = mat("mt-brick", "#8e4634", 0.9)
    stone = mat("mt-stone", "#d9cfb8", 0.85)
    wood = mat("mt-wood", "#e8e2d2", 0.8)
    lead = mat("mt-lead", "#3f4446", 0.6, 0.3)
    gold = mat("mt-gold", "#c9a14a", 0.4, 0.6)
    clock = mat("mt-clock", "#26323a", 0.5)
    # Base: a half-round brick tower about 9 m across.
    base = ngon(4.8, 16)
    prism(base, 14.0, material=brick, name="base")
    for z in (4.0, 9.0, 13.4):
        cyl(5.0, 0.6, at=(0, 0, z), material=stone, seg=16)
    for k in range(3):
        a = k * 2 * math.pi / 3
        w = arch_cutter(1.0, 2.0, 0.3, at=(4.85 * math.cos(a), 4.85 * math.sin(a), 6.0), pointed=False, axis="y")
        w.data.materials.append(clock)
        w.rotation_euler = (0, 0, a + math.pi / 2)
    # Octagonal clock stage.
    prism(ngon(3.4, 8, rot=math.pi / 8), 5.0, z0=14.0, material=stone, name="clock-stage")
    for k in range(4):
        a = k * math.pi / 2
        c = cyl(1.3, 0.2, at=(0, 0, 0), material=clock, seg=16)
        c.rotation_euler = (math.pi / 2, 0, a + math.pi / 2)
        c.location = (3.35 * math.cos(a), 3.35 * math.sin(a), 16.6)
        r = cyl(1.45, 0.15, at=(0, 0, 0), material=gold, seg=16)
        r.rotation_euler = (math.pi / 2, 0, a + math.pi / 2)
        r.location = (3.3 * math.cos(a), 3.3 * math.sin(a), 16.6)
    prism(ngon(3.7, 8, rot=math.pi / 8), 0.6, z0=19.0, material=lead, name="balcony")
    # Open bell lantern: eight posts.
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        box(0.4, 0.4, 4.0, at=(2.6 * math.cos(a), 2.6 * math.sin(a), 19.6), material=wood, name="post")
    cyl(1.0, 1.4, at=(0, 0, 20.6), material=gold, seg=10, r2=0.7)
    prism(ngon(3.0, 8, rot=math.pi / 8), 0.6, z0=23.6, material=wood, name="lantern-top")
    # Ogee spire: a bulb, a slender lantern and a needle with the gilt vane.
    dome(2.6, at=(0, 0, 24.2), material=lead, squash=0.9, seg=8)
    cyl(0.8, 2.0, at=(0, 0, 26.4), material=wood, seg=8)
    cyl(0.9, 4.0, at=(0, 0, 28.4), material=lead, seg=8, r2=0.05)
    dome(0.3, at=(0, 0, 32.4), material=gold, seg=6)
    # Guardhouse with a stepped gable, joined on the west.
    box(8, 6, 7, at=(-7.5, 0, 0), material=brick, name="guardhouse")
    for k in range(4):
        box(8 - k * 1.9, 0.6, 1.0, at=(-7.5, -3.0, 7 + k * 1.0), material=brick, name="step-gable")
    gable(8, 6, 3.6, at=(-7.5, 0, 7), material=lead, along_y=False, name="guard-roof")
    windows(8, 6, 0, 2, 3.4, 2, 1, 1.0, 1.8, clock, sill=0.8, sides="s")


def rijksmuseum():
    """Rijksmuseum (1885, Pierre Cuypers): a Gothic-Renaissance palace of red
    brick and cream stone, about 230 × 95 m round two courtyards, under steep
    grey slate roofs, with two towers flanking the central passage that runs
    under the building. Front faces −y (Stadhouderskade)."""
    brick = mat("rm-brick", "#a4523b", 0.9)
    stone = mat("rm-stone", "#e2d6bb", 0.85)
    slate = mat("rm-slate", "#4e5660", 0.75)
    glass = mat("rm-glass", "#3a4246", 0.3, 0.2)
    gold = mat("rm-gold", "#c9a14a", 0.4, 0.6)
    L, D, H = 230.0, 95.0, 24.0
    # Ring of wings round two courtyards; the centre block holds the passage.
    for y, d in ((-D / 2 + 10, 20), (D / 2 - 10, 20)):
        box(L, d, H, at=(0, y, 0), material=brick, name="wing")
        gable(L, d + 1, 9, at=(0, y, H), material=slate, name="roof")
    for x in (-L / 2 + 10, -20, 20, L / 2 - 10):
        box(20 if abs(x) > 30 else 40, D - 40, H, at=(x if abs(x) > 30 else 0, 0, 0), material=brick, name="cross-wing")
        gable(20 if abs(x) > 30 else 40, D - 40, 9, at=(x if abs(x) > 30 else 0, 0, H), material=slate, along_y=True, name="roof")
    # Stone bands and rows of tall windows on the front and back.
    for z in (6.5, 15.5, H - 1.2):
        box(L + 0.4, D + 0.4, 0.8, at=(0, 0, z), material=stone, name="band")
    for fy in (-1, 1):
        for i in range(40):
            x = -L / 2 + 4 + i * (L - 8) / 39
            if abs(x) < 14:
                continue
            for z in (2.0, 8.4, 17.0):
                box(2.0, 0.2, 4.4, at=(x, fy * (D / 2 + 0.05), z), material=glass, name="win")
    # End pavilions with stepped stone gables and dormers.
    for s in (-1, 1):
        box(24, D + 2, H + 4, at=(s * (L / 2 - 12), 0, 0), material=brick, name="end-pavilion")
        gable(24, D + 3, 12, at=(s * (L / 2 - 12), 0, H + 4), material=slate, name="end-roof")
    # The central gatehouse: the passage arches, flanked by the two towers.
    box(36, D - 10, H + 8, at=(0, 0, 0), material=brick, name="centre")
    for fy in (-1, 1):
        for x in (-6, 0, 6):
            a = arch_cutter(4.2, 8.0, 0.6, at=(x, fy * (D / 2 - 4.7), 0), pointed=False, axis="y")
            a.data.materials.append(glass)
        box(28, 0.3, 6, at=(0, fy * (D / 2 - 4.6), 12), material=stone, name="tableau")
        text("RIJKSMUSEUM", 1.4, at=(0, fy * (D / 2 - 4.9), 19.6), material=gold, depth=0.15, face="y-" if fy < 0 else "y+")
    gable(36, D - 9, 12, at=(0, 0, H + 8), material=slate, name="centre-roof")
    for s in (-1, 1):
        tx = s * 15
        box(11, 11, 52, at=(tx, -D / 2 + 9, 0), material=brick, name="tower")
        for z in (12, 24, 36, 48):
            box(11.6, 11.6, 0.8, at=(tx, -D / 2 + 9, z), material=stone, name="tower-band")
        for f in (-1, 1):
            box(2.2, 0.2, 7, at=(tx, -D / 2 + 9 + f * 5.55, 40), material=glass, name="tower-win")
        pyramid(12, 12, 22, at=(tx, -D / 2 + 9, 52), material=slate, name="spire")
        cyl(0.15, 3.0, at=(tx, -D / 2 + 9, 74), material=gold, seg=4)


def magere_brug():
    """The Magere Brug over the Amstel (1934 in wood, steel since 1969): a white
    double-leaf drawbridge in the middle, with tall white portal frames
    carrying the balance beams, between low brick arches. x runs east."""
    white = mat("mb-white", "#f1efe8", 0.6)
    brick = mat("mb-brick", "#ece8de", 0.75)
    stone = mat("mb-stone", "#dcd6ca", 0.85)
    road = mat("mb-road", "#6d625a", 0.9)
    lamp = mat("mb-lamp", "#f3e4b8", 0.4, glow=1.0)
    W, z = 7.4, 4.2
    L = 90.0
    # Masonry arches either side of the moving span.
    for s in (-1, 1):
        for i in range(3):
            x0 = s * (9 + i * 12)
            b = box(12.2, W, z, at=(x0 + s * 6, 0, 0), material=brick, name="arch-span")
            cut(b, arch_cutter(9.0, 3.4, W + 2, at=(x0 + s * 6, 0, -0.4), pointed=False, axis="x"))
        box(8, W + 3, z + 1.2, at=(s * (L / 2 - 4), 0, 0), material=brick, name="abutment")
    box(L, W, 0.4, at=(0, 0, z), material=stone, name="deck")
    box(L, W - 2.4, 0.08, at=(0, 0, z + 0.4), material=road, name="road")
    # Moving leaves and the two white portals with the balance beams.
    box(18, W, 0.6, at=(0, 0, z - 0.2), material=white, name="leaves")
    for s in (-1, 1):
        x = s * 9
        box(2.4, W + 2, z, at=(x, 0, 0), material=stone, name="pier")
        for y in (-W / 2 - 0.4, W / 2 + 0.4):
            box(0.5, 0.5, 9.0, at=(x, y, z), material=white, name="portal-post")
            # The balance beam: a long white lattice girder reaching back over the arches.
            tube([(x + s * 8, y, z + 6.5), (x - s * 9.5, y, z + 9.0)], 0.25, white, seg=4, name="beam")
            tube([(x + s * 8, y, z + 5.8), (x - s * 9.5, y, z + 8.3)], 0.2, white, seg=4, name="beam")
            for k in range(6):
                t = k / 5
                xx = x + s * 8 + (-s * 17.5) * t
                tube([(xx, y, z + 5.8 + 2.5 * t), (xx, y, z + 6.5 + 2.5 * t)], 0.12, white, seg=3)
            tube([(x - s * 9.5, y, z + 8.3), (x - s * 9.5, y, z + 0.6)], 0.1, white, seg=3, name="rod")
        box(0.6, W + 1.4, 0.6, at=(x, 0, z + 9.0), material=white, name="portal-top")
        box(0.6, W + 1.4, 0.5, at=(x, 0, z + 6.2), material=white, name="portal-mid")
    # White railings and lamps along the whole bridge.
    for y in (-W / 2, W / 2):
        box(L, 0.15, 1.0, at=(0, y, z + 0.4), material=white, name="rail")
        for k in range(-4, 5):
            cyl(0.08, 2.2, at=(k * 10, y, z + 0.4), material=white, seg=4)
            dome(0.2, at=(k * 10, y, z + 2.6), material=lamp, seg=6)
    # Strings of bulbs on the arches (lit at night).
    for s in (-1, 1):
        for i in range(3):
            x0 = s * (9 + i * 12) + s * 6
            for fy in (-1, 1):
                pts = [(x0 + 4.5 * math.cos(t), fy * (W / 2 + 0.1), 3.0 + 1.0 * math.sin(t)) for t in [k * math.pi / 8 for k in range(9)]]
                tube(pts, 0.08, lamp, seg=3, name="bulbs")


def royal_palace_amsterdam():
    """The Royal Palace on Dam Square (1665, Jacob van Campen): a classical
    sandstone block about 80 × 57 m and 33 m to the cornice, with a central
    projecting bay and sculpted pediment on each front, and an octagonal cupola
    rising to 51 m, topped by a cog-ship vane. The Dam front faces −y."""
    stone = mat("rp-stone", "#cdb588", 0.85)
    stone_dk = mat("rp-stone-dk", "#a8946c", 0.88)
    glass = mat("rp-glass", "#3a4246", 0.3, 0.2)
    copper = mat("rp-copper", "#6f8f83", 0.55, 0.3)
    lead = mat("rp-lead", "#3c4654", 0.7)
    gold = mat("rp-gold", "#c9a14a", 0.4, 0.6)
    L, D, H = 80.0, 57.0, 33.0
    box(L, D, H, at=(0, 0, 0), material=stone, name="body")
    for z in (2.2, 11.5, 22.0, H - 1.6):
        box(L + 0.4, D + 0.4, 0.8, at=(0, 0, z), material=stone_dk, name="cornice")
    # Pilasters and windows (23 bays on the long fronts).
    for fy in (-1, 1):
        for i in range(23):
            x = -L / 2 + (i + 0.5) * L / 23
            for z in (3.4, 7.6, 12.6, 17.0, 23.2, 27.8):
                box(1.5, 0.15, 2.4, at=(x, fy * (D / 2 + 0.05), z), material=glass, name="win")
            box(0.5, 0.3, H - 3, at=(x - L / 46, fy * (D / 2 + 0.1), 2.2), material=stone_dk, name="pilaster")
    for fx in (-1, 1):
        for i in range(15):
            y = -D / 2 + (i + 0.5) * D / 15
            for z in (3.4, 7.6, 12.6, 17.0, 23.2, 27.8):
                box(0.15, 1.5, 2.4, at=(fx * (L / 2 + 0.05), y, z), material=glass, name="win")
    # Central bays with pediments.
    for fy in (-1, 1):
        box(26, 1.6, H + 1, at=(0, fy * (D / 2 + 0.8), 0), material=stone, name="risalit")
        p = gable(28, 2.4, 6.5, at=(0, fy * (D / 2 + 0.9), H + 1), material=stone, name="pediment")
        box(14, 0.3, 3.2, at=(0, fy * (D / 2 + 1.8), H + 1.6), material=stone_dk, name="relief")
        # Seven small arched entrances on the Dam side (no grand door: a symbol of peace).
        if fy < 0:
            for k in range(-3, 4):
                a = arch_cutter(2.0, 3.6, 0.4, at=(k * 3.4, -D / 2 - 1.65, 0), pointed=False, axis="y")
                a.data.materials.append(glass)
    # Roof behind the parapet and the cupola.
    frustum(L - 2, D - 2, L - 20, D - 30, 5, at=(0, 0, H), material=lead, name="roof")
    prism(ngon(6.5, 8, rot=math.pi / 8), 9, z0=H + 5, material=stone, name="drum")
    for k in range(8):
        a = k * math.pi / 4
        box(0.3, 1.6, 5.0, at=(6.2 * math.cos(a), 6.2 * math.sin(a), H + 7), material=glass, rot=a, name="drum-win")
    prism(ngon(7.0, 8, rot=math.pi / 8), 0.8, z0=H + 14, material=stone_dk, name="drum-cornice")
    dome(6.4, at=(0, 0, H + 14.8), material=copper, squash=0.75, seg=8)
    cyl(2.0, 3.4, at=(0, 0, H + 19.4), material=stone, seg=8, name="lantern")
    dome(2.0, at=(0, 0, H + 22.8), material=copper, seg=8)
    # The cog ship weathervane.
    box(1.8, 0.2, 0.6, at=(0, 0, H + 24.8), material=gold, name="ship")
    cyl(0.05, 1.2, at=(0, 0, H + 25.4), material=gold, seg=4)


# ---------------------------------------------------------------- Singapore, Shanghai


def katong_shophouses():
    """Koon Seng Road, Joo Chiat: two rows of 1920s Peranakan terrace houses
    facing each other across the street, each about 5.5 m wide and two storeys,
    with pastel fronts, white pilasters, glazed tile panels, tall shuttered
    windows and terracotta tiled roofs. x runs along the road."""
    trim = mat("ks-trim", "#f3efe6", 0.75)
    tile = mat("ks-tile", "#ad5a3f", 0.85)
    glass = mat("ks-glass", "#2f3940", 0.3, 0.2)
    tiles = mat("ks-tiles", "#4f7fa0", 0.5)
    road = mat("ks-road", "#55534f", 0.95)
    leaf = mat("ks-leaf", "#4a7a3c", 0.85)
    colours = ["#e8a9b4", "#a9d8c2", "#f0d78a", "#a8c8e6", "#f2bf9a", "#c7b5e0", "#b8dca3", "#f3a99a"]
    W, D = 5.6, 18.0
    box(110, 8, 0.1, at=(0, 0, 0), material=road, name="road")
    for side in (-1, 1):
        for i in range(18):
            x = -50 + i * W
            yc = side * (4 + 4 + D / 2)
            wall = mat(f"ks-wall-{(i + (side > 0) * 3) % 8}", colours[(i + (side > 0) * 3) % 8], 0.8)
            box(W - 0.15, D, 8.4, at=(x, yc, 0), material=wall, name="house")
            fy = yc - side * D / 2
            # Front: two pilasters, the upstairs windows with shutters, tile panels, a door.
            for px in (-W / 2 + 0.3, W / 2 - 0.3):
                box(0.4, 0.3, 8.4, at=(x + px, fy - side * 0.15, 0), material=trim, name="pilaster")
            for wx in (-1.3, 0, 1.3):
                box(0.9, 0.12, 2.2, at=(x + wx, fy - side * 0.08, 5.0), material=glass, name="win")
            box(W - 1.0, 0.12, 0.8, at=(x, fy - side * 0.08, 3.8), material=tiles, name="tile-panel")
            box(1.4, 0.12, 2.4, at=(x - 1.2, fy - side * 0.08, 0.6), material=glass, name="door")
            box(W, 0.6, 0.4, at=(x, fy - side * 0.3, 8.0), material=trim, name="cornice")
            gable(W - 0.1, D + 1.0, 2.6, at=(x, yc, 8.4), material=tile, along_y=True, name="roof")
            # Front garden wall and a low gate.
            box(W - 0.2, 0.25, 1.2, at=(x, fy - side * 3.0, 0), material=trim, name="garden-wall")
        _trees([(x, side * 6.4, 0) for x in range(-48, 50, 16)], 6, leaf)


def century_park_shanghai():
    """Century Park, Pudong: lawns sweeping down to the Jingtian lake, curving
    paths, bridges and islands of trees. A slice around the lake. Thin ground
    layers over the map's own ground."""
    lawn = mat("cp-lawn", "#6aa04b", 0.9)
    lawn_dk = mat("cp-lawn-dk", "#58893e", 0.9)
    path = mat("cp-path", "#c9bfae", 0.9)
    water = mat("cp-water", "#5f8f97", 0.2)
    leaf = mat("cp-leaf", "#3f6d36", 0.85)
    leaf2 = mat("cp-leaf-2", "#5a8a3e", 0.85)
    white = mat("cp-white", "#eeece6", 0.7)
    prism([(-250, -180), (250, -180), (250, 180), (-250, 180)], 0.15, material=lawn, name="lawn")
    lake = [(130 * math.cos(a) + 20 * math.cos(3 * a), 80 * math.sin(a) + 12 * math.sin(2 * a)) for a in [i * 2 * math.pi / 40 for i in range(40)]]
    prism(lake, 0.25, z0=0.0, material=water, name="lake")
    for k in range(5):
        r = 150 + k * 14
        ring = [(r * math.cos(a), r * 0.62 * math.sin(a)) for a in [i * 2 * math.pi / 48 for i in range(48)]]
        if k == 2:
            for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
                box(math.hypot(bx - ax, by - ay) + 0.4, 5, 0.3, at=((ax + bx) / 2, (ay + by) / 2, 0), material=path, rot=math.atan2(by - ay, bx - ax), name="path")
    # A white footbridge across the lake's narrow waist.
    pts = [(-10 + 20 * t, -80 + 160 * t, 1.2 + 2.0 * math.sin(math.pi * t)) for t in [i / 16 for i in range(17)]]
    for (ax, ay, az), (bx, by, bz) in zip(pts, pts[1:]):
        box(4, math.hypot(bx - ax, by - ay) + 0.3, 0.5, at=((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), material=white, rot=math.atan2(by - ay, bx - ax) - math.pi / 2, name="bridge")
    # Groves of trees round the lawns.
    import random

    rng = random.Random(7)
    pts = []
    while len(pts) < 140:
        x, y = rng.uniform(-245, 245), rng.uniform(-175, 175)
        if (x / 165) ** 2 + (y / 105) ** 2 > 1.0:
            pts.append((x, y, 0.15))
    for i, p in enumerate(pts):
        _trees([p], 9 + (i % 4), leaf if i % 3 else leaf2)
    for k in range(6):
        prism(ngon(18, 10, cx=-200 + k * 80, cy=150 if k % 2 else -150), 0.2, z0=0.05, material=lawn_dk, name="meadow")


# ---------------------------------------------------------------- Santa Barbara and Redmond


def stearns_wharf():
    """Stearns Wharf (1872): a 686 m timber pier from the foot of State Street,
    about 14 m wide with a lane for cars, and a cluster of weathered wooden
    shops and restaurants near its outer end. x runs from the shore out to sea."""
    deck = mat("sw-deck", "#8a7a66", 0.9)
    pile = mat("sw-pile", "#5d4e3f", 0.9)
    wood = mat("sw-wood", "#c8c5bc", 0.85)
    wood_dk = mat("sw-wood-dk", "#8d8b85", 0.9)
    roof = mat("sw-roof", "#5b5550", 0.85)
    trim = mat("sw-trim", "#e8e2d4", 0.8)
    glass = mat("sw-glass", "#3a4347", 0.3, 0.2)
    L, W, z = 686.0, 14.0, 5.0
    box(L, W, 0.6, at=(0, 0, z - 0.6), material=deck, name="deck")
    for x in range(int(-L / 2), int(L / 2) + 1, 9):
        for y in (-W / 2 + 0.6, 0, W / 2 - 0.6):
            cyl(0.25, z - 0.6, at=(x, y, 0), material=pile, seg=5)
    for y in (-W / 2, W / 2):
        box(L, 0.2, 1.0, at=(0, y, z), material=wood_dk, name="rail")
    # The shops near the end (the outer 200 m), varied heights and gables.
    x = L / 2 - 230
    i = 0
    while x < L / 2 - 20:
        w = [16, 12, 22, 14][i % 4]
        h = [5.0, 6.5, 7.5, 5.5][i % 4]
        side = 1 if i % 2 else -1
        box(w, 9, h, at=(x + w / 2, side * 2.5, z), material=wood if i % 3 else wood_dk, name="shop")
        gable(w + 0.6, 10, 2.4, at=(x + w / 2, side * 2.5, z + h), material=roof, name="roof")
        for k in range(int(w / 3)):
            box(1.6, 0.15, 1.8, at=(x + 1.5 + k * 3, side * 2.5 - side * 4.55, z + 1.4), material=glass, name="win")
        x += w + 6
        i += 1
    # Pelican-topped sign posts at the shore end.
    for y in (-W / 2 - 1, W / 2 + 1):
        box(1.0, 1.0, 5.0, at=(-L / 2 + 2, y, 0), material=trim, name="gate-post")


def sb_courthouse():
    """Santa Barbara County Courthouse (1929, William Mooser III): Spanish
    Colonial Revival in white stucco under red tile roofs, an L round the
    sunken garden, with the great Arch entrance through the main wing and the
    El Mirador clock tower (26 m). The garden side faces +y."""
    stucco = mat("sbc-stucco", "#f1ece1", 0.85)
    tile = mat("sbc-tile", "#b0563c", 0.85)
    glass = mat("sbc-glass", "#33393c", 0.3, 0.2)
    wood = mat("sbc-wood", "#5a3f2c", 0.85)
    lawn = mat("sbc-lawn", "#5f9446", 0.9)
    clock = mat("sbc-clock", "#22303a", 0.5)
    # Main wing along x with the big arch, and the wing running back along y.
    main = box(100, 16, 13, at=(0, 0, 0), material=stucco, name="main")
    cut(main, arch_cutter(9.0, 11.0, 20, at=(-8, 0, 0), pointed=False, axis="y"))
    gable(101, 17, 4.0, at=(0, 0, 13), material=tile, name="roof")
    box(16, 60, 11, at=(42, 38, 0), material=stucco, name="east-wing")
    gable(17, 61, 3.6, at=(42, 38, 11), material=tile, along_y=True, name="roof")
    # Rows of deep-set windows and wooden balconies.
    for i in range(18):
        x = -46 + i * 5.4
        if abs(x + 8) < 6:
            continue
        for z in (2.0, 7.6):
            for fy in (-1, 1):
                box(1.4, 0.15, 2.4, at=(x, fy * 8.05, z), material=glass, name="win")
        if i % 4 == 1:
            box(4, 1.0, 0.3, at=(x, 8.6, 7.0), material=wood, name="balcony")
    # El Mirador clock tower at the corner of the two wings.
    tx, ty = 36, 4
    box(9, 9, 22, at=(tx, ty, 0), material=stucco, name="tower")
    for f in range(4):
        a = f * math.pi / 2
        c = cyl(1.4, 0.2, at=(0, 0, 0), material=clock, seg=16)
        c.rotation_euler = (math.pi / 2, 0, a + math.pi / 2)
        c.location = (tx + 4.6 * math.cos(a), ty + 4.6 * math.sin(a), 17.6)
    box(7.6, 7.6, 3.2, at=(tx, ty, 22), material=stucco, name="belvedere")
    for fx in (-1, 1):
        a = arch_cutter(2.4, 2.8, 0.3, at=(tx + fx * 3.85, ty, 22.2), pointed=False, axis="x")
        a.data.materials.append(glass)
        a2 = arch_cutter(2.4, 2.8, 0.3, at=(tx, ty + fx * 3.85, 22.2), pointed=False, axis="y")
        a2.data.materials.append(glass)
    pyramid(8.8, 8.8, 3.0, at=(tx, ty, 25.2), material=tile, name="tower-roof")
    # The sunken garden lawn in the crook of the L.
    prism([(-50, 9), (33, 9), (33, 70), (-50, 70)], 0.15, material=lawn, name="garden")


def marymoor_park():
    """Marymoor Park, Redmond: the 1904 Clise Mansion (a shingled hunting lodge
    with a big hipped roof and wide porch) and the Willowmoor Farm windmill
    beside it, among lawns and trees."""
    shingle = mat("mm-shingle", "#7a5a3e", 0.9)
    trim = mat("mm-trim", "#eeeae0", 0.8)
    roof = mat("mm-roof", "#4c4a48", 0.85)
    glass = mat("mm-glass", "#33393c", 0.3, 0.2)
    lawn = mat("mm-lawn", "#5f9446", 0.9)
    leaf = mat("mm-leaf", "#2f5a32", 0.85)
    white = mat("mm-white", "#efece4", 0.75)
    prism([(-60, -40), (60, -40), (60, 40), (-60, 40)], 0.15, material=lawn, name="lawn")
    # Clise Mansion.
    box(26, 14, 7.5, at=(-12, 0, 0), material=shingle, name="mansion")
    frustum(28, 16, 12, 3, 5.0, at=(-12, 0, 7.5), material=roof, name="roof")
    for k in range(5):
        box(1.4, 0.15, 1.8, at=(-22 + k * 5, -7.05, 1.2), material=glass, name="win")
        box(1.4, 0.15, 1.6, at=(-22 + k * 5, -7.05, 4.6), material=glass, name="win")
    box(24, 3.4, 0.4, at=(-12, -8.8, 0.6), material=trim, name="porch")
    box(24, 3.6, 0.3, at=(-12, -8.9, 3.4), material=roof, name="porch-roof")
    for k in range(7):
        box(0.3, 0.3, 2.8, at=(-23 + k * 3.8, -10.4, 0.6), material=trim, name="porch-post")
    for x in (-20, -4):
        box(1.4, 1.4, 3.2, at=(x, 2, 11), material=mat("mm-stone", "#8f8a80", 0.9), name="chimney")
    # The Willowmoor windmill: a Dutch-style octagonal tower clad in brown
    # shingles, with a rounded cap and four lattice sails facing +x.
    wx, wy = 26, 10
    mill = mat("mm-mill", "#9a5a38", 0.9)
    cyl(3.0, 12, at=(wx, wy, 0), material=mill, seg=8, r2=2.1, name="windmill-tower")
    cyl(2.4, 0.4, at=(wx, wy, 12), material=trim, seg=8, name="windmill-ring")
    dome(2.3, at=(wx, wy, 12.4), material=mill, squash=0.9, seg=8)
    hx, hz = wx + 2.6, 13.0
    tube([(wx, wy, hz), (hx + 0.4, wy, hz)], 0.2, trim, seg=4, name="axle")
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        ca, sa = math.cos(a), math.sin(a)
        tube([(hx, wy, hz), (hx, wy + 6.5 * ca, hz + 6.5 * sa)], 0.14, trim, seg=4, name="sail-spar")
        # Lattice: two long rails and cross bars on one side of the spar.
        px, pz = -sa, ca
        for off in (0.35, 1.3):
            tube([(hx, wy + 1.2 * ca + off * px, hz + 1.2 * sa + off * pz), (hx, wy + 6.4 * ca + off * px, hz + 6.4 * sa + off * pz)], 0.06, trim, seg=3)
        for j in range(7):
            r = 1.2 + j * 5.2 / 6
            tube([(hx, wy + r * ca, hz + r * sa), (hx, wy + r * ca + 1.3 * px, hz + r * sa + 1.3 * pz)], 0.05, trim, seg=3)
    _trees([(x, y, 0.15) for x, y in ((-40, 20), (-30, 28), (0, 30), (40, -25), (-45, -25), (10, -30))], 18, leaf, r=5)


MODELS = {
    "lovett-hall": lovett_hall,
    "texas-medical-center": st_lukes_tower,
    "munttoren": munttoren,
    "rijksmuseum": rijksmuseum,
    "magere-brug": magere_brug,
    "royal-palace-amsterdam": royal_palace_amsterdam,
    "katong-shophouses": katong_shophouses,
    "century-park-shanghai": century_park_shanghai,
    "stearns-wharf": stearns_wharf,
    "sb-courthouse": sb_courthouse,
    "marymoor-park": marymoor_park,
}
