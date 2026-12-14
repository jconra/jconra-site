# THE STATE'S SHAPES. Makes three files beside this one:
#   land.json       Washington's land with its islands, the land of Oregon, Idaho and British Columbia round it
#                   (each cut to the map's rectangle), and the state's legal line, which runs out through salt water
#   districts.json  the ten congressional districts (the 118th Congress's lines: first used in 2022, kept for the 119th)
#   counties.json   the 39 counties
#
# All three are cut from ONE jigsaw (GEOS calls it a coverage), so a border that two shapes share is the very same
# line, corner for corner, in every file: where a county line is also a district line and the state line, the same
# list of points says so three times. The page trusts these files without checking, so this script checks them
# (the last part) and stops rather than write a wrong one.
#
# Sources, all public domain:
#   U.S. Census Bureau, cartographic boundary files 2023, 1:500,000, "clipped to the shoreline": the states, the
#     counties and the 118th Congress's districts. The three files share their lines exactly.
#     https://www2.census.gov/geo/tiger/GENZ2023/shp/   cb_2023_us_{state,county,cd118}_500k.zip
#   U.S. Census Bureau, TIGER/Line 2023, states: the state's legal line, salt water and all (3 nautical miles off
#     the ocean beaches, down the middle of the straits).
#     https://www2.census.gov/geo/tiger/TIGER2023/STATE/tl_2023_us_state.zip
#   Natural Earth, 1:10m admin-1 states and provinces, version 5.1.1 (2022): British Columbia.
#     https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip
#   (The Census works in NAD83 and Natural Earth in WGS84: about a metre apart here, far under the 10 m kept.)
#
# "Land" is the Census's shoreline-clipped shape: the ground together with what the Census calls inland water. That is
# the lakes and the rivers (Lake Washington, Lake Chelan, the Columbia's bed down to 123.55 W, a little below
# Skamokawa), and also every bay or inlet from the point where it narrows to under a nautical mile across: Budd, Eld
# and Totten Inlets by Olympia, Oakland Bay, Dyes Inlet, Liberty Bay and Drayton Harbor are land here, and Camano,
# Fidalgo and Harstine Islands are joined to the mainland. The water layer has to draw all of those. Cut away is the
# open salt water: the ocean, the straits, Puget Sound with Hood Canal and Case and Carr Inlets, Willapa Bay, Grays
# Harbor, the Columbia's estuary.
#
# land.json also carries a note: British Columbia's shore is approximate (see 4).
# In the files a coordinate is [x, z] in map km, to 10 m. A ring does not say its first point again at its end. A
# polygon is [outer ring, hole, hole, ...] (no shape has a hole today), and a shape is [polygon, ...], biggest first.
# An outer ring runs so that the shoelace sum of (x_i * z_next - x_next * z_i) / 2 is positive, a hole so that it is
# negative. "area" is the true area on the ground (km2) of the shape as the file has it; "c" is a point for a label,
# deep inside the shape's biggest polygon.
#
# How:
#   1  every corner of every source is laid flat with proj.to_map before anything else is done to it
#   2  each county is cut by each district into pieces (one county within one district); Oregon and Idaho, cut to
#      the rectangle, are pieces too; every corner is then rounded to the 10 m the files keep (nothing moves later)
#   3  the legal line is thinned (0.3 km) where it crosses water; where it runs along a land border (the 49th
#      parallel, Idaho, Oregon up the Columbia) it is replaced by the jigsaw's own line, which the Census drew up to
#      120 m off it. The state's salt water, between that line and the land, is a piece
#   4  British Columbia is thinned (0.3 km) and trimmed to the legal line and to Idaho: Natural Earth draws the 49th
#      parallel 0.8 km too far south, and Point Roberts is Washington. It is a piece too
#   5  the whole jigsaw is simplified ONCE (0.15 km: a corner goes when the triangle it makes with its two neighbours
#      is under about 0.15 x 0.15 km2), which keeps every shared line shared and lets no line cross another
#   6  the pieces are joined back into counties, districts, the state's land and the legal line; islets under
#      0.05 km2 are dropped; each shape gets its true area and its label point
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 shapes.py     (needs numpy, shapely 2.1+ and pyshp; the five
#       sources, 46 MB, are fetched once into fetch.py's cache)
import json
import math
import pathlib

import numpy as np
import shapefile
import shapely
from shapely.geometry import LineString, Point, Polygon, box, shape

from fetch import fetch, unzip
from proj import KX, KZ, X0, X1, Z0, Z1, r2, to_lonlat, to_map

CB = 'https://www2.census.gov/geo/tiger/GENZ2023/shp/'
STATES, COUNTIES, DISTRICTS = (CB + f'cb_2023_us_{n}_500k.zip' for n in ('state', 'county', 'cd118'))
LEGAL = 'https://www2.census.gov/geo/tiger/TIGER2023/STATE/tl_2023_us_state.zip'
PROVINCES = 'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip'

MADE = '2026-11-30'
TOL = 0.15              # km: the one simplification of the whole jigsaw
COARSE = 0.3            # km: the first thinning of the legal line and of British Columbia
SLIVER = 0.02           # km2: a piece smaller than this that shares a line with another is folded into it
ISLET = 0.05            # km2: an island smaller than this is dropped
ROOM = 0.05             # km: the thinned legal line stays this far off land (wherever the Census's line did)
HERE = pathlib.Path(__file__).resolve().parent

# places whose district is known, to prove the districts carry the right numbers: (name, lat, lon, district)
PLACES = [('Seattle', 47.6062, -122.3321, 7), ('Spokane', 47.6588, -117.4260, 5), ('Yakima', 46.6021, -120.5059, 4),
          ('Vancouver', 45.6387, -122.6615, 3), ('Olympia', 47.0379, -122.9007, 10), ('Tacoma', 47.2529, -122.4443, 6),
          ('Redmond', 47.6740, -122.1215, 1), ('Everett', 47.9790, -122.2021, 2), ('Wenatchee', 47.4235, -120.3103, 8),
          ('Bellingham', 48.7519, -122.4787, 2), ('Walla Walla', 46.0646, -118.3430, 5),
          ('Port Angeles', 48.1181, -123.4307, 6), ('Kennewick', 46.2112, -119.1372, 4),
          ('Pullman', 46.7298, -117.1817, 5), ('Longview', 46.1382, -122.9382, 3),
          ('Bremerton', 47.5673, -122.6329, 6), ('Ellensburg', 46.9965, -120.5478, 8)]
ROBERTS = (-123.06, 48.985)                              # a point in the middle of Point Roberts (lon, lat)


# ── small tools ──
def flat(geo):
    """a shape in degrees -> the same shape in map km (every corner through proj.to_map)"""
    return shapely.transform(geo, lambda a: np.column_stack(to_map(a[:, 0], a[:, 1])))


def read(url, want):
    """the wanted shapes of a zipped shapefile, laid flat: [(the shape's record, the shape in map km)]"""
    sf = shapefile.Reader(str(next(unzip(fetch(url)).rglob('*.shp'))))
    out = []
    for i, rec in enumerate(sf.iterRecords()):
        rec = rec.as_dict()
        if want(rec):
            out.append((rec, flat(shape(sf.shape(i).__geo_interface__))))
    return out


def on_grid(geo):
    """every corner rounded as the files keep it (proj.r2: 10 m); corners that land on each other become one"""
    rounded = shapely.transform(geo, lambda a: np.array([[r2(x), r2(z)] for x, z in a]).reshape(-1, 2))
    return shapely.remove_repeated_points(rounded)


def is_on_grid(geo):
    """has every corner of these shapes the files' 10 m already?"""
    return shapely.get_coordinates(geo).tolist() == shapely.get_coordinates(on_grid(geo)).tolist()


def parts(geo):
    """the polygons of any shape or list of shapes (the lines and points left where two shapes only touch are dropped)"""
    return [p for p in shapely.get_parts(geo).tolist() if p.geom_type == 'Polygon' and not p.is_empty]


def corners(line):
    """a ring's or a line's corners as (x, z) pairs; a ring's first corner is not said again at the end"""
    pts = [tuple(p) for p in line.coords]
    return pts[:-1] if line.is_ring else pts


def sides(geo):
    """every side of a shape's rings as a pair of corners, whichever way round it runs"""
    out = set()
    for p in parts(geo):
        for r in (p.exterior, *p.interiors):
            c = [tuple(v) for v in r.coords]
            out |= {frozenset(s) for s in zip(c, c[1:])}
    return out


def arc(ring, a, b, via=None, within=None):
    """a ring's corners from corner a to corner b, going round the way that passes `via` (or keeps `within` a set)"""
    i = ring.index(a)
    one = ring[i:] + ring[:i]                            # round one way from a ...
    two = [a] + one[:0:-1]                               # ... and round the other
    one, two = one[:one.index(b) + 1], two[:two.index(b) + 1]
    good = [w for w in (one, two) if (via in w if within is None else set(w) <= within)]
    assert len(good) == 1, 'a ring has no single way round between two corners'
    return good[0]


def nearest(ring, p):
    """which corner of a ring is nearest a point, and how far off (km)"""
    k = min(range(len(ring)), key=lambda i: math.dist(ring[i], p))
    return k, math.dist(ring[k], p)


def thin(pts, tol, land):
    """An open line thinned the usual way (Douglas-Peucker: no new side strays more than tol km from the corners it
    replaces), but never run over land, nor closer to land than the line went before (or than ROOM, if it kept more
    than that): where a short cut would, that stretch is thinned again at half the tolerance."""
    pts = np.array(pts)

    def keep(a, b, tol):                                 # plain Douglas-Peucker between corners a and b: which stay
        out, todo = {a, b}, [(a, b)]
        while todo:
            a, b = todo.pop()
            if b - a > 1:
                d, w = pts[b] - pts[a], pts[a + 1:b] - pts[a]
                t = np.clip(w @ d / max(d @ d, 1e-12), 0, 1)       # how far along a-b each corner's nearest point is
                off = np.hypot(*(w - t[:, None] * d).T)              # each corner's distance from the side a-b
                k = a + 1 + int(np.argmax(off))
                if off[k - a - 1] > tol:
                    out.add(k)
                    todo += [(a, k), (k, b)]
        return sorted(out)

    def clear(a, b):                                     # is the short cut a-b as clear of land as what it replaces?
        cut, was = LineString(pts[[a, b]]), LineString(pts[a:b + 1])
        return cut.intersection(land).length < 1e-9 and cut.distance(land) >= min(ROOM, was.distance(land)) - 1e-9

    out = [0]

    def walk(a, b, tol):
        ks = keep(a, b, tol)
        for u, v in zip(ks, ks[1:]):
            if v - u > 1 and not clear(u, v):
                if tol > 1e-3:
                    walk(u, v, tol / 2)
                else:                                    # nothing left to try: keep every corner of this stretch
                    out.extend(range(u + 1, v + 1))
            else:
                out.append(v)

    walk(0, len(pts) - 1, tol)
    return [tuple(p) for p in pts[out].tolist()]


EARTH, E2 = 6378.137, 0.00669438     # the Earth's shape (WGS84): its radius at the equator (km), its eccentricity squared


def stretch(z):
    """True km2 for each km2 drawn, at z. The map scales longitude and latitude straight, so it is true to scale only
    at its middle latitude: north of it a shape is drawn too wide (3% at the 49th parallel), south of it too narrow."""
    lat = np.radians(to_lonlat(0, z)[1])
    w = 1 - E2 * np.sin(lat) ** 2
    east = EARTH * np.cos(lat) / np.sqrt(w)              # km of ground to a radian of longitude, at that latitude
    north = EARTH * (1 - E2) / w ** 1.5                  # km of ground to a radian of latitude
    return east * north * math.radians(1) ** 2 / (KX * KZ)   # ... over the km the map draws for a degree of each


def true_area(geo):
    """A shape's area on the ground (km2), not as drawn: the sum of stretch(z) over the shape, taken round each ring
    as the integral of x * stretch(z) dz (Simpson's rule on every side, so long sides are right too)."""
    total = 0.0
    for p in parts(geo):
        for k, r in enumerate((p.exterior, *p.interiors)):
            x, z = np.array(r.coords).T
            x1, z1, x2, z2 = x[:-1], z[:-1], x[1:], z[1:]
            xm, zm = (x1 + x2) / 2, (z1 + z2) / 2
            a = abs(float(np.sum((z2 - z1) * (x1 * stretch(z1) + 4 * xm * stretch(zm) + x2 * stretch(z2))))) / 6
            total += a if k == 0 else -a                 # a hole takes its area away
    return total


def label_point(poly):
    """a point deep inside a polygon for its label: the middle of the biggest circle that fits in it"""
    x, z = shapely.maximum_inscribed_circle(poly, tolerance=0.05).coords[0]
    return [r2(x), r2(z)]


def shoelace(pts):
    """a ring's signed area (km2 as drawn): the sum of (x_i * z_next - x_next * z_i) / 2"""
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2


def ring(line, outer=True):
    """a ring as the files keep it: [x, z] pairs, the first not said again at the end, running so that an outer
    ring's shoelace sum is positive and a hole's negative"""
    pts = [[r2(x), r2(z)] for x, z in corners(line)]
    if (shoelace(pts) > 0) != outer:
        pts.reverse()
    return pts


def polygons(geo):
    """a shape as the files keep it: [polygon, ...] biggest first, each polygon [outer ring, hole, hole, ...]"""
    return [[ring(p.exterior)] + [ring(h, outer=False) for h in p.interiors]
            for p in sorted(parts(geo), key=lambda p: -p.area)]


# ── 1  the sources, laid flat ──
states = {r['STUSPS']: g for r, g in read(STATES, lambda r: r['STUSPS'] in ('WA', 'OR', 'ID'))}
counties = sorted(read(COUNTIES, lambda r: r['STATEFP'] == '53'), key=lambda c: c[0]['NAME'])
districts = sorted(read(DISTRICTS, lambda r: r['STATEFP'] == '53'), key=lambda d: int(d[0]['CD118FP']))
legal = read(LEGAL, lambda r: r['STUSPS'] == 'WA')[0][1]              # one polygon: the state with its salt water
bc = read(PROVINCES, lambda r: r['iso_3166_2'] == 'CA-BC')[0][1]
assert len(counties) == 39 and [int(d['CD118FP']) for d, _ in districts] == list(range(1, 11))

# ── 2  the pieces: each county within each district, then Oregon and Idaho ──
# a piece is [what it is, its polygon]. What it is: (the county's five-figure number, the district's number) inside
# Washington; else OR, ID or BC; or 'sea' for the state's own salt water
pieces = []
for c, county in counties:
    for d, district in districts:
        if county.intersects(district):                  # (most pairs only share a line: parts() drops those)
            pieces += [[(c['GEOID'], int(d['CD118FP'])), p] for p in parts(county.intersection(district))]

# a sliver is a small piece that shares a line with another (a small island shares none): fold each into the
# neighbour it shares most line with. (The three Census files share their lines exactly, so today there is none.)
folded, i = 0, 0
while i < len(pieces):
    p, share = pieces[i][1], []
    if p.area < SLIVER:
        share = [(p.boundary.intersection(q.boundary).length, j)
                 for j, (_, q) in enumerate(pieces) if j != i and p.intersects(q)]
        share = [s for s in share if s[0] > 0]
    if share:
        j = max(share)[1]
        pieces[j][1] = pieces[j][1].union(p)
        assert pieces[j][1].geom_type == 'Polygon'
        del pieces[i]
        folded, i = folded + 1, 0
    else:
        i += 1

rect = box(X0, Z0, X1, Z1)
for st in ('OR', 'ID'):
    pieces += [[st, p] for p in parts(states[st].intersection(rect))]

is_wa = lambda w: isinstance(w, tuple)
what = [w for w, _ in pieces]
jig = np.array([p for _, p in pieces])
assert shapely.coverage_is_valid(jig), 'the overlay is not a clean jigsaw'
jig = on_grid(jig)                                       # from here on every corner is a whole number of 10 m
assert shapely.is_valid(jig).all() and shapely.coverage_is_valid(jig), 'rounding to 10 m broke the jigsaw'

# ── 3  the legal line, fitted to the jigsaw; the state's salt water becomes a piece ──
land = shapely.coverage_union_all(jig[[is_wa(w) for w in what]])
oregon, idaho = (shapely.coverage_union_all(jig[[w == st for w in what]]) for st in ('OR', 'ID'))
dry = shapely.union_all([land, oregon, idaho])           # all the ground so far: what the legal line must keep off
mainland = max(parts(land), key=lambda p: p.area)
roberts = next(p for p in parts(land) if p.contains(Point(to_map(*ROBERTS))))   # an island of ours on B.C.'s shore
legal_line = on_grid(legal).exterior
dense = corners(legal_line)                              # the legal line as the Census has it: 7,900 corners

# the mainland's border with Idaho and Oregon is one run of its ring, from the 49th parallel round to the Columbia's
# mouth: the sides it shares with those two pieces. Its ends are the state's north-east corner and the point below
# Skamokawa where the Census's shoreline starts and the two states' banks part (called `mouth` here)
m = corners(mainland.exterior)
shore, shared = sides(land), sides(oregon) | sides(idaho)
on_border = [frozenset((a, b)) in shared for a, b in zip(m, m[1:] + m[:1])]
ends = [m[i] for i in range(len(m)) if on_border[i] != on_border[i - 1]]   # the corners where the border starts, stops
assert len(ends) == 2, 'the border with Oregon and Idaho is not one run'
ne_corner, mouth = sorted(ends, key=lambda p: p[1])      # the northern end, the southern end

# along the 49th parallel the land border runs on west from that corner to salt water at Blaine: follow the ring
# while it keeps to the legal line and does not turn back east (the surveyed border has jogs of a few metres; at the
# Peace Arch the shore turns away south-east)
i = m.index(ne_corner)
step = -1 if on_border[i] else 1                         # away from the Idaho run
after = lambda i: m[(i + step) % len(m)]
while after(i)[0] < m[i % len(m)][0] + 0.05 and legal_line.distance(Point(after(i))) < 0.15:
    i += step
blaine = m[i % len(m)]
assert math.dist(blaine, to_map(-122.7579, 49.0021)) < 0.3, 'the land border does not end at the Peace Arch'
border = arc(m, blaine, mouth, via=ne_corner)            # Blaine, the 49th parallel, Idaho, Oregon, the Columbia's mouth

# Point Roberts' north edge is land border too: its corners that sit on the legal line
pr = corners(roberts.exterior)
top = {p for p in pr if legal_line.distance(Point(p)) < 0.05}
pr_w, pr_e = min(top), max(top)
pr_top = arc(pr, pr_w, pr_e, within=top)
assert math.dist(pr_w, to_map(-123.0906, 49.0020)) < 0.3 and math.dist(pr_e, to_map(-123.0353, 49.0021)) < 0.3

# the rest of the legal line crosses water: from the Columbia's mouth out to sea, up the coast and through the
# straits to Point Roberts' west corner; then from its east corner over Boundary Bay to Blaine. Cut the Census's
# line at those four corners
near = {p: nearest(dense, p) for p in (mouth, pr_w, pr_e, blaine)}
assert max(d for _, d in near.values()) < 0.1, 'the legal line does not pass through the ends of the land border'
seaward = 1 if (near[pr_w][0] - near[mouth][0]) % len(dense) < (near[blaine][0] - near[mouth][0]) % len(dense) else -1


def water(a, b):
    """the Census's legal line from land-border end a to end b, thinned; it starts and ends on the jigsaw's corners"""
    i, mid = near[a][0], []
    while i != near[b][0]:
        i = (i + seaward) % len(dense)
        mid.append(dense[i])
    mid = [p for p in mid if math.dist(p, a) > 0.1 and math.dist(p, b) > 0.1]   # (the Census's corners at the ends go)
    return thin([a] + mid + [b], COARSE, dry)


legal_ring = water(mouth, pr_w) + pr_top[1:] + water(pr_e, blaine)[1:] + border[1:-1]
inside = Polygon(legal_ring)
assert inside.is_valid and land.difference(inside).area < 1e-6, 'the land is not inside the legal line'
assert inside.intersection(shapely.union_all([oregon, idaho])).area < 1e-6, 'the legal line takes in a neighbour'

# ── 4  British Columbia, made to fit ──
# Natural Earth's province overlaps the Census's Washington and Idaho by a band 0.8 km deep (its 49th parallel is
# drawn at 48.9925 N), and its shore meets the border a little off the Census's. So: thin it; lay a thin strip of
# ground along the north side of every land stretch of the border (it closes the gap where Natural Earth's shore
# stops short of the border's end, at Point Roberts' east corner); then take away everything inside Washington's
# legal line and Idaho. What is left meets the two states along the jigsaw's own corners.
ir = corners(parts(idaho)[0].exterior)
k = ir.index(ne_corner)
step = -1 if frozenset((ne_corner, ir[(k + 1) % len(ir)])) in shore else 1   # away from the side shared with Washington
id_top = [ne_corner]
while id_top[-1][0] < X1:                                # Idaho's north edge, east to the rectangle's edge
    k += step
    id_top.append(ir[k % len(ir)])
assert abs(id_top[-1][1] - ne_corner[1]) < 0.5
runs = [border[:border.index(ne_corner) + 1], id_top, pr_top]              # the land border's three stretches
strips = [Polygon(run + [(x, z - 0.25) for x, z in run[::-1]]) for run in runs]
bc = bc.intersection(box(X0 - 20, Z0 - 20, X1 + 20, Z1 + 20)).simplify(COARSE)
bc = shapely.union_all([bc] + strips).difference(shapely.union_all([inside, idaho])).intersection(rect)
bc = [p for p in parts(on_grid(bc)) if p.area >= ISLET]
assert all(p.is_valid for p in bc), 'rounding to 10 m broke British Columbia'

# where B.C.'s shore reaches the legal line out on the water (a little west of Blaine and of Point Roberts) it ends
# in a corner that the legal line has not got: give the legal line that corner too, so the two share the side exactly
have, ground = set(legal_ring), shore | shared
for p in bc:
    for q in corners(p.exterior):
        if q not in have and LineString(legal_ring + legal_ring[:1]).distance(Point(q)) < 0.008:
            k = min(range(len(legal_ring)),
                    key=lambda k: LineString([legal_ring[k - 1], legal_ring[k]]).distance(Point(q)))
            assert frozenset((legal_ring[k - 1], legal_ring[k])) not in ground, 'B.C. meets the land border off its corners'
            legal_ring.insert(k, q)
            have.add(q)
inside = Polygon(legal_ring)
sea = parts(inside.difference(land))                     # the state's salt water: inside the legal line, not land
assert inside.is_valid and is_on_grid(sea)

what += ['BC'] * len(bc) + ['sea'] * len(sea)
jig = np.concatenate([jig, np.array(bc + sea)])
assert shapely.is_valid(jig).all() and shapely.coverage_is_valid(jig), 'the legal line and B.C. do not fit the jigsaw'
before = int(shapely.get_num_coordinates(jig).sum())

# ── 5  the one simplification ──
jig = shapely.coverage_simplify(jig, TOL)
assert shapely.is_valid(jig).all() and shapely.coverage_is_valid(jig), 'simplifying broke the jigsaw'
assert is_on_grid(jig), 'simplifying moved a corner'

# ── 6  the pieces joined back into the shapes the files hold ──
def join(want):
    """the pieces whose `what` passes `want`, joined into one shape"""
    return shapely.coverage_union_all(jig[[bool(want(w)) for w in what]])


legal_shape = join(lambda w: is_wa(w) or w == 'sea')     # (joined before the islets go, so that it has no holes)
assert legal_shape.geom_type == 'Polygon' and not legal_shape.interiors

islets = [p for p in parts(join(is_wa)) if p.area < ISLET]
gone = shapely.union_all(islets)


def stays(w, p):
    """is this piece kept? An island of Washington, Oregon or B.C. under ISLET km2 is not"""
    if is_wa(w):
        return not gone.contains(p.representative_point())
    return w not in ('OR', 'BC') or p.area >= ISLET


keep = [stays(w, p) for w, p in zip(what, jig)]
dropped = {st: sum(1 for w, k in zip(what, keep) if w == st and not k) for st in ('OR', 'BC')}
what, jig = [w for w, k in zip(what, keep) if k], jig[keep]

wa = join(is_wa)
neighbours = {st: join(lambda w: w == st) for st in ('OR', 'ID', 'BC')}
district_shape = {int(d['CD118FP']): join(lambda w: is_wa(w) and w[1] == int(d['CD118FP'])) for d, _ in districts}
county_shape = {c['GEOID']: join(lambda w: is_wa(w) and w[0] == c['GEOID']) for c, _ in counties}


def entry(geo, **first):
    """a district's or a county's entry: its true area (km2), its label point (deep in its biggest part), its polygons"""
    biggest = max(parts(geo), key=lambda p: p.area)
    return {**first, 'area': round(true_area(geo), 1), 'c': label_point(biggest), 'poly': polygons(geo)}


CENSUS = 'U.S. Census Bureau, 2023 cartographic boundary files (1:500,000, clipped to the shoreline)'
land_json = {
    'source': CENSUS + ' and 2023 TIGER/Line state boundary (the legal line); British Columbia from Natural Earth '
                       '1:10m admin-1 states and provinces, v5.1.1 (2022).',
    'made': MADE,
    'wa': polygons(wa),
    'waBoundary': ring(legal_shape.exterior),
    'neighbours': {st: polygons(g) for st, g in neighbours.items()},
    'note': "British Columbia (neighbours.BC) is Natural Earth's 1:10m outline thinned to 0.3 km: its shore is only "
            "good to a km or so. It leaves out some islands and stretches of shore (Mayne Island among the Gulf "
            "Islands, parts of Barkley Sound: some 140 km2 in all that the land cover calls dry) and draws its lakes "
            "as land (Nitinat, Christina and Chilliwack Lakes, Sooke Basin, Osoyoos Lake north of the border). "
            "Washington's, Oregon's and Idaho's are the Census Bureau's 1:500,000 shoreline.",
}
districts_json = {
    'source': CENSUS + ': districts of the 118th Congress.',
    'made': MADE,
    'congress': '118th and 119th (lines in use since 2022)',
    'districts': [entry(district_shape[n], id=n, name=f'District {n}') for n in sorted(district_shape)],
}
counties_json = {
    'source': CENSUS + ': counties.',
    'made': MADE,
    'counties': [entry(county_shape[c['GEOID']], fips=c['GEOID'], name=c['NAME']) for c, _ in counties],
}

# ── THE CHECKS, made on what the files will say (the rounded numbers), not on what was meant ──
def back(polys):
    """the files' [polygon, ...] read back into a shape, with every rule about rings checked on the way"""
    out = []
    for poly in polys:
        for k, pts in enumerate(poly):
            assert len(pts) >= 3 and pts[0] != pts[-1], 'a ring is too short or says its first point twice'
            assert all(v == r2(v) for p in pts for v in p), 'a coordinate is not rounded'
            assert all(X0 <= x <= X1 and Z0 <= z <= Z1 for x, z in pts), 'a point is off the map'
            assert (shoelace(pts) > 0) == (k == 0), 'a ring runs the wrong way round'
            assert abs(shoelace(pts)) > 1e-6, 'a ring is a sliver with no area'
        out.append(Polygon(poly[0], poly[1:]))
        assert out[-1].is_valid, 'a polygon crosses itself'
    return shapely.union_all(out)


W = back(land_json['wa'])
N = {st: back(p) for st, p in land_json['neighbours'].items()}
L = back([[land_json['waBoundary']]])
D = {d['id']: back(d['poly']) for d in districts_json['districts']}
C = {c['fips']: back(c['poly']) for c in counties_json['counties']}
names = [c['name'] for c in counties_json['counties']]
assert len(C) == 39 and names == sorted(names) and sorted(D) == list(range(1, 11))

# the districts, and the counties, add up to the land exactly
diff_d = shapely.union_all(list(D.values())).symmetric_difference(W).area
diff_c = shapely.union_all(list(C.values())).symmetric_difference(W).area
assert diff_d < 0.05 and diff_c < 0.05, 'the districts or the counties do not add up to the land'
land_km2, legal_km2 = true_area(W), true_area(L)
assert 174000 < land_km2 < 178500 and 184000 < legal_km2 < 185400      # (the Census: 184,668 km2 inside the legal line)
assert abs(sum(d['area'] for d in districts_json['districts']) - land_km2) < 1
assert abs(sum(c['area'] for c in counties_json['counties']) - land_km2) < 3

# nothing lies on top of anything else; the land is inside the legal line and no neighbour is
pairs = [(W, N['OR']), (W, N['ID']), (W, N['BC']), (N['ID'], N['BC']), (N['ID'], N['OR']),
         (L, N['BC']), (L, N['OR']), (L, N['ID'])]
overlap = sum(a.intersection(b).area for a, b in pairs)
assert overlap < 1e-6 and W.difference(L).area < 1e-6, 'the land, its neighbours and the legal line overlap'

# B.C. meets Washington and Idaho all along the land border, on the very same sides (so: no gap, no overlap)
north = [tuple(s) for s in sides(N['BC']) & (sides(W) | sides(N['ID']))]
north_km = sum(math.dist(a, b) for a, b in north)
reach = (X1 - blaine[0]) + (pr_e[0] - pr_w[0])           # Blaine to the rectangle's edge, and Point Roberts' width
assert abs(sum(abs(a[0] - b[0]) for a, b in north) - reach) < 0.05, 'B.C. does not meet the land border all along'

# label points inside their shapes; known places in their districts; Point Roberts ours
entries = districts_json['districts'] + counties_json['counties']
assert all(g.contains(Point(e['c'])) for e, g in zip(entries, list(D.values()) + list(C.values())))
found = {name: next((n for n, g in D.items() if g.contains(Point(to_map(lon, lat)))), None)
         for name, lat, lon, _ in PLACES}
wrong = [f'{name}: district {found[name]}, not {n}' for name, _, _, n in PLACES if found[name] != n]
assert not wrong, wrong
assert W.contains(Point(to_map(*ROBERTS))) and D[2].contains(Point(to_map(*ROBERTS))), 'Point Roberts is not ours'

for name, data in (('land', land_json), ('districts', districts_json), ('counties', counties_json)):
    text = json.dumps(data, separators=(',', ':'), ensure_ascii=False)
    (HERE / f'{name}.json').write_text(text, encoding='utf-8')

# ── what was made ──
count = lambda polys: sum(len(r) for poly in polys for r in poly)
kb = lambda name: f'{(HERE / f"{name}.json").stat().st_size / 1024:.0f} KB'
print(f'jigsaw: {len(pieces)} pieces of land ({folded} slivers folded) + {len(bc)} of B.C. + {len(sea)} of sea; '
      f'{before} corners before the simplification, {int(shapely.get_num_coordinates(jig).sum())} after')
print(f'land.json {kb("land")}: Washington {len(land_json["wa"])} polygons, {count(land_json["wa"])} points '
      f'({len(islets)} islets under {ISLET} km2 dropped); legal line {len(land_json["waBoundary"])} points; '
      + ', '.join(f'{st} {len(p)} polygons {count(p)} points' for st, p in land_json['neighbours'].items())
      + f' ({dropped["OR"]} islets of Oregon\'s and {dropped["BC"]} of B.C.\'s dropped)')
for name, data, key in (('districts', districts_json, 'districts'), ('counties', counties_json, 'counties')):
    print(f'{name}.json {kb(name)}: {len(data[key])} {key}, {sum(len(e["poly"]) for e in data[key])} polygons, '
          f'{sum(count(e["poly"]) for e in data[key])} points')
print(f'checks: districts against land {diff_d:.6f} km2, counties against land {diff_c:.6f} km2; '
      f'land {land_km2:,.1f} km2 true ({W.area:,.1f} as drawn); inside the legal line {legal_km2:,.1f} km2; '
      f'overlaps {overlap:.2e} km2; border shared with B.C. {north_km:.2f} km in {len(north)} sides; '
      f'{len(PLACES)} places in their districts')
