"""Beach landmarks: Destin, Sunny Isles Beach, Lido Key (Sarasota) and
Valencia's Patacona–Malvarrosa promenade.

Built to published dimensions (Wikipedia, Florida State Parks, the cities'
pages); proportions the sources leave out follow Wikimedia Commons photos.
The sea is on −y for the shore pieces.
"""

import math
import random

from lm_lib import box, cyl, dome, frustum, gable, loft, mat, ngon, prism, pyramid, text, tube


def _palm(x, y, z, h, leaf, trunk):
    pts = [(x + 0.04 * h * math.sin(t * 1.2), y, z + h * t) for t in [k / 5 for k in range(6)]]
    tube(pts, 0.22, trunk, seg=5, name="palm-trunk")
    tx, ty, tz = pts[-1]
    for k in range(7):
        a = k * 2 * math.pi / 7
        tube([(tx, ty, tz), (tx + 1.8 * math.cos(a), ty + 1.8 * math.sin(a), tz + 0.5), (tx + 3.2 * math.cos(a), ty + 3.2 * math.sin(a), tz - 0.6)], 0.25, leaf, seg=3, name="frond")


def henderson_beach():
    """Henderson Beach State Park, Destin: sugar-white dunes held by sea oats, a
    grey timber boardwalk crossing them to the beach, and a picnic pavilion."""
    sand = mat("hb-sand", "#f1ebdc", 0.95)
    dune = mat("hb-dune", "#ebe3cf", 0.95)
    oats = mat("hb-oats", "#a9a76a", 0.9)
    scrub = mat("hb-scrub", "#5f7a45", 0.9)
    wood = mat("hb-wood", "#9c9284", 0.9)
    roof = mat("hb-roof", "#6e7a78", 0.8)
    rng = random.Random(3)
    box(320, 50, 0.2, at=(0, -25, 0), material=sand, name="beach")
    # Dune ridge: overlapping low mounds with sea oats and scrub behind.
    for i in range(46):
        x = -155 + i * 6.8 + rng.uniform(-2, 2)
        y = 8 + rng.uniform(-4, 6)
        dome(rng.uniform(5, 8), at=(x, y, 0), material=dune, squash=0.4, seg=10)
        for k in range(3):
            dome(0.9, at=(x + rng.uniform(-3, 3), y + rng.uniform(-3, 3), 1.6), material=oats, squash=1.2, seg=5)
    for i in range(30):
        dome(rng.uniform(2.5, 4), at=(-150 + i * 10, 24 + rng.uniform(-3, 3), 0), material=scrub, squash=0.6, seg=8)
    # Boardwalks across the dunes, each ending in steps to the sand.
    for x in (-90, 0, 90):
        box(2.4, 40, 0.3, at=(x, 12, 2.2), material=wood, name="boardwalk")
        for y in range(-6, 32, 4):
            cyl(0.12, 2.2, at=(x - 1.1, y, 0), material=wood, seg=4)
            cyl(0.12, 2.2, at=(x + 1.1, y, 0), material=wood, seg=4)
        for s in (-1, 1):
            box(0.1, 40, 0.9, at=(x + s * 1.2, 12, 2.5), material=wood, name="rail")
    # Pavilion at the landward end.
    box(14, 10, 0.4, at=(0, 38, 0), material=wood, name="pavilion-floor")
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(0.4, 0.4, 3.4, at=(sx * 6.4, 38 + sy * 4.4, 0.4), material=wood, name="post")
    frustum(16, 12, 6, 2, 2.4, at=(0, 38, 3.8), material=roof, name="pavilion-roof")


def porsche_design_tower():
    """Porsche Design Tower, Sunny Isles Beach (2017): 195 m, 60 storeys, a
    rounded glass tower ringed by white balcony slabs on every floor, with the
    car lift in a glass core; a pale podium and pool deck by the beach."""
    glass = mat("pd-glass", "#6f94ab", 0.12, 0.45)
    white = mat("pd-white", "#f1f0ec", 0.5)
    podium = mat("pd-podium", "#d8d3c8", 0.8)
    pool = mat("pd-pool", "#5fb3c9", 0.2)

    def oval(rx, ry, n=28):
        return [(rx * math.cos(a), ry * math.sin(a)) for a in [i * 2 * math.pi / n for i in range(n)]]

    loft(oval(19, 15), oval(19, 15), 10, 190, material=glass, name="tower")
    z = 12.0
    while z < 190:
        loft(oval(21, 17), oval(21, 17), z, z + 0.45, material=white, name="balcony")
        z += 3.0
    loft(oval(18, 14), oval(15, 11), 190, 195, material=white, name="crown")
    prism(oval(26, 22), 10, material=podium, name="podium")
    box(24, 10, 0.3, at=(0, -30, 0), material=pool, name="pool")
    box(40, 22, 0.2, at=(0, -30, -0.05), material=podium, name="pool-deck")


def newport_pier():
    """Newport Fishing Pier, Sunny Isles Beach: a 287 m pier on dark timber
    bents straight out into the Atlantic (+x), with a small widened end and
    the red-brown pier house with its sign at the shore end."""
    concrete = mat("np-concrete", "#a8957c", 0.9)
    pile = mat("np-pile", "#4e4236", 0.9)
    house = mat("np-house", "#7a3a2c", 0.85)
    roof_m = mat("np-roof", "#d9d6cf", 0.7)
    sign = mat("np-sign", "#c8452f", 0.7)
    rail = mat("np-rail", "#e9e7e1", 0.6, 0.2)
    L, W, z = 287.0, 5.4, 5.0
    box(L, W, 0.6, at=(0, 0, z - 0.6), material=concrete, name="deck")
    box(18, 12, 0.6, at=(L / 2 - 9, 0, z - 0.6), material=concrete, name="end")
    for x in range(int(-L / 2), int(L / 2), 8):
        for y in (-W / 2 + 0.4, W / 2 - 0.4):
            box(0.5, 0.5, z - 0.6, at=(x, y, 0), material=pile, name="pile")
    for y in (-W / 2, W / 2):
        box(L - 18, 0.1, 1.1, at=(-9, y, z), material=rail, name="rail")
    for y in (-6, 6):
        box(18, 0.1, 1.1, at=(L / 2 - 9, y, z), material=rail, name="rail")
    box(0.1, 12, 1.1, at=(L / 2, 0, z), material=rail, name="rail")
    for k in range(8):
        cyl(0.08, 3.5, at=(-L / 2 + 20 + k * 35, W / 2, z), material=rail, seg=4)
    # Cross bracing on every bent.
    for x in range(int(-L / 2), int(L / 2), 8):
        tube([(x, -W / 2 + 0.4, 0.5), (x, W / 2 - 0.4, z - 1.2)], 0.12, pile, seg=3)
    # Pier house and the arched sign over the entrance.
    hx = -L / 2 + 8
    box(12, 10, 4.2, at=(hx, 0, z), material=house, name="pier-house")
    gable(13, 11, 2.0, at=(hx, 0, z + 4.2), material=roof_m, name="pier-house-roof")
    for y in (-W / 2 + 0.3, W / 2 - 0.3):
        cyl(0.12, 4.2, at=(hx + 9, y, z), material=rail, seg=4)
    box(0.3, W, 1.0, at=(hx + 9, 0, z + 3.6), material=sign, name="sign")


def st_armands_circle():
    """St. Armands Circle, Lido Key: a roundabout round a landscaped park of
    palms, lawns and statues, ringed by low two-storey shops in pale colours."""
    lawn = mat("sa-lawn", "#5f9446", 0.9)
    road = mat("sa-road", "#55534f", 0.95)
    walk = mat("sa-walk", "#d8d0c0", 0.9)
    leaf = mat("sa-palm", "#4f7a3c", 0.85)
    trunk = mat("sa-trunk", "#8a7a62", 0.9)
    marble = mat("sa-marble", "#eeebe4", 0.6)
    roof = mat("sa-roof", "#b0563c", 0.85)
    colours = ["#f1e3c6", "#e9c9b5", "#cfe0d6", "#f3efe6", "#e8d6a6", "#d7e3ec"]
    prism(ngon(46, 40), 0.25, material=lawn, name="park")
    for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        box(46, 3, 0.3, at=(23 * math.cos(a), 23 * math.sin(a), 0), material=walk, rot=a, name="path")
    cyl(6, 0.35, at=(0, 0, 0), material=walk, seg=20)
    cyl(2.2, 1.2, at=(0, 0, 0.35), material=marble, seg=12, name="fountain")
    # The park is thick with shade trees and clipped hedges between the palms.
    oak = mat("sa-oak", "#3f6a34", 0.85)
    rng = random.Random(7)
    for _ in range(34):
        a, r = rng.uniform(0, 2 * math.pi), rng.uniform(9, 42)
        x, y = r * math.cos(a), r * math.sin(a)
        if min(abs(x), abs(y)) < 2.5:
            continue
        h = rng.uniform(4, 7)
        cyl(0.3, h * 0.5, at=(x, y, 0.25), material=trunk, seg=5)
        dome(rng.uniform(2.8, 4.2), at=(x, y, 0.25 + h * 0.45), material=oak, squash=0.8, seg=7)
    for k in range(10):
        a = k * 2 * math.pi / 10
        _palm(38 * math.cos(a), 38 * math.sin(a), 0.25, 10, leaf, trunk)
        if k % 2 == 0:
            box(1.0, 1.0, 1.4, at=(16 * math.cos(a + 0.3), 16 * math.sin(a + 0.3), 0.25), material=marble, name="statue-plinth")
            cyl(0.35, 2.0, at=(16 * math.cos(a + 0.3), 16 * math.sin(a + 0.3), 1.65), material=marble, seg=6)
    # The ring road and the shops round it.
    ring = [(56 * math.cos(a), 56 * math.sin(a)) for a in [i * 2 * math.pi / 48 for i in range(48)]]
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        box(math.hypot(bx - ax, by - ay) + 0.5, 18, 0.12, at=((ax + bx) / 2, (ay + by) / 2, 0), material=road, rot=math.atan2(by - ay, bx - ax), name="road")
    for k in range(32):
        a = k * 2 * math.pi / 32
        if k % 8 in (0,):
            continue  # the four streets leading out
        r = 76
        wall = mat(f"sa-wall-{k % 6}", colours[k % 6], 0.8)
        box(13, 18, 7.0 + (k % 3), at=(r * math.cos(a), r * math.sin(a), 0), material=wall, rot=a + math.pi / 2, name="shop")
        box(13, 3, 0.3, at=((r - 10) * math.cos(a), (r - 10) * math.sin(a), 3.4), material=roof, rot=a + math.pi / 2, name="awning")


def lido_beach_pavilion():
    """Lido Beach pavilion, Lido Key: a low white beach building with a teal
    roof band, a concession and changing rooms, the public pool beside it and
    the beach in front (−y)."""
    white = mat("lb-white", "#f3f1ea", 0.75)
    teal = mat("lb-teal", "#3f8f92", 0.6)
    glass = mat("lb-glass", "#3a4347", 0.3, 0.2)
    pool = mat("lb-pool", "#5fb8cf", 0.2)
    deck = mat("lb-deck", "#e3dccb", 0.9)
    sand = mat("lb-sand", "#efe6d1", 0.95)
    leaf = mat("lb-palm", "#4f7a3c", 0.85)
    trunk = mat("lb-trunk", "#8a7a62", 0.9)
    box(48, 18, 5.0, at=(0, 0, 0), material=white, name="pavilion")
    box(50, 20, 0.8, at=(0, 0, 5.0), material=teal, name="roof-band")
    box(16, 12, 3.0, at=(0, 0, 5.8), material=white, name="upper")
    box(17, 13, 0.6, at=(0, 0, 8.8), material=teal, name="upper-roof")
    for k in range(10):
        box(2.4, 0.15, 2.2, at=(-21 + k * 4.6, -9.05, 1.2), material=glass, name="win")
    prism([(-40, 12), (-4, 12), (-4, 40), (-40, 40)], 0.2, material=deck, name="pool-deck")
    box(25, 12, 0.3, at=(-22, 26, 0.0), material=pool, name="pool")
    box(160, 60, 0.15, at=(0, -42, 0), material=sand, name="beach")
    for x in range(-60, 61, 15):
        _palm(x, 16, 0, 9, leaf, trunk)


def valencia_promenade():
    """The Paseo Marítimo from Patacona to Malvarrosa: a broad pale promenade
    with palm rows and lamp posts, the low sea wall, and the wide beach down to
    the water (−y). x runs north along the shore."""
    paving = mat("vp-paving", "#e3d9c6", 0.9)
    paving2 = mat("vp-paving-2", "#c9b9a0", 0.9)
    sand = mat("vp-sand", "#e8dcc0", 0.95)
    wall = mat("vp-wall", "#d6cbb6", 0.9)
    leaf = mat("vp-palm", "#4f7a3c", 0.85)
    trunk = mat("vp-trunk", "#8a7a62", 0.9)
    lamp = mat("vp-lamp", "#3a3d3e", 0.6, 0.4)
    light = mat("vp-light", "#f3e4b8", 0.4, glow=1.0)
    wood = mat("vp-wood", "#9c8a72", 0.9)
    L = 420.0
    box(L, 20, 0.6, at=(0, 6, 0), material=paving, name="promenade")
    for k in range(1, int(L / 6), 2):
        box(3, 20, 0.04, at=(-L / 2 + 3 + k * 6, 6, 0.6), material=paving2, name="paving-band")
    box(L, 0.8, 1.0, at=(0, -4.4, 0), material=wall, name="sea-wall")
    box(L, 80, 0.15, at=(0, -45, 0), material=sand, name="beach")
    for x in range(int(-L / 2) + 6, int(L / 2), 12):
        _palm(x, 13.5, 0.6, 10, leaf, trunk)
        cyl(0.12, 5, at=(x + 6, 0, 0.6), material=lamp, seg=5)
        box(0.6, 0.6, 0.4, at=(x + 6, 0, 5.6), material=light, name="lamp")
    # The boat fountain: a white boat in a round pool under a tall curved
    # steel mast that sheds a curtain of water.
    steel = mat("vp-steel", "#b9bdbf", 0.35, 0.6)
    water = mat("vp-water", "#7fc3d3", 0.15)
    boat = mat("vp-boat", "#eeece6", 0.6)
    cyl(9, 0.8, at=(0, 6, 0.6), material=paving2, seg=24, name="pool-rim")
    cyl(8.2, 0.85, at=(0, 6, 0.6), material=water, seg=24, name="pool")
    box(9, 2.2, 1.4, at=(0, 6, 1.2), material=boat, name="boat-hull")
    box(1.2, 1.6, 1.4, at=(5.0, 6, 1.6), material=boat, name="boat-bow")
    pts = [(-1 + 9 * t, 6, 2.6 + 15 * math.sin(t * math.pi * 0.62)) for t in [k / 8 for k in range(9)]]
    tube(pts, 0.18, steel, seg=5, name="mast")
    tube([(-1, 6, 2.6), (-1, 6, 14)], 0.14, steel, seg=5, name="mast-post")
    box(0.2, 1.4, 9, at=(6.5, 6, 2.0), material=water, name="water-curtain")
    # Timber walkways across the sand to the water.
    for x in (-150, -50, 50, 150):
        box(2.2, 60, 0.15, at=(x, -36, 0.15), material=wood, name="walkway")


MODELS = {
    "henderson-beach": henderson_beach,
    "porsche-design-tower": porsche_design_tower,
    "newport-fishing-pier": newport_pier,
    "st-armands-circle": st_armands_circle,
    "lido-beach-pavilion": lido_beach_pavilion,
    "valencia-promenade": valencia_promenade,
}
