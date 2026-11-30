"""Kyoto landmarks around Gion, Higashiyama and the Kamo River.

Built to published dimensions (Wikipedia, Kyoto City, the shrines' own
pages). Proportions the sources leave out follow Wikimedia Commons photos.
"""

import math

import bmesh

from lm_lib import _obj, box, cyl, dome, frustum, gable, loft, mat, prism, pyramid, tube

VERMILION = "#c8452f"


def _hip_roof(w, d, h, at, material, flare=0.6, name="roof"):
    """A Japanese hipped roof (yosemune / irimoya-like) with up-turned eaves:
    an overhanging thin eave slab and a steep hip above it."""
    x, y, z = at
    box(w, d, 0.35, at=(x, y, z), material=material, name=name + "-eave")
    # Eave corners turn up.
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube([(x + sx * (w / 2 - 1.2), y + sy * (d / 2 - 1.2), z + 0.3), (x + sx * w / 2, y + sy * d / 2, z + 0.3 + flare)], 0.25, material, seg=4)
    frustum(w - 1.0, d - 1.0, max(0.6, w * 0.35), 0.5, h, at=(x, y, z + 0.3), material=material, name=name)


def _irimoya(w, d, h, at, material, name="roof"):
    """Hip-and-gable roof: a hipped lower slope with a small gable on top."""
    x, y, z = at
    box(w, d, 0.4, at=(x, y, z), material=material, name=name + "-eave")
    frustum(w - 0.6, d - 0.6, w * 0.7, d * 0.35, h * 0.6, at=(x, y, z + 0.35), material=material, name=name)
    gable(w * 0.7, d * 0.35, h * 0.4, at=(x, y, z + 0.35 + h * 0.6), material=material, name=name + "-gable")


def yasaka_shrine():
    """The Nishi-rōmon, Yasaka Shrine's vermilion west gate (1497, rebuilt), at
    the top of the stone steps facing Shijō-dōri: two storeys, about 9.5 m wide,
    13 m tall, under a hip-and-gable cypress-bark roof; white plaster panels.
    The front (and the steps) face +y."""
    red = mat("ys-vermilion", VERMILION, 0.75)
    white = mat("ys-white", "#efeadf", 0.85)
    roof = mat("ys-roof", "#4b3d34", 0.9)
    stone = mat("ys-stone", "#b3ab9d", 0.9)
    gold = mat("ys-gold", "#c9a14a", 0.4, 0.6)
    W, D = 9.6, 5.4
    # Stone platform and the wide steps down to the street.
    box(16, 12, 2.2, at=(0, 0, 0), material=stone, name="platform")
    for k in range(7):
        box(12, 1.0, 2.2 - k * 0.31, at=(0, 6.5 + k * 1.0, 0), material=stone, name="step")
    z = 2.2
    # Ground storey: three bays, posts, a central opening; guardian alcoves either side.
    for x in (-W / 2, -W / 6, W / 6, W / 2):
        for y in (-D / 2, 0, D / 2):
            cyl(0.28, 5.2, at=(x, y, z), material=red, seg=8)
    for sx in (-1, 1):
        box(W / 3 - 0.4, D - 0.4, 2.6, at=(sx * W / 3, 0, z + 0.4), material=red, name="alcove")
        box(W / 3 - 0.8, 0.15, 1.6, at=(sx * W / 3, D / 2 - 0.1, z + 2.6), material=white, name="panel")
    box(W + 0.6, D + 0.6, 0.6, at=(0, 0, z + 5.2), material=red, name="tie-beam")
    _hip_roof(W + 4.2, D + 4.0, 1.4, (0, 0, z + 5.8), roof, flare=0.5, name="lower-roof")
    # Balcony storey with railings.
    z2 = z + 7.2
    box(W - 0.8, D - 0.8, 3.4, at=(0, 0, z2), material=red, name="upper")
    for x in (-W / 3, 0, W / 3):
        box(W / 3 - 1.2, 0.12, 2.0, at=(x, D / 2 - 0.35, z2 + 0.8), material=white, name="upper-panel")
        box(W / 3 - 1.2, 0.12, 2.0, at=(x, -D / 2 + 0.35, z2 + 0.8), material=white, name="upper-panel")
    box(W + 0.8, D + 0.8, 0.15, at=(0, 0, z2), material=red, name="balcony")
    for y in (-D / 2 - 0.35, D / 2 + 0.35):
        box(W + 0.8, 0.12, 0.7, at=(0, y, z2 + 0.15), material=red, name="rail")
    box(1.6, 0.2, 1.0, at=(0, D / 2 + 0.2, z2 + 2.4), material=gold, name="plaque")
    _irimoya(W + 4.6, D + 4.4, 4.2, (0, 0, z2 + 3.4), roof, name="upper-roof")
    for sx in (-1, 1):
        box(0.6, 0.6, 0.5, at=(sx * (W * 0.35), 0, z2 + 3.4 + 4.2), material=gold, name="ridge-end")
    # Tall stone lanterns either side of the steps.
    for sx in (-1, 1):
        box(0.8, 0.8, 2.4, at=(sx * 7.5, 9, 0), material=stone, name="lantern")
        pyramid(1.4, 1.4, 0.7, at=(sx * 7.5, 9, 2.4), material=stone, name="lantern-cap")


def _bridge_deck(L, W, z, material, rail, n_spans=4, pier=None):
    box(L, W, 1.2, at=(0, 0, z - 1.2), material=material, name="deck")
    if pier:
        for i in range(1, n_spans):
            x = -L / 2 + i * L / n_spans
            box(2.0, W - 2, z - 1.2, at=(x, 0, 0), material=pier, name="pier")


def shijo_ohashi():
    """Shijō Ōhashi (1942): a 65 m concrete bridge, 25 m wide, low over the Kamo,
    with pale stone-coloured balustrades and lamp posts. x runs east."""
    concrete = mat("so-concrete", "#c4beb3", 0.9)
    road = mat("so-road", "#55534f", 0.95)
    walk = mat("so-walk", "#b5ab9b", 0.9)
    lamp = mat("so-lamp", "#3c3f3f", 0.6, 0.4)
    light = mat("so-light", "#f1e6c4", 0.4, glow=1.0)
    L, W, z = 65.0, 25.0, 5.0
    _bridge_deck(L, W, z, concrete, None, 3, concrete)
    box(L, 15, 0.12, at=(0, 0, z), material=road, name="road")
    for s in (-1, 1):
        box(L, 4.6, 0.25, at=(0, s * 10, z), material=walk, name="walk")
        box(L, 0.5, 1.1, at=(0, s * 12.3, z + 0.25), material=concrete, name="parapet")
        for k in range(6):
            x = -L / 2 + 5 + k * (L - 10) / 5
            box(0.9, 0.9, 1.5, at=(x, s * 12.3, z), material=concrete, name="post")
            cyl(0.12, 6, at=(x, s * 12.3, z + 1.5), material=lamp, seg=6)
            box(0.6, 0.6, 0.7, at=(x, s * 12.3, z + 7.5), material=light, name="lamp")


def sanjo_ohashi():
    """Sanjō Ōhashi: the old Tōkaidō's end. 74 m long, 15.5 m wide, with wooden
    railings on stout posts crowned by bronze giboshi finials; low stone piers.
    x runs east."""
    concrete = mat("sj-concrete", "#bdb6aa", 0.9)
    road = mat("sj-road", "#58554f", 0.95)
    wood = mat("sj-wood", "#6e5640", 0.85)
    bronze = mat("sj-bronze", "#5f6a52", 0.45, 0.6)
    stone = mat("sj-stone", "#a39d91", 0.9)
    L, W, z = 74.0, 15.5, 4.8
    _bridge_deck(L, W, z, wood, None, 5, None)
    box(L, 10.5, 0.12, at=(0, 0, z), material=road, name="road")
    # Timber trestle bents every 7 m, four legs each on stone footings, with cross ties.
    for k in range(1, 11):
        x = -L / 2 + k * L / 11
        for y in (-6.0, -2.0, 2.0, 6.0):
            box(0.7, 0.7, 0.8, at=(x, y, 0), material=stone, name="footing")
            box(0.55, 0.55, z - 1.2, at=(x, y, 0), material=wood, name="leg")
        box(0.5, 13.0, 0.5, at=(x, 0, z - 2.6), material=wood, name="tie")
        tube([(x, -6, 0.8), (x, 6, z - 1.4)], 0.18, wood, seg=4)
    for s in (-1, 1):
        box(L, 2.2, 0.2, at=(0, s * 6.5, z), material=mat("sj-walk", "#b8ad9a", 0.9), name="walk")
        for z_rail in (0.45, 0.95):
            box(L, 0.22, 0.18, at=(0, s * 7.6, z + z_rail), material=wood, name="rail")
        for k in range(18):
            x = -L / 2 + k * L / 17
            big = k % 4 == 0 or k == 17
            r = 0.3 if big else 0.16
            box(r * 2, r * 2, 1.25, at=(x, s * 7.6, z), material=wood, name="post")
            if big:
                cyl(0.32, 0.2, at=(x, s * 7.6, z + 1.25), material=bronze, seg=8)
                dome(0.34, at=(x, s * 7.6, z + 1.45), material=bronze, squash=1.3, seg=8)
                cyl(0.06, 0.25, at=(x, s * 7.6, z + 1.9), material=bronze, seg=4, r2=0.01)


def gion_shirakawa():
    """The Shirakawa canal in Gion: a shallow stone-walled stream lined with
    weeping willows and cherries, wooden teahouses on the north bank with
    their rooms overhanging the water, and the little Tatsumi bridge.
    x runs downstream (west to east along the canal), the houses on +y."""
    water = mat("gs-water", "#4f6b62", 0.2)
    stone = mat("gs-stone", "#9f998e", 0.9)
    paving = mat("gs-paving", "#b8b0a2", 0.9)
    wood = mat("gs-wood", "#5a3f2c", 0.85)
    wood_lt = mat("gs-wood-light", "#7a5a40", 0.85)
    roof = mat("gs-roof", "#3f4144", 0.85)
    plaster = mat("gs-plaster", "#ddd4c1", 0.9)
    willow = mat("gs-willow", "#7c9a4a", 0.85)
    cherry = mat("gs-cherry", "#e4b9c4", 0.85)
    lantern = mat("gs-lantern", "#f2e4c0", 0.5, glow=0.4)
    L = 110.0
    # The canal: water a little below the banks between stone walls.
    box(L, 7, 0.4, at=(0, 0, 0), material=water, name="water")
    for s in (-1, 1):
        box(L, 1.0, 2.0, at=(0, s * 4.0, 0), material=stone, name="wall")
    # South bank: the stone-paved lane with willows.
    box(L, 7, 2.0, at=(0, -8, 0), material=paving, name="lane")
    for k in range(8):
        x = -L / 2 + 6 + k * 14
        cyl(0.25, 4, at=(x, -5.4, 2.0), material=wood, seg=5)
        # A weeping willow: a tall drooping crown.
        cyl(3.0, 4.2, at=(x, -5.0, 3.4), material=willow, seg=8, r2=1.2)
        dome(1.6, at=(x, -5.0, 7.6), material=willow, squash=1.0, seg=8)
        if k % 3 == 1:
            dome(3.0, at=(x + 7, -6.0, 4.0), material=cherry, squash=0.8, seg=8)
            cyl(0.22, 4, at=(x + 7, -6.0, 2.0), material=wood, seg=5)
    # North bank: a row of two-storey teahouses, latticed fronts, tiled roofs.
    x = -L / 2
    i = 0
    while x < L / 2 - 6:
        w = [9.0, 7.5, 10.5, 8.0][i % 4]
        cx = x + w / 2
        box(w - 0.3, 10, 2.0, at=(cx, 10.0, 0), material=stone, name="footing")
        box(w - 0.3, 10, 6.8, at=(cx, 10.0, 2.0), material=plaster, name="house")
        # Rooms overhanging the canal on timber brackets, with sudare blinds.
        box(w - 0.6, 1.4, 2.6, at=(cx, 4.6, 4.8), material=wood, name="overhang")
        box(w - 1.0, 0.12, 1.6, at=(cx, 3.88, 5.2), material=wood_lt, name="blind")
        box(w - 0.3, 0.15, 2.6, at=(cx, 4.95, 2.0), material=wood, name="lower-front")
        gable(w + 0.6, 12.2, 2.6, at=(cx, 9.6, 8.8), material=roof, name="roof")
        box(w + 0.6, 1.6, 0.25, at=(cx, 4.2, 4.6), material=roof, name="pent-roof")
        cyl(0.25, 0.6, at=(cx + w / 2 - 1, 4.0, 5.8), material=lantern, seg=8)
        x += w
        i += 1
    # Tatsumi bridge: a small stone slab bridge with low wooden rails.
    box(3.2, 9.5, 0.4, at=(L / 2 - 14, 0, 2.0), material=stone, name="tatsumi")
    for s in (-1, 1):
        box(0.15, 9.5, 0.7, at=(L / 2 - 14 + s * 1.5, 0, 2.4), material=wood_lt, name="tatsumi-rail")


def yasaka_pagoda():
    """Hōkan-ji's five-storey pagoda (1440), 46 m: a dark timber core about 6.4 m
    square under five grey-tiled roofs that step in, crowned by a bronze sōrin."""
    wood = mat("yp-wood", "#5b3b28", 0.85)
    plaster = mat("yp-plaster", "#e6dccb", 0.9)
    roof = mat("yp-roof", "#4a4b4e", 0.85)
    bronze = mat("yp-bronze", "#4f5444", 0.45, 0.6)
    stone = mat("yp-stone", "#a39d91", 0.9)
    box(12, 12, 1.2, at=(0, 0, 0), material=stone, name="base")
    z = 1.2
    for i in range(5):
        w = 6.4 - i * 0.45
        h = 4.6 if i == 0 else 3.6
        box(w, w, h, at=(0, 0, z), material=wood, name="storey")
        for fx in (-1, 1):
            box(w * 0.3, 0.12, h * 0.55, at=(fx * w * 0.3, -w / 2 - 0.05, z + h * 0.2), material=plaster, name="panel")
            box(w * 0.3, 0.12, h * 0.55, at=(fx * w * 0.3, w / 2 + 0.05, z + h * 0.2), material=plaster, name="panel")
        # Bracket band and the wide roof with up-turned corners.
        box(w + 1.4, w + 1.4, 0.8, at=(0, 0, z + h), material=wood, name="brackets")
        rw = 13.6 - i * 0.9
        box(rw, rw, 0.35, at=(0, 0, z + h + 0.8), material=roof, name="eave")
        frustum(rw - 0.4, rw - 0.4, w + 0.6, w + 0.6, 1.0, at=(0, 0, z + h + 1.1), material=roof, name="roof")
        for sx in (-1, 1):
            for sy in (-1, 1):
                tube([(sx * (rw / 2 - 1.4), sy * (rw / 2 - 1.4), z + h + 1.0), (sx * rw / 2, sy * rw / 2, z + h + 1.7)], 0.22, roof, seg=4)
        z += h + 2.1
    pyramid(5.6, 5.6, 1.6, at=(0, 0, z - 0.2), material=roof, name="top-roof")
    # Sōrin: the bronze spire with nine rings and a flame.
    cyl(0.35, 10.0, at=(0, 0, z + 1.2), material=bronze, seg=8)
    for k in range(9):
        cyl(0.9 - k * 0.03, 0.25, at=(0, 0, z + 2.4 + k * 0.8), material=bronze, seg=10)
    dome(0.5, at=(0, 0, z + 11.0), material=bronze, squash=1.6, seg=8)


def heian_torii():
    """The great torii on Jingū-michi before Heian Shrine (1929): 24.4 m tall,
    pillars 3.6 m across, a 33.9 m top lintel. Vermilion with a black kasagi.
    The beam runs along x."""
    red = mat("ht-vermilion", VERMILION, 0.7)
    black = mat("ht-black", "#26231f", 0.7)
    gold = mat("ht-gold", "#c9a14a", 0.4, 0.6)
    span = 18.0
    for s in (-1, 1):
        cyl(2.0, 1.6, at=(s * span / 2, 0, 0), material=black, seg=16, name="base")
        cyl(1.8, 22.0, at=(s * span / 2, 0, 1.6), material=red, seg=16, r2=1.65, name="pillar")
    # Nuki: the lower tie beam, passing through the pillars.
    box(span + 7, 1.4, 1.8, at=(0, 0, 17.0), material=red, name="nuki")
    # Shimaki and the black kasagi above, the ends swept up.
    box(span + 12, 2.2, 1.6, at=(0, 0, 21.6), material=red, name="shimaki")
    pts = []
    for i in range(13):
        t = (i / 12) * 2 - 1
        pts.append((t * 17.0, 0, 23.4 + 0.9 * t * t))
    tube(pts, 1.1, black, seg=8, name="kasagi")
    # Gakuzuka: the strut in the middle with the gilded tablet.
    box(1.8, 1.4, 3.0, at=(0, 0, 18.8), material=red, name="gakuzuka")
    box(3.0, 0.4, 4.0, at=(0, -0.9, 18.4), material=black, name="tablet")
    box(2.4, 0.2, 3.2, at=(0, -1.15, 18.8), material=gold, name="tablet-gold")


MODELS = {
    "yasaka-shrine": yasaka_shrine,
    "shijo-ohashi": shijo_ohashi,
    "sanjo-ohashi": sanjo_ohashi,
    "gion-shirakawa": gion_shirakawa,
    "yasaka-pagoda": yasaka_pagoda,
    "heian-torii": heian_torii,
}
