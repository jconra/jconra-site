# THE FRESH WATER AND THE NAMES OF THE SALT WATER: makes water.json (lakes, wide rivers as areas, river centrelines,
# and label points for the sea). Everything is in the map's own km (proj.py): [x, z] pairs, two decimals.
#
# Where it comes from:
#   - US Census TIGER/Line 2023 "area water", one file per county (www2.census.gov/geo/tiger/TIGER2023/AREAWATER):
#     every lake, reservoir, bay and wide river as an outline, split at county lines and often named differently on
#     the two sides (one bank's county says 'Columbia Riv', the other 'Franklin D Roosevelt Lk').
#   - TIGER/Line 2023 "linear water" (.../LINEARWATER): the single-line streams. A county draws a river EITHER as a
#     line OR as an area, stretch by stretch, so a centreline has to be threaded through both.
#   - Natural Earth 10m rivers and lakes (naturalearth.s3.amazonaws.com/10m_physical, public domain), only for
#     British Columbia, where the Census has nothing: generalised lines, good to a km or two.
#
# How:
#   1. PIECES. Read every county's outlines, lay them flat, and sort each into salt (bays, sounds, the ocean),
#      river (named like one, or a named pool of one) or lake.
#   2. BODIES. Pieces that are really one water are joined: the same name touching, the two halves either side of a
#      county line down the middle of a reservoir, a bay with its lake, an unnamed piece with its biggest neighbour.
#   3. LAKES are the lake bodies of 1.5 km2 or more in Washington (5 km2 or more elsewhere, flagged out).
#   4. RIVER AREAS are the river bodies, kept only where the river is wide (about 80 m or more).
#   5. CENTRELINES. For each river a cheapest path is found on a fine grid (20 m; 40 m for the two great rivers)
#      laid over the river's own lines and areas, from its far end to its mouth; in open water the path is drawn
#      to the middle (cells far from shore are cheap). Lakes on the way are part of the path. A tributary ends
#      exactly on a point of its parent's line.
#   6. SEAS are label points written here by hand and checked to lie on TIGER's salt water of that name.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 water.py      (WA_CACHE says where downloads are kept;
#       WA_DEBUG, if set, is a folder that gets check pictures of the layers)
import collections
import json
import math
import os
import re
import sys
import time

import numpy as np
import shapefile
import shapely
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

from fetch import fetch, unzip
from proj import BBOX, CELL, H, LAT0, W, X0, X1, Z0, Z1, r2, to_lonlat, to_map

MADE = '2026-11-30'
SOURCE = ('Lakes, river areas and river lines: US Census Bureau TIGER/Line Shapefiles 2023 (area and linear '
          'hydrography). Rivers and lakes in British Columbia: Natural Earth 10m physical vectors, v5.1 (public domain).')
TIGER = 'https://www2.census.gov/geo/tiger/TIGER2023/'
NE = 'https://naturalearth.s3.amazonaws.com/10m_physical/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'water.json')
DEBUG = os.environ.get('WA_DEBUG')

# the counties read (5-digit FIPS): all 39 of Washington, the Oregon counties along the Columbia (and Clackamas for
# the Willamette, Wallowa and Union for the Snake and the Grande Ronde), the Idaho counties along the border (and
# Idaho County for the Snake above the Salmon)
WA = ['53%03d' % n for n in range(1, 78, 2)]
OREGON = ['41007', '41009', '41051', '41027', '41065', '41055', '41021', '41049', '41059', '41005', '41063']
IDAHO = ['16017', '16055', '16009', '16057', '16069', '16049']
LINE_ONLY = ['41061']                                  # Union County, Oregon: no area water wanted, only the Grande Ronde's line
# counties with a sea shore: only here is TIGER's "bay, estuary, sound" class (H2051) salt; inland it marks lake coves
SEA_COUNTIES = {'53009', '53031', '53027', '53049', '53069', '53073', '53057', '53061', '53033', '53053', '53067',
                '53045', '53035', '53029', '53055', '41007'}

RECT = box(X0, Z0, X1, Z1)
t0 = time.time()


def say(*a):
    print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)


def flat(g):
    """a shapely shape in degrees -> the same shape in map km"""
    return shapely.transform(g, lambda a: np.column_stack(to_map(a[:, 0], a[:, 1])))


def true_km2(g):
    """true area (km2) of a shape in map km: the map stretches east-west by cos(LAT0)/cos(latitude), so each point's
    x is pulled back by that much first (which makes an equal-area map of it)"""
    if g.is_empty:
        return 0.0
    def f(a):
        lat = LAT0 - a[:, 1] / (to_map(0, LAT0 - 1)[1])          # z -> degrees of latitude (KZ km per degree)
        return np.column_stack((a[:, 0] * np.cos(np.radians(lat)) / math.cos(math.radians(LAT0)), a[:, 1]))
    return shapely.transform(g, f).area


def in_bbox(b):
    """does a shapefile bounding box (degrees) touch the map's rectangle?"""
    return not (b[2] < BBOX[0] or b[0] > BBOX[2] or b[3] < BBOX[1] or b[1] > BBOX[3])


# ───────────────────────────── 1. PIECES ─────────────────────────────
# TIGER shortens words; the full words, for the names written out
WORDS = {'Lk': 'Lake', 'Lks': 'Lakes', 'Riv': 'River', 'Crk': 'Creek', 'Cnl': 'Canal', 'Chnnl': 'Channel',
         'Psge': 'Passage', 'Inlt': 'Inlet', 'Hbr': 'Harbor', 'Cv': 'Cove', 'Frk': 'Fork', 'Fk': 'Fork',
         'Res': 'Reservoir', 'Pd': 'Pond', 'Slu': 'Slough', 'Mtn': 'Mountain', 'Mt': 'Mount', 'Pt': 'Point',
         'St': 'Saint', 'Is': 'Island', 'N': 'North', 'S': 'South', 'E': 'East', 'W': 'West', 'Br': 'Branch',
         'Holw': 'Hollow', 'Cyn': 'Canyon', 'Snd': 'Sound', 'Spg': 'Spring', 'Spgs': 'Springs', 'Mc': 'Mc'}
# names better known another way round than TIGER has them
NICE = {'Franklin D Roosevelt Lk': 'Franklin D. Roosevelt Lake', 'Ozette Lk': 'Lake Ozette', 'Lake-Crescent': 'Lake Crescent',
        "Coeur D'Alene Lake": "Lake Coeur d'Alene", 'Quinault Lk': 'Lake Quinault', 'Mc Kay Reservoir': 'McKay Reservoir'}


def full_name(n):
    if n in NICE:
        return NICE[n]
    return ' '.join(WORDS.get(w, w) for w in n.split())


RIVERISH = re.compile(r'(Riv|Crk|Slough|Slu|Chnnl|Waterway|Frk|Cnl|Wasteway|Ditch|Drain)$')
BAYISH = re.compile(r'(Bay|Cv|Arm|Horn|Beach|Narrows|Hole)$|^(North|South|East|West) End |^(Devils Punch Bowl|Osborn Bay Lk|Little Kachess Lk)$')
# reservoir pools that are simply a wide river behind a dam: they belong to the river. (name, counties or None)
POOLS = {
    'Lk Wallula': 'Columbia Riv', 'Lk Umatilla': 'Columbia Riv', 'Lk Celilo': 'Columbia Riv', 'Lk Bonneville': 'Columbia Riv',
    'Wanapum Lk': 'Columbia Riv', 'Priest Rapids Lk': 'Columbia Riv', 'Lk Entiat': 'Columbia Riv', 'Lk Pateros': 'Columbia Riv',
    'Rufus Woods Lk': 'Columbia Riv', 'Rock Island Pool': 'Columbia Riv',
    'Lk Sacajawea': 'Snake Riv', 'Lk Herbert G West': 'Snake Riv', 'Lk Bryan': 'Snake Riv', 'Lower Granite Lk': 'Snake Riv',
}
POOLS_IN = {('Long Lk', c): 'Spokane Riv' for c in ('53063', '53065', '53043')}       # Long Lake (Lake Spokane), not the other Long Lakes
# the bays of the Columbia's estuary stay with the river (the brief: "as far as the bar"); side channels and delta
# arms go with their main river
TO_RIVER = {
    'Baker Bay': 'Columbia Riv', 'Grays Bay': 'Columbia Riv', 'Youngs Bay': 'Columbia Riv', 'Cathlamet Bay': 'Columbia Riv',
    'Prairie Chnnl': 'Columbia Riv', 'Cathlamet Chnnl': 'Columbia Riv', 'Clifton Chnnl': 'Columbia Riv',
    'South Chnnl': 'Columbia Riv', 'Carrolls Chnnl': 'Columbia Riv',
    'North Fork Skagit Riv': 'Skagit Riv', 'South Fork Skagit Riv': 'Skagit Riv',
    'Ebey Slough': 'Snohomish Riv', 'Steamboat Slough': 'Snohomish Riv', 'Union Slough': 'Snohomish Riv',
    'Hat Slough': 'Stillaguamish Riv', 'West Pass Stillaguamish Riv': 'Stillaguamish Riv',
    'South Pass Stillaguamish Riv': 'Stillaguamish Riv',
    'Duwamish Waterway': 'Duwamish Riv', 'Puyallup Waterway': 'Puyallup Riv',
}
# bay-class pieces in sea counties that are fresh all the same: (name, county) -> the lake they are a bay of
FRESH_BAYS = {('Union Bay', '53033'), ('Portage Bay', '53033')}
# pieces TIGER classes as fresh that are arms of the sea
SALT_NAMES = {'Long Island Slough'}


# Franklin D. Roosevelt Lake is the Columbia from Grand Coulee Dam (47.957 N, 118.982 W) to the border, with the
# Spokane's drowned valley up to Little Falls Dam (117.917 W); half of its pieces are named for the rivers. A piece
# of the Columbia or the Spokane whose middle lies in this reach is the lake's.
def in_roosevelt(key, lon, lat):
    if key == 'Columbia Riv':
        return lon > -118.88 or (lon > -118.985 and lat < 47.957)
    if key == 'Spokane Riv':
        return lon < -117.917
    return False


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
    if RIVERISH.search(name):
        return 'river', name
    return 'lake', name


def read_pieces():
    out = []
    for c in WA + OREGON + IDAHO:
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
            if kind == 'river' and key in ('Columbia Riv', 'Spokane Riv') and c in ('53019', '53065', '53043', '53047', '53025'):
                q = g.representative_point()
                if in_roosevelt(key, *to_lonlat(q.x, q.y)):
                    kind, key = 'lake', 'Franklin D Roosevelt Lk'
            out.append(dict(c=c, name=r['FULLNAME'], m=r['MTFCC'], g=g, a=g.area, per=g.length, kind=kind, key=key))
    return out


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
    """join the pieces into whole waters; returns (lakes, rivers, salt): lakes a list of dicts, rivers {key: shape},
    salt one shape"""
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
    halves = []
    for i, lst in nb.items():
        pi = P[i]
        if salt[i]:
            continue
        for j, s, o in lst:
            pj = P[j]
            if salt[j] or j < i:
                continue
            small = min(pi['a'], pj['a'])
            if pi['kind'] == 'lake' and (pi['kind'], pi['key']) == (pj['kind'], pj['key']):
                S.join(i, j)                                         # the same lake, cut at a county line
            elif o > 0.02 * small:
                S.join(i, j)                                         # one drawn over the other (a bay over its lake)
            elif 'lake' in (pi['kind'], pj['kind']) and pi['kind'] != 'none' and pj['kind'] != 'none' \
                    and s >= max(1.5, 6 * min(2 * pi['a'] / pi['per'], 2 * pj['a'] / pj['per'])):
                S.join(i, j)                                         # two halves either side of a county line in mid water:
                halves.append((pi['name'], pi['c'], round(pi['a'], 1), pj['name'], pj['c'], round(pj['a'], 1), round(s, 1)))
    # a bay joins the lake it opens on; an unnamed piece joins whatever it shares most shore with (the sea included)
    order = sorted(range(len(P)), key=lambda i: -P[i]['a'])
    for rounds in range(4):
        for i in order:
            p = P[i]
            if salt[i] or not nb.get(i):
                continue
            bay = p['kind'] == 'lake' and BAYISH.search(p['name'])
            if p['kind'] != 'none' and not bay:
                continue
            cands = [(s + 1000 * o, j) for j, s, o in nb[i] if not (bay and (salt[j] or P[j]['kind'] == 'river'))]
            if not cands:
                continue
            _, j = max(cands)
            if salt[j]:
                salt[i] = True
            else:
                S.join(i, j)
    for h in halves:
        if h[0] != h[3]:
            print('   halves:', h)
    groups = collections.defaultdict(list)
    for i in range(len(P)):
        if not salt[i]:
            groups[S.find(i)].append(i)
    lakes, rivers = [], collections.defaultdict(list)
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
        total = sum(named.values())
        g = unary_union([P[i]['g'] for i in members])
        if lake_names and (sum(lake_names.values()) >= 0.25 * total or not river_keys):
            kind, name = 'lake', max(lake_names, key=lake_names.get)
        elif river_keys:
            kind, name = 'river', max(river_keys, key=river_keys.get)
        else:
            kind = 'lake'
            bays = {k[1]: v for k, v in named.items()}
            name = max(bays, key=bays.get) if bays else ''
        for i in members:
            P[i]['body'] = (kind, name)
        if kind == 'river':
            rivers[name].append(g)
        else:
            res = sum(P[i]['a'] for i in members if P[i]['m'] == 'H2040') > 0.5 * sum(P[i]['a'] for i in members)
            lakes.append(dict(tiger=name, g=g, wa=any(P[i]['c'].startswith('53') for i in members), res=res,
                              counties=sorted({P[i]['c'] for i in members})))
    rivers = {k: unary_union(v) for k, v in rivers.items()}
    salt_shape = unary_union([P[i]['g'] for i in range(len(P)) if salt[i]])
    return lakes, rivers, salt_shape


if __name__ == '__main__':
    P = read_pieces()
    say(len(P), 'pieces of area water on the map')
    lakes, rivers, salt = bodies(P)
    say(len(lakes), 'lake bodies,', len(rivers), 'river bodies; salt', round(salt.area), 'km2')
    import pickle
    if DEBUG:
        pickle.dump(dict(lakes=lakes, rivers=rivers, salt=salt, P=P), open(os.path.join(DEBUG, 'stageA.pkl'), 'wb'))
    for L in sorted(lakes, key=lambda L: -L['g'].area):
        a = true_km2(L['g'].intersection(RECT))
        if a >= 1.5 and (not L['tiger'] or a > 100):
            c = L['g'].representative_point()
            lo, la = to_lonlat(c.x, c.y)
            print(f"  lake {a:8.1f} {'WA ' if L['wa'] else 'out'} {'res ' if L['res'] else 'lake'} {full_name(L['tiger'])!r:36} {' '.join(L['counties'])}  at {la:.3f},{lo:.3f}")
    for k, g in sorted(rivers.items(), key=lambda kv: -kv[1].area):
        a = true_km2(g.intersection(RECT))
        if a >= 0.8:
            print(f'  river {a:8.1f} {full_name(k)!r}')
