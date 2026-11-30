// THE MAP'S COORDINATES, the same as wa/data/proj.py (the script the data was baked with). Washington laid flat:
// x is kilometres east and z kilometres south of the state's middle (47.27 N, 120.88 W), longitude and latitude
// scaled straight, so the 49th parallel and the Idaho line stay straight, as people draw the state. North is -z,
// east +x, up +y, and one unit is one kilometre. The map's rectangle is 640 x 424 km: the state with a margin of
// sea, British Columbia, Idaho and Oregon round it.
//
// GRIDS. A grid is { w, h, cell }: w x h cells of `cell` km laid over the whole rectangle, row 0 along the north
// edge. Cell (i, j) is centred at x = X0 + (i + 0.5) * cell, z = Z0 + (j + 0.5) * cell, and a FIELD on the grid is a
// typed array holding that cell at index j * w + i. G is the data pictures' own grid, half a km a cell; the
// ground's points stand on its cell centres. gridTimes(n) is G cut n times finer each way (the water's grid, F).
//
// HEIGHT. True metres become map units through ONE curve, lift(m) = k * (2.6 + 0.55 * k) with k = m / 1000. Sea
// level stays 0, Snoqualmie Pass (921 m) stands 2.9 up, a 2,000 m crest 7.4 and Rainier (4,392 m) 22: low ground
// is raised 2.6 times and high ground more, so the mountains stand toy-tall. Water levels, passes and plains all
// go through the same curve, so everything keeps its place against everything else. unlift(y) is the way back.
//
//   toMap(lon, lat) -> [x, z] (km);   toLonLat(x, z) -> [lon, lat] (degrees)
//   lift(m) -> map units;   unlift(y) -> metres
//   xOf(i, cell), zOf(j, cell) -> a cell's centre (km);   iOf(x, cell), jOf(z, cell) -> the cell a place is in,
//     as a fraction: 12.0 is the centre of cell 12 and 12.5 the line between cells 12 and 13 (cell: G's unless given)
//   gridTimes(n) -> { w, h, cell }

export const LAT0 = 47.27, LON0 = -120.88;             // the map's middle (degrees)
export const KX = 75.672;                              // km per degree of longitude at LAT0 (WGS84)
export const KZ = 111.176;                             // km per degree of latitude at LAT0
export const X0 = -320, X1 = 320, Z0 = -212, Z1 = 212; // the rectangle (km): its west, east, north and south edges
export const G = { w: 1280, h: 848, cell: 0.5 };       // the data pictures' grid

export const toMap = (lon, lat) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];
export const toLonLat = (x, z) => [LON0 + x / KX, LAT0 - z / KZ];

const LIFT = { a: 2.6, b: 0.55 };                      // map units for the first km, and how much more each km above it adds
export const lift = (m) => { const k = m / 1000; return k * (LIFT.a + LIFT.b * k); };
// (the curve turns back up below -2,364 m, deeper than any sea floor in the data: unlift answers that depth for anything lower)
export const unlift = (y) => 1000 * (Math.sqrt(Math.max(0, LIFT.a * LIFT.a + 4 * LIFT.b * y)) - LIFT.a) / (2 * LIFT.b);

export const xOf = (i, cell = G.cell) => X0 + (i + 0.5) * cell;
export const zOf = (j, cell = G.cell) => Z0 + (j + 0.5) * cell;
export const iOf = (x, cell = G.cell) => (x - X0) / cell - 0.5;
export const jOf = (z, cell = G.cell) => (z - Z0) / cell - 0.5;
export const gridTimes = (n) => ({ w: G.w * n, h: G.h * n, cell: G.cell / n });
