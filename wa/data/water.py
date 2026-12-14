# THE FRESH WATER AND THE NAMES OF THE SALT WATER: makes water.json (lakes, wide rivers as areas, river centrelines,
# and label points for the sea). Everything is in the map's own km (proj.py): [x, z] pairs, two decimals.
#
# The file: { source, made,
#   lakes:      [{ name, kind: 'lake' | 'reservoir', area: true km2 (of the outline as written here),
#                  c: [x, z] (a point for a label, well inside), out: true (only if not in Washington), poly }],
#               biggest first. A lake the border or the map's edge cuts is given as far as that, and so is its area.
#               A lake is its open water only: the threads of river TIGER draws on into it (a creek 10-30 m wide,
#               up to 13 km away) are not the lake (see 3).
#   riverAreas: [{ name, poly }] the true shapes of the rivers where they are wide, the Columbia's first; then
#               [{ name, salt: true, poly }] the arms of the sea that land.json counts as land (see below). No water
#               is in two records: Franklin D. Roosevelt Lake is in lakes only, not in the Columbia's area too, and
#               where two rivers' areas meet the first written keeps the water.
#   rivers:     [{ name, rank: 1 | 2 | 3, into: a river or a lake of this file or one of its seas, or null for a
#                  river that leaves the map before its mouth (the Fraser), len: true km, line: [[x, z], ...] }] by
#               rank, then name. A line runs from the river's head, or from where it comes onto the map, to its
#               mouth; a tributary's last point is a corner of its parent's line. A river that runs into one of the
#               seas ends out on the sea as the page draws it (outside land.json's land, or on an arm of the sea).
#   seas:       [{ name, c: [x, z] }] }
# poly is [polygon, ...]; a polygon is [outer ring, hole, ...]; a ring is [[x, z], ...] and does not say its first
# point again at the end. An outer ring turns so that its shoelace sum of (x_i * z_next - x_next * z_i) / 2 is
# positive, a hole so that it is negative.
#
# Where it comes from:
#   - US Census TIGER/Line 2023 "area water", one file per county (www2.census.gov/geo/tiger/TIGER2023/AREAWATER):
#     every lake, reservoir, bay and wide river as an outline, split at county lines and often named differently on
#     the two sides (one bank's county says 'Columbia Riv', the other 'Franklin D Roosevelt Lk'), or not named at all.
#   - TIGER/Line 2023 "linear water" (.../LINEARWATER): the single-line streams. A county draws a river EITHER as a
#     line OR as an area, stretch by stretch, so a centreline has to be threaded through both.
#   - Natural Earth 10m rivers, lakes and land, version 5 (naturalearth.s3.amazonaws.com/10m_physical, public
#     domain), only for British Columbia, where the Census has nothing: generalised lines, good to a km or two. A
#     km or two is a canyon wall: so north of the border a river is laid along the valley floor of the guide
#     picture rasters.py makes (guide.<hash>.png, read through rasters.json; rasters.py reads nothing this script
#     writes, so it may run before or after), on the lowest way between the ends of Natural Earth's line.
#   - land.json (shapes.py): the land as the page draws it. The page's sea is what it does not cover, and the
#     arms of the sea written here; a river into the sea is carried on to that sea, and the arms are cut by it.
#   - Census cartographic boundaries 2023, states at 1:500,000 (.../GENZ2023/shp/cb_2023_us_state_500k.zip): the
#     land as land.json has it (shapes.py), "clipped to the shoreline". The page's sea is whatever that land does
#     not cover. But the Census's shoreline is not where salt water stops: it shuts every inlet where it narrows to
#     a nautical mile, so Budd, Eld and Totten Inlets, Oakland Bay, Dyes Inlet, Drayton Harbor and more are "land"
#     there, and it leaves the Columbia's estuary below Skamokawa out as sea. So salt and fresh are told apart here
#     by TIGER's own classes and names, and the land is used for one thing: the salt water it covers is written out
#     too (see 5), or the page would show Olympia at the head of a valley.
#
# How:
#   1. PIECES. Read every county's outlines, lay them flat, and sort each into salt (bays, sounds, the ocean),
#      river (named like one, or a named pool of one) or lake.
#   2. BODIES. Pieces that are really one water are joined: the same lake name touching, the two halves either side
#      of a county line down the middle of a reservoir, a bay with its lake, an unnamed piece with the neighbour it
#      shares most shore with.
#   3. LAKES are the lake bodies of 1.5 km2 or more in Washington (5 km2 or more elsewhere, flagged out), as open
#      water: each is shrunk by 40 m and grown back (what is narrower than 80 m goes: the creeks drawn on into it,
#      but not a narrows that joins two parts of the lake), and a piece left apart from the lake's main body goes
#      too unless it is 1 km2 or more, lies within 0.15 km of it (a pool split off by a causeway) or is joined on
#      by a narrows no longer than 0.6 km (open_water). Its area is measured on the outline as written.
#   4. CENTRELINES. For each river a cheapest path is found on a fine grid (20 m; 40 m for the two great rivers)
#      laid over the river's own lines and areas, from its head to its mouth. In open water the path is drawn to
#      the middle (cells far from shore are cheap); lakes on the way are part of the path; where the river's own
#      name gives out, the path may go by any other mapped water at a higher price, or jump a short gap (a dam, a
#      break in the drawing). North of the border the river's own line is the lowest way along the guide's valley
#      floor (valley_run). The path is then smoothed; a river into the sea is carried on through the salt water to
#      the page's sea (to_sea); the path is simplified, and a tributary's last point is made a corner of its
#      parent's line.
#   5. RIVER AREAS are the river bodies, with the small lakes their lines run through, kept only where the water is
#      wide (about 80 m or more) and cut off at the land's shoreline (the Columbia alone runs on to its bar). After
#      them in the same list, marked salt: true, come the ARMS OF THE SEA that the land file counts as land (120 m
#      wide or more), each under TIGER's name for it: they are water, and nothing else would draw them. They are
#      cut by land.json's own land, grown by 20 m, so that each runs a little out onto the page's sea and meets it.
#   6. SEAS are label points written here by hand and checked to lie on TIGER's salt water of that name.
#   7. CHECKS are run on the file before it is written; if one fails nothing is written and the script stops with
#      an error (exit status 1). 8. PICTURES of it go to WA_DEBUG.
# Outlines and lines are simplified to 0.1 km; narrow water more gently (see tidy), or its banks would cross.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 water.py      (WA_CACHE says where downloads are kept;
#       WA_DEBUG, if set, is a folder that gets check pictures of the layers). Two to three minutes.
import collections
import json
import math
import os
import re
import time

import numpy as np
import shapefile
import shapely
from affine import Affine
from rasterio import features
from scipy import ndimage, sparse
from scipy.sparse import csgraph
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.geometry.polygon import orient
from shapely.ops import polylabel, unary_union
from shapely.strtree import STRtree

from fetch import fetch, unzip
from proj import BBOX, CELL, LAT0, X0, X1, Z0, Z1, r2, to_lonlat, to_map

MADE = '2026-12-01'
SOURCE = ('Lakes, river areas and river lines: US Census Bureau, TIGER/Line Shapefiles 2023 (area and linear water). '
          'Rivers and lakes in British Columbia: Natural Earth 10m physical vectors, version 5 (public domain).')
TIGER = 'https://www2.census.gov/geo/tiger/TIGER2023/'
NE = 'https://naturalearth.s3.amazonaws.com/10m_physical/'
STATES = 'https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'water.json')
DEBUG = os.environ.get('WA_DEBUG')
ONLY = os.environ.get('WA_ONLY')                       # for trying things: only these rivers (a|b|c), and nothing is written

# the counties read (5-digit FIPS): all 39 of Washington, the Oregon counties along the Columbia (and Clackamas for
# the Willamette, Wallowa for the Snake), the Idaho counties along the border (and Idaho County for the Snake above
# the Salmon); and, for their outlines only (their lakes and bays: Tillamook, Netarts and Nehalem Bays are salt
# arms like Washington's), every other county of Oregon and Idaho that reaches into the map's rectangle. Union
# County, Oregon, also gives the Grande Ronde's line.
WA = ['53%03d' % n for n in range(1, 78, 2)]
OREGON = ['41007', '41009', '41051', '41027', '41065', '41055', '41021', '41049', '41059', '41005', '41063']
IDAHO = ['16017', '16055', '16009', '16057', '16069', '16049']
AREAS_ONLY = ['41057', '41067', '41071', '41061', '16021', '16061']    # Tillamook, Washington, Yamhill, Union; Boundary, Lewis
LINES_ONLY = ['41061']
# counties with a sea shore: only here is TIGER's "bay, estuary, sound" class (H2051) salt; inland it marks lake coves
SEA_COUNTIES = {'53009', '53031', '53027', '53049', '53069', '53073', '53057', '53061', '53033', '53053', '53067',
                '53045', '53035', '53029', '53055', '41007', '41057'}

TOL = 0.1                                              # km: how far simplifying may move a shore or a line
RECT = box(X0, Z0, X1, Z1)
ZB = to_map(0, 49.0)[1]                                # z of the 49th parallel (the Canadian border east of the Sound)
KLAT = to_map(0, LAT0 - 1)[1]                          # km per degree of latitude
t0 = time.time()


def say(*a):
    print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)


def pt(lat, lon):
    """(latitude, longitude), as places are written here -> (x, z)"""
    return to_map(lon, lat)


def ll(x, z):
    """(x, z) -> 'lat,lon' for the log"""
    lon, lat = to_lonlat(x, z)
    return f'{lat:.3f},{lon:.3f}'


def flat(g):
    """a shapely shape in degrees -> the same shape in map km"""
    return shapely.transform(g, lambda a: np.column_stack(to_map(a[:, 0], a[:, 1])))


def unstretch(a):
    """map km -> km on an equal-area map: the map stretches east-west by cos(LAT0)/cos(latitude), so each point's x
    is pulled back by that much. Areas measured after this are true km2."""
    lat = LAT0 - a[:, 1] / KLAT
    return np.column_stack((a[:, 0] * np.cos(np.radians(lat)) / math.cos(math.radians(LAT0)), a[:, 1]))


def true_km2(g):
    return 0.0 if g.is_empty else shapely.transform(g, unstretch).area


def true_km(xy):
    """true length (km) of a path given as an N x 2 array in map km: each step's east-west part is unstretched"""
    xy = np.asarray(xy, float)
    lat = LAT0 - 0.5 * (xy[1:, 1] + xy[:-1, 1]) / KLAT
    dx = np.diff(xy[:, 0]) * np.cos(np.radians(lat)) / math.cos(math.radians(LAT0))
    return float(np.hypot(dx, np.diff(xy[:, 1])).sum())


def in_bbox(b):
    """does a shapefile bounding box (degrees) touch the map's rectangle?"""
    return not (b[2] < BBOX[0] or b[0] > BBOX[2] or b[3] < BBOX[1] or b[1] > BBOX[3])


def polys(g):
    """the polygons of any shape, as a list"""
    if g is None or g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g]
    return [p for q in getattr(g, 'geoms', []) for p in polys(q)]


def lines_of(g):
    """the lines of any shape, as a list"""
    if g is None or g.is_empty:
        return []
    if g.geom_type == 'LineString':
        return [g]
    return [p for q in getattr(g, 'geoms', []) for p in lines_of(q)]


# ───────────────────────────── 1. PIECES ─────────────────────────────
# TIGER shortens words; the full words, for the names written out
WORDS = {'Lk': 'Lake', 'Lks': 'Lakes', 'Riv': 'River', 'Crk': 'Creek', 'Cnl': 'Canal', 'Chnnl': 'Channel',
         'Psge': 'Passage', 'Inlt': 'Inlet', 'Hbr': 'Harbor', 'Cv': 'Cove', 'Frk': 'Fork', 'Fk': 'Fork',
         'Res': 'Reservoir', 'Pd': 'Pond', 'Slu': 'Slough', 'Mtn': 'Mountain', 'Mt': 'Mount', 'Pt': 'Point',
         'St': 'Saint', 'Is': 'Island', 'N': 'North', 'S': 'South', 'E': 'East', 'W': 'West', 'Br': 'Branch',
         'Holw': 'Hollow', 'Cyn': 'Canyon', 'Snd': 'Sound', 'Spg': 'Spring', 'Spgs': 'Springs'}
# names better known another way than TIGER has them (and two it misspells)
NICE = {'Totem Inlt': 'Totten Inlet', 'Franklin D Roosevelt Lk': 'Franklin D. Roosevelt Lake', 'Ozette Lk': 'Lake Ozette', 'Lake-Crescent': 'Lake Crescent',
        "Coeur D'Alene Lake": "Lake Coeur d'Alene", 'Quinault Lk': 'Lake Quinault', 'Mc Kay Reservoir': 'McKay Reservoir',
        'Billy Clap Lk': 'Billy Clapp Lake', 'Howard Hanson Reservoir': 'Howard A. Hanson Reservoir'}


def full_name(n):
    if n in NICE:
        return NICE[n]
    return re.sub(r'\bMc (?=[A-Z])', 'Mc', ' '.join(WORDS.get(w, w) for w in n.split()))     # TIGER's 'Mc Lane Cv': McLane Cove


# named like running water. A river or creek is one whatever TIGER classes its outline as; a slough, channel or
# wasteway only when classed as a stream (the others are backwater lakes)
RIVERISH = re.compile(r'(Riv|Crk|Slough|Slu|Chnnl|Waterway|Frk|Cnl|Wasteway|Ditch|Drain)$')
STREAM = re.compile(r'(Riv|Crk|Frk)$')
# a piece named like this is a bay or an arm of the lake it opens on, not a lake of its own
BAYISH = re.compile(r'(Bay|Cv|Arm|Horn|Beach|Narrows|Hole)$|^(North|South|East|West) End '
                    r'|^(Devils Punch Bowl|Osborn Bay Lk|Little Kachess Lk)$')
# reservoir pools that are simply a wide river behind a dam: they belong to the river
POOLS = {'Lk Wallula': 'Columbia Riv', 'Lk Umatilla': 'Columbia Riv', 'Lk Celilo': 'Columbia Riv',
         'Lk Bonneville': 'Columbia Riv', 'Wanapum Lk': 'Columbia Riv', 'Priest Rapids Lk': 'Columbia Riv',
         'Lk Entiat': 'Columbia Riv', 'Lk Pateros': 'Columbia Riv', 'Rufus Woods Lk': 'Columbia Riv',
         'Lk Sacajawea': 'Snake Riv', 'Lk Herbert G West': 'Snake Riv', 'Lk Bryan': 'Snake Riv',
         'Lower Granite Lk': 'Snake Riv'}
POOLS_IN = {('Long Lk', c): 'Spokane Riv' for c in ('53063', '53065', '53043')}   # Long Lake on the Spokane, not the other Long Lakes
# the bays of the Columbia's estuary stay with the river, as far as the bar; side channels and the arms of a delta
# go with their river
TO_RIVER = {'Baker Bay': 'Columbia Riv', 'Grays Bay': 'Columbia Riv', 'Youngs Bay': 'Columbia Riv',
            'Cathlamet Bay': 'Columbia Riv', 'Prairie Chnnl': 'Columbia Riv', 'Cathlamet Chnnl': 'Columbia Riv',
            'Clifton Chnnl': 'Columbia Riv', 'South Chnnl': 'Columbia Riv', 'Carrolls Chnnl': 'Columbia Riv',
            'North Fork Skagit Riv': 'Skagit Riv', 'South Fork Skagit Riv': 'Skagit Riv',
            'Ebey Slough': 'Snohomish Riv', 'Steamboat Slough': 'Snohomish Riv', 'Union Slough': 'Snohomish Riv',
            'Hat Slough': 'Stillaguamish Riv', 'West Pass Stillaguamish Riv': 'Stillaguamish Riv',
            'South Pass Stillaguamish Riv': 'Stillaguamish Riv',
            'Duwamish Waterway': 'Duwamish Riv', 'Puyallup Waterway': 'Puyallup Riv'}
FRESH_BAYS = {('Union Bay', '53033'), ('Portage Bay', '53033')}      # bay-class pieces in a sea county that are Lake Washington's
FRESH_AT = [(47.6507, -122.3158)]                                    # (lat, lon) in an unnamed one: the north half of Portage Bay
SALT_NAMES = {'Long Island Slough'}                                  # classed a reservoir by TIGER; it is an arm of Willapa Bay


# Franklin D. Roosevelt Lake is the Columbia from Grand Coulee Dam (47.957 N, 118.982 W) to the border, with the
# Spokane's drowned valley up to Little Falls Dam (117.917 W); half its pieces are named for the rivers. A piece of
# the Columbia or the Spokane whose middle lies in this reach is the lake's.
def in_roosevelt(key, lon, lat):
    if key == 'Columbia Riv':
        return lon > -118.88 or (lon > -118.985 and lat < 47.957)
    return key == 'Spokane Riv' and lon < -117.917


def kind_of(name, mtfcc, county):
    """('salt' | 'river' | 'lake' | 'none', key) for one TIGER piece"""
    if name in TO_RIVER:
        return 'river', TO_RIVER[name]
    if mtfcc == 'H2053' or name in SALT_NAMES:
        return 'salt', None
    if mtfcc == 'H2051' and county in SEA_COUNTIES and (name, county) not in FRESH_BAYS and not name.endswith(' Riv'):
        return 'salt', None
    if not name:
        return 'none', None
    if name in POOLS:
        return 'river', POOLS[name]
    if (name, county) in POOLS_IN:
        return 'river', POOLS_IN[(name, county)]
    if RIVERISH.search(name) and (mtfcc.startswith('H30') or STREAM.search(name)):
        return 'river', name
    return 'lake', name


def read_pieces():
    out = []
    for c in WA + OREGON + IDAHO + AREAS_ONLY:
        d = unzip(fetch(f'{TIGER}AREAWATER/tl_2023_{c}_areawater.zip'))
        sf = shapefile.Reader(str(d / f'tl_2023_{c}_areawater.shp'))
        for sr in sf.iterShapeRecords():
            r = sr.record
            if r['MTFCC'] in ('H2081', 'H2041') or not in_bbox(sr.shape.bbox):      # glaciers; treatment ponds; off the map
                continue
            g = flat(shape(sr.shape.__geo_interface__))
            if not g.is_valid:
                g = g.buffer(0)
            if g.is_empty or not g.intersects(RECT):
                continue
            kind, key = kind_of(r['FULLNAME'], r['MTFCC'], c)
            if kind == 'salt' and not r['FULLNAME'] and any(g.contains(Point(*pt(la, lo))) for la, lo in FRESH_AT):
                kind = 'none'                                        # (it joins the fresh water it opens on)
            if kind == 'river' and key in ('Columbia Riv', 'Spokane Riv') and c in ('53019', '53065', '53043', '53047', '53025'):
                q = g.representative_point()
                if in_roosevelt(key, *to_lonlat(q.x, q.y)):
                    kind, key = 'lake', 'Franklin D Roosevelt Lk'
            out.append(dict(c=c, name=r['FULLNAME'], m=r['MTFCC'], g=g, a=g.area, per=g.length, kind=kind, key=key))
    return out


def read_lines():
    """every single-line stream on the map: (names, shapes), the two lists side by side"""
    names, geoms = [], []
    for c in WA + OREGON + IDAHO + LINES_ONLY:
        d = unzip(fetch(f'{TIGER}LINEARWATER/tl_2023_{c}_linearwater.zip'))
        sf = shapefile.Reader(str(d / f'tl_2023_{c}_linearwater.shp'))
        for sr in sf.iterShapeRecords(fields=['FULLNAME']):
            if not in_bbox(sr.shape.bbox):
                continue
            p = np.array(sr.shape.points)
            parts = list(sr.shape.parts) + [len(p)]
            for a, b in zip(parts[:-1], parts[1:]):
                if b - a >= 2:
                    names.append((sr.record['FULLNAME'], c))
                    geoms.append(LineString(np.column_stack(to_map(p[a:b, 0], p[a:b, 1]))))
    return names, geoms


def read_ne(name):
    """a Natural Earth layer's records that touch the rectangle: [(attributes, flat shape)]"""
    d = unzip(fetch(f'{NE}{name}.zip'))
    sf = shapefile.Reader(str(d / f'{name}.shp'))
    out = []
    for i in range(len(sf)):
        s = sf.shape(i)
        if s.shapeType == 0 or not in_bbox(s.bbox):
            continue
        g = flat(shape(s.__geo_interface__))
        if not g.is_valid:
            g = g.buffer(0)
        if g.intersects(RECT):
            out.append((sf.record(i).as_dict(), g))
    return out


def read_canada(states):
    """British Columbia's land from Natural Earth: its mainland north of the border, and the islands that are not
    the states' own"""
    out = []
    for r, g in read_ne('ne_10m_land'):
        for p in polys(g.intersection(RECT)):
            if p.area > 20000:
                out.append(p.intersection(box(X0, Z0, X1, ZB)))
            elif states.distance(p.representative_point()) > 3:
                out.append(p)
    return unary_union(out)


def read_states():
    """the land of Washington, Oregon and Idaho from the state boundary file, as one flat shape"""
    d = unzip(fetch(STATES))
    sf = shapefile.Reader(str(d / 'cb_2023_us_state_500k.shp'))
    gs = [flat(shape(sr.shape.__geo_interface__)) for sr in sf.iterShapeRecords() if sr.record['STUSPS'] in ('WA', 'OR', 'ID')]
    return unary_union([g if g.is_valid else g.buffer(0) for g in gs])


def read_land():
    """the land as the page draws it (land.json, which shapes.py makes): Washington and its neighbours, one flat shape"""
    with open(os.path.join(HERE, 'land.json'), encoding='utf-8') as f:
        d = json.load(f)
    return unary_union([Polygon(p[0], p[1:]) for ps in [d['wa']] + list(d['neighbours'].values()) for p in ps])


def read_guide():
    """the guide picture rasters.py makes (see its header): the mean height of every half-km cell of the map, metres,
    row 0 the north edge"""
    from PIL import Image
    with open(os.path.join(HERE, 'rasters.json'), encoding='utf-8') as f:
        info = json.load(f)['guide']
    px = np.asarray(Image.open(os.path.join(HERE, info['file'])).convert('RGB')).astype(np.float64)
    return (px[..., 0] * 256 + px[..., 1]) / 10 - 1000


# ───────────────────────────── 2. BODIES ─────────────────────────────
class Sets:
    """the usual joining of things into sets (union-find)"""

    def __init__(self, n):
        self.p = list(range(n))

    def find(self, i):
        while self.p[i] != i:
            self.p[i] = self.p[self.p[i]]
            i = self.p[i]
        return i

    def join(self, i, j):
        i, j = self.find(i), self.find(j)
        if i != j:
            self.p[j] = i


def bodies(P):
    """join the pieces into whole waters. Returns (lakes, salt): lakes a list of dicts (unnamed ones too), salt one
    shape; every piece gets p['body'] = ('lake', name) | ('river', key) | ('salt', None)."""
    geoms = np.array([p['g'] for p in P], dtype=object)
    tree = STRtree(geoms)
    a, b = tree.query(geoms, predicate='intersects')
    k = a < b
    a, b = a[k], b[k]
    bd = shapely.boundary(geoms)
    sh = shapely.length(shapely.intersection(bd[a], bd[b]))          # the length of shore two pieces share (km)
    ov = shapely.area(shapely.intersection(geoms[a], geoms[b]))      # and how much they cover each other (km2)
    nb = collections.defaultdict(list)
    for i, j, s, o in zip(a.tolist(), b.tolist(), sh.tolist(), ov.tolist()):
        if s > 1e-4 or o > 1e-6:
            nb[i].append((j, s, o))
            nb[j].append((i, s, o))
    S = Sets(len(P))
    salt = [p['kind'] == 'salt' for p in P]
    for i, lst in nb.items():
        pi = P[i]
        if salt[i]:
            continue
        for j, s, o in lst:
            pj = P[j]
            if salt[j] or j < i:
                continue
            if {pi['key'], pj['key']} in ({'Franklin D Roosevelt Lk', 'Columbia Riv'}, {'Franklin D Roosevelt Lk', 'Spokane Riv'}):
                continue                                             # where the lake ends is said by in_roosevelt: the Spokane's
                #                                                      pool above Little Falls Dam, one bank in each county, is the river's
            if pi['kind'] == 'lake' and (pi['kind'], pi['key']) == (pj['kind'], pj['key']):
                S.join(i, j)                                         # the same lake, cut at a county line
            elif o > 0.02 * min(pi['a'], pj['a']):
                S.join(i, j)                                         # one drawn over the other (a bay over its lake)
            elif 'lake' in (pi['kind'], pj['kind']) and 'none' not in (pi['kind'], pj['kind']) \
                    and s >= max(1.5, 6 * min(2 * pi['a'] / pi['per'], 2 * pj['a'] / pj['per'])):
                S.join(i, j)                                         # two halves either side of a county line in mid water:
                #                                                      the shore they share is many times the water's width
    # a bay joins the lake it opens on; an unnamed piece joins whatever it shares most shore with (the sea included)
    order = sorted(range(len(P)), key=lambda i: -P[i]['a'])
    for _ in range(4):
        for i in order:
            p = P[i]
            if salt[i] or not nb.get(i):
                continue
            bay = p['kind'] == 'lake' and BAYISH.search(p['name'])
            if p['kind'] != 'none' and not bay:
                continue
            cands = [(s + 1000 * o, j) for j, s, o in nb[i] if not (bay and (salt[j] or P[j]['kind'] == 'river'))]
            if cands:
                j = max(cands)[1]
                if salt[j]:
                    salt[i] = True
                else:
                    S.join(i, j)
    groups = collections.defaultdict(list)
    for i in range(len(P)):
        if salt[i]:
            P[i]['body'] = ('salt', None)
        else:
            groups[S.find(i)].append(i)
    lakes = []
    for members in groups.values():
        named = collections.defaultdict(float)
        for i in members:
            p = P[i]
            if p['kind'] in ('lake', 'river'):
                named[(p['kind'], p['key'], bool(p['kind'] == 'lake' and BAYISH.search(p['name'])))] += p['a']
        lake_names = {k[1]: v for k, v in named.items() if k[0] == 'lake' and not k[2]}
        river_keys = collections.defaultdict(float)
        for k, v in named.items():
            if k[0] == 'river':
                river_keys[k[1]] += v
        if lake_names and (sum(lake_names.values()) >= 0.25 * sum(named.values()) or not river_keys):
            kind, name = 'lake', max(lake_names, key=lake_names.get)
        elif river_keys:
            kind, name = 'river', max(river_keys, key=river_keys.get)
        else:
            kind, name = 'lake', (max(named, key=named.get)[1] if named else '')
        for i in members:
            P[i]['body'] = (kind, name)
        if kind == 'lake':
            area = sum(P[i]['a'] for i in members)
            lakes.append(dict(tiger=name, g=unary_union([P[i]['g'] for i in members]),
                              wa=any(P[i]['c'].startswith('53') for i in members),
                              res=sum(P[i]['a'] for i in members if P[i]['m'] == 'H2040') > 0.5 * area))
    salt_shape = unary_union([P[i]['g'] for i in range(len(P)) if salt[i]])
    return lakes, salt_shape


# ───────────────────────────── 3. LAKES, AND OUTLINES AS THE FILE KEEPS THEM ─────────────────────────────
# lakes the county files leave without a name, named here from the USGS names: (latitude, longitude of a point on
# the lake, name, is it a reservoir). An unnamed body not listed is left out (most are stretches of braided river).
NAMED_HERE = [(47.224, -122.178, 'Lake Tapps', True), (47.700, -121.662, 'South Fork Tolt Reservoir', True),
              (48.129, -117.196, 'Diamond Lake', False), (48.303, -117.122, 'Bead Lake', False),
              (46.691, -119.634, 'Saddle Mountain Lake', False)]
# TIGER 2023 still draws Lake Mills and Lake Aldwell on the Elwha; both were drained when the dams came out (2011-14)
DRAINED = {'Lk Mills', 'Lk Aldwell'}
# dammed lakes that TIGER classes as plain lakes
NATURAL = {'Lk Kapowsin'}                              # and one it classes a reservoir that a mudflow made
RESERVOIRS = {'Franklin D Roosevelt Lk', 'Baker Lk', 'Lk Shannon', 'Rimrock Lk', 'Mayfield Lk', 'Bumping Lk',
              'Kachess Lk', 'Cle Elum Lk', 'Wynoochee Lk', 'Billy Clap Lk', 'Skookumchuck Lk', 'Sullivan Lk'}
MIN_LAKE, MIN_LAKE_OUT = 1.5, 5.0                      # km2: the smallest lake kept in Washington, and elsewhere
MIN_ARM = 0.15                                         # km2: the smallest arm of the sea kept, of those the land file covers
ARM_PAST = 0.02                                        # km: an arm runs this far past land.json's shore, out onto the page's sea
UNNAMED_SALT = {'53027': 'Grays Hbr', '53049': 'Willapa Bay'}   # what an unnamed piece of salt water is part of, by county (else Puget Sound)


def tidy(g, salt_near, part=0.05, hole=0.05, inside=None):
    """an outline as the file keeps it: simplified to TOL (narrow water more gently: by a quarter of its mean width,
    down to 30 m, or opposite banks would cross), no islands or bits under `hole`/`part` km2, nothing on salt water
    (`salt_near`) nor outside `inside`, corners on the 10 m grid"""
    kept = []
    for p in polys(g):
        if p.area >= part:
            p = p.simplify(min(TOL, max(0.03, 0.5 * p.area / p.length)), preserve_topology=True)   # mean width = 2 x area / shore
            kept.append(Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area >= hole]))
    g = unary_union(kept)
    if salt_near is not None and not salt_near.is_empty:
        g = g.difference(salt_near)
    if inside is not None:
        g = g.intersection(inside)
    g = shapely.set_precision(g, 0.01)
    return [untouch(orient(Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area >= hole]), 1.0)) for p in polys(g) if p.area >= part]


def untouch(p):
    """a polygon whose rings meet at a corner (valid, but a reader that walks the rings may stumble) with that corner of
    the later ring moved 10 m, whichever way keeps the polygon valid"""
    rings = [[tuple(v) for v in r.coords][:-1] for r in [p.exterior, *p.interiors]]
    owner = {}
    for ri, r in enumerate(rings):
        for vi, v in enumerate(r):
            if v in owner and owner[v] != ri:
                for dx, dz in ((0.01, 0), (-0.01, 0), (0, 0.01), (0, -0.01), (0.01, 0.01), (-0.01, -0.01), (0.01, -0.01), (-0.01, 0.01)):
                    nv = (round(v[0] + dx, 2), round(v[1] + dz, 2))
                    trial = [list(q) for q in rings]
                    trial[ri][vi] = nv
                    q = Polygon(trial[0], trial[1:])
                    if q.is_valid and nv not in owner and sum(nv in t for t in trial) == 1:
                        rings[ri][vi] = v = nv
                        break
            owner.setdefault(v, ri)
    return orient(Polygon(rings[0], rings[1:]), 1.0)


OPEN = 0.04                                            # km: water narrower than twice this is a thread, not open water
APART_KEEP, APART_NEAR = 1.0, 0.15                     # km2, km: a piece apart from a lake's main body is kept if this big, or this near it
NECK = 0.6                                             # km: ... or if a narrows no longer than this joins it on


def wide(g):
    """only where the water is wide: what is left after shrinking the shape by 40 m and growing it back"""
    return g.buffer(-OPEN).buffer(OPEN).intersection(g)


def apart(ps):
    """of a lake's polygons, those kept (3): its main body, and the others that are big or close to it"""
    if not ps:
        return ps
    main = max(ps, key=lambda p: p.area)
    return [p for p in ps if p is main or true_km2(p) >= APART_KEEP or p.distance(main) <= APART_NEAR]


def open_water(g):
    """a lake as open water (3): its threads gone, and the pieces they joined on unless big or close to the main body.
    What the shrinking takes off is given back where it joins two kept pieces (a narrows, a channel under a causeway),
    and a piece joined to a kept one by such a short narrows (NECK) is kept too: only the threads that lead nowhere or
    a long way off, and the scraps at sharp corners, go."""
    ps = polys(wide(g))
    if not ps:
        return g
    kept = {id(p) for p in apart(ps)}
    tree = STRtree(ps)
    thin = [(t, [ps[i] for i in tree.query(t, predicate='dwithin', distance=1e-4)]) for t in polys(g.difference(unary_union(ps)))]
    grew = True
    while grew:                                          # pieces joined on by a short narrows, and so on from them
        grew = False
        for t, touch in thin:
            if t.length / 2 <= NECK and any(id(p) in kept for p in touch) and not all(id(p) in kept for p in touch):
                kept |= {id(p) for p in touch}
                grew = True
    necks = [t for t, touch in thin if sum(id(p) in kept for p in touch) >= 2]
    return unary_union([p for p in ps if id(p) in kept] + necks)


def ring(r):
    """a ring's corners as [x, z] pairs, the first not repeated at the end"""
    return [[r2(x), r2(z)] for x, z in list(r.coords)[:-1]]


def poly_json(ps):
    return [[ring(p.exterior)] + [ring(h) for h in p.interiors] for p in ps]


def label_point(ps):
    """a point well inside the biggest polygon, for a label"""
    big = max(ps, key=lambda p: p.area)
    try:
        q = polylabel(big, tolerance=0.02)
    except Exception:
        q = big.representative_point()
    return [r2(q.x), r2(q.y)]


# ───────────────────────────── 5. THE ARMS OF THE SEA (the river areas themselves are put together in main) ─────────────────────────────
def sea_arms(salt, salty, salty_name, stree, shore):
    """the arms of the sea under the land file's land (`shore`), 120 m wide or more, each under TIGER's name for it
    ('Salish Sea' is TIGER's second name for the whole inland sea, laid over the others: not that one). One stretch
    of water often goes by several names (Budd, Eld and Totten Inlets, Oakland Bay and the passages between are all
    one water): it is cut along TIGER's own lines, a scrap under 0.05 km2 going to the neighbour it shares most shore
    with, and the cuts are simplified together, so that neighbours keep the very same line between them."""
    arms = salt.intersection(shore)
    arms = arms.buffer(-0.06).buffer(0.06).intersection(arms)
    named = collections.defaultdict(list)
    for part in polys(arms):
        if part.area < MIN_ARM:
            continue
        cut = collections.defaultdict(list)
        for i in stree.query(part, predicate='intersects'):
            if salty_name[i] != 'Salish Sea':
                cut[salty_name[i]] += [q for q in polys(salty[i].intersection(part)) if q.area > 1e-5]
        bits = [[nm, unary_union(qs)] for nm, qs in cut.items() if qs]
        rest = part.difference(unary_union([b[1] for b in bits])) if bits else part     # water with no name but 'Salish Sea'
        if rest.area > 1e-4:
            bits.append(['Puget Sound', unary_union(polys(rest))])
        bits.sort(key=lambda b: -b[1].area)
        for b in [b for b in bits[1:] if b[1].area < 0.05]:
            host = max((o for o in bits if o[1].area >= 0.05), key=lambda o: o[1].boundary.intersection(b[1].boundary).length, default=bits[0])
            host[1] = host[1].union(b[1])
            bits.remove(b)
        for b in bits:
            b[1] = unary_union(polys(b[1]))                           # (a union of pieces that only touch can carry a stray line)
        if len(bits) > 1:
            shapes = shapely.coverage_simplify([b[1] for b in bits], TOL)        # (a corner goes if it cuts off under TOL km squared)
        else:
            shapes = [unary_union(tidy(part, None, part=0.1))]
        for (nm, _), g in zip(bits, shapes):
            named[full_name(nm)].append(g)
    out = []
    for key, gs in named.items():
        g = shapely.set_precision(unary_union(gs).intersection(shore), 0.01)
        ps = [untouch(orient(Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area >= 0.05]), 1.0)) for p in polys(g) if p.area >= 0.03]
        if ps:
            out.append(dict(name=key, salt=True, poly=poly_json(ps)))
    return out


# ───────────────────────────── 4. CENTRELINES ─────────────────────────────
D0 = 0.03            # km added to the distance from shore, so a narrow river still has a finite cost
DCAP = 1.0           # km from shore beyond which open water gets no cheaper
OTHER_AREA, OTHER_LINE, JUMP = 3.0, 4.0, 10.0          # how many times dearer than the river's own: other water, other streams, a jump over a gap
BLOCK = 5            # cells: gaps are looked for between 5 x 5 cell blocks, not every cell


def burn(geoms, shp, tr):
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros(shp, bool)
    return features.rasterize([(g, 1) for g in geoms], out_shape=shp, transform=tr, all_touched=True, dtype='uint8') > 0


def thread(bounds, res, src, target, own_lines, own_area, lakes, mouth_water, other_area, other_lines, shore_dist, gap):
    """the cheapest path over a grid of `res` km, laid over `bounds`, from the river's own cell nearest `src` (x, z)
    to any cell of `target`. Cells are: the river's own lines (1) and areas (2), lakes (3), the water round its
    mouth (4), other water (6), other streams (7), the target. The shapes come as lists. Returns (N x 2 path, info)."""
    gx0, gz0 = max(bounds[0], X0), max(bounds[1], Z0)
    nx, nz = int(math.ceil((min(bounds[2], X1) - gx0) / res)), int(math.ceil((min(bounds[3], Z1) - gz0) / res))
    tr = Affine(res, 0, gx0, 0, res, gz0)
    shp = (nz, nx)
    code = np.zeros(shp, np.uint8)
    code[burn(other_lines, shp, tr)] = 7
    code[burn(other_area, shp, tr)] = 6
    code[burn(lakes, shp, tr)] = 3
    code[burn(mouth_water, shp, tr) & (code != 3)] = 4
    code[burn(own_area, shp, tr)] = 2
    code[burn(own_lines, shp, tr) & (code != 2)] = 1
    tg = burn([target], shp, tr)
    rows, cols = np.nonzero((code > 0) | tg)
    lin = rows.astype(np.int64) * nx + cols
    n = len(lin)
    cd = code[rows, cols]
    x = gx0 + (cols + 0.5) * res
    z = gz0 + (rows + 0.5) * res
    cost = 1.0 / (np.minimum(shore_dist(x, z), DCAP) + D0)           # open water: cheap in the middle
    cost[cd == 1] = 1.0 / D0
    cost[cd == 0] = 1.0 / (D0 + 0.1)                                 # target cells that are no water of the map's (the sea)
    cost[(cd == 6) | (cd == 4)] *= OTHER_AREA
    cost[cd == 7] = OTHER_LINE / D0
    # each cell's neighbours east, south, south-east and south-west (the other four are the same pairs seen from the far side)
    ii, jj, ww = [], [], []
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        ok = (cols + dc >= 0) & (cols + dc < nx) & (rows + dr < nz)
        q = lin[ok] + dr * nx + dc
        pos = np.minimum(np.searchsorted(lin, q), n - 1)
        hit = lin[pos] == q
        a, b = np.nonzero(ok)[0][hit], pos[hit]
        ii.append(a)
        jj.append(b)
        ww.append(res * math.hypot(dr, dc) * 0.5 * (cost[a] + cost[b]))
    ii, jj, ww = np.concatenate(ii), np.concatenate(jj), np.concatenate(ww)
    G = sparse.coo_matrix((ww, (ii, jj)), shape=(n, n)).tocsr()
    # the separate parts of the water proper, and of the other streams: counted apart, because two reaches of a river
    # either side of a dam are still two parts when some creek and canal happen to join them the long way round
    same = (cd[ii] == 7) == (cd[jj] == 7)
    ncomp, lab = csgraph.connected_components(sparse.coo_matrix((ww[same], (ii[same], jj[same])), shape=(n, n)).tocsr(), directed=False)
    jumps = {}
    if ncomp > 1:
        # jumps over gaps (a dam, a break in the drawing): between two parts no farther apart than `gap` and not
        # already touching. Looked for between one shore cell of each 5 x 5 block of each part, then the two
        # nearest cells are found exactly.
        deg = np.bincount(np.concatenate([ii, jj]), minlength=n)
        edge = np.nonzero(deg < 8)[0]
        blk = (rows[edge] // BLOCK).astype(np.int64) * (nx // BLOCK + 1) + cols[edge] // BLOCK
        _, first = np.unique(lab[edge].astype(np.int64) * (blk.max() + 1) + blk, return_index=True)
        rep = edge[first]
        pairs = cKDTree(np.column_stack((x[rep], z[rep]))).query_pairs(gap + 2 * BLOCK * res, output_type='ndarray')
        if len(pairs):
            a, b = rep[pairs[:, 0]], rep[pairs[:, 1]]
            k = lab[a] != lab[b]
            a, b = a[k], b[k]
        else:
            a = b = np.zeros(0, int)
        if len(a):
            d = np.hypot(x[a] - x[b], z[a] - z[b])
            key = np.minimum(lab[a], lab[b]).astype(np.int64) * ncomp + np.maximum(lab[a], lab[b])
            o = np.lexsort((d, key))
            a, b, key = a[o], b[o], key[o]
            f = np.concatenate(([True], key[1:] != key[:-1]))        # the nearest two blocks of each two parts
            exy = np.column_stack((x[edge], z[edge]))
            etree = cKDTree(exy)
            ja, jb, jd = [], [], []
            for p, q in zip(a[f].tolist(), b[f].tolist()):
                ca = np.array(etree.query_ball_point([x[p], z[p]], 2 * BLOCK * res))
                cb = np.array(etree.query_ball_point([x[q], z[q]], 2 * BLOCK * res))
                ca, cb = ca[lab[edge[ca]] == lab[p]], cb[lab[edge[cb]] == lab[q]]
                dm = np.hypot(exy[ca, 0][:, None] - exy[cb, 0][None, :], exy[ca, 1][:, None] - exy[cb, 1][None, :])
                u, v = np.unravel_index(np.argmin(dm), dm.shape)
                if 1.5 * res < dm[u, v] <= gap:
                    ja.append(edge[ca[u]])
                    jb.append(edge[cb[v]])
                    jd.append(dm[u, v])
            if ja:
                ja, jb, jd = np.array(ja), np.array(jb), np.array(jd)
                G = (G + sparse.coo_matrix((jd * JUMP / D0, (ja, jb)), shape=(n, n)).tocsr()).tocsr()
                for p, q, dd in zip(ja.tolist(), jb.tolist(), jd.tolist()):
                    jumps[(p, q)] = jumps[(q, p)] = dd
    tgt = np.nonzero(tg[rows, cols])[0]
    if not len(tgt):
        raise RuntimeError('the target is off the grid')
    dist, pred, _ = csgraph.dijkstra(G, directed=False, indices=tgt, return_predecessors=True, min_only=True)
    cand = np.nonzero(np.isfinite(dist) & ((cd == 1) | (cd == 2)))[0]
    if not len(cand):
        raise RuntimeError('nothing of the river can be reached from its mouth')
    s = cand[np.argmin(np.hypot(x[cand] - src[0], z[cand] - src[1]))]
    path = [s]
    while pred[path[-1]] >= 0:
        path.append(pred[path[-1]])
    path = np.array(path)
    used = [(float(x[p]), float(z[p]), jumps[(p, q)]) for p, q in zip(path[:-1].tolist(), path[1:].tolist()) if (p, q) in jumps]
    info = dict(codes=cd[path], jumps=used, off=float(math.hypot(x[s] - src[0], z[s] - src[1])), xy=np.column_stack((x[path], z[path])))
    return np.column_stack((x[path], z[path])), info


def smooth(xy, passes=3):
    """take the grid's staircase out of a path: each inner point moves toward the mean of its neighbours"""
    xy = xy.copy()
    for _ in range(passes):
        xy[1:-1] = 0.25 * xy[:-2] + 0.5 * xy[1:-1] + 0.25 * xy[2:]
    return xy


# The rivers. name, rank, into (a river here, a lake, or one of the SEAS), then:
#   names   TIGER's names for its lines and areas          counties  only these counties' pieces (for a common name)
#   src     (lat, lon) of its head, or of where it comes onto the map; 'ne' = where Natural Earth's line comes in
#   mouth   (lat, lon) near its mouth                       R         km round the mouth in which it may end (6)
#   end     'river' (on its parent's line, the default), 'sea', 'lake', 'head' (on its parent's first point)
#   ne      Natural Earth's name for it, for the stretch in British Columbia
#   gap     the longest jump allowed, km (0.8)              res       grid, km (0.02)
def R(name, rank, into, names, src, mouth, **kw):
    return dict(name=name, rank=rank, into=into, names=names, src=src, mouth=mouth, **kw)


RIVERS = [
    R('Columbia River', 1, 'Pacific Ocean', ['Columbia Riv'], 'ne', (46.248, -124.065), end='sea', R=1.2, ne='Columbia', res=0.04, help=False),
    R('Snake River', 1, 'Columbia River', ['Snake Riv'], (45.780, -116.650), (46.186, -119.034), res=0.04, help=False),
    R('Yakima River', 2, 'Columbia River', ['Yakima Riv'], (47.322, -121.339), (46.252, -119.231)),               # from Keechelus Dam
    R('Skagit River', 2, 'Skagit Bay', ['Skagit Riv'], 'ne', (48.365, -122.510), end='sea', R=4, ne='Skagit'),    # by the North Fork
    R('Spokane River', 2, 'Columbia River', ['Spokane Riv'], (47.677, -116.802), (47.895, -118.335)),             # from Lake Coeur d'Alene
    R('Pend Oreille River', 2, 'Columbia River', ['Pend Oreille Riv'], (48.248, -116.650), (49.003, -117.620), ne='Pend Orielle'),
    R('Okanogan River', 2, 'Columbia River', ['Okanogan Riv'], 'ne', (48.100, -119.720), ne='Okanogan'),
    R('Cowlitz River', 2, 'Columbia River', ['Cowlitz Riv'], (46.674, -121.588), (46.100, -122.910)),             # from the Ohanapecosh and the Clear Fork
    R('Chehalis River', 2, 'Grays Harbor', ['Chehalis Riv'], (46.451, -123.292), (46.965, -123.810), end='sea', R=4, gap=1.6),
    R('Snohomish River', 2, 'Possession Sound', ['Snohomish Riv'], (47.823, -122.038), (48.020, -122.210), end='sea', R=4),
    R('Skykomish River', 2, 'Snohomish River', ['Skykomish Riv'], (47.813, -121.578), (47.823, -122.038), end='head'),
    R('Snoqualmie River', 2, 'Snohomish River', ['Snoqualmie Riv'], (47.520, -121.777), (47.823, -122.038), end='head'),
    R('Wenatchee River', 2, 'Columbia River', ['Wenatchee Riv'], (47.808, -120.720), (47.458, -120.325)),         # from Lake Wenatchee
    R('Lewis River', 2, 'Columbia River', ['Lewis Riv'], (46.224, -121.530), (45.853, -122.780)),
    R('Nisqually River', 2, 'Puget Sound', ['Nisqually Riv'], (46.785, -121.745), (47.100, -122.700), end='sea', R=4),
    R('Puyallup River', 2, 'Commencement Bay', ['Puyallup Riv'], (46.864, -121.950), (47.268, -122.430), end='sea', R=3),
    R('Palouse River', 2, 'Snake River', ['Palouse Riv'], (46.942, -116.650), (46.590, -118.215)),
    R('Kettle River', 2, 'Columbia River', ['Kettle Riv'], 'ne', (48.667, -118.115), ne='Kettle'),
    R('Methow River', 3, 'Columbia River', ['Methow Riv'], (48.592, -120.753), (48.050, -119.900)),
    R('Entiat River', 3, 'Columbia River', ['Entiat Riv'], (48.153, -120.803), (47.660, -120.220)),
    R('Sanpoil River', 3, 'Columbia River', ['Sanpoil Riv', 'San Poil Riv'], (48.660, -118.669), (47.940, -118.690)),
    R('Colville River', 3, 'Columbia River', ['Colville Riv'], (48.120, -117.764), (48.575, -118.110)),
    R('Walla Walla River', 3, 'Columbia River', ['Walla Walla Riv'], (45.898, -118.308), (46.065, -118.915)),
    R('Touchet River', 3, 'Walla Walla River', ['Touchet Riv'], (46.301, -117.959), (46.035, -118.680)),
    R('Tucannon River', 3, 'Snake River', ['Tucannon Riv'], (46.132, -117.501), (46.557, -118.175)),
    R('Grande Ronde River', 3, 'Snake River', ['Grande Ronde Riv'], (45.363, -117.851), (46.080, -116.980)),
    R('Klickitat River', 3, 'Columbia River', ['Klickitat Riv'], (46.482, -121.428), (45.695, -121.290)),
    R('White Salmon River', 3, 'Columbia River', ['White Salmon Riv'], (46.186, -121.585), (45.727, -121.520)),
    R('Naches River', 3, 'Yakima River', ['Naches Riv'], (46.985, -121.093), (46.630, -120.515)),
    R('Nooksack River', 3, 'Bellingham Bay', ['Nooksack Riv'], (48.834, -122.156), (48.775, -122.595), end='sea', R=4),
    R('Stillaguamish River', 3, 'Puget Sound', ['Stillaguamish Riv', 'Hat Slough'], (48.204, -122.128), (48.197, -122.365), end='sea', R=2.5),
    R('Green-Duwamish River', 3, 'Elliott Bay', ['Green Riv', 'Duwamish Riv', 'Duwamish Waterway'], (47.144, -121.304), (47.585, -122.360),
      end='sea', R=3, counties={'53033'}),
    R('Cedar River', 3, 'Lake Washington', ['Cedar Riv'], (47.313, -121.521), (47.500, -122.215), end='lake', R=3, counties={'53033'}),
    R('White River', 3, 'Puyallup River', ['White Riv'], (46.888, -121.674), (47.200, -122.255), counties={'53033', '53053'}),
    R('Skokomish River', 3, 'Hood Canal', ['Skokomish Riv'], (47.316, -123.237), (47.345, -123.125), end='sea', R=3),
    R('Elwha River', 3, 'Strait of Juan de Fuca', ['Elwha Riv'], (47.779, -123.570), (48.145, -123.565), end='sea', R=3),
    R('Dungeness River', 3, 'Strait of Juan de Fuca', ['Dungeness Riv'], (47.806, -123.166), (48.150, -123.130), end='sea', R=3),
    R('Hoh River', 3, 'Pacific Ocean', ['Hoh Riv'], (47.812, -123.649), (47.750, -124.435), end='sea', R=3),
    R('Queets River', 3, 'Pacific Ocean', ['Queets Riv'], (47.787, -123.586), (47.540, -124.350), end='sea', R=3),
    R('Quinault River', 3, 'Pacific Ocean', ['Quinault Riv'], (47.701, -123.334), (47.350, -124.300), end='sea', R=3),
    R('Willapa River', 3, 'Willapa Bay', ['Willapa Riv'], (46.500, -123.417), (46.700, -123.900), end='sea', R=8),
    R('Toutle River', 3, 'Cowlitz River', ['Toutle Riv'], (46.326, -122.718), (46.310, -122.915)),
    R('Cispus River', 3, 'Cowlitz River', ['Cispus Riv'], (46.492, -121.444), (46.470, -122.090)),
    R('Crab Creek', 3, 'Columbia River', ['Crab Crk', 'Lower Crab Crk'], (47.670, -117.911), (46.820, -119.925), counties={'53043', '53025', '53001'}),
    R('Similkameen River', 3, 'Okanogan River', ['Similkameen Riv'], 'ne', (48.920, -119.440), ne='Similkameen'),
    R('Sauk River', 3, 'Skagit River', ['Sauk Riv'], (48.096, -121.387), (48.482, -121.605)),
    R('Baker River', 3, 'Skagit River', ['Baker Riv'], (48.834, -121.417), (48.535, -121.740)),
    R('Willamette River', 3, 'Columbia River', ['Willamette Riv'], (45.363, -122.607), (45.653, -122.765)),
    R('Clearwater River', 3, 'Snake River', ['Clearwater Riv'], (46.516, -116.650), (46.425, -117.037), counties={'16069', '16049'}),
    R('Deschutes River', 3, 'Columbia River', ['Deschutes Riv'], (45.363, -120.901), (45.640, -120.915), counties={'41065', '41055'}),
    R('John Day River', 3, 'Columbia River', ['John Day Riv'], (45.363, -120.531), (45.730, -120.650), counties={'41065', '41055', '41021'}),
]
# the Fraser has no TIGER and no mouth on the map: Natural Earth's line, the longer of its two stretches inside the
# rectangle (it comes in over the north edge near Chilliwack and leaves it again near Fort Langley), laid on the
# guide's valley floor like the other rivers in Canada. Its end is on the map's edge, not at the sea, so it runs
# 'into' nothing of this file (null): the 9 km of its lower stretch that dip into the map again by New Westminster
# are not drawn (the strait it runs into, 11 km on, is beyond them)
FRASER = dict(name='Fraser River', rank=3, into=None, ne='Fraser')


def ne_bc(ne_rivers, name):
    """Natural Earth's line(s) of this name north of the border and inside the rectangle"""
    bc = box(X0, Z0, X1, ZB)
    return [l for l in lines_of(shapely.line_merge(unary_union([g for r, g in ne_rivers if r.get('name') == name]).intersection(bc)))
            if l.length > 0.5]


def tie(run, water):
    """slide a Natural Earth line east or west so that it meets TIGER's water where it reaches the border (it is only
    good to a km or two there): the slide is whole at the border and fades to nothing 8 km along the line"""
    xy = np.array(run.coords)
    s = np.concatenate(([0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))))
    ends = [k for k in (0, len(xy) - 1) if abs(xy[k, 1] - ZB) < 1e-6]
    fade = min(8.0, s[-1] / max(1, len(ends)))
    dx = np.zeros(len(xy))
    for k in ends:
        strip = water.intersection(box(xy[k, 0] - 2.5, ZB - 0.01, xy[k, 0] + 2.5, ZB + 0.15))
        if strip.is_empty:
            continue
        cx = min((g.centroid.x for g in getattr(strip, 'geoms', [strip])), key=lambda v: abs(v - xy[k, 0]))
        dx += (cx - xy[k, 0]) * np.clip(1 - np.abs(s - s[k]) / fade, 0, 1)
    xy[:, 0] += dx
    return LineString(xy)


VALLEY_RES = 0.25      # km: the grid the valley floor is looked for on (the guide read between its half-km cells)
VALLEY_WIDE = 3.0      # km: how far from Natural Earth's line the floor may be (that line is up to 1.6 km off it)
VALLEY_NEAR = 1.5      # km: a point's height is taken above the lowest ground within this
VALLEY_STEP = 10.0     # m: each this much above that lowest ground makes a km of the way cost a km more
EDGE_SPAN = 3.0        # km: where a river comes in over the north edge it is moved to the lowest ground within this along it


def valley_run(run, guide, mouth_at=None):
    """Natural Earth's line north of the border laid on the valley floor: the cheapest way between its two ends on a
    grid of VALLEY_RES over the guide, a step costing its length times 1 + (the height there above the lowest ground
    within VALLEY_NEAR) / VALLEY_STEP, never further than VALLEY_WIDE from the line. Its ends: one on the border stays
    where tie() put it (on TIGER's water); one on the north edge goes to the lowest ground along the edge within
    EDGE_SPAN; one within 5 km of `mouth_at` (a point of the parent's line at the river's mouth) goes there. A run
    with any other end (a stretch that Natural Earth starts or stops inside the map) is left as it is."""
    c = np.array(run.coords)
    ends = []
    for p in (c[0], c[-1]):
        if abs(p[1] - ZB) < 1e-6:
            ends.append(p)
        elif abs(p[1] - Z0) < 1e-6:
            i = np.arange(int((p[0] - EDGE_SPAN - X0) / CELL), int((p[0] + EDGE_SPAN - X0) / CELL) + 1)
            i = i[(i >= 0) & (i < guide.shape[1])]
            ends.append(np.array([X0 + (i[np.argmin(guide[0, i])] + 0.5) * CELL, Z0]))
        elif mouth_at is not None and math.dist(p, mouth_at) < 5.0:
            ends.append(np.array(mouth_at))
        else:
            return run
    x0, z0, x1, z1 = run.buffer(VALLEY_WIDE).bounds
    x0, z0, x1, z1 = max(x0, X0), max(z0, Z0), min(x1, X1), min(z1, Z1)
    res = VALLEY_RES
    xs = x0 + (np.arange(int(math.ceil((x1 - x0) / res))) + 0.5) * res
    zs = z0 + (np.arange(int(math.ceil((z1 - z0) / res))) + 0.5) * res
    fj, fi = np.meshgrid((zs - Z0) / CELL - 0.5, (xs - X0) / CELL - 0.5, indexing='ij')
    h = ndimage.map_coordinates(guide, [fj, fi], order=1, mode='nearest')
    r = int(round(VALLEY_NEAR / res))
    dy, dx = np.mgrid[-r:r + 1, -r:r + 1]
    cost = 1.0 + (h - ndimage.minimum_filter(h, footprint=dx ** 2 + dy ** 2 <= r * r, mode='nearest')) / VALLEY_STEP
    gx, gz = np.meshgrid(xs, zs)
    ok = shapely.distance(run, shapely.points(gx.ravel(), gz.ravel())).reshape(h.shape) <= VALLEY_WIDE
    rows, cols = np.nonzero(ok)
    num = -np.ones(h.shape, np.int64)
    num[rows, cols] = np.arange(len(rows))
    ii, jj, ww = [], [], []
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        r2_, c2 = rows + dr, cols + dc
        k = (r2_ < h.shape[0]) & (c2 >= 0) & (c2 < h.shape[1])
        k[k] = ok[r2_[k], c2[k]]
        ii.append(num[rows[k], cols[k]])
        jj.append(num[r2_[k], c2[k]])
        ww.append(res * math.hypot(dr, dc) * 0.5 * (cost[rows[k], cols[k]] + cost[r2_[k], c2[k]]))
    n = len(rows)
    G = sparse.coo_matrix((np.concatenate(ww), (np.concatenate(ii), np.concatenate(jj))), shape=(n, n)).tocsr()
    a, b = (int(np.argmin(np.hypot(xs[cols] - e[0], zs[rows] - e[1]))) for e in ends)
    _, pred = csgraph.dijkstra(G, directed=False, indices=a, return_predecessors=True)
    path = [b]
    while path[-1] != a:
        path.append(pred[path[-1]])
    xy = np.vstack(([ends[1]], np.column_stack((xs[cols[path[1:-1]]], zs[rows[path[1:-1]]])), [ends[0]]))[::-1]
    return LineString(smooth(xy))


SEA_IN = 0.1           # km: a river into the sea ends this far out on the page's sea


def to_sea(xy, sea, water, res=0.02, reach=3.0):
    """a path into the sea carried on from where it stops (on TIGER's salt water, which the land file may still
    count as land) to SEA_IN out on the page's sea `sea`: the shortest way through `water` (TIGER's salt water and
    the river's own) and that sea, on a grid of `res` km within `reach` of the end; straight, if there is none"""
    end = Point(xy[-1])
    goal = sea.buffer(-SEA_IN)
    if goal.contains(end):
        return xy
    win = end.buffer(reach).envelope
    gx0, gz0, gx1, gz1 = win.bounds
    nx, nz = int(math.ceil((gx1 - gx0) / res)), int(math.ceil((gz1 - gz0) / res))
    tr = Affine(res, 0, gx0, 0, res, gz0)
    wet = burn([water.intersection(win), sea.intersection(win)], (nz, nx), tr)
    tg = burn([goal.intersection(win)], (nz, nx), tr) & wet
    i0, j0 = int((end.x - gx0) / res), int((end.y - gz0) / res)
    wet[j0, i0] = True
    rows, cols = np.nonzero(wet)
    num = -np.ones((nz, nx), np.int64)
    num[rows, cols] = np.arange(len(rows))
    ii, jj, ww = [], [], []
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        r2_, c2 = rows + dr, cols + dc
        k = (r2_ < nz) & (c2 >= 0) & (c2 < nx)
        k[k] = wet[r2_[k], c2[k]]
        ii.append(num[rows[k], cols[k]])
        jj.append(num[r2_[k], c2[k]])
        ww.append(np.full(int(k.sum()), res * math.hypot(dr, dc)))
    n = len(rows)
    G = sparse.coo_matrix((np.concatenate(ww), (np.concatenate(ii), np.concatenate(jj))), shape=(n, n)).tocsr()
    dist, pred = csgraph.dijkstra(G, directed=False, indices=int(num[j0, i0]), return_predecessors=True)
    t = num[tg]
    t = t[np.isfinite(dist[t])]
    if len(t):
        path = [int(t[np.argmin(dist[t])])]
        while pred[path[-1]] >= 0:
            path.append(pred[path[-1]])
        tail = np.column_stack((gx0 + (cols[path[::-1]] + 0.5) * res, gz0 + (rows[path[::-1]] + 0.5) * res))[1:]
        tail = smooth(np.vstack((xy[-1:], tail)))[1:]
    else:
        g = goal.intersection(end.buffer(reach))
        if g.is_empty:
            return xy
        q = shapely.ops.nearest_points(end, g)[1]
        tail = np.array([[q.x, q.y]])
    return np.vstack((xy, tail))


def climb(line, guide, lake_shape, sea):
    """the page's own reading of a river's line (wa/js/water.js): every 0.25 km down it the LOWEST guide cell within
    0.75 km (never below 0), the river never let rise; how far it is pushed under its own readings at worst (m), and
    where. Points on a lake are passed over, and it stops where it first reaches the sea."""
    ln = LineString(line)
    s = np.arange(0, ln.length + 1e-9, 0.25)
    pts = shapely.line_interpolate_point(ln, s)
    wet = shapely.contains_xy(lake_shape, shapely.get_x(pts), shapely.get_y(pts))
    at_sea = np.nonzero(shapely.contains_xy(sea, shapely.get_x(pts), shapely.get_y(pts)))[0]
    stop = int(at_sea[0]) if len(at_sea) else len(s)
    m, worst, where = math.inf, 0.0, None
    k = int(0.75 / CELL) + 2
    for p in range(stop):
        if wet[p]:
            continue
        x, z = shapely.get_x(pts[p]), shapely.get_y(pts[p])
        i, j = int(round((x - X0) / CELL - 0.5)), int(round((z - Z0) / CELL - 0.5))
        ia, ib, ja, jb = max(0, i - k), min(guide.shape[1], i + k + 1), max(0, j - k), min(guide.shape[0], j + k + 1)
        cx, cz = np.meshgrid(X0 + (np.arange(ia, ib) + 0.5) * CELL, Z0 + (np.arange(ja, jb) + 0.5) * CELL)
        near = (cx - x) ** 2 + (cz - z) ** 2 <= 0.75 ** 2
        read = max(0.0, float(guide[ja:jb, ia:ib][near].min())) if near.any() else m
        if read < m:
            m = read
        elif read - m > worst:
            worst, where = read - m, (x, z)
    return worst, where


def on_edge(xy):
    """if a path starts within 150 m of the rectangle's edge it came in over that edge: start it exactly there"""
    x, z = xy[0]
    for d, p in ((x - X0, (X0, z)), (X1 - x, (X1, z)), (z - Z0, (x, Z0)), (Z1 - z, (x, Z1))):
        if d < 0.15:
            return np.vstack(([p], xy)) if d > 1e-9 else xy
    return xy


def simplify_line(xy):
    """a path simplified to TOL and put on the 10 m grid; if that makes it cross itself, simplify less"""
    tol = TOL
    while True:
        c = np.round(np.array(LineString(xy).simplify(tol, preserve_topology=False).coords), 2)
        c = c[np.concatenate(([True], np.any(np.diff(c, axis=0) != 0, axis=1)))]
        if LineString(c).is_simple or tol < 0.01:
            return c
        tol *= 0.7


# ───────────────────────────── 6. SEAS ─────────────────────────────
# label points for the salt water, written by hand: name, (latitude, longitude), and TIGER's name(s) for the water
# the point has to lie on (None: open sea beyond TIGER's three miles, tested against the land instead). Each must
# also be a km or more from any land.
SEAS = [
    ('Pacific Ocean', (47.300, -124.800), None),
    ('Strait of Juan de Fuca', (48.230, -123.700), ['Strait of Juan de Fuca']),
    ('Strait of Georgia', (48.880, -122.950), ['Strait of Georgia']),
    ('Haro Strait', (48.550, -123.210), ['Haro Strait']),
    ('Rosario Strait', (48.500, -122.750), ['Rosario Strait']),
    ('Admiralty Inlet', (48.040, -122.650), ['Admiralty Inlt']),
    ('Puget Sound', (47.750, -122.440), ['Puget Sound']),
    ('Hood Canal', (47.665, -122.870), ['Hood Cnl']),
    ('Possession Sound', (47.950, -122.330), ['Possession Sound']),
    ('Saratoga Passage', (48.220, -122.570), ['Saratoga Psge']),
    ('Skagit Bay', (48.330, -122.480), ['Skagit Bay']),
    ('Bellingham Bay', (48.700, -122.560), ['Bellingham Bay']),
    ('Padilla Bay', (48.490, -122.520), ['Padilla Bay']),
    ('Elliott Bay', (47.605, -122.370), ['Salish Sea']),          # TIGER has no piece of this name
    ('Commencement Bay', (47.285, -122.455), ['Commencement Bay']),
    ('Budd Inlet', (47.100, -122.910), ['Budd Inlt']),
    ('Dabob Bay', (47.750, -122.830), ['Dabob Bay']),
    ('Discovery Bay', (48.040, -122.850), ['Discovery Bay', 'Port Discovery']),
    ('Grays Harbor', (46.950, -124.000), ['Grays Hbr']),
    ('Willapa Bay', (46.580, -123.980), ['Willapa Bay']),
    ('Columbia River Bar', (46.245, -124.085), ['Pacific Ocean']),
]


# ───────────────────────────── the work ─────────────────────────────
def main():
    P = read_pieces()
    say(len(P), 'pieces of area water on the map')
    lakes, salt = bodies(P)
    say(len(lakes), 'lake bodies (unnamed ponds and all); salt water', round(salt.area), 'km2')
    fresh = [p for p in P if p['body'][0] != 'salt']
    ftree = STRtree([p['g'] for p in fresh])
    ltree = STRtree([L['g'] for L in lakes])
    salty = [p['g'] for p in P if p['body'][0] == 'salt']
    salty_name = [p['name'] or UNNAMED_SALT.get(p['c'], 'Puget Sound') for p in P if p['body'][0] == 'salt']
    stree = STRtree(salty)
    states = read_states()
    shore = states.buffer(-0.01)                                     # the Census's land, 10 m in from its edge: river areas stop here
    land_page = read_land()                                          # land.json's land, simplified: the page's sea is what it leaves

    def salt_by(g, d=0.3):
        """the salt water within d km of a shape"""
        return unary_union([salty[i] for i in stree.query(g, predicate='dwithin', distance=d)])

    def no_salt(g):
        """the salt water near a shape, swollen by 20 m, to be cut out of it"""
        return salt_by(g).buffer(0.02)

    # ── the arms of the sea (5), first: the rivers into the sea are carried on to the sea they make with the rest ──
    arms = sea_arms(salt, salty, salty_name, stree, land_page.buffer(ARM_PAST))
    page_sea = RECT.difference(land_page).union(unary_union([doc_shape(a['poly']) for a in arms]))
    say(len(arms), 'arms of the sea')

    # ── lakes ──
    here = {(la, lo): (nm, res) for la, lo, nm, res in NAMED_HERE}
    out_lakes = []
    for L in lakes:
        g = L['g'].intersection(RECT)
        if true_km2(g) < MIN_LAKE or L['tiger'] in DRAINED:
            continue
        g = open_water(g)
        area = true_km2(g)
        if area < MIN_LAKE or (not L['wa'] and area < MIN_LAKE_OUT):
            continue
        name, res = full_name(L['tiger']), (L['res'] or L['tiger'] in RESERVOIRS or 'Reservoir' in L['tiger']) and L['tiger'] not in NATURAL
        if not L['tiger']:
            hit = [v for (la, lo), v in here.items() if g.contains(Point(*pt(la, lo)))]
            if not hit:
                continue
            name, res = hit[0]
        ps = apart(tidy(g, no_salt(g)))                              # (simplifying can part a piece from the body: then the rule again)
        if not ps:
            continue
        rec = dict(name=name, kind='reservoir' if res else 'lake', area=round(true_km2(unary_union(ps)), 1), c=label_point(ps))
        if not L['wa']:
            rec['out'] = True
        rec['poly'] = poly_json(ps)
        out_lakes.append(rec)
        L['kept'] = True
    us = states.buffer(2.0)
    for r, g in read_ne('ne_10m_lakes') + read_ne('ne_10m_lakes_north_america'):   # the big lakes of British Columbia: Natural Earth's
        g = g.intersection(RECT)
        if not g.is_empty and not us.contains(g.representative_point()) and true_km2(g) >= MIN_LAKE_OUT:
            ps = tidy(g, None)
            out_lakes.append(dict(name=r.get('name'), kind='lake', area=round(true_km2(unary_union(ps)), 1), c=label_point(ps), out=True, poly=poly_json(ps)))
    out_lakes.sort(key=lambda L: -L['area'])
    say(len(out_lakes), 'lakes kept')

    # ── the distance from shore, on a 50 m grid of the whole map (in bands, to keep the memory down) ──
    SD = 0.05
    snx, snz = int((X1 - X0) / SD), int((Z1 - Z0) / SD)
    mask = features.rasterize([(p['g'], 1) for p in fresh], out_shape=(snz, snx), transform=Affine(SD, 0, X0, 0, SD, Z0), dtype='uint8')
    sd = np.zeros((snz, snx), np.float32)
    band, lap = 2120, 60                                             # 60 cells = 3 km of overlap, three times DCAP
    for r0 in range(0, snz, band):
        a, b = max(0, r0 - lap), min(snz, r0 + band + lap)
        sd[r0:min(snz, r0 + band)] = (ndimage.distance_transform_edt(mask[a:b]) * SD)[r0 - a:r0 - a + band]
    del mask

    def shore_dist(x, z):
        return sd[np.clip(((z - Z0) / SD).astype(int), 0, snz - 1), np.clip(((x - X0) / SD).astype(int), 0, snx - 1)]

    # ── centrelines ──
    lnames, lgeoms = read_lines()
    say(len(lgeoms), 'stream lines on the map')
    line_tree = STRtree(lgeoms)
    by_name = collections.defaultdict(list)
    for i, (nm, c) in enumerate(lnames):
        if nm:
            by_name[nm].append(i)
    ne_rivers = read_ne('ne_10m_rivers_lake_centerlines') + read_ne('ne_10m_rivers_north_america')
    guide = read_guide()
    raw, used_bodies, notes = {}, collections.defaultdict(set), {}
    for rv in RIVERS:
        t = time.time()
        cs = rv.get('counties')
        # the river's own water: the pieces of the bodies named for it (the unnamed pieces joined to them too)
        rv['area'] = unary_union([p['g'] for p in P if p['body'][0] == 'river' and p['body'][1] in rv['names'] and (cs is None or p['c'] in cs)])
        if ONLY and rv['name'] not in ONLY:
            continue
        own_area = rv['area'].intersection(RECT)
        own_lines = [l for l in (lgeoms[i].intersection(RECT) for nm in rv['names'] for i in by_name.get(nm, ())
                                 if cs is None or lnames[i][1] in cs) if not l.is_empty]
        own = unary_union([own_area] + own_lines)
        near = [lakes[i]['g'] for i in ltree.query(own, predicate='dwithin', distance=0.3)]     # lakes the river touches, whole
        src = rv['src']
        if rv.get('ne'):
            water = unary_union([own_area] + [l.buffer(0.03) for l in own_lines] + near)
            mouth_at = None
            if rv['into'] in raw:                                    # (the Pend Oreille: its mouth, on the Columbia, is in Canada)
                pl = LineString(raw[rv['into']])
                mouth_at = np.array(pl.interpolate(pl.project(Point(*pt(*rv['mouth'])))).coords[0])
            runs = [valley_run(tie(l, water), guide, mouth_at) for l in ne_bc(ne_rivers, rv['ne'])]
            own_lines += runs
            if src == 'ne':                                          # it comes in where the stretch that reaches the border starts
                touching = [l for l in runs if sum(abs(c[1] - ZB) < 1e-6 for c in (l.coords[0], l.coords[-1])) == 1]
                l = max(touching, key=lambda l: l.length)
                src = max((l.coords[0], l.coords[-1]), key=lambda c: abs(c[1] - ZB))
        if isinstance(rv['src'], tuple):
            src = pt(*rv['src'])
        mouth = Point(*pt(*rv['mouth'])).buffer(rv.get('R', 6.0))
        end = rv.get('end', 'river')
        if end == 'sea':
            target = salt_by(mouth, 0).intersection(mouth)
        elif end == 'lake':
            target = unary_union([L['g'] for L in lakes if full_name(L['tiger']) == rv['into']]).intersection(mouth)
        elif end == 'head':
            target = Point(raw[rv['into']][0]).buffer(0.05)
        else:
            target = LineString(raw[rv['into']]).intersection(mouth)
        win = box(*unary_union([box(*g.bounds) for g in [own, mouth, Point(src).buffer(0.5)] + near + own_lines]).bounds).buffer(1.0, join_style='mitre')
        lk = [lakes[i]['g'] for i in ltree.query(win, predicate='intersects')]
        mouth_water = [fresh[i]['g'].intersection(mouth) for i in ftree.query(mouth, predicate='intersects')]
        other_area, other_lines = [], []
        if rv.get('help', True):
            other_area = [fresh[i]['g'] for i in ftree.query(win, predicate='intersects')]
            other_lines = [lgeoms[i] for i in line_tree.query(win, predicate='intersects')]
        xy, info = thread(win.bounds, rv.get('res', 0.02), src, target, own_lines, [own_area], lk, mouth_water, other_area, other_lines,
                          shore_dist, rv.get('gap', 0.8))
        xy = np.clip(smooth(xy), (X0, Z0), (X1, Z1))
        if end == 'sea':                                             # stop on the shore of TIGER's sea, then go on to the page's
            first = lines_of(LineString(xy).difference(target))
            xy = np.array(first[0].coords) if first else xy
            xy = to_sea(xy, page_sea, unary_union([salt_by(Point(xy[-1]).buffer(3.0), 0), rv['area']]))
        xy = on_edge(xy)
        raw[rv['name']] = xy
        if ONLY and DEBUG:
            np.save(os.path.join(DEBUG, 'path_' + rv['name'].replace(' ', '_') + '.npy'), np.column_stack((info['xy'], info['codes'])))
        ln = LineString(xy)
        for i in ltree.query(ln, predicate='intersects'):            # water the line runs through that is no lake of the
            L = lakes[i]                                             # file (unnamed, or under 1.5 km2) is the river's own
            if not L.get('kept') and L['tiger'] not in DRAINED and ln.intersection(L['g']).length >= 0.5:
                used_bodies[rv['name']].add(i)
        cd = info['codes']
        jl = sum(d for _, _, d in info['jumps'])
        share = {k: round(float((cd == c).mean()), 2) for k, c in (('line', 1), ('area', 2), ('lake', 3), ('other', 6), ('stream', 7)) if (cd == c).any()}
        notes[rv['name']] = dict(jump=jl, other=float(((cd == 6) | (cd == 7)).mean()))
        say(f"{rv['name']:22} {true_km(xy):7.1f} km  {ll(*xy[0])} -> {ll(*xy[-1])}  head off by {info['off']:.2f} km  jumps {len(info['jumps'])} ({jl:.2f} km)  on {share}  [{time.time() - t:.1f}s]")
        for x, z, d in info['jumps']:
            if d > 0.3:
                say(f'        a jump of {d:.2f} km at {ll(x, z)}')
    if ONLY:
        return
    # the Fraser: Natural Earth alone
    fr = [l for l in ne_bc(ne_rivers, FRASER['ne'])]
    if fr:
        l = max(fr, key=lambda l: l.length)
        c = np.array(valley_run(l, guide).coords)
        raw[FRASER['name']] = c if c[0, 0] > c[-1, 0] else c[::-1]   # it runs west
        say(f"{FRASER['name']:22} {true_km(raw[FRASER['name']]):7.1f} km  {ll(*raw[FRASER['name']][0])} -> {ll(*raw[FRASER['name']][-1])}  (Natural Earth)")

    # simplify; then put each tributary's last point on its parent's line, as a corner the two share
    final = {k: simplify_line(v) for k, v in raw.items()}
    recs = RIVERS + ([FRASER] if FRASER['name'] in raw else [])
    done = set()
    while len(done) < len(recs):
        for rv in recs:
            nm, par = rv['name'], rv['into']
            if nm in done or (par in final and par not in done):
                continue
            done.add(nm)
            if par not in final:
                continue
            c, pc = final[nm], final[par]
            pl, cl = LineString(pc), LineString(c)
            s = pl.project(Point(raw[nm][-1]))                       # where on the parent the path ended
            hits = [(cl.project(Point(g.coords[0])), g.coords[0]) for g in getattr(cl.intersection(pl), 'geoms', [cl.intersection(pl)]) if not g.is_empty]
            hits = [h for h in hits if cl.length - h[0] < 2.0]
            if hits and rv.get('end') != 'head':                     # simplifying made it cross the parent a little early: end it there
                c = np.array([v for v in c if cl.project(Point(v)) < min(hits)[0] - 0.03])
                s = pl.project(Point(min(hits)[1]))
            while len(c) > 2 and pl.distance(Point(c[-1])) < 0.05:   # drop the last corners if they already lie on the parent
                c = c[:-1]
            if rv.get('end') == 'head':
                q = pc[0]
            else:
                q = np.round(np.array(pl.interpolate(s).coords[0]), 2)
                d = np.hypot(*(pc - q).T)
                if d.min() < 0.03:
                    q = pc[np.argmin(d)]                             # an existing corner of the parent is near enough
                else:                                                # else the parent gets a new corner there
                    cum = np.concatenate(([0], np.cumsum(np.hypot(*np.diff(pc, axis=0).T))))
                    k = int(np.searchsorted(cum, s))
                    final[par] = np.vstack((pc[:k], [q], pc[k:]))
            final[nm] = np.vstack((c, [q])) if np.any(c[-1] != q) else c
    out_rivers = [dict(name=rv['name'], rank=rv['rank'], into=rv['into'], len=round(true_km(final[rv['name']]), 1),
                       line=[[r2(x), r2(z)] for x, z in final[rv['name']]]) for rv in recs]
    out_rivers.sort(key=lambda r: (r['rank'], r['name']))

    # ── river areas ──
    # no water twice: the lakes of the file are not the rivers' (Franklin D. Roosevelt Lake is the Columbia's pool,
    # but it is drawn once, as the lake: the centreline runs on through it), and where two rivers' areas meet, the
    # one written first keeps the water
    held = unary_union([doc_shape(L['poly']) for L in out_lakes + arms])
    areas, taken = [], set()

    def add_area(name, g, at_least=0.0, inside=None):
        nonlocal held
        ps = tidy(g, unary_union([no_salt(g), held]), part=0.1, inside=inside) if not g.is_empty else []
        if ps and true_km2(unary_union(ps)) >= at_least:
            areas.append(dict(name=name, poly=poly_json(ps)))
            held = held.union(unary_union(ps))

    for rv in RIVERS:
        parts = [rv['area']] + [lakes[i]['g'] for i in used_bodies[rv['name']]]
        taken |= set(rv['names'])
        add_area(rv['name'], wide(unary_union(parts).intersection(RECT)), inside=None if rv['name'] == 'Columbia River' else shore)
    others = collections.defaultdict(list)
    for p in P:                                                      # and the other rivers that are wide over 3 km2 or more
        if p['body'][0] == 'river' and p['body'][1] not in taken:
            others[p['body'][1]].append(p['g'])
    for key, gs in sorted(others.items()):
        g = wide(unary_union(gs).intersection(RECT))
        if true_km2(g) >= 3.0:
            add_area(full_name(key), g, at_least=3.0, inside=shore)
    areas += arms
    areas.sort(key=lambda a: (bool(a.get('salt')), -sum(Polygon(p[0]).area for p in a['poly'])))

    # ── seas ──
    seas = [dict(name=nm, c=[r2(v) for v in pt(la, lo)]) for nm, (la, lo), _ in SEAS]

    text = json.dumps(dict(source=SOURCE, made=MADE, lakes=out_lakes, riverAreas=areas, rivers=out_rivers, seas=seas),
                      separators=(',', ':'), ensure_ascii=False)
    doc = json.loads(text)                                           # the checks read what the file will say
    npts = sum(len(r) for L in out_lakes + areas for p in L['poly'] for r in p) + sum(len(r['line']) for r in out_rivers)
    say(f'made: {len(text.encode()) / 1024:.0f} KB, {len(out_lakes)} lakes, {sum(not a.get("salt") for a in areas)} river areas and '
        f'{sum(bool(a.get("salt")) for a in areas)} arms of the sea, {len(out_rivers)} rivers, {len(seas)} seas, {npts} points')
    bad = checks(doc, P, salt, states, notes, lgeoms, land_page, guide)
    if DEBUG:
        pictures(doc, salt, states)
        if bad:                                                      # what would have been written, to look into
            with open(os.path.join(DEBUG, 'water.rejected.json'), 'w', encoding='utf-8') as f:
                f.write(text)
    if bad:
        raise SystemExit(f'water.json NOT written: {len(bad)} checks fail: ' + '; '.join(bad))
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(text)
    say(f'wrote {OUT}: {os.path.getsize(OUT) / 1024:.0f} KB')


# ───────────────────────────── 7. CHECKS ─────────────────────────────
def shoelace(r):
    """a ring's signed area: positive for an outer ring, negative for a hole"""
    a = np.array(r)
    b = np.roll(a, -1, axis=0)
    return float((a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]).sum() / 2)


def doc_shape(polys_):
    return unary_union([Polygon(p[0], p[1:]) for p in polys_])


def inner_length(g, res=0.1):
    """how long a lake is along its middle (km): the longest of the shortest ways through it, on a 100 m grid"""
    x0, z0, x1, z1 = g.bounds
    nx, nz = int((x1 - x0) / res) + 2, int((z1 - z0) / res) + 2
    m = features.rasterize([(g, 1)], out_shape=(nz, nx), transform=Affine(res, 0, x0, 0, res, z0), all_touched=True, dtype='uint8')
    rows, cols = np.nonzero(m)
    lin = rows.astype(np.int64) * nx + cols
    ii, jj, ww = [], [], []
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        ok = (cols + dc >= 0) & (cols + dc < nx) & (rows + dr < nz)
        q = lin[ok] + dr * nx + dc
        pos = np.minimum(np.searchsorted(lin, q), len(lin) - 1)
        hit = lin[pos] == q
        ii.append(np.nonzero(ok)[0][hit])
        jj.append(pos[hit])
        ww.append(np.full(int(hit.sum()), res * math.hypot(dr, dc)))
    G = sparse.coo_matrix((np.concatenate(ww), (np.concatenate(ii), np.concatenate(jj))), shape=(len(lin), len(lin))).tocsr()
    d = csgraph.dijkstra(G, directed=False, indices=0)
    d = csgraph.dijkstra(G, directed=False, indices=int(np.argmax(np.where(np.isfinite(d), d, -1))))
    return float(d[np.isfinite(d)].max())


def checks(doc, P, salt, states, notes, lgeoms, land_page, guide):
    """every check, on the file as it will be written; the names of those that fail"""
    bad = []

    def ok(what, good, detail=''):
        print(f"   {'ok  ' if good else 'FAIL'} {what} {detail}", flush=True)
        if not good:
            bad.append(what)

    say('checks')
    # the rules of the file
    n_ring = n_bad = 0
    for L in doc['lakes'] + doc['riverAreas']:
        for p in L['poly']:
            g = Polygon(p[0], p[1:])
            n_bad += not g.is_valid or g.area <= 0
            for k, r in enumerate(p):
                n_ring += 1
                a = shoelace(r)
                n_bad += len(r) < 3 or r[0] == r[-1] or (a <= 0 if k == 0 else a >= 0) or abs(a) < 1e-4
                n_bad += any(not (X0 <= x <= X1 and Z0 <= z <= Z1) for x, z in r)
    ok('rings: 3 points or more, not closed, outer positive and holes negative, valid after rounding, on the map', n_bad == 0, f'({n_ring} rings)')
    lines = {r['name']: np.array(r['line']) for r in doc['rivers']}
    ok('centrelines: simple (none crosses itself), on the map',
       all(LineString(c).is_simple and (c[:, 0] >= X0).all() and (c[:, 0] <= X1).all() and (c[:, 1] >= Z0).all() and (c[:, 1] <= Z1).all() for c in lines.values()))
    # salt water two ways. By TIGER's own classes: no lake and no river area may touch it (the arms of the sea, marked
    # salt, are it). By the land file, whose sea is whatever its land does not cover: nothing here may lie out on
    # that sea but the Columbia, which keeps its estuary as far as the bar.
    arms = [a for a in doc['riverAreas'] if a.get('salt')]
    fresh_out = unary_union([doc_shape(L['poly']) for L in doc['lakes'] + doc['riverAreas'] if not L.get('salt')])
    over = fresh_out.intersection(salt).area
    ok("no lake or river area overlaps TIGER's salt water", over < 1e-9, f'({over:.6f} km2)')
    at_sea = sum(doc_shape(L['poly']).difference(states).area for L in doc['lakes'] + doc['riverAreas']
                 if L['name'] != 'Columbia River' and not L.get('salt') and states.contains(Point(L.get('c') or L['poly'][0][0][0])))
    col_sea = doc_shape([a for a in doc['riverAreas'] if a['name'] == 'Columbia River'][0]['poly']).difference(states).area
    ok("nothing lies out on the land file's sea but the Columbia's estuary", at_sea < 1e-9, f"({at_sea:.6f} km2; the Columbia's estuary {col_sea:.0f} km2)")
    arm_shape = unary_union([doc_shape(a['poly']) for a in arms])
    not_salt, past = arm_shape.difference(salt.buffer(0.11)).area, arm_shape.difference(land_page.buffer(ARM_PAST + 0.008)).area
    ok("the arms of the sea are TIGER's salt water, under land.json's land (and up to 20 m past its shore)", not_salt < 1e-6 and past < 1e-6,
       f'({len(arms)} names, {arm_shape.area:.0f} km2 of the {salt.intersection(land_page).area:.0f} km2 of salt water that land covers; '
       f'{not_salt:.6f} km2 off the salt water, {past:.6f} further out)')
    page_sea = RECT.difference(land_page).union(arm_shape)
    open_sea = RECT.difference(land_page)
    alone = [q for q in polys(arm_shape.buffer(0.006)) if q.distance(open_sea) > 0.03]
    print(f'      waters of the arms of the sea that do not reach land.json\'s sea (all of them, 0.12 km wide or more, under '
          f'its land): {len(alone)}, {sum(true_km2(q) for q in alone):.1f} km2, the biggest {max([true_km2(q) for q in alone] or [0]):.2f} km2', flush=True)
    known = {r['name'] for r in doc['rivers']} | {L['name'] for L in doc['lakes']} | {s['name'] for s in doc['seas']}
    off_map = [r['name'] for r in doc['rivers'] if r['into'] is None]
    ok("every river's 'into' is a river, a lake or a sea of this file, or null for one that leaves the map (its end on the edge)",
       all(r['into'] in known for r in doc['rivers'] if r['into'] is not None)
       and all(min(abs(x - X0), abs(x - X1), abs(z - Z0), abs(z - Z1)) < 1e-6 for r in doc['rivers'] if r['into'] is None for x, z in [r['line'][-1]]),
       f"({sorted({r['into'] for r in doc['rivers'] if r['into'] is not None} - known)}; leaving the map: {off_map})")
    seas_ = {s['name'] for s in doc['seas']}
    short = [(r['name'], round(page_sea.distance(Point(r['line'][-1])), 2)) for r in doc['rivers'] if r['into'] in seas_]
    ok('every river into the sea ends on the sea as the page draws it (off land.json\'s land, or on an arm of the sea)',
       all(d == 0 for _, d in short), f'({len(short)} rivers; short of it, km: {[s for s in short if s[1] > 0]})')
    # the page's own reading of the lines against the guide, over the whole map (wa/js/water.js notes a river pushed
    # more than 60 m under its readings; its check fails one over 100 m in Washington)
    lake_all = unary_union([doc_shape(L['poly']) for L in doc['lakes']])
    deep = sorted(((round(w), r['name'], ll(*q)) for r in doc['rivers'] for w, q in [climb(r['line'], guide, lake_all, page_sea)] if q), reverse=True)
    ok('no river runs over 100 m under the guide\'s ground by the page\'s reading, anywhere on the map', not deep or deep[0][0] <= 100,
       f"(over 40 m: {', '.join(f'{n} {w} m near {q}' for w, n, q in deep if w > 40) or 'none'})")
    # no water drawn twice: no two records (lakes and river areas) overlap
    recs = [(L['name'], doc_shape(L['poly'])) for L in doc['lakes'] + doc['riverAreas']]
    rt = STRtree([g for _, g in recs])
    a_, b_ = rt.query([g for _, g in recs], predicate='intersects')
    twice = [(recs[i][0], recs[j][0], recs[i][1].intersection(recs[j][1]).area) for i, j in zip(a_.tolist(), b_.tolist()) if i < j]
    twice = [t for t in twice if t[2] > 1e-6]
    ok('no water is in two records (lakes, river areas and arms of the sea; 0.005 km2 in all allowed for the rounding to 10 m)', sum(t[2] for t in twice) < 0.005,
       f'({sum(t[2] for t in twice):.5f} km2: {[(a, b, round(o, 4)) for a, b, o in sorted(twice, key=lambda t: -t[2])[:4]]})')
    # lakes: open water only, and their areas those of their outlines
    stray = []
    for L in doc['lakes']:
        ps = sorted((Polygon(p[0], p[1:]) for p in L['poly']), key=lambda p: -p.area)
        stray += [L['name'] for p in ps[1:] if true_km2(p) < APART_KEEP and p.distance(ps[0]) > APART_NEAR]
    ok("every piece of a lake is its main body, or 1 km2 or more, or within 0.15 km of it", not stray, str(stray))
    thin = []
    for L in doc['lakes']:
        g = doc_shape(L['poly'])
        body = polys(wide(g))
        thin += [L['name'] for q in polys(g.difference(unary_union(body))) if q.area > 0.03 and sum(q.distance(p) < 1e-4 for p in body) < 2]
    ok('no lake has a thread narrower than 80 m (a piece of 0.03 km2 or more that shrinking by 40 m and growing back takes off, '
       'and that is no narrows between two parts of the lake)', not thin, str(sorted(set(thin))))
    off = [(L['name'], L['area'], round(true_km2(doc_shape(L['poly'])), 1)) for L in doc['lakes'] if abs(true_km2(doc_shape(L['poly'])) - L['area']) > max(0.06, 0.01 * L['area'])]
    ok("every lake's area is its outline's", not off, str(off))
    worst = 0.0
    for r in doc['rivers']:
        if r['into'] in lines:
            d = np.hypot(*(lines[r['into']] - lines[r['name']][-1]).T).min()
            worst = max(worst, d)
    ok("every tributary's last point is a corner of its parent's line", worst == 0.0, f'(worst {worst:.3f} km)')
    # lakes
    area = {L['name']: L['area'] for L in doc['lakes']}
    for nm, lo, hi in (('Lake Chelan', 125, 140), ('Lake Washington', 85, 92), ('Franklin D. Roosevelt Lake', 280, 340), ('Banks Lake', 95, 115),
                       ('Potholes Reservoir', 55, 70), ('Moses Lake', 24, 30), ('Ross Lake', 40, 50), ('Lake Ozette', 27, 32), ('Lake Crescent', 19, 22),
                       ('Riffe Lake', 40, 52), ('Lake Sammamish', 18, 21), ('Lake Whatcom', 19, 21)):
        ok(f'{nm} {lo}-{hi} km2', lo <= area.get(nm, 0) <= hi, f'({area.get(nm)})')
    # (Potholes: the books give 113 km2, the full pool. But TIGER draws it at a low pool with its dune islands, 61
    # km2 (66 with the islands under 0.05 km2 filled in, as here), and Natural Earth has 62: the check asks for what
    # the sources draw, not the books' figure.)
    ch = doc_shape([L for L in doc['lakes'] if L['name'] == 'Lake Chelan'][0]['poly'])
    far = inner_length(ch)
    ok('Lake Chelan about 80 km long', 75 <= far <= 87, f'({far:.1f} km along its middle)')
    # rivers
    def near(name, lat, lon, lim):
        d = LineString(lines[name]).distance(Point(*pt(lat, lon)))
        ok(f'{name} within {lim} km of {lat},{lon}', d <= lim, f'({d:.2f} km)')

    for what, la, lo in (('Grand Coulee Dam', 47.9567, -118.9817), ('Vantage bridge', 46.946, -119.987), ("the Snake's mouth", 46.186, -119.034),
                         ('The Dalles Dam', 45.614, -121.134), ('Bonneville Dam', 45.6443, -121.9406), ('Astoria-Megler Bridge', 46.24, -123.87)):
        near('Columbia River', la, lo, 1.5)
    col = [r for r in doc['rivers'] if r['name'] == 'Columbia River'][0]
    ok('Columbia from the north edge to the Pacific, 1,150-1,350 km', 1150 <= col['len'] <= 1350 and lines['Columbia River'][0][1] == Z0, f"({col['len']} km)")
    near('Snake River', 46.416, -117.045, 1.5)
    ok('Snake ends on the Columbia', np.hypot(*(lines['Columbia River'] - lines['Snake River'][-1]).T).min() == 0)

    def ends(name, lat, lon, lim):
        d = math.hypot(*(lines[name][-1] - np.array(pt(lat, lon))))
        ok(f'{name} ends within {lim} km of {lat},{lon}', d <= lim, f'({d:.2f} km)')

    ends('Yakima River', 46.252, -119.231, 2)
    near('Spokane River', 47.661, -117.424, 1.0)
    ends('Spokane River', 47.895, -118.335, 3)
    ends('Okanogan River', 48.10, -119.72, 3)
    ends('Cowlitz River', 46.10, -122.91, 3)
    ends('Chehalis River', 46.965, -123.81, 3)
    near('Skagit River', 48.42, -122.34, 1.0)
    # the Pend Oreille does not leave by the north edge (the brief thought it might): it crosses the border and joins
    # the Columbia at Waneta, 0.35 km north of it. What can be checked is where it crosses the border.
    po = LineString(lines['Pend Oreille River']).intersection(LineString([(X0, ZB), (X1, ZB)]))
    cross = [to_lonlat(g.x, g.y)[0] for g in getattr(po, 'geoms', [po]) if not g.is_empty]
    ok('Pend Oreille crosses the border near 117.35 W and ends on the Columbia', len(cross) == 1 and abs(cross[0] + 117.35) < 0.03, f'(at {cross})')
    # every centreline against its own area: from where the line first meets a part of the area to where it last
    # leaves it, it must stay inside (within 0.3 km)
    aw = {a['name']: doc_shape(a['poly']) for a in doc['riverAreas']}
    worst, where, lone = 0.0, '', 0
    for nm, g in aw.items():
        if nm not in lines:
            continue
        ln = LineString(lines[nm])
        pts = shapely.points(np.array([ln.interpolate(s).coords[0] for s in np.arange(0, ln.length, 0.05)]))
        for part in polys(g):
            d = shapely.distance(pts, part)
            inside = np.nonzero(d < 0.05)[0]
            if not len(inside):
                lone += 1
                continue
            m = float(d[inside[0]:inside[-1] + 1].max())
            if m > worst:
                worst, where = m, f'{nm} at {ll(*pts[inside[0] + int(np.argmax(d[inside[0]:inside[-1] + 1]))].coords[0])}'
    ok('every centreline stays inside its river area (0.3 km allowed)', worst <= 0.3, f'(worst {worst:.2f} km, {where}; {lone} side waters the line does not enter)')
    # and against all the water TIGER maps: how far does a line ever stray from mapped water (the jumps over gaps)
    fresh_all = STRtree([p['g'] for p in P if p['body'][0] != 'salt'])
    lt = STRtree(lgeoms)
    for r in doc['rivers']:
        ln = LineString(lines[r['name']])
        pts = shapely.points(np.array([ln.interpolate(s).coords[0] for s in np.arange(0, ln.length, 0.1)]))
        pts = pts[shapely.get_y(pts) > ZB] if r['name'] != 'Fraser River' else pts[:0]         # south of the border only
        if not len(pts):
            continue
        d = np.minimum(fresh_all.query_nearest(pts, return_distance=True, all_matches=False)[1], lt.query_nearest(pts, return_distance=True, all_matches=False)[1])
        notes.setdefault(r['name'], {})['stray'] = float(d.max())
        notes[r['name']]['far'] = float((d > 0.15).mean())
    far = sorted(((v.get('stray', 0), k) for k, v in notes.items()), reverse=True)[:6]
    print('      farthest from any mapped water, km:', ', '.join(f'{k} {v:.2f}' for v, k in far), flush=True)
    jumped = sorted(((v.get('jump', 0), k) for k, v in notes.items() if v.get('jump', 0) > 0.5), reverse=True)
    print('      jumps over gaps, km in all:', ', '.join(f'{k} {v:.1f}' for v, k in jumped) or 'none over 0.5', flush=True)
    borrowed = sorted(((v.get('other', 0), k) for k, v in notes.items() if v.get('other', 0) > 0.05), reverse=True)
    print('      share of the path on water not named for the river:', ', '.join(f'{k} {v:.0%}' for v, k in borrowed) or 'none over 5%', flush=True)
    # seas: on TIGER's salt water of that name; and off the land (the states' land less TIGER's salt water, and
    # Natural Earth's land for Canada)
    land_us = states.difference(salt)
    canada = read_canada(states).difference(salt)
    for (nm, (la, lo), tig), s in zip(SEAS, doc['seas']):
        q = Point(*s['c'])
        good = not land_us.contains(q) and not canada.contains(q) and X0 < q.x < X1 and Z0 < q.y < Z1
        on = sorted({p['name'] for p in P if p['body'][0] == 'salt' and p['g'].contains(q)})
        if tig is not None:
            good = good and any(t in on for t in tig)
        where = f'{land_us.distance(q):.1f} km off the land'
        if states.contains(q):                                       # under the land file's land: then it must be on an arm written here
            arm = [a['name'] for a in arms if doc_shape(a['poly']).contains(q)]
            good = good and bool(arm)
            where += f"; inside the land file's land, on the arm of the sea {arm}"
        ok(f'{nm} label on salt water', good and land_us.distance(q) >= 1.0, f'(TIGER: {on}; {where})')
    npts = sum(len(r) for L in doc['lakes'] + doc['riverAreas'] for p in L['poly'] for r in p) + sum(len(r['line']) for r in doc['rivers'])
    ok('about 30,000 points at most', npts <= 33000, f'({npts})')
    # every county of Oregon and Idaho that reaches into the map is read
    d = unzip(fetch('https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_county_500k.zip'))
    sf = shapefile.Reader(str(d / 'cb_2023_us_county_500k.shp'))
    unread = [sr.record['GEOID'] for sr in sf.iterShapeRecords() if sr.record['STATEFP'] in ('41', '16') and in_bbox(sr.shape.bbox)
              and flat(shape(sr.shape.__geo_interface__)).intersects(RECT) and sr.record['GEOID'] not in OREGON + IDAHO + AREAS_ONLY]
    ok('every county of Oregon and Idaho on the map is read', not unread, str(unread))
    say('all checks pass' if not bad else f'{len(bad)} CHECKS FAIL: ' + '; '.join(bad))
    return bad


# ───────────────────────────── 8. PICTURES ─────────────────────────────
def pictures(doc, salt, states):
    """check pictures into WA_DEBUG: the whole map at 2 px a km, and two closer looks at 6"""
    from PIL import Image, ImageDraw
    land = states.difference(salt)
    land_ne = read_canada(states)
    lk = [(L['name'], doc_shape(L['poly'])) for L in doc['lakes']]
    ra = [doc_shape(a['poly']) for a in doc['riverAreas'] if not a.get('salt')]
    arms = [doc_shape(a['poly']) for a in doc['riverAreas'] if a.get('salt')]
    for fn, (x0, z0, x1, z1), s in (('water_all.png', (X0, Z0, X1, Z1), 2), ('water_basin.png', (50, -100, 200, 60), 6),
                                    ('water_sound.png', (-160, -160, 0, 40), 6)):
        im = Image.new('RGB', (int((x1 - x0) * s), int((z1 - z0) * s)), (28, 48, 84))
        d = ImageDraw.Draw(im)
        bb = box(x0, z0, x1, z1)

        def fill(g, col, hole):
            for p in polys(g.intersection(bb)):
                d.polygon([((x - x0) * s, (z - z0) * s) for x, z in p.exterior.coords], fill=col)
                for h in p.interiors:
                    d.polygon([((x - x0) * s, (z - z0) * s) for x, z in h.coords], fill=hole)

        fill(land_ne, (120, 120, 112), (28, 48, 84))
        fill(land, (140, 140, 132), (28, 48, 84))
        for g in arms:
            fill(g, (30, 150, 140), (140, 140, 132))
        for g in ra:
            fill(g, (70, 150, 235), (140, 140, 132))
        for nm, g in lk:
            fill(g, (40, 110, 220), (140, 140, 132))
        for r in sorted(doc['rivers'], key=lambda r: -r['rank']):
            col, wd = {1: ((255, 60, 40), 3), 2: ((255, 190, 0), 2), 3: ((255, 255, 255), 1)}[r['rank']]
            d.line([((x - x0) * s, (z - z0) * s) for x, z in r['line']], fill=col, width=wd if s < 4 else wd)
            if s >= 4:
                for x, z in r['line']:
                    if x0 < x < x1 and z0 < z < z1:
                        d.point(((x - x0) * s, (z - z0) * s), fill=(0, 0, 0))
        for q in doc['seas']:
            x, z = q['c']
            if x0 < x < x1 and z0 < z < z1:
                d.ellipse([(x - x0) * s - 3, (z - z0) * s - 3, (x - x0) * s + 3, (z - z0) * s + 3], fill=(255, 0, 255))
                d.text(((x - x0) * s + 5, (z - z0) * s - 5), q['name'], fill=(255, 200, 255))
        if s >= 4:
            for nm, g in lk:
                p = g.representative_point()
                if bb.contains(p):
                    d.text(((p.x - x0) * s + 3, (p.y - z0) * s - 5), nm, fill=(255, 255, 255))
            for r in doc['rivers']:
                c = r['line'][len(r['line']) // 2]
                if x0 < c[0] < x1 and z0 < c[1] < z1:
                    d.text(((c[0] - x0) * s + 3, (c[1] - z0) * s + 2), r['name'], fill=(255, 230, 120))
        im.save(os.path.join(DEBUG, fn))
        say('picture', os.path.join(DEBUG, fn))


if __name__ == '__main__':
    main()
