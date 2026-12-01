# THE MAIN HIGHWAYS, each as clean single lines: makes roads.json beside this file.
#
# 44 roads of Washington: the three great interstates (rank 1: I-5, I-90, I-82), the other interstates, the US
# highways and the North Cascades Highway (rank 2), and the state routes that tie the towns together (rank 3); and two
# roads that only pass near, for the margins of the map: I-84 down the Oregon side of the Gorge (rank 1) and US-95 up
# the Idaho side of the line (rank 2). Everything is in the map's own km (proj.py): [x, z] pairs, two decimals.
#
# A road is drawn ONCE:
#   - one line where the source draws a divided highway as two carriageways (we keep one of the two, a few metres
#     off the true middle and at most 0.4 km off it where the carriageways part company in the mountains; never both);
#   - where two roads run together (US-12 on I-5, US-97 on I-82 and I-90, US-2 with US-395 through Spokane ...) only
#     the higher road has the stretch and the other road's line breaks there. Higher means: the lower rank number,
#     then interstate over US over state, then the lower road number. A shared stretch under half a km in the
#     middle of a road (a jog of a block through a town) is left to both: it is a crossing, not a break;
#   - a ferry crossing is not road: SR-20, SR-21, SR-104 and SR-525 each stop at the landing and start again.
# A line that ends at another road ends exactly on a point of that road's line.
#
# In roads.json a road is { ref, kind ('interstate' | 'us' | 'state'), rank (1 | 2 | 3), name (three roads only),
# len (true km on the ground of its own lines inside Washington, measured along TIGER's points before the lines were
# thinned: what another road carries is not counted), lines (inside Washington: as few pieces as can be, each a run
# of points in order along the road) and, for a road that carries on outside the state, beyond (the same route on to
# the edge of the map's rectangle: each piece starts at its Washington end, and the piece nearest Washington comes
# first) }. lines is [] (and len 0) for the two roads that only pass near, I-84 and US-95: they have beyond alone.
# Even-numbered roads run west to east and odd ones south to north, both the lines and the points in them.
# No two neighbouring points are more than 4 km apart. The roads come sorted by rank, then by ref (I before SR before
# US, then by number).
#
# Sources, both public domain:
#   U.S. Census Bureau, TIGER/Line 2023, primary and secondary roads of Washington: true to within metres, and all
#     that is used inside the state.
#     https://www2.census.gov/geo/tiger/TIGER2023/PRISECROADS/tl_2023_53_prisecroads.zip
#   Natural Earth, 1:10m roads, the North America supplement, version 4.1.0 (2018): one line a road already, and
#     within a few tens of metres of TIGER nearly everywhere the two can be compared (it is older: where a road has
#     been rebuilt it has the old one). Used only for "beyond" (Oregon, Idaho, B.C.).
#     https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_roads_north_america.zip
#   (U.S. Census Bureau, cartographic boundary file 2023, states, 1:500,000: only to check that no road leaves
#     Washington's land except on a bridge, and to draw the check pictures.
#     https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip)
#   and two files of this folder, made before this one: water.json (water.py) and land.json (shapes.py), the water
#   and the land as the page draws them (step 9).
#
# What TIGER gives, and what has to be done about it. The file is 3,004 named chains of points. A stretch of road is
# there once for EACH name it goes by ('I- 90', 'US Hwy 97', 'State Rte 2' for US-2, 'Sunset Hwy'), with the very
# same points every time; a divided highway is there as two chains, one a carriageway; a chain ends where its road
# changes name, and often a few metres short of the next (the little links at junctions are classed lower and left
# out); and here and there a stretch is not under its number at all (SR-14 for 61 km between White Salmon and
# Maryhill is only 'Lewis and Clark Hwy', SR-26 comes and goes west of Colfax, the Hood Canal Bridge is only
# 'Hood Canal Floating Brg').
#
# How:
#   1  every point is laid flat with proj.to_map; points that TIGER gives the same degrees are one vertex, so the
#      chains make a network of vertices and straight segments, each segment knowing the names it goes by
#   2  a road's NETWORK is every segment named with its number, then mended: a loose end within 0.4 km of another
#      piece of the same road is joined to it straight (a JUMP), and a loose end with a way through TIGER's other
#      roads to another piece, hardly longer than the crow flies, gets that way (a BRIDGE: this is how SR-14 gets
#      the Lewis and Clark Highway). Scraps under 3 km joined to nothing are mislabelled and dropped. Three things
#      are told to it by hand (EXTRA, MEND and LAST below)
#   3  SHARED stretches go: a road loses every segment that a higher road's network also has (both carriageways)
#   4  each connected piece left becomes ONE LINE: its two far ends are found (measuring as if strands within 0.6 km
#      of each other were one road, so that two carriageways count as one however TIGER joins them), and the line is
#      the shortest way between them along the segments. The other carriageway, stubs and spurs are simply not on
#      it. A piece that runs beside a line already kept (a second carriageway joined to nothing) is dropped
#   5  each line is thinned (0.15 km), rounded to the 10 m the file keeps, and given a point at least every 4 km
#   6  BEYOND is Natural Earth's line for the same number, cut to the rectangle and started on our Washington end
#   7  a line's end within 0.5 km of another road is TIED onto it: carried straight across if it stops short; cut
#      back if it had crossed the other road already or ran on beside it (the long merging lanes of a junction)
#   8  where a line runs on along the state line itself it ends where it first meets it (US-2 in Newport)
#   9  OFF THE WATER: roads, lakes, rivers and the land were each thinned on their own (0.1-0.15 km), so a road
#      along a shore often lies a little out on the water as the page draws it (water.json's lakes, river areas
#      and arms of the sea, and the sea round land.json's land): up to 0.16 km, for kilometres. Every stretch of a
#      line on the water that keeps to one bank (the bank between where it goes onto the water and where it comes off
#      is no more than twice as long as the stretch) and is never more than SHORE km out is laid along that bank,
#      PUSH km inland, a point every 0.15 km; a stretch that goes from one bank to the other is a bridge, and stays.
#      A stretch with a point another road's line ends on stays where it is.
#  10  everything is checked (the last part), and the script stops rather than write a wrong file
#
# Left out because it could not be made cleanly: none of the roads asked for. Not asked for and not here: spurs,
# business loops and alternates (SR-20 Spur to Anacortes, US-97 Alt, SR-105's leg to Westport), and the last 6 km into
# Neah Bay past the end of SR-112, which TIGER has not got as a main road.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 roads.py      (needs numpy, scipy, shapely 2 and pyshp;
#       WA_CACHE says where downloads are kept; WA_DEBUG, if set, is a folder that gets check pictures)
import collections
import json
import math
import os
import pathlib
import re

import numpy as np
import shapefile
import shapely
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import LineString, MultiLineString, Point, box, shape
from shapely.ops import nearest_points, substring

from fetch import fetch, unzip
from proj import LAT0, X0, X1, Z0, Z1, r2, to_lonlat, to_map

TIGER = 'https://www2.census.gov/geo/tiger/TIGER2023/PRISECROADS/tl_2023_53_prisecroads.zip'
EARTH = 'https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_roads_north_america.zip'
STATES = 'https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip'

MADE = '2026-12-01'
SOURCE = ('Roads: U.S. Census Bureau, TIGER/Line 2023, primary and secondary roads (Washington). '
          'Beyond the state line: Natural Earth, 1:10m roads, North America supplement, version 4.1.0 (2018).')
HERE = pathlib.Path(__file__).resolve().parent

TOL = 0.15        # km: how far thinning may move a line
STEP = 4.0        # km: no two neighbouring points of a line are further apart than this
JUMP = 0.4        # km: a loose end this near another piece of its road is joined to it straight
WELD = 0.15       # km: when looking for a way round a gap, a loose end of ANY road reaches this far to the next road
BRIDGE = 70.0     # km: the longest gap filled along TIGER's other roads (SR-14 needs 61.6)
DETOUR = 1.3      # a bridge is at most this many times the crow's flight (+ 0.3 km): the road itself, not a way round
STRAY = 3.0       # km: a piece of a road's network shorter than this and joined to nothing is a mislabelled scrap
CROSSING = 0.5    # km: a shared stretch shorter than this, with the road going on at both its ends, is not a break
SIDE = 0.6        # km: strands of one road this near each other are the two sides of the same road
SHORT = 1.0       # km: a line shorter than this is a leftover at a junction and is dropped
SNAP = 0.5        # km: a line's end this near another road's line is tied onto it
SHORE = 0.2       # km: a stretch on the water no further out than this, keeping to one bank, is laid along it (9)
PUSH = 0.03       # km: ... this far inland
AT_LINE = {'US-2': 'ID'}                                # a road that ends where it first meets this state's line (8)
APART, ALONG = 0.2, 2.0   # km: no two lines may run within APART of each other for more than ALONG

# ref: (rank, well-known name). The kind is in the ref's letters.
ROADS = {'I-5': (1, None), 'I-82': (1, None), 'I-84': (1, None), 'I-90': (1, None),
         'I-182': (2, None), 'I-205': (2, None), 'I-405': (2, None), 'SR-20': (2, 'North Cascades Highway'),
         'US-2': (2, None), 'US-12': (2, None), 'US-95': (2, None), 'US-97': (2, None), 'US-101': (2, None),
         'US-195': (2, None), 'US-395': (2, None), 'US-730': (3, None)}
ROADS.update({f'SR-{n}': (3, None) for n in (3, 4, 6, 7, 8, 9, 14, 16, 17, 18, 21, 24, 25, 26, 27, 28, 104, 105, 109,
                                             112, 127, 153, 155, 174, 240, 261, 270, 410, 525, 542)})
ROADS['SR-14'] = (3, 'Lewis and Clark Highway')
ROADS['SR-542'] = (3, 'Mount Baker Highway')
OUTSIDE = ('I-84', 'US-95')                             # not in Washington at all: only "beyond"
KIND = {'I': 'interstate', 'US': 'us', 'SR': 'state'}


def number(ref):
    return int(ref.split('-')[1])


def order(ref):                                         # which road keeps a shared stretch: the first by this
    return ROADS[ref][0], ('I', 'US', 'SR').index(ref.split('-')[0]), number(ref)


def by_ref(ref):                                        # the file's order: rank, then I before SR before US, by number
    return ROADS[ref][0], ref.split('-')[0], number(ref)


INSIDE = sorted((r for r in ROADS if r not in OUTSIDE), key=order)
REF = {number(r): r for r in INSIDE}                    # Washington numbers each road once: 'State Rte 2' IS US-2

# TOLD BY HAND, three things that TIGER's names cannot tell:
# chains that are part of a road but never carry its number: ref -> {TIGER's LINEARID: the name it has there}
EXTRA = {'SR-25': {'1106088117275': 'Little Sheep Creek Rd'},       # its last 11.8 km, Northport to the border
         'US-2': {'110542836956': 'State Rte 41'}}                  # 0.7 km down the state line itself in Newport
# a stretch TIGER leaves out altogether, joined straight: ref -> [(lat, lon of one loose end, lat, lon of the other)]
MEND = {'US-395': [(46.2713, -119.0891, 46.2777, -119.0909)]}       # 0.7 km in Pasco, north of I-182
# an end that has to be said: in Newport US-2 goes north, a block east and back south down the state line, all within
# 0.4 km, and the search for a line's far ends (step 4) would take that for the two sides of one road
LAST = {'US-2': (48.1778, -117.0396)}

# BEYOND: Natural Earth's records ("uident") that carry each road on outside Washington, chain by chain. A stretch
# shared by two numbers is under one of them only in Natural Earth too, so nothing is drawn twice there either.
BEYOND = {'I-5': [[38836]],                             # the Columbia, Portland, the map's south edge
          'I-82': [[38837]],                            # the Columbia to I-84
          'I-84': [[38838]],                            # Portland, the Gorge, Pendleton, the south edge near La Grande
          'I-90': [[10415]],                            # Coeur d'Alene and the east edge
          'I-205': [[38834]],                           # round the east of Portland to I-5 (it dips off the map)
          'US-2': [[10378]],                            # Oldtown, Priest River, the east edge
          'US-12': [[10402, 10376]],                    # Lewiston and up the Clearwater
          'US-95': [[10406, 10397, 10407, 10398, 10408, 10399], [10394]],   # Lewiston north; and Spalding south-east
          'US-97': [[38815], [3173]],                   # Biggs Junction south; Osoyoos north (B.C. Highway 97)
          'US-101': [[38792, 38801, 38802, 38794]],     # the Astoria bridge, Seaside, down the coast to the south edge
          'US-195': [[10377]],                          # its last 300 m, onto US-95
          'US-395': [[38810, 38768], [38809]],          # Umatilla to Stanfield; Pendleton south (I-84 between)
          'US-730': [[38812], [38811]]}                 # the Oregon bank to Umatilla; on to I-84
OTHER_NUMBER = {38801: '26', 38802: '26'}               # Astoria to Cannon Beach Junction is US-101, filed under US-26
# a record that is ours for a part only: uident -> the two records of its chain whose ends on it mark the part off
BETWEEN = {38802: (38801, 38794)}                       # Seaside to Cannon Beach Junction (the rest of it IS US-26)

# what the checks are held against: (ref, place, lat, lon). The road's line passes within 1.5 km of each.
PASSES = [('I-5', 'Olympia', 47.035, -122.905), ('I-5', 'the Tacoma Dome', 47.237, -122.427),
          ('I-5', 'downtown Seattle', 47.606, -122.330), ('I-5', 'Everett', 47.975, -122.19),
          ('I-5', 'Bellingham', 48.75, -122.46), ('I-90', 'Snoqualmie Pass', 47.4245, -121.4138),
          ('I-90', 'Ellensburg', 46.975, -120.54), ('I-90', 'the Vantage bridge', 46.946, -119.987),
          ('I-90', 'Moses Lake', 47.10, -119.29), ('I-90', 'Spokane', 47.653, -117.42),
          ('I-82', 'Yakima', 46.60, -120.49), ('US-2', 'Stevens Pass', 47.7448, -121.0890),
          ('US-12', 'White Pass', 46.6387, -121.3915), ('SR-20', 'Washington Pass', 48.5246, -120.6494),
          ('SR-20', 'Sherman Pass', 48.606, -118.477), ('US-97', 'Blewett Pass', 47.335, -120.579),
          ('US-101', 'Port Angeles', 48.11, -123.43), ('US-101', 'Forks', 47.95, -124.385),
          ('US-101', 'Aberdeen', 46.975, -123.815)]
# (ref, place, lat, lon): one of the road's lines ENDS within 1 km of each
ENDS = [('I-5', 'the Columbia at Vancouver', 45.618, -122.675), ('I-5', 'the border at Blaine', 49.002, -122.757),
        ('I-90', 'Seattle', 47.59, -122.32), ('I-90', 'the Idaho line', 47.69, -117.04),
        ('I-82', 'I-90 at Ellensburg', 46.971, -120.52), ('I-82', 'the Columbia', 45.93, -119.33),
        ('US-2', 'I-5 at Everett', 47.98, -122.187), ('US-2', 'the Idaho line at Newport', 48.18, -117.04),
        ('US-97', 'the border at Oroville', 49.0, -119.46), ('SR-14', 'I-5 at Vancouver', 45.623, -122.672),
        ('SR-14', 'I-82 at Plymouth', 45.9455, -119.335)]
# the bridges over salt water and the Columbia's mouth, the only places a road may be more than 0.3 km off the
# land: (ref, name, lat, lon of its middle, km either side that it reaches)
BRIDGES = [('SR-16', 'the Tacoma Narrows Bridge', 47.2690, -122.5517, 1.0),
           ('SR-104', 'the Hood Canal Bridge', 47.8600, -122.6250, 1.4),
           ('US-101', 'the Astoria-Megler Bridge', 46.2390, -123.8720, 0.8)]

notes = collections.defaultdict(list)                   # road -> what was done to it that is worth saying


# ---------------------------------------------------------------------------------------------------------------
# 1  TIGER as a network
# ---------------------------------------------------------------------------------------------------------------
def refs_of(name):
    """the roads on our list that a TIGER name stands for: 'I- 5', 'N US Hwy 101', 'US Hwy 2/97', 'State Rte 2 E'
    (which is US-2), 'State Hwy 14'. Not 'US Hwy 97 Alt', 'State Rte 20 Spr', 'US Hwy 97A', 'I- 5 Expy'."""
    m = re.match(r'^(?:[NSEW]{1,2} )?(?:I- |US Hwy |State (?:Rte|Hwy|Rd) )(\d+)(?:/(\d+))?(?: [NSEW]{1,2})?$', name)
    return [REF[int(g)] for g in m.groups() if g and int(g) in REF] if m else []


def seg(a, b):
    return (a, b) if a < b else (b, a)


vertex = {}                                             # (lon, lat) -> the vertex's number
names_of = collections.defaultdict(set)                 # segment -> the names it goes by
named = collections.defaultdict(set)                    # road -> its segments
found = {}
for sr in shapefile.Reader(str(unzip(fetch(TIGER)) / 'tl_2023_53_prisecroads.shp')).iterShapeRecords():
    name, lid = sr.record['FULLNAME'], sr.record['LINEARID']
    chain = [vertex.setdefault(tuple(p), len(vertex)) for p in sr.shape.points]
    segs = {seg(a, b) for a, b in zip(chain, chain[1:]) if a != b}
    for s in segs:
        names_of[s].add(name)
    for ref in set(refs_of(name)) | {r for r, ids in EXTRA.items() if lid in ids}:
        named[ref] |= segs
    found[lid] = name
for ref, ids in EXTRA.items():
    assert all(found.get(i) == nm for i, nm in ids.items()), f'{ref}: an extra chain is not what it was'
LL = np.array(list(vertex))                             # the vertices in degrees, and laid flat (km)
XZ = np.column_stack(to_map(LL[:, 0], LL[:, 1]))
every = np.array(sorted(names_of))                      # every segment of every primary or secondary road
every_km = np.hypot(*(XZ[every[:, 0]] - XZ[every[:, 1]]).T)
index_of = {tuple(s): i for i, s in enumerate(every.tolist())}
assert every_km.max() < 5, 'a TIGER segment is over 5 km: the check on jumps between neighbours would mean nothing'


def km(s):
    return float(math.dist(XZ[s[0]], XZ[s[1]]))


def where(v):
    return '%.4f,%.4f' % (LL[v][1], LL[v][0])


def pieces(segs):
    """a set of segments as its connected pieces (lists of segments); which piece each vertex is in; and how many
    segments meet at each vertex"""
    nb = collections.defaultdict(list)
    for a, b in segs:
        nb[a].append(b)
        nb[b].append(a)
    of, out = {}, []
    for v in nb:
        if v in of:
            continue
        of[v], stack = len(out), [v]
        out.append([])
        while stack:
            u = stack.pop()
            for w in nb[u]:
                if w not in of:
                    of[w] = of[v]
                    stack.append(w)
    for s in segs:
        out[of[s[0]]].append(s)
    return out, of, {v: len(n) for v, n in nb.items()}


# the loose ends of the WHOLE network, each tied to the nearest vertex within WELD that its own road does not reach
# within four times that: the short links TIGER leaves out. Used only to find a way round a gap (step 2).
nb = collections.defaultdict(list)
for a, b in every.tolist():
    nb[a].append(b)
    nb[b].append(a)
all_tree, welds = cKDTree(XZ), []
for d in (v for v, n in nb.items() if len(n) == 1):
    near, stack = {d: 0.0}, [d]
    while stack:
        u = stack.pop()
        for w in nb[u]:
            reach = near[u] + km((u, w))
            if reach <= 4 * WELD and reach < near.get(w, 1e9):
                near[w] = reach
                stack.append(w)
    best = min(((km((d, i)), i) for i in all_tree.query_ball_point(XZ[d], WELD) if i not in near), default=None)
    if best:
        welds.append((d, best[1], best[0]))


# ---------------------------------------------------------------------------------------------------------------
# 2  each road's network: its named segments, mended
# ---------------------------------------------------------------------------------------------------------------
def network(ref):
    """{segment: km} for one road: every segment under its number, the jumps, the bridges; the scraps dropped"""
    net = {s: km(s) for s in named[ref]}
    _, of, meets = pieces(net)
    loose = [v for v, n in meets.items() if n == 1]
    for la, lo, lb, lob in MEND.get(ref, []):           # a stretch TIGER has not got at all
        a, b = (min(loose, key=lambda v: math.dist(XZ[v], to_map(lon, lat))) for lat, lon in ((la, lo), (lb, lob)))
        assert math.dist(XZ[a], to_map(lo, la)) < 0.05 and math.dist(XZ[b], to_map(lob, lb)) < 0.05 and of[a] != of[b]
        net[seg(a, b)] = km((a, b))
        notes[ref].append(f'mended {km((a, b)):.2f} km that TIGER leaves out at {where(a)}')
    verts = np.array(sorted(of))
    piece = np.array([of[v] for v in verts])
    tree = cKDTree(XZ[verts])
    jumps = []
    for d in loose:                                     # JUMPS: straight to the nearest vertex of another piece
        near = [int(verts[i]) for i in tree.query_ball_point(XZ[d], JUMP) if piece[i] != of[d]]
        if near:
            t = min(near, key=lambda v: km((d, v)))
            net[seg(d, t)] = km((d, t))
            jumps.append(km((d, t)))
    if jumps and max(jumps) > 0.05:
        notes[ref].append(f'{len(jumps)} jumps, the longest {max(jumps):.2f} km')
    _, of, _ = pieces(net)                              # BRIDGES: only between pieces the jumps have not joined
    piece = np.array([of[v] for v in verts])
    rest = np.ones(len(every), bool)                    # the way goes along TIGER's OTHER roads (and the welds)
    rest[[index_of[s] for s in named[ref]]] = False
    a = np.r_[every[rest, 0], [w[0] for w in welds]]
    b = np.r_[every[rest, 1], [w[1] for w in welds]]
    w = np.r_[every_km[rest], [w[2] for w in welds]]
    others = csr_matrix((np.r_[w, w], (np.r_[a, b], np.r_[b, a])), shape=(len(XZ), len(XZ)))
    bridges, under = [], collections.Counter()
    for d in loose:
        way, back = dijkstra(others, indices=d, limit=BRIDGE, return_predecessors=True)
        crow = np.hypot(*(XZ[verts] - XZ[d]).T)
        ok = (piece != of[d]) & (crow > JUMP) & (way[verts] <= DETOUR * crow + 0.3)
        if not ok.any():
            continue
        t = int(verts[ok][np.argmin(way[verts][ok])])
        path = [t]
        while path[-1] != d:
            path.append(int(back[path[-1]]))
        new = [seg(u, v) for u, v in zip(path, path[1:]) if seg(u, v) not in net]
        if new:
            bridges.append(sum(km(s) for s in new))
            for s in new:
                for nm in names_of.get(s, ['(a short link)']):
                    under[nm] += km(s)
        net.update({s: km(s) for s in new})
    if bridges:
        notes[ref].append(f'{len(bridges)} bridges, {sum(bridges):.1f} km in all, the longest {max(bridges):.1f}, '
                          'along ' + ', '.join(nm for nm, _ in under.most_common(3)))
    whole, _, _ = pieces(net)
    for p in whole:
        if sum(net[s] for s in p) < STRAY:
            notes[ref].append(f'a scrap of {sum(net[s] for s in p):.2f} km dropped at {where(p[0][0])}')
            for s in p:
                del net[s]
    return net


nets = {ref: network(ref) for ref in INSIDE}


# ---------------------------------------------------------------------------------------------------------------
# 3 and 4  shared stretches go to the higher road; each piece left becomes one line
# ---------------------------------------------------------------------------------------------------------------
def one_line(segs, net, last=None):
    """the vertices, in order, of the one line through a connected piece: from far end to far end (`last`, if
    given and a vertex of the piece, is one of the two)"""
    verts = sorted({v for s in segs for v in s})
    at = {v: i for i, v in enumerate(verts)}
    n = len(verts)
    a, b = np.array([at[s[0]] for s in segs]), np.array([at[s[1]] for s in segs])
    w = np.array([net[s] for s in segs])
    real = csr_matrix((np.r_[w, w], (np.r_[a, b], np.r_[b, a])), shape=(n, n))
    # the far ends are found on a THICK copy of the piece, in which any two vertices within SIDE are joined straight:
    # the two carriageways of a divided road are then one road, however they are (or are not) joined in TIGER
    pairs = cKDTree(XZ[verts]).query_pairs(SIDE, output_type='ndarray')
    link = np.hypot(*(XZ[verts][pairs[:, 0]] - XZ[verts][pairs[:, 1]]).T)
    long_ = ~np.isin(np.maximum(a, b) * n + np.minimum(a, b), pairs[:, 1] * n + pairs[:, 0])   # segments over SIDE
    ta, tb, tw = np.r_[pairs[:, 0], a[long_]], np.r_[pairs[:, 1], b[long_]], np.r_[link, w[long_]]
    thick = csr_matrix((np.r_[tw, tw], (np.r_[ta, tb], np.r_[tb, ta])), shape=(n, n))
    one = int(np.argmax(dijkstra(thick, indices=0)))    # as far as can be from anywhere is one end ...
    if last is not None and np.hypot(*(XZ[verts] - last).T).min() < 0.05:
        one = int(np.argmin(np.hypot(*(XZ[verts] - last).T)))       # (... unless it has been said)
    two = int(np.argmax(dijkstra(thick, indices=one)))  # ... and as far as can be from that is the other
    _, back = dijkstra(real, indices=one, return_predecessors=True)
    path = [two]
    while path[-1] != one:
        path.append(int(back[path[-1]]))
    return [verts[i] for i in path]


raw, valid = {}, set()                                  # road -> its lines (lists of vertices); what higher roads hold
for ref in INSIDE:
    net = nets[ref]
    shared = set(net) & valid
    own = set(net) - shared
    touched = {v for s in own for v in s}
    for run in pieces(shared)[0]:                       # a short shared stretch the road goes on from at both ends
        if sum(net[s] for s in run) < CROSSING and len({v for s in run for v in s} & touched) >= 2:
            own |= set(run)
            notes[ref].append(f'keeps {sum(net[s] for s in run):.2f} km it shares at {where(run[0][0])} (a crossing)')
    valid |= set(net)
    raw[ref], kept = [], []
    for p in sorted(pieces(own)[0], key=lambda p: -sum(net[s] for s in p)):
        path = one_line(p, net, np.array(to_map(*LAST[ref][::-1])) if ref in LAST else None)
        line = LineString(XZ[path])
        if line.length < SHORT:
            if line.length >= 0.3:
                notes[ref].append(f'a leftover of {line.length:.2f} km dropped at {where(path[0])}')
            continue
        beside = line.intersection(shapely.union_all(kept).buffer(SIDE)).length if kept else 0.0
        if beside > 0.6 * line.length:                  # the other carriageway, joined to nothing
            notes[ref].append(f'{line.length:.1f} km dropped at {where(path[0])}, the other side of a kept line')
            continue
        assert beside < ALONG, f'{ref}: a piece runs {beside:.1f} km beside another of its own'
        aside = shapely.union_all([LineString(XZ[list(s)]) for s in p]).difference(line.buffer(1.0))
        for g in shapely.get_parts(shapely.line_merge(aside)):      # a branch well away from the line: say so
            if g.length > 2:
                notes[ref].append(f'a branch of {g.length:.1f} km left at '
                                  + '%.4f,%.4f' % to_lonlat(*g.coords[0])[::-1])
        assert max(km(s) for s in zip(path, path[1:])) < 5, f'{ref}: a jump over 5 km in a line'
        raw[ref].append(path)
        kept.append(line)


# ---------------------------------------------------------------------------------------------------------------
# 5  thinned, rounded, a point at least every STEP km; lines and their points in the road's own direction
# ---------------------------------------------------------------------------------------------------------------
def tidy(points):
    """a run of (x, z) as the file keeps it: thinned by TOL, on the 10 m grid, no step over STEP"""
    line = LineString(points).simplify(TOL, preserve_topology=True)
    out = []
    for x, z in line.coords:
        p = (r2(x), r2(z))
        if not out or p != out[-1]:
            if out and math.dist(out[-1], p) > STEP:    # a long straight: points put in along it
                n = math.ceil(math.dist(out[-1], p) / STEP)
                q = out[-1]
                out += [(r2(q[0] + (p[0] - q[0]) * k / n), r2(q[1] + (p[1] - q[1]) * k / n)) for k in range(1, n)]
            out.append(p)
    return out


def forwards(ref, pts):
    """even numbers run west to east, odd ones south to north"""
    if number(ref) % 2 == 0:
        return pts if pts[0][0] <= pts[-1][0] else pts[::-1]
    return pts if pts[0][1] >= pts[-1][1] else pts[::-1]


def length(pts):
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


lines, true = {ref: [] for ref in ROADS}, {ref: [] for ref in ROADS}    # true: each line's TIGER points, unthinned
for ref in INSIDE:
    made = sorted(((forwards(ref, tidy(XZ[path])), LineString(XZ[path])) for path in raw[ref]),
                  key=(lambda m: m[0][0][0]) if number(ref) % 2 == 0 else (lambda m: -m[0][0][1]))
    lines[ref], true[ref] = [m[0] for m in made], [m[1] for m in made]


# ---------------------------------------------------------------------------------------------------------------
# 6  beyond: Natural Earth's line of the same number, to the edge of the rectangle
# ---------------------------------------------------------------------------------------------------------------
want = {u: ref for ref, chains in BEYOND.items() for chain in chains for u in chain}
earth = collections.defaultdict(list)                   # uident -> its parts, laid flat
reader = shapefile.Reader(str(unzip(fetch(EARTH)) / 'ne_10m_roads_north_america.shp'), encoding='utf-8',
                          encodingErrors='replace')
fields = [f[0] for f in reader.fields[1:]]
for k, rec in enumerate(reader.iterRecords()):
    rec = dict(zip(fields, rec))
    if rec['uident'] in want:
        assert rec['state'] != 'Washington' and rec['number'] == OTHER_NUMBER.get(rec['uident'],
                                                                                str(number(want[rec['uident']])))
        sh = reader.shape(k)
        ends = list(sh.parts) + [len(sh.points)]
        earth[rec['uident']] += [LineString([to_map(*p) for p in sh.points[i:j]]) for i, j in zip(ends, ends[1:])
                                 if j - i > 1]
assert set(earth) == set(want), 'Natural Earth has lost a record'
for u, marks in BETWEEN.items():                        # only the part of u between the ends of two other records
    (g,) = earth[u]
    at = []
    for (o,) in (earth[m] for m in marks):
        end = min((Point(c) for c in (o.coords[0], o.coords[-1])), key=g.distance)
        assert g.distance(end) < 0.01, 'two Natural Earth records no longer meet'
        at.append(g.project(end))
    earth[u] = [substring(g, min(at), max(at))]
frame = box(X0, Z0, X1, Z1)
state = {}                                              # Washington, Oregon and Idaho, laid flat
for sr in shapefile.Reader(str(unzip(fetch(STATES)) / 'cb_2023_us_state_500k.shp')).iterShapeRecords():
    if sr.record['STUSPS'] in ('WA', 'OR', 'ID'):
        state[sr.record['STUSPS']] = shapely.transform(shape(sr.shape.__geo_interface__),
                                                       lambda c: np.column_stack(to_map(c[:, 0], c[:, 1])))
land = state['WA']

# 8  a line that runs on along the state line ends where it first meets it (in Newport US-2 goes north, a block east to
# the Idaho line and 0.7 km back down it, partly in Idaho)
for ref, st in AT_LINE.items():
    for l in lines[ref]:
        k = next((k for k, p in enumerate(l) if state[st].distance(Point(p)) <= 0.02), None)
        if k is not None and 0 < k < len(l) - 1 and length(l[k:]) < 2.0:
            notes[ref].append(f'{length(l[k:]):.2f} km along the {st} line cut off its end at ' + '%.4f,%.4f' % to_lonlat(*l[k])[::-1])
            del l[k + 1:]


def stitch(parts):
    """Natural Earth's parts of one chain put end to end as one run of points (they meet to within metres)"""
    parts = [list(g.coords) for g in parts if g.length > 0.2 and g.intersects(frame)]   # (a part of a few metres
    ends = [p for g in parts for p in (g[0], g[-1])]                                    # is a doubled corner)
    free = [k for k, p in enumerate(ends) if sum(math.dist(p, q) < 0.05 for q in ends) == 1]
    assert len(free) == 2, 'the parts of a chain do not make one line'
    run = parts.pop(free[0] // 2)
    run = run if free[0] % 2 == 0 else run[::-1]
    while parts:
        k = min(range(len(parts)), key=lambda k: min(math.dist(run[-1], parts[k][0]), math.dist(run[-1], parts[k][-1])))
        nxt = parts.pop(k)
        nxt = nxt if math.dist(run[-1], nxt[0]) <= math.dist(run[-1], nxt[-1]) else nxt[::-1]
        assert math.dist(run[-1], nxt[0]) < 0.05, 'a gap in a chain'
        run += nxt[1:]
    return LineString(run)


beyond = {ref: [] for ref in ROADS}
for ref, chains in BEYOND.items():
    home = [p for l in lines[ref] for p in (l[0], l[-1])]           # the ends of our own lines in Washington
    made = []
    for chain in chains:
        for g in shapely.get_parts(stitch([g for u in chain for g in earth[u]]).intersection(frame)):
            if g.length < 0.2:                          # a crumb where the road only touches the frame
                continue
            pts = [tuple(c) for c in g.coords]
            near = [min((math.dist(p, h) for h in home), default=land.distance(Point(p))) for p in (pts[0], pts[-1])]
            if near[1] < near[0]:                       # start at the Washington end
                pts, near = pts[::-1], near[::-1]
            if home and near[0] < 0.3:                  # ... exactly on the end of our own line
                pts[0] = min(home, key=lambda h: math.dist(h, pts[0]))
            made.append((near[0], [(min(max(x, X0), X1), min(max(z, Z0), Z1)) for x, z in tidy(pts)]))
    beyond[ref] = [l for _, l in sorted(made, key=lambda m: (round(m[0], 1), -length(m[1])))]   # nearest home first


# ---------------------------------------------------------------------------------------------------------------
# 7  line ends tied onto the road they meet
# ---------------------------------------------------------------------------------------------------------------
def everything(but=None):
    return [l for ref in ROADS if ref != but for l in lines[ref] + beyond[ref]]


def put_on(target, q):
    """the point of `target` (a list of points) nearest q, as a point OF it (put in if none was within 30 m)"""
    g = LineString(target)
    p = g.interpolate(g.project(Point(q)))
    near = min(target, key=lambda v: math.dist(v, (p.x, p.y)))
    if math.dist(near, (p.x, p.y)) <= 0.03:
        return near
    p = (r2(p.x), r2(p.y))
    k = min(range(len(target) - 1), key=lambda i: LineString(target[i:i + 2]).distance(Point(p)))
    target.insert(k + 1, p)
    return p


def tie(ref, l, end):
    """the end of line l (0 its first point, -1 its last) made to stop ON the road it meets. True if it was moved"""
    run = l[::-1] if end == 0 else list(l)              # as if the end were the last point
    if sum(run[-1] in (o[0], o[-1]) for o in lines[ref] + beyond[ref]) > 1:
        return False                                    # the road carries on from here in another of its own lines
    d, t = min(((LineString(o).distance(Point(run[-1])), o) for o in everything(but=ref)), key=lambda c: c[0])
    if d > SNAP:
        return False
    other = LineString(t)
    for b in (t[0], t[-1]):                             # the other road ENDS here, at the side of this one: it is
        if math.dist(b, run[-1]) > 0.03 and math.dist(b, run[-1]) - d < 1e-6 and \
                LineString(run).distance(Point(b)) < math.dist(b, run[-1]) - 0.02:       # the other that gets tied
            return False
    k = len(run) - 1                                    # the TAIL: back from the end for as long as the line keeps
    while k > 1 and other.distance(Point(run[k - 1])) <= 1.5 * SNAP and length(run[k - 1:]) < 3:    # near the other
        k -= 1
    tail = LineString(run[k - 1:])                      # (with the last point before it, well away from the other)
    place = [tail.project(Point(q)) for q in run[k - 1:]]           # how far along the tail each of its points is
    cross = min((tail.project(Point(c)) for g in shapely.get_parts(tail.intersection(other)) for c in g.coords),
                default=None)                           # where the tail first crosses the other road, if it does
    j = next((j for j in range(k, len(run)) if other.distance(Point(run[j])) <= APART), len(run) - 1)
    if cross is not None and cross < place[j - k + 1] - 1e-6:       # it crosses and runs on beside the other (a
        keep = run[:k - 1] + [q for q, at in zip(run[k - 1:], place) if at < cross - 1e-6]     # merging lane, the far
        p = put_on(t, tail.interpolate(cross).coords[0])            # side of a junction): cut at the crossing
    else:                                               # it stops short, or comes in beside the other: from its first
        keep = run[:j + 1]                              # point within APART of the other, straight across to it
        p = put_on(t, keep[-1])
        if math.dist(keep[-1], p) < 0.03 and len(keep) > 1:
            keep.pop()
    keep = [q for q in keep if q != p] + [p]
    if len(keep) < 2 or keep == run:
        return False
    if length(run) - length(keep) > 0.3:
        notes[ref].append(f'{length(run) - length(keep):.2f} km beside another road cut off its end at '
                          + '%.4f,%.4f' % to_lonlat(*run[-1])[::-1])
    l[:] = keep[::-1] if end == 0 else keep
    return True


tied = sum(tie(ref, l, end) for ref in sorted(ROADS, key=order) for l in lines[ref] + beyond[ref] for end in (0, -1))


# ---------------------------------------------------------------------------------------------------------------
# 9  off the water
# ---------------------------------------------------------------------------------------------------------------
def polygons_of(polys):
    return [shapely.Polygon(p[0], p[1:]) for p in polys]


water_json = json.loads((HERE / 'water.json').read_text(encoding='utf-8'))
land_json = json.loads((HERE / 'land.json').read_text(encoding='utf-8'))
dry_page = shapely.union_all([q for ps in [land_json['wa']] + list(land_json['neighbours'].values()) for q in polygons_of(ps)])
wet = shapely.union_all([box(X0, Z0, X1, Z1).difference(dry_page)]
                        + [q for rec in water_json['lakes'] + water_json['riverAreas'] for q in polygons_of(rec['poly'])])
bank = wet.boundary
shapely.prepare(wet)
bank_parts = list(shapely.get_parts(bank))
bank_tree = shapely.STRtree(bank_parts)


def on_water(l):
    """the stretches of a line out on the water, 0.1 km or longer: [(from, to) along it, km]"""
    g = LineString(l)
    out = []
    for piece in shapely.get_parts(shapely.line_merge(g.intersection(wet))):
        if piece.geom_type == 'LineString' and piece.length >= 0.1:
            out.append(tuple(sorted(g.project(Point(c)) for c in (piece.coords[0], piece.coords[-1]))))
    return out


def shore_between(p, q):
    """the bank from p to q (two points on it) the short way round, if both are on the same stretch of bank and that
    way is short; else None"""
    k = bank_tree.nearest(p)
    ring = bank_parts[k]
    if ring.distance(q) > 0.01 or ring.distance(p) > 0.01:
        return None
    a, b = sorted((ring.project(p), ring.project(q)))
    ways = [substring(ring, a, b)]
    if ring.is_closed:
        ways.append(shapely.line_merge(shapely.union_all([substring(ring, b, ring.length), substring(ring, 0, a)])))
    return min(ways, key=lambda w: w.length)


def ashore(l, pinned):
    """the line l with each stretch on the water that keeps to one bank, no further out than SHORE, laid along that
    bank PUSH km inland. Keeping to one bank: the bank from where it goes onto the water to where it comes off is
    no more than twice as long as the stretch (from one bank to the other is a bridge). Returns the km moved"""
    moved = 0.0
    for a, b in sorted(on_water(l), reverse=True):      # (from the far end, so that the places along it stay put)
        g = LineString(l)
        s = np.linspace(a, b, max(3, int(math.ceil((b - a) / 0.15)) + 1))
        pts = [g.interpolate(v) for v in s]
        side = shore_between(pts[0], pts[-1])
        if side is None or side.length > 2 * (b - a) + 0.1:
            continue
        near = [nearest_points(side, q)[0] for q in pts]
        if max(q.distance(n) for q, n in zip(pts, near)) > SHORE:
            continue
        cum = np.r_[0, np.cumsum([math.dist(p, q) for p, q in zip(l, l[1:])])]
        i, j = int(np.searchsorted(cum, a, 'right')), int(np.searchsorted(cum, b, 'left'))   # l[i:j] lie between a and b
        if any(p in pinned for p in l[i:j]):            # a junction on the stretch: leave it alone
            continue
        mid = []
        for q, n in zip(pts[1:-1], near[1:-1]):         # each point to the bank, and PUSH beyond it (away from the water)
            d = q.distance(n)
            if d < 1e-6:
                continue
            mid.append((r2(n.x + PUSH * (n.x - q.x) / d), r2(n.y + PUSH * (n.y - q.y) / d)))
        trial = l[:i] + mid + l[j:]
        trial = [p for k, p in enumerate(trial) if k == 0 or p != trial[k - 1]]
        if LineString(trial).is_simple and min(math.dist(p, q) for p, q in zip(trial, trial[1:])) >= 0.02:
            l[:] = trial
            moved += b - a
    return moved


pinned = {tuple(l[e]) for ref in ROADS for l in lines[ref] + beyond[ref] for e in (0, -1)}
water_before = sum(b - a for ref in INSIDE for l in lines[ref] for a, b in on_water(l))
ashore_km = {ref: sum(ashore(l, pinned) for l in lines[ref]) for ref in INSIDE}
water_after = sum(b - a for ref in INSIDE for l in lines[ref] for a, b in on_water(l))
for ref, k in ashore_km.items():
    if k > 0.3:
        notes[ref].append(f'{k:.1f} km laid off the water onto the bank')


# ---------------------------------------------------------------------------------------------------------------
# the file
# ---------------------------------------------------------------------------------------------------------------
def ground(points):
    """true length (km on the ground) of a run of (x, z): the map is true to scale only at its middle latitude, and
    draws each step's east-west part cos(47.27) / cos(latitude) times too long (3% too long at the 49th parallel,
    3% too short at the Columbia)"""
    xz = np.asarray(points, float)
    lat = np.radians(to_lonlat(0, (xz[1:, 1] + xz[:-1, 1]) / 2)[1])
    return float(np.hypot(np.diff(xz[:, 0]) * np.cos(lat) / math.cos(math.radians(LAT0)), np.diff(xz[:, 1])).sum())


def true_km(pts, source):
    """how long a line really is: along its unthinned TIGER points between its two ends (and out to an end tied on)"""
    a, b = sorted(source.project(Point(p)) for p in (pts[0], pts[-1]))
    along = substring(source, a, b)
    ends = [(p, source.interpolate(source.project(Point(p))).coords[0]) for p in (pts[0], pts[-1])]
    return ground(along.coords) + sum(ground(e) for e in ends)


roads, kms = [], {}                                     # kms: the true length of every line, Washington's and beyond
for ref in sorted(ROADS, key=by_ref):
    rank, name = ROADS[ref]
    road = {'ref': ref, 'kind': KIND[ref.split('-')[0]], 'rank': rank}
    if name:
        road['name'] = name
    kms[ref] = [true_km(l, t) for l, t in zip(lines[ref], true[ref])], [ground(l) for l in beyond[ref]]
    road['len'] = round(sum(kms[ref][0]), 1)
    road['lines'] = [[list(p) for p in l] for l in lines[ref]]
    if beyond[ref]:
        road['beyond'] = [[list(p) for p in l] for l in beyond[ref]]
    roads.append(road)


# ---------------------------------------------------------------------------------------------------------------
# 8  checks: the script stops here rather than write a wrong file
# ---------------------------------------------------------------------------------------------------------------
def here(lat, lon):
    return Point(to_map(lon, lat))


shapes = {ref: MultiLineString(lines[ref]) for ref in INSIDE}
report = []
assert [r['ref'] for r in roads] == sorted(ROADS, key=by_ref) and len(roads) == 46
for road in roads:                                      # the form of every line
    ref = road['ref']
    assert bool(road['lines']) != (ref in OUTSIDE), f'{ref}: lines where none should be, or none where some should'
    assert 0.95 * sum(length(l) for l in road['lines']) <= road['len'] <= 1.1 * sum(length(l) for l in road['lines'])
    for l in road['lines'] + road.get('beyond', []):
        assert len(l) >= 2 and all(a != b for a, b in zip(l, l[1:])), f'{ref}: a point said twice'
        assert all(v == r2(v) for p in l for v in p), f'{ref}: a coordinate is not rounded'
        assert all(X0 <= x <= X1 and Z0 <= z <= Z1 for x, z in l), f'{ref}: a point is off the map'
        assert LineString(l).is_simple, f'{ref}: a line crosses itself'
    for l in road.get('beyond', []):                    # a piece of beyond that starts by one of our ends starts ON it
        d = min((math.dist(l[0], p) for o in road['lines'] for p in (o[0], o[-1])), default=9)
        assert d == 0 or d > 0.3, f'{ref}: beyond starts {d:.2f} km off the end of its line'
steps = [math.dist(a, b) for r in roads for l in r['lines'] + r.get('beyond', []) for a, b in zip(l, l[1:])]
assert max(steps) <= STEP + 0.02 and min(steps) >= 0.02, 'two neighbouring points too far apart, or all but the same'
steps = max(steps)
for ref, place, lat, lon in PASSES:
    d = shapes[ref].distance(here(lat, lon))
    assert d <= 1.5, f'{ref} is {d:.2f} km from {place}'
    report.append(f'{ref} {place} {d:.2f}')
for ref, place, lat, lon in ENDS:
    d = min(math.dist(p, to_map(lon, lat)) for l in lines[ref] for p in (l[0], l[-1]))
    assert d <= 1.0, f'{ref} ends {d:.2f} km from {place}'
    report.append(f'{ref} ends at {place} {d:.2f}')
assert len(lines['I-5']) == 1 and 430 <= kms['I-5'][0][0] <= 460
assert len(lines['I-90']) == 1 and 460 <= kms['I-90'][0][0] <= 490
assert len(lines['I-82']) == 1 and len(lines['US-101']) == 1
river = max(state['OR'].distance(Point(p)) for l in lines['SR-14'] for p in l)
assert river < 6, 'SR-14 leaves the Columbia'

# no line more than 0.3 km outside Washington's land, except on the bridges over salt water
off, elsewhere = [], 0.0
for ref in INSIDE:
    for l in lines[ref]:
        g = LineString(l)
        for p in shapely.get_parts(shapely.line_interpolate_point(g, np.arange(0, g.length, 0.1))):    # every 100 m
            d = land.distance(p)
            on = [b for b in BRIDGES if b[0] == ref and p.distance(here(b[2], b[3])) <= b[4]]
            assert d <= 0.3 or on, f'{ref} is {d:.2f} km off the land at ' + '%.4f,%.4f' % to_lonlat(p.x, p.y)[::-1]
            if on:
                off.append((on[0][1], d))
            else:
                elsewhere = max(elsewhere, d)
off = {b: max(d for n, d in off if n == b) for b in {n for n, _ in off}}

# no two lines within APART of each other for more than ALONG (a stretch drawn twice, or a second carriageway)
flat = [(ref, LineString(l)) for ref in ROADS for l in lines[ref] + beyond[ref]]
tree = shapely.STRtree([g for _, g in flat])
worst = (0.0, '')
for i, (ref, g) in enumerate(flat):
    for j in tree.query(g, predicate='dwithin', distance=APART):
        if j > i:
            both = g.intersection(flat[j][1].buffer(APART))
            run = max((p.length for p in shapely.get_parts(shapely.line_merge(both))), default=0.0)
            worst = max(worst, (run, f'{ref} and {flat[j][0]}'))
    pts = shapely.get_coordinates(g.segmentize(0.2))    # ... nor a line with itself, more than 3 km further along
    far = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    pairs = cKDTree(pts).query_pairs(APART, output_type='ndarray')
    assert (np.abs(far[pairs[:, 0]] - far[pairs[:, 1]]) > 3).sum() < 10, f'{ref}: a line runs back beside itself'
assert worst[0] <= ALONG, f'{worst[1]} run together for {worst[0]:.2f} km'
assert water_after < water_before, 'laying the roads off the water did nothing'
assert all(state[st].intersection(LineString(l)).length < 0.05 for ref, st in AT_LINE.items() for l in lines[ref]), 'a road runs on in the next state'

# how many line ends rest on a point of another road's line
points_of = {ref: {p for l in lines[ref] + beyond[ref] for p in l} for ref in ROADS}
resting = sum(any(l[e] in points_of[o] for o in ROADS if o != ref)
              for ref in ROADS for l in lines[ref] + beyond[ref] for e in (0, -1))

text = json.dumps({'source': SOURCE, 'made': MADE, 'roads': roads}, separators=(',', ':'), ensure_ascii=False)
(HERE / 'roads.json').write_text(text, encoding='utf-8')

points = sum(len(l) for r in roads for l in r['lines'] + r.get('beyond', []))
for ref in sorted(notes, key=order):
    print(f'  {ref}: ' + '; '.join(notes[ref]))
print(f'roads.json {len(text.encode()) / 1024:.0f} KB: {len(roads)} roads, '
      f"{sum(len(r['lines']) for r in roads)} lines in Washington ({sum(r['len'] for r in roads):.0f} km), "
      f"{sum(len(r.get('beyond', [])) for r in roads)} beyond ({sum(sum(k[1]) for k in kms.values()):.0f} km), "
      f"{points} points ({sum(len(l) for r in roads for l in r['lines'])} in Washington); {tied} ends tied, "
      f'{resting} of the {2 * len(flat)} line ends rest on a point of another road')
print(f'on the water as the page draws it (stretches of 0.1 km or more, bridges included): {water_before:.1f} km before step 9, '
      f'{water_after:.1f} km after ({sum(ashore_km.values()):.1f} km laid onto the bank)')
for r in roads:                                         # (true km on the ground, every one)
    print(f"  {r['ref']:7} rank {r['rank']}  {r['len']:6.1f} km in {len(r['lines'])} "
          f"({', '.join('%.1f' % k for k in kms[r['ref']][0])})"
          + (f"  beyond {', '.join('%.1f' % k for k in kms[r['ref']][1])}" if 'beyond' in r else ''))
print('checks: within 1.5 km of ' + '; '.join(report))
print(f'  longest step {steps:.2f} km; SR-14 at most {river:.2f} km from Oregon; more than 0.3 km off the land only on '
      + ', '.join(f'{b} ({d:.2f} km)' for b, d in sorted(off.items())) + f' (elsewhere at most {elsewhere:.2f} km)'
      + f'; longest run of two lines within {APART} km of each other: {worst[0]:.2f} km ({worst[1]})')


# ---------------------------------------------------------------------------------------------------------------
# check pictures (only if WA_DEBUG names a folder)
# ---------------------------------------------------------------------------------------------------------------
if os.environ.get('WA_DEBUG'):
    from PIL import Image, ImageDraw
    INK = {1: (200, 30, 30), 2: (225, 120, 0), 3: (30, 90, 200)}

    def picture(name, x0, x1, z0, z1, scale, dots=False):
        """roads by rank over Washington's land (grey), beyond in dark grey; `scale` is pixels a km"""
        im = Image.new('RGB', (round((x1 - x0) * scale), round((z1 - z0) * scale)), (190, 215, 235))
        dr = ImageDraw.Draw(im)

        def px(p):
            return (p[0] - x0) * scale, (p[1] - z0) * scale
        for st, g in state.items():
            for poly in shapely.get_parts(g):
                dr.polygon([px(p) for p in poly.exterior.coords],
                           fill=(205, 205, 205) if st == 'WA' else (228, 228, 222))
        for r in sorted(roads, key=lambda r: -r['rank']):
            wide = {1: 4, 2: 2, 3: 1}[r['rank']] * (2 if scale > 4 else 1)
            for l in r.get('beyond', []):
                dr.line([px(p) for p in l], fill=(120, 120, 120), width=max(1, wide - 1))
            for l in r['lines']:
                dr.line([px(p) for p in l], fill=INK[r['rank']], width=wide, joint='curve')
            for l in r['lines'] + r.get('beyond', []):
                for p in (l if dots else (l[0], l[-1])):
                    x, y = px(p)
                    dr.ellipse((x - 2, y - 2, x + 2, y + 2), outline=(0, 0, 0))
        for r in sorted(roads, key=lambda r: -r['rank']):
            for l in r['lines'] + r.get('beyond', []):
                x, y = px(LineString(l).interpolate(0.5, normalized=True).coords[0])
                if length(l) * scale >= 60 and 0 <= x < im.width and 0 <= y < im.height:
                    edge = dr.textbbox((x, y), r['ref'])
                    dr.rectangle((edge[0] - 1, edge[1] - 1, edge[2] + 1, edge[3] + 1), fill=(255, 255, 255))
                    dr.text((x, y), r['ref'], fill=INK[r['rank']])
        im.save(pathlib.Path(os.environ['WA_DEBUG']) / name)

    picture('roads_all.png', X0, X1, Z0, Z1, 2)
    picture('roads_puget.png', -150, -40, -120, 20, 8)
    for name, lat, lon, half, scale in (('spokane', 47.66, -117.40, 12, 40), ('tricities', 46.22, -119.2, 22, 22),
                                        ('wenatchee', 47.5, -120.33, 18, 28), ('ellensburg', 46.98, -120.55, 9, 50),
                                        ('yakima', 46.58, -120.48, 12, 40), ('olympia', 47.02, -122.95, 12, 40),
                                        ('aberdeen', 46.975, -123.83, 9, 50), ('vancouver', 45.62, -122.6, 18, 28),
                                        ('okanogan', 48.4, -119.55, 14, 36), ('republic', 48.64, -118.72, 8, 60),
                                        ('coulee', 47.75, -119.15, 30, 16), ('pullman', 46.8, -117.25, 20, 24),
                                        ('bellingham', 48.82, -122.35, 16, 30), ('whidbey', 48.25, -122.65, 28, 18),
                                        ('lewiston', 46.43, -117.02, 9, 50), ('umatilla', 45.93, -119.3, 14, 36),
                                        ('newport', 48.18, -117.04, 3, 160), ('everett', 47.95, -122.2, 12, 40),
                                        ('tacoma', 47.24, -122.45, 12, 40), ('seattle', 47.6, -122.3, 8, 60)):
        x, z = to_map(lon, lat)
        picture(f'roads_{name}.png', x - half, x + half, z - half, z + half, scale, dots=True)
