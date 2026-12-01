// MODEL KIT: a range style. Mountain country is a gentle upland, and the mountains are separate little models
// standing on it, as the mountain pieces on a board game's map are: a handful of shapes made in code, a few thousand
// of them laid where the real mountains are, each sized, turned and tinted on its own. The volcanoes are pieces of
// their own, each made with more care.
//
// HOW THE MOUNTAINS ARE MADE, step by step:
//   1. the upland   in mountain country the land is brought down to its valley floor (the lowest ground within
//                   KIT.upland.floor km, smoothed) and only a share of the relief above it is kept: the real valleys
//                   stay where they are, the ridges between them sink. It eases into ctx.base where mtn fades out
//   2. the plan     one candidate in every KIT.step km square, on the highest ground in it (so pieces stand on the
//                   real tops and the valleys stay open). Each is given a shape by what the country is there (jagged
//                   peaks in the high North Cascades, peaks, twins and ridges elsewhere, wooded hills and flat-topped
//                   mesas lower down) and a size from the real top near it: a piece's top is the true height made
//                   toy-tall. The tallest are laid first and the rest fill in round them, closer together where the
//                   mountains are high, kept off the highways and the water (ctx.road, ctx.shore: shrunk to fit, or
//                   left out), so every pass is an open avenue between the pieces. Before them come the named peaks
//                   (at their own places), the long ridges of the Yakima fold belt (laid end to end along their
//                   crests, the steep face to the north) and the walls of the gorges and canyons (ridge pieces either
//                   side of the river, whose real walls are kept)
//   3. the volcanoes   made one by one (KIT.heroes): Rainier broad with glacier tongues and Little Tahoma, Adams long
//                   and flat-topped, Baker a clean cone, Glacier Peak smaller among the crest's pieces, St Helens with
//                   its crater open to the north, Hood in Oregon. Their own ground is raised under them a little lower
//                   than they are, so they cast their shadows and their rivers run off them
//   4. the bumps    under each piece the ground is raised a little (hidden inside it), so pieces throw shadows on
//                   the land round them as the sun moves
//   5. the paint    the style's picture (paint.map) has the ground darkened in a ring round every piece's foot, and
//                   high country paled to meadow and scree between the pieces (the snow and ice are the pieces' now)
//   6. the drawing  dress() stands the pieces on the finished land: one InstancedMesh for each shape, the volcanoes
//                   in one mesh of their own, all under one plain lit material (three's Lambert) whose colours are
//                   worked out on the piece: a skirt of forest or grass, alpine meadow and rock above its treeline,
//                   snow above its snow line (both from the real heights, so only the high pieces are white), the
//                   land's own shade folded in, and greyed outside Washington as the ground is
//
//   info: { id, name, blurb }
//   shape(ctx) -> Float32Array on G: the upland, the volcanoes' and the pieces' ground (and the plan, kept for dress)
//   dress(ctx, land) -> THREE.Group: the pieces and the volcanoes, standing on land.heightAt
//   paint = { glsl, uniforms, map }: the ground between the pieces (ground.js's range paint hook)
//   KIT: every number of the look
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1 } from '../proj.js';
import { ink, lightAt, SKY } from '../sky.js';
import { PAINT, crestAt } from '../paint.js';
import { KIND } from '../water.js';

export const info = { id: 'kit', name: 'Model kit', blurb: 'Separate little mountains standing on the land, like the pieces on a game board.' };

// every number that shapes the look
export const KIT = {
  upland: { floor: 3, keep: 0.3, mtn: [0.04, 0.45], fold: [0.55, 1.15], walls: [3, 9], water: 2.5 },   // the valley floor is the lowest ground within `floor` km (then smoothed as much); `keep` of the relief above it is kept; wholly upland from the second mtn, not at all under the first; along a fold ridge wholly upland within the first share of its half-width, not at all past the second; a gorge or canyon keeps its real walls within the first `walls` km, upland only from the second; within `water` km of a river or lake the ground is held up to the water's level (or the page's rims would leave a dyke along it)
  step: 2,                                             // (km) one candidate in each square this size, on its highest ground
  least: 0.24,                                         // (mtn) no piece where mountain country is under this,
  thin: [0.24, 0.56],                                  // and from the first to the second only some of the candidates are taken (by chance), so the pieces thin out at the edge of the mountains
  reach: 2,                                            // (km) a piece's top is the highest true ground within this of it
  tall: 1.04,                                          // a piece's top against the true top lifted (1: as tall as the plain style's mountain)
  lowest: 0.45,                                        // (map units) no piece is less tall than this
  bare: -60,                                           // (km) south of this, in the dry east, a low top is bare hills and fold ridges, left to the fold belt's own pieces: no wooded knolls
  hill: 1450,                                          // (m) a candidate whose true top is under this is a wooded hill (or a mesa), not a mountain,
  hills: 0.5,                                          // (mtn) and there is none where mountain country is under this
  beyond: 0.6,                                         // outside Washington this share fewer pieces (the land there is only the setting)
  high: 2100,                                          // (m) over this, in the North Cascades, the jagged pieces come in
  jagNorth: -55,                                       // (km) the North Cascades: north of this
  wide: [1.1, 5.4],                                    // (km) the least and most a piece's base reaches from its middle
  vary: [0.24, 0.22],                                  // each piece this much taller or shorter, wider or narrower, by its own chance
  gap: [0.84, 0.56],                                   // pieces stand at least this share of their two radii apart: in low country the first, where the true tops are high (`gapHigh` m) the second
  gapHigh: [1500, 2400],
  crest: { reach: 7, boost: 0.14 },                    // (km) within `reach` of a crest line a piece is up to `boost` taller, and a long piece turned along the crest
  clear: { road: [0.95, 1.1], water: [0.72, 0.35], edge: 1.5 },   // a piece's middle stays (this share of its reach + this many km) from a highway, and from water; and `edge` km inside the map
  humble: [0.55, 2.4],                                 // pieces near a volcano are made as small as the first share at its foot, back to their own size by the second (shares of its reach)
  shrink: [1, 0.8, 0.62, 0.48],                        // a piece that does not fit is tried again at these sizes before it is left out
  walls: { off: 5, tall: 1.6, wide: [1.6, 3.2] },           // the gorges' walls: ridge pieces this far (km) each side of the river's line, this much taller than the true tops there, their half-width (km) at least and at most
  fold: { tall: 1.1, wide: [1.4, 3.4], width: 0.32, step: 0.78 },   // the fold belt's ridges: their height against the true crest's lifted; half-width (km) from the ridge's own (`width` of its mean half-width); laid along the crest at `step` of a piece's length
  named: { boost: 1.12, least: 2, water: 0.6 },        // the named peaks (show 1 or 2 in the landmarks): this much taller, at least this tall, and let this much closer to water
  snow: { wet: 1480, dry: 1900, sea: 1150, jitter: 140 },   // (m) the snow line on the pieces: wet west, dry east, and in the Olympics, which stand in the sea's weather; each piece's own moved this much either way
  cap: 0.48,                                           // a mountain piece's snow comes no lower than this share of its height, wherever it stands
  tree: { wet: 1550, dry: 1850, jitter: 120 },         // (m) the treeline: alpine meadow and rock above it
  bump: { wide: 0.46, tall: 0.5, fold: 0.38 },         // the ground raised under a piece: out to this share of its reach, to this share of its height (a fold ridge's less, being low and long): kept inside the piece, so only its shadow shows
  shade: 0.5,                                          // a piece in the land's shadow keeps this much of its colour (on the side it faces the sun from)
  foot: { inner: 0.75, outer: 1.45, dark: 0.34, lean: 0.3 },   // the ring painted dark round a piece's foot: from and to (shares of its reach); how dark at most; how far it is pushed away from the sun (share of its reach)
  alpine: [1350, 2000],                                // (m) between the pieces the ground pales to meadow and scree as the TRUE ground rises over this
  sink: 0.22,                                          // a piece's skirt reaches this share of its height under the ground, so it stands on a slope with no gap
  potato: 0.6,                                         // on the lowest tier the shapes have this share of their points round each ring
  heroTall: 1,                                         // a volcano's top against its true height lifted (each may say its own `tall`)
  heroes: {                                            // the volcanoes (by their names in landmarks.json). R: the base's reach (km); long: how much longer north-south; p: how concave the flanks (1 a straight cone); flat: where the top is cut off flat (1: a point); lobes: how many ribs and glaciers round it, and how deep; snow: its snow line (m), and how much lower the glaciers reach; clear: how close the other pieces come (share of R)
    'Mount Rainier': { R: 16, tall: 0.93, p: 1.8, flat: 0.64, lobes: [11, 0.045], snow: [1900, 650], clear: 0.8, bumps: [[95, 0.36, 0.1, 0.09], [300, 0.5, 0.08, 0.03]] },   // bumps: [bearing (degrees from north), how far out (share of R), how wide, how tall (share of the height)]: Little Tahoma on the east flank, and a shoulder on the north-west
    'Mount Adams': { R: 13, long: 1.25, p: 1.5, flat: 0.66, lobes: [12, 0.04], snow: [2150, 450], clear: 0.82, bumps: [[185, 0.2, 0.12, 0.04]] },   // the false summit to the south
    'Mount Baker': { R: 8.5, p: 1.55, flat: 0.98, lobes: [9, 0.05], snow: [1700, 550], clear: 0.82 },
    'Glacier Peak': { R: 6.2, p: 1.7, flat: 0.96, lobes: [7, 0.09], snow: [1850, 400], clear: 0.78 },
    'Mount St. Helens': { R: 8.5, p: 1.35, flat: 1, lobes: [9, 0.05], snow: [2400, 120], clear: 0.82, crater: { u: 0.32, floor: 0.5, open: 0, wide: 95, fall: 1.25, ash: 0.95 } },   // crater: its rim's reach (share of R), its floor (share of the height), the bearing it is open to and how wide (degrees), how steeply the slope out of it falls (1 straight), how grey the blast zone
    'Mount Hood': { R: 8, p: 1.7, flat: 0.98, lobes: [8, 0.06], snow: [1950, 450], clear: 0.82 },
  },
  colour: {
    rock: '#a19d97', rockDark: '#6b6763',              // rock on a piece: in the light, and in its cracks
    meadow: '#9fae6c',                                 // above the treeline: heather and alpine meadow
    snow: '#dfe6ef',                                   // snow and ice
    ash: '#a9a39b',                                    // St Helens's pumice and ash
    scree: '#b2ab9c',                                  // between the pieces, high up and steep: scree
    ground: '#9fb46a',                                 // and on the level: meadow
  },
};

// THE SHAPES (step 2 and dress): how steep each is (height over reach), the radius it keeps the others off by and the
// most it reaches (shares of its reach), the most of its height its forest climbs (a mountain piece is rock above
// that whatever the real treeline: green to the top it reads as a tree, not a mountain), and how it is put together
// from cones (made below)
const KINDS = {
  peak: { steep: 1.15, spread: 1, long: 1, trees: 0.4 },
  jag: { steep: 1.45, spread: 1, long: 1, trees: 0.3 },
  twin: { steep: 1.05, spread: 1.12, long: 1.3, trees: 0.42 },
  ridge: { steep: 0.95, spread: 1.45, long: 2.1, trees: 0.55 },
  hill: { steep: 0.62, spread: 1, long: 1, trees: 2 },
  mesa: { steep: 0.42, spread: 1, long: 1, trees: 2 },
  fold: { steep: 0.5, spread: 1.5, long: 2.6, trees: 2 },
};
const NAMES = Object.keys(KINDS);

// ── small helpers ─────────────────────────────────────────────────────────────
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const rad = (degrees) => degrees * Math.PI / 180;
// 0..1 from whole numbers, the same in every browser (Math.imul keeps it to 32 bits)
const hash = (i, j, s = 0) => { let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(s | 0, 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// a field on G made half as fine, each new cell the lowest, highest or mean of four ('min', 'max', 'mean'): the slow,
// broad fields are worked out on that, four times quicker; and such a field read back on G, between its cells
const halve = (src, w, h, pick) => {
  const hw = w >> 1, hh = h >> 1, out = new Float32Array(hw * hh);
  for (let j = 0, c = 0; j < hh; j++) for (let i = 0, k = 2 * j * w; i < hw; i++, c++, k += 2) {
    const a = src[k], b = src[k + 1], d = src[k + w], e = src[k + w + 1];
    out[c] = pick === 'min' ? Math.min(a, b, d, e) : pick === 'max' ? Math.max(a, b, d, e) : 0.25 * (a + b + d + e);
  }
  return out;
};
// a half grid's field read at G's cell k
const halfAt = (f, w, h, k) => {
  const hw = w >> 1, hh = h >> 1, i = k % w, j = (k - i) / w, fi = clamp((i - 0.5) / 2, 0, hw - 1), fj = clamp((j - 0.5) / 2, 0, hh - 1);
  const i0 = Math.min(hw - 2, Math.floor(fi)), j0 = Math.min(hh - 2, Math.floor(fj)), u = fi - i0, v = fj - j0, c = j0 * hw + i0;
  return (f[c] * (1 - u) + f[c + 1] * u) * (1 - v) + (f[c + hw] * (1 - u) + f[c + hw + 1] * u) * v;
};
const double = (f, w, h) => {
  const hw = w >> 1, hh = h >> 1, out = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) {
    const fj = clamp((j - 0.5) / 2, 0, hh - 1), j0 = Math.min(hh - 2, Math.floor(fj)), v = fj - j0, o = j0 * hw;   // (a cell's centre, counted in the half grid's cells)
    for (let i = 0; i < w; i++, k++) {
      const fi = clamp((i - 0.5) / 2, 0, hw - 1), i0 = Math.min(hw - 2, Math.floor(fi)), u = fi - i0, c = o + i0;
      out[k] = (f[c] * (1 - u) + f[c + 1] * u) * (1 - v) + (f[c + hw] * (1 - u) + f[c + hw + 1] * u) * v;
    }
  }
  return out;
};

// ── the shapes, made in code ──────────────────────────────────────────────────
// A CONE: rings of points from its foot to its tip, as many points round each ring as `seg`. Its flanks are concave
// for p over 1 (steeper near the top, as a volcano's are) and domed under 1; `ridges` ribs run up it, twisted a little
// as they rise, with gullies between; `jag` shakes each point; `lean` moves the tip off the middle; `flat` cuts the
// top off level at that share of the height. A `sunk` cone's foot ring is under the ground. Each point carries
// how high up it is (with the gullies counted higher, so the snow runs down them first) and how far into a gully
const cone = (B, o) => {
  const seg = o.seg, rings = o.rings, first = B.pos.length / 3, turn = o.turn || 0, c = Math.cos(turn), s = Math.sin(turn);
  const lean = o.lean || [0, 0], flat = o.flat || 1, amp = o.amp || 0, jag = o.jag || 0, seed = o.seed || 0;
  const put = (lx, y, lz, up, wave, deep) => {
    const x = lx * o.rx, z = lz * o.rz;
    B.pos.push(o.x + x * c + z * s, y, o.z - x * s + z * c); B.up.push(up); B.wave.push(wave); B.deep.push(deep);
  };
  const ring = (t, below) => {
    for (let q = 0; q < seg; q++) {
      const a = 2 * Math.PI * q / seg, w = Math.cos(o.ridges * a + (o.phase || 0) + (o.twist || 0) * t), mid = Math.sin(Math.PI * Math.min(1, 0.2 + t));
      let r = below ? 1.06 : 1 - Math.pow(t, 1 / o.p);
      r *= 1 + amp * w * (0.35 + 0.65 * mid) + jag * (hash(q, Math.round(t * 97), seed) - 0.5);
      const y = below ? -KIT.sink : o.h * Math.min(1, t / flat) + jag * 0.3 * o.h * mid * (hash(q, Math.round(t * 97), seed + 7) - 0.5);
      put(lean[0] * t + r * Math.cos(a), y, lean[1] * t + r * Math.sin(a), y - 0.09 * o.h * w + 0.05 * (hash(q, Math.round(t * 53), seed + 3) - 0.5), w, t);
    }
  };
  for (let k = 0; k < rings; k++) ring(k / rings, o.sunk && k === 0);     // (a sunk cone's foot ring is under the ground: its flank runs on down to it)
  put(lean[0], o.h, lean[1], o.h + 0.04, 1, 1);
  index(B, first, rings, seg);
};
// the triangles of a stack of rings (the first at `first`) closed by a tip: wound to face out and up
const index = (B, first, count, seg) => {
  for (let k = 0; k + 1 < count; k++) for (let q = 0; q < seg; q++) {
    const a = first + k * seg + q, b = a + seg, a1 = first + k * seg + (q + 1) % seg, b1 = a1 + seg;
    B.index.push(a, b, a1, b, b1, a1);
  }
  const tip = first + count * seg, top = first + (count - 1) * seg;
  for (let q = 0; q < seg; q++) B.index.push(top + q, tip, top + (q + 1) % seg);
};

// a built shape made into a geometry: its slopes worked out, then each point's colour key, three numbers the
// material reads (not a colour): how rocky (steep ground, and the ribs above the trees), how high up, how lit (the
// foot and the gullies a little darker, as crevices are)
function geometry(B) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  geo.setIndex(B.index);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal.array, n = B.up.length, key = new Float32Array(3 * n);
  for (let v = 0; v < n; v++) {
    const steep = 1 - nrm[3 * v + 1], w = B.wave[v], t = B.deep[v];
    key[3 * v] = clamp((smooth(0.3, 0.72, steep) * 0.8 + 0.45 * Math.max(0, w) * smooth(0.25, 0.75, t)) * (B.rocky ?? 1) + (B.rock ? B.rock[v] : 0), 0, 1);
    key[3 * v + 1] = B.up[v];
    key[3 * v + 2] = (0.74 + 0.26 * smooth(0, 0.3, t)) * (1 - 0.1 * Math.max(0, -w) * (1 - t));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(key, 3));
  for (const name of ['aSkirt', 'aKit']) if (B[name]) geo.setAttribute(name, new THREE.Float32BufferAttribute(B[name], name === 'aSkirt' ? 3 : 4));
  geo.computeBoundingSphere();
  return geo;
}

// THE SHAPES THEMSELVES: each a unit high, its reach 1 across its narrow way (the long ones lie along x). d: the share
// of points round a ring (the tier's)
function makeShape(kind, d) {
  const B = { pos: [], up: [], wave: [], deep: [], index: [] }, S = (n) => Math.max(5, Math.round(n * d)), R = (n) => Math.max(2, n - (d < 1 ? 1 : 0));
  const add = (o) => cone(B, { x: 0, z: 0, rx: 1, rz: 1, ridges: 0, ...o, seg: S(o.seg), rings: R(o.rings) });
  if (kind === 'peak') add({ h: 1, p: 1.45, seg: 10, rings: 4, ridges: 5, amp: 0.17, twist: 0.7, jag: 0.1, lean: [0.08, -0.06], sunk: true, seed: 1 });
  if (kind === 'jag') {
    add({ h: 0.42, p: 1.1, seg: 10, rings: 2, ridges: 6, amp: 0.12, jag: 0.08, sunk: true, seed: 2 });
    add({ h: 1, rx: 0.62, rz: 0.62, p: 1.9, seg: 9, rings: 5, ridges: 4, amp: 0.22, twist: 1, jag: 0.16, lean: [0.05, 0.04], seed: 3 });
    add({ x: 0.44, z: 0.26, h: 0.74, rx: 0.46, rz: 0.46, p: 1.8, seg: 7, rings: 3, ridges: 3, amp: 0.2, jag: 0.14, seed: 4 });
    add({ x: -0.36, z: 0.36, h: 0.6, rx: 0.42, rz: 0.42, p: 1.7, seg: 7, rings: 3, ridges: 3, amp: 0.2, jag: 0.14, seed: 5 });
  }
  if (kind === 'twin') {
    add({ h: 0.45, rx: 1.25, rz: 0.85, p: 1, seg: 10, rings: 2, ridges: 5, amp: 0.1, jag: 0.06, sunk: true, seed: 6 });
    add({ x: -0.44, h: 1, rx: 0.7, rz: 0.7, p: 1.5, seg: 8, rings: 4, ridges: 4, amp: 0.17, twist: 0.6, jag: 0.1, seed: 7 });
    add({ x: 0.5, z: -0.05, h: 0.84, rx: 0.64, rz: 0.64, p: 1.5, seg: 8, rings: 3, ridges: 4, amp: 0.17, twist: -0.6, jag: 0.1, phase: 1, seed: 8 });
  }
  if (kind === 'ridge') {
    add({ h: 0.5, rx: 2.1, rz: 1, p: 1.1, seg: 12, rings: 3, ridges: 7, amp: 0.1, jag: 0.06, sunk: true, seed: 9 });
    add({ x: -1.15, z: 0.05, h: 0.74, rx: 0.66, rz: 0.62, p: 1.45, seg: 8, rings: 3, ridges: 3, amp: 0.16, jag: 0.12, seed: 10 });
    add({ x: -0.12, h: 1, rx: 0.78, rz: 0.7, p: 1.5, seg: 8, rings: 3, ridges: 4, amp: 0.16, jag: 0.12, seed: 11 });
    add({ x: 0.95, z: -0.06, h: 0.84, rx: 0.7, rz: 0.64, p: 1.45, seg: 8, rings: 3, ridges: 3, amp: 0.16, jag: 0.12, phase: 2, seed: 12 });
  }
  if (kind === 'hill') {                                                // (a knot of wooded knolls, not one smooth dome)
    add({ h: 0.62, p: 0.6, seg: 10, rings: 2, ridges: 4, amp: 0.1, jag: 0.1, sunk: true, seed: 13 });
    if (d < 1) return finish(B, 0.12, 1.6);                          // (on the lowest tier one knoll, made taller: hills are the most numerous pieces)
    add({ x: -0.18, z: 0.1, h: 1, rx: 0.62, rz: 0.62, p: 0.62, seg: 8, rings: 3, ridges: 3, amp: 0.12, jag: 0.12, seed: 16 });
    add({ x: 0.42, z: -0.2, h: 0.78, rx: 0.48, rz: 0.48, p: 0.65, seg: 7, rings: 2, ridges: 3, amp: 0.12, jag: 0.12, seed: 17 });
  }
  if (kind === 'mesa') add({ h: 1, p: 0.7, flat: 0.62, seg: 10, rings: 4, ridges: 6, amp: 0.1, jag: 0.06, sunk: true, seed: 14 });
  if (kind === 'fold') {                                                // (a long whaleback, its crest pushed north so the north face is the steep one, with a knob or two along it)
    add({ h: 0.8, rx: 2.6, rz: 1, p: 0.75, seg: 16, rings: 3, ridges: 11, amp: 0.06, jag: 0.05, lean: [0, -0.4], sunk: true, seed: 15 });
    add({ x: -0.7, z: -0.32, h: 1, rx: 1.1, rz: 0.5, p: 0.8, seg: 8, rings: 2, ridges: 3, amp: 0.08, jag: 0.08, seed: 18 });
    add({ x: 1.05, z: -0.3, h: 0.92, rx: 0.9, rz: 0.48, p: 0.8, seg: 8, rings: 2, ridges: 3, amp: 0.08, jag: 0.08, seed: 19 });
  }
  return finish(B, { hill: 0.12, mesa: 0.3, fold: 0.55 }[kind] ?? 1, 1);   // (wooded and grassy pieces show little rock, however steep)
}
const finish = (B, rocky, tall) => { B.rocky = rocky; if (tall !== 1) for (let v = 1; v < B.pos.length; v += 3) { B.pos[v] *= tall; B.up[(v - 1) / 3] *= tall; } return geometry(B); };

// ── the volcanoes ─────────────────────────────────────────────────────────────
// a volcano's height over its own foot (map units) at u (0 the summit's middle .. 1 the foot) on a bearing (degrees
// clockwise from north), as a share of its height: concave flanks, the top cut flat (softly), its ribs and glaciers
// when `ribs`, its bumps, and St Helens's crater with the north wall gone
function heroAt(v, u, bearing, ribs) {
  const o = v.set, s = Math.pow(Math.max(0, 1 - u), o.p), k = o.flat;
  const soft = 0.3 * k, hm = Math.max(soft - Math.abs(s - k), 0) / soft, top = (a) => Math.min(a, k) - hm * hm * soft / 4;   // (a smooth minimum: the summit's edge rounded)
  let y = top(s) / top(1);
  if (ribs) y *= 1 + o.lobes[1] * Math.cos(o.lobes[0] * rad(bearing) + v.phase) * Math.sin(Math.PI * Math.min(1, u * 1.4)) * smooth(0.2, 0.5, u);   // (none on the summit itself: it stays a dome)
  for (const [b, at, wide, tall] of o.bumps || []) {
    const dx = u * Math.sin(rad(bearing)) - at * Math.sin(rad(b)), dz = u * Math.cos(rad(bearing)) - at * Math.cos(rad(b));
    y += tall * Math.exp(-(dx * dx + dz * dz) / (wide * wide));
  }
  if (o.crater) {
    const c = o.crater, rim = Math.pow(1 - c.u, o.p), open = smooth(Math.cos(rad(c.wide)), Math.cos(rad(c.wide * 0.65)), Math.cos(rad(bearing - c.open)));
    y = Math.min(s, rim) / rim;                                         // (the cone cut off at the rim: its height there is the summit's)
    if (u < c.u) y = c.floor + (1 - c.floor) * Math.pow(u / c.u, 2.2) + 0.06 * Math.exp(-u * u / 0.006);   // the bowl, and the lava dome in it
    y = lerp(y, Math.min(y, c.floor * Math.pow(1 - u, c.fall)), open);     // the north wall gone: the crater's floor runs out and down the slope
  }
  return y;
}

// a volcano's mesh: rings from its foot (laid on the land) to its summit, with its colour keys; the land under it is
// read from heightAt
function heroMesh(B, v, heightAt, d, look) {
  const o = v.set, seg = Math.max(16, Math.round((o.R > 12 ? 64 : 48) * d)), rings = Math.max(8, Math.round((o.R > 12 ? 26 : 20) * d)), first = B.pos.length / 3;
  const crater = o.crater, ash = crater ? crater.ash : 0;
  const push = (x, y, z, up, wave, deep, rock) => {
    B.pos.push(x, y, z); B.up.push(up); B.wave.push(wave); B.deep.push(deep); B.rock.push(rock); B.aSkirt.push(...look.skirt); B.aKit.push(...look.kit);
  };
  for (let k = -1; k < rings; k++) {
    const u = k < 0 ? 1.05 : 1 - Math.pow(k / rings, 0.85);             // (the rings closer together near the top, where the shape turns most)
    for (let q = 0; q < seg; q++) {
      const b = 360 * q / seg, sx = Math.sin(rad(b)), sz = -Math.cos(rad(b)), r = u * o.R, x = clamp(v.x + sx * r, X0, X1), z = clamp(v.z + sz * r * (o.long || 1), Z0, Z1);   // (cut off at the map's edge: Hood stands a km inside it)
      const w = Math.cos(o.lobes[0] * rad(b) + v.phase), j = hash(q, k, v.seed) - 0.5;
      let y = v.base + v.H * heroAt(v, u, b, true) * (1 + 0.025 * j * Math.sin(Math.PI * u));
      const ground = heightAt(x, z);
      if (k < 0) y = ground - 0.6;
      else y += (ground - v.base) * smooth(0.72, 1, u);                 // (the foot laid on the land as it is)
      const metres = v.unlift(Math.max(0, y)), glacier = Math.pow(Math.max(0, -w), 2) * o.snow[1] * smooth(0.02, 0.25, u) * (1 - smooth(0.7, 0.95, u));
      const open = crater ? smooth(Math.cos(rad(crater.wide)), 1, Math.cos(rad(b - crater.open))) : 0;
      const cleaver = Math.pow(Math.max(0, w), 3) * 420 * smooth(0.15, 0.4, u) * (1 - smooth(0.7, 0.9, u));   // (the ribs between the glaciers stand out of the ice as bare rock)
      const up = (metres + glacier - cleaver + (crater && u < crater.u ? 300 : 0)) / 5000;
      push(x, y, z, up, w, 1 - u, ash * (open * (1 - smooth(0.8, 1, u)) + 0.5 * (1 - smooth(0.3, 0.7, u))));
    }
  }
  const top = v.base + v.H * heroAt(v, 0, 0, true);
  push(v.x, top, v.z, (v.unlift(top) + 100) / 5000, 1, 1, ash * 0.5);
  index(B, first, rings + 1, seg);
}

// ── the plan: where every piece stands ────────────────────────────────────────
let plan = null;                                                       // the last shape()'s, for dress() (made again if the land is another)

// the volcanoes as the landmarks place them, with their settings
function findHeroes(ctx) {
  const peaks = (ctx.landmarks && ctx.landmarks.peaks) || [], out = [];
  for (const p of peaks) {
    const set = KIT.heroes[p.name];
    if (!set || p.kind !== 'volcano') continue;
    out.push({ name: p.name, x: p.x, z: p.z, elev: p.elev, set, phase: hash(Math.round(p.x), Math.round(p.z), 5) * 6.28, seed: out.length + 40, unlift: ctx.unlift });
  }
  return out;
}

// the crest lines of the ranges, as points every 0.4 km: the big ranges' (for size and turn) and the fold belt's
// (laid by hand, and its ground made upland), each point with the ridge's half-width there
let crests = null;
function crestLines(ctx) {
  if (crests && crests.ctx === ctx) return crests.lines;              // (they hang on the landmarks alone: worked out once for a land)
  const ranges = (ctx.landmarks && ctx.landmarks.ranges) || [], { resample } = ctx.fields, out = { main: [], fold: [], walls: [] };
  for (const r of ranges) {
    if (!Array.isArray(r.crest) || r.crest.length < 2) continue;
    const fold = Array.isArray(r.north) && !/wenatchee/i.test(r.name), sideA = r.west || r.north || [], sideB = r.east || r.south || [];
    const pts = resample(r.crest, 0.4), half = pts.map((p) => {                       // (each point's half-width: the nearest crest point's)
      let best = 0, bd = Infinity; r.crest.forEach((q, m) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; best = m; } });
      return ((sideA[best] || 5) + (sideB[best] || 5)) / 2;
    });
    (fold ? out.fold : out.main).push({ name: r.name, pts, half });
  }
  const flat = (list) => {
    const N = list.reduce((s, l) => s + l.pts.length, 0), x = new Float32Array(N), z = new Float32Array(N), line = new Int32Array(N), half = new Float32Array(N);
    let p = 0; list.forEach((l, m) => l.pts.forEach((q, a) => { x[p] = q[0]; z[p] = q[1]; line[p] = m; half[p++] = l.half[a]; }));
    return { x, z, line, half, list };
  };
  // the gorges and canyons (landmarks' features) keep their own walls: given a half-width under 0 to say so
  for (const f of (ctx.landmarks && ctx.landmarks.features) || []) if (/gorge|canyon/.test(f.kind) && Array.isArray(f.line) && f.line.length > 1) { const pts = resample(f.line, 0.4); out.walls.push({ name: f.name, pts, half: pts.map(() => -1) }); }
  const lines = { main: flat(out.main), fold: flat(out.fold), upland: flat([...out.fold, ...out.walls]), walls: out.walls }, g = ctx.G, near = (L, reach, coarse) => (L.x.length ? ctx.fields.nearLines(g, L.x, L.z, L.line, reach, coarse) : null);
  lines.mainNear = near(lines.main, KIT.crest.reach, 4); lines.uplandNear = near(lines.upland, 2, 2);   // (how far every cell is from them, and from which point)
  crests = { ctx, lines };
  return crests.lines;
}

// the bearing along a crest line at a point (radians, as a piece is turned: 0 lies along x, east)
const alongAt = (L, at) => {
  const p = Math.floor(at), q = L.line[p + 1] === L.line[p] ? p + 1 : p - 1, s = q > p ? 1 : -1;
  let dx = (L.x[q] - L.x[p]) * s, dz = (L.z[q] - L.z[p]) * s;
  if (dx < 0) { dx = -dx; dz = -dz; }                                  // (always eastward: a fold piece's steep face, its local north, then faces north)
  return Math.atan2(-dz, dx);
};

// (U: the upland; dry: the true heights, 0 on the sea)
function makePlan(ctx, U, dry) {
  const { G: g, mtn, landMask, inWA, road, shore, lift, fields } = ctx, { w, h, cell } = g, n = w * h;
  const r2 = Math.round(KIT.reach / cell / 2), topHalf = fields.maxFilter(halve(dry, w, h, 'max'), w >> 1, h >> 1, r2, 1), broadHalf = fields.blur(halve(dry, w, h, 'mean'), w >> 1, h >> 1, 3);
  const top = (k) => halfAt(topHalf, w, h, k), broad = (k) => halfAt(broadHalf, w, h, clamp(k, 0, n - 1));   // (the highest true ground near a cell, and the slope's lie: read only where asked)
  const lines = crestLines(ctx), heroes = findHeroes(ctx), crestOf = crestAt({ landmarks: ctx.landmarks });
  const blues = ((ctx.landmarks && ctx.landmarks.ranges) || []).find((r) => /blue/i.test(r.name) && r.c && r.r);
  const mainNear = lines.mainNear;
  const pieces = [], bin = 8, bw = Math.ceil((X1 - X0) / bin), bh = Math.ceil((Z1 - Z0) / bin), bins = Array.from({ length: bw * bh }, () => []);
  const cellAt = (x, z) => clamp(Math.round((z - Z0) / cell - 0.5), 0, h - 1) * w + clamp(Math.round((x - X0) / cell - 0.5), 0, w - 1);
  const gapAt = (metres) => lerp(KIT.gap[0], KIT.gap[1], smooth(KIT.gapHigh[0], KIT.gapHigh[1], metres));
  for (const v of heroes) {
    const k = cellAt(v.x, v.z); let sum = 0, count = 0;
    for (let q = 0; q < 16; q++) { const a = 2 * Math.PI * q / 16; sum += ctx.at(U, v.x + Math.sin(a) * v.set.R * 0.95, v.z - Math.cos(a) * v.set.R * 0.95 * (v.set.long || 1)); count++; }
    v.base = sum / count; v.H = Math.max(2, lift(v.elev) * (v.set.tall || KIT.heroTall) - v.base); v.inWA = inWA[k];
  }

  // how much room a piece has here: the widest spread it may have and keep `gap` of the two spreads from every piece
  // already laid (fold ridges laid end to end are let touch each other)
  const room = (x, z, from, gap) => {
    let most = Infinity; const bi = Math.floor((x - X0) / bin), bj = Math.floor((z - Z0) / bin);
    for (let j = Math.max(0, bj - 2); j <= Math.min(bh - 1, bj + 2); j++) for (let i = Math.max(0, bi - 2); i <= Math.min(bw - 1, bi + 2); i++) {
      for (const m of bins[j * bw + i]) { const p = pieces[m]; if (from === 'fold' && p.from === 'fold') continue; const free = Math.sqrt((p.x - x) ** 2 + (p.z - z) ** 2) / gap - p.spread; if (free < most) most = free; }
    }
    return most;
  };
  // does a piece fit here? within its room, and clear of the highways, the water, the map's edge and the volcanoes
  const fits = (x, z, r, kind, turn, water, most) => {
    const K = KINDS[kind], reach = r * K.long, spread = r * K.spread, c = Math.cos(turn), s = Math.sin(turn);
    if (spread > most) return false;
    if (x - reach < X0 + KIT.clear.edge || x + reach > X1 - KIT.clear.edge || z - reach < Z0 + KIT.clear.edge || z + reach > Z1 - KIT.clear.edge) return false;
    // (a long piece is tried at points along its length, each against its own half-width)
    const along = K.long > 1.2 ? [-0.75, -0.35, 0, 0.35, 0.75] : [0];
    for (const f of along) {
      const px = x + f * reach * c, pz = z - f * reach * s, k = cellAt(px, pz), local = along.length > 1 ? r : reach;
      if (road.d[k] < KIT.clear.road[0] * local + KIT.clear.road[1]) return false;
      if (shore.d[k] < (KIT.clear.water[0] * local + KIT.clear.water[1]) * water) return false;
      if (landMask[k] < 0.9) return false;
    }
    for (const v of heroes) if (Math.hypot(x - v.x, (z - v.z) / (v.set.long || 1)) < v.set.R * v.set.clear + spread * 0.5) return false;
    return true;
  };
  const lay = (p) => { p.spread = p.r * KINDS[p.kind].spread; pieces.push(p); bins[Math.floor((p.z - Z0) / bin) * bw + Math.floor((p.x - X0) / bin)].push(pieces.length - 1); };
  // a piece tried at full size, then smaller (its height with it), until it fits
  const tryLay = (x, z, kind, r, hgt, turn, metres, from, extra) => {
    const most = room(x, z, from, gapAt(metres)), water = from === 'named' ? KIT.named.water : 1;
    if (most < r * KIT.shrink[KIT.shrink.length - 1] * KINDS[kind].spread) return false;
    for (const f of KIT.shrink) if (fits(x, z, r * f, kind, turn, water, most)) { lay({ x, z, kind, r: r * f, h: Math.max(KIT.lowest, hgt * (0.4 + 0.6 * f)), turn, metres, from, ...extra }); return true; }
    return false;
  };
  const sizeOf = (kind, hgt) => clamp(hgt / KINDS[kind].steep, KIT.wide[0], KIT.wide[1]);

  // the named peaks first, where the landmarks put them
  for (const p of (ctx.landmarks && ctx.landmarks.peaks) || []) {
    if (p.kind === 'volcano' || p.show > 2) continue;
    const k = cellAt(p.x, p.z), ground = U[k], butte = p.kind === 'butte', hgt = Math.max(KIT.named.least * (butte ? 0.4 : 1), (lift(p.elev) * KIT.tall - ground) * KIT.named.boost);
    const kind = butte ? 'hill' : p.elev > 2300 ? 'twin' : 'peak', turn = hash(Math.round(p.x), Math.round(p.z), 9) * 6.28;
    tryLay(p.x, p.z, kind, sizeOf(kind, hgt) * (butte ? 0.8 : 1), hgt, turn, p.elev, 'named', { named: p.name });
  }
  // the fold belt: its ridges laid end to end along their crests
  for (const l of lines.fold.list) {
    let a = 0;
    while (a < l.pts.length - 1) {
      const [x, z] = l.pts[a], k = cellAt(x, z), b = Math.min(l.pts.length - 1, a + 2), dx = l.pts[b][0] - l.pts[Math.max(0, a - 2)][0], dz = l.pts[b][1] - l.pts[Math.max(0, a - 2)][1];
      const r = clamp(l.half[a] * KIT.fold.width, KIT.fold.wide[0], KIT.fold.wide[1]), metres = top(k), hgt = (lift(metres) * KIT.fold.tall - U[k]);
      const turn = Math.atan2(-(dx < 0 ? -dz : dz), Math.abs(dx)), length = 2 * r * KINDS.fold.long;
      if (hgt > KIT.lowest * 0.6 && tryLay(x, z, 'fold', r, Math.max(KIT.lowest, hgt), turn, metres, 'fold')) a += Math.max(2, Math.round(length * KIT.fold.step / 0.4));
      else a += 2;
    }
  }
  // the gorges and canyons: a ridge piece standing on each side, end to end, so the river runs between walls
  for (const l of lines.walls) for (const side of [-1, 1]) {
    let a = 0;
    while (a < l.pts.length - 1) {
      const b = Math.min(l.pts.length - 1, a + 3), q = Math.max(0, a - 3), dx = l.pts[b][0] - l.pts[q][0], dz = l.pts[b][1] - l.pts[q][1], len = Math.hypot(dx, dz) || 1;
      const x = l.pts[a][0] - side * dz / len * KIT.walls.off, z = l.pts[a][1] + side * dx / len * KIT.walls.off, k = cellAt(x, z), metres = top(k);
      const hgt = (lift(metres) * KIT.walls.tall - U[k]), r = clamp(hgt / KINDS.ridge.steep, KIT.walls.wide[0], KIT.walls.wide[1]), turn = Math.atan2(-(dx < 0 ? -dz : dz), Math.abs(dx));
      if (hgt > KIT.lowest && tryLay(x, z, 'ridge', r, hgt, turn, metres, 'walls')) a += Math.max(2, Math.round(2 * r * KINDS.ridge.long * 0.85 / 0.4));
      else a += 2;
    }
  }
  // then every candidate: the highest ground in each square, tallest laid first
  const step = Math.round(KIT.step / cell), cand = [];
  for (let bj = 0; bj < h; bj += step) for (let bi = 0; bi < w; bi += step) {
    if (mtn[Math.min(h - 1, bj + (step >> 1)) * w + Math.min(w - 1, bi + (step >> 1))] < KIT.least * 0.5) continue;   // (most of the map is no mountain at all: passed by at a glance)
    let best = -1, bv = -1;
    for (let j = bj; j < Math.min(h, bj + step); j++) for (let i = bi, k = j * w + bi; i < Math.min(w, bi + step); i++, k++) if (dry[k] > bv) { bv = dry[k]; best = k; }
    if (best < 0 || mtn[best] < KIT.least || landMask[best] < 0.9) continue;
    const ci = bi / step, cj = bj / step;
    if (hash(ci, cj, 1) > smooth(KIT.thin[0], KIT.thin[1], mtn[best]) * (1 - KIT.beyond * (1 - inWA[best]))) continue;
    cand.push(best);
  }
  const tops = new Float32Array(cand.map((k) => top(k))), order = Array.from(cand.keys()), prio = new Float32Array(cand.map((k, c) => tops[c] * (0.85 + 0.3 * hash(k, 3, 2))));
  order.sort((a, b) => prio[b] - prio[a]);
  for (const c of order) {
    const k = cand[c];
    const i = k % w, j = (k - i) / w, x = X0 + (i + 0.5) * cell + 0.3 * (hash(i, j, 4) - 0.5), z = Z0 + (j + 0.5) * cell + 0.3 * (hash(i, j, 5) - 0.5);
    const metres = tops[c], ground = U[k], east = x - crestOf(z), r1 = hash(i, j, 6), r2 = hash(i, j, 7), r3 = hash(i, j, 8);
    const near = mainNear ? mainNear.d[k] : Infinity, onCrest = near < KIT.crest.reach ? 1 - near / KIT.crest.reach : 0;
    const inBlues = blues && Math.hypot(x - blues.c[0], z - blues.c[1]) < blues.r, dryEast = east > 25;
    let kind;
    // (the shape by the country: flat-topped in the Blue Mountains, jagged in the high North Cascades, massifs of two
    // peaks and long ridges as often as lone peaks elsewhere, so the range reads as ranges and not a field of cones)
    if (metres < KIT.hill) { if (dryEast && !inBlues && z > KIT.bare) continue; kind = inBlues || (dryEast && r1 < 0.3 && metres > 1000) ? 'mesa' : 'hill'; }
    else if (metres > KIT.high && z < KIT.jagNorth && x > -110 && x < 90) kind = r1 < 0.35 ? 'jag' : r1 < 0.65 ? 'twin' : r1 < 0.8 ? 'ridge' : 'peak';
    else if (metres > 1900) kind = r1 < 0.35 ? 'peak' : r1 < 0.7 ? 'twin' : 'ridge';
    else kind = inBlues ? 'mesa' : r1 < 0.45 ? 'ridge' : r1 < 0.7 ? 'twin' : 'peak';
    let hgt = (lift(metres) * KIT.tall - ground) * (1 + KIT.crest.boost * onCrest) * (1 + KIT.vary[0] * (r2 - 0.5));
    for (const v of heroes) { const off = Math.hypot(x - v.x, z - v.z) / v.set.R; if (off < KIT.humble[1]) hgt *= lerp(KIT.humble[0], 1, smooth(1, KIT.humble[1], off)); }   // (the volcano stands out over its neighbours)
    if (kind === 'hill' || kind === 'mesa') { if (mtn[k] < KIT.hills || inWA[k] < 0.5 || hgt < KIT.lowest * 1.6) continue; hgt *= 0.95; }
    if (hgt < KIT.lowest) { if (hgt < KIT.lowest * 0.55) continue; hgt = KIT.lowest; }
    let turn = r3 * 6.283;
    if (kind === 'ridge' || kind === 'twin') {                          // (a long piece lies along the crest near one, or along the slope's contour)
      if (onCrest > 0.2) turn = alongAt(lines.main, mainNear.at[k]);
      else { const gx = broad(k + 1) - broad(k - 1), gz = broad(k + w) - broad(k - w); turn = Math.atan2(-gx, -gz) + (r3 - 0.5) * 0.5; }
    }
    tryLay(x, z, kind, sizeOf(kind, hgt) * (1 + KIT.vary[1] * (r3 - 0.5)), hgt, turn, metres, 'range');
  }
  return { pieces, heroes, crestOf, olympics: ((ctx.landmarks && ctx.landmarks.ranges) || []).find((r) => /olympic/i.test(r.name) && r.c && r.r) };
}

// ── the land: steps 1, 3, 4 and 5 ─────────────────────────────────────────────
const own = { data: new Uint8Array(G.w * G.h * 4), filter: 'linear' };

export function shape(ctx) {
  const t0 = performance.now(), { G: g, guide, base, mtn, landMask, shore, lift, fields } = ctx, { w, h, cell } = g, n = w * h, up = KIT.upland;
  // 1. the upland: the valley floor, and a share of the relief over it
  const dry = new Float32Array(n);
  for (let k = 0; k < n; k++) dry[k] = landMask[k] > 0.5 ? Math.max(0, guide[k]) : 0;
  const reach = Math.round(up.floor / cell / 2), floor = double(fields.blur(fields.minFilter(halve(dry, w, h, 'min'), w >> 1, h >> 1, reach, 1), w >> 1, h >> 1, reach), w, h), even = new Float32Array(n);
  for (let k = 0; k < n; k++) even[k] = landMask[k] > 0.5 ? ctx.unlift(Math.max(0, base[k])) : 0;   // (the land's own smoothed height, in metres: the plain land is the guide smoothed a little)
  // (the fold belt is made upland along its crests whatever its mtn: its ridges are low, but they are pieces now)
  const lines = crestLines(ctx), L = lines.upland, fold = lines.uplandNear;
  const U = new Float32Array(n), out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const m = Math.min(even[k], floor[k] + up.keep * Math.max(0, even[k] - floor[k]));
    let y = lift(m), wt = smooth(up.mtn[0], up.mtn[1], mtn[k]);
    if (fold && fold.d[k] < Infinity) {
      const half = L.half[Math.max(0, Math.round(fold.at[k]))];
      wt = half < 0 ? wt * smooth(up.walls[0], up.walls[1], fold.d[k]) : Math.max(wt, 1 - smooth(up.fold[0] * half, up.fold[1] * half, fold.d[k]));
    }
    const d = shore.d[k];
    if (d < up.water && shore.level[k] > y) y += (shore.level[k] + 0.04 - y) * (1 - smooth(0.4 * up.water, up.water, d));   // (held up to the water near it)
    U[k] = out[k] = landMask[k] > 0 ? lerp(base[k], Math.min(base[k], y), wt) : base[k];
  }
  // 2. the plan
  plan = makePlan(ctx, U, dry); plan.U = U; plan.ctx = ctx;
  // 3. the volcanoes' own ground, a little under their meshes: and 4. the pieces' bumps, inside them
  const raise = (x0, z0, rx, rz, turn, lift0, height) => {
    const c = Math.cos(turn), s = Math.sin(turn), big = Math.max(rx, rz);
    const i0 = Math.max(0, Math.floor((x0 - big - X0) / cell)), i1 = Math.min(w - 1, Math.ceil((x0 + big - X0) / cell)), j0 = Math.max(0, Math.floor((z0 - big - Z0) / cell)), j1 = Math.min(h - 1, Math.ceil((z0 + big - Z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = X0 + (i + 0.5) * cell - x0, dz = Z0 + (j + 0.5) * cell - z0, lx = (dx * c - dz * s) / rx, lz = (dx * s + dz * c) / rz, q = lx * lx + lz * lz;
      if (q >= 1) continue;
      const k = j * w + i, y = lift0 + height(Math.sqrt(q), Math.atan2(dx, -dz) * 180 / Math.PI);
      if (y > out[k]) out[k] = y;
    }
  };
  for (const v of plan.heroes) raise(v.x, v.z, v.set.R, v.set.R * (v.set.long || 1), 0, v.base, (u, b) => 0.86 * v.H * heroAt(v, u, b, false) - 0.35 * (1 - u) - 0.25);
  // (but a river running off a volcano keeps a bed at its own level under the mesh: it comes out from under it in its valley)
  for (let k = 0; k < n; k++) if (out[k] > U[k] && shore.d[k] < KIT.upland.water && shore.kind[k] !== KIND.sea) out[k] = Math.max(U[k], Math.min(out[k], shore.level[k] + 0.15 + 0.8 * Math.max(0, shore.d[k])));
  for (const p of plan.pieces) {
    const K = KINDS[p.kind], wide = p.kind === 'fold' ? KIT.bump.wide * 0.9 : KIT.bump.wide, tall = p.kind === 'fold' ? KIT.bump.fold : KIT.bump.tall;
    p.ground = U[Math.round((p.z - Z0) / cell - 0.5) * w + Math.round((p.x - X0) / cell - 0.5)];
    raise(p.x, p.z, p.r * K.long * wide, p.r * wide, p.turn, p.ground, (u) => tall * p.h * Math.pow(1 - u * u, 1.5));
  }
  // 5. the paint's picture: R the alpine share (from the TRUE ground's height), G the dark ring round each foot
  const data = own.data, sun = lightAt(SKY.hour).dir, sx = sun.x / Math.hypot(sun.x, sun.z), sz = sun.z / Math.hypot(sun.x, sun.z);
  data.fill(0);
  for (let k = 0; k < n; k++) data[4 * k] = Math.round(255 * smooth(KIT.alpine[0], KIT.alpine[1], even[k]) * smooth(0.2, 0.6, mtn[k]));
  const ring = (x0, z0, rx, rz, turn) => {
    const c = Math.cos(turn), s = Math.sin(turn), F = KIT.foot, big = Math.max(rx, rz) * F.outer, cx = x0 - sx * F.lean * rz, cz = z0 - sz * F.lean * rz;
    const i0 = Math.max(0, Math.floor((cx - big - X0) / cell)), i1 = Math.min(w - 1, Math.ceil((cx + big - X0) / cell)), j0 = Math.max(0, Math.floor((cz - big - Z0) / cell)), j1 = Math.min(h - 1, Math.ceil((cz + big - Z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = X0 + (i + 0.5) * cell - cx, dz = Z0 + (j + 0.5) * cell - cz, lx = (dx * c - dz * s) / rx, lz = (dx * s + dz * c) / rz, q = Math.sqrt(lx * lx + lz * lz);
      if (q >= F.outer) continue;
      const v = Math.round(255 * smooth(F.inner * 0.6, F.inner, q) * (1 - smooth(F.inner, F.outer, q))), k = 4 * (j * w + i) + 1;
      if (v > data[k]) data[k] = v;
    }
  };
  for (const v of plan.heroes) ring(v.x, v.z, v.set.R, v.set.R * (v.set.long || 1), 0);
  for (const p of plan.pieces) ring(p.x, p.z, p.r * KINDS[p.kind].long, p.r, p.turn);
  plan.ms = Math.round(performance.now() - t0);
  return out;
}

// ── the drawing ───────────────────────────────────────────────────────────────
const C = Object.fromEntries(Object.entries(KIT.colour).map(([k, v]) => [k, ink(v)]));
const SKIRT = { forestWet: ink(PAINT.forestWet), forestWetHigh: ink(PAINT.forestWetHigh), forestDry: ink(PAINT.forestDry), forestDryHigh: ink(PAINT.forestDryHigh), grassWet: ink(PAINT.grassWet), grassDry: ink(PAINT.grassDry), sage: ink(PAINT.sage), paper: ink(PAINT.beyond.tint) };

// ONE material for every piece: three's Lambert, lit by the page's sun and sky, with its colour worked out from the
// point's key (rock, how high, how lit) and the piece's own look (its skirt's colour; its snow line, treeline and
// light as shares of its height; how far outside Washington it is)
function makeMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.extensions = { derivatives: true };                         // (fwidth, for the patterns' fading: WebGL1 has it only when asked)
  const uniforms = { kKitRock: { value: C.rock }, kKitRockDark: { value: C.rockDark }, kKitMeadow: { value: C.meadow }, kKitSnow: { value: C.snow }, kKitPaper: { value: SKIRT.paper },
    kKitBeyond: { value: new THREE.Vector2(PAINT.beyond.grey, PAINT.beyond.pale) } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSkirt; attribute vec4 aKit; varying vec3 vKitSkirt, vKitWorld; varying vec4 vKitLook;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vKitSkirt = aSkirt; vKitLook = aKit;
        #ifdef USE_INSTANCING
        vKitWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        #else
        vKitWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 kKitRock, kKitRockDark, kKitMeadow, kKitSnow, kKitPaper; uniform vec2 kKitBeyond; varying vec3 vKitSkirt, vKitWorld; varying vec4 vKitLook;
        float kitHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float kitNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(kitHash(i), kitHash(i + vec2(1.0, 0.0)), f.x), mix(kitHash(i + vec2(0.0, 1.0)), kitHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */`
        // (vColor is the point's key, not a colour: rock, how high up, how lit. A ripple moves the lines a little, so a snow line is not a ring's straight edges)
        vec2 kitR = vKitWorld.xz / 0.6 + vKitWorld.y * 0.7;
        float kitUp = vColor.g + 0.06 * (kitNoise(kitR) - 0.5) * (1.0 - smoothstep(0.5, 1.5, length(fwidth(kitR))));
        float kitHigh = smoothstep(vKitLook.y - 0.05, vKitLook.y + 0.05, kitUp);
        vec3 kitC = mix(vKitSkirt, kKitMeadow, kitHigh);
        // the forest's crowns, 150 m across, and the rock's bands and cracks: faded out where a pixel is bigger than they are
        vec2 kitP = vKitWorld.xz / 0.15; float kitPx = length(fwidth(kitP));
        float kitCrown = mix(0.5, kitNoise(kitP + vKitWorld.y * 3.1), 1.0 - smoothstep(0.4, 1.2, kitPx));
        kitC *= mix(1.0, 0.72 + 0.56 * kitCrown, 1.0 - kitHigh);
        float kitBand = mix(0.5, kitNoise(vec2(vKitWorld.y * 9.0, (vKitWorld.x + vKitWorld.z) * 1.7)), 1.0 - smoothstep(0.5, 1.5, length(fwidth(vKitWorld.xy * 9.0))));
        kitC = mix(kitC, mix(kKitRockDark, kKitRock, 0.25 + 0.75 * kitBand), clamp(vColor.r * (0.4 + 0.6 * kitHigh) + 0.85 * kitHigh, 0.0, 1.0));
        kitC = mix(kitC, kKitSnow, smoothstep(vKitLook.x - 0.02, vKitLook.x + 0.02, kitUp));
        kitC *= vColor.b * vKitLook.z;
        kitC = mix(kitC, vec3(dot(kitC, vec3(0.2126, 0.7152, 0.0722))), kKitBeyond.x * vKitLook.w);   // outside Washington: greyed and paled, as the ground is
        kitC = mix(kitC, kKitPaper * vKitLook.z * 0.8, kKitBeyond.y * vKitLook.w);
        diffuseColor.rgb *= kitC;`);
  };
  material.customProgramCacheKey = () => 'wa-kit';
  return material;
}

// a piece's look: its skirt (forest or grass, wet or dry, by the land under it) and its lines as shares of its height
function lookOf(ctx, land, tree, x, z, groundY, hgt, metres, crestOf, seed, trees = 2, wooded = 0) {
  const east = x - crestOf(z), treeHere = Math.max(wooded * (1 - smooth(10, 40, east)), ctx.at(tree, x, z)), wetForest = smooth(PAINT.wetForest.share[0], PAINT.wetForest.share[1], treeHere) * PAINT.wetForest.most;
  const wet = Math.max(1 - smooth(PAINT.wetCrest[0], PAINT.wetCrest[1], east), wetForest), high = smooth(PAINT.forestHigh[0], PAINT.forestHigh[1], metres);
  const forest = new THREE.Color().copy(SKIRT.forestDry).lerp(SKIRT.forestDryHigh, high).lerp(new THREE.Color().copy(SKIRT.forestWet).lerp(SKIRT.forestWetHigh, high), wet);
  const grass = new THREE.Color().copy(SKIRT.grassDry).lerp(SKIRT.sage, 0.45).lerp(SKIRT.grassWet, wet), skirt = grass.lerp(forest, smooth(0.15, 0.6, treeHere));
  const tint = 0.9 + 0.2 * hash(seed, 1, 11), warm = 0.06 * (hash(seed, 2, 11) - 0.5);
  skirt.r *= tint * (1 + warm); skirt.g *= tint; skirt.b *= tint * (1 - warm);
  // (the lines from metres to the piece's own shares: its foot is the land's height there, its top `metres` lifted)
  const baseM = ctx.unlift(Math.max(0, groundY)), topM = Math.max(baseM + 1, ctx.unlift(groundY + hgt)), share = (m) => (m - baseM) / (topM - baseM);
  const olympic = plan.olympics && Math.hypot(x - plan.olympics.c[0], z - plan.olympics.c[1]) < plan.olympics.r;
  const snow = (olympic ? KIT.snow.sea : lerp(KIT.snow.dry, KIT.snow.wet, wet)) + KIT.snow.jitter * (2 * hash(seed, 3, 11) - 1), tl = lerp(KIT.tree.dry, KIT.tree.wet, wet) + KIT.tree.jitter * (2 * hash(seed, 4, 11) - 1);
  // (the light: the land's shade on the piece's sunny side, so a piece in a bigger one's shadow is darker)
  const sun = lightAt(SKY.hour).dir; let lit = 0;
  for (let q = -1; q <= 1; q++) { const a = Math.atan2(sun.z, sun.x) + q * 0.7, r = Math.max(1.2, hgt * 0.8); lit += ctx.at(land.shade, x + Math.cos(a) * r, z + Math.sin(a) * r) / 3; }
  // (a mountain piece on high ground keeps a skirt: its snow never comes down past `cap` of it, nor its forest's top
  // under 0.12. Wooded and grassy pieces, hills, mesas and fold ridges, take no snow at all: none lies on them in summer)
  return { skirt: [skirt.r, skirt.g, skirt.b], kit: [trees < 1 ? Math.max(share(snow), KIT.cap) : 9, Math.max(0.12, Math.min(share(tl), trees * (0.85 + 0.3 * hash(seed, 5, 11)))), lerp(KIT.shade, 1, lit), 1 - ctx.at(ctx.inWA, x, z)] };
}

export function dress(ctx, land) {
  const t0 = performance.now();
  if (!plan || plan.ctx !== ctx) shape(ctx);                          // (the plan is shape()'s: made again if this land never had one)
  const d = ctx.tier === 'potato' ? KIT.potato : 1, group = new THREE.Group(), material = makeMaterial(), tree = ctx.fields.blur(land.cover.tree, G.w, G.h, 3);
  group.name = 'kit';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  let tris = 0;
  // the pieces: one InstancedMesh for each shape
  for (const kind of NAMES) {
    const list = plan.pieces.filter((p) => p.kind === kind);
    if (!list.length) continue;
    const geo = makeShape(kind, d), count = list.length, skirt = new Float32Array(3 * count), look = new Float32Array(4 * count);
    const mesh = new THREE.InstancedMesh(geo, material, count);
    list.forEach((p, i) => {
      // (stood on the land round its foot: the mean height there, sunk by how much the ground falls away under it. The
      // land there is the finished land or the upland before the bumps, whichever is lower: a neighbour's bump is no floor)
      let sum = 0, low = Infinity;
      for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4, x = p.x + Math.cos(t) * p.r, z = p.z + Math.sin(t) * p.r, y = Math.min(land.heightAt(x, z), ctx.at(plan.U, x, z)); sum += y; if (y < low) low = y; }
      const ground = sum / 8, sink = ground - low;
      pos.set(p.x, ground - sink, p.z); q.setFromAxisAngle(Y, p.turn); scale.set(p.r, p.h + sink, p.r);
      mesh.setMatrixAt(i, m.compose(pos, q, scale));
      const l = lookOf(ctx, land, tree, p.x, p.z, ground - sink, p.h + sink, p.metres, plan.crestOf, i * 7 + NAMES.indexOf(kind), KINDS[kind].trees, KINDS[kind].trees < 1 ? 0.75 : 0);   // (a mountain piece is wooded at its foot on the wet side, whatever the cover at its top says)
      skirt.set(l.skirt, 3 * i); look.set(l.kit, 4 * i);
    });
    geo.setAttribute('aSkirt', new THREE.InstancedBufferAttribute(skirt, 3));
    geo.setAttribute('aKit', new THREE.InstancedBufferAttribute(look, 4));
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.name = kind;
    group.add(mesh); tris += count * geo.index.count / 3;
  }
  // the volcanoes: one mesh, every point carrying its volcano's look
  const B = { pos: [], up: [], wave: [], deep: [], rock: [], index: [], aSkirt: [], aKit: [] };
  for (const v of plan.heroes) {
    const l = lookOf(ctx, land, tree, v.x, v.z, v.base, v.H, 1200, plan.crestOf, v.seed, 2, 1);
    l.kit[0] = (v.set.snow[0]) / 5000; l.kit[1] = KIT.tree.wet / 5000;   // (a volcano's lines in metres over 5,000, as its points' keys are)
    if (v.set.crater) l.skirt = l.skirt.map((c, i) => lerp(c, [C.ash.r, C.ash.g, C.ash.b][i], 0.25));
    heroMesh(B, v, land.heightAt, d, l);
  }
  if (B.pos.length) {
    const geo = geometry(B), mesh = new THREE.Mesh(geo, material);
    mesh.name = 'volcanoes'; group.add(mesh); tris += geo.index.count / 3;
  }
  group.userData = { pieces: plan.pieces.length, kinds: Object.fromEntries(NAMES.map((k) => [k, plan.pieces.filter((p) => p.kind === k).length])), tris, calls: group.children.length, ms: { shape: plan.ms, dress: Math.round(performance.now() - t0) } };
  return group;
}

// ── the ground between the pieces ─────────────────────────────────────────────
export const paint = {
  uniforms: {
    kKitScree: { value: ink(KIT.colour.scree) },
    kKitGround: { value: ink(KIT.colour.ground) },
    kKitFoot: { value: KIT.foot.dark },
  },
  glsl: /* glsl */`
    uniform vec3 kKitScree, kKitGround; uniform float kKitFoot;
    vec3 rangePaint(vec3 cover, float y, float metres, float slope, vec3 n, vec2 p, float mtn, vec4 own) {
      // high country (own.r: from the TRUE height) pales to meadow, and to scree where it is steep; the land's snow and
      // ice go the same way, since the snow is the pieces' now. Forest mostly stays forest
      float ice = iceIn(cover), high = clamp(max(ice, own.r * (1.0 - 0.65 * gCover.r)), 0.0, 1.0);
      vec3 alp = mix(kKitGround * (0.86 + 0.28 * gGrain.g), kKitScree * (0.8 + 0.4 * gGrain.a), smoothstep(0.3, 0.65, slope + 0.25 * (gGrain.a - 0.5)));
      vec3 c = mix(cover, alp, high);
      // the dark ring round every piece's foot (own.g), as a model's base sits in its own shadow
      return c * (1.0 - kKitFoot * own.g);
    }`,
  map: own,
};
