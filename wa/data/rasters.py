# THE WHOLE-MAP PICTURES: how high the land stands and what covers it, for every half-km cell of the map. Makes
# rasters.json and, beside it, four pictures of 1280 x 848 (proj.py: half a km a pixel, row 0 the north edge):
#   guide.<hash>.png    each cell's mean height (metres above sea level; the sea floor too, as depths below zero)
#   coverA.<hash>.png   how much of each cell is tree, crop, built      (red, green, blue; 0..255 = none..all of it)
#   coverB.<hash>.png   ... shrub, grass, bare
#   coverC.<hash>.png   ... snow, water, wetland
# <hash> is the first 10 hex digits of the file's SHA-1: the site caches pictures for a year, so a changed picture
# must take a new name (the older file is deleted). The guide is only a GUIDE: the page draws its own stylised ranges
# and asks this picture where the high ground is. It is not a height map to be drawn as it stands.
#
# HEIGHTS: the Terrain Tiles open dataset on AWS (https://registry.opendata.aws/terrain-tiles: Mapzen's "terrarium"
# PNG tiles, a mix of USGS 3DEP, SRTM and GMTED2010, Canada's CDEM and NOAA's ETOPO1 sea floor), read 2026-11-30: the
# 117 Web-Mercator tiles of zoom 9 under the map, about 0.2 km a pixel here. A cell's height is the mean of 3 x 3
# points spread over it, each read from the mosaic between the four pixels round it.
#   At this zoom the tiles carry some hundreds of BROKEN PIXELS, all on or beside water (lakes, reservoirs, the big
#   rivers, the Sound): single pixels and small knots that are hundreds or thousands of metres out (6,020 m on the
#   Columbia at Roosevelt, -2,789 m in Hood Canal). mend() finds them and gives them the level of the sound pixels
#   round them before the cells are averaged; how it tells a broken pixel from a sharp summit is told there.
#
# LAND COVER: ESA WorldCover 2021 v200 (10 m, CC BY 4.0), the eight 3-degree tiles under the map, read over the
# network at a quarter of their size (the tiles' own small copy, in which a sample is the commonest class of a 4 x 4
# block of 10 m pixels: about 37 m north-south by 25 m east-west here). That puts some 267 samples in a cell; the
# cell's nine shares are their counts, scaled to add up to exactly 255. Open sea has no data in WorldCover and counts
# as water; moss and lichen count as bare; mangrove (never met here) would count as wetland.
#
# Run from this folder: python3 rasters.py. It ends by reading its own files back from disk and checking them
# against places whose height and cover are known; a check that fails stops it with a message.
import hashlib
import io
import json
import os
import pathlib
import re

import numpy as np
import rasterio
import shapefile
import shapely
import shapely.geometry
from PIL import Image
from rasterio import features
from scipy import ndimage

from fetch import CACHE, fetch, unzip
from proj import BBOX, CELL, H, W, X0, Z0, to_lonlat, to_map

HERE = pathlib.Path(__file__).resolve().parent
MADE = '2026-11-30'
SOURCE = ('Heights: Terrain Tiles (Mapzen, a Linux Foundation project; zoom 9 terrarium tiles), accessed on 2026-11-30 from '
          'https://registry.opendata.aws/terrain-tiles: United States 3DEP (formerly NED) and global GMTED2010 and SRTM '
          'terrain data courtesy of the U.S. Geological Survey; Canada terrain data contains information licensed under '
          'the Open Government Licence – Canada; global ETOPO1 terrain data U.S. National Oceanic and Atmospheric '
          'Administration. Land cover: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) '
          'processed by ESA WorldCover consortium (WorldCover 10 m 2021 v200, CC BY 4.0), reduced here to the share of '
          'each class in half-kilometre cells.')

# ── the land cover ──
COVER_URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif'
CLASSES = ['tree', 'crop', 'built', 'shrub', 'grass', 'bare', 'snow', 'water', 'wetland']    # in the pictures' order: A's three channels, B's, C's
CODES = {10: 'tree', 20: 'shrub', 30: 'grass', 40: 'crop', 50: 'built', 60: 'bare', 70: 'snow', 80: 'water',
         90: 'wetland', 95: 'wetland', 100: 'bare', 0: 'water'}                               # WorldCover's class numbers; 95 mangrove, 100 moss and lichen, 0 no data
QUARTER = 9000                                                                                 # a 3-degree tile is 36,000 pixels across; its quarter-size copy 9,000 (3,000 a degree)


def cover_tile(name):
    """one WorldCover tile at a quarter of its size, as class numbers; read over the network once, then kept in the cache"""
    path = CACHE / f'worldcover-2021-v200-{name}-quarter.npz'
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        # GDAL asks the server for just the bytes of the small copy (about 6 MB of a tile of some hundreds), one range at
        # a time and patiently, as fetch.py does. Should the proxy ever refuse ranges: fetch() the whole tile, open that.
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',
                          GDAL_HTTP_MULTIRANGE='SERIAL', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3'):
            with rasterio.open('/vsicurl/' + COVER_URL.format(name), overview_level=1) as tif:   # level 1 = the second small copy: a quarter
                assert (tif.width, tif.height) == (QUARTER, QUARTER), (name, tif.width, tif.height)
                a = tif.read(1)
        part = CACHE / f'{path.stem}.{os.getpid()}.part.npz'                                   # written whole under a name of its own, then moved into place
        np.savez_compressed(part, a=a)
        os.replace(part, path)
    return np.load(path)['a']


def cover_counts():
    """for every cell, how many WorldCover samples of each of the nine classes fall in it: an array H x W x 9"""
    number = np.full(256, 255, np.uint8)                                # WorldCover's class number -> 0..8, its place in CLASSES
    for code, name in CODES.items():
        number[code] = CLASSES.index(name)
    counts = np.zeros((H, W, 9), np.int64)
    west, south, east, north = BBOX
    for s in range(int(south // 3) * 3, int(np.ceil(north)), 3):       # the tiles are named by their south-west corner, every 3 degrees
        for w in range(int(west // 3) * 3, int(np.ceil(east)), 3):
            a = cover_tile(f'N{s:02d}W{-w:03d}')
            lon = w + (np.arange(QUARTER) + 0.5) / 3000                 # the samples' middles: columns west to east, rows north to south
            lat = s + 3 - (np.arange(QUARTER) + 0.5) / 3000
            i = np.floor((to_map(lon, 0.0)[0] - X0) / CELL).astype(int)   # the cell column each sample column falls in
            j = np.floor((to_map(0.0, lat)[1] - Z0) / CELL).astype(int)   # and the cell row of each sample row
            cols, rows = np.flatnonzero((i >= 0) & (i < W)), np.flatnonzero((j >= 0) & (j < H))
            a, i, j = number[a[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1]], i[cols], j[rows]   # only the part on the map
            assert a.max() < 9, 'a class number WorldCover does not list'
            ci, rj = np.r_[0, np.flatnonzero(np.diff(i)) + 1], np.r_[0, np.flatnonzero(np.diff(j)) + 1]   # where a new cell column / row begins
            for c in range(9):                                          # add the samples up along the columns of a cell, then along its rows
                in_cells = np.add.reduceat(np.add.reduceat(a == c, ci, axis=1, dtype=np.int32), rj, axis=0)
                counts[np.ix_(j[rj], i[ci], [c])] += in_cells[..., None]   # a cell astride two tiles gets its samples from both
    return counts


def shares255(counts):
    """each cell's nine counts as nine whole numbers 0..255 that add up to exactly 255 (the largest remainders are rounded up)"""
    total = counts.sum(-1, keepdims=True)
    assert total.min() > 0, 'a cell with no land-cover sample'
    share, rest = np.divmod(counts * 255, total)
    short = 255 - share.sum(-1, keepdims=True)                          # the units rounding down has left over: 0..8 a cell
    order = np.argsort(-rest, axis=-1, kind='stable')                   # the classes by what was cut off, largest first
    rank = np.empty_like(order)
    np.put_along_axis(rank, order, np.broadcast_to(np.arange(9), order.shape), -1)
    return (share + (rank < short)).astype(np.uint8)


# ── the heights ──
TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
ZOOM = 9
WORLD = 256 * 2 ** ZOOM                                                 # the world's width in pixels at this zoom


def world_px(lon, lat):
    """degrees -> the tiles' pixel coordinates (Web Mercator: x east from 180 W, y south from 85.05 N)"""
    return (lon + 180) / 360 * WORLD, (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * WORLD


def world_lonlat(px, py):
    """the tiles' pixel coordinates -> degrees"""
    return px / WORLD * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / WORLD))))


def mosaic(zoom=ZOOM):
    """the tiles of one zoom under the map joined into one array of metres, and the world pixel (x, y) of its top-left
    corner in that zoom's own pixels"""
    k = 2.0 ** (zoom - ZOOM)                                            # this zoom's pixels to a zoom-9 pixel
    west, south, east, north = BBOX
    (xa, ya), (xb, yb) = world_px(west, north), world_px(east, south)
    tx0, ty0, tx1, ty1 = int((xa * k - 3) // 256), int((ya * k - 3) // 256), int((xb * k + 3) // 256), int((yb * k + 3) // 256)   # 3 pixels to spare all round
    m = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            tile = fetch(TILE_URL.format(z=zoom, x=tx, y=ty), name=f'terrarium-{zoom}-{tx}-{ty}.png')
            rgb = np.asarray(Image.open(tile).convert('RGB'), np.float64)
            m[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = \
                rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768                    # terrarium: metres = R * 256 + G + B / 256 - 32768
    return m, tx0 * 256, ty0 * 256


def read_at(m, fx, fy):
    """the mosaic m read where the columns fx cross the rows fy (in its own pixels from its top-left corner), each
    point between the four pixels round it. A pixel's value belongs to its middle, hence the half. Off the edge the
    edge's value carries on."""
    fx, fy = fx - 0.5, fy - 0.5
    x0 = np.clip(np.floor(fx).astype(int), 0, m.shape[1] - 2)
    y0 = np.clip(np.floor(fy).astype(int), 0, m.shape[0] - 2)
    wx, wy = np.clip(fx - x0, 0, 1)[None, :], np.clip(fy - y0, 0, 1)[:, None]
    return (m[np.ix_(y0, x0)] * (1 - wx) + m[np.ix_(y0, x0 + 1)] * wx) * (1 - wy) + (m[np.ix_(y0 + 1, x0)] * (1 - wx) + m[np.ix_(y0 + 1, x0 + 1)] * wx) * wy


def with_sea_floor(m, ox, oy):
    """Where Canada's survey covers the sea (round Vancouver Island and the north half of the Strait of Juan de Fuca:
    100,000 pixels, 4,400 km2) the zoom-9 tiles lay it flat at exactly 0 m. The tiles one zoom coarser still carry
    NOAA's sea floor there, and agree with zoom 9 to a few metres wherever both have it. So a pixel that is exactly 0
    takes zoom 8's depth where zoom 8 is below sea level."""
    c, cx, cy = mosaic(ZOOM - 1)
    coarse = read_at(c, (np.arange(m.shape[1]) + 0.5 + ox) / 2 - cx, (np.arange(m.shape[0]) + 0.5 + oy) / 2 - cy)
    flat = (m == 0) & (coarse < 0)
    return np.where(flat, coarse, m), flat


# MENDING THE TILES. What tells a broken pixel from a real one (measured against a second model of the ground, the
# Copernicus 90 m one, while this was written): it stands further from the middle value of its 8 neighbours than the
# ground round it explains, AND there is water close by. Away from water nothing on this map stands more than 232 m
# clear of its neighbours' middle value, summits and canyon floors included, while the broken pixels by the water run
# from some tens of metres to thousands. So a pixel is called broken when
#   it lies within a cell of one that is at least a tenth water (the land cover's count), and
#   it is 60 m + 3/4 of the roughness away from the middle value of its 8 neighbours, the roughness being the spread
#   of the middle half of the 24 pixels within two of it (nothing on a lake, hundreds of metres on a mountainside).
# Land is judged with the sea laid flat at zero, and the sea floor only against the sea floor beside it, because the
# sea floor here comes from a far coarser survey and meets the shore in a step that is no fault. The worst are found
# first and left out of the sums, then the pixels round them are looked at again, until nothing more turns up.
BASE, SLACK = 60.0, 0.75                                                # metres; the part of the roughness allowed on top
RING8 = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx]              # a pixel's 8 neighbours
RING24 = [(dy, dx) for dy in range(-2, 3) for dx in range(-2, 3) if dy or dx]         # the 24 pixels within two of it


def part_way(rows, n, q):
    """in each row of `rows` (sorted, its first n[k] numbers the ones that count), the value a fraction q of the way through them"""
    p = q * (n - 1)
    i = np.floor(p).astype(int)
    k = np.arange(len(rows))
    return rows[k, i] * (1 - (p - i)) + rows[k, np.minimum(i + 1, n - 1)] * (p - i)


def stands_out(g, ys, xs, alone, shelf):
    """which of the pixels (ys, xs) of the surface g are too far from the middle value of their 8 neighbours (see above).
    NaN in g is a pixel that does not count. A pixel with fewer than 2 neighbours that count is measured from the
    level `alone` instead and allowed no roughness, or passed as sound if `alone` is None. Where `shelf` is set, a
    pixel that stands ABOVE its neighbours is passed too."""
    near = np.sort(np.stack([g[ys + dy, xs + dx] for dy, dx in RING8], 1), 1)             # sorting puts the NaNs last
    n = np.isfinite(near).sum(1)
    few = n < 2
    level = np.where(few, 0.0 if alone is None else alone, part_way(near, np.maximum(n, 1), 0.5))
    off = np.abs(g[ys, xs] - level)
    out = (off >= BASE) & ~(few & (alone is None))
    if shelf is not None:
        out &= ~(shelf[ys, xs] & (g[ys, xs] > level))
    k = np.flatnonzero(out & ~few)                                      # only these few need their roughness worked out
    wide = np.sort(np.stack([g[ys[k] + dy, xs[k] + dx] for dy, dx in RING24], 1), 1)
    n = np.maximum(np.isfinite(wide).sum(1), 1)
    out[k] = off[k] >= BASE + SLACK * (part_way(wide, n, 0.75) - part_way(wide, n, 0.25))
    return out


def broken(g, by_water, alone=None, shelf=None):
    """the pixels of the surface g that stand out, peeled off round by round (NaN in g = a pixel that takes no part)"""
    may = np.isfinite(g) & by_water
    may[:2] = may[-2:] = False                                          # the mosaic's rim has not all its neighbours (and lies off the map)
    may[:, :2] = may[:, -2:] = False
    bad, look = np.zeros(g.shape, bool), may
    while True:
        ys, xs = np.nonzero(look)
        new = stands_out(np.where(bad, np.nan, g), ys, xs, alone, shelf)
        if not new.any():
            return bad
        bad[ys[new], xs[new]] = True
        look = may & ~bad & ndimage.binary_dilation(bad, structure=np.ones((5, 5), bool))   # next round: only within two pixels of a broken one


def mend(m, by_water):
    """the mosaic with its broken pixels given the level of the sound ones round them; also which pixels those were"""
    bad = broken(np.maximum(m, 0.0), by_water)                          # the land, with the sea laid flat
    land = (m >= 0) & ~bad
    shore = ndimage.binary_dilation(land, structure=np.ones((3, 3), bool))   # touching land the sea floor shelves up, and that is no fault
    bad |= broken(np.where(land | bad, np.nan, m), by_water, alone=0.0, shelf=shore)   # the sea floor against the sea floor; a lone pixel of sea against the surface
    out, todo = m.copy(), bad.copy()
    while todo.any():                                                   # from the edge of each knot inward: the middle value of the sound (or already mended) pixels within two
        ys, xs = np.nonzero(todo & ndimage.binary_dilation(~todo, structure=np.ones((3, 3), bool)))
        round_it = np.sort(np.stack([np.where(todo[ys + dy, xs + dx], np.nan, out[ys + dy, xs + dx]) for dy, dx in RING24], 1), 1)
        out[ys, xs] = part_way(round_it, np.isfinite(round_it).sum(1), 0.5)
        todo[ys, xs] = False
    return out, bad


def pixels_by_water(water, shape, ox, oy):
    """for every mosaic pixel: is its own cell, or one touching it, at least a tenth water? (`water`: the cells' share, 0..1)"""
    wet = ndimage.maximum_filter(water, size=3) >= 0.1
    lon, _ = world_lonlat(np.arange(shape[1]) + 0.5 + ox, 0.0)         # the pixels' middles
    _, lat = world_lonlat(0.0, np.arange(shape[0]) + 0.5 + oy)
    i = np.clip(np.floor((to_map(lon, 0.0)[0] - X0) / CELL).astype(int), 0, W - 1)    # a pixel off the map takes the nearest edge cell's answer
    j = np.clip(np.floor((to_map(0.0, lat)[1] - Z0) / CELL).astype(int), 0, H - 1)
    return wet[np.ix_(j, i)]


def cell_means(m, ox, oy, n=3):
    """every cell's mean height: n x n points spread evenly over the cell, each read from the mosaic between the four pixels round it"""
    k = (np.arange(n) + 0.5) / n
    x = X0 + (np.arange(W)[:, None] + k).ravel() * CELL                 # the points' x, n to a cell, west to east; z likewise, north to south
    z = Z0 + (np.arange(H)[:, None] + k).ravel() * CELL
    # the map and the tiles both keep east-west apart from north-south, so the points fall on straight rows and columns of the mosaic
    fx = world_px(to_lonlat(x, 0.0)[0], 0.0)[0] - ox
    fy = world_px(0.0, to_lonlat(0.0, z)[1])[1] - oy
    assert fx.min() >= 1 and fy.min() >= 1 and fx.max() <= m.shape[1] - 1 and fy.max() <= m.shape[0] - 1, 'the mosaic does not cover the map'
    return read_at(m, fx, fy).reshape(H, n, W, n).mean(axis=(1, 3))


# ── the pictures ──
def picture(name, rgb):
    """write H x W x 3 bytes as <name>.<hash>.png: 8-bit RGB and nothing else in the file; an older picture of that name goes. Returns the file's name."""
    assert rgb.shape == (H, W, 3) and rgb.dtype == np.uint8
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, 'PNG', optimize=True)                # H x W x 3 bytes: Pillow takes that as RGB
    data = buf.getvalue()
    file = f'{name}.{hashlib.sha1(data).hexdigest()[:10]}.png'
    for old in HERE.iterdir():
        if re.fullmatch(re.escape(name) + r'\.[0-9a-f]{10}\.png', old.name) and old.name != file:
            old.unlink()
    (HERE / file).write_bytes(data)
    return file


def make():
    counts = cover_counts()
    shares = shares255(counts)
    m, ox, oy = mosaic()
    m, flat = with_sea_floor(m, ox, oy)
    mended, bad = mend(m, pixels_by_water(counts[..., CLASSES.index('water')] / counts.sum(-1), m.shape, ox, oy))
    print(f'heights: {m.shape[1]} x {m.shape[0]} pixels of tiles; {int(flat.sum())} pixels of flat sea given a floor, {int(bad.sum())} broken pixels mended')
    packed = np.rint((np.clip(cell_means(mended, ox, oy), -1000.0, 5553.0) + 1000) * 10).astype(np.uint16)   # tenths of a metre above -1,000 m: 0..65,530
    guide = np.zeros((H, W, 3), np.uint8)
    guide[..., 0], guide[..., 1] = packed >> 8, packed & 255            # red the high byte, green the low; blue stays 0
    out = {'source': SOURCE, 'made': MADE, 'grid': {'w': W, 'h': H, 'cell': CELL, 'x0': int(X0), 'z0': int(Z0)},
           'guide': {'file': picture('guide', guide), 'encoding': 'metres above sea level = (R * 256 + G) / 10 - 1000',
                     'min': round(float(packed.min()) / 10 - 1000, 1), 'max': round(float(packed.max()) / 10 - 1000, 1)}}
    for k, letter in enumerate('ABC'):
        out['cover' + letter] = {'file': picture('cover' + letter, shares[..., 3 * k:3 * k + 3]), 'channels': CLASSES[3 * k:3 * k + 3]}
    (HERE / 'rasters.json').write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')


# ── the checks: everything is read back from disk, as the page will read it ──
def read_back():
    """rasters.json, the guide as metres (H x W) and the cover as shares 0..1 (H x W x 9), from the files as written"""
    info = json.loads((HERE / 'rasters.json').read_text(encoding='utf-8'))
    px = {}
    for key in ('guide', 'coverA', 'coverB', 'coverC'):
        data = (HERE / info[key]['file']).read_bytes()
        assert info[key]['file'] == f'{key}.{hashlib.sha1(data).hexdigest()[:10]}.png', 'a picture is not named by its own hash'
        chunks, at = [], 8                                              # walk the PNG's chunks: 4 bytes of length, 4 of name, the data, 4 of checksum
        while at < len(data):
            chunks.append(data[at + 4:at + 8].decode('ascii'))
            at += 12 + int.from_bytes(data[at:at + 4], 'big')
        assert set(chunks) == {'IHDR', 'IDAT', 'IEND'}, f'{key}: chunks {sorted(set(chunks))}'      # no gamma, colour profile or text
        assert data[16:26] == W.to_bytes(4, 'big') + H.to_bytes(4, 'big') + bytes([8, 2]), f'{key}: not {W} x {H}, 8 bits, RGB'
        px[key] = np.asarray(Image.open(io.BytesIO(data))).astype(np.int64)
        print(f'{info[key]["file"]}: {len(data) / 1024:.0f} KB')
    assert not px['guide'][..., 2].any(), 'the guide keeps blue at 0'
    metres = (px['guide'][..., 0] * 256 + px['guide'][..., 1]) / 10 - 1000
    cover = np.concatenate([px['coverA'], px['coverB'], px['coverC']], -1)
    assert [c for k in 'ABC' for c in info['cover' + k]['channels']] == CLASSES
    assert (cover.sum(-1) == 255).all(), 'a cell whose nine shares do not add up to 255'
    return info, metres, cover / 255


def washington():
    """the cells whose middle lies in Washington (the Census Bureau's 2023 outline, which leaves the sea out): H x W, True or False"""
    folder = unzip(fetch('https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip'))
    with shapefile.Reader(str(folder / 'cb_2023_us_state_500k.shp')) as shp:
        (state,) = [sr.shape for sr in shp.iterShapeRecords() if sr.record['STUSPS'] == 'WA']
    flat = shapely.transform(shapely.geometry.shape(state.__geo_interface__), lambda c: np.column_stack(to_map(c[:, 0], c[:, 1])))
    return features.rasterize([(flat, 1)], out_shape=(H, W), transform=rasterio.Affine(CELL, 0, X0, 0, CELL, Z0)).astype(bool)


def check():
    info, metres, cover = read_back()
    share = {name: cover[..., k] for k, name in enumerate(CLASSES)}
    failed = []

    def cell(lat, lon):
        x, z = to_map(lon, lat)
        return int((z - Z0) // CELL), int((x - X0) // CELL)             # row, column

    def want(what, value, low=None, high=None):
        ok = (low is None or value >= low) and (high is None or value <= high)
        print(f'{"ok  " if ok else "FAIL"} {what}: {value:.2f}' + (f'  (wanted {low} to {high})' if not ok else ''))
        if not ok:
            failed.append(what)

    def around(a, lat, lon, km):
        """the mean of a over the cells within km of a place"""
        j, i = cell(lat, lon)
        r = int(km / CELL)
        return a[j - r:j + r + 1, i - r:i + r + 1].mean()

    print(f'guide: lowest {metres.min():.1f} m, highest {metres.max():.1f} m')
    assert (info['guide']['min'], info['guide']['max']) == (round(metres.min(), 1), round(metres.max(), 1))
    rainier = cell(46.8523, -121.7603)
    want('Mount Rainier, the summit cell (m)', metres[rainier], 3900)
    top = np.unravel_index(metres.argmax(), metres.shape)
    want('the highest cell is Rainier\'s summit cell (1 = yes)', float(tuple(int(v) for v in top) == rainier), 1)
    want('Mount Hood, lower than Rainier (m)', metres[cell(45.3735, -121.6959)], 3000, metres[rainier] - 1)
    want('Mount Adams (m)', metres[cell(46.2024, -121.4909)], 3300)
    want('Mount Baker (m)', metres[cell(48.7767, -121.8144)], 2900)
    want('Mount St Helens, the crater rim (m)', metres[cell(46.1914, -122.1956)], 2200)
    want('Mount St Helens, rim above crater floor (m)', metres[cell(46.1914, -122.1956)] - metres[cell(46.2075, -122.1885)], 200)
    want('Mount Olympus (m)', metres[cell(47.8013, -123.7108)], 2100)
    want('Puget Sound off Seattle (m)', metres[cell(47.62, -122.45)], -280, -150)
    want('the Pacific at the west edge, mid-map (m)', metres[cell(47.27, -125.10)], None, -100)
    want('Spokane (m)', metres[cell(47.66, -117.42)], 540, 620)
    want('the Tri-Cities (m)', metres[cell(46.23, -119.15)], 90, 140)
    want('Lake Chelan, the surface mid-lake (m)', metres[cell(48.03, -120.34)], 325, 345)
    want('Snoqualmie Pass (m)', metres[cell(47.4245, -121.4138)], 880, 1000)

    want('tree, the Hoh rain forest', share['tree'][cell(47.86, -123.93)], 0.7)
    want('crop, within 3 km of Quincy', around(share['crop'], 47.23, -119.85, 3), 0.5)
    want('crop, within 3 km of Colfax', around(share['crop'], 46.88, -117.36, 3), 0.5)
    want('built, downtown Seattle', share['built'][cell(47.61, -122.33)], 0.5)
    want('snow, Rainier\'s summit', share['snow'][rainier], 0.5)
    want('water, mid Puget Sound', share['water'][cell(47.62, -122.45)], 0.98)
    want('water, Lake Chelan mid-lake', share['water'][cell(48.03, -120.34)], 0.98)
    want('shrub + grass, the Yakima Training Center', (share['shrub'] + share['grass'])[cell(46.75, -120.2)], 0.6)
    want('shrub + grass, the Hanford Reach', (share['shrub'] + share['grass'])[cell(46.6, -119.5)], 0.6)
    state = washington()
    print(f'Washington: {int(state.sum())} cells, {state.sum() * CELL * CELL:.0f} km2; mean shares: ' +
          ', '.join(f'{name} {share[name][state].mean():.3f}' for name in CLASSES))
    want('tree, over Washington\'s land', share['tree'][state].mean(), 0.4, 0.6)
    if failed:
        raise SystemExit('FAILED: ' + '; '.join(failed))


if __name__ == '__main__':
    make()
    check()
