// STORYBOOK PEAKS: a range style. Mountain country as a children's atlas draws it: a chain of chunky, friendly
// peaks, each one easy to count, snow-capped where the range is high, standing on a broad smooth swell. They are
// not the real ridges and are not meant to be taken for them: the range is where the real one is, high where it is
// high and wide where it is wide, but its peaks are stamped, not surveyed. The five volcanoes (and Hood over the
// Oregon line) are the heroes: smooth, big, each in its true place and with its own character.
//
// The heights are made in six steps, all of them on G:
//   1. reach    how far the style has its way at each cell: none below STORY.edge[0] of mtn, all of it from edge[1]
//   2. swell    the land smoothed over a few km and its upper part lowered: a broad soft swell for the peaks to
//               stand on (inside each volcano's foot it is levelled, so the cone rises from flat ground; along the
//               Columbia Gorge it is raised, so the river has high ground to cut its gorge through)
//   3. ridges   each long ridge of the Yakima fold belt (a range in the landmarks with north and south widths) is laid
//               as a row of long low loaves along its crest, steep on the north and gentle on the south: ridges, not alps
//   4. cones    each volcano as itself: Rainier a broad glaciated dome with Little Tahoma on its shoulder, Adams flat-
//               topped, Baker and Hood steep white cones, Glacier Peak small and tucked into the crest, St Helens cut
//               off with its crater open to the north
//   5. peaks    the named summits first, then spots on a jittered grid, the highest first, each kept only if no peak
//               already stands nearer than STORY.peaks.gap (closer in jagged country than in gentle): each a rounded
//               pyramid with three to six buttresses and its top a little off the middle of its foot, as tall as the
//               real ground near it is high (taller still near a crest line, and a few of them big ones, for a rhythm
//               of big and small), kept under the canyon the page will cut round a river or a lake, and none where a
//               volcano, a highway, the water, a real valley floor or a fold ridge has the ground
//   6. made     the swell and what stands on it, given to the land as far as `reach` says; near water the ground is
//               never left lower than the plain land or than a gentle bank up from that water, so no lake or river
//               ends up on a shelf, and by a river never higher than the plain land or a gentle gully down to it (the
//               page lets the first km of a river through uncut, which would leave a volcano's streams on its flanks)
// The peaks join each other by a smooth highest-of-the-two, so between two of them lies a soft open saddle.
//
// Each peak's snow line (high peaks white over a share of their height, the low ones only rocky on top or not even
// that), the buttress it is on, and how tall it is are written into the style's own picture, which the paint reads:
// snow very white with a crisp scalloped edge reaching down the buttresses, a warm grey rock band under it, a meadow
// band, deep green skirts, and the sides away from the sun turned bluish.
//
//   info: { id, name, blurb }
//   shape(ctx) -> Float32Array on G: the land's heights before the page cuts roads, water and shores into them
//   paint: { glsl, uniforms, map }: the colouring of mountain country (ground.js's range paint hook); map is filled
//     by shape(ctx): R the snow line (m / 4800), G how far on a buttress (0..1), B the peak's height over its foot
//     (m / 4000), A unused
//   STORY: every number of the look. Its heights in map units were set on the map's first curve: they follow the
//     panel's Relief (proj.js's tallness), as the volcanoes and the peaks drawn from true heights do (ctx.lift)
import * as THREE from 'three';
import { ink } from '../sky.js';
import { KIND } from '../water.js';
import { LAND } from '../land.js';
import { tallness } from '../proj.js';

export const info = { id: 'storybook', name: 'Storybook peaks', blurb: 'A chain of chunky snow-capped peaks, like a children\'s atlas' };

// every number that shapes the look
export const STORY = {
  seed: 11,                                            // a different seed is a different (equally good) range
  edge: [0.08, 0.55],                                  // the style comes in from this much of mtn and has the ground wholly from that
  swell: { blur: 12, floor: 600, lower: 0.25 },        // (cells: 6 km) how widely the land is smoothed; the swell's height over `floor` m is lowered by this share (2026-12-01: was 3 km; wider, so the ground between the mountains is smooth slopes, not a crinkle of little ridges)
  peaks: {
    pitch: 3.5,                                        // (km) the grid the spots are tried on
    jitter: 0.4,                                       // how far a spot moves off its grid point, as a share of the pitch
    gap: [16, 13],                                     // (km) the least distance between two tops in gentle country and in jagged country (2026-12-01, to Jacob's eye: fewer, broader mountains rather than a crowd of small sharp ones; was 8.2, 6)
    jag: [650, 1500],                                  // (m of relief within 5 km) gentle up to the first, wholly jagged from the second (the North Cascades)
    mtn: 0.45,                                         // no peak stands where mtn is under this
    look: 2.5,                                         // (km) a peak is as tall as the highest real ground within this of its top
    more: 1.2,                                         // (map units) and this much taller again where the country is wholly mountain (so the lower ranges have peaks too)
    valley: -0.5,                                      // (map units) no peak stands where the real ground is this much lower than the swell round it: the big valleys are left open
    least: 0.6,                                        // (map units) a peak that would stand less than this over the swell is not made
    size: [7.0, 12.0],                                 // (km) the radius of a peak's foot: a low one, a tall one (seven map units over its swell). Wide, so each mountain fills the ground a cluster of small ones did, at about the same height (was 4, 7)
    vary: 0.35,                                        // how much the height and the size are let wander, peak to peak (a share)
    buttresses: [4, 7],                                // the fewest and the most buttresses a peak has
    spread: [0.88, 0.3],                               // the foot reaches this share of the radius between buttresses, and this much more along one (2026-12-01, to Jacob's eye: was 0.55, 0.7, which cut deep valleys between the buttresses and made stars; now nearer a cone)
    lean: 0.25,                                        // how far off the middle of its foot a top may stand (shorter and steeper on that side)
    tip: [0.2, 0.14],                                  // how rounded the top is, in gentle and in jagged country (a share of the radius; 2026-12-01: was 0.42, 0.3, which with broad feet read flat-topped)
    flare: [1.45, 1.65],                               // how much the flanks hollow toward the foot, gentle and jagged (over 1 the flanks curve in and the top stands steep, as a volcano's; under 1 they bulge into a dome: 2026-12-01, to Jacob's eye, steeper: was 0.85, 1)
    blend: 1.0,                                        // (map units) how softly two peaks meet: the saddle is rounded over about this much height
    road: 0.55,                                        // no peak's top stands where a highway pulls the ground this much or more (land.road.pull)
    water: 1.5,                                        // (km) nor this close to water
    under: 0.3,                                        // (map units) and none is taller than this under the canyon the page cuts round a river or a lake (land.js's LAND.wall)
    named: 1.0,                                        // a named summit stands at this share of its true height (lifted)
    heroes: { 'Mount Olympus': 1.15 },                 // and these this much taller and wider again: Olympus over its ring of peaks
    major: [0.3, 1.15, 1.1, 1.1],                      // a share of the peaks are big ones, this much wider, taller and further from the next; the rest a little smaller (1.05 over the same): a rhythm of big and small
  },
  crest: { boost: 0.14, reach: 14 },                   // a peak within `reach` km of a crest line stands up to `boost` taller
  snow: { from: 2050, full: 3000, cap: [-0.25, 0.5], spare: 250 },   // (2026-12-01, to Jacob's eye: was 1450, 2700, and the snow came too low: the smaller peaks are green now) (m) a peak whose top is at `from` has its snow line `cap[0]` of its height ABOVE the top (so rock only, no snow), and `spare` m more; one at `full` is white over the top cap[1] of it
  gorge: { rise: 1.6, reach: 12 },                     // the Columbia Gorge (a feature in the landmarks): the swell raised this much (map units) along it, out to `reach` km, for the river to cut its gorge through
  ridges: { step: 3, along: 3.8, north: [0.4, 1.4, 3], south: [0.55, 2, 7], lift: 1.35, more: 0.5, zone: 3.5, spurs: ['Wenatchee Mountains'] },   // the fold belt: a loaf every `step` km, `along` km long each way; across: a share of the landmark's width, at least and at most (km), north and south; the real crest's height over the swell times `lift`, and `more` (map units); no other peak within `zone` km of one
  bank: { slope: 0.9, reach: 3 },                      // near water the ground is at least the water's level and `slope` more a km (but never above the plain land): in full to half of `reach` km, not at all past it
  carve: { depth: 0, slope: 0.6, reach: 2.5 },         // and by a river or a lake no higher than the plain land or the water's level, `depth` and `slope` more a km, whichever is higher (the page spares the first km of a river from its canyons, so that a volcano can stand where its rivers rise: this cuts them a gully down the cone instead)
  potato: 1.2,                                         // on the lowest tier (a point every km) the peaks are this much bigger and further apart, so each still has points enough to be a peak
  // each volcano by its name in the landmarks: its foot's radius (km), its height as a share of its true one (lifted),
  // how rounded its top (tip) and how hollow its flanks (flare), ribs (glaciers and cleavers: how many, how deep),
  // a flat top at this share of its height, how near its top other peaks may stand (a share of the foot), the snow's
  // share of its height, and anything of its own
  volcanoes: {
    'Mount Rainier': { foot: 18, top: 1, tip: 0.5, flare: 1.7,  ribs: [11, 0.1], clear: 0.8, snow: 0.6, bumps: [[3.2, 1.0, 1.3, 2.3]] },   // bumps: [east, south (km from the top), height (map units), radius (km)]: Little Tahoma
    'Mount Adams': { foot: 13, top: 1, tip: 0.36, flare: 1.6, ribs: [9, 0.08], flat: 0.84, clear: 0.8, snow: 0.56 },
    'Mount Baker': { foot: 10, top: 1, tip: 0.12, flare: 1.75, ribs: [9, 0.1], clear: 0.8, snow: 0.62 },
    'Glacier Peak': { foot: 9, top: 1, tip: 0.14, flare: 1.6, ribs: [7, 0.1], clear: 0.85, snow: 0.52 },
    'Mount Hood': { foot: 9, top: 1, tip: 0.07, flare: 1.9, ribs: [8, 0.12], clear: 0.8, snow: 0.55 },
    'Mount St. Helens': { foot: 9, top: 1, tip: 0.05, flare: 1.45, ribs: [8, 0.06], clear: 0.8, snow: 0.18, cut: 0.76, crater: { r: 2.3, depth: 0.42, open: 3.5, drop: 2.2 }, ash: [2.5, 7.5] },   // cut: the cone ends at this share of the height it would have reached; crater: its radius (km), how deep (a share of the cone's height), how far it runs open to the north (km), and how far its floor falls along that (map units); ash: the pumice grey's middle, this many km north of the top, and its radius (km)
  },
};

// THE PAINT (ground.js's range paint hook). The colours are as they should show on screen (sky.js's ink)
export const paint = {
  map: null,                                           // (made by shape)
  uniforms: {
    kSnow: { value: ink('#f8fbff') }, kSnowShade: { value: ink('#c4d4f0') },   // snow in the sun, and on the side away from it
    kRock: { value: ink('#aaa198') }, kRockShade: { value: ink('#7a6f6a') },   // the warm grey rock band, lit and in its cracks
    kMeadow: { value: ink('#8cb455') },                                     // the band of meadow between the rock and the trees
    kForest: { value: ink('#1d7a3a') }, kForestDry: { value: ink('#4f8a3a') },   // the skirts: deep green on the wet west, an olive green on the dry east
    kAsh: { value: ink('#a29b90') },                                        // St Helens' pumice
    kTint: { value: new THREE.Vector3(0.66, 0.8, 1.16) },                   // what the side away from the sun is multiplied by: bluer
    kLine: { value: new THREE.Vector4(0.08, 60, 0.13, 0.12) },              // the snow reaches this share of its peak's height further down a buttress; its edge waves this many m; the rock band and the meadow band under it, as shares of the peak's height
    kSkirt: { value: new THREE.Vector4(0.75, 0.75, 0, 0) },                 // how far forest is painted the skirts' green; how far the side away from the sun is tinted
    kCrag: { value: new THREE.Vector4(0.36, 0.46, 0.45, 1.0) },              // on the big mountains snow lies on the gentler ground and the steep faces show bare rock, as on Rainier (2026-12-01, to Jacob's eye): bare from this slope, wholly bare by this (0 level, 1 sheer); how much the line wanders (noise); how bare at most
    kCragRise: { value: new THREE.Vector2(1500, 2600) },                    // (m) a peak this tall over its foot begins to show bare faces, and shows them wholly from this (the small peaks keep plain caps)
    kSpeck: { value: new THREE.Vector4(0.16, 0.85, 0.3, 0.35) },
    kSpeckHigh: { value: new THREE.Vector2(900, 1900) },
    kJag: { value: new THREE.Vector2(380, 1.6) },                           // (2026-12-02, to Jacob's eye: speckled, not solid lines) every band's edge broken by at least this many m; the meadow's edge this much more                     // (m) and on any mountain ground the speckle comes in from this high, in full from this              // rock speckled down the peaks' sides (2026-12-01): how far the speckle breaks the rock band's edge (a share of the peak's height); how far under the meadow it reaches; the slope it starts at; how fast it thins going down
    kHelens: { value: new THREE.Vector4(-99.75, 117.25, 7.5, 0) },          // the middle of St Helens' grey (x, z km) and its radius (km); set by shape from the landmarks and STORY's `ash`
  },
  glsl: /* glsl */`
    uniform vec3 kSnow, kSnowShade, kRock, kRockShade, kMeadow, kForest, kForestDry, kAsh, kTint;
    uniform vec4 kLine, kSkirt, kHelens, kCrag, kSpeck;
    uniform vec2 kCragRise, kSpeckHigh, kJag;
    // a crisp edge where v crosses 0, smoothed over one pixel so it never stair-steps
    // (no wider than 20 m: where one peak's snow line gives way to the next the line itself jumps, and must not smear)
    float storyEdge(float v) { float e = clamp(fwidth(v), 0.5, 20.0); return smoothstep(-e, e, v); }
    vec3 rangePaint(vec3 cover, float y, float metres, float slope, vec3 n, vec2 p, float mtn, vec4 own) {
      float line = own.r * 4800.0, lobe = own.g, rise = own.b * 4000.0;
      // which way the ground faces: away from the sun is the shadow side (level ground is neither)
      vec2 sun = uSunDir.xz / max(length(uSunDir.xz), 1e-3);
      float away = smoothstep(0.05, 0.42, -dot(n.xz, sun));
      // the bands, each under the last: snow (reaching down the buttresses, its edge waved a little), rock, meadow
      float snowAt = line - kLine.x * rise * sqrt(lobe) + kLine.y * (vnoise(p * 1.7) - 0.5);
      float wanderS = kCrag.z * (fbm(p * 0.6) - 0.5) + 0.8 * kCrag.z * (vnoise(p * 1.25) - 0.5);
      float rockAt = snowAt - kLine.z * rise, meadowAt = rockAt - kLine.w * rise, soft = 25.0 + 0.03 * rise;
      float jag = max(kSpeck.x * rise, kJag.x);         // (how far each band's edge is broken, in metres: a share of the peak's height, never under kJag.x, so small peaks' edges are broken too)
      float fine = vnoise(p * 4.5 + 2.3) - 0.5 + 0.5 * (vnoise(p * 9.0 + 5.1) - 0.5);   // (a finer speckle, a few hundred m, so even a small peak's bands break up)
      float snow = storyEdge(metres - snowAt + jag * (wanderS + 0.9 * fine));   // (its lower edge broken by the speckle, so the snow ends in patches, not a clean white rim: 2026-12-02, to Jacob's eye)
      // the speckle of bare rock, about a km across, broken by noise at two sizes; steeper ground shows more of it
      float wander = wanderS;
      // the rock band's lower edge is broken by the same speckle (no ruled line), and under it, on every peak, big
      // or small, the speckle reaches on down the upper slopes, thinning out through the meadow into the forest
      // (2026-12-01, to Jacob's eye: rock specks on the smaller mountains too, in the band's own grey)
      float rock = smoothstep(rockAt - soft, rockAt + soft, metres + 40.0 * (gGrain.a - 0.5) + jag * (wander + 0.6 * (vnoise(p * 2.9 + 7.3) - 0.5) + 0.9 * fine));
      float up = max(smoothstep(meadowAt - kSpeck.y * rise, rockAt, metres), smoothstep(kSpeckHigh.x, kSpeckHigh.y, metres) * smoothstep(0.3, 0.7, mtn));   // (by its own peak's bands, or on any high mountain ground: the hills between the peaks have none of their own)
      float speck = smoothstep(kSpeck.z, kSpeck.z + 0.1, slope + wander + kSpeck.w * (up - 1.0)) * smoothstep(0.0, 0.25, up);
      rock = max(rock, speck);
      float meadow = smoothstep(meadowAt - 1.5 * soft, meadowAt + soft, metres + jag * kJag.y * (fbm(p * 0.8 + 3.1) - 0.5 + 0.6 * (vnoise(p * 3.4 + 1.7) - 0.5)));   // (the meadow's edge speckled into the forest as well)
      // the skirts: forest painted one deep green (olive in the dry east), its crowns kept; the real glaciers under the bands are the skirts' too
      vec3 forest = mix(kForestDry, kForest, clamp(gWet + 0.5 * gCover.r, 0.0, 1.0)) * (0.88 + 0.24 * gGrain.r);
      vec3 c = mix(cover, forest, iceIn(cover));
      c = mix(c, forest, kSkirt.x * clamp(1.5 * gCover.r, 0.0, 1.0));
      c = mix(c, kMeadow * (0.9 + 0.2 * gGrain.g), 0.7 * meadow);
      c = mix(c, mix(kRockShade, kRock, 0.7 + 0.3 * gGrain.a), rock);
      // St Helens: pumice grey round the crater and out over the blast zone to the north
      vec2 h = (p - kHelens.xy) / kHelens.z; h.y = h.y > 0.0 ? h.y * 1.5 : h.y * 0.75;
      c = mix(c, kAsh * (0.92 + 0.16 * gGrain.a), 0.85 * (1.0 - smoothstep(0.6, 1.0, length(h))));
      c *= mix(vec3(1.0), kTint, kSkirt.y * away);
      // the big mountains' bare faces: within the snow, the steep ground shows rock, its edge broken by noise at two sizes
      // (a couple of km and a km), so the ice lies in fields and tongues on the gentler ground between dark crags
      // (a little more along the ribs between the buttresses, as on a volcano's ridges; mostly chaos: 2026-12-01, to Jacob's
      // eye, ribs alone read as an umbrella, the speckle as rock and snow; the speckle about a km across, not a few hundred m)
      float bare = smoothstep(kCrag.x, kCrag.y, slope + 0.12 * (1.0 - lobe) + wander) * kCrag.w * smoothstep(kCragRise.x, kCragRise.y, rise);
      vec3 cliff = mix(kRock, kRockShade, 0.3 + 0.55 * away) * (0.88 + 0.24 * gGrain.a);   // (the rock band's own grey, so the crags in the snow and the band below are one rock)
      vec3 ice = mix(kSnow, kSnowShade, 0.8 * away);
      return mix(c, mix(ice, cliff, bare), snow);
    }`,
};

// a whole-number spot and a seed scrambled into 0..1 (the same on every machine)
const hash = (a, b, s) => {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul((s + STORY.seed) | 0, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const TAU = 2 * Math.PI, BUCKET = 30;                  // (km: wider than the widest gap a peak keeps round it)
// the smooth higher of two heights, rounded over k (k 0: the plain higher)
const smax = (a, b, k) => { if (k <= 0) return a > b ? a : b; const t = Math.min(1, Math.max(0, 0.5 + 0.5 * (b - a) / k)); return a + (b - a) * t + k * t * (1 - t); };
const smin = (a, b, k) => -smax(-a, -b, k);
// a peak's profile: 1 at its top, 0 at its foot (t: the distance out over the foot's radius there); `tip` rounds the
// top over that share of the radius, `flare` over 1 hollows the flanks toward the foot
const profile = (t, tip, flare) => {
  if (t >= 1) return 0;
  const r = (Math.sqrt(t * t + tip * tip) - tip) / (Math.sqrt(1 + tip * tip) - tip);
  return Math.pow(1 - r, flare);
};
// how far a point is from a line of points, in km
const fromLine = (line, x, z) => {
  let best = Infinity;
  for (let a = 0; a + 1 < line.length; a++) {
    const [ax, az] = line[a], ux = line[a + 1][0] - ax, uz = line[a + 1][1] - az, len2 = ux * ux + uz * uz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / len2)) : 0, dx = x - ax - ux * t, dz = z - az - uz * t, d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
};

// BUTTRESSES: `count` of them round a peak, each a little off its even share of the circle and of its own strength
// (seeded by the whole numbers a, b): -> (angle) => 0..1, how far that way lies along a buttress (1 on its crest)
const buttresses = (count, a, b, width) => {
  const turn = hash(a, b, 9) * TAU, angle = new Float32Array(count), strength = new Float32Array(count), half = TAU / count * width;
  for (let i = 0; i < count; i++) { angle[i] = turn + TAU * (i + 0.6 * (hash(a, b, 20 + i) - 0.5)) / count; strength[i] = 0.6 + 0.4 * hash(a, b, 40 + i); }
  return (theta) => {
    let on = 0;
    for (let i = 0; i < count; i++) { let d = theta - angle[i]; d -= TAU * Math.round(d / TAU); const q = d / half; if (q * q < 1) { const v = (1 - q * q) * (1 - q * q) * strength[i]; if (v > on) on = v; } }
    return on;
  };
};

const CRAG = [paint.uniforms.kCrag.value.x, paint.uniforms.kCrag.value.y];   // (the slopes the bare faces were set at, on the map's first curve)

// what shape(ctx) keeps from one call to the next (so switching back and forth makes no new arrays of a million)
let keep = null;

export function shape(ctx) {
  const { G: { w, h, cell }, base, mtn, relief, road, shore, lift, unlift } = ctx, { blur, smooth, lerp } = ctx.fields;
  const n = w * h, S = STORY, P = S.peaks, big = ctx.tier === 'potato' ? S.potato : 1, marks = ctx.landmarks || { peaks: [], ranges: [] };
  const up = tallness();                               // (what STORY's heights in map units are multiplied by at this relief)
  if (!keep) keep = { out: new Float32Array(n), add: new Float32Array(n), reach: new Float32Array(n), owner: new Int32Array(n), lobe: new Float32Array(n), fold: new Float32Array(n), px: new Uint8Array(4 * n) };
  const { out, add, reach, owner, lobe, fold, px } = keep;
  add.fill(0); owner.fill(-1); lobe.fill(0); fold.fill(0);
  const iOf = (x) => (x - ctx.xOf(0)) / cell, jOf = (z) => (z - ctx.zOf(0)) / cell, X = ctx.xOf(0), Z = ctx.zOf(0);
  const cellAt = (x, z) => { const i = Math.round(iOf(x)), j = Math.round(jOf(z)); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
  const made = [];                                     // every peak, cone and loaf made: { line, riseM } (its snow line and height, m) for the paint

  // the highest real ground within r km of a place (map units)
  const highest = (x, z, r) => {
    const i0 = Math.max(0, Math.floor(iOf(x - r))), i1 = Math.min(w - 1, Math.ceil(iOf(x + r))), j0 = Math.max(0, Math.floor(jOf(z - r))), j1 = Math.min(h - 1, Math.ceil(jOf(z + r)));
    let top = -Infinity;
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * w + i0; i <= i1; i++, k++) if (base[k] > top) top = base[k];
    return top;
  };
  // the cells within r km of a place, each handed over with its offset (km east, km south) and its distance
  const forCells = (x, z, r, fn) => {
    const i0 = Math.max(0, Math.ceil(iOf(x - r))), i1 = Math.min(w - 1, Math.floor(iOf(x + r))), j0 = Math.max(0, Math.ceil(jOf(z - r))), j1 = Math.min(h - 1, Math.floor(jOf(z + r)));
    for (let j = j0; j <= j1; j++) {
      const dz = Z + j * cell - z;
      for (let i = i0, k = j * w + i0; i <= i1; i++, k++) { const dx = X + i * cell - x, d = Math.sqrt(dx * dx + dz * dz); if (d < r) fn(k, dx, dz, d); }
    }
  };

  // 1. REACH
  for (let k = 0; k < n; k++) reach[k] = smooth(S.edge[0], S.edge[1], mtn[k]);

  // 2. THE SWELL: the land smoothed (`soft`), and its height over the floor lowered as far as the style has its way
  const soft = blur(base, w, h, S.swell.blur), swell = new Float32Array(soft), floor = lift(S.swell.floor);
  for (let k = 0; k < n; k++) if (swell[k] > floor) swell[k] -= S.swell.lower * reach[k] * (swell[k] - floor);
  const volcanoes = marks.peaks.filter((p) => S.volcanoes[p.name]).map((p) => ({ ...S.volcanoes[p.name], name: p.name, x: p.x, z: p.z, elev: p.elev }));
  for (const v of volcanoes) {                         // levelled inside each volcano's foot, at the height round its edge
    let sum = 0, count = 0;
    for (let a = 0; a < 24; a++) { const k = cellAt(v.x + v.foot * Math.cos(a * TAU / 24), v.z + v.foot * Math.sin(a * TAU / 24)); if (k >= 0) { sum += swell[k]; count++; } }
    v.level = count ? sum / count : ctx.at(swell, v.x, v.z);
    forCells(v.x, v.z, v.foot, (k, dx, dz, d) => { swell[k] = lerp(v.level, swell[k], smooth(0.7 * v.foot, v.foot, d)); });
  }

  const gorge = (marks.features || []).find((f) => f.kind === 'gorge' && f.line);
  if (gorge) {                                         // (the nearest the line comes to each cell, then the swell raised by it)
    const near = new Float32Array(n).fill(Infinity), line = gorge.line;
    for (let a = 0; a + 1 < line.length; a++) {
      const [ax, az] = line[a], [bx, bz] = line[a + 1], ux = bx - ax, uz = bz - az, len2 = ux * ux + uz * uz;
      forCells((ax + bx) / 2, (az + bz) / 2, S.gorge.reach + Math.sqrt(len2) / 2, (k, dx, dz) => {
        const px = dx + (bx - ax) / 2, pz = dz + (bz - az) / 2, t = len2 > 0 ? Math.min(1, Math.max(0, (px * ux + pz * uz) / len2)) : 0, d = Math.hypot(px - ux * t, pz - uz * t);
        if (d < near[k]) near[k] = d;
      });
    }
    for (let k = 0; k < n; k++) if (near[k] < S.gorge.reach) swell[k] += up * S.gorge.rise * reach[k] * (1 - smooth(0.4 * S.gorge.reach, S.gorge.reach, near[k]));
  }

  // a height laid over what is there: the smooth higher of the two; the cell is this one's if it is the higher
  const lay = (k, v, id, buttress, soft) => {
    const a = add[k];
    if (v > a) { owner[k] = id; lobe[k] = buttress; }
    add[k] = smax(a, v, Math.min(soft, a, v));
  };
  // what the paint needs of a peak: its snow line (m) from how high its top is, or the share given
  const paintOf = (topY, footY, share) => {
    const topM = unlift(topY), riseM = Math.max(1, topM - unlift(footY)), cap = share != null ? share : lerp(S.snow.cap[0], S.snow.cap[1], smooth(S.snow.from, S.snow.full, topM));
    return { line: topM - cap * riseM + S.snow.spare * (1 - smooth(0, 0.15, cap)), riseM };   // (spare: a top that should have no snow keeps none where a neighbour's smooth join lifts it a little)
  };

  // 3. THE FOLD RIDGES: long low loaves down each crest, steep north and gentle south
  const R = S.ridges;
  for (const range of marks.ranges) {
    if (!range.crest || !range.north || R.spurs.includes(range.name)) continue;
    const pts = range.crest;
    for (let a = 0; a + 1 < pts.length; a++) {
      const [ax, az] = pts[a], [bx, bz] = pts[a + 1], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.round(len / R.step)), ux = (bx - ax) / len, uz = (bz - az) / len;
      const north = Math.min(R.north[2], Math.max(R.north[1], R.north[0] * lerp(range.north[a], range.north[a + 1], 0.5)));
      const south = Math.min(R.south[2], Math.max(R.south[1], R.south[0] * lerp(range.south[a], range.south[a + 1], 0.5)));
      for (let s = a ? 1 : 0; s <= steps; s++) {
        const x = ax + (bx - ax) * s / steps, z = az + (bz - az) * s / steps, c = cellAt(x, z);
        if (c < 0) continue;
        const top = swell[c] + (Math.max(0, highest(x, z, 1.5) - swell[c]) * R.lift + up * R.more) * (1 + S.peaks.vary * 0.5 * (hash(a, s, 3) - 0.5)), rise = top - swell[c], id = made.length;
        made.push(paintOf(top, swell[c]));
        // (in the loaf's own frame: `along` the crest, and across it to the north or the south of it)
        forCells(x, z, Math.max(R.along, south) * 1.6 + R.zone, (k, dx, dz) => {
          const al = (dx * ux + dz * uz) / R.along, cr = dz * ux - dx * uz, ac = ux >= 0 ? cr : -cr;   // ac: + to the south of the crest
          const t = Math.sqrt(al * al + (ac > 0 ? ac / south : ac / north) ** 2);
          if (t < 1) lay(k, rise * profile(t, 0.3, 1.1), id, 0, up * P.blend);
          const zone = 1 - smooth(1, 1 + R.zone / Math.min(north, south), t);
          if (zone > fold[k]) fold[k] = zone;
        });
      }
    }
  }

  // 4. THE VOLCANOES
  const peakAt = [];                                   // the tops made so far, for the gaps: [x, z, gap (km)]
  for (const v of volcanoes) {
    const id = made.length, top = lift(v.elev) * v.top, cut = v.cut || 1, apex = v.level + (top - v.level) / cut, rise = apex - v.level;
    made.push(paintOf(top, v.level, v.snow));
    const ribs = buttresses(v.ribs[0], Math.round(v.x * 8), Math.round(v.z * 8), 0.5), crater = v.crater;
    forCells(v.x, v.z, v.foot * (1 + v.ribs[1]), (k, dx, dz, d) => {
      const rib = ribs(Math.atan2(dz, dx)), t = d / (v.foot * (1 + v.ribs[1] * (rib - 0.5)));
      let y = rise * profile(t, v.tip, v.flare);
      if (v.flat) y = smin(y, v.flat * rise, 0.08 * rise) / v.flat;          // (a plateau, its edge rounded)
      if (cut < 1) y = smin(y, top - v.level, 0.04 * rise);                  // (the cone cut off at its rim)
      if (crater) {                                                          // a bowl at the top, run on out to the north
        const run = Math.min(1, Math.max(0, -dz / crater.open)), sx = dx, sz = dz + run * crater.open, s = Math.sqrt(sx * sx + sz * sz) / crater.r;
        const bottom = (top - v.level) * (1 - crater.depth) - up * crater.drop * run;
        y = smin(y, bottom + (top - v.level) * crater.depth * 1.3 * s * s, 0.3 * up);
      }
      for (const [bx, bz, bh, br] of v.bumps || []) { const e = Math.hypot(dx - bx, dz - bz) / br; if (e < 1) y += up * bh * profile(e, 0.3, 1.2); }
      if (t < 1 || y > 0) lay(k, Math.max(0, y), id, rib, 0);
    });
    peakAt.push([v.x, v.z, v.foot * v.clear]);
  }

  // 5. THE PEAKS: the named ones first, then the spots on the grid, highest first
  // (the height the page's canyons let the ground stand at, by the nearest river or lake: LAND.wall, as land.js has it)
  const canyon = (c) => { const W = LAND.wall, d = Math.max(0, shore.d[c]), past = Math.max(0, d - W.free); return base[c] + up * (W.foot + W.slope * d + W.open * past * past); };   // (land.js's cap, at this relief)
  // (the tops made, in squares of BUCKET km, so a spot asks only the squares round it whether it has room)
  const across = Math.ceil(w * cell / BUCKET) + 1, buckets = Array.from({ length: across * (Math.ceil(h * cell / BUCKET) + 1) }, () => []);
  const bucketOf = (x, z) => Math.floor(Math.max(0, z - Z + cell) / BUCKET) * across + Math.floor(Math.max(0, x - X + cell) / BUCKET);
  const room = (x, z, gap) => {
    const b = bucketOf(x, z);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const near = buckets[b + dj * across + di]; if (!near) continue;
      for (let m = 0; m < near.length; m += 3) if (Math.hypot(x - near[m], z - near[m + 1]) < Math.max(gap, near[m + 2])) return false;
    }
    return true;
  };
  for (const [x, z, gap] of peakAt) buckets[bucketOf(x, z)].push(x, z, gap);
  const crests = marks.ranges.filter((r) => r.crest && (r.west || R.spurs.includes(r.name))).map((r) => r.crest);
  const spots = [];
  const tryAt = (x, z, named, top) => {
    const c = cellAt(x, z);
    if (c < 0 || mtn[c] < P.mtn * (named ? 0.6 : 1) || fold[c] > 0.05 || road.pull[c] >= P.road || shore.d[c] < P.water || (!named && base[c] - soft[c] < up * P.valley)) return;
    const jag = smooth(P.jag[0], P.jag[1], relief[c]), near = crests.length ? Math.min(...crests.map((l) => fromLine(l, x, z))) : Infinity;
    const ix = Math.round(x * 8), iz = Math.round(z * 8), vary = (s) => 1 + P.vary * (hash(ix, iz, s) - 0.5);
    if (top == null) top = swell[c] + ((highest(x, z, P.look) - swell[c]) * (1 + S.crest.boost * (1 - smooth(0, S.crest.reach, near))) + up * P.more * mtn[c]) * vary(1);
    if (named) top = swell[c] + (top + up * P.more * mtn[c] - swell[c]) * named;
    const major = named || hash(ix, iz, 12) < P.major[0], [, , tall, apart] = P.major;
    if (!named) top = swell[c] + (top - swell[c]) * (major ? tall : 1.05 / tall);
    if (shore.kind[c] === KIND.river || shore.kind[c] === KIND.lake) top = Math.min(top, canyon(c) - up * P.under);   // (under the river's canyon: a top the page cut off would be a flat white table)
    spots.push({ x, z, c, jag, named, major, top, rank: named ? Infinity : ctx.at(base, x, z) + 0.3 * hash(ix, iz, 2), gap: lerp(P.gap[0], P.gap[1], jag) * big * vary(4) * (major ? apart : 1) });
  };
  for (const p of marks.peaks) if (!S.volcanoes[p.name] && p.kind === 'peak') tryAt(p.x, p.z, P.heroes[p.name] || 1, lift(p.elev) * P.named);
  const dz = P.pitch * Math.sqrt(3) / 2;
  for (let row = 0, z = Z; z < Z + h * cell; row++, z += dz) for (let col = 0, x = X + (row % 2) * P.pitch / 2; x < X + w * cell; col++, x += P.pitch) {
    tryAt(x + P.jitter * P.pitch * (2 * hash(col, row, 5) - 1), z + P.jitter * dz * (2 * hash(col, row, 6) - 1), false);
  }
  spots.sort((a, b) => b.rank - a.rank);
  const kept = [];
  for (const s of spots) {
    if (s.top - swell[s.c] < up * P.least || !room(s.x, s.z, s.named ? s.gap * 0.6 : s.gap)) continue;   // (named summits keep a little room from each other too, or the North Cascades' many names crowd)
    kept.push(s); buckets[bucketOf(s.x, s.z)].push(s.x, s.z, s.named ? s.gap * 0.8 : s.gap);
  }
  for (const s of kept) {
    const rise = s.top - swell[s.c], ix = Math.round(s.x * 8), iz = Math.round(s.z * 8), id = made.length;
    made.push(paintOf(s.top, swell[s.c]));
    const r = lerp(P.size[0], P.size[1], smooth(up, 7 * up, rise)) * big * (1 + P.vary * (hash(ix, iz, 7) - 0.5)) * (s.named ? P.major[1] * s.named : s.major ? P.major[1] : 1.05 / P.major[1]);
    const on = buttresses(P.buttresses[0] + Math.floor(hash(ix, iz, 8) * (P.buttresses[1] - P.buttresses[0] + 1)), ix, iz, 0.42);
    const leanAt = hash(ix, iz, 10) * TAU, lean = P.lean * hash(ix, iz, 11), lx = Math.cos(leanAt), lz = Math.sin(leanAt);
    const tip = lerp(P.tip[0], P.tip[1], s.jag), flare = lerp(P.flare[0], P.flare[1], s.jag), [lo, more] = P.spread;
    forCells(s.x, s.z, r * (lo + more) * (1 + lean), (k, dx, dz, d) => {
      const b = on(Math.atan2(dz, dx)), toward = d > 0 ? (dx * lx + dz * lz) / d : 0, t = d / (r * (lo + more * b) * (1 - lean * toward));
      if (t < 1) lay(k, rise * profile(t, tip, flare), id, b, up * P.blend);
    });
  }

  // 6. MADE: the swell and what stands on it, as far as the style has its way; near water never sunk under the plain land
  for (let k = 0; k < n; k++) {
    const r = Math.max(reach[k], fold[k]);
    let y = base[k] + (swell[k] + add[k] - base[k]) * r;
    const d = shore.d[k];
    if (d < S.bank.reach) { const least = Math.min(base[k], shore.level[k] + up * S.bank.slope * Math.max(0, d)); if (y < least) y += (least - y) * (1 - smooth(0.5 * S.bank.reach, S.bank.reach, d)); }
    if (d < S.carve.reach && shore.kind[k] !== KIND.sea) { const most = Math.max(base[k], shore.level[k] + up * (S.carve.depth + S.carve.slope * Math.max(0, d))); if (y > most) y = most; }
    out[k] = y;
  }
  // the paint's picture: each cell's peak, if it is on one
  for (let k = 0, o = 0; k < n; k++, o += 4) {
    const id = owner[k];
    if (id < 0) { px[o] = 255; px[o + 1] = px[o + 2] = px[o + 3] = 0; continue; }
    const m = made[id];
    px[o] = Math.min(255, Math.max(0, Math.round(m.line / 4800 * 255))); px[o + 1] = Math.round(lobe[k] * 255);
    px[o + 2] = Math.min(255, Math.round(m.riseM / 4000 * 255)); px[o + 3] = 0;
  }
  paint.map = { data: px, filter: 'linear' };
  const helens = volcanoes.find((v) => v.ash);
  if (helens) paint.uniforms.kHelens.value.set(helens.x, helens.z - helens.ash[0], helens.ash[1], 0);
  // (the bare faces come with the slope, which the relief steepens: the slopes they start and end at are moved to
  // where the same ground lies at this relief, so a taller Rainier is no barer)
  const steep = (s0) => { const g = up * Math.sqrt(1 / ((1 - s0) * (1 - s0)) - 1); return 1 - 1 / Math.sqrt(1 + g * g); };
  paint.uniforms.kCrag.value.x = steep(CRAG[0]); paint.uniforms.kCrag.value.y = steep(CRAG[1]);
  return out;
}
