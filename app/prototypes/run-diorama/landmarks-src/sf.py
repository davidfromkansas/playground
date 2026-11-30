"""San Francisco landmarks, built to published dimensions.

Sources: Wikipedia, the Golden Gate Bridge District, Caltrans (Bay Bridge),
Pelli Clarke & Partners (Salesforce Tower), Herzog & de Meuron (de Young),
the Presidio Trust and the SF Recreation and Parks Department. Proportions the
sources leave out follow Wikimedia Commons reference photos.

Model frame: x along the landmark's long side (its heading in landmarks.ts),
y 90° to the left of x, z up, base at the lowest ground under the footprint.
"""

import math

import bmesh

from lm_lib import (
    _obj,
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


# ---------------------------------------------------------------- helpers


def _trees(points, h, leaf, r=None, trunk=None):
    trunk = trunk or mat("sf-trunk", "#5a4636", 0.9)
    for x, y, z in points:
        cyl(0.2, h * 0.45, at=(x, y, z), material=trunk, seg=5)
        dome(r or h * 0.35, at=(x, y, z + h * 0.4), material=leaf, squash=1.3, seg=8)


def _cypress(x, y, z, h, leaf):
    """A wind-shaped Monterey cypress: a flat, wide crown."""
    cyl(0.35, h * 0.55, at=(x, y, z), material=mat("sf-trunk", "#5a4636", 0.9), seg=5)
    dome(h * 0.55, at=(x, y, z + h * 0.5), material=leaf, squash=0.55, seg=9)


def _band(curve, off0, off1, z0, z1, material, name="band", closed=False, wall_to=None):
    """A sloping band beside a 2D polyline: from `off0` to `off1` meters out along
    the left normal, rising from z0 to z1 (seating tiers, ramps). With `wall_to`
    a back wall drops from the outer edge to that height."""
    bm = bmesh.new()
    n = len(curve)
    inner, outer, base = [], [], []
    for i, (x, y) in enumerate(curve):
        a = curve[(i - 1) % n] if (closed or i > 0) else curve[i]
        b = curve[(i + 1) % n] if (closed or i < n - 1) else curve[i]
        tx, ty = b[0] - a[0], b[1] - a[1]
        L = math.hypot(tx, ty) or 1
        nx, ny = -ty / L, tx / L
        inner.append(bm.verts.new((x + nx * off0, y + ny * off0, z0)))
        outer.append(bm.verts.new((x + nx * off1, y + ny * off1, z1)))
        if wall_to is not None:
            base.append(bm.verts.new((x + nx * off1, y + ny * off1, wall_to)))
    m = n if closed else n - 1
    for i in range(m):
        j = (i + 1) % n
        bm.faces.new((inner[i], outer[i], outer[j], inner[j]))
        if wall_to is not None:
            bm.faces.new((outer[i], base[i], base[j], outer[j]))
    if wall_to is not None:
        # The front lip down to the ground too, so the band reads as solid.
        lip = [bm.verts.new((v.co.x, v.co.y, min(wall_to, z0))) for v in inner]
        for i in range(m):
            j = (i + 1) % n
            bm.faces.new((inner[j], lip[j], lip[i], inner[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


def _arc(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def _flat(points, z, h, material, name="flat"):
    """A thin slab from a 2D outline (lawns, paths, beds)."""
    return prism(points, h, z0=z, material=material, name=name)


# ---------------------------------------------------------------- Golden Gate Bridge


def golden_gate_bridge():
    """1937. Main span 1280.2 m, side spans 342.9 m, towers 227.4 m above the water,
    roadway 67 m up, 27.4 m wide between the cables. x runs south → north."""
    orange = mat("gg-orange", "#c44b34", 0.62, 0.1)
    orange_dk = mat("gg-orange-shadow", "#8f2b20", 0.7, 0.1)
    concrete = mat("gg-concrete", "#a7a198", 0.92)
    road = mat("gg-road", "#4a4a4a", 0.95)
    walk = mat("gg-walk", "#8c8a86", 0.9)
    lamp = mat("gg-lamp", "#f3e2b0", 0.4, glow=1.2)
    tx = 1280.2 / 2
    side = 342.9
    deck_z = 67.0
    top = 227.4
    cy = 13.7  # cables and tower legs

    # Leg stages between the portal struts: (z0, z1, along x, across y).
    stages = [(4, 70, 16.6, 10.2), (70, 106, 14.6, 9.2), (106, 141, 13.0, 8.4), (141, 175, 11.6, 7.6), (175, 211, 10.2, 6.8), (211, 224, 9.2, 6.0)]
    struts = [(55, 63), (98, 106), (133, 141), (167, 175), (202, 211)]
    for s in (-1, 1):
        x = s * tx
        box(40, 52, 6, at=(x, 0, -2), material=concrete, name="pier")
        for yy in (-cy, cy):
            for z0, z1, w, d in stages:
                box(w, d, z1 - z0, at=(x, yy, z0), material=orange, name="leg")
                # Art deco grooves: two recessed flutes on the broad faces, one on the narrow.
                for fx in (-1, 1):
                    for g in (-0.22, 0.22):
                        box(0.3, d * 0.16, (z1 - z0) - 3, at=(x + fx * (w / 2 + 0.05), yy + g * d * 1.4, z0 + 1.5), material=orange_dk, name="flute")
                for fy in (-1, 1):
                    box(w * 0.2, 0.3, (z1 - z0) - 3, at=(x, yy + fy * (d / 2 + 0.05), z0 + 1.5), material=orange_dk, name="flute")
                # The stepped set-back ledge at the top of each stage.
                box(w + 0.6, d + 0.6, 0.8, at=(x, yy, z1 - 0.8), material=orange, name="ledge")
            # Saddle housing on top of the leg.
            box(8.4, 5.4, 3.4, at=(x, yy, 224), material=orange, name="saddle")
            cyl(0.3, 4, at=(x, yy, 227.4), material=orange_dk, seg=6)
        # Portal struts with vertical ribs, deeper at the top.
        for z0, z1 in struts:
            inner = cy - 3.4
            box(7.0, inner * 2 + 0.4, z1 - z0, at=(x, 0, z0), material=orange, name="strut")
            for k in range(-4, 5):
                box(7.4, 0.5, (z1 - z0) - 1.2, at=(x, k * inner / 4.6, z0 + 0.6), material=orange_dk, name="rib")
            box(7.6, inner * 2, 0.7, at=(x, 0, z1 - 0.7), material=orange, name="strut-cap")
        # X bracing under the roadway.
        for za, zb in ((8, 30), (30, 54)):
            for fx in (-1, 1):
                tube([(x + fx * 3, -cy + 4, za), (x + fx * 3, cy - 4, zb)], 0.55, orange, seg=4)
                tube([(x + fx * 3, cy - 4, za), (x + fx * 3, -cy + 4, zb)], 0.55, orange, seg=4)
        cyl(0.25, 3, at=(x, 0, 213), material=lamp, seg=6)

    # Concrete pylons where the side spans meet the shore, art deco like the towers.
    south = -(tx + side)
    north = tx + side
    for x in (south, north):
        for yy in (-cy, cy):
            frustum(13, 9, 9, 6.4, deck_z + 16, at=(x, yy, 0), material=concrete, name="pylon")
            for fx in (-1, 1):
                box(0.3, 1.6, deck_z + 8, at=(x + fx * 4.6, yy, 6), material=mat("gg-concrete-dk", "#8a847b", 0.92), name="pylon-flute")
        box(9, cy * 2, 8, at=(x, 0, deck_z + 6), material=concrete, name="pylon-strut")

    # Fort Point arch on the south approach: two steel ribs over the old fort.
    arch0, arch1 = south, south - 98
    for yy in (-11, 11):
        pts = []
        for i in range(25):
            t = i / 24
            pts.append((arch0 + (arch1 - arch0) * t, yy, 22 + (deck_z - 26) * math.sin(math.pi * t) ** 0.8))
        tube(pts, 1.1, orange, seg=6, name="fort-arch")
        for i in range(1, 12):
            t = i / 12
            zb = 22 + (deck_z - 26) * math.sin(math.pi * t) ** 0.8
            tube([(arch0 + (arch1 - arch0) * t, yy, zb), (arch0 + (arch1 - arch0) * t, yy, deck_z - 1)], 0.35, orange, seg=4)
    for x in (arch1,):
        frustum(20, 34, 16, 30, deck_z - 1, at=(x - 8, 0, 0), material=concrete, name="abutment")
    # Anchorage housings at both ends.
    sa = arch1 - 30
    box(44, 46, deck_z - 1, at=(sa, 0, 0), material=concrete, name="anchorage")
    box(44, 46, deck_z - 1, at=(north + 30, 0, 0), material=concrete, name="anchorage")

    # Main cables over the towers and down into the anchorages; suspenders every 15.24 m.
    cable = orange
    for yy in (-cy, cy):
        main = catenary((-tx, yy, top - 2), (tx, yy, top - 2), top - 2 - (deck_z + 5.5), n=60)
        tube(main, 0.6, cable, seg=8, name="cable")
        tube(catenary((-tx, yy, top - 2), (south, yy, deck_z + 18), 22, n=20), 0.6, cable, seg=8, name="cable")
        tube(catenary((tx, yy, top - 2), (north, yy, deck_z + 18), 22, n=20), 0.6, cable, seg=8, name="cable")
        tube([(south, yy, deck_z + 18), (sa, yy, deck_z + 1)], 0.6, cable, seg=8, name="cable")
        tube([(north, yy, deck_z + 18), (north + 30, yy, deck_z + 1)], 0.6, cable, seg=8, name="cable")
        sag = top - 2 - (deck_z + 5.5)
        x = -tx + 15.24
        while x < tx - 5:
            t = (x + tx) / (2 * tx)
            zc = top - 2 - sag * 4 * t * (1 - t)
            box(0.25, 0.25, zc - deck_z - 1, at=(x, yy, deck_z + 1), material=orange, name="hanger")
            x += 15.24
        for a, b in ((-tx, south), (tx, north)):
            n = int(side / 15.24)
            for i in range(1, n):
                t = i / n
                zc = (top - 2) + ((deck_z + 18) - (top - 2)) * t - 22 * 4 * t * (1 - t)
                box(0.25, 0.25, zc - deck_z - 1, at=(a + (b - a) * t, yy, deck_z + 1), material=orange, name="hanger")

    # Deck: the stiffening truss under a six-lane road, walkways outside the lanes.
    x0, x1 = sa, north + 30
    L = x1 - x0
    xm = (x0 + x1) / 2
    box(L, 27.4, 0.9, at=(xm, 0, deck_z - 0.9), material=orange_dk, name="deck")
    for yy in (-cy, cy):
        _lattice(south, north, yy, deck_z - 8.5, 7.6, 7.6, orange, r=0.3)
    box(L, 7.6, 0.6, at=(xm, 0, deck_z - 8.8), material=orange_dk, name="lateral")
    box(L, 18.6, 0.12, at=(xm, 0, deck_z), material=road, name="road")
    for yy in (-11.6, 11.6):
        box(L, 3.2, 0.25, at=(xm, yy, deck_z), material=walk, name="walk")
    for yy in (-13.5, 13.5):
        box(L, 0.15, 1.3, at=(xm, yy, deck_z + 0.25), material=orange, name="rail")
    # Lamp posts along both walkways.
    x = south + 25
    while x < north:
        for yy in (-13.2, 13.2):
            cyl(0.15, 7, at=(x, yy, deck_z), material=orange, seg=5)
            box(1.2, 0.5, 0.3, at=(x, yy * 0.96, deck_z + 7), material=lamp, name="lamp")
        x += 50


# ---------------------------------------------------------------- Bay Bridge (west span)


def bay_bridge_west():
    """1936. Two suspension bridges back to back meeting on a central concrete
    anchorage: main spans 704 m, side spans 353.6 m, towers about 160 m above the
    water, double deck. x runs from San Francisco toward Yerba Buena Island; the
    origin is the central anchorage."""
    grey = mat("bay-grey", "#c4c9cb", 0.5, 0.35)
    grey_dk = mat("bay-grey-dk", "#9aa1a5", 0.55, 0.3)
    concrete = mat("bay-concrete", "#b2ab9f", 0.92)
    road = mat("bay-road", "#4a4a4a", 0.95)
    main, side = 704.1, 353.6
    lo_z, up_z = 56.0, 66.0
    top = 158.0
    cy = 11.6
    # Towers: inner pair beside the anchorage, outer pair a main span further out.
    towers = [-(side + main), -side, side, side + main]
    ends = [-(2 * side + main), 2 * side + main]
    for x in towers:
        box(34, 46, 8, at=(x, 0, -2), material=concrete, name="pier")
        for yy in (-cy, cy):
            frustum(9.0, 7.2, 5.4, 4.6, top - 6, at=(x, yy, 6), material=grey, name="leg")
            box(6.4, 5.6, 3.2, at=(x, yy, top - 3.2), material=grey, name="saddle")
        # Stacked X-braced panels above and below the decks.
        panels = [(8, 30), (30, 52), (up_z + 4, 94), (94, 118), (118, 140), (140, top - 4)]
        for z0, z1 in panels:
            w0 = cy - 4.0 + 1.6 * (z0 / top)
            w1 = cy - 4.0 + 1.6 * (z1 / top)
            for fx in (-1, 1):
                xx = x + fx * 2.6
                tube([(xx, -w0, z0), (xx, w1, z1)], 0.45, grey_dk, seg=4)
                tube([(xx, w0, z0), (xx, -w1, z1)], 0.45, grey_dk, seg=4)
            box(5.6, 2 * w1, 2.2, at=(x, 0, z1 - 1.1), material=grey, name="strut")
        box(7.2, 2 * cy + 6, 3.4, at=(x, 0, top - 3.4), material=grey, name="cap")

    # The central anchorage: a concrete tower rising through the decks.
    frustum(60, 30, 50, 26, up_z + 14, at=(0, 0, 0), material=concrete, name="center")
    frustum(46, 24, 38, 18, 18, at=(0, 0, up_z + 14), material=concrete, name="center-top")
    for fx in (-1, 1):
        for k in range(-3, 4):
            box(0.4, 1.4, up_z + 6, at=(fx * 30.2, k * 4, 6), material=mat("bay-concrete-dk", "#938c80", 0.92), name="center-flute")
    # End anchorages (Rincon Hill and Yerba Buena Island).
    for x in ends:
        box(50, 40, up_z + 4, at=(x - math.copysign(20, x) * -1, 0, 0), material=concrete, name="anchorage")

    # Cables: one span pair each side of the central anchorage.
    for yy in (-cy, cy):
        for s in (-1, 1):
            t_in, t_out, a_end = s * side, s * (side + main), s * (2 * side + main)
            tube(catenary((0, yy, up_z + 20), (t_in, yy, top - 1), 18, n=16), 0.5, grey, seg=8, name="cable")
            tube(catenary((t_in, yy, top - 1), (t_out, yy, top - 1), top - 1 - (up_z + 6), n=48), 0.5, grey, seg=8, name="cable")
            tube(catenary((t_out, yy, top - 1), (a_end, yy, up_z + 6), 18, n=16), 0.5, grey, seg=8, name="cable")
            sag = top - 1 - (up_z + 6)
            n = int(main / 15.2)
            for i in range(1, n):
                t = i / n
                zc = top - 1 - sag * 4 * t * (1 - t)
                box(0.22, 0.22, zc - up_z - 1.4, at=(t_in + (t_out - t_in) * t, yy, up_z + 1.4), material=grey, name="hanger")

    # Double deck: two lattice trusses between the decks, the full length.
    x0, x1 = ends[0], ends[1]
    L = x1 - x0
    box(L, 2 * cy + 1.5, 0.8, at=(0, 0, lo_z - 0.8), material=grey_dk, name="lower-deck")
    box(L, 2 * cy - 4, 0.12, at=(0, 0, lo_z), material=road, name="lower-road")
    box(L, 2 * cy + 1.5, 0.8, at=(0, 0, up_z), material=grey, name="upper-deck")
    box(L, 2 * cy - 4, 0.12, at=(0, 0, up_z + 0.8), material=road, name="upper-road")
    for yy in (-cy, cy):
        _lattice(x0, x1, yy, lo_z - 1.0, up_z - lo_z + 1.8, 10, grey, r=0.32)
        box(L, 0.15, 1.1, at=(0, yy * 1.05, up_z + 0.8), material=grey, name="rail")


# ---------------------------------------------------------------- Downtown towers


def transamerica_pyramid():
    """1972. 260 m to the tip; the pyramid rises from a 53 m square base to 212 m,
    then a 65 m aluminium spire. Two wings (lifts east, stairs west) climb the
    sloped faces from floor 29. White quartz precast facade, punched windows."""
    white = mat("ta-white", "#e7e3da", 0.75)
    win = mat("ta-window", "#6a757d", 0.25, 0.25)
    alu = mat("ta-alu", "#d9dcdc", 0.35, 0.6)
    base, apex = 53.0, 212.0
    w_at = lambda z: base * (1 - z / (apex + 12))
    floor_h = 3.96
    z = 3.0
    # Ground arcade: the tetrahedral truss feet around a recessed lobby.
    box(base - 8, base - 8, 8, at=(0, 0, 0), material=mat("ta-lobby", "#3d474e", 0.3, 0.3), name="lobby")
    for side in range(4):
        for k in range(8):
            u = -base / 2 + (k + 0.5) * base / 8
            ang = side * math.pi / 2
            px, py = (u, -base / 2) if side == 0 else (base / 2, u) if side == 1 else (-u, base / 2) if side == 2 else (-base / 2, -u)
            tube([(px, py, 0), (px * 0.97 + (base / 32 if side % 2 == 0 else 0), py * 0.97, 9)], 0.6, white, seg=4)
    box(base, base, 1.2, at=(0, 0, 8.4), material=white, name="truss-cap")
    # Floors: a white spandrel band and a darker window band, stepping in.
    z = 9.6
    while z < apex - 12:
        w0, w1 = w_at(z), w_at(z + floor_h)
        frustum(w0, w0, (w0 + w1) / 2, (w0 + w1) / 2, floor_h * 0.5, at=(0, 0, z), material=white, name="spandrel")
        wm = (w0 + w1) / 2 - 0.25
        frustum(wm, wm, w1 - 0.25, w1 - 0.25, floor_h * 0.5, at=(0, 0, z + floor_h * 0.5), material=win, name="glass")
        z += floor_h
    frustum(w_at(z), w_at(z), 9.0, 9.0, apex - z, at=(0, 0, z), material=white, name="crown")
    pyramid(9.0, 9.0, 64.0, at=(0, 0, apex), material=alu, name="spire")
    # The two wings: vertical outer walls rising out of the east and west faces.
    for s in (-1, 1):
        z0, z1 = 112.0, 214.0
        x_out = w_at(z0) / 2 + 0.2
        pts = [(s * (w_at(z1) / 2 - 1), -6.5), (s * x_out, -6.5), (s * x_out, 6.5), (s * (w_at(z1) / 2 - 1), 6.5)]
        if s < 0:
            pts = pts[::-1]
        prism(pts, z1 - z0, z0=z0, material=white, name="wing")
        # The wing's sloping underside, filling down to the face.
        loft(
            [(s * (w_at(z0) / 2 - 0.2), -6.5), (s * x_out, -6.5), (s * x_out, 6.5), (s * (w_at(z0) / 2 - 0.2), 6.5)][:: 1 if s > 0 else -1],
            [(s * (w_at(z0) / 2 - 0.2), -6.5), (s * x_out, -6.5), (s * x_out, 6.5), (s * (w_at(z0) / 2 - 0.2), 6.5)][:: 1 if s > 0 else -1],
            z0 - 6, z0, material=white, name="wing-foot",
        )
        for k in range(int((z1 - z0) / floor_h)):
            box(0.15, 1.2, 1.6, at=(s * (x_out + 0.07), 0, z0 + 1.2 + k * floor_h), material=win, name="wing-win")
        pyramid(abs(x_out - w_at(z1) / 2) * 2 + 1, 13, 7, at=(s * (x_out + w_at(z1) / 2 - 1) / 2, 0, z1), material=white, name="wing-cap")


def salesforce_tower():
    """2018. 326 m; 61 storeys. A square with softly rounded corners, about
    52 m across, tapering toward the top, clad in pearl-white aluminium fins over
    pale glass; an open lattice crown hides the plant from 296 m up."""
    glass = mat("sft-glass", "#b8c6d0", 0.15, 0.4)
    fin = mat("sft-fin", "#ecebe6", 0.45, 0.35)
    crown_mat = mat("sft-crown", "#f2f1ec", 0.45, 0.3)

    def outline(half, r, n=4):
        pts = []
        for q in range(4):
            cx = half - r if q in (0, 3) else -(half - r)
            cy = half - r if q in (0, 1) else -(half - r)
            a0 = q * math.pi / 2
            for i in range(n + 1):
                a = a0 + i * (math.pi / 2) / n
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        return pts

    levels = [(0, 26.0, 10.0), (100, 25.6, 10.0), (180, 24.8, 10.5), (240, 23.3, 11.0), (272, 21.9, 11.0), (296, 20.4, 11.0)]
    for (z0, h0, r0), (z1, h1, r1) in zip(levels, levels[1:]):
        loft(outline(h0 - 0.4, r0), outline(h1 - 0.4, r1), z0, z1, material=glass, name="body")
    # Vertical fins every 1.6 m round the outline, following the taper.
    lo, hi = outline(26.0, 10.0, 6), outline(20.4, 11.0, 6)
    import itertools

    def resample(poly, step):
        out = []
        for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
            d = math.hypot(bx - ax, by - ay)
            k = max(1, int(d / step))
            for i in range(k):
                out.append((ax + (bx - ax) * i / k, ay + (by - ay) * i / k))
        return out

    a, b = resample(lo, 2.4), resample(hi, 2.4 * 20.4 / 26.0)
    m = min(len(a), len(b))
    for i in range(m):
        (ax, ay), (bx, by) = a[i * len(a) // m], b[i * len(b) // m]
        tube([(ax + (bx - ax) * f, ay + (by - ay) * f, z) for z, f in ((0, 0), (100, 0.07), (180, 0.21), (240, 0.48), (272, 0.73), (296, 1.0))], 0.28, fin, seg=4, name="fin")
    # Floor lines every four floors, as thin white bands.
    for z in range(8, 296, 21):
        t = z / 296
        h = 26.0 - 5.6 * (z / 296) ** 1.8
        box(2 * h + 0.2, 2 * h + 0.2, 0.5, at=(0, 0, z), material=fin, name="floor-band")
    # Crown: an open lattice of fins round an empty top.
    ring = outline(20.4, 11.0, 6)
    for (x, y) in resample(ring, 1.8):
        box(0.35, 0.35, 30, at=(x, y, 296), material=crown_mat, name="crown-fin")
    for z in (296, 306, 316, 325.4):
        loft(outline(20.6, 11.0, 6), outline(20.6, 11.0, 6), z, z + 0.6, material=crown_mat, name="crown-ring")
    # Lobby: a taller glass base with a canopy.
    box(56, 56, 0.8, at=(0, 0, 12), material=fin, name="canopy")


# ---------------------------------------------------------------- Embarcadero


def ferry_building():
    """1898, A. Page Brown. 201 m long, two storeys under a skylit nave; the clock
    tower, after Seville's Giralda, is 74.7 m tall with four 6.7 m dials. Front
    (the arcade) faces +y, toward the Embarcadero."""
    stone = mat("fb-stone", "#e4ddcd", 0.88)
    stone_dk = mat("fb-stone-dk", "#b8ab92", 0.9)
    roof = mat("fb-roof", "#626866", 0.75)
    sky = mat("fb-skylight", "#9fb0b4", 0.2, 0.3)
    glass = mat("fb-glass", "#4a5458", 0.3, 0.2)
    clock = mat("fb-clock", "#f4efe2", 0.5, glow=0.4)
    L, D, H = 201.0, 48.0, 19.0
    box(L, D, H, at=(0, 0, 0), material=stone, name="hall")
    box(L + 0.6, D + 0.6, 1.0, at=(0, 0, H - 1.0), material=stone_dk, name="cornice")
    box(L + 0.4, D + 0.4, 0.8, at=(0, 0, 8.4), material=stone_dk, name="string")
    # Hipped roof with a long skylight ridge (the nave).
    frustum(L - 2, D - 2, L - 30, 10, 9, at=(0, 0, H), material=roof, name="roof")
    gable(L - 30, 10, 3.2, at=(0, 0, H + 9), material=sky, name="skylight")
    # Front arcade: round arches along the ground floor, tall arched windows above.
    n = 40
    for i in range(n):
        x = -L / 2 + (i + 0.5) * L / n
        if abs(x) < 16:
            continue
        a = arch_cutter(3.6, 7.0, 0.6, at=(x, D / 2 + 0.05, 0), pointed=False, axis="y")
        a.data.materials.append(glass)
        w = arch_cutter(2.2, 5.0, 0.4, at=(x, D / 2 + 0.05, 10.5), pointed=False, axis="y")
        w.data.materials.append(glass)
        for fy in (-1,):
            ww = arch_cutter(2.2, 5.0, 0.4, at=(x, -D / 2 - 0.05, 10.5), pointed=False, axis="y")
            ww.data.materials.append(glass)
    # End pavilions with a raised parapet.
    for s in (-1, 1):
        box(16, D + 1.2, H + 3, at=(s * (L / 2 - 8), 0, 0), material=stone, name="pavilion")
        box(16.6, D + 1.8, 1.0, at=(s * (L / 2 - 8), 0, H + 2.4), material=stone_dk, name="pavilion-cornice")
    # The grand central entrance: three tall arches.
    box(30, 3, H + 4, at=(0, D / 2 + 1.5, 0), material=stone, name="porch")
    for x in (-8, 0, 8):
        a = arch_cutter(6, 13, 0.6, at=(x, D / 2 + 3.05, 0), pointed=False, axis="y")
        a.data.materials.append(glass)
    # Clock tower: a square shaft, the dial stage, two lantern stages and a cap.
    tw = 12.8
    ty = D / 2 - tw / 2 + 1.5
    box(tw, tw, 46, at=(0, ty, 0), material=stone, name="tower")
    for z in (H + 2, 33):
        box(tw + 0.6, tw + 0.6, 0.7, at=(0, ty, z), material=stone_dk, name="tower-band")
    for i in range(3):
        for face in ("y+", "y-", "x+", "x-"):
            pass
    # Tall slit windows up the shaft.
    for fy in (-1, 1):
        for k in (-3.2, 0, 3.2):
            box(1.2, 0.3, 9, at=(k, ty + fy * (tw / 2 + 0.1), 22), material=glass, name="slit")
    for fx in (-1, 1):
        for k in (-3.2, 0, 3.2):
            box(0.3, 1.2, 9, at=(fx * (tw / 2 + 0.1), ty + k, 22), material=glass, name="slit")
    # Clock stage with four dials.
    box(tw + 1.4, tw + 1.4, 10, at=(0, ty, 46), material=stone, name="clock-stage")
    for fy in (-1, 1):
        c = cyl(3.35, 0.3, at=(0, 0, 0), material=clock, seg=20)
        c.rotation_euler = (math.pi / 2, 0, 0)
        c.location = (0, ty + fy * (tw / 2 + 0.85), 51)
    for fx in (-1, 1):
        c = cyl(3.35, 0.3, at=(0, 0, 0), material=clock, seg=20)
        c.rotation_euler = (0, math.pi / 2, 0)
        c.location = (fx * (tw / 2 + 0.85), ty, 51)
    box(tw + 2.0, tw + 2.0, 1.0, at=(0, ty, 56), material=stone_dk, name="balcony")
    # Arcaded belfry stages, stepping in, then the pyramid cap and finial.
    box(10.4, 10.4, 7, at=(0, ty, 57), material=stone, name="belfry")
    for fy in (-1, 1):
        for k in (-2.6, 0, 2.6):
            a = arch_cutter(1.8, 5, 0.3, at=(k, ty + fy * 5.25, 58), pointed=False, axis="y")
            a.data.materials.append(glass)
    for fx in (-1, 1):
        for k in (-2.6, 0, 2.6):
            a = arch_cutter(1.8, 5, 0.3, at=(fx * 5.25, ty + k, 58), pointed=False, axis="x")
            a.data.materials.append(glass)
    box(11.2, 11.2, 0.8, at=(0, ty, 64), material=stone_dk, name="belfry-cornice")
    box(7.6, 7.6, 4.4, at=(0, ty, 64.8), material=stone, name="lantern")
    pyramid(8.2, 8.2, 4.4, at=(0, ty, 69.2), material=roof, name="cap")
    cyl(0.25, 1.6, at=(0, ty, 73.1), material=stone_dk, seg=6)
    # Wing chimneys on the roof corners (small towers).
    for s in (-1, 1):
        for fy in (-1, 1):
            box(3, 3, 3.5, at=(s * (L / 2 - 4), fy * (D / 2 - 4), H + 3), material=stone, name="corner-turret")


def pier_39():
    """1978. A 300 m pier of weathered timber shops on two levels with shingle
    roofs, a double-decker carousel, and the sea lions' floats in the west marina."""
    deck = mat("p39-deck", "#8a7660", 0.9)
    wood = mat("p39-wood", "#a8916f", 0.9)
    wood_dk = mat("p39-wood-dk", "#8a735a", 0.9)
    roof = mat("p39-roof", "#6e655c", 0.85)
    trim = mat("p39-trim", "#e6ddc9", 0.8)
    glass = mat("p39-glass", "#3f4a50", 0.3, 0.2)
    float_m = mat("p39-float", "#9a9286", 0.9)
    seal = mat("p39-sealion", "#5d4a39", 0.7)
    dock = mat("p39-dock", "#b9b2a6", 0.85)
    banner = mat("p39-sign", "#2f5f8a", 0.6)
    L, W = 300.0, 64.0
    dz = 2.6
    box(L, W, dz, at=(0, 0, 0), material=deck, name="pier")
    # Two rows of shops either side of a timber street, stepping in height.
    for row in (-1, 1):
        y = row * 17
        x = -L / 2 + 12
        i = 0
        while x < L / 2 - 20:
            w = [22, 16, 26, 18][i % 4]
            h = [7.5, 10.5, 9.0, 11.5][i % 4]
            box(w - 0.6, 18, h, at=(x + w / 2, y, dz), material=wood if i % 2 else wood_dk, name="shop")
            gable(w + 0.6, 19.4, 4.2, at=(x + w / 2, y, dz + h), material=roof, along_y=True, name="roof")
            # Gallery deck and windows on the street side.
            box(w - 0.6, 2.6, 0.4, at=(x + w / 2, y - row * 10.2, dz + 4.2), material=trim, name="balcony")
            for k in range(int(w / 3.2)):
                box(1.6, 0.2, 2.2, at=(x + 2 + k * 3.2, y - row * 9.05, dz + 5.4), material=glass, name="win")
                box(2.4, 0.2, 2.8, at=(x + 2 + k * 3.2, y - row * 9.05, dz + 0.4), material=glass, name="shopfront")
            x += w + 1.0
            i += 1
    # The double-decker carousel near the outer end.
    cx = L / 2 - 40
    cyl(9, 7, at=(cx, 0, dz), material=trim, seg=20, name="carousel")
    cyl(10, 1.2, at=(cx, 0, dz + 7), material=mat("p39-carousel-roof", "#b8443a", 0.6), seg=20)
    cyl(10, 2.6, at=(cx, 0, dz + 8.2), material=mat("p39-carousel-roof", "#b8443a", 0.6), seg=20, r2=1.2)
    # Entrance arch with the PIER 39 sign at the head of the pier.
    for fy in (-1, 1):
        box(1.6, 1.6, 9, at=(-L / 2 + 3, fy * 7, dz), material=wood_dk, name="gate-post")
    box(2, 16, 2.4, at=(-L / 2 + 3, 0, dz + 9), material=banner, name="gate-sign")
    text("PIER 39", 1.7, at=(-L / 2 + 1.9, 0, dz + 9.4), material=trim, face="x-")
    # West marina docks with the sea lion floats (K-dock).
    for k in range(7):
        y = W / 2 + 14 + k * 0
    for i in range(6):
        x = -L / 2 + 30 + i * 30
        box(4, 60, 0.6, at=(x, W / 2 + 30, 0.4), material=dock, name="dock")
    box(170, 3, 0.6, at=(-L / 2 + 105, W / 2 + 2, 0.4), material=dock, name="dock-main")
    for i in range(10):
        fx = -L / 2 + 20 + (i % 5) * 12
        fy = -W / 2 - 10 - (i // 5) * 10
        box(9, 6, 0.7, at=(fx, fy, 0.2), material=float_m, name="float")
        for j in range(5):
            sx = fx - 3 + (j * 1.7)
            sy = fy - 1.6 + ((i + j) % 3) * 1.4
            s = dome(0.7, at=(sx, sy, 0.9), material=seal, squash=0.55, seg=6)
            s.scale = (1.9, 0.8, 1.0)


def oracle_park():
    """2000. Brick-clad ballpark on China Basin: home plate to the west, the bay
    beyond center field, McCovey Cove past the right field wall; the giant Coke
    bottle and glove behind left field; the clock towers at Willie Mays Plaza.
    x points from home plate toward center field, y toward left field."""
    grass = mat("op-grass", "#4f8a3c", 0.9)
    grass_lt = mat("op-grass-light", "#5f9a48", 0.9)
    dirt = mat("op-dirt", "#a9744e", 0.95)
    seats = mat("op-seats", "#2f4a3e", 0.8)
    concrete = mat("op-concrete", "#a6a39b", 0.9)
    brick = mat("op-brick", "#8e4c37", 0.9)
    steel = mat("op-steel", "#6f7a7c", 0.6, 0.3)
    white = mat("op-white", "#ecebe6", 0.7)
    cream = mat("op-cream", "#d7cfbd", 0.85)
    coke = mat("op-coke", "#6b2f22", 0.3, 0.1)
    red = mat("op-red", "#b8322a", 0.6)
    glove = mat("op-glove", "#9a6a3c", 0.7)
    screen = mat("op-screen", "#1d2328", 0.4, glow=0.25)
    roof = mat("op-roof", "#6f7f84", 0.7)
    hx = -70.0  # home plate
    d = lambda deg: math.radians(deg)
    # Outfield fence: 339 ft LF, 399 CF, 421 right-center notch, 309 RF.
    fence = []
    for i in range(31):
        a = -45 + 90 * i / 30
        # Shorter toward the right field line (McCovey Cove).
        r = 103 + (122 - 103) * math.cos(d(a)) ** 2 if a > 0 else 94 + (122 - 94) * math.cos(d(a)) ** 2
        if -30 < a < -12:
            r += 6
        fence.append((hx + r * math.cos(d(a)), r * math.sin(d(a))))
    field = [(hx - 18, 0), (hx - 12, -14)] + fence[::-1][::-1] + [(hx - 12, 14)]
    field = [(hx - 18, 0), (hx - 12, -16)] + fence + [(hx - 12, 16)]
    prism(field, 0.3, z0=0.0, material=grass, name="field")
    # Mowing stripes.
    for k in range(1, 9):
        # Mowing arcs: lighter rings across the outfield.
        r0 = 40 + k * 9
        if k % 2:
            ring = [(hx + r0 * math.cos(d(a)), r0 * math.sin(d(a))) for a in range(-44, 45, 4)]
            _band(ring, 0, -4.5, 0.31, 0.31, grass_lt, name="stripe")
    # Infield dirt and the grass diamond.
    infield = [(hx + 29 * math.cos(d(a)), 29 * math.sin(d(a))) for a in range(-45, 46, 5)] + [(hx, 0)]
    infield = [(hx - 1, 0)] + [(hx + 38 * math.cos(d(a)), 38 * math.sin(d(a))) for a in range(-48, 49, 6)]
    prism(infield, 0.12, z0=0.3, material=dirt, name="infield")
    diamond = [(hx + 2, 0), (hx + 2 + 19.4, -19.4), (hx + 2 + 38.8, 0), (hx + 2 + 19.4, 19.4)]
    prism([(x, y) for x, y in diamond], 0.14, z0=0.32, material=grass, name="diamond")
    cyl(2.7, 0.2, at=(hx + 18.4, 0, 0.32), material=dirt, seg=12)
    for (bx, by) in ((hx + 19.4, -19.4), (hx + 38.8, 0), (hx + 19.4, 19.4), (hx, 0)):
        box(0.6, 0.6, 0.1, at=(bx, by, 0.46), material=white, name="base")
    for s in (-1, 1):
        tube([(hx, 0, 0.47), (hx + 95 * math.cos(d(45)), s * 95 * math.sin(d(45)), 0.47)], 0.08, white, seg=3)

    # Seating bowl: a curve hugging the foul lines and the plate.
    def bowl(off):
        pts = []
        # Down the left field line (from the corner back to the plate), round behind it, up the right field line.
        for t in range(0, 101, 10):
            r = 105 - t
            pts.append((hx + r * math.cos(d(45)) - off * math.cos(d(45)) * 0 + (-off) * math.sin(d(45)) * 0, r * math.sin(d(45))))
        return pts

    curve = []
    for i in range(12):
        r = 100 - i * 8.0
        curve.append((hx + r * math.cos(d(45)) - 16 * math.sin(d(45)) * -1 * 0, r * math.sin(d(45)) + 0))
    # Build the line the stands start from: 16 m outside each foul line, 22 m behind the plate.
    left = [(hx + r * math.cos(d(45)) - 16 * math.sin(d(45)), r * math.sin(d(45)) + 16 * math.cos(d(45))) for r in range(105, 5, -10)]
    behind = [(hx + 22 * math.cos(d(a)), 22 * math.sin(d(a))) for a in range(130, 231, 10)]
    right = [(hx + r * math.cos(d(-45)) - 16 * math.sin(d(-45)) * -1, r * math.sin(d(-45)) - 16 * math.cos(d(-45))) for r in range(5, 86, 10)]
    curve = left + behind + right
    # The curve runs counter-clockwise round the field, so "left" of it is outward... flip offsets accordingly.
    _band(curve, 0, -30, 1.5, 15, seats, name="lower-bowl", wall_to=0)
    _band(curve, -26, -48, 20, 36, seats, name="upper-deck", wall_to=17)
    aisle = mat("op-aisle", "#8f948f", 0.85)
    for k in range(1, 6):
        t = k / 6
        _band(curve, -30 * t, -30 * t - 0.6, 1.5 + 13.5 * t + 0.05, 1.5 + 13.5 * t + 0.1, aisle, name="tier")
    for k in range(1, 4):
        t = k / 4
        _band(curve, -26 - 22 * t, -26 - 22 * t - 0.6, 20 + 16 * t + 0.05, 20 + 16 * t + 0.1, aisle, name="tier")
    _band(curve, -47.5, -50, 36, 40, roof, name="upper-rim", wall_to=30)
    # Brick outer wall with arched openings, under the upper deck.
    _band(curve, -48, -50.2, 30, 30, brick, name="brick-wall", wall_to=0)
    # Left field bleachers and the arcade along the cove in right.
    lf = [(hx + 103 * math.cos(d(a)) , 103 * math.sin(d(a))) for a in range(45, 9, -6)]
    _band(lf, 0, -18, 3, 12, seats, name="lf-bleachers", wall_to=0)
    rf = [(hx + (94 + (122 - 94) * math.cos(d(a)) ** 2) * math.cos(d(a)), (94 + (122 - 94) * math.cos(d(a)) ** 2) * math.sin(d(a))) for a in range(-45, -14, 5)]
    rf = rf[::-1]
    _band(rf, 0, -6, 0, 7.6, brick, name="arcade", wall_to=0)
    for i, (x, y) in enumerate(rf[:-1]):
        for k in range(3):
            nx, ny = rf[i + 1]
            px, py = x + (nx - x) * (k + 0.5) / 3, y + (ny - y) * (k + 0.5) / 3
            box(2.6, 2.6, 4.6, at=(px, py, 0.6), material=mat("op-arch", "#2b2f31", 0.6), rot=math.atan2(ny - y, nx - x), name="porthole")
    # Scoreboard in right-center.
    sbx, sby = hx + 128 * math.cos(d(-20)), 128 * math.sin(d(-20))
    box(4, 36, 18, at=(sbx, sby, 8), material=steel, rot=d(-20), name="scoreboard")
    box(1, 32, 11, at=(sbx - 2.2 * math.cos(d(-20)), sby - 2.2 * math.sin(d(-20)), 14), material=screen, rot=d(-20), name="screen")
    for k in (-12, 12):
        box(1.4, 1.4, 8, at=(sbx + k * math.sin(d(-20)) * -1, sby + k * math.cos(d(-20)), 0), material=steel, name="sb-leg")
    # The Coke bottle (24 m, with slides) and the 1:36 glove behind left field.
    bx, by = hx + 125 * math.cos(d(32)), 125 * math.sin(d(32))
    cyl(4.6, 14, at=(bx, by, 8), material=coke, seg=16, name="bottle")
    cyl(4.6, 6, at=(bx, by, 22), material=coke, seg=16, r2=1.8, name="bottle-neck")
    cyl(1.8, 4, at=(bx, by, 28), material=coke, seg=12)
    cyl(1.9, 0.8, at=(bx, by, 32), material=red, seg=12)
    cyl(4.7, 2.4, at=(bx, by, 14), material=red, seg=16, name="label")
    for s in (-1, 1):
        tube([(bx + s * 4.5, by, 14), (bx + s * 9, by + 4, 9), (bx + s * 10, by + 8, 8)], 0.8, mat("op-slide", "#d9c8a0", 0.6), seg=6)
    gx, gy = hx + 120 * math.cos(d(20)), 120 * math.sin(d(20))
    g = dome(5.5, at=(gx, gy, 10), material=glove, squash=1.0, seg=12)
    g.scale = (0.6, 1.0, 1.1)
    cyl(0.8, 10, at=(gx, gy, 0), material=steel, seg=6)
    # Light towers round the rim.
    for a, r in ((150, 82), (210, 82), (100, 112), (260, 112), (60, 132), (-62, 118)):
        lx, ly = hx + r * math.cos(d(a)), r * math.sin(d(a))
        cyl(0.7, 48, at=(lx, ly, 0), material=steel, seg=6)
        box(3.2, 9, 5.4, at=(lx, ly, 46), material=white, rot=d(a), name="lights")
    # Willie Mays Plaza: the two brick clock towers flanking the main gate.
    for s in (-1, 1):
        tx_, ty_ = hx - 52 + 2, s * 10
        box(7, 7, 30, at=(tx_, ty_, 0), material=brick, name="clock-tower")
        box(7.6, 7.6, 1.0, at=(tx_, ty_, 30), material=cream, name="tower-cornice")
        frustum(7.0, 7.0, 3.0, 3.0, 5, at=(tx_, ty_, 31), material=mat("op-copper", "#4f7c6c", 0.6, 0.2), name="tower-roof")
        cyl(0.12, 6, at=(tx_, ty_, 36), material=white, seg=4)
        c = cyl(1.6, 0.2, at=(0, 0, 0), material=white, seg=16)
        c.rotation_euler = (0, math.pi / 2, 0)
        c.location = (tx_ - 3.6, ty_, 24)
    box(5, 20, 8, at=(hx - 52, 0, 0), material=brick, name="gate")
    box(5.4, 21, 1.2, at=(hx - 52, 0, 8), material=cream, name="gate-cornice")
    # Palms on the plaza.
    for k in range(-4, 5):
        if k == 0:
            continue
        cyl(0.25, 9, at=(hx - 60, k * 6, 0), material=mat("sf-trunk", "#5a4636", 0.9), seg=5)
        dome(2.2, at=(hx - 60, k * 6, 9), material=mat("op-palm", "#3f6a35", 0.85), squash=0.5, seg=8)


# ---------------------------------------------------------------- Telegraph and Russian Hill


def coit_tower():
    """1933, Arthur Brown Jr. A 64 m fluted concrete column on Telegraph Hill,
    11 m across, with a ring of tall arched windows at the top and a two-storey
    base with the mural lobby. Front faces -y (the parking circle, west)."""
    concrete = mat("ct-concrete", "#e6e0d2", 0.85)
    shade = mat("ct-concrete-dk", "#c9c2b2", 0.88)
    glass = mat("ct-glass", "#3b4247", 0.3, 0.2)
    lawn = mat("ct-lawn", "#5e8a44", 0.9)
    paving = mat("ct-paving", "#bdb7ab", 0.9)
    # Fluted shaft: 24 flutes on an 11.3 m column.
    r = 5.65
    flutes = []
    n = 48
    for i in range(n):
        rr = r if i % 2 == 0 else r - 0.28
        a = i * 2 * math.pi / n
        flutes.append((rr * math.cos(a), rr * math.sin(a)))
    base_h = 8.0
    prism(flutes, 64 - base_h - 6.5, z0=base_h + 0.4, material=concrete, name="shaft")
    # Crown: tall arched windows between piers, then a slightly flared cornice and stepped cap.
    zc = 64 - 6.5 - 9.0
    for i in range(12):
        a = i * 2 * math.pi / 12
        w = arch_cutter(1.6, 6.2, 0.4, at=(0, 0, 0), pointed=False, axis="y")
        w.data.materials.append(glass)
        w.rotation_euler = (0, 0, a + math.pi / 2)
        w.location = ((r + 0.05) * math.cos(a), (r + 0.05) * math.sin(a), zc + 1.0)
    cyl(r + 0.45, 1.0, at=(0, 0, 64 - 6.5), material=shade, seg=48)
    cyl(r + 0.15, 3.2, at=(0, 0, 64 - 5.5), material=concrete, seg=48)
    for i in range(16):
        a = i * 2 * math.pi / 16
        box(0.9, 0.9, 1.6, at=((r - 0.2) * math.cos(a), (r - 0.2) * math.sin(a), 64 - 2.3), material=concrete, rot=a, name="crenel")
    cyl(r - 1.0, 1.3, at=(0, 0, 64 - 2.3), material=shade, seg=32)
    # Base building: a long low block with the entrance, a terrace on top.
    box(26, 18, base_h, at=(0, 0, 0), material=concrete, name="base")
    box(26.6, 18.6, 0.7, at=(0, 0, base_h - 0.5), material=shade, name="base-cornice")
    box(25, 17, 0.3, at=(0, 0, base_h + 0.2), material=mat("ct-terrace", "#cfc8b8", 0.9), name="terrace")
    for fx in range(-5, 6):
        box(1.2, 0.2, 3.0, at=(fx * 2.2, -9.1, 3.0), material=glass, name="base-win")
    box(6, 0.4, 4.0, at=(0, -9.2, 0), material=glass, name="door")
    for s in (-1, 1):
        box(2.2, 1.2, 5.2, at=(s * 4.6, -9.6, 0), material=shade, name="pilaster")
    # Pioneer Park: lawn and the parking circle in front.
    prism(ngon(16, 24, cx=0, cy=-24), 0.2, material=paving, name="circle")
    prism(ngon(6, 16, cx=0, cy=-24), 0.25, material=lawn, name="circle-lawn")
    box(1.0, 1.0, 3.2, at=(0, -24, 0.25), material=mat("ct-statue", "#5c6b63", 0.5, 0.4), name="columbus")


def lombard_street():
    """The crooked block between Hyde (top, +x) and Leavenworth: eight hairpins of
    red brick on a 27% hill, terraced flower beds and stairs either side. About
    125 m long and 18.5 m up from Leavenworth to Hyde."""
    brick = mat("ls-brick", "#9a4a3c", 0.9)
    curb = mat("ls-curb", "#cfc8bb", 0.9)
    hedge = mat("ls-hedge", "#4d7a3c", 0.9)
    bloom = [mat("ls-hydrangea", "#c45a8a", 0.8), mat("ls-bloom-red", "#c2423a", 0.8), mat("ls-bloom-lilac", "#8f79b8", 0.8)]
    stair = mat("ls-stair", "#b7b0a3", 0.9)
    L, W, H = 125.0, 15.0, 18.5
    zf = lambda x: (x + L / 2) / L * H
    # Terraced ground block: a stepped wedge the road and beds sit on.
    n = 16
    for i in range(n):
        x0 = -L / 2 + i * L / n
        box(L / n + 0.1, W + 6, zf(x0) + 0.4, at=(x0 + L / (2 * n), 0, 0), material=hedge, name="terrace")
    # The road: switchbacks between the two kerbs.
    turns = 8
    pts = [(-L / 2, 0.0)]
    for k in range(turns + 1):
        x = -L / 2 + 6 + k * (L - 12) / turns
        y = (W / 2 - 3) * (1 if k % 2 == 0 else -1)
        pts.append((x, y))
    pts.append((L / 2, 0.0))
    # Smooth the hairpins.
    fine = []
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        for i in range(8):
            t = i / 8
            s = t * t * (3 - 2 * t)
            fine.append((ax + (bx - ax) * t, ay + (by - ay) * s))
    fine.append(pts[-1])
    for (ax, ay), (bx, by) in zip(fine, fine[1:]):
        ln = math.hypot(bx - ax, by - ay)
        ang = math.atan2(by - ay, bx - ax)
        za = zf((ax + bx) / 2)
        box(ln + 1.6, 4.4, 0.3, at=((ax + bx) / 2, (ay + by) / 2, za + 0.3), material=brick, rot=ang, name="road")
        for s in (-1, 1):
            ox, oy = -math.sin(ang) * s * 2.35, math.cos(ang) * s * 2.35
            box(ln + 1.6, 0.3, 0.55, at=((ax + bx) / 2 + ox, (ay + by) / 2 + oy, za + 0.3), material=curb, rot=ang, name="curb")
    # Flower beds in the bends: hydrangea domes in pink, red and lilac.
    for k in range(turns):
        x = -L / 2 + 6 + (k + 0.5) * (L - 12) / turns
        y = (W / 2 - 3) * (-1 if k % 2 == 0 else 1) * 0.55
        for j in range(8):
            bx, by = x + (j % 4 - 1.5) * 2.2, y + (j // 4 - 0.5) * 1.8
            dome(1.2, at=(bx, by, zf(bx) + 0.4), material=bloom[0 if j % 3 else (k + j) % 3], squash=0.75, seg=8)
        dome(1.6, at=(x, -y * 1.9, zf(x) + 0.4), material=hedge, squash=0.6, seg=8)
    # Stairs on both sides.
    for s in (-1, 1):
        steps = 40
        for i in range(steps):
            x = -L / 2 + (i + 0.5) * L / steps
            box(L / steps, 2.0, zf(x) + 0.5, at=(x, s * (W / 2 + 2), 0), material=stair, name="stairs")


# ---------------------------------------------------------------- Civic Center and Alamo Square


def sf_city_hall():
    """1915, Bakewell & Brown. About 119 × 82 m, four storeys of white granite on a
    rusticated base, the dome 93.7 m to the lantern top, black and gold. Front
    (the Polk Street portico) faces -y."""
    granite = mat("ch-granite", "#ddd5c3", 0.85)
    granite_dk = mat("ch-granite-dk", "#c2b9a6", 0.88)
    dome_m = mat("ch-dome", "#59625f", 0.5, 0.3)
    gold = mat("ch-gold", "#c9a24a", 0.35, 0.8)
    glass = mat("ch-glass", "#3f474b", 0.3, 0.2)
    roof = mat("ch-roof", "#8e938f", 0.8)
    L, D, H = 119.0, 82.0, 26.0
    box(L, D, 6, at=(0, 0, 0), material=granite_dk, name="base")
    box(L - 1, D - 1, H - 6, at=(0, 0, 6), material=granite, name="body")
    box(L + 0.6, D + 0.6, 1.4, at=(0, 0, H - 2.6), material=granite_dk, name="cornice")
    box(L - 1, D - 1, 2.2, at=(0, 0, H - 1.2), material=granite, name="attic")
    box(L - 6, D - 6, 0.4, at=(0, 0, H + 1.0), material=roof, name="roof")
    # Two light courts.
    for s in (-1, 1):
        box(28, 34, 0.5, at=(s * 30, 0, H + 1.0), material=mat("ch-court", "#6a6f6c", 0.8), name="court")
    # Colonnades: giant Doric columns on the two upper storeys, windows between.
    def colonnade(x0, x1, y, face, n):
        for i in range(n):
            x = x0 + (i + 0.5) * (x1 - x0) / n
            cyl(0.75, 14, at=(x, y + face * 1.0, 8.5), material=granite, seg=10)
            box(1.6, 0.25, 2.8, at=(x + (x1 - x0) / n / 2, y + face * 0.1, 9.6), material=glass, name="win")
            box(1.6, 0.25, 3.0, at=(x + (x1 - x0) / n / 2, y + face * 0.1, 15.6), material=glass, name="win")
            box(1.4, 0.25, 2.0, at=(x + (x1 - x0) / n / 2, y + face * 0.1, 2.4), material=glass, name="win")

    for face in (-1, 1):
        y = face * D / 2
        colonnade(-L / 2 + 14, -14, y, face, 8)
        colonnade(14, L / 2 - 14, y, face, 8)
        # End pavilions project slightly.
        for s in (-1, 1):
            box(14, 2.0, H, at=(s * (L / 2 - 7), y + face * 1.0, 0), material=granite, name="pavilion")
    for s in (-1, 1):
        for k in range(10):
            yy = -D / 2 + 6 + k * (D - 12) / 9
            box(0.25, 1.6, 3.0, at=(s * (L / 2 + 0.05), yy, 9.6), material=glass, name="win")
            box(0.25, 1.6, 3.0, at=(s * (L / 2 + 0.05), yy, 15.6), material=glass, name="win")
    # Central pavilion with the portico and pediment, front and back.
    for face in (-1, 1):
        y = face * D / 2
        box(30, 5, H + 2, at=(0, y + face * 2.5, 0), material=granite, name="portico-block")
        for i in range(6):
            x = -11.5 + i * 4.6
            cyl(0.85, 14, at=(x, y + face * 5.6, 8.5), material=granite, seg=12)
        box(28, 2.4, 2.4, at=(0, y + face * 5.6, 22.5), material=granite, name="entablature")
        p = gable(28, 4.0, 4.6, at=(0, y + face * 4.6, 24.9), material=granite, name="pediment")
        box(16, 6.4, 6, at=(0, y + face * 3.2, 0), material=granite_dk, name="steps")
    # Rotunda drum: square base, a colonnaded drum, the ribbed dome and lantern.
    box(36, 36, 8, at=(0, 0, H), material=granite, name="drum-base")
    box(37, 37, 1.2, at=(0, 0, H + 8), material=granite_dk, name="drum-base-cornice")
    cyl(15.0, 13, at=(0, 0, H + 9.2), material=granite, seg=40, name="drum")
    for i in range(32):
        a = i * 2 * math.pi / 32
        cyl(0.55, 11.5, at=(16.0 * math.cos(a), 16.0 * math.sin(a), H + 9.4), material=granite, seg=8)
        box(1.0, 0.3, 4.0, at=(15.05 * math.cos(a + 0.098), 15.05 * math.sin(a + 0.098), H + 13), material=glass, rot=a + 0.098 + math.pi / 2, name="drum-win")
    cyl(17.0, 1.6, at=(0, 0, H + 21), material=granite_dk, seg=40)
    cyl(15.4, 3.2, at=(0, 0, H + 22.6), material=granite, seg=40, name="attic")
    zd = H + 25.8
    dome(15.0, at=(0, 0, zd), material=dome_m, squash=1.4, seg=32, name="dome")
    # Gilded ribs.
    for i in range(16):
        a = i * 2 * math.pi / 16
        pts = []
        for k in range(9):
            t = k / 8 * math.pi / 2 * 0.93
            pts.append((15.15 * math.cos(t) * math.cos(a), 15.15 * math.cos(t) * math.sin(a), zd + 15.0 * 1.4 * math.sin(t) + 0.1))
        tube(pts, 0.2, gold, seg=4, name="rib")
    # Lantern: a small colonnaded drum, gilded cupola and finial.
    zl = zd + 15.0 * 1.4 - 0.8
    cyl(4.2, 1.0, at=(0, 0, zl), material=granite_dk, seg=20)
    cyl(3.4, 8.0, at=(0, 0, zl + 1.0), material=granite, seg=20, name="lantern")
    for i in range(12):
        a = i * 2 * math.pi / 12
        cyl(0.3, 7.0, at=(3.8 * math.cos(a), 3.8 * math.sin(a), zl + 1.0), material=granite, seg=6)
    cyl(4.0, 0.8, at=(0, 0, zl + 9.0), material=gold, seg=20)
    dome(3.4, at=(0, 0, zl + 9.8), material=gold, squash=1.2, seg=16)
    cyl(1.2, 6.5, at=(0, 0, zl + 13.0), material=granite, seg=8, r2=0.2)
    cyl(0.3, 2.0, at=(0, 0, zl + 19.5), material=gold, seg=6, r2=0.05)


def painted_ladies():
    """710–720 Steiner Street (1890s, Matthew Kavanagh): seven Queen Anne row
    houses facing Alamo Square, each 7.6 m wide with a bay window, porch and
    steep front gable, stepping down the hill. Fronts face +y (the park)."""
    trim = mat("pl-trim", "#f2eee4", 0.75)
    roof = mat("pl-roof", "#4c4a4a", 0.85)
    glass = mat("pl-glass", "#2f3940", 0.3, 0.2)
    stairs = mat("pl-stairs", "#b9b1a2", 0.9)
    walls = ["#9aa996", "#e1ddd0", "#d8cfa8", "#cdd6d8", "#a9bccb", "#b9c4c3", "#c3c9b8"]
    accents = ["#5f7360", "#6f7f8c", "#8b6a3c", "#5d7489", "#3f5a74", "#6b7778", "#6c7f5f"]
    W, D = 7.6, 17.0
    for i in range(7):
        # x runs north; the houses step down toward Hayes Street (−x).
        x = (i - 3) * W
        z0 = 0.6 * i
        wall = mat(f"pl-wall-{i}", walls[i], 0.8)
        acc = mat(f"pl-accent-{i}", accents[i], 0.8)
        if z0 > 0:
            box(W - 0.3, D, z0, at=(x, 0, -0.01), material=stairs, name="footing")
        zz = z0
        box(W - 0.3, D, 9.5, at=(x, 0, zz), material=wall, name="house")
        # Steep front gable with the decorated gable end, and a ridge running back.
        gable(W - 0.3, D, 5.2, at=(x, 0, zz + 9.5), material=roof, along_y=True, name="roof")
        tri = prism([(x - W / 2 + 0.2, D / 2), (x + W / 2 - 0.5, D / 2), (x - 0.15, D / 2)], 0.3, z0=zz + 9.5, material=trim, name="gable-end")
        tri.scale.z = 1
        pyramid(W - 0.8, 0.5, 5.0, at=(x - 0.15, D / 2 + 0.3, zz + 9.5), material=acc, name="gable-face")
        box(W - 0.2, 0.6, 0.6, at=(x - 0.15, D / 2 + 0.35, zz + 9.2), material=trim, name="cornice")
        # White bargeboards along the gable rakes, and a sunburst panel.
        tube([(x - W / 2 + 0.1, D / 2 + 0.5, zz + 9.5), (x, D / 2 + 0.5, zz + 14.7), (x + W / 2 - 0.4, D / 2 + 0.5, zz + 9.5)], 0.22, trim, seg=4)
        box(2.6, 0.2, 1.6, at=(x - 0.1, D / 2 + 0.55, zz + 10.4), material=trim, name="gable-panel")
        box(1.2, 0.2, 1.2, at=(x - 0.1, D / 2 + 0.6, zz + 10.6), material=glass, name="gable-win")
        # Two-storey angled bay window on one side of the front.
        bx = x - 1.3
        loft([(bx - 1.9, D / 2), (bx + 1.9, D / 2), (bx + 1.2, D / 2 + 1.0), (bx - 1.2, D / 2 + 1.0)][::-1],
             [(bx - 1.9, D / 2), (bx + 1.9, D / 2), (bx + 1.2, D / 2 + 1.0), (bx - 1.2, D / 2 + 1.0)][::-1],
             zz + 2.2, zz + 8.6, material=wall, name="bay")
        for fz in (zz + 3.0, zz + 6.0):
            box(1.8, 0.15, 1.9, at=(bx, D / 2 + 1.05, fz), material=glass, name="bay-win")
        box(4.2, 1.4, 0.4, at=(bx, D / 2 + 0.6, zz + 8.6), material=trim, name="bay-cap")
        box(4.0, 1.2, 0.3, at=(bx, D / 2 + 0.55, zz + 5.4), material=trim, name="bay-band")
        # Porch and door on the other side, with the steep stair down to the street.
        px = x + 2.4
        box(2.0, 0.15, 2.4, at=(px, D / 2 + 0.05, zz + 2.4), material=acc, name="door")
        box(2.6, 1.6, 0.3, at=(px, D / 2 + 0.8, zz + 5.0), material=trim, name="porch-roof")
        for k in range(6):
            box(2.2, 0.6, 2.2 - k * 0.36, at=(px, D / 2 + 1.8 + k * 0.6, zz), material=stairs, name="steps")
        box(1.6, 0.15, 1.8, at=(px, D / 2 + 0.05, zz + 6.3), material=glass, name="win")
        # Trim bands and a white frame round the front.
        box(W - 0.2, 0.25, 0.35, at=(x, D / 2 + 0.05, zz + 5.0), material=trim, name="band")
        for s in (-1, 1):
            box(0.35, 0.3, 9.5, at=(x + s * (W / 2 - 0.3), D / 2 + 0.05, zz), material=trim, name="corner")
        # Garage/basement level at the sidewalk.
        box(W - 0.6, 0.2, 2.0, at=(x - 1.2, D / 2 + 0.06, zz), material=acc, name="base-door")


# ---------------------------------------------------------------- Golden Gate Park


def conservatory_of_flowers():
    """1879. A white timber-and-glass Victorian greenhouse, about 73 m long: a
    central rotunda with a 18 m dome and cupola, two wings ending in gabled
    pavilions. Front faces -y (south, toward JFK Drive)."""
    white = mat("cf-white", "#f1f0ea", 0.6)
    glass = mat("cf-glass", "#dfe6e3", 0.2, 0.1)
    base = mat("cf-base", "#bdb7aa", 0.9)
    lawn = mat("cf-lawn", "#5f8f45", 0.9)
    beds = [mat("cf-bed-red", "#b8433a", 0.85), mat("cf-bed-yellow", "#d4b54a", 0.85), mat("cf-bed-purple", "#7d5c9e", 0.85)]
    # Rotunda: a 16-sided glazed drum, the ribbed dome and a lantern cupola.
    cyl(10.5, 1.2, at=(0, 0, 0), material=base, seg=16)
    cyl(10.0, 7.5, at=(0, 0, 1.2), material=glass, seg=16, name="drum")
    for i in range(16):
        a = i * 2 * math.pi / 16
        box(0.35, 0.35, 7.5, at=(10.05 * math.cos(a), 10.05 * math.sin(a), 1.2), material=white, name="mullion")
    cyl(10.3, 0.5, at=(0, 0, 8.7), material=white, seg=16)
    dome(10.0, at=(0, 0, 9.2), material=glass, squash=1.05, seg=16, name="dome")
    for i in range(16):
        a = i * 2 * math.pi / 16
        pts = [(10.05 * math.cos(t) * math.cos(a), 10.05 * math.cos(t) * math.sin(a), 9.2 + 10.5 * math.sin(t)) for t in [k / 8 * math.pi / 2 for k in range(9)]]
        tube(pts, 0.18, white, seg=4, name="rib")
    cyl(2.4, 2.2, at=(0, 0, 19.2), material=white, seg=12, name="cupola")
    dome(2.5, at=(0, 0, 21.4), material=white, squash=0.9, seg=12)
    cyl(0.12, 2.4, at=(0, 0, 23.6), material=white, seg=4)
    # Front porch on the rotunda.
    box(8, 4, 6, at=(0, -11, 0), material=white, name="porch")
    gable(8.6, 4.4, 2.6, at=(0, -11, 6), material=white, along_y=True, name="porch-gable")
    # Wings: glass sheds with a raised clerestory, white frames every 2 m.
    for s in (-1, 1):
        x0, x1 = s * 9.5, s * 30
        xm, wl = (x0 + x1) / 2, abs(x1 - x0)
        box(wl, 12, 0.8, at=(xm, 0, 0), material=base, name="wing-base")
        box(wl, 12, 5.0, at=(xm, 0, 0.8), material=glass, name="wing")
        gable(wl, 12.4, 3.2, at=(xm, 0, 5.8), material=glass, name="wing-roof")
        box(wl, 5, 1.6, at=(xm, 0, 7.4), material=glass, name="clerestory")
        gable(wl, 5.4, 1.4, at=(xm, 0, 9.0), material=glass, name="clerestory-roof")
        k = int(wl / 2)
        for i in range(k + 1):
            x = x0 + s * i * wl / k
            for fy in (-1, 1):
                box(0.18, 0.2, 5.0, at=(x, fy * 6.05, 0.8), material=white, name="frame")
            tube([(x, -6.2, 5.8), (x, 0, 9.0), (x, 6.2, 5.8)], 0.1, white, seg=3)
        box(wl, 12.4, 0.3, at=(xm, 0, 5.8), material=white, name="eave")
        # End pavilion: taller, with a glazed gable facing out.
        px = s * 35
        box(10, 16, 1.0, at=(px, 0, 0), material=base, name="pav-base")
        box(10, 16, 7.0, at=(px, 0, 1.0), material=glass, name="pavilion")
        gable(10.4, 16.4, 5.0, at=(px, 0, 8.0), material=glass, along_y=True, name="pav-roof")
        for fx in (-1, 1):
            for k2 in range(-4, 5):
                box(0.2, 0.18, 7.0, at=(px + fx * 5.05, k2 * 1.8, 1.0), material=white, name="frame")
        box(10.6, 16.6, 0.35, at=(px, 0, 8.0), material=white, name="pav-eave")
        tube([(px - 5.2, -8.2, 8.0), (px, -8.2, 13.0), (px + 5.2, -8.2, 8.0)], 0.2, white, seg=4)
        tube([(px - 5.2, 8.2, 8.0), (px, 8.2, 13.0), (px + 5.2, 8.2, 8.0)], 0.2, white, seg=4)
    # Front lawn with the flower beds.
    prism([(-45, -14), (45, -14), (45, -48), (-45, -48)], 0.15, material=lawn, name="lawn")
    for i, x in enumerate(range(-36, 37, 12)):
        prism(ngon(3.2, 10, cx=x, cy=-28), 0.35, z0=0.1, material=beds[i % 3], name="bed")
    prism([(-30, -38), (30, -38), (30, -42), (-30, -42)], 0.35, z0=0.1, material=beds[0], name="bed-band")


def de_young():
    """2005, Herzog & de Meuron. A long, low body of perforated, dimpled copper
    (now a dark russet) about 128 × 80 m under a deep roof overhang, slit by
    courtyards; the 44 m Hamon tower twists from the city grid to the park."""
    copper = mat("dy-copper", "#7d5a42", 0.55, 0.45)
    copper_lt = mat("dy-copper-lt", "#8a6448", 0.55, 0.45)
    glass = mat("dy-glass", "#4b5a5e", 0.2, 0.3)
    roof = mat("dy-roof", "#57463a", 0.7, 0.3)
    court = mat("dy-court", "#6f8f55", 0.9)
    # Main body: three long bars with garden courts between, under one roof.
    for y0, y1, x0, x1 in ((-40, -16, -64, 64), (-10, 12, -64, 40), (18, 40, -50, 64)):
        box(x1 - x0, y1 - y0, 13, at=((x0 + x1) / 2, (y0 + y1) / 2, 0), material=copper, name="wing")
        box(x1 - x0 - 1, 0.2, 2.4, at=((x0 + x1) / 2, y0 - 0.1, 0.4), material=glass, name="ground-glass")
    for y0, y1, x0, x1 in ((-16, -10, -40, 30), (12, 18, -30, 50)):
        box(x1 - x0, y1 - y0, 0.3, at=((x0 + x1) / 2, (y0 + y1) / 2, 0), material=court, name="court")
    # Fill between the bars at the ends so the plan reads as one block with slots.
    box(24, 60, 13, at=(-52, 0, 0), material=copper, name="link")
    # The deep cantilevered roof slab over everything.
    prism([(-70, -46), (72, -46), (72, 46), (-70, 46)], 0.8, z0=13, material=roof, name="roof")
    # Dimple texture: lighter copper patches.
    for i in range(18):
        x = -60 + i * 7
        box(5, 0.15, 6, at=(x, -40.1, 4 + (i % 3) * 2), material=copper_lt, name="dimple")
    # Hamon tower: rises from the grid-aligned base and twists to the park's axis.
    tx, ty = 40, -28
    lo = [(-12, -6), (12, -6), (12, 6), (-12, 6)]
    twist = math.radians(-26)
    hi = [(x * math.cos(twist) - y * math.sin(twist), x * math.sin(twist) + y * math.cos(twist)) for x, y in [(-15, -4.5), (15, -4.5), (15, 4.5), (-15, 4.5)]]
    steps = 6
    for k in range(steps):
        t0, t1 = k / steps, (k + 1) / steps
        a = [(tx + lx + (hx - lx) * t0, ty + ly + (hy - ly) * t0) for (lx, ly), (hx, hy) in zip(lo, hi)]
        b = [(tx + lx + (hx - lx) * t1, ty + ly + (hy - ly) * t1) for (lx, ly), (hx, hy) in zip(lo, hi)]
        loft(a, b, 13 + 26 * t0, 13 + 26 * t1, material=copper, name="tower")
    # Glass observation floor and roof.
    top = [(tx + x, ty + y) for x, y in hi]
    loft(top, top, 39, 43, material=glass, name="observation")
    loft(top, top, 43, 44.2, material=roof, name="tower-roof")


# ---------------------------------------------------------------- Marina and Presidio


def palace_of_fine_arts():
    """1915, Bernard Maybeck. An open octagonal rotunda (dome about 49 m tall) of
    salmon-ochre arches and Corinthian columns, with two curving peristyles
    topped by the 'weeping women' planter boxes, all reflected in the lagoon (+x)."""
    stone = mat("pfa-stone", "#d1ae86", 0.88)
    stone_dk = mat("pfa-stone-dk", "#b28f6a", 0.9)
    dome_m = mat("pfa-dome", "#c98c62", 0.75)
    green = mat("pfa-patina", "#7a9a86", 0.7)
    lawn = mat("pfa-lawn", "#5e8f45", 0.9)
    hall = mat("pfa-hall", "#c6a986", 0.9)
    hall_roof = mat("pfa-hall-roof", "#8c8a84", 0.8)
    # Rotunda: eight great arches on piers, a ring entablature, the dome and a lantern.
    R = 16.5
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        px, py = R * math.cos(a), R * math.sin(a)
        box(5.2, 5.2, 24, at=(px, py, 0), material=stone, rot=a, name="pier")
        for k in (-1, 1):
            b = a + k * 0.16
            cyl(0.8, 19, at=((R + 3.1) * math.cos(b), (R + 3.1) * math.sin(b), 0), material=stone, seg=10)
            box(2.0, 2.0, 2.2, at=((R + 3.1) * math.cos(b), (R + 3.1) * math.sin(b), 19), material=stone_dk, name="capital")
        # Sculpted figures above each column pair.
        box(2.6, 2.6, 3.4, at=((R + 3.1) * math.cos(a), (R + 3.1) * math.sin(a), 21.2), material=stone_dk, rot=a, name="figure")
    # Arches between the piers (a ring of round tops).
    for i in range(8):
        a = i * math.pi / 4
        mx, my = R * 0.97 * math.cos(a), R * 0.97 * math.sin(a)
        ring = box(12.4, 4.6, 6, at=(mx, my, 24), material=stone, rot=a + math.pi / 2, name="spandrel")
        c = arch_cutter(9.0, 26.0, 8, at=(0, 0, 0), pointed=False, axis="y")
        c.rotation_euler = (0, 0, a + math.pi / 2)
        c.location = (mx, my, 0)
        cut(ring, c)
    cyl(R + 3.6, 2.2, at=(0, 0, 30), material=stone_dk, seg=32, name="entablature")
    cyl(R + 1.5, 4.0, at=(0, 0, 32.2), material=stone, seg=8, name="attic")
    dome(R + 0.5, at=(0, 0, 36.2), material=dome_m, squash=0.62, seg=24, name="dome")
    # Relief bands on the dome.
    for z in (38.5, 41.0):
        cyl(R + 0.4 - (z - 36.2) * 0.25, 0.6, at=(0, 0, z), material=stone_dk, seg=24)
    cyl(3.0, 2.0, at=(0, 0, 46.3), material=stone, seg=12, name="lantern")
    dome(3.0, at=(0, 0, 48.3), material=green, squash=0.6, seg=12)
    # Peristyles: paired Corinthian columns on a curve, planter boxes on top.
    Rp = 120.0
    cx = Rp - 12  # the crescent opens east, round the lagoon (+x)
    for s in (-1, 1):
        n = 26
        for i in range(n):
            ang = s * (0.17 + i * 0.024)
            x, y = cx - Rp * math.cos(ang), Rp * math.sin(ang)
            if i % 2 == 0:
                for k in (-1, 1):
                    cyl(0.75, 15, at=(x - 0.2 * k, y + k * 1.3, 0), material=stone, seg=8)
                box(3.8, 3.8, 1.4, at=(x, y, 15), material=stone_dk, rot=ang, name="entab")
                if i % 4 == 0:
                    box(3.4, 3.4, 4.6, at=(x, y, 16.4), material=stone, rot=ang, name="planter")
                    box(3.8, 3.8, 0.6, at=(x, y, 21.0), material=stone_dk, rot=ang, name="planter-lip")
            # Continuous beam between the pairs.
            if i < n - 1:
                ang2 = s * (0.17 + (i + 1) * 0.024)
                x2, y2 = cx - Rp * math.cos(ang2), Rp * math.sin(ang2)
                box(math.hypot(x2 - x, y2 - y) + 0.2, 2.6, 1.0, at=((x + x2) / 2, (y + y2) / 2, 14.6), material=stone_dk, rot=math.atan2(y2 - y, x2 - x), name="beam")


def presidio_main_post():
    """The Presidio's Main Parade Ground: a lawn with the 1890s Montgomery Street
    brick barracks along its east side (now the Walt Disney Family Museum and
    others), red brick with white two-storey verandas. x runs north."""
    brick = mat("pr-brick", "#9a4c39", 0.9)
    white = mat("pr-white", "#eeeae0", 0.8)
    roof = mat("pr-roof", "#b0533e", 0.8)
    glass = mat("pr-glass", "#3a4246", 0.3, 0.2)
    lawn = mat("pr-lawn", "#5f9446", 0.9)
    path = mat("pr-path", "#c8c0b0", 0.9)
    leaf = mat("pr-leaf", "#3f6b37", 0.85)
    # The parade lawn and its edge paths.
    prism([(-110, -40), (110, -40), (110, 45), (-110, 45)], 0.12, material=lawn, name="lawn")
    for y in (-42, 47):
        box(224, 3, 0.18, at=(0, y, 0), material=path, name="walk")
    # Five barracks in a row east of the lawn, each 3 storeys, fronts facing the lawn (+y).
    y = -62
    for i in range(5):
        x = -96 + i * 48
        box(40, 17, 11.5, at=(x, y, 0), material=brick, name="barracks")
        gable(41, 18, 4.6, at=(x, y, 11.5), material=roof, name="roof")
        for c in (-12, 0, 12):
            box(1.6, 1.4, 2.4, at=(x + c, y, 14.6), material=brick, name="chimney")
        for c in (-14, -7, 0, 7, 14):
            box(2.4, 3.0, 2.2, at=(x + c, y + 6.0, 11.6), material=brick, name="dormer")
            gable(2.8, 3.4, 1.2, at=(x + c, y + 6.0, 13.8), material=roof, along_y=True, name="dormer-roof")
            box(1.2, 0.15, 1.3, at=(x + c, y + 7.55, 12.0), material=glass, name="dormer-win")
        # Two-storey white veranda along the front.
        box(38, 3.2, 0.35, at=(x, y + 10.2, 3.8), material=white, name="porch-floor")
        box(38, 3.4, 0.35, at=(x, y + 10.2, 7.6), material=white, name="porch-roof")
        for k in range(13):
            cyl(0.18, 7.6, at=(x - 18 + k * 3.0, y + 11.6, 0), material=white, seg=6)
        box(38, 0.12, 0.9, at=(x, y + 11.7, 4.15), material=white, name="rail")
        # Windows on all three floors front and back.
        for f in range(3):
            for k in range(10):
                for fy in (-1, 1):
                    box(1.2, 0.15, 2.0, at=(x - 17 + k * 3.8, y + fy * 8.55, 1.0 + f * 3.8), material=glass, name="win")
                    box(1.6, 0.18, 0.25, at=(x - 17 + k * 3.8, y + fy * 8.6, 1.0 + f * 3.8 + 2.0), material=white, name="lintel")
    # Rows of trees on the far side and a flagpole.
    _trees([(x, 58, 0) for x in range(-100, 101, 14)], 12, leaf)
    cyl(0.25, 30, at=(-80, 30, 0), material=white, seg=6)


def crissy_field():
    """The restored airfield lawn, the gravel promenade and the dune-backed beach
    with the tidal marsh. Thin ground layers over the map's own ground; x runs
    east along the shore (the bay is −y)."""
    lawn = mat("cr-lawn", "#69a04a", 0.9)
    lawn_dk = mat("cr-lawn-dk", "#5a8f40", 0.9)
    gravel = mat("cr-gravel", "#cdc3ad", 0.95)
    sand = mat("cr-sand", "#e2d4b2", 0.95)
    dune = mat("cr-dune", "#8f9a5a", 0.9)
    marsh = mat("cr-marsh", "#7f8f52", 0.9)
    # The airfield: a long oval lawn.
    oval = [(240 * math.cos(a), 10 + 55 * math.sin(a)) for a in [i * 2 * math.pi / 40 for i in range(40)]]
    prism(oval, 0.25, material=lawn, name="airfield")
    for k in range(-4, 5):
        box(460, 4, 0.04, at=(0, 10 + k * 11, 0.25), material=lawn_dk, name="stripe")
    # The promenade along the beach side.
    box(560, 6, 0.3, at=(0, -52, 0), material=gravel, name="promenade")
    box(560, 14, 0.18, at=(0, -64, 0), material=dune, name="dunes")
    for i in range(60):
        x = -270 + i * 9.1
        dome(2.2 + (i % 3) * 0.6, at=(x, -62 + (i % 4) * 2.2, 0.15), material=dune, squash=0.45, seg=6)
    box(560, 12, 0.12, at=(0, -77, 0), material=sand, name="beach")
    # Tidal marsh edge at the west end.
    for i in range(24):
        x = -250 + (i % 8) * 9
        y = 70 + (i // 8) * 8
        dome(3.0, at=(x, y, 0), material=marsh, squash=0.35, seg=6)


def ghirardelli_square():
    """The old chocolate factory (1893–1916), red brick blocks stepping up the hill
    from Beach Street round a plaza, with the clock tower and the big
    GHIRARDELLI roof sign facing the bay (−y). x runs east along Beach Street."""
    brick = mat("gh-brick", "#a0533d", 0.9)
    brick_dk = mat("gh-brick-dk", "#80412f", 0.9)
    trim = mat("gh-trim", "#e3d9c4", 0.85)
    roof = mat("gh-roof", "#5b5752", 0.85)
    glass = mat("gh-glass", "#3a4347", 0.3, 0.2)
    plaza = mat("gh-plaza", "#bdb2a0", 0.9)
    sign = mat("gh-sign", "#e2d3b6", 0.5, glow=0.5)
    leaf = mat("gh-leaf", "#466f3b", 0.85)
    # Plaza terraces stepping up the hill (+y).
    prism([(-60, -40), (60, -40), (60, 40), (-60, 40)], 1.0, material=plaza, name="plaza")
    prism([(-30, 0), (40, 0), (40, 25), (-30, 25)], 3.0, z0=1.0, material=plaza, name="upper-plaza")

    def block(x, y, w, d, h, z0=0.0, floors=4, gable_roof=False, name="block"):
        box(w, d, h, at=(x, y, z0), material=brick, name=name)
        box(w + 0.6, d + 0.6, 0.8, at=(x, y, z0 + h - 0.8), material=brick_dk, name="cornice")
        fh = (h - 1.5) / floors
        windows(w, d, z0, floors, fh, max(2, int(w / 4)), max(2, int(d / 4)), 1.5, fh * 0.55, glass, sill=fh * 0.25)
        if gable_roof:
            gable(w, d, 3.5, at=(x, y, z0 + h), material=roof, name="roof")

    # Mustard building along Beach Street with the sign on its roof.
    block(-10, -32, 70, 16, 16, floors=4, name="mustard")
    # Chocolate building on the west side, Cocoa building east, Woolen Mill at the top.
    block(-48, 0, 20, 64, 18, floors=4, name="chocolate")
    block(48, -8, 22, 46, 14, floors=3, name="cocoa")
    block(5, 34, 90, 14, 16, z0=1.0, floors=4, name="woolen-mill")
    # The clock tower at the northwest corner (after the Château de Blois).
    tx, ty = -50, -34
    box(11, 11, 30, at=(tx, ty, 0), material=brick, name="clock-tower")
    for z in (10, 20):
        box(11.6, 11.6, 0.6, at=(tx, ty, z), material=trim, name="tower-band")
    windows(11, 11, 0, 7, 4.1, 2, 2, 1.4, 2.4, glass, sill=0.9)
    for fx, fy, rot in ((0, -5.7, 0), (0, 5.7, 0), (-5.7, 0, 1), (5.7, 0, 1)):
        c = cyl(1.8, 0.2, at=(0, 0, 0), material=trim, seg=16)
        c.rotation_euler = (math.pi / 2, 0, math.pi / 2 * rot)
        c.location = (tx + fx, ty + fy, 26)
    frustum(11.4, 11.4, 6, 6, 8, at=(tx, ty, 30), material=roof, name="mansard")
    for fx, fy in ((0, -4.6), (0, 4.6), (-4.6, 0), (4.6, 0)):
        box(1.6, 1.6, 2.4, at=(tx + fx, ty + fy, 31.5), material=trim, name="dormer")
    pyramid(6, 6, 4.5, at=(tx, ty, 38), material=roof, name="spire")
    cyl(0.12, 2.6, at=(tx, ty, 42.5), material=trim, seg=4)
    # The roof sign: white letters on a steel frame facing the bay.
    # Scaffold lattice behind the letters.
    lat = mat("gh-lattice", "#3b3b3a", 0.6, 0.4)
    for x in range(-42, 23, 4):
        tube([(x, -35.6, 16), (x, -35.6, 25)], 0.12, lat, seg=3)
        tube([(x, -35.6, 16), (x + 4, -35.6, 25)], 0.08, lat, seg=3)
        tube([(x + 4, -35.6, 16), (x, -35.6, 25)], 0.08, lat, seg=3)
    for z in (16.2, 20.5, 24.8):
        box(66, 0.25, 0.25, at=(-10, -35.6, z), material=lat, name="lattice-rail")
    text("Ghirardelli", 6.6, at=(-10, -36.2, 17.2), material=sign, depth=0.5, face="y-")
    # Mermaid fountain and trees on the plaza.
    cyl(3.5, 0.8, at=(10, 12, 4.0), material=trim, seg=16)
    _trees([(x, y, 1.0) for x, y in ((-20, -15), (0, -15), (22, -15), (-25, 12), (30, 12))], 9, leaf)


MODELS = {
    "golden-gate-bridge": golden_gate_bridge,
    "bay-bridge-west": bay_bridge_west,
    "transamerica-pyramid": transamerica_pyramid,
    "salesforce-tower": salesforce_tower,
    "ferry-building": ferry_building,
    "pier-39": pier_39,
    "oracle-park": oracle_park,
    "coit-tower": coit_tower,
    "lombard-street": lombard_street,
    "sf-city-hall": sf_city_hall,
    "painted-ladies": painted_ladies,
    "conservatory-of-flowers": conservatory_of_flowers,
    "de-young": de_young,
    "palace-of-fine-arts": palace_of_fine_arts,
    "presidio-main-post": presidio_main_post,
    "crissy-field": crissy_field,
    "ghirardelli-square": ghirardelli_square,
}
