// LOW-POLY: a range style. The mountains as folded paper: flat triangular facets a few km across with crisp creases
// between them, each facet one flat colour, as in low-poly game art; the volcanoes clean faceted cones standing over
// them. How the mountains are made, in shape(ctx):
//   1. the mountain surface: the land's own heights (ctx.base) made a little taller where it is mountainous, with
//      its ridges stood further out of the ground round them and its valleys sunk further in (FACETS.rise, .ridge)
//   2. a LATTICE of points over the whole map: a regular triangular one, each point moved by a seeded amount under a
//      third of the spacing, so every triangle stays sound and nothing needs triangulating. Each point takes the
//      surface's height where it stands, and part of the way up to the highest ground near it (so the facets reach
//      for the crests rather than cutting under them), with a seeded wobble. The point nearest each named peak is
//      moved onto the peak itself and stands at its height
//   3. the VOLCANOES: each one or two clean pyramids (a few flat sides, some with a shallower cap or skirt), stood on
//      its true summit; the lattice under each is drawn down to the volcano's foot first, so the cone stands clear.
//      St Helens is a taller cone cut down by its crater, which is open to the north
//   4. every cell of G takes the height of the lattice triangle it falls in (filled flat, so the land's slope is the
//      same across a facet and changes at a crease), or a cone's where that is higher; and at the foot of the range
//      the facets give way to the ordinary land (FACETS.fade), so the style never stops at a wall
// The lattice points and the cones are handed to the ground's shader too: the style's own picture holds the
// points (four bytes each: height, and how far each was moved), and its uniforms the cones. So the shader finds the
// very facet each pixel lies on, colours it as a whole (by its height, steepness and the way it faces, with a seeded
// difference from its neighbours), and lights it by the facet's own flat slope in place of the land's smoothed one:
// the creases are as crisp as the screen, however close the camera comes, and not half-km steps. (The picture is
// read at the lattice's own texels through the ground's uOwn, not as the `own` texel under the pixel: that one
// means nothing here. The points fill a block of some 290 x 160 texels at its north-west corner; the rest is empty.)
//
//   info: { id, name, blurb }
//   shape(ctx) -> Float32Array on G: the land's map heights before the page cuts roads, water and shores into them
//   paint: { glsl, uniforms, map }: the facets' colouring of mountain country (ground.js, THE RANGE PAINT HOOK);
//     map.data is filled, and the cones' uniforms set, by shape(ctx)
//   FACETS: every number that shapes the look
import * as THREE from 'three';
import { ink } from '../sky.js';
import { G, X0, X1, Z0, Z1, lift } from '../proj.js';
import { KIND } from '../water.js';

export const info = { id: 'facets', name: 'Low-poly', blurb: 'Flat facets and crisp creases, like folded paper' };

export const FACETS = {
  size: 3.2,                                           // (km) between neighbouring lattice points: a facet's side
  jitter: 0.3,                                         // how far each point is moved off the regular lattice at most, as a share of `size` (under a third keeps every triangle sound)
  rise: 0.12,                                          // mountain country stands this much taller (a share of its height, in full where it is wholly mountainous)
  ridge: { reach: 8, gain: 0.8 },                      // (cells) the land is set against itself blurred over `reach`: what stands above that is made `gain` times more so, and what lies below sunk as much
  point: { reach: 2, share: 0.45 },                    // (cells) each point goes this share of the way up to the highest ground within `reach`: the facets reach for the crests
  wobble: 0.35,                                        // (map units) each point is raised or lowered by up to half this, seeded, times how mountainous it is: neighbouring facets tilt differently
  peakNear: 0.2,                                       // a point next to one moved onto a named peak is moved at most this share of `size` (so the triangles round a peak stay sound)
  peakFrom: 0.3,                                       // a named peak stands on the lattice where it is at least this mountainous (ctx.mtn)
  agree: 0.04,                                         // (map units) a pixel is lit by its facet's own slope while the ground drawn there is within this of the facet (more near a crease); where a road or a river has cut it further, by the ground's
  fade: [0.06, 0.4],                                   // (mtn) the facets begin to show at the first, and are whole at the second: the foot of the range
  bank: [[0.5, 1.8], [0.15, 0.7]],                     // (km from a river or a lake) the facets come down to the land's own height at the first, and are whole from the second; on a volcano's cone, a narrow groove only
  bankCoarse: 0.5,                                     // (km) and further out on the potato tier, whose water is worked out at half the detail: a narrow river's line can lie a km from its nearest water there
  seed: 11,
  // the volcanoes, by their names in landmarks.json. Each is one or two pyramids on its summit: r (km) where a
  // pyramid comes down to the volcano's foot, sides, turn (radians: how its sides are turned), top (where its top
  // stands, from the foot (0) to the summit (1)), and cap: [how far under its top (map units) its sides break to a
  // shallower slope, the share of the slope kept above]. snow (m): how much lower its snow line is than the range's
  // (its glaciers come down further); ribs: the share of its sides that show a rib of bare rock up through the snow.
  // St Helens is a cone taller than the mountain (top over 1) cut down by its crater
  volcanoes: [
    { name: 'Mount Rainier', snow: 300, ribs: 0.3, cones: [{ r: 20, sides: 11, turn: 0.3, top: 0.45, cap: [1.2, 0.5] }, { r: 13, sides: 8, turn: 0.1, top: 1, cap: [4, 0.3] }] },
    { name: 'Mount Adams', snow: 250, ribs: 0.2, cones: [{ r: 14, sides: 10, turn: 0.5, top: 0.5 }, { r: 9.5, sides: 7, turn: 0.2, top: 1, cap: [2.4, 0.12] }] },
    { name: 'Mount Baker', snow: 550, ribs: 0, cones: [{ r: 11, sides: 9, turn: 0.35, top: 1, cap: [2.2, 0.35] }] },
    { name: 'Glacier Peak', snow: 350, ribs: 0.15, cones: [{ r: 7, sides: 6, turn: 0.15, top: 1 }] },
    { name: 'Mount St. Helens', snow: 100, ribs: 0, cones: [{ r: 9, sides: 9, turn: 0.25, top: 1.22 }],
      crater: { floor: 0.55, slope: 1.8, sides: 7, turn: 0.4, half: 1, wall: 2.2, drop: 0.1 } },   // its floor (from the foot to the summit), the slope of its sides (map units a km), and its breach north: a floor `half` km either side of the middle falling `drop` a km, walls rising `wall` a km beyond
    { name: 'Mount Hood', snow: 300, ribs: 0.15, cones: [{ r: 10, sides: 7, turn: 0.6, top: 1, cap: [0.6, 0.5] }] },
  ],
  volcanoFoot: 1.15,                                   // the ring the foot is measured on, as a share of a volcano's widest r; the lattice is drawn down to the foot inside it
  // the paint: each colour as it shows on open level ground
  colour: {
    forestWet: '#2a7340', forestDry: '#5f8a48',        // the low facets: forest west of the crest, and east of it
    forestDeep: '#1d6650',                             // and the bluer green some of them lean toward, seeded
    grassDry: '#c6b27a',                               // and the open dry east
    meadow: '#97b35e',                                 // above the trees
    rockPale: '#bcb0a4', rockDark: '#7c6f7c',          // bare rock: warm grey in the light of its facets, purple-grey
    snow: '#e3eaf3', snowShade: '#c5d1e6',             // snow facing the sun, and facing away from it
    ash: '#9d8e80',                                    // St Helens' crater and breach
  },
  line: { dry: 2300, wet: 1950, north: 260, spread: 300, tree: 320, ribs: 2200 },   // (m, of the facet's own height) the snow line in the dry east and in the wet west; how far lower it comes on a north face; how far each facet's own line is moved, seeded; how far under the snow line the trees stop (on a volcano, less than half as far); how far over the snow line a volcano's ribs of rock reach
  rock: [0.5, 0.62],                                   // (slope) facets steeper than about this are bare rock (each facet's own threshold between the two, seeded)
  lift: 0.35,                                          // the light on a facet facing away from the sun lifted by this much of the sky's (so its shadow is a deep colour, not black), as on every facet, so the rest are hardly changed
  shadeTint: [0.8, 0.87, 1.06],                        // a facet facing away from the sun is tinted this much toward blue-grey
  vary: 0.16,                                          // how far one facet's colour is lighter or darker than its neighbour's (0.16: from 0.92 to 1.08)
  keep: 0.22,                                          // how much of the land's own paint (its forest crowns) shows through the low facets
};

const F = FACETS, ROOT = Math.sqrt(3) / 2, TAU = 2 * Math.PI;
// THE LATTICE: point (a, b) stands at x = west + size (a + b / 2), z = north + size ROOT b, before it is moved. It is
// kept in the style's picture at column a + SHIFT, row b; that row's texel answers for the point
const S = F.size, WEST = X0 - S, NORTH = Z0 - S, ROWS = Math.ceil((Z1 - Z0 + 2 * S) / (ROOT * S)) + 2, SHIFT = Math.ceil(ROWS / 2) + 1, COLS = Math.ceil((X1 - X0 + 2 * S) / S) + SHIFT + 3;
const JMAX = 0.6 * S;                                  // (km) the most a point can be moved, as its two bytes say: room for one moved onto a peak (at most S / root 3 from its place)
const LOW = -2, SPAN = 36;                             // (map units) the heights the points' two bytes can hold
const CONES = F.volcanoes.reduce((sum, v) => sum + v.cones.length, 0), CRATER = F.volcanoes.reduce((slot, v, i) => (v.crater ? F.volcanoes.slice(0, i).reduce((s, u) => s + u.cones.length, 0) : slot), -1);   // CRATER: the slot of the cone the crater is cut in

// a whole-number point and a seed scrambled into 0..1 (the same on every machine: 32-bit integer mixing)
const hash = (a, b, seed) => {
  let n = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(seed + 7, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const toByte = (v) => Math.max(0, Math.min(255, Math.round(v)));

// A CONE's height at a place: a pyramid whose sides are flat, the side over a place being the one whose middle faces
// it; above its cap the sides are shallower; a crater, if it has one, cut out of it. The shader's facetsCone and
// facetsCrater are the same sums
function coneAt(c, x, z) {
  const dx = x - c.x, dz = z - c.z, wedge = TAU / c.sides, mid = c.turn + (Math.floor((Math.atan2(dz, dx) - c.turn) / wedge) + 0.5) * wedge;
  let y = c.apex - c.fall * (dx * Math.cos(mid) + dz * Math.sin(mid));
  if (y > c.capAt) y = c.capAt + c.capShare * (y - c.capAt);
  const k = c.crater;
  if (k) {
    const inner = TAU / k.sides, turn = k.turn + (Math.floor((Math.atan2(dz, dx) - k.turn) / inner) + 0.5) * inner;
    y = Math.min(y, k.floor + k.slope * (dx * Math.cos(turn) + dz * Math.sin(turn)));
    const north = -dz;                                 // (the breach: a trough out of the crater's floor, running north)
    y = Math.min(y, k.floor + k.wall * Math.max(0, Math.abs(dx) - k.half) + (north > 0 ? -k.drop * north : 4 * -north));
  }
  return y;
}

// the style's picture, made the first time the style is shaped (4 MB: not held by a page that never shows it)
const map = { data: null, filter: 'nearest' };
const V4 = () => new THREE.Vector4();
const uniforms = {
  kLat: { value: new THREE.Vector4(WEST, NORTH, S, SHIFT) },               // the lattice: its west and north (km), its spacing, the column of a = 0
  kCode: { value: new THREE.Vector4(JMAX, LOW, SPAN, 0) },                // what a point's bytes mean: the most it is moved (km), the lowest height and the span of heights
  kCone: { value: Array.from({ length: 2 * Math.max(1, CONES) }, V4) },   // two for each cone: x, z, its apex's height, how fast it falls (map units a km); sides, turn, the cap's height, the share of the slope above it
  kCrater: { value: [V4(), V4(), V4()] },                                 // x, z, the floor's height, its sides' slope; sides, turn, the breach's walls and its floor's fall; the breach floor's half width
  kForestWet: { value: ink(F.colour.forestWet) }, kForestDry: { value: ink(F.colour.forestDry) }, kGrassDry: { value: ink(F.colour.grassDry) },
  kMeadow: { value: ink(F.colour.meadow) }, kRockPale: { value: ink(F.colour.rockPale) }, kRockDark: { value: ink(F.colour.rockDark) },
  kSnow: { value: ink(F.colour.snow) }, kSnowShade: { value: ink(F.colour.snowShade) }, kAsh: { value: ink(F.colour.ash) },
  kLine: { value: new THREE.Vector4(F.line.dry, F.line.wet, F.line.north, F.line.spread) },
  kLine2: { value: new THREE.Vector4(F.line.tree, F.rock[0], F.rock[1], F.line.ribs) },
  kConeLook: { value: Array.from({ length: Math.max(1, CONES) }, V4) },  // for each cone: the share of its sides with a rib of rock, how much lower its snow line is (m)
  kTint: { value: new THREE.Vector4(...F.shadeTint, F.vary) }, kLift: { value: F.lift },
  kForestDeep: { value: ink(F.colour.forestDeep) },
  kTol: { value: new THREE.Vector3() },                                   // (map units, km) how far the drawn ground may stand off a facet and still be lit as the facet: anywhere, and more near a crease (the mesh's points are a cell apart, and cut across it), within this of one
  kFade: { value: new THREE.Vector3(F.fade[0], F.fade[1], F.keep) },                // (mtn) the facets begin, and are whole; how much of the land's own paint shows through the green ones
};

export function shape(ctx) {
  const { G: { w, h }, base, mtn, at, xOf, zOf, iOf, jOf, landmarks } = ctx, { blur, maxFilter, smooth } = ctx.fields, n = w * h;
  if (!map.data) map.data = new Uint8Array(4 * n);
  const cell = ctx.G.cell * (ctx.tier === 'potato' ? 2 : 1);           // (the potato tier's mesh has a point on every second cell)
  uniforms.kTol.value.set(F.agree, cell, 1.5 * cell);
  const px = map.data;

  // 1. the mountain surface: taller, its ridges and valleys made more of, as far as the land is mountainous
  const around = blur(base, w, h, F.ridge.reach), M = new Float32Array(n);
  for (let k = 0; k < n; k++) M[k] = base[k] + mtn[k] * (F.rise * Math.max(0, base[k]) + F.ridge.gain * (base[k] - around[k]));
  const top = maxFilter(M, w, h, F.point.reach);

  // 2. the lattice: each point moved, seeded, within a disc; then the point nearest each named peak moved onto it
  const N = ROWS * COLS, dx = new Float32Array(N), dz = new Float32Array(N), snapped = new Uint8Array(N), peakY = new Float32Array(N);
  const id = (a, b) => b * COLS + a + SHIFT, placeX = (a, b) => WEST + S * (a + 0.5 * b), placeZ = (b) => NORTH + S * ROOT * b;
  for (let b = 0; b < ROWS; b++) for (let c = 0; c < COLS; c++) {
    const a = c - SHIFT, q = b * COLS + c, turn = TAU * hash(a, b, F.seed), far = F.jitter * S * Math.sqrt(hash(a, b, F.seed + 1));
    dx[q] = far * Math.cos(turn); dz[q] = far * Math.sin(turn);
  }
  const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  const inside = (a, b) => b >= 0 && b < ROWS && a + SHIFT >= 0 && a + SHIFT < COLS;
  const peaks = landmarks ? landmarks.peaks.filter((p) => p.kind === 'peak' && at(mtn, p.x, p.z) >= F.peakFrom).sort((p, q) => q.elev - p.elev) : [];
  for (const p of peaks) {
    const bb = (p.z - NORTH) / (S * ROOT), aa = (p.x - WEST) / S - 0.5 * bb;
    let best = -1, bestA = 0, bestB = 0, gap = Infinity;
    for (let b = Math.floor(bb); b <= Math.floor(bb) + 1; b++) for (let a = Math.floor(aa); a <= Math.floor(aa) + 1; a++) {
      const d = Math.hypot(placeX(a, b) - p.x, placeZ(b) - p.z);
      if (inside(a, b) && d < gap) { gap = d; best = id(a, b); bestA = a; bestB = b; }
    }
    if (best < 0 || snapped[best] || NEXT.some(([da, db]) => inside(bestA + da, bestB + db) && snapped[id(bestA + da, bestB + db)])) continue;   // (one peak to a point, and never on two neighbouring points)
    snapped[best] = 1; dx[best] = p.x - placeX(bestA, bestB); dz[best] = p.z - placeZ(bestB); peakY[best] = lift(p.elev) * (1 + F.rise);
    for (const [da, db] of NEXT) {
      if (!inside(bestA + da, bestB + db)) continue;
      const q = id(bestA + da, bestB + db), far = Math.hypot(dx[q], dz[q]), most = F.peakNear * S;
      if (far > most) { dx[q] *= most / far; dz[q] *= most / far; }
    }
  }

  // each point's place as its bytes say it (so the shader and the cells agree to the last bit), and its height
  const VX = new Float64Array(N), VZ = new Float64Array(N), VY = new Float64Array(N);
  for (let b = 0; b < ROWS; b++) for (let c = 0; c < COLS; c++) {
    const q = b * COLS + c, o = 4 * (b * w + c), a = c - SHIFT;
    px[o + 2] = toByte((dx[q] / JMAX * 0.5 + 0.5) * 255); px[o + 3] = toByte((dz[q] / JMAX * 0.5 + 0.5) * 255);
    const x = VX[q] = placeX(a, b) + (px[o + 2] / 255 * 2 - 1) * JMAX, z = VZ[q] = placeZ(b) + (px[o + 3] / 255 * 2 - 1) * JMAX;
    const m = at(mtn, x, z), y = at(M, x, z);
    VY[q] = Math.max(peakY[q], y + m * (F.point.share * (at(top, x, z) - y) + F.wobble * (hash(a, b, F.seed + 2) - 0.5)));
  }

  // 3. the volcanoes: each cone's numbers from the land round it, the lattice under it drawn down to its foot
  const cones = [], slots = uniforms.kCone.value;
  let slot = 0;
  for (const v of F.volcanoes) {
    const peak = landmarks && landmarks.peaks.find((p) => p.name === v.name);
    const widest = Math.max(...v.cones.map((c) => c.r)), ring = F.volcanoFoot * widest;
    if (!peak) { for (let c = 0; c < v.cones.length; c++, slot++) { slots[2 * slot].set(0, 0, -100, 1); slots[2 * slot + 1].set(6, 0, 100, 1); } continue; }   // (a volcano not in the data: its cones stand nowhere)
    let foot = 0;
    for (let s = 0; s < 32; s++) foot += at(M, peak.x + ring * Math.cos(TAU * s / 32), peak.z + ring * Math.sin(TAU * s / 32)) / 32;
    const summit = lift(peak.elev) * (1 + F.rise);
    for (const c of v.cones) {
      const topY = foot + c.top * (summit - foot), [drop, share] = c.cap || [0, 1], capAt = c.cap ? topY - drop : 1e3;
      const apex = c.cap ? capAt + drop / share : topY, fall = (apex - foot) / (c.r * Math.cos(Math.PI / c.sides));   // (the pyramid comes down to the foot at its sides' middles, r out)
      const cone = { x: peak.x, z: peak.z, apex, fall, sides: c.sides, turn: c.turn, capAt, capShare: share, crater: null };
      if (v.crater && c === v.cones[0]) {
        const k = v.crater;
        cone.crater = { floor: foot + k.floor * (lift(peak.elev) * (1 + F.rise) - foot), slope: k.slope, sides: k.sides, turn: k.turn, half: k.half, wall: k.wall, drop: k.drop };
        uniforms.kCrater.value[0].set(peak.x, peak.z, cone.crater.floor, k.slope); uniforms.kCrater.value[1].set(k.sides, k.turn, k.wall, k.drop); uniforms.kCrater.value[2].set(k.half, 0, 0, 0);
      }
      // (how far out the cone can still stand over the sea's level: no further is looked at, here or in the shader)
      cone.reach = apex / (fall * Math.cos(Math.PI / c.sides));
      slots[2 * slot].set(cone.x, cone.z, apex, fall); slots[2 * slot + 1].set(c.sides, c.turn, capAt, share); uniforms.kConeLook.value[slot].set(v.ribs, v.snow, 0, 0);
      cones.push(cone); slot++;
    }
    for (let q = 0; q < N; q++) {
      const d = Math.hypot(VX[q] - peak.x, VZ[q] - peak.z);
      if (d < ring) VY[q] = Math.min(VY[q], foot + (VY[q] - foot) * smooth(0.6 * ring, ring, d));
    }
  }

  // the heights into their two bytes, and back (the cells take what the shader will read)
  for (let b = 0; b < ROWS; b++) for (let c = 0; c < COLS; c++) {
    const q = b * COLS + c, o = 4 * (b * w + c), code = Math.max(0, Math.min(65535, Math.round((VY[q] - LOW) / SPAN * 65535)));
    px[o] = code >> 8; px[o + 1] = code & 255; VY[q] = LOW + SPAN * code / 65535;
  }

  // 4. every cell in mountain country filled flat from the triangle it lies in, or a cone where one stands higher
  const fade = new Float32Array(n), out = base.slice(), coned = new Uint8Array(n);
  for (let k = 0; k < n; k++) fade[k] = smooth(F.fade[0], F.fade[1], mtn[k]);
  const fill = (qa, qb, qc) => {
    const ax = VX[qa], az = VZ[qa], ex = VX[qb] - ax, ez = VZ[qb] - az, fx = VX[qc] - ax, fz = VZ[qc] - az, det = ex * fz - ez * fx;
    const ya = VY[qa], yb = VY[qb] - ya, yc = VY[qc] - ya;
    const i0 = Math.max(0, Math.ceil(iOf(Math.min(ax, VX[qb], VX[qc])))), i1 = Math.min(w - 1, Math.floor(iOf(Math.max(ax, VX[qb], VX[qc]))));
    const j0 = Math.max(0, Math.ceil(jOf(Math.min(az, VZ[qb], VZ[qc])))), j1 = Math.min(h - 1, Math.floor(jOf(Math.max(az, VZ[qb], VZ[qc]))));
    for (let j = j0; j <= j1; j++) {
      const pz = zOf(j) - az;
      for (let i = i0, k = j * w + i0; i <= i1; i++, k++) {
        if (fade[k] === 0) continue;
        const pxk = xOf(i) - ax, u = (pxk * fz - pz * fx) / det, v = (ex * pz - ez * pxk) / det;
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
        out[k] = ya + u * yb + v * yc;
      }
    }
  };
  for (let b = 0; b < ROWS - 1; b++) for (let c = 0; c < COLS - 1; c++) {
    const q = b * COLS + c;
    fill(q, q + 1, q + COLS);                          // (a, b), (a + 1, b), (a, b + 1)
    fill(q + 1, q + COLS + 1, q + COLS);               // (a + 1, b), (a + 1, b + 1), (a, b + 1)
  }
  for (const c of cones) {
    const i0 = Math.max(0, Math.floor(iOf(c.x - c.reach))), i1 = Math.min(w - 1, Math.ceil(iOf(c.x + c.reach)));
    const j0 = Math.max(0, Math.floor(jOf(c.z - c.reach))), j1 = Math.min(h - 1, Math.ceil(jOf(c.z + c.reach)));
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * w + i0; i <= i1; i++, k++) {
      if (fade[k] === 0) continue;
      const y = coneAt(c, xOf(i), zOf(j));
      if (y > out[k]) { out[k] = y; coned[k] = 1; }
    }
  }
  // the facets eased into the ordinary land at the foot of the range, and down to the land's own height along every
  // river and lake, in a narrower groove on a volcano (above the canyons' reach, near a river's spring, nothing else
  // would bring them down to it)
  const { d: wetD, kind: wetKind } = ctx.shore;
  const [land, cone] = F.bank, more = ctx.tier === 'potato' ? F.bankCoarse : 0;
  for (let k = 0; k < n; k++) {
    const bank = wetKind[k] === KIND.river || wetKind[k] === KIND.lake ? (coned[k] ? smooth(cone[0] + more, cone[1] + more, wetD[k]) : smooth(land[0] + more, land[1] + more, wetD[k])) : 1;
    out[k] = base[k] + fade[k] * bank * (out[k] - base[k]);
  }
  return out;
}

// THE PAINT. For each pixel the shader finds the lattice triangle it lies on: it starts from the triangle the place
// would be in were no point moved, and steps across an edge toward the place (to the triangle across the edge
// facing the vertex it is furthest behind) until it is inside one; a few steps at most. A cone standing higher there
// is the facet instead. The facet's flat slope and its middle's height and wetness choose its colour, and its slope
// relights it
const coneCode = Array.from({ length: CONES }, (_, s) => `
    { vec4 A = kCone[${2 * s}], B = kCone[${2 * s + 1}];
      if (A.z - 0.85 * A.w * length(p - A.xy) > f.x) {
        vec4 c = facetsCone(p, A, B);${s === CRATER ? `
        c = facetsCrater(p, c);` : ''}
        if (c.x > f.x) { f = vec4(c.xyz, hash(vec2(${s * 37}.0 + c.w, 5.0))); kind = c.w >= 200.0 ? 2.0 : c.w >= 64.0 ? 1.3 : 1.0; centre = A.xy; look = kConeLook[${s}].xy; }
      } }`).join('');

const glsl = /* glsl */`
  uniform vec3 kTol; uniform vec4 kLat, kCode, kCone[${2 * Math.max(1, CONES)}], kCrater[3], kConeLook[${Math.max(1, CONES)}], kLine, kTint; uniform vec3 kFade; uniform vec4 kLine2;
  uniform float kLift; uniform vec3 kForestDeep, kForestWet, kForestDry, kGrassDry, kMeadow, kRockPale, kRockDark, kSnow, kSnowShade, kAsh;
  #ifdef OWN_MAP
  // a lattice point (a, b): where it stands (x, z) and its height
  vec3 facetsPoint(vec2 ab) {
    vec4 t = texture2D(uOwn, (vec2(ab.x + kLat.w, ab.y) + 0.5) / vec2(${G.w}.0, ${G.h}.0));
    vec2 at = kLat.xy + kLat.z * vec2(ab.x + 0.5 * ab.y, ${ROOT} * ab.y) + (t.ba * 2.0 - 1.0) * kCode.x;
    return vec3(at, kCode.y + kCode.z * (t.r * 65280.0 + t.g * 255.0) / 65535.0);
  }
  // how far p is toward B and C from A (and the rest toward A): all three 0 or more inside the triangle
  vec3 facetsBary(vec2 p, vec2 A, vec2 B, vec2 C) {
    vec2 e = B - A, f = C - A, q = p - A; float d = e.x * f.y - e.y * f.x;
    float u = (q.x * f.y - q.y * f.x) / d, v = (e.x * q.y - e.y * q.x) / d;
    return vec3(1.0 - u - v, u, v);
  }
  // the lattice's facet over p: its height there, its rise a km east and south, a number of its own (0..1); and its middle
  vec2 fMiddle; float fMean, fEdge;
  vec4 facetsLattice(vec2 p) {
    float b = (p.y - kLat.y) / (${ROOT} * kLat.z), a = (p.x - kLat.x) / kLat.z - 0.5 * b;
    vec2 c = floor(vec2(a, b)), r = vec2(a, b) - c, ia = c, ib = c + vec2(1.0, 0.0), ic = c + vec2(0.0, 1.0);
    if (r.x + r.y > 1.0) ia = c + vec2(1.0, 1.0);
    vec3 A = facetsPoint(ia), B = facetsPoint(ib), C = facetsPoint(ic), l;
    for (int s = 0; s < 5; s++) {
      l = facetsBary(p, A.xy, B.xy, C.xy);
      float least = min(l.x, min(l.y, l.z));
      if (least > -1e-4) break;
      // (the triangle across the edge facing the vertex p is furthest behind: on a triangular lattice its far point is the edge's two less that vertex)
      if (l.x == least) { ia = ib + ic - ia; A = facetsPoint(ia); }
      else if (l.y == least) { ib = ia + ic - ib; B = facetsPoint(ib); }
      else { ic = ia + ib - ic; C = facetsPoint(ic); }
    }
    l = facetsBary(p, A.xy, B.xy, C.xy);
    vec2 e = B.xy - A.xy, f = C.xy - A.xy; float rb = B.z - A.z, rc = C.z - A.z, d = e.x * f.y - e.y * f.x;
    fMiddle = (A.xy + B.xy + C.xy) / 3.0; fMean = (A.z + B.z + C.z) / 3.0;
    fEdge = abs(d) * min(l.x / length(C.xy - B.xy), min(l.y / length(f), l.z / length(e)));   // (km to the nearest edge: each share times the height of the triangle over that edge)
    return vec4(dot(l, vec3(A.z, B.z, C.z)), vec2(rb * f.y - rc * e.y, e.x * rc - f.x * rb) / d, hash(ia + ib + ic));
  }
  // a cone's side over p (shape(ctx)'s coneAt): its height, its rise east and south, and which side it is (64 more on the cap)
  vec4 facetsCone(vec2 p, vec4 A, vec4 B) {
    vec2 d = p - A.xy; float wedge = 6.2831853 / B.x, k = floor((atan(d.y, d.x) - B.y) / wedge), mid = B.y + (k + 0.5) * wedge;
    vec2 u = vec2(cos(mid), sin(mid)); float y = A.z - A.w * dot(d, u); vec2 g = -A.w * u; k = mod(k, B.x);
    if (y > B.z) { y = B.z + B.w * (y - B.z); g *= B.w; k += 64.0; }
    return vec4(y, g, k);
  }
  // St Helens' crater cut out of its cone, and the breach north out of it (numbered from 200)
  vec4 facetsCrater(vec2 p, vec4 c) {
    vec2 d = p - kCrater[0].xy; float wedge = 6.2831853 / kCrater[1].x, k = floor((atan(d.y, d.x) - kCrater[1].y) / wedge), mid = kCrater[1].y + (k + 0.5) * wedge;
    vec2 u = vec2(cos(mid), sin(mid)); float y = kCrater[0].z + kCrater[0].w * dot(d, u);
    if (y < c.x) c = vec4(y, kCrater[0].w * u, 200.0 + mod(k, kCrater[1].x));
    float north = -d.y, fall = north > 0.0 ? kCrater[1].w : 4.0;
    float wall = step(kCrater[2].x, abs(d.x));                         // (0 on the breach's floor, 1 on its walls)
    y = kCrater[0].z + kCrater[1].z * max(0.0, abs(d.x) - kCrater[2].x) + (north > 0.0 ? -kCrater[1].w * north : 4.0 * -north);
    if (y < c.x) c = vec4(y, kCrater[1].z * sign(d.x) * wall, fall, 210.0 + mix(2.0, step(0.0, d.x), wall));
    return c;
  }
  // the ground's own light on a slope (ground.js, step 6, less the clouds)
  vec3 facetsLight(vec3 n) {
    return uSunLight * max(dot(n, uSunDir), 0.0) * mix(uLightSet.x, 1.0, gShade) + mix(uSkyDown, uSkyUp, 0.5 + 0.5 * n.y) + uSkyUp * uLightSet.y * max(dot(n, uFillDir), 0.0);
  }
  // a facet's colour: by its height, steepness and the way it faces, a little different from its neighbours' (fGreen: 1 on a facet of forest or grass)
  float fGreen;
  // (kind: 0 the lattice, 1 a cone's side, 1.3 its cap, 2 a crater; look: a cone's ribs and how much lower its snow line is)
  vec3 facetsColour(float metres, vec3 n, float wet, float tree, float seed, float kind, vec2 look) {
    float slope = 1.0 - n.y, s2 = fract(seed * 7.31 + 0.13), s3 = fract(seed * 13.7 + 0.41);
    float north = -n.z / max(length(n.xz), 1e-3) * smoothstep(0.02, 0.12, slope);
    float snowLine = mix(kLine.x, kLine.y, wet) - kLine.z * north + kLine.w * (seed - 0.5) - look.y;
    float treeLine = snowLine - kLine2.x * (1.0 - 0.6 * step(0.5, kind)), rocky = step(mix(kLine2.y, kLine2.z, s2), slope) * step(kind, 0.5);   // (a volcano's sides are forest, meadow and snow, never rock but in its ribs)
    vec3 low = mix(kGrassDry, mix(kForestDry, mix(kForestWet, kForestDeep, s2 * s2), wet), clamp(1.6 * tree + 0.6 * wet, 0.0, 1.0)) * (0.92 + 0.16 * s3);
    vec3 rock = mix(kRockDark, kRockPale, s3);
    vec3 c = mix(low, kMeadow * (0.92 + 0.16 * s3), step(treeLine, metres));
    float bare = rocky * step(treeLine - 700.0, metres);
    c = mix(c, rock, bare);
    fGreen = (1.0 - step(treeLine, metres)) * (1.0 - bare);
    float rib = step(0.5, kind) * step(kind, 1.1) * step(s3, look.x) * step(snowLine - 150.0, metres) * step(metres, snowLine + kLine2.w);   // (a volcano's side below its cap: some show a rib of rock up through the glaciers)
    float snow = step(snowLine, metres) * (1.0 - rocky * step(0.5, s3)) * (1.0 - rib);   // (steep rock high up keeps half its facets bare)
    c = mix(c, rock, rib);
    float sunward = dot(normalize(n.xz + 1e-4), normalize(uSunDir.xz)) * smoothstep(0.0, 0.1, slope);   // (-1 facing straight away from the sun, 0 level, 1 straight toward it)
    c = mix(c, mix(kSnowShade, kSnow, smoothstep(-0.6, 0.3, sunward)), snow);
    c = mix(c, kAsh * (0.9 + 0.2 * s3), step(1.5, kind));
    float away = clamp(-dot(n.xz, normalize(uSunDir.xz)) * 3.0, 0.0, 1.0);
    c *= mix(vec3(1.0), kTint.rgb, away * (1.0 - snow));
    return c * (1.0 - 0.5 * kTint.w + kTint.w * seed);
  }
  #endif

  vec3 rangePaint(vec3 cover, float y, float metres, float slope, vec3 n, vec2 p, float mtn, vec4 own) {
    #ifdef OWN_MAP
    if (mtn < 0.002) return cover;
    vec4 f = facetsLattice(p); vec2 centre = fMiddle; float kind = 0.0, mean = fMean, edge = fEdge; vec2 look = vec2(0.0);
    ${coneCode}
    if (kind > 0.5) { mean = f.x; edge = 0.0; }                      // (a cone's side is coloured by the height at the pixel: the snow line runs across it)
    vec3 nf = normalize(vec3(-f.y, 1.0, -f.z));
    vec2 at = (centre - uMap.xy) * uMap.zw;
    float wet = texture2D(uPaint, at * uPaintLand).a, tree = max(texture2D(uLandB, at).r, step(0.5, kind)), whole = smoothstep(kFade.x, kFade.y, texture2D(uLandA, at).a);
    // (a volcano's skirts are read as forest: the cover at its summit says nothing of them)
    vec3 c = facetsColour(unlift(mean), nf, wet, tree, f.w, kind, look);
    c = mix(c, cover, kFade.z * fGreen);             // (the forest's crowns show a little through the green facets)
    c = mix(cover, c, max(whole, step(0.5, kind)));
    // relit by the facet's own slope where the ground is the facet's (not where a road or a river has cut it)
    float tol = kTol.x + kTol.y * min(length(f.yz), 2.5) * (1.0 - smoothstep(0.0, kTol.z, edge));
    float agree = (1.0 - smoothstep(tol, 2.0 * tol + 0.05, abs(y - f.x))) * smoothstep(kFade.x, kFade.y, mtn);
    vec3 lifted = kLift * uSkyUp;
    return c * mix(vec3(1.0), clamp((facetsLight(nf) + lifted) / (facetsLight(n) + lifted), 0.25, 4.0), agree);
    #else
    return cover;
    #endif
  }
`;

export const paint = { glsl, uniforms, map };
