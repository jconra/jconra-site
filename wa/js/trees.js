// THE TREES: small pines standing for Washington's forests, as a board game draws a wood: one little tree for a
// patch of forest, packed where the forest is thick, thinning at its edges, a few scattered where it is patchy. The
// tree is the site's own 'stars' low-poly pine (/src/objects/lowTrees/stars.js, the one Jacob chose in the Foliage
// Lab), drawn in bulk: every tree is one instance, with its own size, turn and colour.
//
// WHERE THEY STAND. Every cell of a grid TREES.pitch km apart may hold one tree, nudged off its grid point. It is
// kept with a chance that follows the land cover's forest share (all of it where the forest is thick, fewer toward
// its edge), fewer on the dry east, where the pines stand wide apart. None on water or its bank, on a highway, in a
// town, on a farmed field (the paint's quilt), on a cliff, on snow or ice, or above the tree line: under the
// storybook style that is where its paint turns to meadow, rock and snow (its own picture says where each peak's
// bands begin, read here as its shader reads it), under the others the default paint's snow line less its meadow.
// Each stands on the ground as it is drawn (mesh.heightAt), and they are all placed again when the land changes.
//
// WHAT IT COSTS, WHATEVER THE CAMERA DOES. Every tree has a rank, 0..1 by a seed (so dropping the highest ranks
// thins a wood at random, in clumps and gaps, never in rows). Near the camera every tree shows; further off only
// those whose rank is under (keep / distance) ^ fall, and those a little bigger, so the far forest is fewer, broader
// trees, and further still (a tree under TREES.far.px on screen) the ground's own painted forest carries it alone.
// The trees are kept in big square tiles, one draw each for the leaves and one for the trunks, and each tile's trees
// in small patches, sorted by rank. Each time the camera moves, the patches in sight are found, and `keep` is worked
// out so that the trees they need at their nearest points add up to the tier's budget of triangles; each tile then
// holds just those trees, written into its meshes again only when what it needs has changed.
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
//     app: { renderer, scene, camera, tier, data, land, mesh, ground, onFrame, style } (main.js)
//   trees.group: the THREE.Group of every tile's meshes (in the scene);   trees.uniforms: the shader's own (GROW_GLSL)
//   trees.on: whether the trees are switched on;   trees.setOn(on): switched on or off (they grow or sink away)
//   trees.setCut(on): the trees beyond Washington's line go (the map cut at the state's line: cut.js) or come back
//   trees.count, trees.tris: how many trees, and triangles, the last frame drew;   trees.placed: how many there are
//   trees.ms: how long the last placing took (ms);   trees.cpu: how long the last frame's choosing took (ms)
//   trees.keepOut: null, or a function (x, z) -> true where no tree may stand (works.js sets it: the airports' ground)
//   TREES: every number of the look and the cost
import * as THREE from 'three';
import { makeLowPine, lowPineTris, PINE_DEFAULTS } from '../../src/objects/lowTrees/stars.js';
import { swayMaterial } from '../../src/objects/wind.js';
import { G, X0, X1, Z0, Z1, unlift } from './proj.js';
import { clamp, lerp, smooth, noise } from './fields.js';
import { crestAt, QUILT } from './paint.js';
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
    town: 0.12,                                        // nor where a town covers this share of a cell
    snow: 0.3, bare: 0.45,                             // nor on snow and ice, or bare rock, covering this share
    cliff: 0.4,                                        // nor on ground this steep (0 level, 1 sheer: the ground shows bare earth from 0.4)
    line: 80,                                          // (m) and they stop this far under where the paint's meadow begins (the tree line)
  },
  size: {
    height: [0.65, 1.35],                              // (map units) the shortest and the tallest tree
    west: [1.05, 1.05],                                // on the wet west: taller (height, width) ...
    east: [0.92, 1.4],                                 // ... on the dry east shorter and broader, as ponderosa
    sink: 0.04,                                        // (a share of the height) stood this far into the ground, so none floats on a slope
  },
  colour: {
    west: '#24763f', east: '#a8b955',                  // the colour of a tree's sunlit tips: dark blue-green firs west, warm olive pines east (the pine's own colours are tinted so its tips are this; its insides stay darker)
    young: '#b4d35c',                                  // lighter young growth, and the odd yellow-green tree
    bright: 1.15,                                      // all of them this much lighter
    plain: 0.62,                                       // and this much darker again on a tree without the sprig picture (the lowest tier, WebGL1), which darkens the leaves about so much
    under: '#0a1a0e',                                  // the light every leaf has of its own, so the undersides are dark green, not black (the lab's olive glow, made darker and greener: on a map it is never tinted, and turned the trees brown)
    variety: 1,                                        // how strong all the variety below is (0: every tree the same; Jacob's word: tint them lighter and darker)
    stand: { size: 5, light: 0.32, young: 0.5, from: 0.6 },   // stands `size` km across lighter or darker by up to `light`; where a second noise passes `from`, patches of young growth (at most `young` of the way to it)
    tree: { light: 0.28, young: 0.07 },                // each tree lighter or darker by up to `light`, and this share of them yellow-green
    shadow: 0.55,                                      // what a tree in a hill's shadow keeps of its light
    beyond: 0.55,                                      // outside Washington a tree's colour is greyed this much, as the land there is
  },
  tile: 64,                                            // (km) the tiles the trees are drawn in, one draw each (only the trees a tile shows are written into it, so a big tile costs nothing but fewer draws)
  patch: 4,                                            // (km) and the patches each tile's trees are counted in: a patch shows the trees its nearest point needs (a divisor of the tiles)
  far: {
    fall: 3,                                           // how fast the trees thin with distance past `keep` (2: about the same number on every part of the screen; 3: the budget spent more on the near forest, which then reads full)
    band: 0.25,                                        // a tree grows over this share of its rank's line: the larger, the slower it comes in
    big: [1.8, 0.3],                                   // thinned trees are bigger, up to this much, by (1 / the share kept) to this power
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
  const budget = Math.floor((T.budget[tier] || T.budget.normal) / perTree), pitch = T.pitch[tier] || T.pitch.normal, sway = T.sway[tier] ?? 0.35, TILE = T.tile;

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
  const trees = { group, uniforms, on: true, cut: false, count: 0, tris: 0, placed: 0, ms: 0, cpu: 0, setOn, setCut, keepOut: null };
  const nx = Math.ceil((X1 - X0) / TILE), nz = Math.ceil((Z1 - Z0) / TILE), PATCH = T.patch, v3 = new THREE.Vector3();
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
  // whether the paint's quilt has a farmed field here (its alpha: paint.js; a km a texel)
  const field = (() => {
    const pic = app.ground.picture, px = pic.texture.image.data, [W, H] = pic.size, top = Math.round(pic.quilt[1] * H), km = QUILT.km;
    return (x, z) => { const i = Math.floor((x - X0) / km), j = Math.floor((z - Z0) / km); return i >= 0 && j >= 0 && i < W && top + j < H && px[((top + j) * W + i) * 4 + 3] > 0; };
  })();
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
        if (land.shore.d[k] < P.water || land.road.d[k] < P.road || cover.built[k] > P.town || field(x, z) || cover.snow[k] > P.snow || cover.bare[k] > P.bare || (trees.keepOut && trees.keepOut(x, z))) continue;   // (keepOut: the airports' ground, works.js)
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
    // each tile: its trees patch by patch, each patch's by rank; the boxes of both (for what is in sight, and how far)
    for (const t of tiles) drop(t);
    tiles = [];
    const per = Math.round(TILE / PATCH);
    lists.forEach((list, id) => {
      if (!list.length) return;
      const tx = id % nx, tz = (id / nx) | 0, x0 = X0 + tx * TILE, z0 = Z0 + tz * TILE;
      const patchOf = (t) => clamp(Math.floor((t[2] - z0) / PATCH), 0, per - 1) * per + clamp(Math.floor((t[0] - x0) / PATCH), 0, per - 1);
      for (const t of list) t.push(patchOf(t));
      list.sort((a, b) => a[STRIDE] - b[STRIDE] || a[3] - b[3]);
      const n = list.length, d = new Float32Array(n * STRIDE), ranks = new Float32Array(n), starts = [], boxes = [];
      let beyond = true;
      list.forEach((t, q) => {
        d.set(t.slice(0, STRIDE), q * STRIDE); ranks[q] = t[3]; beyond = beyond && t[4] === 1;
        const reach = t[7] * T.far.big[0] * 0.3;       // (a crown reaches out about a third of its width each way: the box allows for it, grown)
        if (!q || t[STRIDE] !== list[q - 1][STRIDE]) { starts.push(q); boxes.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity); }
        const b = boxes.length - 6, up = t[6] * T.far.big[0];
        boxes[b] = Math.min(boxes[b], t[0] - reach); boxes[b + 1] = Math.min(boxes[b + 1], t[1] - up * T.grow.sink); boxes[b + 2] = Math.min(boxes[b + 2], t[2] - reach);
        boxes[b + 3] = Math.max(boxes[b + 3], t[0] + reach); boxes[b + 4] = Math.max(boxes[b + 4], t[1] + up); boxes[b + 5] = Math.max(boxes[b + 5], t[2] + reach);
      });
      starts.push(n);
      const np = starts.length - 1, box = new THREE.Box3().makeEmpty(), tall = new Float32Array(np);
      for (let p = 0; p < np; p++) {
        box.expandByPoint(v3.fromArray(boxes, 6 * p)).expandByPoint(v3.fromArray(boxes, 6 * p + 3));
        for (let q = starts[p]; q < starts[p + 1]; q++) tall[p] = Math.max(tall[p], d[q * STRIDE + 6]);
      }
      tiles.push({ d, ranks, n, beyond, box, np, starts: Int32Array.from(starts), boxes: Float32Array.from(boxes), tall, dist: new Float32Array(np), want: new Int32Array(np), had: new Int32Array(np), inSight: false, near: Infinity, leaves: null, trunks: null });
    });
    trees.placed = placed; trees.ms = Math.round(performance.now() - t0); placedFor = land.version;
  }

  // a tile's two meshes, made the first time it has trees to show: room for as many trees as it has (or the budget
  // holds), filled each time what it shows changes with the trees it shows, patch by patch (the pine's own
  // attributes are shared by every tile)
  function make(t) {
    const room = Math.min(t.n, budget);
    t.matrix = new THREE.InstancedBufferAttribute(new Float32Array(16 * room), 16); t.colour = new THREE.InstancedBufferAttribute(new Float32Array(3 * room), 3);
    t.info = new THREE.InstancedBufferAttribute(new Float32Array(3 * room), 3);
    for (const a of [t.matrix, t.colour, t.info]) a.setUsage(THREE.DynamicDrawUsage);
    const part = (src, mat) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(src.geometry.attributes)) g.setAttribute(name, a);
      g.setAttribute('aTree', t.info);
      const im = new THREE.InstancedMesh(g, mat, room);
      im.instanceMatrix = t.matrix; im.instanceColor = t.colour; im.frustumCulled = false; im.count = 0; im.visible = false;
      group.add(im);
      return im;
    };
    t.leaves = part(leavesSrc, leafMat); t.trunks = part(trunkSrc, barkMat); t.had.fill(-1);
  }
  // the trees a tile shows written into its meshes: each patch's first `want` (its lowest ranks), one after another
  function fill(t) {
    const M = t.matrix.array, Cc = t.colour.array, I = t.info.array, d = t.d, room = M.length / 16;
    let o = 0;
    for (let p = 0; p < t.np; p++) {
      for (let q = t.starts[p], end = q + t.want[p]; q < end && o < room; q++, o++) {
        const a = q * STRIDE, c = Math.cos(d[a + 8]), s = Math.sin(d[a + 8]), w = d[a + 7] / H22, h = d[a + 6] / H22, m = 16 * o;
        M[m] = c * w; M[m + 1] = 0; M[m + 2] = -s * w; M[m + 3] = 0; M[m + 4] = 0; M[m + 5] = h; M[m + 6] = 0; M[m + 7] = 0;   // (turned about the upright, and sized: three's own makeRotationY, scaled)
        M[m + 8] = s * w; M[m + 9] = 0; M[m + 10] = c * w; M[m + 11] = 0; M[m + 12] = d[a]; M[m + 13] = d[a + 1]; M[m + 14] = d[a + 2]; M[m + 15] = 1;
        Cc[3 * o] = d[a + 9]; Cc[3 * o + 1] = d[a + 10]; Cc[3 * o + 2] = d[a + 11]; I[3 * o] = d[a + 3]; I[3 * o + 1] = d[a + 4]; I[3 * o + 2] = d[a + 5];
      }
      t.had[p] = t.want[p];
    }
    for (const [a, k] of [[t.matrix, 16], [t.colour, 3], [t.info, 3]]) { a.updateRange.offset = 0; a.updateRange.count = o * k; a.needsUpdate = true; }
    return o;
  }
  // (the geometry let go keeps the pine's own attributes alive for the next: three uploads them again when next drawn)
  function drop(t) { for (const im of [t.leaves, t.trunks]) if (im) { group.remove(im); im.geometry.dispose(); } }

  // ── each frame: what is in sight, the share kept that fits the budget, the growing ──
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), pbox = new THREE.Box3();
  const upTo = (ranks, a, b, r) => { const from = a; while (a < b) { const c = (a + b) >> 1; if (ranks[c] < r) a = c + 1; else b = c; } return a - from; };   // how many of ranks[a..b) are under r
  let keep = 0, shown = 0, cutT = 0;
  const kept = (dist, K) => Math.min(1, Math.pow(K / dist, T.far.fall));
  // how many of a patch's trees show at a keep of K: those whose rank is under the share kept at its nearest point,
  // unless even its tallest tree, grown, would be too small to see from there
  const countAt = (t, p, K) => {
    const dist = t.dist[p];
    if (dist < 0) return 0;                             // (out of sight)
    const k = kept(dist, K), big = Math.min(T.far.big[0], Math.pow(1 / Math.max(k, 1e-4), T.far.big[1]));
    return t.tall[p] * big * uniforms.uTreeKeep.value.z / dist < T.far.px ? 0 : upTo(t.ranks, t.starts[p], t.starts[p + 1], k);
  };
  app.onFrame((dt) => {
    if (!app.style || !land.version) return;
    const t0 = performance.now();
    if (placedFor !== land.version) { place(); shown = 0; }   // (a new land: the trees stood on it again, and grown in afresh)
    const target = trees.on ? 1 : 0, step = dt ? dt / T.grow.time : 1;   // (a frame drawn by itself, as the probe does, shows them settled)
    shown = shown < target ? Math.min(target, shown + step) : Math.max(target, shown - step);
    cutT = trees.cut ? Math.min(1, cutT + step) : Math.max(0, cutT - step);
    group.visible = shown > 0;
    if (!group.visible) { trees.count = trees.tris = 0; return; }
    uniforms.uTreeGrow.value.x = shown; uniforms.uTreeGrow.value.y = cutT;
    uniforms.uTreeKeep.value.z = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));   // (CSS px a unit makes 1 km away)
    camera.updateMatrixWorld(); pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // (a camera that has not moved, on the same land, needs nothing worked out again)
    const view = [...pv.elements, cutT >= 1, uniforms.uTreeKeep.value.z, placedFor].join();
    if (view !== last.view) { last.view = view; last.lo = choose(); }
    keep = keep && dt ? keep + (last.lo - keep) * Math.min(1, dt / T.far.ease) : last.lo;   // (eased, so the forest settles rather than jumps; a frame drawn by itself, as the probe does, not)
    uniforms.uTreeKeep.value.x = keep;
    // each tile's trees written again where what it shows has changed
    let count = 0, tris = 0;
    for (const t of tiles) {
      let c = 0;
      if (t.inSight) for (let p = 0; p < t.np; p++) c += (t.want[p] = countAt(t, p, keep));
      if (c && !t.leaves) make(t);
      if (!t.leaves) continue;
      if (c) { let same = true; for (let p = 0; p < t.np && same; p++) same = t.want[p] === t.had[p]; if (!same) c = fill(t); else c = t.leaves.count; }
      t.leaves.count = c; t.leaves.visible = c > 0;
      const bark = t.inSight && t.near < T.far.trunk ? c : 0;
      t.trunks.count = bark; t.trunks.visible = bark > 0;
      count += c; tris += c * leafTris + bark * trunkTris;
    }
    trees.count = count; trees.tris = tris; trees.cpu = performance.now() - t0;
  });

  // what is in sight, tile by tile and patch by patch, and how far each patch is; then the largest keep whose trees
  // fit the budget (halving between a near and a far keep, on a log scale)
  const last = { view: '', lo: 1 };
  function choose() {
    frustum.setFromProjectionMatrix(pv);
    const eye = camera.position, seen = [];
    for (const t of tiles) {
      t.inSight = !(trees.cut && cutT >= 1 && t.beyond) && frustum.intersectsBox(t.box);
      if (!t.inSight) continue;
      seen.push(t); t.near = Infinity;
      for (let p = 0; p < t.np; p++) {
        pbox.min.fromArray(t.boxes, 6 * p); pbox.max.fromArray(t.boxes, 6 * p + 3);
        t.dist[p] = frustum.intersectsBox(pbox) ? Math.max(pbox.distanceToPoint(eye), 0.5) : -1;
        if (t.dist[p] >= 0) t.near = Math.min(t.near, t.dist[p]);
      }
    }
    const total = (K) => { let s = 0; for (const t of seen) for (let p = 0; p < t.np; p++) s += countAt(t, p, K); return s; };
    let lo = 1, hi = 4000;
    if (total(hi) <= budget) lo = hi;
    else for (let it = 0; it < 16; it++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= budget) lo = mid; else hi = mid; }
    return lo;
  }

  function setOn(on) { trees.on = !!on; }
  function setCut(on) { trees.cut = !!on; }
  return trees;
}
