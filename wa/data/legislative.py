# THE LEGISLATIVE DISTRICTS. Makes legislative.json beside this one: Washington's 49 legislative districts, each of
# which elects one state senator and two state representatives (the House's districts and the Senate's are the same 49).
#
# WHICH LINES. The lines drawn in 2021 were first used in 2022. In 2023 a federal court found that the 15th district
# in the Yakima Valley diluted Latino voters' strength (Soto Palmer v. Hobbs), and in March 2024 it adopted a
# remedial map (Map 3B) that redrew the 14th and 15th and eleven districts round them (2, 5, 7, 8, 9, 12, 13, 16,
# 17, 20, 31). Those lines were used in the 2024 elections and so hold for the 2025-2026 Legislature; the Ninth
# Circuit upheld them in August 2025. The Census Bureau's TIGER/Line files say which lines they hold in their LSY
# (legislative session year) field: TIGER2023 has LSY 2022 (the 2021 lines), TIGER2024 and TIGER2025 LSY 2024 (the
# remedial lines; the two differ by a few hundred square metres along one edge of district 20). TIGER2025 is used:
# the latest, carrying the lines in force from 2024.
#
# Sources, all the U.S. Census Bureau's (public domain):
#   TIGER/Line 2025, state legislative districts, upper chamber, Washington (LSY 2024).
#     https://www2.census.gov/geo/tiger/TIGER2025/SLDU/tl_2025_53_sldu.zip
#   2020 Census Redistricting Data (P.L. 94-171), its geographic header (people.py reads it the same way): every
#     block's people and the point inside it.
#     https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Washington/wa2020.pl.zip
# and land.json (shapes.py), Washington's land as the page draws it.
#
# The file: { source, made, lines, districts: [{ id, name, area, c, pop, near, poly }] }, laid out as districts.json
# is: a coordinate is [x, z] in map km to 10 m, a ring does not say its first point again, a polygon is [outer ring,
# hole, ...], a shape [polygon, ...] biggest first, an outer ring's shoelace sum positive. area: the true area on the
# ground (km2); c: a point for its number, deep inside its biggest polygon; pop: the people counted in it in 2020;
# near: the districts that share a border with it, or face it across less than NEAR km of water (for the page's
# colouring: no two near districts take one colour).
#
# How:
#   1  the districts are laid flat (proj.to_map) and cut to land.json's Washington: the TIGER lines run out into the
#      salt water to the state's legal line, and the page's land is the Census's 1:500,000 shoreline. Where that land
#      reaches a little past TIGER's state line (the two were drawn apart along Idaho and Oregon) the leftover goes
#      to the district it shares most border with
#   2  every corner is rounded to the files' 10 m, and the shared lines simplified once (SIMPLE), the coast not at
#      all, so the districts add up to land.json's land exactly and neighbours share every corner of their border
#      (the page draws a border where two districts share an edge: overlay.js, borders)
#   3  every block's inside point is found in its district (by the TIGER shapes as they came, before any cut): a
#      district's people are its blocks'. The remedial districts were drawn on the state's own count (people in
#      its prisons counted at home), so these plain census sums are near 157,251 but not on it
#   4  everything is checked on what the file will say; nothing is written if a check fails
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 legislative.py     (needs numpy, shapely 2.1+ and pyshp; the
#       two sources, 30 MB, are fetched once into fetch.py's cache)
import collections
import io
import json
import math
import pathlib
import zipfile

import numpy as np
import shapefile
import shapely
from shapely.geometry import Point, Polygon, shape

from fetch import fetch, unzip
from proj import KX, KZ, r2, to_lonlat, to_map

SLDU = 'https://www2.census.gov/geo/tiger/TIGER2025/SLDU/tl_2025_53_sldu.zip'
COUNT = 'https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Washington/wa2020.pl.zip'

MADE = '2026-12-02'
SIMPLE = 0.12           # km: the shared lines simplified once (a corner goes when its triangle is under about this squared)
SLIVER = 0.01           # km2: a scrap of a district this small, left by the rounding, is folded into its neighbour
REACH = 0.5             # km: a shared line that stops at TIGER's state outline is carried on this far, to meet the land's
NEAR = 3.0              # km: districts closer than this across water count as neighbours for the colours
TOTAL = 7705281         # the people counted in Washington on 1 April 2020
HERE = pathlib.Path(__file__).resolve().parent

# places whose district is known (the Legislature's district finder, 2024 lines): (name, lat, lon, district)
PLACES = [('Olympia', 47.0379, -122.9007, 22), ('Spokane', 47.6588, -117.4260, 3), ('Vancouver', 45.6270, -122.6730, 49),
          ('Walla Walla', 46.0646, -118.3430, 16), ('Pullman', 46.7298, -117.1817, 9), ('Wenatchee', 47.4235, -120.3103, 12),
          ('Everett', 47.9790, -122.2021, 38), ('Bellingham', 48.7519, -122.4787, 40), ('Tacoma', 47.2529, -122.4443, 27),
          ('Toppenish', 46.3774, -120.3087, 14), ('Port Angeles', 48.1181, -123.4307, 24)]

# the header's columns (people.py says why these, in this order)
COLUMNS = ('FILEID STUSAB SUMLEV GEOVAR GEOCOMP CHARITER CIFSN LOGRECNO GEOID GEOCODE REGION DIVISION STATE STATENS '
           'COUNTY COUNTYCC COUNTYNS COUSUB COUSUBCC COUSUBNS SUBMCD SUBMCDCC SUBMCDNS ESTATE ESTATECC ESTATENS '
           'CONCIT CONCITCC CONCITNS PLACE PLACECC PLACENS TRACT BLKGRP BLOCK AIANHH AIHHTLI AIANHHFP AIANHHCC '
           'AIANHHNS AITS AITSFP AITSCC AITSNS TTRACT TBLKGRP ANRC ANRCCC ANRCNS CBSA MEMI CSA METDIV NECTA NMEMI '
           'CNECTA NECTADIV CBSAPCI NECTAPCI UA UATYPE UR CD116 CD118 CD119 CD120 CD121 SLDU18 SLDU22 SLDU24 SLDU26 '
           'SLDU28 SLDL18 SLDL22 SLDL24 SLDL26 SLDL28 VTD VTDI ZCTA SDELM SDSEC SDUNI PUMA AREALAND AREAWATR BASENAME '
           'NAME FUNCSTAT GCUNI POP100 HU100 INTPTLAT INTPTLON LSADC PARTFLAG UGA').split()


# ── small tools (shapes.py's own, said again here) ──
def flat(geo):
    """a shape in degrees -> the same shape in map km"""
    return shapely.transform(geo, lambda a: np.column_stack(to_map(a[:, 0], a[:, 1])))


def on_grid(geo):
    """every corner rounded as the files keep it (10 m); corners that land on each other become one"""
    rounded = shapely.transform(geo, lambda a: np.array([[r2(x), r2(z)] for x, z in a]).reshape(-1, 2))
    return shapely.remove_repeated_points(rounded)


def parts_of_lines(geo):
    """the lines of any shape"""
    return [g for g in shapely.get_parts(geo).tolist() if g.geom_type == 'LineString' and not g.is_empty]


def parts(geo):
    """the polygons of any shape (lines and points left where two shapes only touch are dropped)"""
    return [p for p in shapely.get_parts(geo).tolist() if p.geom_type == 'Polygon' and not p.is_empty]


EARTH, E2 = 6378.137, 0.00669438


def stretch(z):
    """true km2 for each km2 drawn, at z (shapes.py says why)"""
    lat = np.radians(to_lonlat(0, z)[1])
    w = 1 - E2 * np.sin(lat) ** 2
    return EARTH * np.cos(lat) / np.sqrt(w) * EARTH * (1 - E2) / w ** 1.5 * math.radians(1) ** 2 / (KX * KZ)


def true_area(geo):
    """a shape's area on the ground (km2), not as drawn"""
    total = 0.0
    for p in parts(geo):
        for k, r in enumerate((p.exterior, *p.interiors)):
            x, z = np.array(r.coords).T
            x1, z1, x2, z2 = x[:-1], z[:-1], x[1:], z[1:]
            xm, zm = (x1 + x2) / 2, (z1 + z2) / 2
            a = abs(float(np.sum((z2 - z1) * (x1 * stretch(z1) + 4 * xm * stretch(zm) + x2 * stretch(z2))))) / 6
            total += a if k == 0 else -a
    return total


def shoelace(pts):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2


def ring(line, outer=True):
    pts = [[r2(x), r2(z)] for x, z in line.coords[:-1]]
    if (shoelace(pts) > 0) != outer:
        pts.reverse()
    return pts


def polygons(geo):
    return [[ring(p.exterior)] + [ring(h, outer=False) for h in p.interiors]
            for p in sorted(parts(geo), key=lambda p: -p.area)]


def back(polys):
    """the file's [polygon, ...] read back into a shape, every rule about rings checked on the way"""
    out = []
    for poly in polys:
        for k, pts in enumerate(poly):
            assert len(pts) >= 3 and pts[0] != pts[-1], 'a ring is too short or says its first point twice'
            assert (shoelace(pts) > 0) == (k == 0), 'a ring runs the wrong way round'
            assert abs(shoelace(pts)) > 1e-6, 'a ring is a sliver with no area'
        out.append(Polygon(poly[0], poly[1:]))
        assert out[-1].is_valid, 'a polygon crosses itself'
    return shapely.union_all(out)


# ── 1  the districts, laid flat and cut to the page's land ──
sf = shapefile.Reader(str(next(unzip(fetch(SLDU)).rglob('*.shp'))))
source = {}
for i, rec in enumerate(sf.iterRecords()):
    rec = rec.as_dict()
    assert rec['STATEFP'] == '53' and rec['LSY'] == '2024', f'not the 2024 lines: {rec}'
    source[int(rec['SLDUST'])] = flat(shape(sf.shape(i).__geo_interface__))
assert sorted(source) == list(range(1, 50)), 'not the 49 districts'

land = json.loads((HERE / 'land.json').read_text(encoding='utf-8'))
WA = shapely.union_all([Polygon(p[0], p[1:]) for p in land['wa']])
# (the TIGER state outline runs up to 120 m off the page's land along Idaho, Oregon and the 49th parallel, and cutting
# by it leaves strips thinner than the 10 m kept. So only the lines two districts share are taken from TIGER, each
# end that stops at TIGER's outline carried on REACH km, and cut against the land's own outline: the faces they make
# fill the land exactly, and each face goes to the district it most lies in)
ids = sorted(source)
outline = shapely.union_all(list(source.values())).boundary
inner = shapely.line_merge(shapely.union_all([shapely.boundary(g) for g in source.values()]).difference(outline.buffer(1e-6)))


def carried(line):
    """a shared line, each end that stops near TIGER's outline carried on REACH km the way it was going"""
    pts = list(line.coords)
    for end, prev in ((0, 1), (-1, -2)):
        a, b = np.array(pts[end]), np.array(pts[prev])
        if outline.distance(Point(a)) < 0.01 and np.hypot(*(a - b)) > 0:
            pts.insert(len(pts) if end else 0, tuple(a + (a - b) / np.hypot(*(a - b)) * REACH))
    return shapely.LineString(pts)


lines = [carried(l) for l in parts_of_lines(inner)]
edges = shapely.union_all([on_grid(shapely.MultiLineString(lines)), on_grid(WA.boundary)])
faces = [on_grid(f) for f in parts(shapely.polygonize(shapely.get_parts(edges))) if WA.contains(f.representative_point())]
owner = collections.defaultdict(list)
for f in faces:
    owner[max(ids, key=lambda d: source[d].intersection(f).area if source[d].intersects(f) else -source[d].distance(f))].append(f)
gave = WA.difference(shapely.union_all(list(source.values()))).area   # (the land past TIGER's outline, given by the faces)
# a sliver the rounding left (under SLIVER km2) goes to the district it shares most of its edge with
whose = {id(f): d for d in owner for f in owner[d]}
kept = [f for d in owner for f in owner[d]]
folded = 0
for f in sorted(kept, key=lambda f: f.area):
    if f.area >= SLIVER:
        break
    touching = [(f.boundary.intersection(g.boundary).length, whose[id(g)]) for g in kept if g is not f and whose[id(g)] != whose[id(f)] and f.distance(g) == 0]
    if touching:
        length, d = max(touching)
        if length > 0:
            owner[whose[id(f)]].remove(f); owner[d].append(f); whose[id(f)] = d; folded += 1
jig = [shapely.coverage_union_all(owner[d]) for d in ids]
assert shapely.coverage_is_valid(np.array(jig, dtype=object)), 'the rounded districts are not one jigsaw'
before = int(sum(shapely.get_num_coordinates(g) for g in jig))
jig = list(shapely.coverage_simplify(np.array(jig, dtype=object), SIMPLE, simplify_boundary=False))
assert all(shapely.is_valid(g) for g in jig) and shapely.coverage_is_valid(np.array(jig, dtype=object)), 'simplifying broke the jigsaw'
shape_of = dict(zip(ids, jig))

# ── 3  the people: every block's inside point found in its district ──
at, kind = [COLUMNS.index(c) for c in ('POP100', 'INTPTLAT', 'INTPTLON')], COLUMNS.index('SUMLEV')
people, lat, lon = [], [], []
with zipfile.ZipFile(fetch(COUNT)) as z, z.open('wageo2020.pl') as f:
    for line in io.TextIOWrapper(f, encoding='ascii', newline=''):
        cells = line.rstrip('\r\n').split('|')
        assert len(cells) == len(COLUMNS)
        if cells[kind] == '750':
            people.append(int(cells[at[0]])); lat.append(float(cells[at[1]])); lon.append(float(cells[at[2]]))
people = np.array(people)
bx, bz = to_map(np.array(lon), np.array(lat))
assert people.sum() == TOTAL, 'the blocks do not add up to the state'
home = np.zeros(len(people), dtype=int)
for d, g in source.items():
    shapely.prepare(g)
    home[shapely.contains_xy(g, bx, bz) & (home == 0)] = d
lost = people[home == 0].sum()
for k in np.nonzero(home == 0)[0]:                       # (a point on a line or just off the TIGER water's edge: the nearest)
    p = Point(bx[k], bz[k])
    home[k] = min(source, key=lambda d: source[d].distance(p))
pop = {d: int(people[home == d].sum()) for d in ids}
assert sum(pop.values()) == TOTAL

# the neighbours, for the colours: a shared border, or water narrower than NEAR between them
near = {d: sorted(e for e in ids if e != d and shape_of[d].distance(shape_of[e]) < NEAR) for d in ids}


def entry(d):
    geo = shape_of[d]
    biggest = max(parts(geo), key=lambda p: p.area)
    x, z = shapely.maximum_inscribed_circle(biggest, tolerance=0.02).coords[0]
    return {'id': d, 'name': f'Legislative District {d}', 'area': round(true_area(geo), 1), 'c': [r2(x), r2(z)],
            'pop': pop[d], 'near': near[d], 'poly': polygons(geo)}


out = {
    'source': 'U.S. Census Bureau, TIGER/Line 2025 state legislative districts (upper chamber; legislative session '
              'year 2024), cut to the 2023 cartographic boundary shoreline (land.json); people: 2020 Census '
              'Redistricting Data (P.L. 94-171), summed over blocks.',
    'made': MADE,
    'lines': 'in force from 2024 (the remedial map ordered in Soto Palmer v. Hobbs, March 2024, which redrew the 14th '
             'and 15th districts in the Yakima Valley and eleven round them); elected in 2024 for the 2025-2026 '
             'Legislature',
    'districts': [entry(d) for d in ids],
}

# ── 4  the checks, on what the file will say ──
D = {e['id']: back(e['poly']) for e in out['districts']}
diff = shapely.union_all(list(D.values())).symmetric_difference(WA).area
assert diff < 0.05, f'the districts do not add up to the land ({diff} km2)'
overlap = sum(D[a].intersection(D[b]).area for a in ids for b in near[a] if a < b)
assert overlap < 1e-6, 'two districts overlap'
assert all(D[e['id']].contains(Point(e['c'])) for e in out['districts']), 'a number stands outside its district'
found = {name: next((d for d, g in D.items() if g.contains(Point(to_map(lon_, lat_)))), None) for name, lat_, lon_, _ in PLACES}
wrong = [f'{name}: district {found[name]}, not {n}' for name, _, _, n in PLACES if found[name] != n]
assert not wrong, wrong
assert all(130000 < p < 185000 for p in pop.values()), f'a district holds an unlikely number of people: {pop}'
assert all(near[d] for d in ids), 'a district has no neighbour'

text = json.dumps(out, separators=(',', ':'), ensure_ascii=False)
(HERE / 'legislative.json').write_text(text, encoding='utf-8')

count = sum(len(r) for e in out['districts'] for poly in e['poly'] for r in poly)
print(f'legislative.json {len(text) / 1024:.0f} KB: 49 districts, {sum(len(e["poly"]) for e in out["districts"])} polygons, '
      f'{count} points ({before} before the shared lines were simplified); {gave:.2f} km2 of land past TIGER\'s line '
      f'given to its neighbours; {folded} slivers folded; against the land {diff:.6f} km2')
print(f'people: {min(pop.values()):,} to {max(pop.values()):,} a district (the state over 49: {TOTAL / 49:,.0f}); '
      f'{lost:,} people in blocks whose point fell on no district, given to the nearest; {len(PLACES)} places in their districts')
