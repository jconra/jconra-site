// THE PAINT: the land's own colours as one picture of the whole map, made once at load from the land cover, so the
// ground's shader reads a colour and does not work one out. Washington should be known by its colours alone: the
// deep wet greens of the west side, white volcanoes, the gold of Palouse wheat, the patchwork of the irrigated
// Basin, the sage and tan of the shrub-steppe.
//
// Every colour below is written as it should SHOW on the screen (on open level ground at the map's opening hour) and
// is turned into the paint that shows so by sky.js's ink. The picture is in two parts, one above the other:
//
// THE LAND (on F, the water's grid; G's own on potato). Each cell's colour is its kinds of cover mixed by their
// shares: forest (deep green on the wet west, olive pine on the dry east, bluer and darker with height), shrub
// (sage and tan), grass (green pasture west, dry gold east, bright alpine meadow up high), bare ground (sand and
// basalt low down, grey rock up high), permanent snow and ice, wetland, and a pale tint where towns are built up.
// Slow noise lightens, darkens, warms and cools it in patches a few km to a few tens of km across, since no hillside
// is one colour. Salt water has a beach, fresh water in dry country a green bank, and under any water lies its bed
// (sand in the shallows, dark silt in the deeps) for the water's look to show through. Outside Washington the
// land is paled and greyed. The alpha is how WET the country is: 1 west of the Cascade crest, 0 in the dry east,
// some of the way back where forest stands thick again (the north-east, the Blue Mountains). (Over water, where
// that means nothing, the alpha is how far inside Washington's own water the place is, widely softened: land.texB
// has the state's line itself.)
//
// THE QUILT (a texel a km). Farm country is laid out as sections are: blocks of QUILT.block km, each cut into
// columns of 2 or 3 km and each column into fields of 2 or 3 km, every edge straight and square to the compass and
// on a whole km. Each field has ONE colour, drawn by a seeded hash from the crops of its country: ripe wheat, straw,
// stubble and fallow on the dry uplands (the Palouse, the Waterville Plateau); alfalfa, corn, potatoes, orchard and
// tilled earth on the low dry country, which is irrigated (the Columbia Basin, the Yakima Valley); pasture and hay
// on the wet west. The alpha says how the field is worked (rows running east-west, rows north-south, no rows, or a
// circle under a centre pivot), or is 0 where there is no field: a field is there if enough of its ground is under
// crops, less the km squares that have none or are town. Crops are NOT in the land's part: the shader lays the quilt
// over the land wherever its alpha is over 0, reading it a texel at a time, so a field's edge stays sharp however
// close the camera comes.
//
//   makePaint({ data, water, land }) -> { texture, size: [w, h], land: [u, v], quilt: [u0, v0, du, dv], top, ms }
//     texture: DataTexture (RGBA bytes, read between texels, clamped, no smaller copies). Colour is kept as the
//       fourth root of paint / top, so the dark greens keep their steps: the shader multiplies it out again
//     land: the share of the picture, across and down, that the land's part takes (it starts at the picture's corner)
//     quilt: where the quilt's part starts (u0, v0) and the step of one of its texels (du, dv), in the picture's own 0..1
//     top: the paint that reads 1 (PAINT.top)
//   crestAt(data) -> (z) => x: the Cascade crest's x at a given z (km), from the landmarks if they have it
import * as THREE from 'three';
import { G, X0, Z0 } from './proj.js';
import { clamp, lerp, smooth, blur, at, noise } from './fields.js';
import { KIND } from './water.js';
import { paintFor } from './sky.js';

// every colour of the land, as it should show on screen
export const PAINT = {
  forestWet: '#1f7a3c',                                // the west side's fir and hemlock, low down: deep and green
  forestWetHigh: '#1d5c46',                            // the same toward the treeline: bluer, darker
  forestDry: '#5d8f3e',                                // the east side's pine, low down: open, olive, the dry floor showing
  forestDryHigh: '#34704a',                            // and higher up, where it closes in
  forestHigh: [500, 1500],                             // (m) over this rise a forest goes from its low colour to its high one
  sage: '#9ba786',                                     // shrub-steppe: sagebrush grey-green
  tan: '#c6b78c',                                      // and the bunchgrass and bare soil between: tan
  shrubWet: '#6f9a4e',                                 // shrub on the wet side: salal and young growth
  grassDry: '#cfc083',                                 // east-side grass by midsummer: straw
  grassSage: 0.7,                                      // how much sage stands in the dry grass, in the patches that have it
  grassWet: '#7fb84d',                                 // west-side pasture
  meadow: '#96bf5e',                                   // grass above the trees: alpine meadow
  meadowFrom: [1200, 1700],                            // (m) grass turns to meadow over this rise
  sand: '#dccb9a',                                     // bare ground low down in dry country: sand and dry wash
  basalt: '#8b7a66',                                   // and where it is wet or a town's gravel: brown-grey
  rock: '#a09d99',                                     // bare ground high up: grey rock
  rockFrom: [900, 1700],                               // (m) bare ground turns to grey rock over this rise
  snow: '#ecf2f8',                                     // permanent snow and ice, on the level (a slope toward the sun shows whiter, one away from it blue-grey)
  wetland: '#6d9460',                                  // marsh and tide flat
  built: '#d9cabb',                                    // towns, for now: a pale warm tint
  builtGain: 1.7,                                      // a built-up share counts this many times over, so a small town still shows
  beach: '#ecdcae',                                    // sand along salt water
  beachWide: 0.45,                                     // (km) how far in from the sea the beach reaches
  bank: '#5f9a48',                                     // the green along fresh water in dry country: cottonwood and irrigated bottom land
  bankWide: 0.7,                                       // (km) how far from the water it reaches
  bankMost: 0.55,                                      // its greatest share
  bed: ['#d5c79c', '#56736e'],                         // under water: sand in the shallows, dark silt in the deeps
  bedDeep: 30,                                         // (m) the bed is all silt from this depth
  beyond: { grey: 0.62, pale: 0.5, tint: '#d9d6cb' },  // outside Washington: this much of the colour taken out, then this far toward a pale paper
  patch: { size: [26, 7], light: 0.3, warm: 0.2 },     // (km) the slow noise's two sizes; how far it lightens and darkens (0.3: from 0.85 to 1.15); how far it warms and cools
  wetCrest: [-10, 30],                                 // (km east of the crest) wholly wet west of the first, wholly dry east of the second
  wetForest: { reach: 15, share: [0.35, 0.8], most: 0.55 },   // forest standing thick within `reach` km (its share from the first to the second) makes dry country up to `most` wet again
  ourSea: 7,                                           // (km) over water the alpha is how far inside Washington's own water the place is, softened this much: the sea greys slowly away from the state, not at a line
  top: 6,                                              // the brightest paint the picture can hold (snow needs about 3)
};

// the farm country's quilt
export const QUILT = {
  km: 1,                                               // (km) a texel of the quilt, and the lattice every field edge lies on
  block: 6,                                            // (km) the blocks the quilt is laid out in
  dryUp: [360, 520],                                   // (m) east of the mountains the low country is irrigated (the Basin, the Yakima and Walla Walla valleys); over this rise fields turn to dryland wheat (the Palouse, the Waterville Plateau)
  even: 4,                                             // (km) the height a field is judged by is evened out over this
  field: [0.22, 0.46],                                 // a field is there if this share of its ground is under crops: each field its own number between the two
  km2: 0.08,                                           // and a km of it is left out where that km's own share of crop is under this,
  town: 0.22,                                          // or its built-up share is over this
  wetFrom: [0.5, 0.9],                                 // how wet (the land part's alpha) before fields turn to the west side's pasture
  vary: 0.14,                                          // each field this much lighter or darker by its own hash
  // each country's crops: [colour, how common, how it is worked]
  dry: [['#e3bd4f', 5, 'rows'], ['#efd887', 3, 'rows'], ['#d4a437', 2, 'rows'], ['#cfa95c', 2, 'rows'], ['#a98458', 3, 'plain'], ['#9fb552', 1.5, 'rows']],   // ripe wheat, straw, deep gold, stubble, summer fallow, peas and lentils
  wet: [['#5da83f', 4, 'circle'], ['#3f8f3c', 3, 'circle'], ['#7cb84c', 3, 'circle'], ['#a4cf5c', 2, 'circle'], ['#dcc163', 2, 'circle'], ['#cdb47a', 2, 'rows'], ['#9c7b55', 2, 'plain'], ['#3e7d47', 2.5, 'rows']],   // alfalfa, corn, potatoes, a young crop, ripe wheat under a pivot, a cut field, tilled earth, orchard and vine
  west: [['#6fb24a', 5, 'plain'], ['#8fca52', 2, 'plain'], ['#b3c964', 2, 'rows'], ['#4c9442', 2, 'rows'], ['#8d6b4a', 1.5, 'plain']],   // pasture, new grass, hay, a dark crop, tilled earth
};
export const WORKED = { rowsEW: 0.3, rowsNS: 0.5, plain: 0.7, circle: 0.9 };   // the quilt's alpha for each way a field is worked (0: no field here); the shader tells them apart at 0.4, 0.6 and 0.8

// the Cascade crest where the highways cross it (km), for a map with no landmarks file: the 49th parallel, Glacier
// Peak, Snoqualmie Pass, White Pass, the Gorge
const CREST = [[10, -190], [-17, -93], [-40, -17], [-39, 70], [-70, 174]];

const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };   // a screen colour as three linear numbers
const LUMA = [0.2126, 0.7152, 0.0722];

export function crestAt(data) {
  const ranges = data.landmarks && data.landmarks.ranges, list = Array.isArray(ranges) ? ranges : ranges ? Object.values(ranges) : [];
  const cascades = list.find((r) => r && /cascade/i.test(r.name || r.id || '') && Array.isArray(r.crest || r.line));
  const line = (cascades ? (cascades.crest || cascades.line) : CREST).slice().sort((a, b) => a[1] - b[1]);   // (north to south)
  return (z) => {
    if (z <= line[0][1]) return line[0][0];
    for (let p = 1; p < line.length; p++) if (z <= line[p][1]) return lerp(line[p - 1][0], line[p][0], (z - line[p - 1][1]) / Math.max(1e-6, line[p][1] - line[p - 1][1]));
    return line[line.length - 1][0];
  };
}

export function makePaint({ data, water, land }) {
  const t0 = performance.now(), { w, h } = G, n = w * h, F = water.F, per = F.w / w, cover = land.cover;
  const P = {}; for (const [k, v] of Object.entries(PAINT)) if (typeof v === 'string') P[k] = rgb(v);
  const bed = PAINT.bed.map(rgb), paper = rgb(PAINT.beyond.tint), top = PAINT.top, out = [0, 0, 0];
  // a paint as the picture keeps it: the fourth root of its share of `top`, 0..255 (worked with as a number until the last)
  const root = (v) => 255 * Math.sqrt(Math.sqrt(v < top ? v / top : 1)), byte = (v) => v + 0.5;   // (byte: a byte array cuts a number down to a whole one; half added first, it is rounded)
  const kept = (col) => paintFor(col[0], col[1], col[2], [0, 0, 0]).map(root);

  // ── how wet the country is, and the slow noise, on G ──
  const crest = crestAt(data), wet = new Float32Array(n), thick = blur(cover.tree, w, h, PAINT.wetForest.reach / G.cell, 1);
  for (let j = 0, k = 0; j < h; j++) {
    const cx = crest(Z0 + (j + 0.5) * G.cell);
    for (let i = 0; i < w; i++, k++) {
      const west = 1 - smooth(PAINT.wetCrest[0], PAINT.wetCrest[1], X0 + (i + 0.5) * G.cell - cx);
      wet[k] = Math.max(west, PAINT.wetForest.most * smooth(PAINT.wetForest.share[0], PAINT.wetForest.share[1], thick[k]));
    }
  }
  // (the noise is worked out on a grid four times coarser and read between its cells: it is far slower than that grid)
  const C = { w: w / 4, h: h / 4, cell: G.cell * 4 }, size = PAINT.patch.size;
  const slow = (km, octaves, seed) => { const f = new Float32Array(C.w * C.h);
    for (let j = 0, k = 0; j < C.h; j++) for (let i = 0; i < C.w; i++, k++) f[k] = noise.fbm((X0 + (i + 0.5) * C.cell) / km, (Z0 + (j + 0.5) * C.cell) / km, octaves, seed);
    return f; };
  const big = slow(size[0], 3, 11), small = slow(size[1], 2, 23), hue = slow(size[0] * 0.6, 3, 37);

  // ── the land's colour on G, without its crops ──
  const R = new Float32Array(n), Gn = new Float32Array(n), B = new Float32Array(n), c = [0, 0, 0], beach = kept(P.beach), bank = kept(P.bank);
  const add = (a, share) => { c[0] += a[0] * share; c[1] += a[1] * share; c[2] += a[2] * share; };
  const mix = (a, b, t, share) => { c[0] += (a[0] + (b[0] - a[0]) * t) * share; c[1] += (a[1] + (b[1] - a[1]) * t) * share; c[2] += (a[2] + (b[2] - a[2]) * t) * share; };
  // outside Washington: greyed, then paled (how far by `outside`, 0 in the state .. 1 out of it)
  const fade = (col, outside) => {
    if (outside <= 0) return;
    const lum = LUMA[0] * col[0] + LUMA[1] * col[1] + LUMA[2] * col[2], g = PAINT.beyond.grey * outside, p = PAINT.beyond.pale * outside;
    for (let ch = 0; ch < 3; ch++) { const v = col[ch] + (lum - col[ch]) * g; col[ch] = v + (paper[ch] - v) * p; }
  };
  for (let j = 0, k = 0; j < h; j++) {
    const cj = clamp((j + 0.5) / 4 - 0.5, 0, C.h - 1), cj0 = Math.min(C.h - 2, Math.floor(cj)), cv = cj - cj0;
    for (let i = 0; i < w; i++, k++) {
      if (land.landMask[k] === 0) { R[k] = beach[0]; Gn[k] = beach[1]; B[k] = beach[2]; continue; }   // (open sea. The picture has its bed there; the cell is given the beach's colour for the shore's sake, which is read between this cell and the land's)
      const ci = clamp((i + 0.5) / 4 - 0.5, 0, C.w - 1), ci0 = Math.min(C.w - 2, Math.floor(ci)), cu = ci - ci0, ck = cj0 * C.w + ci0;
      const wa = (1 - cu) * (1 - cv), wb = cu * (1 - cv), wc = (1 - cu) * cv, wd = cu * cv;
      const nBig = big[ck] * wa + big[ck + 1] * wb + big[ck + C.w] * wc + big[ck + C.w + 1] * wd, nSmall = small[ck] * wa + small[ck + 1] * wb + small[ck + C.w] * wc + small[ck + C.w + 1] * wd, nHue = hue[ck] * wa + hue[ck + 1] * wb + hue[ck + C.w] * wc + hue[ck + C.w + 1] * wd;
      const m = Math.max(0, land.guide[k]), wt = wet[k], patchy = smooth(0.3, 0.7, nSmall);
      let tree = cover.tree[k], shrub = cover.shrub[k], grass = cover.grass[k], bare = cover.bare[k], snow = cover.snow[k], marsh = cover.wetland[k], built = cover.built[k] * PAINT.builtGain;
      let sum = tree + shrub + grass + bare + snow + marsh + built;
      if (sum < 0.05) { grass += 1; sum += 1; }                        // (all crop or all water: the grass of its country, which the quilt or the water will cover)
      c[0] = c[1] = c[2] = 0;
      if (tree > 0) { const s = tree / sum, up = smooth(PAINT.forestHigh[0], PAINT.forestHigh[1], m);   // forest: wet or dry, low or high
        mix(P.forestDry, P.forestDryHigh, up, s * (1 - wt)); mix(P.forestWet, P.forestWetHigh, up, s * wt); }
      if (shrub > 0) { const s = shrub / sum; mix(P.sage, P.tan, patchy, s * (1 - wt)); add(P.shrubWet, s * wt); }
      if (grass > 0) { const s = grass / sum, high = smooth(PAINT.meadowFrom[0], PAINT.meadowFrom[1], m), low = s * (1 - high);
        mix(P.grassDry, P.sage, PAINT.grassSage * (1 - patchy), low * (1 - wt)); add(P.grassWet, low * wt); add(P.meadow, s * high); }
      if (bare > 0) { const s = bare / sum, high = smooth(PAINT.rockFrom[0], PAINT.rockFrom[1], m); mix(P.sand, P.basalt, wt, s * (1 - high)); add(P.rock, s * high); }
      if (snow > 0) add(P.snow, snow / sum);
      if (marsh > 0) add(P.wetland, marsh / sum);
      if (built > 0) add(P.built, built / sum);
      // the slow noise: lighter and darker, warmer and cooler (not on snow or towns: white stays white)
      const calm = 1 - (snow + built) / sum, light = 1 + PAINT.patch.light * (0.6 * nBig + 0.4 * nSmall - 0.5) * calm, warm = PAINT.patch.warm * (nHue - 0.5) * 2 * calm;
      c[0] *= light * (1 + warm); c[1] *= light * (1 + 0.3 * warm); c[2] *= light * (1 - warm);
      fade(c, 1 - land.inWA[k]);
      paintFor(c[0], c[1], c[2], out); R[k] = root(out[0]); Gn[k] = root(out[1]); B[k] = root(out[2]);
    }
  }

  // ── the picture: the land's part on F, the quilt's below it ──
  const per2 = QUILT.km / G.cell, QW = Math.round(w / per2), QH = Math.round(h / per2), gap = 2, W = F.w, H = F.h + gap + QH, px = new Uint8Array(W * H * 4);
  const ours = blur(land.inWA, w, h, PAINT.ourSea / G.cell, 1);
  const beds = Array.from({ length: 33 }, (e, d) => kept(bed[0].map((v, ch) => lerp(v, bed[1][ch], smooth(0, 1, d / 32)))));   // the bed, from the shallows to PAINT.bedDeep
  for (let j = 0, q = 0, k2 = 0; j < F.h; j++) {
    const fj = clamp((j + 0.5) / per - 0.5, 0, h - 1), j0 = Math.min(h - 2, Math.floor(fj)), v = fj - j0;
    for (let i = 0; i < F.w; i++, q += 4, k2++) {
      const fi = clamp((i + 0.5) / per - 0.5, 0, w - 1), i0 = Math.min(w - 2, Math.floor(fi)), u = fi - i0, k = j0 * w + i0;
      const a = (1 - u) * (1 - v), b = u * (1 - v), d = (1 - u) * v, e = u * v;
      if (water.kind[k2]) {                                            // under water: its bed, and how far inside Washington's own water
        const deep = beds[Math.min(32, Math.round(32 * water.depth[k2] / PAINT.bedDeep))];
        px[q] = byte(deep[0]); px[q + 1] = byte(deep[1]); px[q + 2] = byte(deep[2]); px[q + 3] = byte(255 * (ours[k] * a + ours[k + 1] * b + ours[k + w] * d + ours[k + w + 1] * e));
        continue;
      }
      const wt = wet[k] * a + wet[k + 1] * b + wet[k + w] * d + wet[k + w + 1] * e;
      let r = R[k] * a + R[k + 1] * b + R[k + w] * d + R[k + w + 1] * e, g = Gn[k] * a + Gn[k + 1] * b + Gn[k + w] * d + Gn[k + w + 1] * e, bl = B[k] * a + B[k + 1] * b + B[k + w] * d + B[k + w + 1] * e;
      const sdf = water.sdf[k2], near = water.near[k2];
      if (near >= 0 && sdf < PAINT.bankWide) {
        if (water.kind[near] === KIND.sea) { if (sdf < PAINT.beachWide) { const t = 1 - sdf / PAINT.beachWide, s = t * (2 - t); r += (beach[0] - r) * s; g += (beach[1] - g) * s; bl += (beach[2] - bl) * s; } }
        else { const s = PAINT.bankMost * (1 - wt) * (1 - sdf / PAINT.bankWide); r += (bank[0] - r) * s; g += (bank[1] - g) * s; bl += (bank[2] - bl) * s; }
      }
      px[q] = byte(r); px[q + 1] = byte(g); px[q + 2] = byte(bl); px[q + 3] = byte(255 * wt);
    }
  }
  for (let r = 0; r < gap; r++) px.copyWithin((F.h + r) * W * 4, (F.h - 1) * W * 4, F.h * W * 4);   // (the land's last row again, so a read at its very edge takes in nothing of the quilt)

  // ── the quilt: a block's columns, a column's fields, a field's crop ──
  // A field is there if enough of its own ground is under crops (how much, a little different for each, so thin farm
  // country keeps some fields whole and loses others); a km of it is left out where that km itself has next to no
  // crop, or is town
  const low = blur(land.guide, w, h, QUILT.even / G.cell, 1), B6 = QUILT.block;   // (the country's height, evened out: a field is judged by the plain it lies on, not by one hill)
  const cut = (hash) => (hash < 0.5 ? [0, 3, 6] : [0, 2, 4, 6]);       // a run of 6 km as two threes or three twos
  const pick = (list, t) => { let total = 0; for (const e of list) total += e[1]; let run = t * total; for (const e of list) { run -= e[1]; if (run <= 0) return e; } return list[list.length - 1]; };
  const crops = { dry: QUILT.dry.map((e) => [rgb(e[0]), e[1], e[2]]), wet: QUILT.wet.map((e) => [rgb(e[0]), e[1], e[2]]), west: QUILT.west.map((e) => [rgb(e[0]), e[1], e[2]]) };
  const km = (f, i, j) => { let s = 0; for (let b = 0; b < per2; b++) for (let a = 0, k = (j * per2 + b) * w + i * per2; a < per2; a++) s += f[k + a]; return s / (per2 * per2); };   // a field on G as one km square has it
  for (let bz = 0; bz * B6 < QH; bz++) for (let bx = 0; bx * B6 < QW; bx++) {
    const cols = cut(noise.value(bx, bz, 101));
    for (let col = 0; col + 1 < cols.length; col++) {
      const rows = cut(noise.value(bx * 7 + col, bz, 211));
      for (let row = 0; row + 1 < rows.length; row++) {
        const i0 = bx * B6 + cols[col], i1 = Math.min(QW, bx * B6 + cols[col + 1]), j0 = bz * B6 + rows[row], j1 = Math.min(QH, bz * B6 + rows[row + 1]);
        if (i0 >= i1 || j0 >= j1) continue;
        const id = ((bz * 512 + bx) * 4 + col) * 4 + row, x = X0 + (i0 + i1) / 2 * QUILT.km, z = Z0 + (j0 + j1) / 2 * QUILT.km;   // (x, z: the field's middle, where its country is judged)
        const west = smooth(QUILT.wetFrom[0], QUILT.wetFrom[1], at(wet, G, x, z)), watered = 1 - smooth(QUILT.dryUp[0], QUILT.dryUp[1], at(low, G, x, z));
        const list = noise.value(id, 3, 307) < west ? crops.west : noise.value(id, 5, 401) < watered ? crops.wet : crops.dry;
        const crop = pick(list, noise.value(id, 7, 503)), tone = 1 + QUILT.vary * (noise.value(id, 9, 601) - 0.5);
        const worked = crop[2] === 'rows' ? (noise.value(id, 11, 701) < 0.5 ? WORKED.rowsEW : WORKED.rowsNS) : WORKED[crop[2]];
        let share = 0;
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) share += km(cover.crop, i, j);
        const there = share / ((i1 - i0) * (j1 - j0)) >= lerp(QUILT.field[0], QUILT.field[1], noise.value(id, 13, 809));
        for (let j = j0; j < j1; j++) for (let i = i0, q = ((F.h + gap + j) * W + i0) * 4; i < i1; i++, q += 4) {
          c[0] = crop[0][0] * tone; c[1] = crop[0][1] * tone; c[2] = crop[0][2] * tone;
          fade(c, 1 - km(land.inWA, i, j));
          paintFor(c[0], c[1], c[2], out); px[q] = byte(root(out[0])); px[q + 1] = byte(root(out[1])); px[q + 2] = byte(root(out[2]));
          px[q + 3] = there && km(cover.crop, i, j) >= QUILT.km2 && km(cover.built, i, j) < QUILT.town ? byte(255 * worked) : 0;   // (the colour is written even where there is no field: read across the edge of one, it is not mixed with black)
        }
      }
    }
  }

  const texture = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false; texture.needsUpdate = true;
  return { texture, size: [W, H], land: [1, F.h / H], quilt: [0, (F.h + gap) / H, 1 / W, 1 / H], top, ms: Math.round(performance.now() - t0) };
}
