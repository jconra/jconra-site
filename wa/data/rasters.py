# THE WHOLE-MAP PICTURES: how high the land stands and what covers it, for every half-km cell of the map. Makes
# rasters.json and, beside it, four pictures of 1280 x 848 (proj.py: half a km a pixel, row 0 the north edge):
#   guide.<hash>.png    each cell's mean height (metres above sea level; the sea floor too, as depths below zero)
#   coverA.<hash>.png   how much of each cell is tree, crop, built      (red, green, blue; 0..255 = none..all of it)
#   coverB.<hash>.png   ... shrub, grass, bare
#   coverC.<hash>.png   ... snow, water, wetland
# <hash> is the first 10 hex digits of the file's SHA-256: the site caches pictures for a year, so a changed picture
# must take a new name (the older file is deleted). The PNGs are written by png_bytes (below; people.py uses it too):
# plain 8-bit RGB, packed as tightly as zlib can by trying each of PNG's row filters. The guide is only a GUIDE: the page draws its own stylised ranges
# and asks this picture where the high ground is. It is not a height map to be drawn as it stands.
#
# HEIGHTS: the Terrain Tiles open dataset on AWS (https://registry.opendata.aws/terrain-tiles: Mapzen's "terrarium"
# PNG tiles, version 1.1 of 2017; at this zoom and place a mix of SRTM and GMTED2010 from the USGS, Canada's CDEM and
# NOAA's ETOPO1 sea floor, as each tile's own x-amz-meta-x-imagery-sources header tells), read 2026-11-30: the 117
# Web-Mercator tiles of zoom 9 under the map, about 0.2 km a pixel here. A cell's height is the mean of 3 x 3 points
# spread over it, each read from the mosaic between the four pixels round it. Two faults of the tiles are put right
# first:
#   - round Vancouver Island and over the north half of the Strait of Juan de Fuca zoom 9 has no sea floor, only a
#     flat 0 m; there the depths come from the 35 tiles of zoom 8 (with_sea_floor)
#   - about 800 BROKEN PIXELS, all on or beside water (lakes, reservoirs, the big rivers, the Sound, the sea stacks of
#     the coast): single pixels and small knots that are hundreds or thousands of metres out (6,020 m by the Columbia
#     near Roosevelt, -2,789 m in Hood Canal). mend() finds them and gives them the level of the sound pixels round
#     them; how it tells a broken pixel from a sharp summit, and what it cannot put right, is told there.
#
# LAND COVER: ESA WorldCover 2021 v200 (10 m, CC BY 4.0), the eight 3-degree tiles under the map, read over the
# network at a quarter of their size (the tiles' own small copy, in which a sample is the commonest class of a 4 x 4
# block of 10 m pixels: about 37 m north-south by 25 m east-west here). That puts some 267 samples in a cell; the
# cell's nine shares are their counts, scaled to add up to exactly 255. Open sea has no data in WorldCover and counts
# as water; moss and lichen count as bare; mangrove (never met here) would count as wetland. WorldCover calls the dry
# east's sagebrush grass, hardly ever shrub: read shrub and grass together.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 rasters.py      (WA_CACHE says where downloads are kept;
#       WA_DEBUG, if set, is a folder that gets check pictures of the layers)
# It ends by reading its own files back from disk and checking them against places whose height and cover are
# known; a check that fails stops it with a message.
import hashlib
import io
import json
import os
import pathlib
import re
import struct
import zlib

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
SOURCE = ('Heights: Terrain Tiles 1.1 (Mapzen, a Linux Foundation project, 2017; terrarium tiles of zooms 9 and 8), accessed '
          'on 2026-11-30 from https://registry.opendata.aws/terrain-tiles: United States 3DEP (formerly NED) and global '
          'GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey; Canada terrain data contains '
          'information licensed under the Open Government Licence – Canada; global ETOPO1 terrain data U.S. National '
          'Oceanic and Atmospheric Administration. Land cover: © ESA WorldCover project 2021 / Contains modified '
          'Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (WorldCover 10 m 2021 v200, CC BY 4.0), '
          'reduced here to the share of each class in half-kilometre cells.')


def cell(lat, lon):
    """the (row, column) of the cell a place falls in"""
    x, z = to_map(lon, lat)
    return int((z - Z0) // CELL), int((x - X0) // CELL)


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
    """degrees -> the tiles' pixel coordinates at zoom 9 (Web Mercator: x east from 180 W, y south from 85.05 N)"""
    return (lon + 180) / 360 * WORLD, (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * WORLD


def world_lonlat(px, py):
    """the tiles' pixel coordinates at zoom 9 -> degrees"""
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
    89,000 pixels of the map, 3,700 km2) the zoom-9 tiles lay it flat at exactly 0 m. The tiles one zoom coarser still
    carry NOAA's sea floor there, and agree with zoom 9 to a few metres wherever both have it. So a pixel that is
    exactly 0 takes zoom 8's depth where zoom 8 is below sea level. (The narrow channels among the Gulf Islands are
    land in zoom 8, and stay at 0.) Returns the mosaic so filled, and which pixels were."""
    c, cx, cy = mosaic(ZOOM - 1)
    coarse = read_at(c, (np.arange(m.shape[1]) + 0.5 + ox) / 2 - cx, (np.arange(m.shape[0]) + 0.5 + oy) / 2 - cy)   # zoom 8 at the middle of every zoom-9 pixel
    flat = (m == 0) & (coarse < 0)
    return np.where(flat, coarse, m), flat


# MENDING THE TILES. What tells a broken pixel from a real one was worked out against a second model of the ground
# (Copernicus DEM 90 m, used for the checking only: none of it is in the pictures). Two things together: a broken
# pixel stands further from the middle value of its 8 neighbours than the ground round it explains, AND there is
# water close by (why water is a guess: SRTM's radar gets no echo off still water, and zoom 9 here is SRTM; zoom 11,
# where the tiles bring in 3DEP, is whole at the spots that were looked at). Away from water nothing on this map
# stands more than 232 m clear of its neighbours' middle value, summits and canyon floors included; by the water the
# broken pixels run from some tens of metres to thousands. So a pixel is called broken when
#   its own cell, or one touching it, is at least a tenth water (by the land cover's count), and
#   it is 60 m + 3/4 of the roughness away from the middle value of its 8 neighbours, the roughness being the spread
#   of the middle half of the 24 pixels within two of it (nothing on a lake, hundreds of metres on a mountainside).
# Land is judged with the sea laid flat at zero, and the sea floor only against the sea floor beside it, because the
# sea floor here comes from a far coarser survey and meets the shore in a step that is no fault. The worst are found
# first and left out of the sums, then the pixels within two of them are looked at again (these need not be by the
# water themselves: a knot at the shore can reach a km inland), until nothing more turns up.
#   How it scored (the 947,000 cells of land, against the Copernicus model): before the mending 232 cells stood more
#   than 100 m off, 26 more than 200 m, the worst 684 m; after it 172, 2 and 296 m. Six real pixels are taken by
#   mistake (sharp crests above tarns, lowered by 110 to 275 m: under 50 m in a cell). What is left, and cannot be
#   told from here, is SRTM itself standing 150 to 300 m out over a square km or so in a few places of the North
#   Cascades and the Columbia Gorge (a dozen cells: cliffs its radar could not see), and one row of pixels some tens
#   of metres out just south of the 49th parallel, where the two countries' surveys meet.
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
    may = np.isfinite(g)
    may[:2] = may[-2:] = False                                          # the mosaic's rim has not all its neighbours (and lies off the map)
    may[:, :2] = may[:, -2:] = False
    bad, look = np.zeros(g.shape, bool), may & by_water                 # the first round: every pixel by water
    while True:
        ys, xs = np.nonzero(look)
        new = stands_out(np.where(bad, np.nan, g), ys, xs, alone, shelf)
        if not new.any():
            return bad
        bad[ys[new], xs[new]] = True
        look = may & ~bad & ndimage.binary_dilation(bad, structure=np.ones((5, 5), bool))   # later rounds: within two pixels of a broken one, by water or not (a knot can reach a km inland)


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
def png_rows(a, kind):
    """the rows of an RGB picture (H x W*3 bytes) under one of PNG's five row filters: each byte less a guess at it
    from the pixel to its left (a), the one above (b) or above-left (c): 0 none, 1 a, 2 b, 3 (a + b) / 2, 4 Paeth"""
    x = a.astype(np.int16)
    left, up, corner = np.zeros_like(x), np.zeros_like(x), np.zeros_like(x)
    left[:, 3:], up[1:], corner[1:, 3:] = x[:, :-3], x[:-1], x[:-1, :-3]
    if kind == 4:
        p = left + up - corner
        pa, pb, pc = np.abs(p - left), np.abs(p - up), np.abs(p - corner)
        guess = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, corner))
    else:
        guess = [np.zeros_like(x), left, up, (left + up) >> 1][kind]
    return ((x - guess) & 255).astype(np.uint8)


def png_bytes(rgb):
    """H x W x 3 bytes as a PNG file: 8-bit RGB with nothing in it but IHDR, IDAT and IEND, as small as zlib makes it.
    Every way of filtering is tried (one filter for every row, or each row the filter whose bytes are smallest, as
    libpng guesses), with zlib's two strategies, and the smallest file is kept: the same pixels whichever it is."""
    h, w, _ = rgb.shape
    a = np.ascontiguousarray(rgb).reshape(h, w * 3)
    rows = [png_rows(a, k) for k in range(5)]
    least = np.stack([np.abs(r.view(np.int8).astype(np.int32)).sum(1) for r in rows]).argmin(0)
    best = None
    for choice in [np.full(h, k) for k in range(5)] + [least]:
        raw = np.empty((h, w * 3 + 1), np.uint8)
        raw[:, 0] = choice
        for k in range(5):
            raw[choice == k, 1:] = rows[k][choice == k]
        for strategy in (zlib.Z_DEFAULT_STRATEGY, zlib.Z_FILTERED):
            z = zlib.compressobj(9, zlib.DEFLATED, 15, 9, strategy)
            data = z.compress(raw.tobytes()) + z.flush()
            if best is None or len(data) < len(best):
                best = data
    chunk = lambda name, data: struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', best) + chunk(b'IEND', b'')
    assert (np.asarray(Image.open(io.BytesIO(png))) == rgb).all(), 'the PNG does not read back as the pixels it was given'
    return png


def picture(name, rgb):
    """write H x W x 3 bytes as <name>.<hash>.png: 8-bit RGB and nothing else in the file; an older picture of that name goes. Returns the file's name."""
    assert rgb.shape == (H, W, 3) and rgb.dtype == np.uint8
    data = png_bytes(rgb)
    file = f'{name}.{hashlib.sha256(data).hexdigest()[:10]}.png'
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
    heights = cell_means(mended, ox, oy)
    dry = dry_land(counts)
    print(f'dry land: {int(dry.sum())} cells, of which {int((dry & (heights < LAND_LOW)).sum())} read under {LAND_LOW} m and are held at it')
    heights = np.where(dry, np.maximum(heights, LAND_LOW), heights)
    packed = np.rint((np.clip(heights, -1000.0, 5553.0) + 1000) * 10).astype(np.uint16)   # tenths of a metre above -1,000 m: 0..65,530
    guide = np.zeros((H, W, 3), np.uint8)
    guide[..., 0], guide[..., 1] = packed >> 8, packed & 255            # red the high byte, green the low; blue stays 0
    out = {'source': SOURCE, 'made': MADE, 'grid': {'w': W, 'h': H, 'cell': CELL, 'x0': int(X0), 'z0': int(Z0)},
           'guide': {'file': picture('guide', guide), 'encoding': 'metres above sea level = (R * 256 + G) / 10 - 1000',
                     'note': f'Dry land (a cell whose middle is on land.json\'s land and that WorldCover finds under half water) '
                             f'reads {LAND_LOW} m or more. On water and along shores the height is a mean over the cell and '
                             f'its sign means nothing: a lake\'s cells do not give its surface (some of Lake Washington\'s read '
                             f'as low as -22 m; its surface is at about 3 m), and a narrow arm of the sea can read above 0.',
                     'min': round(float(packed.min()) / 10 - 1000, 1), 'max': round(float(packed.max()) / 10 - 1000, 1)}}
    for k, letter in enumerate('ABC'):
        out['cover' + letter] = {'file': picture('cover' + letter, shares[..., 3 * k:3 * k + 3]), 'channels': CLASSES[3 * k:3 * k + 3]}
    (HERE / 'rasters.json').write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')


LAND_LOW = 0.1                                                          # metres: the least height of a cell of dry land


def dry_land(counts):
    """the cells of dry land: the middle on land.json's land (Washington and its neighbours as the page draws them;
    shapes.py makes it) and under half of the cell water by the land cover. The tiles' mean over such a cell can come
    out below sea level (a delta behind its dikes, a shore pixel that took the sea's depth); such a cell is held at
    LAND_LOW, so that on land the guide's sign tells land from sea."""
    land = json.loads((HERE / 'land.json').read_text(encoding='utf-8'))
    shapes = [shapely.geometry.Polygon(p[0], p[1:]) for ps in [land['wa']] + list(land['neighbours'].values()) for p in ps]
    on = features.rasterize([(g, 1) for g in shapes], out_shape=(H, W), transform=rasterio.Affine(CELL, 0, X0, 0, CELL, Z0)).astype(bool)
    return on & (counts[..., CLASSES.index('water')] * 2 < counts.sum(-1))


# ── the checks: everything is read back from disk, as the page will read it ──
def read_back():
    """rasters.json, the guide as metres (H x W) and the cover as shares 0..1 (H x W x 9), from the files as written"""
    info = json.loads((HERE / 'rasters.json').read_text(encoding='utf-8'))
    px = {}
    for key in ('guide', 'coverA', 'coverB', 'coverC'):
        data = (HERE / info[key]['file']).read_bytes()
        assert info[key]['file'] == f'{key}.{hashlib.sha256(data).hexdigest()[:10]}.png', 'a picture is not named by its own SHA-256'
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

    def want(what, value, low=None, high=None):
        ok = (low is None or value >= low) and (high is None or value <= high)
        print(f'{"ok  " if ok else "FAIL"} {what}: {value:.2f}' + (f'  (wanted {low} to {high})' if not ok else ''))
        if not ok:
            failed.append(what)

    def around(a, lat, lon, km):
        """the mean of a over the square of cells reaching km each way from a place"""
        j, i = cell(lat, lon)
        r = int(km / CELL)
        return a[j - r:j + r + 1, i - r:i + r + 1].mean()

    print(f'guide: lowest {metres.min():.1f} m ({int((metres <= -1000).sum())} cells of deep ocean held at -1000), highest {metres.max():.1f} m')
    assert (info['guide']['min'], info['guide']['max']) == (round(metres.min(), 1), round(metres.max(), 1))
    rainier = cell(46.8523, -121.7603)
    want('Mount Rainier, the summit\'s cell (m)', metres[rainier], 3900)
    want('... and no cell is higher (1 = so)', float(np.unravel_index(metres.argmax(), metres.shape) == rainier), 1)
    want('Mount Hood, at the south edge and lower (m)', metres[cell(45.3735, -121.6959)], 3000, metres[rainier] - 1)
    want('Mount Adams (m)', metres[cell(46.2024, -121.4909)], 3300)
    want('Mount Baker (m)', metres[cell(48.7767, -121.8144)], 2900)
    want('Mount St Helens, the crater rim at the summit (m)', metres[cell(46.1914, -122.1956)], 2200)
    want('Mount St Helens, the crater floor 1.8 km north of it (m)', metres[cell(46.2075, -122.1885)], 1500, metres[cell(46.1914, -122.1956)] - 200)
    want('Mount Olympus (m)', metres[cell(47.8013, -123.7108)], 2100)
    want('Puget Sound off Seattle (m)', metres[cell(47.62, -122.45)], -280, -150)
    # the west edge is open ocean up to 48.3 N; north of 48.43 N it crosses the shallow bank off Vancouver Island, then the island
    want('the Pacific along the west edge south of 48.3 N, its shallowest cell (m)', metres[cell(48.3, -125.0)[0]:, 0].max(), None, -100)
    want('Spokane (m)', metres[cell(47.66, -117.42)], 540, 620)
    want('the Tri-Cities (m)', metres[cell(46.23, -119.15)], 90, 140)
    want('Lake Chelan, the surface in mid-lake (m)', metres[cell(48.03, -120.34)], 325, 345)   # 48.03 N 120.34 W is the lake's middle; its surface is held near 335 m
    want('Snoqualmie Pass (m)', metres[cell(47.4245, -121.4138)], 880, 1000)
    land = json.loads((HERE / 'land.json').read_text(encoding='utf-8'))
    on = features.rasterize([(shapely.geometry.Polygon(p[0], p[1:]), 1) for ps in [land['wa']] + list(land['neighbours'].values()) for p in ps],
                            out_shape=(H, W), transform=rasterio.Affine(CELL, 0, X0, 0, CELL, Z0)).astype(bool)
    want('dry land (on land.json\'s land, under 0.49 water), its lowest cell (m)', metres[on & (share['water'] < 0.49)].min(), LAND_LOW)

    want('tree, the Hoh rain forest', share['tree'][cell(47.86, -123.93)], 0.7)
    want('crop, within 3 km of Quincy', around(share['crop'], 47.23, -119.85, 3), 0.5)
    want('crop, within 3 km of Colfax', around(share['crop'], 46.88, -117.36, 3), 0.5)
    want('built, downtown Seattle', share['built'][cell(47.61, -122.33)], 0.5)
    want('snow, Rainier\'s summit', share['snow'][rainier], 0.5)
    want('water, mid Puget Sound', share['water'][cell(47.62, -122.45)], 0.98)
    want('water, Lake Chelan in mid-lake', share['water'][cell(48.03, -120.34)], 0.98)
    want('shrub + grass, the Yakima Training Center', (share['shrub'] + share['grass'])[cell(46.75, -120.2)], 0.6)
    want('shrub + grass, the Hanford Reach', (share['shrub'] + share['grass'])[cell(46.6, -119.5)], 0.6)
    state = washington()
    print(f'Washington: {int(state.sum())} cells, {state.sum() * CELL * CELL:.0f} km2; mean shares: ' +
          ', '.join(f'{name} {share[name][state].mean():.3f}' for name in CLASSES))
    want('tree, over Washington\'s land', share['tree'][state].mean(), 0.4, 0.6)
    if os.environ.get('WA_DEBUG'):
        pictures_for_the_eye(pathlib.Path(os.environ['WA_DEBUG']), metres, cover)
    if failed:
        raise SystemExit('FAILED: ' + '; '.join(failed))


# ── pictures for the eye, not data: only when WA_DEBUG names a folder ──
TINT = [(-1000, (10, 30, 80)), (-300, (25, 70, 140)), (-1, (130, 185, 225)), (0, (60, 120, 60)), (250, (120, 160, 90)),
        (700, (190, 185, 120)), (1400, (160, 120, 85)), (2100, (175, 160, 150)), (2800, (235, 235, 235)), (4400, (255, 255, 255))]   # metres -> colour
PAINT = {'tree': (30, 95, 40), 'crop': (222, 184, 60), 'built': (215, 40, 40), 'shrub': (205, 185, 135), 'grass': (205, 185, 135),
         'bare': (140, 140, 140), 'snow': (255, 255, 255), 'water': (50, 105, 195), 'wetland': (70, 160, 150)}


def pictures_for_the_eye(folder, metres, cover):
    """the guide tinted by height and lit from the north-west, and the cover in colours (tree dark green, crop gold,
    shrub and grass tan, built red, snow white, water blue, bare grey, wetland teal): each for the whole map at 2 px
    a km, and for Puget Sound with Rainier at 6 px a km"""
    folder.mkdir(parents=True, exist_ok=True)
    h = np.where(metres < 0, metres * 0.3, metres)                      # the sea floor's relief toned down
    dx, dz = (np.gradient(h, axis=a) / (CELL * 1000) * 3 for a in (1, 0))   # the slopes east and south, drawn 3 times steeper than life
    light = np.clip((0.5 * dx + 0.5 * dz + 0.707) / np.sqrt(dx * dx + dz * dz + 1), 0, 1)    # how squarely each cell faces a light in the north-west, 45 degrees up
    tint = np.stack([np.interp(metres, [t[0] for t in TINT], [t[1][c] for t in TINT]) for c in range(3)], -1)
    views = {'guide': tint * (0.35 + 0.9 * light[..., None]), 'cover': cover @ np.array([PAINT[c] for c in CLASSES], float)}
    (j0, i0), (j1, i1) = cell(48.3, -123.3), cell(46.6, -121.2)
    for name, rgb in views.items():
        rgb = np.clip(rgb, 0, 255).astype(np.uint8)
        Image.fromarray(rgb).save(folder / f'rasters_{name}_all.png')
        Image.fromarray(rgb[j0:j1, i0:i1].repeat(3, 0).repeat(3, 1)).save(folder / f'rasters_{name}_puget.png')


if __name__ == '__main__':
    make()
    check()
