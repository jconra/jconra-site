// THE WATER: which parts of the map are sea, lake or river, how high each water stands, how deep it is, which way it
// runs, and the picture of all that which the ground's shader reads. It is worked out on F, a grid finer than the
// ground's (a quarter km a texel at the normal tier), from wa/data's shapes and the guide heights, in four steps.
//
// 1. SHARES. For every texel, the share of it under the sea (whatever no land polygon covers), under the lakes,
//    and under the rivers: the wide rivers' true shapes, and every river's centreline drawn at least a stylised
//    width (WATER.width), so that even a small river shows. A texel is water where the shares come to half or more,
//    and is the sea if the sea has half of it (where a river or a lake runs into the sea, the sea wins), else
//    whichever covers most of it, a lake before a river.
// 2. SHORES. The distance to the shore comes from the same shares (fields.js, signedDistance), so the shoreline the
//    shader draws runs where the real one does and not round the texels' corners.
// 3. LEVELS. The sea is 0. A river's level is read off the guide along its centreline, taking the lowest ground
//    near each point (WATER.low), lifted, and then never allowed to rise on the way down: so the pools behind the
//    dams come out flat, with a step at each dam, as the real river has them. A lake stands at the low end of the
//    guide inside it; a river running through a lake takes the lake's level there, and the lake is never above the
//    river coming in. A river meets the water it runs into at that water's level, easing down to it over its last
//    stretch (parents are worked out before their tributaries). Every river texel then takes the level of the
//    nearest point of a centreline, every lake texel its lake's, and every LAND texel the level of its nearest water
//    (the land is shaped to that: land.js).
// 4. DEPTH AND FLOW. The sea's depth is the guide's own sea floor, kept shallow beside every shore; lakes and rivers
//    deepen with distance from their banks. Rivers run along their centrelines, the big ones faster; lakes and the
//    sea are still.
//
//   buildWater(data, { factor }) -> water        (data: data.js's loadData(); factor: F's texels to a cell of G: 2, or 1 on potato)
//   water.F: { w, h, cell }   the grid everything below is on (proj.js)
//   water.kind:  Uint8Array, 0 land, 1 sea, 2 lake, 3 river (KIND names them)
//   water.sdf:   Float32Array, km to the nearest shore: + on land, - on water
//   water.level: Float32Array, the map height of the water at the texel, or on land of the water nearest to it
//   water.depth: Float32Array, metres; 0 on land
//   water.flow:  Float32Array, two a texel: the way the water runs (x east, z south) times how strongly (0..1); 0 on still water
//   water.near:  Int32Array, the nearest water texel's index (a water texel's own): kind[near[k]] is the kind of water a place on land is nearest to
//   water.lakeOf: Uint16Array, which lake a lake texel is (a lake's id; 0 anywhere else)
//   water.lakes: [{ id, name, kind: 'lake' | 'reservoir', area, c: [x, z], out, level }]    (id: its place in the list + 1)
//   water.rivers: [{ name, rank, into, pts: [[x, z], ...] every quarter km from the source to the mouth,
//                    level: Float32Array, one a point, never rising downstream,
//                    parent: the river it runs into (its place in this list, or -1), joins: which of the parent's points it meets,
//                    mouth: 'sea' | 'lake' | 'river' | 'open' (it runs off the map, or into nothing we have) }]
//   water.tex: THREE.DataTexture on F (RGBA bytes, read between texels, clamped at the edges, no smaller copies), row 0 the north edge:
//     R = 0.5 + sdf / 6 (km, kept within 3 km either way), G = sqrt(depth / 400), B and A = 0.5 + 0.5 x flow's x and z (128 is still)
//   water.sdfAt(x, z): the shore distance at a place (km), blended from the four texels round it: under 0 is water
//   water.kindAt(x, z), water.levelAt(x, z): the kind and level there. Of the four texels round the place, the one
//     deepest in the water (or, on land, nearest it) answers: levels step from one water to the next, so they are never
//     blended. water.answering(x, z) is that texel's index
//   water.ms: how long each part took (ms);   water.odd: [what did not fit, in words: a river that never reaches its parent, ...]
import * as THREE from 'three';
import { G, X0, Z0, gridTimes, lift } from './proj.js';
import { clamp, lerp, smooth, coverPolygons, stampPolygons, resample, nearLines, signedDistance, at } from './fields.js';

export const KIND = { land: 0, sea: 1, lake: 2, river: 3 };
export const WATER = {
  width: { 1: 1.8, 2: 0.9, 3: 0.55 },                  // (km) the least width a river is drawn, by rank: the Columbia and the Snake; the big tributaries; the rest
  step: 0.25,                                          // (km) between the points a river's line is cut into
  low: 0.75,                                           // (km) a river's height at a point is the LOWEST guide cell within this: a half-km cell in a canyon averages the walls in, and the river is at the bottom
  lakeLow: 0.1,                                        // a lake stands at the height a tenth of the guide inside it lies below (its low end: the cells along its shore have the banks averaged in)
  ease: 4,                                             // (km) a river that comes in above the water it joins eases down to it over this last stretch
  join: 3,                                             // (km) a river meets its parent if its end is this near the parent's line
  flow: { 1: 1, 2: 0.7, 3: 0.45 },                     // how strongly each rank runs
  sea: { shelf: 25, shallows: 8, steep: 400 },         // (m) the sea is never shallower than `shelf` m a km from shore (up to `shallows`) and never deeper than `steep` m a km: every coast keeps its shallows
  lake: { slope: 60, deep: 150 },                      // (m a km from shore; m at most)
  river: { slope: 10, deep: 12 },
  sdfSpan: 3, depthFull: 400,                          // the picture's packing: the shore distance kept (km either way), the depth that reads 1 (m)
};

// the lowest guide cell within WATER.low of a place (metres; a river is never below the sea)
function lowest(guide, x, z) {
  const r = WATER.low, c = G.cell;
  const i0 = Math.max(0, Math.ceil((x - r - X0) / c - 0.5)), i1 = Math.min(G.w - 1, Math.floor((x + r - X0) / c - 0.5));
  const j0 = Math.max(0, Math.ceil((z - r - Z0) / c - 0.5)), j1 = Math.min(G.h - 1, Math.floor((z + r - Z0) / c - 0.5));
  let m = Infinity;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = X0 + (i + 0.5) * c - x, dz = Z0 + (j + 0.5) * c - z;
    if (dx * dx + dz * dz <= r * r && guide[j * G.w + i] < m) m = guide[j * G.w + i];
  }
  return Math.max(0, m === Infinity ? at(guide, G, x, z) : m);
}

export function buildWater(data, { factor = 2 } = {}) {
  const F = gridTimes(factor), { w, h, cell } = F, n = w * h, guide = data.rasters.guide, ms = {}, odd = [];
  const t0 = performance.now(); let t = t0;
  const lap = (name) => { const now = performance.now(); ms[name] = Math.round(now - t); t = now; };
  const texel = (x, z) => clamp(Math.floor((z - Z0) / cell), 0, h - 1) * w + clamp(Math.floor((x - X0) / cell), 0, w - 1);

  // ── 1. shares ──
  const sea = coverPolygons(F, [...data.land.wa, ...Object.values(data.land.neighbours).flat()]);
  for (let k = 0; k < n; k++) sea[k] = 1 - sea[k];
  const lakes = data.water.lakes.map((l, i) => ({ id: i + 1, name: l.name, kind: l.kind, area: l.area, c: l.c, out: !!l.out, level: 0 }));
  const lakeShare = coverPolygons(F, data.water.lakes.flatMap((l) => l.poly)), lakeOf = new Uint16Array(n);   // lakeOf: which lake a texel's centre is in
  data.water.lakes.forEach((l, i) => { if (!stampPolygons(lakeOf, F, l.poly, i + 1)) lakeOf[texel(l.c[0], l.c[1])] = i + 1; });   // (a lake too small to hold a texel's centre still has one texel)
  const areaShare = coverPolygons(F, data.water.riverAreas.flatMap((a) => a.poly));
  lap('shapes');

  // the rivers' lines as points a quarter km apart, all in one list: the lesser ranks first, so that where two rivers
  // share a texel the greater one has it
  const rivers = data.water.rivers.map((r) => ({ name: r.name, rank: r.rank, into: r.into || null, pts: resample(r.line, WATER.step), level: null, parent: -1, joins: -1, mouth: 'open', first: 0 }));
  const order = rivers.map((r, i) => i).sort((a, b) => rivers[b].rank - rivers[a].rank || a - b), N = rivers.reduce((sum, r) => sum + r.pts.length, 0);
  const px = new Float32Array(N), pz = new Float32Array(N), pRiver = new Int32Array(N), pHalf = new Float32Array(N), pLevel = new Float32Array(N), pFlow = new Float32Array(2 * N);
  { let p = 0; for (const i of order) { const r = rivers[i]; r.first = p; for (const q of r.pts) { px[p] = q[0]; pz[p] = q[1]; pHalf[p] = WATER.width[r.rank] / 2; pRiver[p++] = i; } } }
  const widest = Math.max(...Object.values(WATER.width)) / 2, line = nearLines(F, px, pz, pRiver, widest + cell, factor), along = line.at;   // along: for every texel, where on the lines is nearest (far from them, found on G: near enough)
  lap('lines');

  // the shares put together, and each texel's kind
  const kind = new Uint8Array(n), cover = line.d;                       // (the distance to the lines is used here and then written over with the water's whole share)
  for (let k = 0; k < n; k++) {
    const s = sea[k], lk = lakeShare[k], ar = areaShare[k];
    let drawn = 0, c = s + lk + ar;
    if (cover[k] < widest + cell) drawn = clamp(0.5 + (pHalf[Math.floor(along[k])] - cover[k]) / cell, 0, 1);   // (a texel half a texel inside the drawn line's edge is wholly under it)
    c = c > 1 ? 1 : c; if (drawn > c) c = drawn;
    cover[k] = c;
    if (c >= 0.5) { const rv = ar > drawn ? ar : drawn; kind[k] = s >= 0.5 || (s > lk && s > rv) ? KIND.sea : lk >= rv ? KIND.lake : KIND.river; }
  }
  // a texel with a little water in it and no water texel beside it (a pond, a thread of a side channel) is dry land:
  // left in, it would pull the shore distance down to nothing round itself
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    if (kind[k] || cover[k] === 0) continue;
    let wet = false;
    for (let y = Math.max(0, j - 1); y <= Math.min(h - 1, j + 1) && !wet; y++) for (let x = Math.max(0, i - 1); x <= Math.min(w - 1, i + 1); x++) if (kind[y * w + x]) { wet = true; break; }
    if (!wet) cover[k] = 0;
  }
  // which lake a lake texel is: the one its centre is in, else (its centre just outside) a neighbour's, else the nearest lake's
  const lakeAt = (k) => {
    if (lakeOf[k]) return lakeOf[k];
    const i = k % w, j = (k - i) / w;
    for (let r = 1; r <= 2; r++) for (let y = Math.max(0, j - r); y <= Math.min(h - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(w - 1, i + r); x++) if (lakeOf[y * w + x]) return lakeOf[y * w + x];
    const x = X0 + (i + 0.5) * cell, z = Z0 + (j + 0.5) * cell; let best = 0, far = Infinity;
    for (const l of lakes) { const d = Math.hypot(l.c[0] - x, l.c[1] - z); if (d < far) { far = d; best = l.id; } }
    return best;
  };
  for (let k = 0; k < n; k++) if (kind[k] === KIND.lake && !lakeOf[k]) lakeOf[k] = lakeAt(k);
  lap('kinds');

  // ── 2. shores ──
  const shore = signedDistance(cover, w, h), sdf = shore.sdf, near = shore.nearIn;
  for (let k = 0; k < n; k++) sdf[k] *= cell;
  // the nearest water texel to each land texel: a texel with a little water in it has a water texel beside it (the
  // one with most water answers); a dry one asks the nearest texel that has any water at all
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    if (kind[k] || cover[k] === 0) continue;
    let best = -1;
    for (let y = Math.max(0, j - 1); y <= Math.min(h - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(w - 1, i + 1); x++) { const q = y * w + x; if (kind[q] && (best < 0 || cover[q] > cover[best])) best = q; }
    near[k] = best;
  }
  for (let k = 0; k < n; k++) if (!kind[k] && cover[k] === 0 && near[k] >= 0) near[k] = near[near[k]];
  lap('shores');

  // ── 3. levels ──
  // each lake's own level: the low end of the guide inside it
  { const count = new Int32Array(lakes.length + 2);
    for (let k = 0; k < n; k++) if (lakeOf[k]) count[lakeOf[k] + 1]++;
    for (let i = 1; i < count.length; i++) count[i] += count[i - 1];    // count[id]: where lake id's values start
    const vals = new Float32Array(count[lakes.length + 1]), fill = count.slice();
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) if (lakeOf[k]) vals[fill[lakeOf[k]]++] = guide[Math.floor(j / factor) * G.w + Math.floor(i / factor)];
    for (const l of lakes) { const v = vals.subarray(count[l.id], count[l.id + 1]).sort(); l.level = lift(Math.max(0, v[Math.floor(WATER.lakeLow * (v.length - 1))])); } }

  // which river each runs into: the one of that name whose line passes nearest its end
  const ends = (i) => rivers[i].pts[rivers[i].pts.length - 1];
  const nearestOn = (j, q) => { let best = -1, far = Infinity; rivers[j].pts.forEach((p, m) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < far) { far = d; best = m; } }); return [best, far]; };
  rivers.forEach((r, i) => {
    if (!r.into) return;
    let far = Infinity;
    rivers.forEach((o, j) => { if (j === i || o.name !== r.into) return; const [m, d] = nearestOn(j, ends(i)); if (d < far) { far = d; r.parent = j; r.joins = m; } });
    if (r.parent >= 0 && far > WATER.join) { odd.push(`${r.name} ends ${far.toFixed(1)} km from ${r.into}, which it is said to run into`); r.parent = r.joins = -1; }
  });

  // one river's levels, from its source down. where: for each point 0 the river itself, else the lake it is in
  const fixed = new Uint8Array(lakes.length + 1);                      // the lakes a river has already run through: their levels are settled
  function settle(i) {
    const r = rivers[i], pts = r.pts, M = pts.length, lvl = r.level = new Float32Array(M), where = new Uint16Array(M), mine = [];
    let end = M;                                                        // the first point out in the sea
    for (let p = 0; p < M; p++) { const k = texel(pts[p][0], pts[p][1]); if (sea[k] >= 0.5) { end = p; break; } if (lakeShare[k] >= 0.5) where[p] = lakeAt(k); }
    // the points above `upTo` lifted to at least `to` (the river cannot run uphill to it); a lake this river was the first through is lifted with them
    const raise = (upTo, to) => { for (let q = 0; q < upTo; q++) if (lvl[q] < to && (!where[q] || mine.includes(where[q]))) { lvl[q] = to; if (where[q]) lakes[where[q] - 1].level = to; } };
    let m = Infinity;
    for (let p = 0; p < end; p++) {
      const id = where[p];
      if (id) {
        const lake = lakes[id - 1];
        if (!fixed[id]) { fixed[id] = 1; mine.push(id); if (m < lake.level) lake.level = m; }       // (never above the river coming in)
        else if (lake.level > m) raise(p, lake.level);
        m = lake.level;
      } else m = Math.min(m, lift(lowest(guide, pts[p][0], pts[p][1])));
      lvl[p] = m;
    }
    // the water it runs into, and that water's level there
    let to = null, mouth = end;                                        // mouth: the first point that is in that water
    if (end < M) { to = 0; r.mouth = 'sea'; }
    else if (where[M - 1]) r.mouth = 'lake';
    else if (r.parent >= 0) { to = rivers[r.parent].level[r.joins]; mouth = M - 1; r.mouth = 'river'; }
    if (to !== null && mouth > 0) {
      if (lvl[mouth - 1] < to) raise(mouth, to);
      for (let p = Math.min(mouth, M - 1); p >= 0 && !where[p]; p--) {   // easing down to it (a lake on the way stays flat, and ends the easing)
        const s = smooth(0, WATER.ease, (mouth - p) * WATER.step); if (s >= 1) break;
        lvl[p] = to + (lvl[p] - to) * s;
      }
    }
    for (let p = 0; p < M; p++) {
      const g = r.first + p, a = Math.max(0, p - 2), b = Math.min(M - 1, p + 2), dx = pts[b][0] - pts[a][0], dz = pts[b][1] - pts[a][1], len = Math.hypot(dx, dz);
      const run = p >= end || where[p] || !len ? 0 : WATER.flow[r.rank] / len;   // (still in a lake and out at sea)
      pLevel[g] = lvl[p]; pFlow[2 * g] = dx * run; pFlow[2 * g + 1] = dz * run;
    }
  }
  { const done = new Uint8Array(rivers.length), go = (i) => { if (done[i]) return; done[i] = 1; if (rivers[i].parent >= 0) go(rivers[i].parent); settle(i); };
    for (const i of rivers.map((r, k) => k).sort((a, b) => rivers[a].rank - rivers[b].rank || a - b)) go(i); }

  // every texel's level: its own water's, or on land its nearest water's
  const level = new Float32Array(n), depth = new Float32Array(n), flow = new Float32Array(2 * n);
  for (let k = 0; k < n; k++) {
    if (kind[k] === KIND.lake) level[k] = lakes[lakeOf[k] - 1].level;
    else if (kind[k] === KIND.river) {
      const a = along[k], p = Math.floor(a), f = a - p;
      if (a < 0) level[k] = lift(Math.max(0, guide[Math.floor(Math.floor(k / w) / factor) * G.w + Math.floor((k % w) / factor)]));   // (river shapes and no lines at all)
      else { level[k] = f > 0 ? lerp(pLevel[p], pLevel[p + 1], f) : pLevel[p]; const q = f > 0.5 ? p + 1 : p; flow[2 * k] = pFlow[2 * q]; flow[2 * k + 1] = pFlow[2 * q + 1]; }
    }
  }
  for (let k = 0; k < n; k++) if (!kind[k] && near[k] >= 0) level[k] = level[near[k]];
  lap('levels');

  // ── 4. depth, and the picture ──
  const px4 = new Uint8Array(4 * n).fill(128), byte = (v) => Math.round(clamp(v, 0, 1) * 255), span = 2 * WATER.sdfSpan;   // (128: no flow)
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    px4[4 * k] = byte(0.5 + sdf[k] / span); px4[4 * k + 1] = 0;
    if (!kind[k]) continue;
    const d = -sdf[k];                                                 // km out from the shore
    if (kind[k] === KIND.sea) depth[k] = clamp(-at(guide, G, X0 + (i + 0.5) * cell, Z0 + (j + 0.5) * cell), Math.min(WATER.sea.shallows, WATER.sea.shelf * d), WATER.sea.steep * d);
    else if (kind[k] === KIND.lake) depth[k] = Math.min(WATER.lake.deep, WATER.lake.slope * d);
    else { depth[k] = Math.min(WATER.river.deep, WATER.river.slope * d); px4[4 * k + 2] = byte(0.5 + 0.5 * flow[2 * k]); px4[4 * k + 3] = byte(0.5 + 0.5 * flow[2 * k + 1]); }
    px4[4 * k + 1] = byte(Math.sqrt(depth[k] / WATER.depthFull));
  }
  const tex = new THREE.DataTexture(px4, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  lap('picture');
  ms.total = Math.round(performance.now() - t0);

  // of the four texels round a place, the one deepest in the water (or nearest it)
  const answering = (x, z) => {
    const fi = clamp((x - X0) / cell - 0.5, 0, w - 1), fj = clamp((z - Z0) / cell - 0.5, 0, h - 1), i = Math.min(w - 2, Math.floor(fi)), j = Math.min(h - 2, Math.floor(fj)), u = fi - i, v = fj - j;
    let best = -1;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const k = (j + b) * w + i + a; if ((a ? u : 1 - u) * (b ? v : 1 - v) > 1e-6 && (best < 0 || sdf[k] < sdf[best])) best = k; }
    return best;
  };
  const sdfAt = (x, z) => at(sdf, F, x, z);
  const kindAt = (x, z) => (sdfAt(x, z) < 0 ? kind[answering(x, z)] : KIND.land);
  const levelAt = (x, z) => level[answering(x, z)];
  for (const r of rivers) delete r.first;
  return { F, kind, sdf, level, depth, flow, near, lakeOf, lakes, rivers, tex, sdfAt, kindAt, levelAt, answering, ms, odd };
}
