# THE DATA MAPS. Makes a folder beside this one, maps/, that the page's Maps menu reads:
#   maps/index.json        every map: its name, group, year, a sentence about it, its source, its unit and format,
#                          which end is the better one, one value for every census tract, and its colour classes
#   maps/tracts.<mark>.png which census tract each half-km cell of the map's grid (proj.py) belongs to: one pixel a
#                          cell, row 0 the north edge, tract index + 1 = G * 256 + B (0: no tract; R is always 0).
#                          The index is the place of the tract's GEOID in index.json's tracts.geoids. <mark> is the
#                          first ten hex digits of the file's SHA-256 (a changed picture gets a new name; the older
#                          picture is deleted).
# A map is a list of values, one a tract, so the page can paint any of them with the one picture.
#
# Sources (all public domain, U.S. government):
#   U.S. Census Bureau, cartographic boundary file 2024, census tracts of Washington, 1:500,000, clipped to the
#     shore: the tracts drawn for the 2020 census, which the 2020-2024 survey below, PLACES and the SVI all use (1,772
#     of the 1,784: the 12 that are all water, where nobody lives, are left out).
#     https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_53_tract_500k.zip
#   U.S. Census Bureau, American Community Survey (ACS) 5-year estimates 2020-2024, the table-based summary file
#     (released January 2026; the newest 5-year release on the server: the 2025 folder holds only 1-year data,
#     which has no tracts). One national file a table, pipe-delimited, a row for every area (GEO_ID 1400000US53...
#     is a Washington tract, 0400000US53 the state); only the estimates (_E) are read, not the margins of error.
#     https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-<table>.dat
#     Tables: B01001 sex by age, B03002 Hispanic or Latino origin by race, B06007 language spoken at home and
#     ability to speak English, B08201 vehicles available, B17001 poverty status, B18101 disability status,
#     B19013 median household income (in 2024 dollars), B23025 employment status, B25070 gross rent as a share of
#     household income, B27010 health insurance coverage by age, B28002 internet subscriptions.
#   CDC, PLACES: Local Data for Better Health, Census Tract Data, 2025 release (dataset cwsq-ngmh on data.cdc.gov).
#     Model-based estimates for adults 18 and over, made from the 2023 Behavioral Risk Factor Surveillance System
#     (BRFSS) survey with the census's counts; the tract data are crude prevalence only (not age-adjusted).
#     https://data.cdc.gov/resource/cwsq-ngmh.csv  (stateabbr WA; the measures listed in PLACES_MEASURES)
#     The release's social-needs measures (food insecurity, loneliness and the like) have no Washington tracts in
#     this release, so they are not here.
#   CDC/ATSDR Social Vulnerability Index (SVI) 2022, Washington, census tracts (made from the ACS 2018-2022; the
#     tracts are ranked against the other tracts of Washington, not of the nation). The newest SVI on the server.
#     https://svi.cdc.gov/Documents/Data/2022/csv/states/Washington.csv
#   Centers for Medicare & Medicaid Services, Medicare Geographic Variation by National, State & County, 2014-2024
#     (data.cms.gov, dataset 6219697b-8f6c-4164-bed4-cd9317c58ebc): the year 2024, every county and the state,
#     all ages. Original (fee-for-service) Medicare only: the Washington beneficiaries in Medicare Advantage plans
#     (53% of them in 2024, by this file) are not in it. "Standardized" spending takes out the differences in what
#     Medicare pays for the same service in different places (local wages, extra payments to some hospitals), so that what is left
#     is how much care people got. A county's value is given to every tract in it.
#     https://data.cms.gov/data-api/v1/dataset/6219697b-8f6c-4164-bed4-cd9317c58ebc/data?filter[YEAR]=2024&...
# and land.json (shapes.py): Washington's land as the page draws it.
#
# How:
#   1  The tracts are laid flat (proj.to_map) and drawn onto a grid five times finer than the map's (0.1 km); each
#      half-km cell goes to the tract that covers most of its 25 points. Only cells on Washington's land count:
#      a cell with any of its 25 points on land.json's wa. A land cell that no tract covers (the two sources draw
#      the shore a little differently) goes to the nearest cell that has a tract; a tract cell off the land is
#      dropped. A tract with people that is still left without a cell (a small one, outvoted by its neighbours)
#      takes the land cell nearest its inside point (the cell it falls in, unless that is the only cell of another).
#   2  Each map's values are the source's own: a share is the table's count over the table's own total (none if
#      the total is 0), a median or a rate is as published. ACS medians are top-coded: 250001 means "$250,000 or
#      more". Percentages are kept as 0-100 (12.3 means 12.3%), to one decimal; the SVI as its 0-1 rank.
#   3  Classes: 6 where they hold (5 to 7), at the tracts' sixths rounded to round numbers. A value belongs to the
#      first class whose `to` is above it; the last class's `to` is above every value. Colours: a red-purple ramp
#      (ColorBrewer RdPu) where one end is the worse one, darkest at the worse end; a purple-blue ramp (PuBu) where
#      neither end is worse. Both are colour-blind safe and stand apart from the map's greens and golds.
#   4  Checks, and nothing is written if one fails: every tract with people has a cell; values, nulls and ranges
#      are sane; where the source publishes the state's own figure, the tracts' counts (or the counties', weighted
#      by beneficiaries) add up to it. A table of it all is printed. A debug picture of each map goes to $WA_DEBUG
#      (if set) for a look by eye.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 maps.py     (needs numpy, Pillow, shapely 2, pyshp,
#       rasterio and scipy; the sources, about 1.1 GB (the ACS files are national), are fetched once into
#       fetch.py's cache)
import csv
import hashlib
import io
import json
import math
import os
import pathlib
import re
import struct
import urllib.parse

import numpy as np
import shapefile
import shapely
from affine import Affine
from PIL import Image
from rasterio.features import rasterize
from scipy import ndimage
from shapely.geometry import Point, Polygon, shape

from fetch import fetch, unzip
from proj import CELL, H, W, X0, Z0, to_map
from rasters import png_bytes

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / 'maps'
MADE = '2026-12-02'
S = 5                                                     # points a cell along each side, for "covers most of it"

TRACTS_URL = 'https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_53_tract_500k.zip'
ACS_URL = 'https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-{}.dat'
ACS_YEAR = '2020-2024'
PLACES_URL = 'https://data.cdc.gov/resource/cwsq-ngmh.csv?' + urllib.parse.urlencode({
    '$select': 'locationid,measureid,year,data_value_type,data_value,totalpop18plus',
    '$where': "stateabbr='WA'", '$order': 'locationid,measureid', '$limit': '200000'})
SVI_URL = 'https://svi.cdc.gov/Documents/Data/2022/csv/states/Washington.csv'
CMS_API = 'https://data.cms.gov/data-api/v1/dataset/6219697b-8f6c-4164-bed4-cd9317c58ebc/data?'
CMS_COUNTY = CMS_API + 'filter%5BYEAR%5D=2024&filter%5BBENE_GEO_LVL%5D=County&size=5000'
CMS_STATE = CMS_API + 'filter%5BYEAR%5D=2024&filter%5BBENE_GEO_LVL%5D=State&size=1000'

GROUPS = ['Income and work', 'Health care access', 'Health', 'Health costs', 'Social vulnerability', 'People']

ACS_SRC = 'U.S. Census Bureau, American Community Survey 5-year estimates 2020-2024, table {}'
PLACES_SRC = 'CDC, PLACES 2025 release (model-based estimates from the 2023 BRFSS), census tracts, measure {}'
SVI_SRC = 'CDC/ATSDR Social Vulnerability Index 2022 (from the ACS 2018-2022), Washington tracts, {}'
CMS_SRC = 'CMS, Medicare Geographic Variation by National, State & County, 2024, {}'

RDPU = ['#fde0dd', '#fcc5c0', '#fa9fb5', '#f768a1', '#dd3497', '#ae017e', '#7a0177']
PUBU = ['#ece7f2', '#d0d1e6', '#a6bddb', '#74a9cf', '#3690c0', '#0570b0', '#034e7b']


# ── 1  the tracts and the picture ──
def read_tracts():
    folder = unzip(fetch(TRACTS_URL))
    r = shapefile.Reader(str(next(folder.glob('*.shp'))))
    names = [f[0] for f in r.fields[1:]]
    out = []
    for rec, shp in zip(r.records(), r.shapes()):
        a = dict(zip(names, rec))
        g = shapely.transform(shape(shp.__geo_interface__), lambda p: np.column_stack(to_map(p[:, 0], p[:, 1])))
        out.append((a['GEOID'], f"{a['NAMELSAD']}, {a['NAMELSADCO']}", shapely.make_valid(g)))
    out.sort()
    assert len({g for g, _, _ in out}) == len(out) and all(re.fullmatch(r'53\d{9}', g) for g, _, _ in out)
    return out


def land_shape():
    polys = []
    for poly in json.loads((HERE / 'land.json').read_text())['wa']:
        polys.append(Polygon(poly[0], poly[1:]))
    return shapely.union_all(polys)


def fine(shapes):
    """(geometry, value) pairs drawn on the grid S times finer than the map's: (H*S) x (W*S), row 0 north"""
    t = Affine(CELL / S, 0, X0, 0, CELL / S, Z0)
    return rasterize(shapes, out_shape=(H * S, W * S), transform=t, fill=0, dtype='int32')


def blocks(a):
    """an (H*S) x (W*S) grid as H x W x S*S: each cell's S*S points"""
    return a.reshape(H, S, W, S).transpose(0, 2, 1, 3).reshape(H, W, S * S)


def cell_of(x, z):
    return int(math.floor((z - Z0) / CELL)), int(math.floor((x - X0) / CELL))


def tract_grid(tracts, land, people):
    pts = blocks(fine([(g, i + 1) for i, (_, _, g) in enumerate(tracts)]))
    best = np.zeros((H, W), np.int32)
    most = np.zeros((H, W), np.int32)
    for j in range(S * S):                                 # the commonest tract among a cell's points
        v = pts[:, :, j]
        n = (pts == v[:, :, None]).sum(2) * (v > 0)
        take = n > most
        best[take], most[take] = v[take], n[take]
    on_land = blocks(fine([(land, 1)]).astype(np.uint8)).any(2)
    grid = np.where(on_land, best, 0)
    gap = on_land & (grid == 0)
    if gap.any():                                          # land no tract covers: the nearest tract cell's tract
        _, (jj, ii) = ndimage.distance_transform_edt(grid == 0, return_indices=True)
        grid[gap] = grid[jj[gap], ii[gap]]
    filled = int(gap.sum())
    land_j, land_i = np.nonzero(on_land)
    have = np.bincount(grid.ravel(), minlength=len(tracts) + 1)
    rescued = []
    for i, (geoid, _, g) in enumerate(tracts):
        if have[i + 1] or not people.get(geoid):
            continue
        p = g.representative_point()                   # the land cell nearest its inside point whose tract can spare it
        j0, i0 = cell_of(p.x, p.y)
        near = np.argsort((land_j - j0) ** 2 + (land_i - i0) ** 2)[:200]
        k = next(k for k in near if grid[land_j[k], land_i[k]] == 0 or have[grid[land_j[k], land_i[k]]] > 1)
        j0, i0 = land_j[k], land_i[k]
        old = grid[j0, i0]
        if old:
            have[old] -= 1
        grid[j0, i0] = i + 1
        have[i + 1] = 1
        rescued.append(geoid)
    return grid, on_land, filled, rescued


# ── 2  the sources ──
def acs(table, cols):
    """{GEOID or 'state': [estimates of cols]} for Washington's tracts and the state, from one national file"""
    path = fetch(ACS_URL.format(table.lower()))
    out = {}
    with open(path, encoding='utf-8') as f:
        head = f.readline().rstrip('\n').split('|')
        assert head[0] == 'GEO_ID', head[:3]
        at = [head.index(c) for c in cols]
        for line in f:
            if line.startswith('1400000US53') or line.startswith('0400000US53|'):
                v = line.rstrip('\n').split('|')
                key = 'state' if v[0].startswith('04') else v[0][9:]
                out[key] = [float(v[k]) if v[k] not in ('', '.') else math.nan for k in at]
    assert 'state' in out and len(out) > 1700, f'{table}: {len(out)} rows'
    return out


def E(table, *lines):
    return [f'{table}_E{n:03d}' for n in lines]


def share(table, num, den, minus=(), invert=False):
    """{key: 100 * sum(num lines) / (den line - sum(minus lines))} and the raw counts, for the tracts and the state;
    invert: the share NOT in the num lines (the total less them, over the total)"""
    cols = E(table, *num) + E(table, den) + E(table, *minus)
    rows = acs(table, cols)
    out, counts = {}, {}
    for k, v in rows.items():
        top = sum(v[:len(num)])
        bottom = v[len(num)] - sum(v[len(num) + 1:])
        if invert:
            top = bottom - top
        counts[k] = (top, bottom)
        out[k] = round(100 * top / bottom, 1) if bottom > 0 else None
    return out, counts


def places():
    rows = list(csv.DictReader(io.StringIO(fetch(PLACES_URL, 'places-2025-wa-tracts.csv').read_text(encoding='utf-8'))))
    assert len(rows) > 50000, f'PLACES: only {len(rows)} rows (did the query hit its limit?)'
    out = {}
    for r in rows:
        out.setdefault(r['measureid'], {})[r['locationid']] = r
    return out


def svi():
    text = fetch(SVI_URL, 'svi-2022-washington.csv').read_text(encoding='utf-8-sig')
    return {r['FIPS']: r for r in csv.DictReader(io.StringIO(text))}


def cms():
    county = json.loads(fetch(CMS_COUNTY, 'cms-gv-2024-county.json').read_text())
    state = json.loads(fetch(CMS_STATE, 'cms-gv-2024-state.json').read_text())
    wa = {r['BENE_GEO_CD']: r for r in county if r['BENE_GEO_CD'].startswith('53') and r['BENE_AGE_LVL'] == 'All'
          and not r['BENE_GEO_DESC'].upper().endswith('UNKNOWN')}       # (a row for beneficiaries of no known county)
    st = [r for r in state if r['BENE_GEO_DESC'] == 'WA' and r['BENE_AGE_LVL'] == 'All']
    assert len(county) < 5000 and len(state) < 1000, 'a CMS query hit its size limit'
    assert len(wa) == 39 and len(st) == 1 and all(r['YEAR'] == '2024' for r in list(wa.values()) + st), (len(wa), len(st))
    return wa, st[0]


def num(s):
    try:
        v = float(s)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else v


# ── 3  classes ──
def nice(step):
    e = 10 ** math.floor(math.log10(step))
    for m in (1, 2, 2.5, 5, 10):
        if m * e >= step:
            return m * e


def classes(values, ramp, higher_is, fmt):
    v = np.array(sorted(x for x in values if x is not None))
    lo, hi = v[0], v[-1]
    for parts in (6, 7, 5):
        step = nice((np.quantile(v, 0.95) - np.quantile(v, 0.05)) / (parts * 4))
        cuts = []
        for q in range(1, parts):
            c = round(round(np.quantile(v, q / parts) / step) * step, 10)
            if lo < c <= hi and (not cuts or c > cuts[-1]):
                cuts.append(c)
        if 5 <= len(cuts) + 1 <= 7:
            break
    assert 5 <= len(cuts) + 1 <= 7, f'classes: {cuts}'
    n = len(cuts) + 1
    pick = ramp[len(ramp) - n:]                            # fewer than seven: the palest go
    if higher_is == 'better':
        pick = pick[::-1]                                  # the low end is the worse one: darkest there
    tops = cuts + [nice_above(hi)]
    bins = []
    for k in range(n):
        if k == 0:
            label = f'under {fmt(cuts[0])}'
        elif k == n - 1:
            label = f'{fmt(cuts[-1])} or more'
        else:
            label = f'{fmt(cuts[k - 1])} to {fmt(cuts[k])}'
        bins.append({'to': tops[k], 'colour': pick[k], 'label': label})
    return bins


def nice_above(x):
    """a round number above x (the last class's top)"""
    step = nice(abs(x) / 50 or 1)
    return round((math.floor(x / step) + 1) * step, 10)


def money(x):
    return f'${x:,.0f}'


def pct(x):
    return f'{x:g}%'


def rank(x):
    return f'{x:.2f}'


FORMATS = {'$': ('$#,###', money), '%': ('#.#%', pct), 'index 0-1': ('0.##', rank)}


# ── 4  everything ──
def main():
    tracts = read_tracts()
    geoids = [g for g, _, _ in tracts]
    pop = {k: v[0] for k, v in acs('B01001', ['B01001_E001']).items()}
    people = {g: pop.get(g, 0) for g in geoids}
    unshaped = sorted(set(pop) - set(geoids) - {'state'})     # the all-water tracts, which the shore-clipped file leaves out
    assert all(pop[g] == 0 for g in unshaped), f'ACS tracts with people not in the shapes: {[g for g in unshaped if pop[g]]}'
    land = land_shape()
    grid, on_land, filled, rescued = tract_grid(tracts, land, people)
    cells = np.bincount(grid.ravel(), minlength=len(tracts) + 1)[1:]
    missing = [g for g, n in zip(geoids, cells) if n == 0 and people[g] > 0]
    assert not missing, f'tracts with people and no cell: {missing}'
    print(f'ACS tracts with no shape (all water, nobody living there): {len(unshaped)}')
    print(f'tracts: {len(tracts)} ({sum(1 for g in geoids if people[g] > 0)} with people); land cells {int(on_land.sum()):,}; '
          f'cells with a tract {int((grid > 0).sum()):,}; land cells no tract covered, given the nearest {filled}; '
          f'small tracts given their inside point\'s cell {len(rescued)} {rescued}; tracts with no cell '
          f'{sum(1 for n in cells if n == 0)} (all without people)')

    maps, checks = [], []

    def add(id, name, group, year, about, source, unit, higher, values, state=None, agg=None):
        vals = [values.get(g) for g in geoids]
        vals = [None if v is None or (isinstance(v, float) and math.isnan(v)) else v for v in vals]
        fmt, show = FORMATS[unit]
        ramp = PUBU if higher == 'neither' else RDPU
        maps.append({'id': id, 'name': name, 'group': group, 'year': year, 'about': about, 'source': source,
                     'unit': unit, 'format': fmt, 'higherIs': higher, 'values': vals,
                     'bins': classes(vals, ramp, higher, show)})
        checks.append((id, vals, state, agg, show))

    def acs_share(id, name, group, about, table, numl, den, higher, minus=(), invert=False):
        vals, counts = share(table, numl, den, minus, invert)
        tr = [counts[g] for g in geoids if g in counts]
        agg = 100 * sum(t for t, _ in tr) / sum(b for _, b in tr)
        add(id, name, group, ACS_YEAR, about, ACS_SRC.format(table), '%', higher,
            {g: vals.get(g) for g in geoids}, vals['state'], agg)

    # income and work
    inc = acs('B19013', ['B19013_E001'])
    hh = acs('B08201', ['B08201_E001'])
    iv = {g: (v[0] if v[0] > 0 else None) for g, v in inc.items()}
    pairs = sorted((iv[g], hh[g][0]) for g in geoids if iv.get(g) and g in hh)
    cum = np.cumsum([w for _, w in pairs])
    wmed = pairs[int(np.searchsorted(cum, cum[-1] / 2))][0]
    add('income', 'Median household income', 'Income and work', ACS_YEAR,
        'Half the households in the tract had a yearly income above this, and half below (in 2024 dollars; $250,001 means $250,000 or more).',
        ACS_SRC.format('B19013'), '$', 'better', {g: (int(iv[g]) if iv.get(g) else None) for g in geoids},
        inc['state'][0], wmed)
    acs_share('poverty', 'People below the poverty line', 'Income and work',
              'The share of people whose family income in the past year was below the federal poverty line.',
              'B17001', [2], 1, 'worse')
    acs_share('unemployed', 'Unemployment', 'Income and work',
              'The share of people in the civilian labour force (working or looking for work) who had no job.',
              'B23025', [5], 3, 'worse')
    acs_share('rentburden', 'Renters paying 30% or more on rent', 'Income and work',
              'The share of renting households whose rent and utilities take 30% or more of their income (households whose share could not be computed are left out).',
              'B25070', [7, 8, 9, 10], 1, 'worse', minus=[11])

    # health care access
    acs_share('uninsured', 'People without health insurance', 'Health care access',
              'The share of people (not in the armed forces or an institution) with no health insurance of any kind.',
              'B27010', [17, 33, 50, 66], 1, 'worse')
    acs_share('novehicle', 'Households without a vehicle', 'Health care access',
              'The share of households with no car, van or truck to use, which makes getting to care, work and food harder.',
              'B08201', [2], 1, 'worse')
    acs_share('nobroadband', 'Households without broadband', 'Health care access',
              'The share of households with no broadband internet of any kind (cable, fibre, DSL, satellite or a cellular data plan), which telehealth needs.',
              'B28002', [4], 1, 'worse', invert=True)

    # health (CDC PLACES)
    P = places()
    PLACES_MEASURES = [
        ('diabetes', 'DIABETES', 'Diabetes', 'worse', 'Adults who have ever been told by a doctor that they have diabetes (not counting diabetes only in pregnancy).'),
        ('asthma', 'CASTHMA', 'Current asthma', 'worse', 'Adults who have been told they have asthma and still have it.'),
        ('obesity', 'OBESITY', 'Obesity', 'worse', 'Adults with a body mass index of 30 or more, from the height and weight they reported.'),
        ('depression', 'DEPRESSION', 'Depression', 'worse', 'Adults who have ever been told they have a depressive disorder.'),
        ('mentaldistress', 'MHLTH', 'Frequent mental distress', 'worse', 'Adults who said their mental health was not good on 14 or more of the past 30 days.'),
        ('inactivity', 'LPA', 'No leisure-time physical activity', 'worse', 'Adults who did no physical activity or exercise outside their job in the past month.'),
        ('checkup', 'CHECKUP', 'Routine check-up in the past year', 'better', 'Adults who had a routine check-up with a doctor in the past year.'),
    ]
    for id, mid, name, higher, about in PLACES_MEASURES:
        rows = P[mid]
        years = {r['year'] for r in rows.values()}
        kinds = {r['data_value_type'] for r in rows.values()}
        assert len(years) == 1 and kinds == {'Crude prevalence'}, (mid, years, kinds)
        vals = {g: num(r['data_value']) for g, r in rows.items()}
        w = [(vals[g], num(rows[g]['totalpop18plus'])) for g in geoids if vals.get(g) is not None]
        agg = sum(v * p for v, p in w) / sum(p for _, p in w)
        add(id, name, 'Health', years.pop(), about + ' Model-based estimate, crude (not age-adjusted).',
            PLACES_SRC.format(mid), '%', higher, vals, None, agg)

    # health costs (CMS, by county)
    county, st = cms()
    for id, col, name, about in [
        ('medicare', 'TOT_MDCR_STDZD_PYMT_PC', 'Medicare spending per beneficiary (standardized)',
         'By county: what Original Medicare spent on the care of each of its beneficiaries in the year, with differences in local prices taken out, so it shows how much care people got.'),
        ('medicareactual', 'TOT_MDCR_PYMT_PC', 'Medicare spending per beneficiary (actual)',
         'By county: what Original Medicare actually paid for the care of each of its beneficiaries in the year, local prices included.')]:
        cv = {c: num(r[col]) for c, r in county.items()}
        w = [(cv[c], num(r['BENES_OM_CNT'])) for c, r in county.items() if cv[c] is not None]
        agg = sum(v * n for v, n in w) / sum(n for _, n in w)
        add(id, name, 'Health costs', '2024', about + ' People in Medicare Advantage plans are not counted.',
            CMS_SRC.format(col), '$', 'neither', {g: (round(cv[g[:5]]) if cv.get(g[:5]) is not None else None) for g in geoids},
            num(st[col]), agg)

    # social vulnerability
    V = svi()
    sv = {g: (num(r['RPL_THEMES']) if num(r['RPL_THEMES']) is not None and num(r['RPL_THEMES']) >= 0 else None) for g, r in V.items()}
    add('svi', 'Social vulnerability (overall)', 'Social vulnerability', '2022',
        'How the tract ranks among Washington\'s tracts on 16 census measures of how hard a disaster or outbreak would hit it (poverty, no car, crowding, age, disability, language and more): 0 least vulnerable, 1 most.',
        SVI_SRC.format('RPL_THEMES (overall percentile rank)'), 'index 0-1', 'worse', sv)

    # people
    acs_share('age65', 'People 65 and over', 'People', 'The share of people aged 65 or older.',
              'B01001', [20, 21, 22, 23, 24, 25, 44, 45, 46, 47, 48, 49], 1, 'neither')
    acs_share('disability', 'People with a disability', 'People',
              'The share of people (not in the armed forces or an institution) with a serious difficulty hearing, seeing, thinking, walking, caring for themselves or living on their own.',
              'B18101', [4, 7, 10, 13, 16, 19, 23, 26, 29, 32, 35, 38], 1, 'neither')
    acs_share('limitedenglish', 'People who speak English less than very well', 'People',
              'The share of people aged 5 and over who speak a language other than English at home and speak English less than "very well".',
              'B06007', [5, 8], 1, 'neither')
    acs_share('poc', 'People of color, or Hispanic or Latino', 'People',
              'The share of people who are Hispanic or Latino of any race, or of any race or races other than white alone.',
              'B03002', [3], 1, 'neither', invert=True)          # all but "not Hispanic, white alone"

    # ── checks ──
    assert {m['group'] for m in maps} == set(GROUPS) and len({m['id'] for m in maps}) == len(maps)
    print(f"\n{'map':16}{'year':>11}{'values':>8}{'nulls':>7}{'min':>12}{'median':>12}{'max':>12}   {'state (source)':>15}{'from tracts':>14}")
    for (id, vals, state, agg, show), m in zip(checks, maps):
        v = [x for x in vals if x is not None]
        nulls = len(vals) - len(v)
        nulls_with_people = sum(1 for g, x in zip(geoids, vals) if x is None and people[g] >= 100)
        lo, med, hi = min(v), float(np.median(v)), max(v)
        print(f"{id:16}{m['year']:>11}{len(v):>8}{nulls:>7}{show(round(lo, 2)):>12}{show(round(med, 2)):>12}{show(round(hi, 2)):>12}   "
              f"{(show(round(state, 1)) if state is not None else '-'):>15}{(show(round(agg, 1)) if agg is not None else '-'):>14}")
        assert len(vals) == len(geoids) and len(v) > 1650, f'{id}: only {len(v)} values'
        assert nulls_with_people < 40, f'{id}: {nulls_with_people} tracts with 100+ people have no value'
        if m['unit'] == '%':
            assert 0 <= lo and hi <= 100, (id, lo, hi)
        if m['unit'] == 'index 0-1':
            assert 0 <= lo and hi <= 1, (id, lo, hi)
        if m['unit'] == '$':
            assert 5000 <= lo and hi <= 260000, (id, lo, hi)
        if state is not None:
            tol = 0.12 if id == 'income' else 0.02  # a median of medians is only near the state's median
            assert abs(agg - state) <= tol * abs(state) + 0.05, f'{id}: tracts give {agg}, the source says {state}'
        b = m['bins']
        assert 5 <= len(b) <= 7 and all(x['to'] < y['to'] for x, y in zip(b, b[1:])) and b[-1]['to'] > hi, (id, b)
    print('\n(state: the source\'s own figure for Washington; from tracts: the tracts\' counts added up, or for the median\n'
          ' income the household-weighted median of the tract medians, for PLACES the adult-weighted mean, for Medicare\n'
          ' the counties weighted by Original Medicare beneficiaries)')

    # ── the picture ──
    rgb = np.zeros((H, W, 3), np.uint8)
    rgb[:, :, 1], rgb[:, :, 2] = grid >> 8, grid & 255
    png = png_bytes(rgb)
    chunks = []
    k = 8
    while k < len(png):
        n = struct.unpack('>I', png[k:k + 4])[0]
        chunks.append(png[k + 4:k + 8].decode())
        k += 12 + n
    assert chunks == ['IHDR', 'IDAT', 'IEND'] and struct.unpack('>IIBBBBB', png[16:29]) == (W, H, 8, 2, 0, 0, 0)
    back = np.asarray(Image.open(io.BytesIO(png))).astype(np.int32)
    assert (back[:, :, 0] == 0).all() and ((back[:, :, 1] * 256 + back[:, :, 2]) == grid).all()
    picture = f'tracts.{hashlib.sha256(png).hexdigest()[:10]}.png'

    index = {
        'source': 'U.S. Census Bureau: 2024 cartographic boundary file of census tracts (2020 tracts) and the American '
                  'Community Survey 5-year estimates 2020-2024; CDC PLACES 2025 release (2023 BRFSS); CDC/ATSDR Social '
                  'Vulnerability Index 2022; CMS Medicare Geographic Variation by County 2024.',
        'made': MADE,
        'notes': ['Values in "%" maps are percentages from 0 to 100 (12.3 means 12.3%). A value belongs to the first '
                  'bin whose "to" is above it; the last bin\'s "to" is above every value. null: the source has no value.'],
        'tracts': {'file': picture, 'w': W, 'h': H, 'cell': CELL, 'x0': X0, 'z0': Z0,
                   'encoding': 'census tract index + 1 = G * 256 + B (0: no tract); R unused (0)',
                   'geoids': geoids, 'names': [n for _, n, _ in tracts]},
        'groups': GROUPS,
        'maps': maps,
    }
    text = json.dumps(index, separators=(',', ':'), ensure_ascii=False)
    again = json.loads(text)
    assert len(again['tracts']['geoids']) == len(again['maps'][0]['values'])

    OUT.mkdir(exist_ok=True)
    (OUT / picture).write_bytes(png)
    (OUT / 'index.json').write_text(text, encoding='utf-8')
    for old in OUT.glob('tracts.*.png'):
        if old.name != picture and re.fullmatch(r'tracts\.[0-9a-f]{10}\.png', old.name):
            old.unlink()
    print(f'\nwrote maps/index.json ({len(text.encode()):,} bytes, {len(maps)} maps) and maps/{picture} ({len(png):,} bytes)')

    debug = os.environ.get('WA_DEBUG')
    if debug:
        folder = pathlib.Path(debug)
        folder.mkdir(parents=True, exist_ok=True)
        for m in maps:
            lut = np.zeros((len(geoids) + 1, 3), np.uint8)
            lut[0] = (30, 40, 60)
            for i, v in enumerate(m['values']):
                if v is None:
                    lut[i + 1] = (150, 150, 150)
                    continue
                c = next(b['colour'] for b in m['bins'] if v < b['to'])
                lut[i + 1] = tuple(int(c[k:k + 2], 16) for k in (1, 3, 5))
            img = lut[grid]
            img[on_land & (grid == 0)] = (255, 255, 0)
            Image.fromarray(img).save(folder / f"{m['id']}.png")
        print(f'debug pictures in {folder}')


if __name__ == '__main__':
    main()
