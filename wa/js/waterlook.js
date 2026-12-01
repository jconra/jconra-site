// THE WATER'S LOOK: what the ground's shader paints where the water picture says there is water. The ground is
// level there already (a vertex on water holds its water's level: land.js), so the sea, every lake and every river
// is flat at its own height for nothing, and all this module has to do is colour it. It is kept apart from the
// ground's shader so the water can be worked on alone: the ground calls waterLook() once a pixel and asks no more.
//
// The map is seen from above, where a true mirror shows almost nothing (water reflects a few percent looking
// down), so the look is drawn, not simulated:
//   colour    by depth, from a pale shallow to a deep colour, each kind of water its own pair: the sea a dark
//             blue-green (Puget Sound), lakes bluer, rivers lighter. In the last metre or two the bed shows through
//   ripples   two reads of a small tiling picture of ripples sliding across each other, as a slope that tips the
//             light: fine close up, gone to nothing from far off. On a river they are carried down its course
//             (the water picture's B and A: the way it runs), in two turns faded across each other so the
//             pattern never tears where the river bends
//   swell     a third, far wider read that slowly lightens and darkens open water, so the sea is alive from far off too
//   sparkle   points of sun where two sliding reads of the picture's seeds meet: a few everywhere the sun reaches,
//             many where the camera looks toward it
//   sky       a share of the sky's colour, more at a glancing view, so far water pales toward the horizon
//   shore     a pale edge where the water thins over the bed, and on salt water lines of foam running in to the beach
// and it sits in the land's light like everything else: a hill's shadow and a cloud's fall across it.
//
//   WATER_GLSL: the text of
//     vec4 waterLook(vec2 p, vec3 world, vec3 toEye, vec4 w, vec2 body, vec3 bed, float shade, float cloud)
//       p: the place on the map (x east, z south; km);  world: the surface point;  toEye: a unit vector to the camera
//       w: the water picture's texel here, as water.js packs it: R = 0.5 + shore distance / 6 (km; under 0.5 is
//          water), G = sqrt(depth / 400) (m), B and A = 0.5 + 0.5 x the way the water runs (east, south)
//       body: (this water's level in map height, its kind: 1 sea, 2 lake, 3 river), from the mesh's aWater. Between
//          two waters it is somewhere between their two, so it is used as a blend and never compared
//       bed: the paint of the ground under the water;  shade: the baked shade here, 0 dark .. 1 lit
//       cloud: the cloud's shadow here, 0 none .. 1 full
//       returns rgb: the water as it should appear, lit and ready for the tone curve; a: how much of the pixel is
//          water (0 land .. 1 water, soft across the shoreline)
//     It needs from the shader it is put into: uniform float uTime (s); uniform vec3 uSunDir (toward the sun),
//     uSunLight, uSkyUp (the sun's and the sky's light, as the ground adds them up); the derivatives (fwidth);
//     and, on a machine of the lowest tier, LITE defined (one ripple read, no swell, no sparkle)
//   makeWaterLook() -> { glsl, uniforms, setSun(sky) }
//     uniforms: this module's own, to be added to the material's (uRipple is its one picture)
//     setSun(sky): takes the sky's colour for the hour from sky.js's sky (sky.horizon, and the sky light's strength)
import * as THREE from 'three';
import { ink } from './sky.js';

// every colour as it should show on screen (in open sun, looking down); lengths in km unless said
export const WATER_LOOK = {
  sea: ['#3f9c98', '#0d4a5e'],                         // salt water: over the shallows, over the deeps (the dark blue-green of the Sound)
  lake: ['#3f9fca', '#125590'],                        // lakes and reservoirs: bluer
  river: ['#3d9ccb', '#1b62a6'],                       // rivers: a clear blue that stands out from forest and from sage
  fall: { sea: 45, lake: 22, river: 3.5 },             // (m) the depth over which each goes most of the way from its shallow colour to its deep one
  clear: 2.2,                                          // (m) the bed shows through water shallower than about this
  edge: '#bfe3df',                                     // the pale edge along every shore
  edgeWide: 0.09,                                      // how far out from the shore the pale edge reaches
  foam: '#f2fbfa',                                     // foam on salt water
  surf: { reach: 0.5, apart: 0.16, speed: 0.045, share: 0.5 },   // foam lines: within `reach` of a salt shore, `apart` between them, running in at `speed` km a second; at most this much of the colour
  ripple: { size: [2.6, 3.7], drift: 0.035, tip: 0.5 },   // the two ripple reads: km to one repeat of each; how fast they slide (km a second); how far their slope tips the light
  run: { reach: 0.9, turn: 5 },                        // on a river the ripples are carried up to `reach` km down its course over `turn` seconds, then start again
  swell: { size: 23, drift: 0.07, depth: 0.14 },       // the wide read: km to a repeat; km a second; how much it lightens and darkens
  sparkle: { size: 1.7, drift: 0.05, even: 0.1, toward: 1.6, sharp: 9 },   // the sparkle's seeds: km to a repeat; km a second; the points everywhere; the points toward the sun, and how tight that patch is
  sky: { down: 0.07, glance: 0.55, bright: 1.6 },      // the sky's share looking straight down, and added to it at a glancing view; how bright the sky in the water is, against white paper under the sky's light
  shadow: 0.4,                                         // how much of the sun still reaches water in a hill's shadow (as the ground's)
  cloud: 0.4,                                          // how much of the sun a cloud's shadow takes (less than on land: dark water under a dark cloud goes black)
};

export const WATER_GLSL = /* glsl */`
  uniform sampler2D uRipple;                           // tiling: R, G the ripples' slope east and south (0.5 level), B the ripples' height, A seeds of sparkle
  uniform vec3 uSeaShallow, uSeaDeep, uLakeShallow, uLakeDeep, uRiverShallow, uRiverDeep, uWaterEdge, uWaterFoam, uWaterSky;
  uniform vec3 uWaterFall;                             // (m) sea, lake, river
  uniform vec4 uSurf, uSparkle;                        // reach, apart, speed, share;  size, drift, even, toward
  uniform vec4 uRippleSet;                             // the two sizes, the drift, the tip
  uniform vec3 uSwell;                                 // size, drift, depth
  uniform vec2 uRun, uWaterSkyShare;                   // reach, turn;  down, glance
  uniform float uWaterClear, uWaterEdgeWide, uWaterShadow, uWaterCloud, uSparkleSharp;

  vec4 waterLook(vec2 p, vec3 world, vec3 toEye, vec4 w, vec2 body, vec3 bed, float shade, float cloud) {
    float sdf = (w.r - 0.5) * 6.0, soft = max(fwidth(sdf), 1e-4);     // (km) under 0 on the water; soft: a pixel's worth of it
    float a = 1.0 - smoothstep(-soft, soft, sdf);
    if (a <= 0.0) return vec4(0.0);
    float off = max(-sdf, 0.0), depth = w.g * w.g * 400.0;            // (km) how far off shore; (m)
    vec2 flow = (w.ba - 0.5) * 2.0;
    float running = clamp(length(flow) * 2.5, 0.0, 1.0);
    float sea = 1.0 - smoothstep(1.0, 2.0, body.y), river = smoothstep(2.0, 3.0, body.y), lake = 1.0 - sea - river;

    // colour by depth, each kind of water its own; the bed through the last of it
    float fall = sea * uWaterFall.x + lake * uWaterFall.y + river * uWaterFall.z, deep = 1.0 - exp(-depth / fall);
    vec3 col = mix(sea * uSeaShallow + lake * uLakeShallow + river * uRiverShallow, sea * uSeaDeep + lake * uLakeDeep + river * uRiverDeep, deep);
    col = mix(col, bed * mix(vec3(1.0), col * 2.2, 0.5), 0.55 * exp(-depth / uWaterClear));

    // ripples: two reads sliding across each other; on a river carried down its course instead, in two turns
    float turn = uTime / uRun.y, t0 = fract(turn), t1 = fract(turn + 0.5);
    vec2 slide = vec2(uRippleSet.z * uTime) * (1.0 - running);
    vec4 r0 = texture2D(uRipple, (p - flow * (t0 - 0.5) * uRun.x) / uRippleSet.x + vec2(slide.x, slide.y * 0.6));
    #ifdef LITE
    vec2 slope = (r0.rg - 0.5) * 2.0;
    #else
    vec4 r1 = texture2D(uRipple, (p - flow * (t1 - 0.5) * uRun.x) / uRippleSet.y - vec2(slide.x * 0.7, -slide.y) + 0.37);
    float w0 = mix(0.5, 1.0 - abs(2.0 * t0 - 1.0), running);          // (still water: both reads in equal parts; a river: each faded out as its turn ends)
    vec2 slope = ((r0.rg - 0.5) * w0 + (r1.rg - 0.5) * (1.0 - w0)) * 4.0;
    #endif
    vec3 n = normalize(vec3(-slope.x * uRippleSet.w, 1.0, -slope.y * uRippleSet.w));

    // the swell: open water slowly lighter and darker, far wider than the ripples
    #ifndef LITE
    float swell = texture2D(uRipple, p / uSwell.x + vec2(uTime * uSwell.y / uSwell.x, 0.0)).b - 0.5;
    col *= 1.0 + uSwell.z * 2.0 * swell * (1.0 - river) * smoothstep(0.0, 1.5, off);
    #endif

    // the pale edge, and foam running in to a salt shore
    float edge = 1.0 - smoothstep(0.0, uWaterEdgeWide * (0.45 + 0.55 * sea), off);   // (narrower on fresh water: a river is not much wider than the edge)
    col = mix(col, uWaterEdge, (0.3 + 0.25 * sea) * edge);
    float lines = 0.5 + 0.5 * sin((off / uSurf.y + uTime * uSurf.z / uSurf.y) * 6.2832 + slope.x * 1.5);
    float surf = smoothstep(0.72, 0.96, lines) * (1.0 - smoothstep(0.0, uSurf.x, off)) * sea * uSurf.w * smoothstep(0.36, 0.58, r0.b);   // (broken along its length by the ripples' own height: no line of foam runs the whole coast)
    col = mix(col, uWaterFoam, clamp(surf + 0.35 * edge * sea, 0.0, 1.0));

    // light: the sun (less in a hill's shadow or a cloud's) on the ripples' slope, and the sky's
    float sun = mix(uWaterShadow, 1.0, shade) * (1.0 - uWaterCloud * cloud);
    float face = max(dot(n, uSunDir), 0.0);
    vec3 lit = col * (uSunLight * face * sun + uSkyUp * (1.0 - 0.3 * cloud));
    // the sky in it: little looking down, more at a glance
    float glance = 1.0 - max(dot(toEye, n), 0.0); glance *= glance * glance;
    lit = mix(lit, uWaterSky, clamp(uWaterSkyShare.x + uWaterSkyShare.y * glance, 0.0, 1.0) * (1.0 - surf));
    // sparkle: where two sliding reads of the seeds meet, and most where the camera looks toward the sun
    #ifndef LITE
    float s0 = texture2D(uRipple, p / uSparkle.x + vec2(uTime * uSparkle.y, 0.0) / uSparkle.x).a, s1 = texture2D(uRipple, p / (uSparkle.x * 1.31) - vec2(0.0, uTime * uSparkle.y) / uSparkle.x + 0.61).a;
    float toward = pow(max(dot(reflect(-toEye, n), uSunDir), 0.0), uSparkleSharp);
    lit += uSunLight * smoothstep(0.55, 0.9, s0 * s1 * 2.4) * (uSparkle.z + uSparkle.w * toward) * sun * shade * 2.5;
    #endif
    return vec4(lit, a);
  }
`;

// the ripple picture: a height field that wraps (a few sizes of smooth noise added up), its slope each way, and
// seeds of sparkle (a scatter of soft points)
function makeRipples(size = 256, seed = 7001) {
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const S = size, n = S * S, hgt = new Float32Array(n), px = new Uint8Array(4 * n), wrap = (i, m) => ((i % m) + m) % m, ease = (t) => t * t * (3 - 2 * t);
  for (const [cells, amp] of [[6, 1], [13, 0.55], [29, 0.3], [61, 0.14]]) {
    const v = Float32Array.from({ length: cells * cells }, rnd);
    for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
      const fx = (i + 0.5) / S * cells, fy = (j + 0.5) / S * cells, a = Math.floor(fx), b = Math.floor(fy), u = ease(fx - a), w = ease(fy - b);
      const at = (x, y) => v[wrap(y, cells) * cells + wrap(x, cells)];
      hgt[k] += amp * ((at(a, b) + (at(a + 1, b) - at(a, b)) * u) * (1 - w) + (at(a, b + 1) + (at(a + 1, b + 1) - at(a, b + 1)) * u) * w - 0.5);
    }
  }
  const seeds = new Float32Array(n);
  for (let s = 0; s < 900; s++) { const cx = rnd() * S, cy = rnd() * S, r = 1.5 + 2.5 * rnd(), top = 0.5 + 0.5 * rnd();
    for (let dj = -Math.ceil(r); dj <= Math.ceil(r); dj++) for (let di = -Math.ceil(r); di <= Math.ceil(r); di++) { const d = Math.hypot(di, dj) / r; if (d < 1) { const k = wrap(Math.round(cy) + dj, S) * S + wrap(Math.round(cx) + di, S); seeds[k] = Math.max(seeds[k], top * (1 - d * d)); } } }
  const byte = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
    const dx = (hgt[j * S + wrap(i + 1, S)] - hgt[j * S + wrap(i - 1, S)]) * S / 2, dy = (hgt[wrap(j + 1, S) * S + i] - hgt[wrap(j - 1, S) * S + i]) * S / 2;
    px[4 * k] = byte(0.5 + dx / 60); px[4 * k + 1] = byte(0.5 + dy / 60); px[4 * k + 2] = byte(0.5 + hgt[k] * 0.7); px[4 * k + 3] = byte(seeds[k]);   // (/ 60: the steepest slopes just fit the byte)
  }
  const tex = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

export function makeWaterLook() {
  const L = WATER_LOOK, V2 = (a, b) => new THREE.Vector2(a, b), V3 = (a, b, c) => new THREE.Vector3(a, b, c), V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
  const uniforms = {
    uRipple: { value: makeRipples() },
    uSeaShallow: { value: ink(L.sea[0]) }, uSeaDeep: { value: ink(L.sea[1]) }, uLakeShallow: { value: ink(L.lake[0]) }, uLakeDeep: { value: ink(L.lake[1]) }, uRiverShallow: { value: ink(L.river[0]) }, uRiverDeep: { value: ink(L.river[1]) },
    uWaterEdge: { value: ink(L.edge) }, uWaterFoam: { value: ink(L.foam) }, uWaterSky: { value: new THREE.Color() },
    uWaterFall: { value: V3(L.fall.sea, L.fall.lake, L.fall.river) }, uSurf: { value: V4(L.surf.reach, L.surf.apart, L.surf.speed, L.surf.share) },
    uSparkle: { value: V4(L.sparkle.size, L.sparkle.drift, L.sparkle.even, L.sparkle.toward) }, uSparkleSharp: { value: L.sparkle.sharp },
    uRippleSet: { value: V4(L.ripple.size[0], L.ripple.size[1], L.ripple.drift, L.ripple.tip) }, uSwell: { value: V3(L.swell.size, L.swell.drift, L.swell.depth) },
    uRun: { value: V2(L.run.reach, L.run.turn) }, uWaterSkyShare: { value: V2(L.sky.down, L.sky.glance) },
    uWaterClear: { value: L.clear }, uWaterEdgeWide: { value: L.edgeWide }, uWaterShadow: { value: L.shadow }, uWaterCloud: { value: L.cloud },
  };
  // the sky as water shows it: the horizon's colour for the hour (sky.js's; the sky light's own colour without it), a little brighter than the sky's light makes white paper
  const setSun = (sky) => { uniforms.uWaterSky.value.copy(sky.horizon || sky.hemi.color).multiplyScalar(sky.hemi.intensity / Math.PI * L.sky.bright); };
  return { glsl: WATER_GLSL, uniforms, setSun };
}
