// THE TREES: small pines standing for Washington's forests, as a board game draws a wood: one little tree for a
// patch of forest, packed where the forest is thick, thinning at its edges, a few scattered where it is patchy. The
// tree is the site's own 'stars' low-poly pine (/src/objects/lowTrees/stars.js, the one Jacob chose in the Foliage
// Lab), drawn in bulk: every tree is one instance, with its own size, turn and colour.
//
// WHERE THEY STAND. Every cell of a grid PLACE.pitch km apart may hold one tree, nudged off its grid point. It is
// kept with a chance that follows the land cover's forest share (all of it where the forest is thick, fewer toward
// its edge), fewer on the dry east, where the pines stand wide apart. None on water or its bank, on a highway, in a
// town, on a cliff, on snow or ice, or above the tree line: under the storybook style that is where its paint turns
// to meadow, rock and snow (its own picture says where each peak's bands begin, read here as its shader reads it),
// under the others the default paint's snow line less its meadow. Each stands on the ground as it is drawn
// (mesh.heightAt), and they are all placed again when the land changes (a new style).
//
// WHAT IT COSTS, WHATEVER THE CAMERA DOES. The trees are kept in square tiles (TREES.tile: tens of km), each tile two
// InstancedMeshes (the leaves and the trunks) made the first time it has trees to show. Every tree has a rank
// (0..1, by a seed: dropping the highest ranks thins a wood at random, in natural clumps and gaps; an ordered
// pattern was tried and left the thinned woods standing in rows). Near the camera every
// tree shows; further off only those whose rank is under (keep / distance) ^ fall, and those a little bigger, so the
// far forest is fewer, broader trees, and further still the ground's own painted forest carries it alone. Each frame
// `keep` is worked out so that the trees in the tiles in sight add up to the tier's BUDGET of triangles; a tile
// draws only the trees under its rank at its nearest point (they are sorted by rank), and tiles out of sight none.
//
// NOTHING POPS. A tree's size comes from its distance in the vertex shader, so as the camera moves a tree crossing
// its rank's line grows up out of the ground (rising from below it as it scales from nothing), and one leaving
// shrinks and sinks back down. The same growth plays, each tree a little after or before its neighbours, when the
// trees first appear, when the Trees switch is turned, and when the map's cut takes the trees beyond Washington away.
//
// COLOUR. The wet west's firs, cedars and hemlocks dark and blue-green, the dry east's ponderosa lighter and warmer
// (and broader); stands a few km across a shade lighter or darker than their neighbours, some patches of lighter
// young growth, each tree lighter or darker on its own, now and then a yellow-green one; and darker where a hill's
// shadow falls (the land's baked shade). All by a seed, so every visitor sees the same forest.
//
// They sway a little in the shared wind (/src/objects/wind.js, at the map's km scale: ground.js sets it).
//
//   makeTrees(app) -> trees
//     app: { renderer, scene, camera, tier, data, land, mesh, onFrame, style, cut } (main.js)
//   trees.group: the THREE.Group of every tile's meshes (in the scene)
//   trees.on: whether the trees are switched on;   trees.setOn(on): switched on or off (they grow or sink away)
//   trees.setCut(on): the trees beyond Washington's line go (the map cut at the state's line: cut.js) or come back
//   trees.count, trees.tris: how many trees, and triangles, the last frame drew;   trees.placed: how many there are
//   trees.ms: how long the last placing took (ms);   TREES: every number of the look and the cost
import * as THREE from 'three';
import { makeLowPine, lowPineTris, PINE_DEFAULTS } from '../../src/objects/lowTrees/stars.js';
import { swayMaterial } from '../../src/objects/wind.js';
import { G, X0, X1, Z0, Z1, unlift } from './proj.js';
import { clamp, lerp, smooth, noise } from './fields.js';
import { crestAt } from './paint.js';
import { RANGE_PAINT } from './ground.js';

// every number that shapes the trees
export const TREES = {
  seed: 5,                                             // a different seed is a different (equally good) forest
  // the tree itself: the Foliage Lab's 'stars' pine at its defaults, except its sprig picture's cut-out teeth, a few
  // pixels on a map and a sparkle at a distance (and on a WebGL1 machine no picture at all: it gets no smaller copies there)
  pine: { teeth: 0 },
  potatoPine: { tiers: 4, sides: 6, sidesTop: 4, spread: 0.27, trunkSides: 3, grain: 0, teeth: 0 },   // the lowest tier's own tree: 4 stars, a little broader (46 triangles), so more trees for the same triangles
  // what each tier may draw (triangles), and its grid (km between the cells that may each hold a tree)
  budget: { potato: 400000, normal: 1500000, gaming: 3000000 },
  pitch: { potato: 0.55, normal: 0.5, gaming: 0.42 },
  sway: { potato: 0, normal: 0.35, gaming: 0.35 },     // how much they sway in the wind (0 still; the lawn's blades are 1)
  place: {
    jitter: 0.42,                                      // how far a tree stands off its grid point (a share of the pitch, each way)
    forest: [0.06, 0.7],                               // the land cover's forest share at which a cell begins to hold trees, and at which it always does
    dry: 0.5,                                          // on the dry east only this share of them: the ponderosa stand wide apart
    water: 0.35,                                       // (km) none nearer the water than this
    road: 0.5,                                         // (km) nor a highway
    town: 0.25,                                        // nor where a town covers this share of a cell
    snow: 0.3, bare: 0.45,                             // nor on snow and ice, or bare rock, covering this share
    cliff: 0.4,                                        // nor on ground this steep (0 level, 1 sheer: the ground shows bare earth from 0.4)
    line: 80,                                          // (m) and they stop this far under where the paint's meadow begins (the tree line)
  },
  size: {
    height: [0.65, 1.35],                              // (map units) the shortest and the tallest tree
    west: [1.05, 1.05],                                // on the wet west: taller and slimmer (height, width) ...
    east: [0.92, 1.4],                                  // ... on the dry east shorter and broader, as ponderosa
    sink: 0.04,                                        // (a share of the height) stood this far into the ground, so none floats on a slope
  },
  colour: {
    west: '#24763f', east: '#8aa64a',                  // the colour of a tree's sunlit tips: dark blue-green firs west, warm olive pines east (the pine's own colours are tinted so its tips are this; its insides stay darker)
    young: '#b4d35c',                                  // lighter young growth, and the odd yellow-green tree
    bright: 1.15,                                      // all of them this much lighter
    plain: 0.62,                                       // and this much darker again on a tree without the sprig picture (the lowest tier, WebGL1), which darkens the leaves about so much
    under: '#0a1a0e',                                  // the light every leaf has of its own, so the undersides are dark green, not black (the lab's olive glow, made darker and greener: on a map it is never tinted, and turned the trees brown)
    variety: 1,                                        // how strong all the variety below is (0: every tree the same; Jacob's word: tint them lighter and darker)
    stand: { size: 5, light: 0.32, young: 0.5, from: 0.6 },   // stands `size` km across lighter or darker by up to `light`; where a second noise passes `from`, patches of young growth (at most `young` of the way to it)
    tree: { light: 0.28, young: 0.07 },                 // each tree lighter or darker by up to `light`, and this share of them yellow-green
    shadow: 0.55,                                      // what a tree in a hill's shadow keeps of its light
    beyond: 0.55,                                      // outside Washington a tree's colour is greyed this much, as the land there is
  },
  tile: { potato: 48, normal: 32, gaming: 32 },        // (km) the tiles the trees are drawn in: bigger on the lowest tier, for fewer draws
  far: {
    fall: 3,                                           // how fast the trees thin with distance past `keep` (2: about the same number on every part of the screen; 3: the budget spent more on the near forest, which then reads full)
    band: 0.25,                                        // a tree grows over this share of its rank's line: the larger, the slower it comes in
    big: [1.8, 0.3],                                    // thinned trees are bigger, up to this much, by (1 / the share kept) to this power
    px: 4,                                             // (CSS px) a tree shorter than this on screen is not drawn (it grows in from here to 1.6 times it)
    ease: 0.35,                                        // (s) how quickly the share kept follows the camera
    trunk: 70,                                         // (km) trunks are drawn only for tiles nearer than this (from further off they are under a pixel)
  },
  grow: { time: 0.8, stagger: 1, sink: 0.6 },          // (s) how long trees take to grow in when switched on (or go when off or cut away); how much each is staggered (1: each takes half of it); how far a growing tree starts under the ground (a share of its height)
};

const H22 = 22;                                        // (m) the pine's own height, as built: everything is scaled from it

// a whole-number spot and a seed scrambled into 0..1 (the same on every machine)
const hash = (a, b, s) => {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul((s + TREES.seed) | 0, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const STRIDE = 12;                                     // a tree's numbers: x, y, z, rank, beyond Washington (0/1), its own seed, height, width, turn, r, g, b

// THE SHADER'S PART (the leaves' and the trunks' alike): each tree's size from its distance and rank, its growth
// when switched on, off or cut, and its rise out of the ground as it grows
const GROW_GLSL = /* glsl */`
  attribute vec3 aTree;                                // rank, beyond Washington, its own seed
  uniform vec4 uTreeKeep;                              // keep (km), fall, CSS px a map unit makes at 1 km, least px
  uniform vec4 uTreeFar;                               // band, biggest, its power, -
  uniform vec4 uTreeGrow;                              // shown 0..1, cut 0..1, stagger, sink
`;
const GROW_MAIN = /* glsl */`
  #include <begin_vertex>
  {
    vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float d = max(distance(cameraPosition, base), 1e-3);
    float kept = min(1.0, pow(uTreeKeep.x / d, uTreeKeep.y));
    float big = min(uTreeFar.y, pow(1.0 / max(kept, 1e-4), uTreeFar.z));
    float px = length(instanceMatrix[1].xyz) * ${H22.toFixed(1)} * big * uTreeKeep.z / d;
    float g = clamp((kept - aTree.x) / (uTreeFar.x * kept + 1e-4), 0.0, 1.0) * smoothstep(uTreeKeep.w, 1.6 * uTreeKeep.w, px);
    float st = uTreeGrow.z, own = aTree.z * st;
    g *= clamp((uTreeGrow.x * (1.0 + st) - own), 0.0, 1.0);
    g *= 1.0 - aTree.y * clamp((uTreeGrow.y * (1.0 + st) - own), 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g);
    transformed *= g * big;
    transformed.y -= (1.0 - g) * uTreeGrow.w * ${H22.toFixed(1)};
  }
`;

export function makeTrees(app) {
  const { renderer, scene, camera, tier, data, land, mesh } = app, T = TREES;
  const gl2 = renderer.capabilities.isWebGL2, potato = tier === 'potato';
  const pineOpts = potato ? T.potatoPine : gl2 ? T.pine : { ...T.pine, grain: 0 };
  const root = makeLowPine(pineOpts), leavesSrc = root.getObjectByName('leaves'), trunkSrc = root.getObjectByName('trunk');
  const perTree = lowPineTris(pineOpts), trunkTris = trunkSrc.geometry.attributes.position.count / 3, leafTris = perTree - trunkTris;
  const budget = Math.floor((T.budget[tier] || T.budget.normal) / perTree), pitch = T.pitch[tier] || T.pitch.normal, sway = T.sway[tier] ?? 0.35, TILE = T.tile[tier] || T.tile.normal;

  const uniforms = { uTreeKeep: { value: new THREE.Vector4(100, T.far.fall, 1000, T.far.px) }, uTreeFar: { value: new THREE.Vector4(T.far.band, T.far.big[0], T.far.big[1], 0) },
    uTreeGrow: { value: new THREE.Vector4(0, 0, T.grow.stagger, T.grow.sink) } };
  const patch = (mat, key) => {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = GROW_GLSL + sh.vertexShader.replace('#include <begin_vertex>', GROW_MAIN);
    };
    mat.customProgramCacheKey = () => 'wa-trees-' + key;
    if (sway > 0) swayMaterial(mat, H22, sway, '-wa-trees');
    return mat;
  };
  leavesSrc.material.emissive.set(T.colour.under);
  const leafMat = patch(leavesSrc.material, 'leaves'), barkMat = patch(trunkSrc.material, 'bark');

  const group = new THREE.Group(); group.name = 'trees'; scene.add(group);
  const trees = { group, on: true, cut: false, count: 0, tris: 0, placed: 0, ms: 0, setOn, setCut };
  const nx = Math.ceil((X1 - X0) / TILE), nz = Math.ceil((Z1 - Z0) / TILE);
  let tiles = [], placedFor = -1;

  // ── the tree line, by the style that is on ──
  const lineAt = () => {
    const style = app.style, paint = style && style.paint, own = paint && paint.map && paint.map.data, k = paint && paint.uniforms && paint.uniforms.kLine;
    if (own && k) {                                    // storybook: each peak's bands, as its shader works them out (the edge's wave of a few tens of m is the margin's)
      const [kx, , kz, kw] = k.value.toArray();
      const read = (o, x, z) => {                      // its picture read between cell centres, as the shader does ('linear')
        const fi = clamp((x - X0) / G.cell - 0.5, 0, G.w - 1.001), fj = clamp((z - Z0) / G.cell - 0.5, 0, G.h - 1.001), i = fi | 0, j = fj | 0, a = fi - i, b = fj - j, c = 4 * (j * G.w + i) + o, r = 4 * G.w;
        return ((own[c] * (1 - a) + own[c + 4] * a) * (1 - b) + (own[c + r] * (1 - a) + own[c + r + 4] * a) * b) / 255;
      };
      return (x, z) => {
        const line = read(0, x, z) * 4800, lobe = read(1, x, z), rise = read(2, x, z) * 4000, soft = 25 + 0.03 * rise;
        return line - kx * rise * Math.sqrt(lobe) - (kz + kw) * rise - 1.5 * soft;
      };
    }
    const u = (paint && paint.uniforms && paint.uniforms.kSnowLine ? paint.uniforms : RANGE_PAINT.uniforms), s = u.kSnowLine.value, deep = u.kMeadowDeep ? u.kMeadowDeep.value : 420;
    return (x, z, wet) => lerp(s.x, s.y, wet) - deep - 0.5 * s.w;   // (the default paint: the snow line on the dry east and the wet west, less the meadow under it and the noise's swing)
  };

  // ── placing: every tree's numbers, in its tile, sorted by rank ──
  const crest = crestAt(data), C = T.colour, P = T.place, tip = new THREE.Color(PINE_DEFAULTS.tip);
  const tint = (hex) => { const c = new THREE.Color(hex); return c.setRGB(c.r / tip.r, c.g / tip.g, c.b / tip.b); };   // (the multiplier that turns the pine's own tips into this colour, in three's working colours)
  const west = tint(C.west), east = tint(C.east), young = tint(C.young), col = new THREE.Color();
  function place() {
    const t0 = performance.now(), cover = land.cover, line = lineAt(), lists = Array.from({ length: nx * nz }, () => []);
    const n = Math.floor((X1 - X0) / pitch), m = Math.floor((Z1 - Z0) / pitch), V = C.variety;
    let placed = 0;
    for (let cj = 0; cj < m; cj++) {
      const zc = Z0 + (cj + 0.5) * pitch, ridge = crest(zc);
      for (let ci = 0; ci < n; ci++) {
        const x = X0 + (ci + 0.5 + P.jitter * (2 * hash(ci, cj, 1) - 1)) * pitch, z = zc + P.jitter * (2 * hash(ci, cj, 2) - 1) * pitch;
        const i = clamp(Math.round((x - X0) / G.cell - 0.5), 0, G.w - 1), j = clamp(Math.round((z - Z0) / G.cell - 0.5), 0, G.h - 1), k = j * G.w + i;
        const wet = 1 - smooth(-10, 30, x - ridge), chance = smooth(P.forest[0], P.forest[1], cover.tree[k]) * lerp(P.dry, 1, wet);
        if (hash(ci, cj, 3) >= chance) continue;
        if (land.shore.d[k] < P.water || land.road.d[k] < P.road || cover.built[k] > P.town || cover.snow[k] > P.snow || cover.bare[k] > P.bare) continue;
        if (1 - land.normal[3 * k + 1] > P.cliff) continue;
        const y = mesh.heightAt(x, z);
        if (land.mtn[k] > 0.02 && unlift(y) > line(x, z, wet) - P.line) continue;
        // its size and shape: taller and slimmer west, shorter and broader east
        const h = lerp(T.size.height[0], T.size.height[1], hash(ci, cj, 4)), sh = lerp(T.size.east[0], T.size.west[0], wet), sw = lerp(T.size.east[1], T.size.west[1], wet);
        // its colour: west or east; the stand it is in; young growth in patches; its own; the hill's shadow
        const stand = noise.fbm(x / C.stand.size, z / C.stand.size, 2, T.seed + 31), patchy = smooth(C.stand.from, 1, noise.value(x / (1.6 * C.stand.size), z / (1.6 * C.stand.size), T.seed + 47));
        const own = hash(ci, cj, 5), odd = hash(ci, cj, 6) < C.tree.young * V;
        col.copy(east).lerp(west, wet).lerp(young, V * Math.max(C.stand.young * patchy, odd ? 0.55 : 0));
        col.multiplyScalar(C.bright * (pineOpts.grain === 0 ? C.plain : 1) * (1 + V * (C.stand.light * (2 * stand - 1) + C.tree.light * (2 * own - 1))) * lerp(C.shadow, 1, land.shade[k]));
        const tx = clamp(Math.floor((x - X0) / TILE), 0, nx - 1), tz = clamp(Math.floor((z - Z0) / TILE), 0, nz - 1);
        const rank = hash(ci, cj, 7), out = land.inWA[k] < 0.5;
        if (out) { const grey = 0.3 * col.r + 0.55 * col.g + 0.15 * col.b; col.lerp(col.clone().setRGB(grey, grey, grey), C.beyond); }
        lists[tz * nx + tx].push([x, y - T.size.sink * h * sh, z, rank, out ? 1 : 0, hash(ci, cj, 8), h * sh, h * sw, hash(ci, cj, 9) * Math.PI * 2, col.r, col.g, col.b]);
        placed++;
      }
    }
    // each tile: its trees by rank, its box (for what is in sight), whether it is wholly beyond Washington
    for (const t of tiles) drop(t);
    tiles = [];
    lists.forEach((list, id) => {
      if (!list.length) return;
      list.sort((a, b) => a[3] - b[3]);
      const tx = id % nx, tz = (id / nx) | 0, d = new Float32Array(list.length * STRIDE), ranks = new Float32Array(list.length);
      let lo = Infinity, hi = -Infinity, beyond = true, tall = 0;
      list.forEach((t, q) => { d.set(t, q * STRIDE); ranks[q] = t[3]; lo = Math.min(lo, t[1]); hi = Math.max(hi, t[1]); beyond = beyond && t[4] === 1; tall = Math.max(tall, t[6]); });
      const x0 = X0 + tx * TILE, z0 = Z0 + tz * TILE, reach = tall * T.far.big[0] * 0.7;   // (a tree's crown reaches out about a third of its height: the box allows for it, grown)
      tiles.push({ d, ranks, n: list.length, beyond, tall, box: new THREE.Box3(new THREE.Vector3(x0 - reach, lo - 1, z0 - reach), new THREE.Vector3(x0 + TILE + reach, hi + tall * T.far.big[0] + 0.1, z0 + TILE + reach)), leaves: null, trunks: null, count: 0 });
    });
    trees.placed = placed; trees.ms = Math.round(performance.now() - t0); placedFor = land.version;
  }

  // a tile's two meshes, made the first time it has trees to show (the pine's own attributes shared by all of them)
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function make(t) {
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(16 * t.n), 16), colour = new THREE.InstancedBufferAttribute(new Float32Array(3 * t.n), 3), info = new THREE.InstancedBufferAttribute(new Float32Array(3 * t.n), 3);
    for (let q = 0; q < t.n; q++) {
      const o = q * STRIDE, d = t.d;
      m4.compose(v3.set(d[o], d[o + 1], d[o + 2]), q4.setFromAxisAngle(UP, d[o + 8]), s3.set(d[o + 7] / H22, d[o + 6] / H22, d[o + 7] / H22)).toArray(matrix.array, 16 * q);
      colour.array.set([d[o + 9], d[o + 10], d[o + 11]], 3 * q); info.array.set([d[o + 3], d[o + 4], d[o + 5]], 3 * q);
    }
    const part = (src, mat) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(src.geometry.attributes)) g.setAttribute(name, a);
      g.setAttribute('aTree', info);
      const im = new THREE.InstancedMesh(g, mat, t.n);
      im.instanceMatrix = matrix; im.instanceColor = colour; im.frustumCulled = false; im.count = 0; im.visible = false;
      group.add(im);
      return im;
    };
    t.leaves = part(leavesSrc, leafMat); t.trunks = part(trunkSrc, barkMat);
  }
  // (the geometry let go keeps the pine's own attributes alive for the next: three uploads them again when next drawn)
  function drop(t) { for (const im of [t.leaves, t.trunks]) if (im) { group.remove(im); im.geometry.dispose(); } }

  // ── each frame: what is in sight, the share kept that fits the budget, the growing ──
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  const upTo = (ranks, n, r) => { let a = 0, b = n; while (a < b) { const c = (a + b) >> 1; if (ranks[c] < r) a = c + 1; else b = c; } return a; };   // how many ranks are under r
  let keep = 0, shown = 0, cutT = 0;
  const kept = (dist, K) => Math.min(1, Math.pow(K / dist, T.far.fall));
  // how many of a tile's trees show at a share kept K, and whether its trunks are worth drawing
  const countAt = (t, K) => {
    const k = kept(t.dist, K), big = Math.min(T.far.big[0], Math.pow(1 / Math.max(k, 1e-4), T.far.big[1]));
    return t.tall * big * uniforms.uTreeKeep.value.z / t.dist < T.far.px ? 0 : upTo(t.ranks, t.n, k);
  };
  app.onFrame((dt) => {
    if (!app.style || !land.version) return;
    if (placedFor !== land.version) { place(); shown = 0; }   // (a new land: the trees stood on it again, and grown in afresh)
    const target = trees.on ? 1 : 0, step = dt ? dt / T.grow.time : 1;   // (a frame drawn by itself, as the probe does, shows them settled)
    shown = shown < target ? Math.min(target, shown + step) : Math.max(target, shown - step);
    cutT = trees.cut ? Math.min(1, cutT + step) : Math.max(0, cutT - step);
    group.visible = shown > 0;
    if (!group.visible) { trees.count = trees.tris = 0; return; }
    uniforms.uTreeGrow.value.x = shown; uniforms.uTreeGrow.value.y = cutT;
    uniforms.uTreeKeep.value.z = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));   // (CSS px a unit makes 1 km away)
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position, seen = [];
    for (const t of tiles) {
      t.inSight = !(trees.cut && cutT >= 1 && t.beyond) && frustum.intersectsBox(t.box);
      if (t.inSight) { t.dist = Math.max(t.box.distanceToPoint(eye), 0.5); seen.push(t); }
    }
    // the largest share kept whose trees fit the budget (halving between a near and a far keep, on a log scale)
    const total = (K) => { let s = 0; for (const t of seen) s += countAt(t, K); return s; };
    let lo = 1, hi = 4000;
    if (total(hi) <= budget) lo = hi;
    else for (let it = 0; it < 22; it++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= budget) lo = mid; else hi = mid; }
    keep = keep ? keep + (lo - keep) * Math.min(1, dt / T.far.ease) : lo;
    if (!dt) keep = lo;                                 // (a single frame drawn by itself, as the probe does: no easing)
    uniforms.uTreeKeep.value.x = keep;
    let count = 0, tris = 0;
    for (const t of tiles) {
      const c = t.inSight ? countAt(t, keep) : 0;
      if (c && !t.leaves) make(t);
      if (!t.leaves) continue;
      t.leaves.count = c; t.leaves.visible = c > 0;
      const bark = t.dist < T.far.trunk ? c : 0;
      t.trunks.count = bark; t.trunks.visible = bark > 0;
      count += c; tris += c * leafTris + bark * trunkTris;
    }
    trees.count = count; trees.tris = tris;
  });

  function setOn(on) { trees.on = !!on; }
  function setCut(on) { trees.cut = !!on; }
  return trees;
}
