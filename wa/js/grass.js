// THE GRASS: bunchgrass and sagebrush on the dry east, the shrub-steppe and the grassland of the Columbia Basin, the
// Yakima and Kittitas country, the Hanford Reach, the Okanogan and the scablands. Each tuft is a map symbol: a
// fountain of wide blades that rise from the middle and arch over outward, so from straight above it is a star of
// blades round a dark heart and from low down a bunch; the sagebrush among it is a rounder grey-green lump of a few
// domes. They stand where the ground is dry and open: never on water, a highway, a town, a farmer's field (the
// quilt's: the ground's paint is the crops), a forest (the trees' place), steep rock or the mountains above their
// meadows.
//
// ONLY NEAR THE CAMERA. Grass is small, so it is drawn in a patch round the spot looked at, about GRASS.patch.reach
// of the camera's distance across each way, and the tufts sink back into the ground toward its edge. As the camera
// comes down the patch shrinks and grows denser; as it goes up the tufts thin out (and grow a little: each stands in
// for those gone), and past GRASS.far they are gone, and the ground's own painted dry country and wind bands carry
// the view. So about the same number of tufts is on the screen at any height, a tier's budget of triangles.
//
// WHERE A TUFT STANDS is fixed, so it stays put as the patch slides with the camera. The map is laid with a grid of
// GRASS.cell km squares; four squares make a square of the next size up, and so on, and each bigger square chooses,
// by a seeded hash, one of its four to carry on: so the tufts kept at one size are always a quarter of those at the
// size below, the same quarter every time. The patch is filled from the size that suits the camera's distance; the
// tufts of that size that the next size up drops shrink into the ground over one doubling of the distance, so none
// pops. A tuft is kept with the chance the ground gives (dry, open, level, low: worked out on G, once a land), turned,
// sized and coloured by its own hash. The patch is filled again only when the camera has moved a good way or gone
// up or down a size, and when the land changes (another range style: land.version) it is stood on the new ground.
//
// GROWING. Whatever makes a tuft come or go (the camera's distance, the patch's edge, a size thinning out, the Grass
// switch) does it through one smooth 0..1 per tuft, staggered by the tuft's own seed so a band never rises at once:
// at 0 the tuft is nothing, and it grows up out of the ground to its full size at 1 (Jacob: nothing pops in or
// vanishes). The switch plays it over GRASS.rise seconds.
//
// THE WIND is the ground's: /src/objects/wind.js's wave with the numbers ground.js gives it for km, and the same gusts
// (ground.js's step 5), worked out with the very same sums. So a tuft leans with the wave at its root (the tips most),
// further and a little downwind (east) in a gust, and its tips lighten where the ground's light bands are: a gust
// crossing the ground's bands crosses the grass too. The light is the ground's as well: the same sun, sky, fill and
// cloud shadows, and the land's baked shade read where the tuft stands, so a tuft in a hill's shadow is shaded with
// it. Its colours are written as they should show on screen (sky.js's ink).
//
// THE SHADOW. Under each tuft lies a soft round shadow, laid on the slope of the ground there and thrown a little away
// from the sun (moved in the shader, so it follows the hour): from above it is what lifts a tuft off the ground, as a
// symbol's drop shadow does. The shadows are drawn after the tufts, darkening whatever is under them (two more draws).
//
//   makeGrass(app) -> { group, on, setOn(on), setCut(on), count, tris, ms }
//     app: { tier, land, mesh, ground, camera, controls, scene, onFrame } (main.js). The grass puts itself in the
//       scene and is brought up to date before every frame
//     group: the THREE.Group holding its four meshes (the grass, the sagebrush and the shadows of each: one draw each)
//     on: whether it is shown;   setOn(on): grown up out of the ground, or shrunk back into it, over GRASS.rise
//     setCut(on): the map cut at Washington's line (cut.js): the tufts beyond it go
//     keepOut: null, or a function (x, z) -> true where no tuft may stand (works.js sets it: the airports' ground)
//     count: the tufts in the patch now;   tris: their triangles and their shadows' (what a frame draws at most);   ms: how
//       long the patch last took to fill (all told, over the frames it was spread over)
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1 } from './proj.js';
import { clamp, smooth, at, noise } from './fields.js';
import { WIND, WIND_GLSL } from '../../src/objects/wind.js';
import { ink } from './sky.js';
import { QUILT } from './paint.js';

// every number that shapes the grass
export const GRASS = {
  budget: { potato: 250000, normal: 1000000, gaming: 2000000 },   // the most triangles of grass a frame draws, by tier
  dense: 0.8,                                          // the share of the patch taken to be grass when the budget is shared out (the dry east is mostly so; a patch that is not draws fewer)
  cell: 0.04,                                          // (km) the finest grid a tuft is placed on: the closest two tufts get
  patch: { reach: 0.5, low: 0.8, edge: 0.35, move: 0.25 },   // the patch's radius as a share of the camera's distance, and this much more again looking along the ground (times the cosine of the camera's pitch, squared: a low view sees further); the outer share of it over which the tufts sink away; how far (a share of its radius) the spot looked at moves before the patch is filled again
  grow: { from: 12, power: 0.6, least: 0.8, most: 3 }, // (km) the distance at which a tuft is its own size; nearer it is smaller and further bigger, as the distance to this power (between `least` and `most` times): the further, the fewer and bigger the stand-ins
  far: [70, 150],                                      // (km of camera distance) the grass sinks away over this, and is not drawn at all past it
  early: 0.35,                                         // (a share of a doubling of the distance) how far ahead the patch is filled at the next size down, coming down: so its tufts are there before they start to grow
  work: 4,                                             // (ms) the most time a frame gives to filling the patch
  ease: 3,                                             // (a second) how quickly the patch's edge eases out to where it should be: a newly filled patch grows into place
  rise: 0.9,                                           // (s) how long a tuft takes to grow out of the ground, or shrink back in, when the Grass switch is turned
  stagger: 0.55,                                       // how far one tuft's growing lags another's (0 all at once .. under 1): a share of the whole
  tuft: { blades: 10, inner: 3, segs: { potato: 2, normal: 3, gaming: 3 }, radius: 0.075, height: 0.065, width: 0.5, sink: 0.006 },   // a bunch: how many blades, the steps along each, how far its blades reach out and up (km), a blade's width at the root against its reach, and how far it is sunk so no root shows
  sage: { share: [0.1, 0.45], patch: 4, lobes: 4, sides: 5, radius: 0.06, height: 0.065 },   // sagebrush: the share of the tufts that are sage, on grassland and on shrubland, more in some patches (km) than others; its domes, the sides of each, a dome's radius and height (km)
  shadow: { size: 1.1, reach: 0.5, dark: 0.38, lift: 0.004 },   // the shadow each throws on the ground: its radius against the tuft's, how far it is thrown from the sun against the tuft's height, how dark at its middle (0..1), and how far (km) above the ground it is laid
  size: [0.75, 1.3],                                   // each tuft its own size, between these
  shade: { root: 0.5, tip: 1.12, sageTip: 1.32 },      // a tuft's colour times this at the root (the shade inside a bunch) and at the tip (the sun on its arch); a sage dome's top
  wind: { bend: 3, calm: 0.4, downwind: 0.55, sheen: 0.7, stiff: 0.3 },   // how far the tips go with the wave's lean (blades are soft: further than a plant); the share of the lean outside a gust; the steady lean east in one (of windAmp); how far the ground's light bands lighten the tips; how much a sage bush gives
  // the tufts' colours, as they should show on screen: dry gold country and greener sage country, chosen between by slow noise
  colours: {
    gold: ['#ecd690', '#e0b65c', '#d9c08a', '#f0e2b0', '#d2ad6c'],   // straw, gold, tan, pale, tawny: bluebunch wheatgrass and cheatgrass by midsummer
    green: ['#b7bf85', '#a3b072', '#cfc895', '#dcc684'],             // sage-green bunches, Idaho fescue, and some straw among them
    sage: ['#b8b98a', '#c6c49c', '#a9ae82'],                         // big sagebrush, grey-green
    patch: 6, vary: 0.12,                              // (km) the size of the patches of one colour family; how much lighter or darker each tuft is
  },
  // where grass stands: each a range over which it goes from none to full (or the other way)
  where: { dry: [0.2, 0.55], tree: [0.12, 0.35], built: [0.06, 0.22], crop: [0.3, 0.6], wet: [0.3, 0.6], high: [1300, 1750], slope: [0.22, 0.34], road: [0.3, 0.5], water: [0.2, 0.45], mtn: [0.45, 0.85], field: 0.06 },
  //  dry: the share of shrub and grass;  tree, built, crop: the shares of forest, town and farmland it goes under;  wet: the paint's wetness (the west side);
  //  high (m): the mountains above their meadows;  slope: steep ground;  road, water (km): kept this far from a highway and from water;  mtn: deep mountain country;  field (km): kept this far inside a square of the quilt's
};

// the tuft: GRASS.tuft.blades wide blades, most of them rising from near the middle and arching over outward (each a
// quarter turn on from the last, give or take), a few shorter ones standing up in the middle. Each blade a strip of
// `segs` steps, tapering to a point, its face toward the sky once it has arched over. aH: 0 at the root .. 1 at the tip
function tuftGeometry(segs) {
  const T = GRASS.tuft, pos = [], nor = [], aH = [];
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let b = 0; b < T.blades; b++) {
    const inner = b >= T.blades - T.inner, a = 2 * Math.PI * (b + 0.4 * rnd()) / T.blades + (inner ? 1.3 : 0), c = Math.cos(a), s = Math.sin(a);
    const out = T.radius * (inner ? 0.35 + 0.2 * rnd() : 0.75 + 0.35 * rnd()), h = T.height * (inner ? 1.05 + 0.2 * rnd() : 0.7 + 0.35 * rnd());
    const half = T.width * T.radius * (inner ? 0.6 : 1) / 2, r0 = 0.12 * T.radius;
    // along the blade: a curve from the root up and over (in the blade's own plane: r out, y up), and its slope
    const P0 = [r0, 0], P1 = [r0 + 0.15 * out, 1.45 * h], P2 = [r0 + out, (inner ? 0.8 : 0.45) * h];
    const pt = (t) => [(1 - t) * (1 - t) * P0[0] + 2 * t * (1 - t) * P1[0] + t * t * P2[0], (1 - t) * (1 - t) * P0[1] + 2 * t * (1 - t) * P1[1] + t * t * P2[1]];
    const dir = (t) => [2 * (1 - t) * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]), 2 * (1 - t) * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1])];
    const corner = (t, side) => {
      const [r, y] = pt(t), [dr, dy] = dir(t), l = Math.hypot(dr, dy), w = half * (1 - 0.9 * t) * side;
      const nr = -dy / l, ny = dr / l + 0.6, nl = Math.hypot(nr, ny);   // (the face that ends up on top, leant toward the sky: at the root it faces in, over the arch up and out)
      return { p: [c * r - s * w, y, s * r + c * w], n: [c * nr / nl, ny / nl, s * nr / nl], t };
    };
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, a0 = corner(t0, -1), b0 = corner(t0, 1), a1 = corner(t1, -1), b1 = corner(t1, 1);
      for (const v of [a0, b0, b1, a0, b1, a1]) { pos.push(...v.p); nor.push(...v.n); aH.push(v.t); }
    }
  }
  return made(pos, nor, aH);
}

// the shadow: a flat hexagon a unit across (its x and z), the shader sizes it, softens it round and lays it on the ground
function discGeometry() {
  const pos = [], ring = (k) => [Math.cos(k * Math.PI / 3), 0, Math.sin(k * Math.PI / 3)];
  for (let k = 0; k < 6; k++) pos.push(0, 0, 0, ...ring(k + 1), ...ring(k));
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.instanceCount = 0;
  return g;
}

// the sagebrush: GRASS.sage.lobes low domes huddled together, each a cap of `sides` faces on a ring of `sides` sides,
// its normals those of the dome (round, not faceted). aH: how far up the bush (0..1), so its top is the lightest
function sageGeometry() {
  const S = GRASS.sage, pos = [], nor = [], aH = [];
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let l = 0; l < S.lobes; l++) {
    const a = 2 * Math.PI * (l + 0.3 * rnd()) / (S.lobes - 1), d = l ? S.radius * 0.75 : 0, cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const r = S.radius * (l ? 0.55 + 0.2 * rnd() : 0.85), h = S.height * (l ? 0.6 + 0.25 * rnd() : 1), turn = rnd() * 6.283;
    const v = (k, ring) => {
      const b = turn + 2 * Math.PI * k / S.sides, rr = [0, 0.78, 1.0][ring] * r, y = [1, 0.72, 0.05][ring] * h;
      const p = [cx + Math.cos(b) * rr, y, cz + Math.sin(b) * rr], n = [(p[0] - cx) / r, (y + 0.2 * h) / h, (p[2] - cz) / r], nl = Math.hypot(...n);
      return { p, n: n.map((q) => q / nl), t: y / S.height };
    };
    for (let k = 0; k < S.sides; k++) {
      const top = v(0, 0), a1 = v(k, 1), b1 = v(k + 1, 1), a2 = v(k, 2), b2 = v(k + 1, 2);
      for (const q of [top, b1, a1, a1, b1, b2, a1, b2, a2]) { pos.push(...q.p); nor.push(...q.n); aH.push(q.t); }
    }
  }
  return made(pos, nor, aH);
}

function made(pos, nor, aH) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
  g.instanceCount = 0;
  return g;
}

// the ground's noise and gusts and clouds, the very same sums as ground.js's HEAD (so the grass's wind and shadows are the ground's)
const NOISE = /* glsl */`
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  #ifdef LITE
  float fbm(vec2 p) { return 0.67 * vnoise(p) + 0.33 * vnoise(p * 2.03 + 7.1); }
  #else
  float fbm(vec2 p) { return (0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + 7.1) + 0.125 * vnoise(p * 4.1 + 3.3) + 0.0625 * vnoise(p * 8.3 + 1.7)) / 0.9375; }
  #endif
  float drifting(vec2 p) {
    vec2 q = (p - vec2(uTime * uCloudSet.y, 0.0)) / uCloudSet.x;
    #ifdef LITE
    return 0.5 + 0.62 * (vnoise(q) - 0.5);
    #else
    return fbm(q + 0.6 * vnoise(q * 0.5 + 9.1));
    #endif
  }
`;

// a tuft's growing, the same for the tuft and for its shadow: 0 gone .. 1 its full size
const GROWING = /* glsl */`
  attribute vec3 iPos; attribute vec4 iSet; attribute vec2 iTilt;   // iSet: turn, size, the size of grid it is kept to, its seed; iTilt: the ground's rise eastward and southward there
  uniform vec4 uPatch;                                 // the patch's middle (x, z), its radius, the share at its edge over which tufts sink
  uniform vec4 uGrow;                                  // the grid size now (a fraction), every tuft's size, the camera's nearness (1 near .. 0 too far), the switch (0..1)
  uniform float uStagger;
  // 0..1 as x goes 0..1, staggered by a seed s
  float rise(float x, float s) { float a = s * uStagger; return smoothstep(a, a + 1.0 - uStagger, x); }
  float growing() {
    float s = iSet.w;
    return rise(iSet.z + 1.0 - uGrow.x, s) * rise((uPatch.z - length(iPos.xz - uPatch.xy)) / (uPatch.z * uPatch.w), s) * rise(uGrow.z, fract(s * 7.31)) * rise(uGrow.w, s);
  }
`;

const VERTEX = /* glsl */`
  attribute float aH; attribute vec3 iCol;
  ${GROWING}
  uniform vec4 uBend;                                  // bend, calm, downwind, sheen (GRASS.wind)
  uniform vec2 uKind;                                  // how far the wind moves it (1 grass, less for sage), its tip's lightening
  uniform vec3 uSunDir, uSkyUp, uSkyDown, uFillDir;
  uniform vec4 uCloudSet, uLightSet, uWindSet;
  uniform vec3 uWindSet2;
  uniform float uTime, uClouds;
  ${WIND_GLSL}
  ${NOISE}
  varying vec3 vCol, vSky, vFill; varying float vSun; varying vec2 vLand;
  void main() {
    vec2 p = iPos.xz; float c = cos(iSet.x), sn = sin(iSet.x), h = aH;
    float size = iSet.y * uGrow.y * growing();
    vec3 q = position * size; q = vec3(c * q.x - sn * q.z, q.y, sn * q.x + c * q.z);
    vec3 n = vec3(c * normal.x - sn * normal.z, normal.y, sn * normal.x + c * normal.z);
    // the wind: the ground's wave, in the ground's gusts (ground.js step 5), a little downwind in a gust
    vec2 lean = windAt(p) / max(windAmp, 1e-5);
    #ifdef LITE
    float gust = 1.0 - drifting(p) * 1.15;
    #else
    float gust = vnoise((p - vec2(uTime * uCloudSet.y * 0.6, 0.0)) / uWindSet2.x);
    #endif
    float gate = smoothstep(uWindSet2.y, uWindSet2.z, gust), band = (smoothstep(-0.2, 1.7, lean.x + 0.5 * lean.y) - 0.3) * gate;
    vec3 world = iPos + q;
    world.xz += windAmp * (lean * mix(uBend.y, 1.0, gate) + vec2(uBend.z * gate, 0.0)) * h * h * size * ${GRASS.tuft.height.toFixed(4)} * uBend.x * uKind.x;   // (by the way along the blade, not its height: an arched tip is low but moves most)
    // the colour: dark in the bunch's heart, light on the arch, lighter still where the band of a gust crosses
    vCol = iCol * mix(${GRASS.shade.root.toFixed(3)}, uKind.y, smoothstep(0.0, 1.0, h)) * (1.0 + uWindSet.x * band * uBend.w * h);
    // the light, as the ground's: the sun on the face (the hill's shadow and the clouds' in the fragment), the sky from above, the fill from the far side
    vSun = max(dot(n, uSunDir), 0.0);
    vSky = mix(uSkyDown, uSkyUp, 0.5 + 0.5 * n.y); vFill = uSkyUp * uLightSet.y * max(dot(n, uFillDir), 0.0);
    vLand = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }`;

const FRAGMENT = /* glsl */`
  uniform sampler2D uLandA; uniform vec4 uMap;
  uniform vec3 uSunLight; uniform vec4 uCloudSet, uLightSet; uniform float uTime, uClouds;
  ${NOISE}
  varying vec3 vCol, vSky, vFill; varying float vSun; varying vec2 vLand;
  void main() {
    float shade = texture2D(uLandA, (vLand - uMap.xy) * uMap.zw).b;   // (the land's baked shade where the tuft stands)
    #ifdef LITE
    float slow = drifting(vLand);
    #else
    float slow = uClouds > 0.0 ? drifting(vLand) : 0.0;
    #endif
    float cloud = uClouds * smoothstep(uCloudSet.z, uCloudSet.w, slow);
    float sun = vSun * mix(uLightSet.x, 1.0, shade) * (1.0 - uLightSet.z * cloud);
    gl_FragColor = vec4(vCol * (uSunLight * sun + vSky * (1.0 - uLightSet.w * cloud) + vFill), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// THE SHADOW's: a soft dark disc, laid on the ground's slope, thrown away from the sun
const SHADOW_VERTEX = /* glsl */`
  ${GROWING}
  uniform vec3 uSunDir; uniform vec4 uShadow;          // size (km: the tuft's radius times GRASS.shadow.size), reach (km: the tuft's height times GRASS.shadow.reach), dark, lift
  varying vec2 vDisc;
  void main() {
    float size = iSet.y * uGrow.y * growing();
    vDisc = position.xz;
    vec2 q = (position.xz * uShadow.x - uSunDir.xz / max(uSunDir.y, 0.25) * uShadow.y) * size;
    vec3 world = iPos + vec3(q.x, ${GRASS.tuft.sink.toFixed(4)} + uShadow.w + dot(q, iTilt), q.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }`;
const SHADOW_FRAGMENT = /* glsl */`
  uniform vec4 uShadow;
  varying vec2 vDisc;
  void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uShadow.z * (1.0 - smoothstep(0.3, 0.86, length(vDisc)))); }`;

const hash = (i, j, k) => {                            // 0..1 from whole numbers (fields.js's mixing)
  let n = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k + 1, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
// which of its four smaller squares a square of size l carries on (0..3: east is +1, south +2)
const pick = (I, J, l) => Math.floor(hash(I, J, 100 + l) * 4);

export function makeGrass(app) {
  const { tier, land, mesh, ground, camera, controls, scene } = app, W = GRASS.wind;
  const segs = GRASS.tuft.segs[tier] || 3, geos = { grass: tuftGeometry(segs), sage: sageGeometry() };
  const perTuft = { grass: geos.grass.attributes.position.count / 3 + 6, sage: geos.sage.attributes.position.count / 3 + 6 };   // (and six for its shadow)
  // the budget shared out: the most tufts, and the spacing at a distance that keeps the patch within them
  const cap = Math.floor((GRASS.budget[tier] || GRASS.budget.normal) / Math.max(perTuft.grass, perTuft.sage));
  const P = GRASS.patch, keep = 2 * P.reach * (1 + P.move) * Math.sqrt(Math.PI * GRASS.dense / cap);   // (km of spacing a km of distance: the patch at the far end of a size holds `cap` / dense squares)
  const U = ground.uniforms, shared = {};
  for (const name of ['uSunDir', 'uSunLight', 'uSkyUp', 'uSkyDown', 'uFillDir', 'uCloudSet', 'uLightSet', 'uWindSet', 'uWindSet2', 'uTime', 'uClouds', 'uLandA', 'uMap']) shared[name] = U[name];
  const own = {
    uPatch: { value: new THREE.Vector4(0, 0, 1, P.edge) }, uGrow: { value: new THREE.Vector4(0, 1, 0, 1) },
    uBend: { value: new THREE.Vector4(W.bend, W.calm, W.downwind, W.sheen) }, uStagger: { value: GRASS.stagger },
  };
  const material = (kind) => new THREE.ShaderMaterial({
    uniforms: { ...shared, ...WIND.uniforms, ...own, uKind: { value: kind } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    side: THREE.DoubleSide, defines: tier === 'potato' ? { LITE: '' } : {},
  });
  const shadowMaterial = (radius) => new THREE.ShaderMaterial({
    uniforms: { ...own, uSunDir: U.uSunDir, uShadow: { value: new THREE.Vector4(radius * GRASS.shadow.size, GRASS.tuft.height * GRASS.shadow.reach, GRASS.shadow.dark, GRASS.shadow.lift) } },
    vertexShader: SHADOW_VERTEX, fragmentShader: SHADOW_FRAGMENT, transparent: true, depthWrite: false,
  });
  const group = new THREE.Group(); group.name = 'grass';
  const attrs = {}, shadows = {};
  for (const [kind, look, radius] of [['grass', new THREE.Vector2(1, GRASS.shade.tip), GRASS.tuft.radius], ['sage', new THREE.Vector2(W.stiff, GRASS.shade.sageTip), GRASS.sage.radius * 1.4]]) {
    const g = geos[kind], d = shadows[kind] = discGeometry();
    attrs[kind] = {};
    for (const [name, size] of Object.entries({ iPos: 3, iCol: 3, iSet: 4, iTilt: 2 })) {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); if (name !== 'iCol') d.setAttribute(name, b); attrs[kind][name] = b;   // (the shadow shares its tuft's)
    }
    for (const m of [new THREE.Mesh(g, material(look)), new THREE.Mesh(d, shadowMaterial(radius))]) { m.frustumCulled = false; m.name = kind; group.add(m); }   // (the patch is always round the spot looked at: in sight)
  }
  scene.add(group);

  // ── where grass may stand: 0..1 a cell of G, and the share of it that is sage ──
  const pic = ground.picture, px = pic.texture.image.data, PW = pic.size[0], PH = pic.size[1], landRows = Math.round(pic.land[1] * PH), quiltRow = Math.round(pic.quilt[1] * PH);
  const wetAt = (x, z) => px[(clamp(Math.floor((z - Z0) / (Z1 - Z0) * landRows), 0, landRows - 1) * PW + clamp(Math.floor((x - X0) / (X1 - X0) * PW), 0, PW - 1)) * 4 + 3] / 255;
  const quiltW = Math.round((X1 - X0) / QUILT.km), quiltH = Math.round((Z1 - Z0) / QUILT.km);
  const fieldAt = (x, z) => { const i = Math.floor((x - X0) / QUILT.km), j = Math.floor((z - Z0) / QUILT.km); return i >= 0 && j >= 0 && i < quiltW && j < quiltH && px[((quiltRow + j) * PW + i) * 4 + 3] > 0; };
  const inField = (x, z) => { const m = GRASS.where.field; return fieldAt(x - m, z - m) || fieldAt(x + m, z - m) || fieldAt(x - m, z + m) || fieldAt(x + m, z + m); };
  const n = G.w * G.h, room = new Float32Array(n), sageShare = new Float32Array(n);
  const roomFor = () => {
    const { cover: C, guide, mtn, normal, road, shore } = land, R = GRASS.where;
    for (let k = 0; k < n; k++) {
      const dry = C.shrub[k] + C.grass[k], x = X0 + (k % G.w + 0.5) * G.cell, z = Z0 + (Math.floor(k / G.w) + 0.5) * G.cell;
      let f = smooth(R.dry[0], R.dry[1], dry) * (1 - smooth(R.tree[0], R.tree[1], C.tree[k])) * (1 - smooth(R.built[0], R.built[1], C.built[k])) * (1 - smooth(R.crop[0], R.crop[1], C.crop[k]));
      f *= (1 - smooth(0.2, 0.5, C.snow[k] + C.water[k] + C.wetland[k])) * (1 - 0.5 * C.bare[k]);
      f *= (1 - smooth(R.high[0], R.high[1], guide[k])) * (1 - smooth(R.mtn[0], R.mtn[1], mtn[k])) * (1 - smooth(R.slope[0], R.slope[1], 1 - normal[3 * k + 1]));
      f *= smooth(R.road[0], R.road[1], road.d[k]) * smooth(R.water[0], R.water[1], shore.d[k]);
      if (f > 0) f *= 1 - smooth(R.wet[0], R.wet[1], wetAt(x, z));
      if (f > 0 && grass.keepOut && grass.keepOut(x, z)) f = 0;   // (the airports' ground: works.js)
      room[k] = f; sageShare[k] = dry > 0.01 ? C.shrub[k] / dry : 0;
    }
  };

  // the colours, as paints
  const C = GRASS.colours, inks = { gold: C.gold.map((c) => ink(c)), green: C.green.map((c) => ink(c)), sage: C.sage.map((c) => ink(c)) };

  // ── filling the patch: a few ms a frame (GRASS.work), into arrays of its own, handed over when it is done; the
  // patch already drawn stays until then (doing it all at once stalls a phone for a tenth of a second) ──
  const grass = { group, on: true, cut: false, setOn, setCut, count: 0, tris: 0, ms: 0, keepOut: null };
  const built = { L: -1, x: 0, z: 0, R: 0, reach: 0, wide: 1, version: -1, cut: false };
  const stage = {};
  for (const kind of ['grass', 'sage']) { stage[kind] = {}; for (const [name, b] of Object.entries(attrs[kind])) stage[kind][name] = new Float32Array(b.array.length); }
  const clock = { stop: 0, spent: 0 };
  function* filling(L, cx, cz, wide) {
    const c0 = GRASS.cell, cL = c0 * 2 ** L, R = P.reach * wide * (c0 * 2 ** (L + 1) / keep) * (1 + P.move), found = [], version = land.version, cut = grass.cut;
    const I0 = Math.max(0, Math.floor((cx - R - X0) / cL)), I1 = Math.min(Math.ceil((X1 - X0) / cL) - 1, Math.floor((cx + R - X0) / cL));
    const J0 = Math.max(0, Math.floor((cz - R - Z0) / cL)), J1 = Math.min(Math.ceil((Z1 - Z0) / cL) - 1, Math.floor((cz + R - Z0) / cL));
    let tried = 0;
    const tired = () => (++tried & 255) === 0 && performance.now() > clock.stop;
    for (let J = J0; J <= J1; J++) for (let I = I0; I <= I1; I++) {
      if (tired()) yield;
      let i = I, j = J;
      for (let l = L; l > 0; l--) { const k = pick(i, j, l); i = 2 * i + (k & 1); j = 2 * j + (k >> 1); }   // (down to the one finest square this square has kept)
      const x = X0 + (i + 0.1 + 0.8 * hash(i, j, 1)) * c0, z = Z0 + (j + 0.1 + 0.8 * hash(i, j, 2)) * c0, d = Math.hypot(x - cx, z - cz);
      if (d > R || hash(i, j, 3) >= at(room, G, x, z) || inField(x, z)) continue;
      if (cut && at(land.inWA, G, x, z) < 0.5) continue;
      found.push({ i, j, x, z, d, up: pick(I >> 1, J >> 1, L + 1) === ((I & 1) | ((J & 1) << 1)) });
    }
    let reach = R;
    if (found.length > cap) { yield; found.sort((a, b) => a.d - b.d).length = cap; reach = found[cap - 1].d; }   // (more than the budget: the nearest, and the patch's edge drawn in to them)
    const filled = { grass: 0, sage: 0 }, S = GRASS.sage, e = 0.12;   // (e: the ground's slope is read over this far each way, km)
    for (const t of found) {
      if (tired()) yield;
      const { i, j, x, z } = t, sage = hash(i, j, 4) < (S.share[0] + (S.share[1] - S.share[0]) * at(sageShare, G, x, z)) * 2 * noise.value(x / S.patch, z / S.patch, 47);
      const kind = sage ? 'sage' : 'grass', a = stage[kind], m = filled[kind]++;
      const list = sage ? inks.sage : noise.value(x / C.patch, z / C.patch, 31) + 0.35 * (hash(i, j, 5) - 0.5) > 0.5 ? inks.green : inks.gold;
      const col = list[Math.floor(hash(i, j, 6) * list.length)], tone = 1 + C.vary * (2 * hash(i, j, 7) - 1);
      a.iPos[3 * m] = x; a.iPos[3 * m + 1] = mesh.heightAt(x, z) - GRASS.tuft.sink; a.iPos[3 * m + 2] = z;
      a.iTilt[2 * m] = (mesh.heightAt(x + e, z) - mesh.heightAt(x - e, z)) / (2 * e); a.iTilt[2 * m + 1] = (mesh.heightAt(x, z + e) - mesh.heightAt(x, z - e)) / (2 * e);
      a.iCol[3 * m] = col.r * tone; a.iCol[3 * m + 1] = col.g * tone; a.iCol[3 * m + 2] = col.b * tone;
      a.iSet[4 * m] = hash(i, j, 8) * 6.2832; a.iSet[4 * m + 1] = GRASS.size[0] + (GRASS.size[1] - GRASS.size[0]) * hash(i, j, 9); a.iSet[4 * m + 2] = L + (t.up ? 1 : 0); a.iSet[4 * m + 3] = hash(i, j, 10);
    }
    // handed over
    for (const kind of ['grass', 'sage']) {
      for (const [name, b] of Object.entries(attrs[kind])) {
        b.array.set(stage[kind][name].subarray(0, filled[kind] * b.itemSize));
        b.updateRange.offset = 0; b.updateRange.count = filled[kind] * b.itemSize; b.needsUpdate = true;
      }
      geos[kind].instanceCount = shadows[kind].instanceCount = filled[kind];
    }
    grass.count = filled.grass + filled.sage; grass.tris = filled.grass * perTuft.grass + filled.sage * perTuft.sage;
    Object.assign(built, { L, x: cx, z: cz, R: R / (1 + P.move), reach, wide, version, cut });
  }

  // ── each frame: the patch follows the camera, the uniforms follow the distance, the switch plays ──
  let roomVersion = -1, show = 1, job = null, shown = 0;
  app.onFrame((dt) => {
    show = clamp(show + (grass.on ? 1 : -1) * dt / GRASS.rise, 0, 1);
    const D = camera.position.distanceTo(controls.target), near = 1 - smooth(GRASS.far[0], GRASS.far[1], D);
    group.visible = show > 0 && near > 0;
    const u = own.uGrow.value;
    u.z = near; u.w = show;
    if (!group.visible) return;
    if (roomVersion !== land.version) { roomFor(); roomVersion = land.version; }
    const level = Math.max(0, Math.log2(keep * D / GRASS.cell)), { x, z } = controls.target;
    const L = Math.max(0, Math.floor(level - GRASS.early));                // (a size early, coming down: its tufts are there, still nothing, before they start to grow)
    const level2 = 1 - ((camera.position.y - controls.target.y) / D) ** 2, wide = 1 + P.low * level2;   // (level2: the cosine of the pitch, squared)
    u.x = level; u.y = clamp((D / GRASS.grow.from) ** GRASS.grow.power, GRASS.grow.least, GRASS.grow.most);
    const stale = L !== built.L || built.version !== land.version || built.cut !== grass.cut || Math.hypot(x - built.x, z - built.z) > P.move * built.R || Math.abs(wide / built.wide - 1) > 0.12;
    if (!job && stale) { job = filling(L, x, z, wide); clock.spent = 0; }
    if (job) {
      const t = performance.now();
      clock.stop = built.L < 0 ? Infinity : t + GRASS.work;               // (the first patch all at once)
      if (job.next().done) { job = null; grass.ms = Math.round(clock.spent + performance.now() - t); } else clock.spent += performance.now() - t;
    }
    // (the patch's edge eases out to where it should be, so a patch handed over grows into place; it never passes the tufts there are)
    shown += (P.reach * wide * D - shown) * Math.min(1, dt * GRASS.ease);
    shown = Math.max(0, Math.min(shown, built.reach - Math.hypot(x - built.x, z - built.z)));
    own.uPatch.value.set(x, z, shown, P.edge);
  });

  function setOn(on) { grass.on = !!on; }
  function setCut(on) { grass.cut = !!on; }
  return grass;
}
