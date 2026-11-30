# THE MAP'S OWN COORDINATES, shared by every script in this folder (the page's wa/js/proj.js says the same in JS).
# Washington laid flat: x is kilometres east and z kilometres south of the state's middle (47.27 N, 120.88 W), by
# scaling longitude and latitude straight (an equirectangular map, true to scale at the middle's latitude), so the
# 49th parallel and the Idaho line stay straight, as people draw the state. North is -z and east +x, as everywhere
# on the site; height is y, in the page's own units.
#
# The map's rectangle is 640 x 424 km: the state (about +-300 by +-192 km) with a margin of sea, British Columbia,
# Idaho and Oregon round it. Pictures of the whole map (the guide heights, the land cover) are 1280 x 848, half a
# kilometre a pixel, row 0 the north edge: pixel (i, j) covers x from X0 + i/2 to X0 + (i + 1)/2, z likewise from Z0.

LAT0, LON0 = 47.27, -120.88
KX = 75.672                                            # km per degree of longitude at LAT0 (WGS84)
KZ = 111.176                                           # km per degree of latitude at LAT0
X0, X1, Z0, Z1 = -320.0, 320.0, -212.0, 212.0          # the rectangle (km): its west, east, north and south edges
CELL = 0.5                                             # km a pixel in the whole-map pictures
W, H = int((X1 - X0) / CELL), int((Z1 - Z0) / CELL)    # 1280 x 848


def to_map(lon, lat):
    """degrees -> (x, z) in km"""
    return (lon - LON0) * KX, -(lat - LAT0) * KZ


def to_lonlat(x, z):
    """(x, z) in km -> degrees"""
    return LON0 + x / KX, LAT0 - z / KZ


# the rectangle in degrees (west, south, east, north), for clipping a source before it is laid flat
LON_W, LAT_N = to_lonlat(X0, Z0)
LON_E, LAT_S = to_lonlat(X1, Z1)
BBOX = (LON_W, LAT_S, LON_E, LAT_N)


def r2(v):
    """a coordinate as the data files keep it: km to two places (10 m)"""
    return round(float(v), 2)
