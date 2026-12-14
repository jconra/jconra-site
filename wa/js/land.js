// THE LAND: the ground's heights, and everything about the ground that the shader and the range styles read. It
// lives on G (half a km a cell; the ground's points stand on the cell centres), heights in map units (proj.js: lift).
//
// What does not depend on the look is worked out once, in buildLand: the neutral heights `base` (the guide,
// smoothed a little and lifted), how mountainous each cell is (`mtn`, from the relief within 5 km), where the water
// is for every cell (water.js), and where the highways run and how high each stands (its own grade, read off the
// guide along it and lifted).
//
// A RANGE STYLE (wa/js/ranges) then decides what mountain country looks like: its shape(ctx) hands back heights for
// the whole map, and land.setStyle(style) cuts the real map into them, in this order:
//   roads    within 0.6 km of a highway the ground takes the road's own height, easing back to the style's over a
//            few km: a highway runs up its valley and over its pass, a notch at its true height, through anything.
//            The land's own ridges beside a highway are spared (LAND.road.spare): only what a style adds is drawn back
//   canyons  near a river or a lake a style may add little to the land's own height: nothing to speak of at the
//            bank, and 1.4 more for each km from the water (LAND.wall). So whatever a style raises across a river, the
//            river cuts through, in a canyon as wide as the ridge is high: the Columbia Gorge above all. The land's
//            own valleys are never cut deeper: the guide has them already
//   rims     ground within 0.6 km of any water is never lower than that water (a lake high in the hills keeps its
//            rim), the lift fading out by 1.5 km (so the valley below a dam is not filled to the lake's level)
//   shores   within 0.8 km of water the ground comes down to meet it; a cell on the water holds the water's level
// then works out the slopes (`normal`), bakes the light (`shade`: the sun's shadow times how sunk in a hollow the
// cell is) and refreshes the picture the shader reads. A style never needs to know about water or roads.
//
//   buildLand(data, water, { tier }) -> land        (data: data.js's loadData(); water: water.js's buildWater())
//   land.G; and fields on G (Float32Array unless said):
//     guide (true metres), base (the neutral map heights; under 0 on the sea), relief (metres between the highest and
//     lowest ground within 5 km), mtn (0..1 how mountainous), landMask (0..1 land, not sea), inWA (0..1 inside
//     Washington's legal line, soft over a km), cover: { tree, crop, built, shrub, grass, bare, snow, water, wetland } (0..1 each)
//     H: the FINISHED heights (the same array for good: setStyle writes into it; all 0 until the first setStyle)
//     normal: three a cell (x, y, z; y up), unit length;   shade: 0 dark .. 1 lit
//   land.setStyle(style) -> { ms: { shape, cut, slopes, light, total } }   (runs style.shape, then all of the above)
//   land.relift(was): the heights that are in map units (base, cap, the roads', the shores' levels) carried over to the
//     curve proj.js's lift now has (was: the old curve's unlift, from setTall; the water's own first: water.relift),
//     ready for setStyle to make the land again
//   land.bakeShade(sunDir): the light again for a sun that has moved (sunDir: the way TO the sun, a Vector3 or [x, y, z])
//   land.heightAt(x, z): the finished height at a place (km), blended from the four cells round it
//   land.version: a number that goes up whenever H changes
//   land.texA: DataTexture on G (RGBA bytes, read between cells): R, G = the normal's x and z as 0.5 + 0.5 n; B = shade; A = mtn
//   land.texB: DataTexture on G likewise: R = tree, G = crop, B = dry ground (shrub + grass), A = inWA
//   land.ctx: what a style's shape(ctx) and dress(ctx, land) are handed: { G, guide, base, mtn, relief, landMask, inWA,
//     landmarks (wa/data/landmarks.json, or null), lift, unlift, at(field, x, z) (a field on G read at a place),
//     xOf(i), zOf(j), iOf(x), jOf(z), noise: { value, fbm, ridged }, fields (all of fields.js), tier, road, shore }
//     (road and shore: land.road and land.shore below, so a style can keep what it places clear of highways and water)
//   land.roads: [{ ref, kind, rank, name, pts: [[x, z], ...] every quarter km, target: Float32Array, the road's height at
//     each: its own grade, brought down to the water where it runs beside or over it, as the ground under it is;
//     metres: that grade in true metres, before it was lifted }]
//     (one for each unbroken line of a highway, inside Washington or beyond)
//   land.road: { d (km to the nearest highway), h (its height there), pull (0..1 how far the ground is pulled to it),
//     bed (0..1 the same for the road's narrow bed alone: used when LAND.road.spare is up) }
//   land.shore: { d (km to the nearest water; under 0 on it), level (that water's), kind (Uint8Array: water.js's KIND) }
//   land.cap: the canyons: the height no style's ground may pass
//   land.ms: how long buildLand's parts took (ms), and under `style` the last setStyle's
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1, lift, unlift, tallness, xOf, zOf, iOf, jOf } from './proj.js';
import * as fields from './fields.js';
import { KIND } from './water.js';

const { clamp, lerp, smooth, far, blur, minFilter, maxFilter, cones, coverPolygons, resample, nearLines, at, noise } = fields;

// every number that shapes the land
export const LAND = {
  smooth: 0.75,                                        // (cells) the guide is blurred this much before it is lifted: about one cell, to take the grain off
  seaBed: -0.4,                                        // the base under the sea (never seen: the ground holds the water's level there)
  reliefReach: 5,                                      // (km) relief is the highest ground less the lowest within this
  mtn: [350, 900],                                     // (m of relief) no mountain at all below the first, wholly mountain from the second
  mtnBlur: 4,                                          // (cells: 2 km) and the edge of mountain country softened this much
  waEdge: 1,                                           // (cells) the softening of Washington's line in inWA
  road: { step: 0.25, even: 3, half: 0.6, blend: { 1: 6, 2: 5, 3: 3 }, spare: 1, ease: 1.5 },   // (km) a point every `step`; the road's height evened along it over `even`; the ground wholly the road's within `half` of it; back to the style's own `blend` further out, by rank (interstates widest). spare (0..1): how far the land's OWN shape is spared that pull. At 0 everything within reach is drawn to the road's height, real ridges and valleys with it; at 1 only what a style adds is drawn back, and the land's own shape stands to within `ease` km of the road's bed
  wall: { foot: 0.1, slope: 1.4, free: 3, open: 2, head: [2, 6] },   // a canyon's side: no more than `foot` above the land's own height at the bank, and `slope` more a km from the water; past `free` km it lets go quickly (another `open` x km² on top). head: within the first km of a river's source there is no canyon at all, and a whole one only from the second on (a river cuts nothing above its own spring: without this a style could not raise a volcano whose rivers start high on it)
  rim: { rise: 0.03, slope: 0.05, full: 0.6, gone: 1.5 },   // ground near water is at least `rise` above it, and `slope` more a km: in full within `full` km, not at all past `gone`
  shore: 0.8,                                          // (km) the ground comes down to its water over this
  sun: [-0.52, 0.66, -0.54],                           // the way to the sun until the sky says otherwise: from the north-west, 41° up (light from the upper left, as maps are shaded)
  sunSize: 4,                                          // (degrees) half the width the sun is taken to have: what makes a shadow's edge soft, and wider the further it falls
  hollow: { reach: 5, depth: 1.6, most: 0.45 },        // a cell `depth` or more below the ground round it (blurred over `reach` cells) loses `most` of its light
};

// THE WATER'S SAY over a height y, d km from the nearest water (under 0: on it), that water standing at `level`:
// on the water its level; near it never lower than it (in full within rim.full, not at all past rim.gone), and
// brought down to meet it over the last LAND.shore km
function meetWater(y, d, level) {
  if (d < 0) return level;
  if (d < LAND.rim.gone) { const least = level + LAND.rim.rise + LAND.rim.slope * d; if (y < least) y += (least - y) * (1 - smooth(LAND.rim.full, LAND.rim.gone, d)); }
  return d < LAND.shore ? level + (y - level) * smooth(0, LAND.shore, d) : y;
}

// THE SUN'S SHADOW in one pass over the grid, not a walk from every cell: the cells are gone through row by row
// starting at the sun's side (column by column when the sun is more east or west), and each hands on to the next how
// high the shadow of everything behind it reaches there: its own top or the shadow it stands in, whichever is higher,
// less the drop of the sun's rays over one step. Two such heights are carried, for the sun's lower and upper edges: a
// cell above the first sees the whole sun, one below the second none of it, and in between part of it
function sunlight(H, lit, sun) {
  const { w, h, cell } = G, flat = far(sun[0], sun[2]);
  if (flat < 1e-4) { lit.fill(1); return; }
  const up = Math.atan2(sun[1], flat), half = LAND.sunSize * Math.PI / 180, lo = Math.tan(Math.max(0.02, up - half)), hi = Math.tan(Math.max(0.04, up + half));   // (the sun kept a degree up at least)
  const rows = Math.abs(sun[2]) >= Math.abs(sun[0]), ahead = rows ? sun[2] : sun[0], side = (rows ? sun[0] : sun[2]) / Math.abs(ahead);   // side: how far sideways the sun is for one step toward it
  const nA = rows ? h : w, nB = rows ? w : h, sA = rows ? w : 1, sB = rows ? 1 : w, step = cell * Math.sqrt(1 + side * side), dropLo = lo * step, dropHi = hi * step;
  let overWas = new Float32Array(nB).fill(-1e9), underWas = new Float32Array(nB).fill(-1e9), over = new Float32Array(nB), under = new Float32Array(nB);
  for (let c = 0, a = ahead > 0 ? nA - 1 : 0; c < nA; c++, a += ahead > 0 ? -1 : 1) {
    for (let b = 0; b < nB; b++) {
      const k = a * sA + b * sB, y = H[k], fb = b + side, b0 = Math.floor(fb), f = fb - b0, p = clamp(b0, 0, nB - 1), q = clamp(b0 + 1, 0, nB - 1);
      const o = overWas[p] + (overWas[q] - overWas[p]) * f - dropLo, u = underWas[p] + (underWas[q] - underWas[p]) * f - dropHi;
      lit[k] = y >= o ? 1 : y <= u ? 0 : (y - u) / (o - u);
      over[b] = y > o ? y : o; under[b] = y > u ? y : u;
    }
    let s = overWas; overWas = over; over = s; s = underWas; underWas = under; under = s;
  }
}

export function buildLand(data, water, { tier = 'normal' } = {}) {
  const { w, h, cell } = G, n = w * h, guide = data.rasters.guide, cover = data.rasters.cover, F = water.F, per = F.w / w, ms = {};
  const t0 = performance.now(); let t = t0;
  const lap = (name) => { const now = performance.now(); ms[name] = Math.round(now - t); t = now; };

  // ── the fields that come straight from the data ──
  const landMask = new Float32Array(n);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    let land = 0;
    for (let b = 0; b < per; b++) for (let a = 0; a < per; a++) if (water.kind[(j * per + b) * F.w + i * per + a] !== KIND.sea) land++;
    landMask[k] = land / (per * per);
  }
  const inWA = blur(coverPolygons(G, [[data.land.waBoundary]]), w, h, LAND.waEdge);
  // the guide on land only, smoothed: the sea floor is kept out of the blur, or every shore would be dragged under
  const dry = new Float32Array(n), flat = new Float32Array(n);
  for (let k = 0; k < n; k++) { dry[k] = Math.max(0, guide[k]) * landMask[k]; flat[k] = landMask[k] > 0.5 ? Math.max(0, guide[k]) : 0; }
  const even = blur(dry, w, h, LAND.smooth), share = blur(landMask, w, h, LAND.smooth), base = new Float32Array(n);
  for (let k = 0; k < n; k++) even[k] = share[k] > 1e-3 ? even[k] / share[k] : 0;   // (metres: the land's own smoothed height, carried a cell or two out over the sea)
  const liftBase = () => { for (let k = 0; k < n; k++) base[k] = landMask[k] * lift(even[k]) + (1 - landMask[k]) * LAND.seaBed; };
  liftBase();
  // relief, with the sea counted as ground at 0 (a mountain is measured from the shore it stands on, not from the sea
  // floor). It is worked out on a grid half as fine, a km a cell (it is a slow-changing thing, and that is four times
  // quicker), within a round window, and read back between those cells
  const half = { w: w / 2, h: h / 2, cell: 2 * cell }, top = new Float32Array(half.w * half.h), bottom = new Float32Array(half.w * half.h);
  for (let j = 0, c = 0; j < half.h; j++) for (let i = 0, k = 2 * j * w; i < half.w; i++, c++, k += 2) {
    top[c] = Math.max(flat[k], flat[k + 1], flat[k + w], flat[k + w + 1]); bottom[c] = Math.min(flat[k], flat[k + 1], flat[k + w], flat[k + w + 1]);
  }
  const span = Math.round(LAND.reliefReach / half.cell), trim = Math.round(span * 0.4), highest = maxFilter(top, half.w, half.h, span - trim, trim), lowest = minFilter(bottom, half.w, half.h, span - trim, trim);   // (a square with its corners trimmed: nearly a circle)
  for (let c = 0; c < highest.length; c++) highest[c] -= lowest[c];
  const relief = new Float32Array(n), rough = new Float32Array(n);
  for (let j = 0, k = 0; j < h; j++) {
    const fj = clamp((j - 0.5) / 2, 0, half.h - 1), j0 = Math.min(half.h - 2, Math.floor(fj)), v = fj - j0, o = j0 * half.w;   // (a cell's centre, counted in the coarse grid's cells)
    for (let i = 0; i < w; i++, k++) {
      if (landMask[k] === 0) continue;
      const fi = clamp((i - 0.5) / 2, 0, half.w - 1), i0 = Math.min(half.w - 2, Math.floor(fi)), u = fi - i0, c = o + i0;
      relief[k] = (highest[c] * (1 - u) + highest[c + 1] * u) * (1 - v) + (highest[c + half.w] * (1 - u) + highest[c + half.w + 1] * u) * v;
      rough[k] = smooth(LAND.mtn[0], LAND.mtn[1], relief[k]);
    }
  }
  const mtn = blur(rough, w, h, LAND.mtnBlur);
  for (let k = 0; k < n; k++) if (landMask[k] === 0) mtn[k] = 0;
  lap('fields');

  // ── the water, as each cell meets it ──
  // (a cell's centre is a texel's centre when F has an odd number of texels to the cell, and the corner four texels
  // share when it has an even number: the distance is theirs blended, and the one deepest in the water, or nearest
  // it, answers for the level and the kind: as water.sdfAt and water.answering would say, without asking a million times)
  const shore = { d: new Float32Array(n), level: new Float32Array(n), kind: new Uint8Array(n) }, cap = new Float32Array(n), fresh = new Float32Array(n);   // fresh: km to the nearest river or lake
  const four = per % 2 === 0, lead = Math.floor((per - 1) / 2), sdf = water.sdf;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    let q = (j * per + lead) * F.w + i * per + lead, d = sdf[q];
    if (four) {
      const e = q + 1, s = q + F.w, se = s + 1;
      d = 0.25 * ((sdf[q] + sdf[e]) + (sdf[s] + sdf[se]));
      if (sdf[e] < sdf[q]) q = e; if (sdf[s] < sdf[q]) q = s; if (sdf[se] < sdf[q]) q = se;
    }
    const kind = water.kind[water.near[q]];
    shore.d[k] = d; shore.level[k] = water.level[q]; shore.kind[k] = kind;
    fresh[k] = kind === KIND.river || kind === KIND.lake ? Math.max(0, d) : Infinity;   // (the sea cuts no canyons)
  }
  // how far every cell is from a river or a lake (the nearest of them all: each cell above knew only its own nearest
  // water, which may be the sea), with the first km of every river that rises on the map counted as further off
  for (const r of water.rivers) {
    const [x, z] = r.pts[0], [inner, outer] = LAND.wall.head;
    if (x < X0 + 1 || x > X1 - 1 || z < Z0 + 1 || z > Z1 - 1) continue;      // (it comes in over the map's edge: no spring here)
    for (let j = Math.max(0, Math.floor(jOf(z - outer))); j <= Math.min(h - 1, Math.ceil(jOf(z + outer))); j++) for (let i = Math.max(0, Math.floor(iOf(x - outer))); i <= Math.min(w - 1, Math.ceil(iOf(x + outer))); i++) {
      const off = far(xOf(i) - x, zOf(j) - z);
      if (off < outer) fresh[j * w + i] += 3 * outer * (1 - smooth(inner, outer, off));   // (counted up to 18 km further off: beyond any canyon's reach)
    }
  }
  cones(fresh, w, h, cell);
  // (the walls' heights are in map units, set on the first curve: they follow the relief, so a canyon stays as wide as the ridge it cuts is high)
  const liftCap = () => { const t = tallness(); for (let k = 0; k < n; k++) { const past = Math.max(0, fresh[k] - LAND.wall.free); cap[k] = base[k] + t * (LAND.wall.foot + LAND.wall.slope * fresh[k] + LAND.wall.open * past * past); } };
  liftCap();
  lap('water');

  // ── the highways ──
  const roads = [], R = LAND.road, reach = Math.max(1, Math.round(R.even / 2 / R.step));
  for (const r of data.roads.roads) for (const l of [...(r.lines || []), ...(r.beyond || [])]) {
    if (l.length < 2) continue;
    const pts = resample(l, R.step), m = pts.length, target = new Float32Array(m), tmp = new Float32Array(m);
    for (let p = 0; p < m; p++) target[p] = at(even, G, pts[p][0], pts[p][1]);
    for (let pass = 0; pass < 2; pass++) {                               // evened along the road: a running mean, twice
      for (let p = 0; p < m; p++) { let s = 0; for (let q = p - reach; q <= p + reach; q++) s += target[clamp(q, 0, m - 1)]; tmp[p] = s / (2 * reach + 1); }
      target.set(tmp);
    }
    roads.push({ ref: r.ref, kind: r.kind, rank: r.rank, name: r.name, pts, target, metres: target.slice() });
  }
  const order = roads.map((r, i) => i).sort((a, b) => roads[b].rank - roads[a].rank || a - b), N = roads.reduce((sum, r) => sum + r.pts.length, 0);   // (the lesser roads first: where two share a cell the greater has it)
  const px = new Float32Array(N), pz = new Float32Array(N), pRoad = new Int32Array(N), pTarget = new Float32Array(N), pBlend = new Float32Array(N);
  { let p = 0; for (const i of order) for (let m = 0; m < roads[i].pts.length; m++, p++) { px[p] = roads[i].pts[m][0]; pz[p] = roads[i].pts[m][1]; pBlend[p] = R.blend[roads[i].rank]; pRoad[p] = i; } }
  const line = nearLines(G, px, pz, pRoad, R.half + cell), road = { d: line.d, h: new Float32Array(n), pull: new Float32Array(n), bed: new Float32Array(n) };
  for (let k = 0; k < n; k++) {
    const a = line.at[k]; if (a < 0) continue;
    const p = Math.floor(a), d = road.d[k];
    road.pull[k] = d <= R.half ? 1 : d >= R.half + pBlend[p] ? 0 : 1 - smooth(R.half, R.half + pBlend[p], d);
    road.bed[k] = d <= R.half ? 1 : d >= R.half + R.ease ? 0 : 1 - smooth(R.half, R.half + R.ease, d);
  }
  // a road's height as the ground under it will have it: its grade lifted, kept under the canyons' cap and given the
  // water's say where it runs beside or over water (the ground is pulled to the grade, then each cell is capped and
  // meets its water: this is the same done at the road's own points)
  const liftRoads = () => {
    for (const r of roads) for (let p = 0; p < r.pts.length; p++) { const [x, z] = r.pts[p]; r.target[p] = meetWater(Math.min(lift(r.metres[p]), at(cap, G, x, z)), water.sdfAt(x, z), water.levelAt(x, z)); }
    { let p = 0; for (const i of order) for (let m = 0; m < roads[i].pts.length; m++, p++) pTarget[p] = lift(roads[i].metres[m]); }   // (the ground is pulled to the grade itself: each cell is capped and meets its water after)
    for (let k = 0; k < n; k++) { const a = line.at[k]; if (a < 0) continue; const p = Math.floor(a), f = a - p; road.h[k] = f > 0 ? lerp(pTarget[p], pTarget[p + 1], f) : pTarget[p]; }
  };
  liftRoads();
  lap('roads');

  // ── what a style is handed, and what it hands back made into the land ──
  const H = new Float32Array(n), normal = new Float32Array(3 * n), shade = new Float32Array(n), lit = new Float32Array(n).fill(1), open = new Float32Array(n).fill(1);
  const pxA = new Uint8Array(4 * n), pxB = new Uint8Array(4 * n), byte = (v) => Math.round(clamp(v, 0, 1) * 255);
  const picture = (px4) => { const tex = new THREE.DataTexture(px4, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; return tex; };
  for (let k = 0; k < n; k++) { pxB[4 * k] = byte(cover.tree[k]); pxB[4 * k + 1] = byte(cover.crop[k]); pxB[4 * k + 2] = byte(cover.shrub[k] + cover.grass[k]); pxB[4 * k + 3] = byte(inWA[k]); pxA[4 * k + 3] = byte(mtn[k]); }
  const texA = picture(pxA), texB = picture(pxB);
  const ctx = { G: { w, h, cell }, guide, base, mtn, relief, landMask, inWA, landmarks: data.landmarks || null, lift, unlift,
    at: (field, x, z) => at(field, G, x, z), xOf: (i) => xOf(i), zOf: (j) => zOf(j), iOf: (x) => iOf(x), jOf: (z) => jOf(z), noise, fields, tier, road, shore };
  let sun = LAND.sun;

  function bakeShade(sunDir) {
    if (sunDir) sun = sunDir.isVector3 ? [sunDir.x, sunDir.y, sunDir.z] : sunDir;
    sunlight(H, lit, sun);
    for (let k = 0; k < n; k++) { shade[k] = lit[k] * open[k]; pxA[4 * k + 2] = byte(shade[k]); }
    texA.needsUpdate = true;
  }

  function setStyle(style) {
    const id = style.info ? style.info.id : 'this style', took = {}, s0 = performance.now(); let s = s0, lost = 0;
    const mark = (name) => { const now = performance.now(); took[name] = Math.round(now - s); s = now; };
    const shaped = style.shape(ctx);
    if (!shaped || shaped.length !== n) throw new Error(`The range style "${id}": shape(ctx) must hand back ${n} heights, one for each cell of G.`);
    mark('shape');
    for (let k = 0; k < n; k++) {
      let y = shaped[k];
      if (!(y > -1e6 && y < 1e6)) { y = base[k]; lost++; }               // (no number, or a wild one: the plain land there)
      const pull = road.pull[k];
      if (pull > 0) {
        const whole = y + (road.h[k] - y) * pull;                        // drawn to the road's height, whatever stood there
        if (R.spare > 0) { const own = base[k] + (y - base[k]) * (1 - pull); y = lerp(whole, own + (road.h[k] - own) * road.bed[k], R.spare); }   // or the land's own shape kept, with only the style's part drawn back
        else y = whole;
      }
      if (y > cap[k]) y = cap[k];
      H[k] = meetWater(y, shore.d[k], shore.level[k]);
    }
    if (lost) console.warn(`The range style "${id}" gave ${lost} cells no height; the plain land is used there.`);
    mark('cut');
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
      const e = i < w - 1 ? k + 1 : k, wst = i > 0 ? k - 1 : k, sth = j < h - 1 ? k + w : k, nth = j > 0 ? k - w : k;
      const dx = (H[e] - H[wst]) / ((e - wst) * cell), dz = (H[sth] - H[nth]) / ((sth - nth) / w * cell), inv = 1 / Math.sqrt(dx * dx + dz * dz + 1);
      normal[3 * k] = -dx * inv; normal[3 * k + 1] = inv; normal[3 * k + 2] = -dz * inv;
      pxA[4 * k] = byte(0.5 - 0.5 * dx * inv); pxA[4 * k + 1] = byte(0.5 - 0.5 * dz * inv);
    }
    mark('slopes');
    const round = blur(H, w, h, LAND.hollow.reach);
    for (let k = 0; k < n; k++) open[k] = 1 - LAND.hollow.most * smooth(0, LAND.hollow.depth * tallness(), round[k] - H[k]);
    bakeShade();                                                       // (which also sends the picture again)
    mark('light');
    land.version++;
    took.total = Math.round(performance.now() - s0); ms.style = took;
    return { ms: took };
  }

  // the heights in map units carried over to the curve proj.js's lift now has (the water's first: water.relift): the
  // shores' levels as the water's were, and the rest worked out again from the metres they came from. setStyle then
  // makes the land on them
  function relift(was) {
    const t1 = performance.now();
    for (let k = 0; k < n; k++) shore.level[k] = Math.fround(lift(was(shore.level[k])));
    liftBase(); liftCap(); liftRoads();
    ms.relift = Math.round(performance.now() - t1);
  }

  ms.total = Math.round(performance.now() - t0);
  const land = { G, guide, base, mtn, relief, landMask, inWA, cover, H, normal, shade, setStyle, bakeShade, relift, heightAt: (x, z) => at(H, G, x, z), version: 0,
    texA, texB, ctx, roads, road, shore, cap, ms };
  return land;
}
