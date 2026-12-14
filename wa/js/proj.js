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
// HEIGHT. True metres become map units through ONE curve, lift(m) = k * (a + b * k) with k = m / 1000: sea level
// stays 0, low ground is raised `a` times and high ground more, so the mountains stand toy-tall. Water levels, passes
// and plains all go through the same curve, so everything keeps its place against everything else. unlift(y) is the
// way back. How tall is the visitor's (the panel's Relief, RELIEF below): `a` and `b` follow it, `b` faster, so a
// lower relief is both flatter and less pointy. On the curve the map was first drawn with (2.6 and 0.55, until
// 2026-12-02) Snoqualmie Pass (921 m) stood 2.9 up, a 2,000 m crest 7.4 and Rainier (4,392 m) 22; at the 80% it
// opens at now they stand 2.2, 5.3 and 15 (at 40%: 1.0, 2.5 and 6.4; at 160%: 4.6, 11.9 and 35).
//
//   toMap(lon, lat) -> [x, z] (km);   toLonLat(x, z) -> [lon, lat] (degrees)
//   lift(m) -> map units;   unlift(y) -> metres
//   setTall(tall) -> unlift as it was: the relief set (1 is 100%; held within RELIEF.range), and the old curve's way
//     back handed over, so that heights already worked out can be carried over to the new curve: lift(was(y))
//   tall() -> the relief as it stands;   tallness() -> how tall the land stands against the curve the map's other
//     heights in map units were tuned on (lift(2,000 m) over 7.4): what such a height is multiplied by to keep its place
//   liftParts() -> [a, b]: the curve's two numbers as they stand (the ground's shader has its own unlift: ground.js)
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

// THE RELIEF: how tall the land is drawn
export const RELIEF = {
  a: 2.6,                                              // (map units) the first km of height at 100%
  b: 0.42,                                             // and how much more each km above it adds at 100% (2026-12-02: was 0.55, and Rainier read as a spike: "It definitely doesn't look so pointy in real life, just big")
  sharpen: 1.6,                                        // `b` follows the relief to this power, `a` straight: a lower relief takes the high ground down further than the low
  tall: 0.8,                                           // the relief the map opens at (2026-12-02: at 100% the Cascades stood like teeth)
  range: [0.4, 1.6],                                   // the lowest and the highest the panel offers
  tuned: 7.4,                                          // (map units) lift(2,000 m) on the curve the map's own heights in map units were set against (2.6, 0.55)
};
const LIFT = { tall: 1, a: 0, b: 0 };
const curve = (tall) => ({ tall, a: RELIEF.a * tall, b: RELIEF.b * Math.pow(tall, RELIEF.sharpen) });
// (the curve turns back up below -a / 2b km, deeper than any sea floor in the data: unlift answers that depth for anything lower)
const back = (c) => (y) => 1000 * (Math.sqrt(Math.max(0, c.a * c.a + 4 * c.b * y)) - c.a) / (2 * c.b);
export const lift = (m) => { const k = m / 1000; return k * (LIFT.a + LIFT.b * k); };
export const unlift = (y) => 1000 * (Math.sqrt(Math.max(0, LIFT.a * LIFT.a + 4 * LIFT.b * y)) - LIFT.a) / (2 * LIFT.b);
export const setTall = (tall) => {
  const was = back({ ...LIFT });
  Object.assign(LIFT, curve(Math.min(RELIEF.range[1], Math.max(RELIEF.range[0], +tall || RELIEF.tall))));
  return was;
};
export const tall = () => LIFT.tall;
export const tallness = () => lift(2000) / RELIEF.tuned;
export const liftParts = () => [LIFT.a, LIFT.b];
setTall(RELIEF.tall);

export const xOf = (i, cell = G.cell) => X0 + (i + 0.5) * cell;
export const zOf = (j, cell = G.cell) => Z0 + (j + 0.5) * cell;
export const iOf = (x, cell = G.cell) => (x - X0) / cell - 0.5;
export const jOf = (z, cell = G.cell) => (z - Z0) / cell - 0.5;
export const gridTimes = (n) => ({ w: G.w * n, h: G.h * n, cell: G.cell / n });
