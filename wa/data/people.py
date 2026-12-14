# THE PEOPLE. Makes two files beside this one:
#   places.json     every city, town and census-designated place in Washington (639 of them) with the people counted
#                   there in 2020, the latest estimate, where it stands on the map, its county and its congressional
#                   district; the people in each district and in each county; a few towns over the border, for
#                   bearings; and the name of the picture below
#   pop.<mark>.png  where people live: the people counted in each half-km cell of the map's grid (proj.py), one
#                   pixel a cell, row 0 the north edge, people = R * 256 + G (blue is 0). <mark> is the first ten
#                   hex digits of the file's SHA-256: the site keeps a picture for a year, so a changed picture has
#                   to have a new name. The older picture is deleted.
#
# Sources, all the U.S. Census Bureau's (public domain):
#   2020 Census Redistricting Data (P.L. 94-171) for Washington. Only its "geographic header" is read: one row for
#     every piece of ground the count was added up for, from the whole state down to the 158,093 blocks (a city
#     block, or a stretch of country between roads and streams), each with its codes, its name, the people counted
#     in it on 1 April 2020 and a point inside it (the Census's "internal point").
#     https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Washington/wa2020.pl.zip
#   118th Congress block equivalency file (2023): every 2020 block's number and the congressional district it is in
#     (the lines first used in 2022 and kept for the 119th Congress).
#     https://www2.census.gov/programs-surveys/decennial/rdo/mapping-files/2023/118-congressional-district-bef/cd118.zip
#   Population Estimates Program, city and town totals, Vintage 2025: the people reckoned to live in each
#     incorporated city and town on 1 July of every year since the count. The last year's column is used.
#     https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_53.csv
#   Cartographic boundary file 2023, states, 1:500,000 (clipped to the shoreline): the land of Washington, Oregon
#     and Idaho. Nothing is drawn from it: it is only used to check where the towns stand.
#     https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip
# and two files of this folder, made before this one: land.json (shapes.py), the land as the page draws it, and
# water.json (water.py), its lakes, rivers and arms of the sea.
#
# A place's fields: name, kind ('city' | 'town' | 'cdp'), pop, est (cities and towns), x, z, county (its name),
# cd (the district most of its people live in), cds (only for a place split between districts: { district: share },
# written biggest first, but JSON readers hand whole-number keys back in rising order, so the order means nothing:
# cd is the main district), geoid, fips (its county's five-figure number, the key of countyPop).
#
# How:
#   1  The header has no column names. They are written out below in the order of the Census's record layout, and
#      proved on rows whose numbers are known: the state, King County and Seattle.
#   2  Every block's inside point is laid flat (proj.to_map) and rounded to the 10 m the files keep. Every block
#      gets its district from the equivalency file. A district's people and a county's are the sums of their blocks.
#   3  A place is a city or a town (it has a government) or a census-designated place (CDP: a settlement without
#      one, which the Census draws a line round so that it can be counted). Its people are its own row's. Its
#      county is the one most of its people live in, and so is its district ("cd"); when a second district holds
#      5% of them or more, "cds" gives each district's share. "est" is the latest estimate, which only cities and
#      towns have.
#   4  WHERE A PLACE STANDS. First the middle of its people: the average of its blocks' inside points, each
#      weighted by the people counted in that block. The plain middle will not do for a map: a town built round a
#      bay, a lake or a river has its middle in the water (Birch Bay's is 670 m out to sea; by the Census's own
#      water outlines 18 middles are wet), Seattle's is 390 m from the nearest block with anybody in it, and Roy's
#      is on ground that is not Roy's, in another district. So the place is put on the nearest of its own blocks
#      that has people in it and lies in its own district: on that block's inside point. The move is 140 m for the
#      usual place and never more than 1.2 km, and it means a place always stands where its own people live, in its
#      own district, in a cell of the picture that has people in it. A block whose point lies on water.json's
#      water (a lake, a river's area or an arm of the sea) is passed over: Lake Cavanaugh's middle and its
#      nearest blocks are out on the lake. (One point is still wet by the Census's finer outlines: Lake Holm's
#      block has a pond in it.)
#   5  The picture: a block's people are all put in the cell its inside point falls in. A country block can be
#      bigger than a cell, so this is an impression of where people live, not a survey. A cell that touches none
#      of land.json's land (its shore is simplified, so a waterside block can fall a cell off it: some 70 people)
#      gives its people to the nearest cell that does.
#   6  The towns over the border are a short list written by hand (CONTEXT, below), with round numbers of people.
#   7  Everything is checked on what the two files will say, and nothing is written if a check fails.
#
# THE TEN DISTRICTS DO NOT HOLD THE SAME NUMBER OF PEOPLE by this count: they run from 768,710 to 774,871. The state
# drew them equal (770,528 each, give or take one) on its own version of the count, in which people held in the
# state's prisons, and in a few of its other institutions, are counted at their last home addresses (RCW
# 44.05.140). So the three districts with the state prisons are over here (5: Connell, Walla Walla, Airway Heights;
# 6: Aberdeen, Shelton, Purdy, Clallam Bay; 1: Monroe) and the other seven under. The sums below are the plain
# census count, and the same as the Census Bureau's own (DISTRICTS_2020).
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 people.py     (needs numpy, Pillow, shapely 2 and pyshp; the
#       four sources, 66 MB, are fetched once into fetch.py's cache)
import collections
import csv
import hashlib
import io
import json
import math
import pathlib
import re
import struct
import zipfile

import numpy as np
import rasterio
import shapefile
import shapely
from PIL import Image
from rasterio import features
from shapely.geometry import Polygon, shape
from scipy import ndimage

from fetch import fetch, unzip
from proj import CELL, H, W, X0, X1, Z0, Z1, r2, to_map
from rasters import png_bytes

CENSUS = 'https://www2.census.gov/'
COUNT = CENSUS + 'programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Washington/wa2020.pl.zip'
DISTRICTS = CENSUS + 'programs-surveys/decennial/rdo/mapping-files/2023/118-congressional-district-bef/cd118.zip'
ESTIMATES = CENSUS + 'programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_53.csv'
STATES = CENSUS + 'geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip'

MADE = '2026-12-01'
TOTAL = 7705281                                          # the people counted in Washington on 1 April 2020
SPLIT = 0.05                                             # a second district is told when it has this share of a place
OFF_LAND = 0.3                                           # km: no place may stand further off the Census's land
HERE = pathlib.Path(__file__).resolve().parent

# The header's 97 columns, in the order of the Census's record layout ("2020 Census State Redistricting Data
# (Public Law 94-171) Summary File", technical documentation, the geographic header record). Read here:
# SUMLEV (what kind of ground the row is: 040 the state, 050 a county, 160 a place, 750 a block), GEOCODE (its
# number), COUNTY and PLACE (the county and the place a block is in; 99999 = in no place), BASENAME and NAME,
# AREALAND (m2), POP100 (the people counted), INTPTLAT and INTPTLON (the point inside it, degrees).
COLUMNS = ('FILEID STUSAB SUMLEV GEOVAR GEOCOMP CHARITER CIFSN LOGRECNO GEOID GEOCODE REGION DIVISION STATE STATENS '
           'COUNTY COUNTYCC COUNTYNS COUSUB COUSUBCC COUSUBNS SUBMCD SUBMCDCC SUBMCDNS ESTATE ESTATECC ESTATENS '
           'CONCIT CONCITCC CONCITNS PLACE PLACECC PLACENS TRACT BLKGRP BLOCK AIANHH AIHHTLI AIANHHFP AIANHHCC '
           'AIANHHNS AITS AITSFP AITSCC AITSNS TTRACT TBLKGRP ANRC ANRCCC ANRCNS CBSA MEMI CSA METDIV NECTA NMEMI '
           'CNECTA NECTADIV CBSAPCI NECTAPCI UA UATYPE UR CD116 CD118 CD119 CD120 CD121 SLDU18 SLDU22 SLDU24 SLDU26 '
           'SLDU28 SLDL18 SLDL22 SLDL24 SLDL26 SLDL28 VTD VTDI ZCTA SDELM SDSEC SDUNI PUMA AREALAND AREAWATR BASENAME '
           'NAME FUNCSTAT GCUNI POP100 HU100 INTPTLAT INTPTLON LSADC PARTFLAG UGA').split()
READ = ('SUMLEV', 'GEOCODE', 'COUNTY', 'PLACE', 'BASENAME', 'NAME', 'AREALAND', 'POP100', 'INTPTLAT', 'INTPTLON')
Row = collections.namedtuple('Row', [c.lower() for c in READ])

# The Census Bureau's own sums of the 2020 count over the ten districts, to prove the blocks were put in the right
# ones. From its 118th Congressional District Summary File (2023), the rows for whole districts (SUMLEV 500) in
# https://www2.census.gov/programs-surveys/decennial/2020/data/118th-congressional-district-summary-file/Washington/wa2020.cd18.zip
DISTRICTS_2020 = {1: 772031, 2: 769105, 3: 769308, 4: 768710, 5: 774871,
                  6: 773278, 7: 769663, 8: 769847, 9: 768838, 10: 769630}

# 2020 counts known beforehand (the Census's published figures for the state's biggest cities and a few more): the
# file has to say the same
KNOWN = {'Seattle': 737015, 'Spokane': 228989, 'Tacoma': 219346, 'Vancouver': 190915, 'Bellevue': 151854,
         'Kent': 136588, 'Everett': 110629, 'Renton': 106785, 'Spokane Valley': 102976, 'Federal Way': 101030,
         'Yakima': 96968, 'Kirkland': 92175, 'Bellingham': 91482, 'Auburn': 87256, 'Kennewick': 83921,
         'Pasco': 77108, 'Olympia': 55605, 'Pullman': 32901}

# THE TOWNS OVER THE BORDER, for bearings: written by hand. (name, region, the latitude and longitude of the town's
# centre, people). The people are those of the town itself, not of the towns grown up round it, at the 2020 census
# (Oregon, Idaho) or Canada's of 2021 (British Columbia), rounded to the nearest thousand (hundred, under 10,000):
# near enough for the size of a symbol, and marked "approx" in the file. Each centre was compared with the Census's
# gazetteer, Natural Earth's towns and GeoNames, and each count with the Census's or Statistics Canada's.
#   Surrey's point is the middle of the city: its north end, with the city hall, runs off the map's north edge.
#   Nanaimo and Chilliwack stand only 1.2 km inside that edge. Nanaimo's point is a kilometre inland of its
#   harbour-side centre: British Columbia's shore is drawn coarsely on the map (land.json), and the harbour front
#   would stand in the sea.
#   Sandpoint, Idaho, would be 7 km beyond the east edge, so it is not here.
CONTEXT = [
    ('Portland', 'OR', 45.515, -122.678, 653000), ('Gresham', 'OR', 45.500, -122.431, 114000),
    ('Hillsboro', 'OR', 45.523, -122.990, 106000), ('Beaverton', 'OR', 45.487, -122.804, 97000),
    ('Hood River', 'OR', 45.709, -121.515, 8300), ('The Dalles', 'OR', 45.601, -121.184, 16000),
    ('Hermiston', 'OR', 45.840, -119.289, 19000), ('Pendleton', 'OR', 45.672, -118.789, 17000),
    ('Astoria', 'OR', 46.189, -123.831, 10000),
    ('Lewiston', 'ID', 46.417, -117.018, 34000), ('Moscow', 'ID', 46.732, -117.000, 25000),
    ("Coeur d'Alene", 'ID', 47.678, -116.780, 55000), ('Post Falls', 'ID', 47.718, -116.952, 38000),
    ('Victoria', 'BC', 48.428, -123.365, 92000), ('Nanaimo', 'BC', 49.166, -123.955, 100000),
    ('Duncan', 'BC', 48.779, -123.708, 5000), ('Abbotsford', 'BC', 49.050, -122.305, 154000),
    ('Chilliwack', 'BC', 49.166, -121.953, 93000), ('Surrey', 'BC', 49.106, -122.825, 568000),
    ('White Rock', 'BC', 49.024, -122.800, 22000), ('Osoyoos', 'BC', 49.032, -119.468, 5600),
    ('Trail', 'BC', 49.097, -117.712, 7900), ('Grand Forks', 'BC', 49.033, -118.440, 4100),
]


# ── small tools ──
def header_rows():
    """the header's rows for the state, the counties, the places and the blocks: only the columns in READ"""
    at, kind = [COLUMNS.index(c) for c in READ], COLUMNS.index('SUMLEV')
    out = []
    # (read straight out of the zip: the three other files in it, 210 MB opened out, are tables not wanted here)
    with zipfile.ZipFile(fetch(COUNT)) as z, z.open('wageo2020.pl') as f:
        for line in io.TextIOWrapper(f, encoding='ascii', newline=''):
            cells = line.rstrip('\r\n').split('|')
            assert len(cells) == len(COLUMNS), 'a row of the header has not the 97 columns of the layout'
            assert cells[0] == 'PLST' and cells[1] == 'WA', 'a row of the header is not Washington\'s'
            if cells[kind] in ('040', '050', '160', '750'):
                out.append(Row(*(cells[k] for k in at)))
    return out


def flat(geo):
    """a shape in degrees -> the same shape in map km (every corner through proj.to_map)"""
    return shapely.transform(geo, lambda a: np.column_stack(to_map(a[:, 0], a[:, 1])))


def on_grid(a):
    """coordinates rounded as the files keep them (proj.r2: 10 m)"""
    return np.array([r2(v) for v in a.tolist()])


def most(counts):
    """the key with the biggest count (the smaller key, if two are level)"""
    return min(counts, key=lambda k: (-counts[k], k))


def shares(counts):
    """{district: people} -> {district: its share of them}, the district with most people first, to two decimals
    that add up to exactly 1: every share is cut down to whole hundredths, and the hundredths left over go one each
    to the shares cut most. A district left with no hundredth at all is dropped."""
    total = sum(counts.values())
    true = {d: 100 * n / total for d, n in counts.items()}
    out = {d: math.floor(v) for d, v in true.items()}
    for d in sorted(true, key=lambda d: (out[d] - true[d], d))[:100 - sum(out.values())]:
        out[d] += 1
    return {str(d): out[d] / 100 for d in sorted(counts, key=lambda d: (-counts[d], d)) if out[d]}


def cell_of(x, z):
    """the picture's cell a point is in: (row, column), row 0 along the north edge"""
    return int(math.floor((z - Z0) / CELL)), int(math.floor((x - X0) / CELL))


def png_chunks(data):
    """the names of the parts (chunks) a PNG file is made of, in order"""
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG file'
    out, k = [], 8
    while k < len(data):
        size, name = struct.unpack('>I4s', data[k:k + 8])
        out.append(name.decode('ascii'))
        k += 12 + size                                   # 4 bytes of length, 4 of name, the data, 4 of checksum
    return out


# ── 1  the header, and the proof that its columns are where the layout says ──
rows = header_rows()
by_kind = collections.defaultdict(list)
for r in rows:
    by_kind[r.sumlev].append(r)
(state,), counties, towns, blocks = (by_kind[k] for k in ('040', '050', '160', '750'))
king = next(r for r in counties if r.county == '033')
seattle = next(r for r in towns if r.place == '63000')
proof = {(state.name, int(state.pop100)): ('Washington', TOTAL),
         (king.name, int(king.pop100)): ('King County', 2269675),
         (seattle.name, int(seattle.pop100)): ('Seattle city', 737015)}       # what the row says: what is known
assert all(got == want for got, want in proof.items()), f'the header\'s columns are not where the layout says: {proof}'
assert 172000 < int(state.arealand) / 1e6 < 172300, 'the land-area column is not where the layout says'   # 172,118 km2
assert len(counties) == 39 and all(r.name == r.basename + ' County' for r in counties)

# ── 2  the blocks: people, inside point, county, place, district ──
n_blocks = len(blocks)
people = np.array([int(r.pop100) for r in blocks])
bx, bz = to_map(np.array([float(r.intptlon) for r in blocks]), np.array([float(r.intptlat) for r in blocks]))
bx, bz = on_grid(bx), on_grid(bz)                        # from here on a block's point is what the files could say
assert people.sum() == TOTAL and (people >= 0).all(), 'the blocks do not add up to the state'
assert all(r.geocode[:5] == '53' + r.county and len(r.geocode) == 15 for r in blocks)

with zipfile.ZipFile(fetch(DISTRICTS)) as z:             # (Washington's file only: the zip holds every state's)
    table = list(csv.reader(io.StringIO(z.read('53_WA_CD118.txt').decode('ascii')), skipinitialspace=True))
assert table[0] == ['GEOID', 'CDFP'], 'the equivalency file has other columns than expected'
district_of = {geoid: int(cd) for geoid, cd in table[1:]}
assert len(district_of) == len(table) - 1 == n_blocks and set(district_of) == {r.geocode for r in blocks}, \
    'the equivalency file and the count do not list the same blocks'
cd = np.array([district_of[r.geocode] for r in blocks])
assert set(cd.tolist()) == set(range(1, 11)), 'a block is in no district, or in one that is not Washington\'s'

district_pop = {d: int(people[cd == d].sum()) for d in range(1, 11)}
county_pop = collections.Counter()
for r, p in zip(blocks, people.tolist()):
    county_pop['53' + r.county] += p
county_pop = dict(sorted(county_pop.items()))
county_name = {'53' + r.county: r.basename for r in counties}
assert county_pop == {'53' + r.county: int(r.pop100) for r in sorted(counties, key=lambda r: r.county)}, \
    'the blocks do not add up to the counties\' own rows'
assert district_pop == DISTRICTS_2020, f'the districts do not hold the Census Bureau\'s own sums: {district_pop}'

# the water as the page draws it: a place must not stand on it (4)
def polygons_of(polys):
    return [Polygon(p[0], p[1:]) for p in polys]


water = json.loads((HERE / 'water.json').read_text(encoding='utf-8'))
wet = shapely.union_all([q for rec in water['lakes'] + water['riverAreas'] for q in polygons_of(rec['poly'])])
shapely.prepare(wet)
dry = ~shapely.contains_xy(wet, bx, bz)                  # is a block's point off the water?

# ── 3  the places ──
with open(fetch(ESTIMATES), encoding='ascii', newline='') as f:
    estimates = list(csv.DictReader(f))
est_year = max(int(c[len('POPESTIMATE'):]) for c in estimates[0] if c.startswith('POPESTIMATE'))   # the last column's
estimates = {e['PLACE']: e for e in estimates if e['SUMLEV'] == '162'}      # 162: a whole incorporated city or town

members = collections.defaultdict(list)                  # a place's code -> which blocks are in it
for k, r in enumerate(blocks):
    members[r.place].append(k)
assert set(members) - {'99999'} == {r.place for r in towns}, 'a place has no block, or a block is in an unknown place'

places, renamed, moved = [], [], {}
for r in towns:
    name, ending = r.name.rsplit(' ', 1)
    assert ending in ('city', 'town', 'CDP') and name == r.basename, f'a place of an unknown kind: {r.name}'
    mine = np.array(members[r.place])
    p, pop = people[mine], int(r.pop100)
    assert int(p.sum()) == pop, f'{r.name}: its blocks do not add up to its own row'
    by_county, by_district = collections.Counter(), collections.Counter()
    # (a place with nobody in it is weighed by its blocks' land instead; in 2020 there is none)
    weights = p.tolist() if pop else [int(blocks[k].arealand) for k in mine]
    for k, w in zip(mine.tolist(), weights):
        by_county['53' + blocks[k].county] += w
        by_district[int(cd[k])] += w
    district = most(by_district)
    if pop:
        # where it stands (4, at the top): the middle of its people, then the nearest block of its own that has
        # people in it and lies in its own district
        mx, mz = float((bx[mine] * p).sum() / pop), float((bz[mine] * p).sum() / pop)
        homes = mine[(p > 0) & (cd[mine] == district) & dry[mine]]
        if not len(homes):                               # (never so today: every place has a block of its own on dry land)
            homes = mine[(p > 0) & (cd[mine] == district)]
        off = np.hypot(bx[homes] - mx, bz[homes] - mz)
        x, z = float(bx[homes[off.argmin()]]), float(bz[homes[off.argmin()]])
        moved[r.geocode] = float(off.min())              # km from the middle to where it stands, for the report
    else:                                                # nobody to stand among: the Census's point inside the place
        x, z = to_map(float(r.intptlon), float(r.intptlat))
    place = {'name': name, 'kind': ending.lower(), 'pop': pop}
    if r.place in estimates:
        # the estimate is found by the place's code; the names prove the codes mean the same place in both files.
        # (Two names differ a little, and the count's are kept: the estimates call Krupp (Marlin) plain Krupp,
        # and Ruston, a town at the count, a city.)
        theirs, kind_now = estimates[r.place]['NAME'].rsplit(' ', 1)
        assert theirs == re.sub(r' \(.*\)$', '', name) and kind_now in ('city', 'town'), \
            f'{r.name}: the estimates file calls it {estimates[r.place]["NAME"]}'
        if kind_now != ending:
            renamed.append(f'{name}: a {ending} at the count, a {kind_now} in the estimates')
        place['est'] = int(estimates[r.place][f'POPESTIMATE{est_year}'])
    place.update(x=r2(x), z=r2(z), county=county_name[most(by_county)], cd=district)
    second = sorted(by_district.values())[-2] if len(by_district) > 1 else 0   # the people in its second district
    if pop and second >= SPLIT * pop:
        place['cds'] = shares(by_district)
    place['geoid'] = r.geocode
    place['fips'] = most(by_county)
    places.append(place)
places.sort(key=lambda p: (-p['pop'], p['name'], p['geoid']))            # most people first
assert set(estimates) == {p['geoid'][2:] for p in places if p['kind'] != 'cdp'}, \
    'the estimates file and the count do not list the same cities and towns'

# ── 5  the picture: the people in each cell ──
col, row = np.floor((bx - X0) / CELL).astype(int), np.floor((bz - Z0) / CELL).astype(int)
assert (col >= 0).all() and (col < W).all() and (row >= 0).all() and (row < H).all(), 'a block is off the map'
cells = np.zeros((H, W), dtype=np.int64)
np.add.at(cells, (row, col), people)                     # (add.at: two blocks in one cell both count)
land = json.loads((HERE / 'land.json').read_text(encoding='utf-8'))
on_land = features.rasterize([(g, 1) for g in polygons_of(land['wa'])], out_shape=(H, W), all_touched=True,
                             transform=rasterio.Affine(CELL, 0, X0, 0, CELL, Z0)).astype(bool)
off_land = (cells > 0) & ~on_land                        # cells with people that touch none of land.json's land
shifted = (int(off_land.sum()), int(cells[off_land].sum()))
if shifted[0]:
    _, (to_row, to_col) = ndimage.distance_transform_edt(~on_land, return_indices=True)
    rr, cc = np.nonzero(off_land)
    np.add.at(cells, (to_row[rr, cc], to_col[rr, cc]), cells[rr, cc])
    cells[rr, cc] = 0
assert cells.max() < 65536, 'a cell holds more people than two bytes can say'
rgb = np.zeros((H, W, 3), dtype=np.uint8)
rgb[..., 0], rgb[..., 1] = cells >> 8, cells & 255       # people = R * 256 + G
png = png_bytes(rgb)                                     # (rasters.py's writer: plain RGB, packed tight)
picture = f'pop.{hashlib.sha256(png).hexdigest()[:10]}.png'

# ── 6  the towns over the border ──
context = []
for name, region, lat, lon, pop in CONTEXT:
    x, z = to_map(lon, lat)
    context.append({'name': name, 'region': region, 'pop': pop, 'approx': True, 'x': r2(x), 'z': r2(z)})

data = {
    'source': 'U.S. Census Bureau: 2020 Census Redistricting Data (P.L. 94-171) for Washington, the 118th Congress '
              f'block equivalency file (2023) and the Population Estimates Program\'s city and town totals, Vintage '
              f'{est_year}. Towns outside Washington are placed by hand, with rounded counts from the 2020 U.S. and '
              '2021 Canadian censuses.',
    'made': MADE,
    'total': TOTAL,
    'year': 2020,
    'estYear': est_year,
    'places': places,
    'districtPop': {str(d): n for d, n in district_pop.items()},
    'countyPop': county_pop,
    'context': context,
    'density': {'file': picture, 'w': W, 'h': H, 'cell': CELL, 'encoding': 'people in the cell = R * 256 + G'},
}
text = json.dumps(data, separators=(',', ':'), ensure_ascii=False)

# ── 7  THE CHECKS, made on what the two files will say ──
said = json.loads(text)
P = said['places']
assert said['total'] == TOTAL == sum(said['districtPop'].values()) == sum(said['countyPop'].values())
assert list(said['districtPop']) == [str(d) for d in range(1, 11)] and len(said['countyPop']) == 39
in_places = sum(p['pop'] for p in P)
assert in_places + int(people[[r.place == '99999' for r in blocks]].sum()) == TOTAL

# the picture, read back from the very bytes that will be written
assert png_chunks(png)[0] == 'IHDR' and set(png_chunks(png)) == {'IHDR', 'IDAT', 'IEND'}, \
    'the picture carries more than its pixels (a colour profile, gamma or text)'
assert struct.unpack('>IIBBBBB', png[16:29]) == (W, H, 8, 2, 0, 0, 0), \
    'the picture is not 8-bit RGB of the map\'s size'    # (width, height, 8 bits, 2 = RGB, three zeros = nothing fancy)
back = np.array(Image.open(io.BytesIO(png))).astype(np.int64)
seen = back[..., 0] * 256 + back[..., 1]
assert back.shape == (H, W, 3) and (seen == cells).all() and not back[..., 2].any()
assert int(seen.sum()) == TOTAL, 'the picture does not hold everybody'
assert not ((seen > 0) & ~on_land).any(), 'people in a cell of the picture that touches no land'
D = said['density']
assert (D['w'], D['h'], D['cell']) == (W, H, CELL) and re.fullmatch(r'pop\.[0-9a-f]{10}\.png', D['file'])
assert D['file'] == f'pop.{hashlib.sha256(png).hexdigest()[:10]}.png', 'the picture is not named by its own SHA-256'

# every place: the fields the page expects and no others, in the brief's order; its numbers of the right kind;
# and it stands on a block of its own, with people, in its own district, in a cell of the picture with people in it
for p in P:
    assert [k for k in p if k not in ('est', 'cds')] == ['name', 'kind', 'pop', 'x', 'z', 'county', 'cd', 'geoid', 'fips'], p
    assert re.fullmatch(r'53\d{3}', p['fips']) and county_name[p['fips']] == p['county'] and p['fips'] in said['countyPop'], p
    assert p['kind'] in ('city', 'town', 'cdp') and p['name'] == p['name'].strip() != '' and p['pop'] >= 0
    assert re.fullmatch(r'53\d{5}', p['geoid']) and p['cd'] in range(1, 11) and p['county'] in county_name.values()
    assert p['x'] == r2(p['x']) and p['z'] == r2(p['z']) and X0 <= p['x'] <= X1 and Z0 <= p['z'] <= Z1, p
    assert ('est' in p) == (p['kind'] != 'cdp') and (type(p.get('est', 0)) is int and p.get('est', 0) >= 0)
    if 'cds' in p:
        s = list(p['cds'])
        v = list(p['cds'].values())
        assert len(s) > 1 and s[0] == str(p['cd']) and abs(sum(v) - 1) < 1e-9 and v == sorted(v, reverse=True), p
        assert all(0 < share < 1 and round(share, 2) == share for share in v), p
    if p['pop']:
        own = {(float(bx[k]), float(bz[k])) for k in members[p['geoid'][2:]] if people[k] and cd[k] == p['cd']}
        assert (p['x'], p['z']) in own, f'{p["name"]} stands on no block of its own'
        assert seen[cell_of(p['x'], p['z'])] > 0, f'{p["name"]} stands in a cell of the picture with nobody in it'
        assert not wet.contains(shapely.Point(p['x'], p['z'])), f'{p["name"]} stands on water.json\'s water'
assert len({p['geoid'] for p in P}) == len(P) == len(towns)
assert [p['pop'] for p in P] == sorted((p['pop'] for p in P), reverse=True), 'the places are not in order of people'
kinds = collections.Counter(p['kind'] for p in P)

# the counts known beforehand; Seattle and Spokane where and in which districts they are known to be
named = collections.defaultdict(list)
for p in P:
    named[p['name']].append(p)
wrong = {name: (named[name][0]['pop'] if len(named[name]) == 1 else None, n) for name, n in KNOWN.items()
         if len(named[name]) != 1 or named[name][0]['pop'] != n}
assert not wrong, f'a known count is not the file\'s (file, known): {wrong}'
sea, spo = named['Seattle'][0], named['Spokane'][0]
sea_off = math.dist((sea['x'], sea['z']), to_map(-122.33, 47.61))
assert sea_off < 6 and sea['cd'] == 7 and set(sea['cds']) == {'7', '9'} and sea['county'] == 'King', sea
assert spo['cd'] == 5 and 'cds' not in spo and spo['county'] == 'Spokane', spo

# every place stands on Washington's land. (The Census's shore at 1:500,000 cuts a corner here and there, so a
# waterside block's point can be a little off it: OFF_LAND km is allowed.)
sf = shapefile.Reader(str(next(unzip(fetch(STATES)).rglob('*.shp'))))
land = {}
for i, rec in enumerate(sf.iterRecords()):
    if rec['STUSPS'] in ('WA', 'OR', 'ID'):
        land[rec['STUSPS']] = flat(shape(sf.shape(i).__geo_interface__))
off = shapely.distance(land['WA'], shapely.points([[p['x'], p['z']] for p in P]))
far = [(p['name'], round(float(d), 2)) for p, d in zip(P, off) if d > OFF_LAND]
assert not far, f'places standing more than {OFF_LAND} km off Washington\'s land: {far}'
wet_places = [(p['name'], round(float(d), 2)) for p, d in zip(P, off) if d > 0]

# the towns over the border: on the map, in the state they are said to be in (British Columbia: in none of the three)
C = said['context']
assert len({c['name'] for c in C}) == len(C), 'a town over the border is listed twice'
for c in C:
    assert list(c) == ['name', 'region', 'pop', 'approx', 'x', 'z'] and c['approx'] is True and c['pop'] > 0
    assert X0 < c['x'] < X1 and Z0 < c['z'] < Z1, f'{c["name"]} is off the map'
    inside = [st for st, g in land.items() if g.contains(shapely.Point(c['x'], c['z']))]
    assert inside == ([] if c['region'] == 'BC' else [c['region']]), f'{c["name"]} is not in {c["region"]}: {inside}'
    assert c['region'] != 'BC' or c['z'] < to_map(0, 48.3)[1], f'{c["name"]} is too far south for British Columbia'
edge = {c['name']: round(min(c['x'] - X0, X1 - c['x'], c['z'] - Z0, Z1 - c['z']), 1) for c in C}

# ── the files ──
(HERE / picture).write_bytes(png)
(HERE / 'places.json').write_text(text, encoding='utf-8')
for old in HERE.glob('pop.*.png'):                       # the picture this one replaces
    if old.name != picture and re.fullmatch(r'pop\.[0-9a-f]{10}\.png', old.name):
        old.unlink()

# ── what was made ──
kb = lambda name: f'{(HERE / name).stat().st_size / 1024:.0f} KB'
show = lambda ps: ', '.join(f'{p["name"]} {p["pop"]:,}' for p in ps)
furthest = max(moved, key=moved.get)
name_of = {p['geoid']: p['name'] for p in P}
print(f'places.json {kb("places.json")}: {len(P)} places ({kinds["city"]} cities, {kinds["town"]} towns, '
      f'{kinds["cdp"]} CDPs), {in_places:,} people in them and {TOTAL - in_places:,} in none; '
      f'{sum("est" in p for p in P)} with a {est_year} estimate; {len(C)} towns over the border; '
      f'{n_blocks:,} blocks read')
print(f'{picture} {kb(picture)}: {W} x {H}, {int((seen > 0).sum()):,} cells with people, '
      f'the fullest {int(seen.max()):,}, all together {int(seen.sum()):,}')
print(f'proof of the columns: ' + '; '.join(f'{name} {n:,}' for name, n in proof))
print('districts: ' + ', '.join(f'{d}: {n:,}' for d, n in said['districtPop'].items())
      + f' (sum {sum(said["districtPop"].values()):,}; the Census Bureau\'s own sums, not 770,528 each: see the top)')
print(f'counties: {len(said["countyPop"])}, sum {sum(said["countyPop"].values()):,}')
print(f'known counts: all {len(KNOWN)} as the file has them; kinds that have changed since the count: {renamed}')
print(f'Seattle {sea_off:.1f} km from 47.61 N 122.33 W, district {sea["cd"]}, shares {sea["cds"]}; '
      f'Spokane district {spo["cd"]}')
print('split between districts: ' + '; '.join(f'{p["name"]} {p["cds"]}' for p in P if 'cds' in p))
print(f'from the middle of its people to the block a place stands on: {np.median(list(moved.values())) * 1000:.0f} m '
      f'for the middle place, {moved[furthest]:.2f} km at most ({name_of[furthest]}); '
      f'Seattle {moved[sea["geoid"]] * 1000:.0f} m')
print(f'land: every place within {OFF_LAND} km of the Census\'s; {len(wet_places)} a little off its shore (km): {wet_places}; '
      f'none on water.json\'s water; {shifted[1]} people in {shifted[0]} cells off land.json\'s land given to the nearest cell on it')
print('towns over the border within 5 km of the map\'s edge (km): ' + str({k: v for k, v in edge.items() if v < 5}))
print('ten biggest: ' + show(P[:10]))
print('ten smallest with people: ' + show([p for p in P if p['pop']][-10:]))
