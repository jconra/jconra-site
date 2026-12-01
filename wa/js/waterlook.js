// THE WATER'S LOOK: what the ground's shader paints where the water picture says there is water. The ground is
// level there already (a vertex on water holds its water's level: land.js), so the sea, every lake and every river
// is flat at its own height for nothing, and all this module has to do is colour it. It is kept apart from the
// ground's shader so the water can be worked on alone: the ground calls waterLook() once a pixel and asks no more.
//
// The map is seen from high above, where true water would show little but its own dark colour (a calm sea mirrors
// two percent of the sky looking down), so the look is drawn, not simulated, from the things that tell water from
// blue paint in a photograph taken from a plane. A pixel, in order:
//   colour    by depth, from a shallow colour to a deep one, each kind of water its own pair: the Sound and the
//             straits a deep blue-green going teal over the shallows and tide flats, the open Pacific bluer and
//             darker past the shelf, lakes a calmer blue, rivers greener and lighter. A lake (or river) high in
//             mountain country takes the milky turquoise of glacial water, the higher the more. Over the shallows
//             the bed shows through, fading with depth (murky salt water hides it sooner than a clear lake)
//   waves     wave trains running with the wind (the same wind whose bands cross the grass: ground.js), read at two
//             sizes, each twice over in two layers that slide at their own pace, so the pattern changes as it
//             moves and never slides as one sheet. On a river the layers are carried down its course instead, in
//             two turns faded across each other so the pattern never smears, faster where the river is narrow
//   gusts     where the wind's bands and gusts are strong the waves stand up and the water roughens, where they
//             are weak it lies glassy: patches of movement tens of km across, drifting with the wind
//   sky       a share of the sky's colour mirrored on the waves (more at a glancing view), its colour the hour's:
//             the zenith's blue overhead, paler toward the horizon, warm toward a low sun, greyed under a cloud
//   sun       its glitter: a lobe of light round the sun's mirror image, as narrow as the waves allow (waves too
//             small to see on screen widen it instead of vanishing, so from far off the path is a broad sheen and
//             close up it breaks into the crests' own sparkle); a broad sheen on the waves' sunward slopes
//             everywhere; and close up, points of sparkle where two drifting scatters of seeds meet
//   surf      on the sea and on lakes with open water off the shore, lines of foam that run in toward the beach,
//             thin out and are broken along their length, a fresh pattern of breaks for each line
//   froth     white water where a river drops sharply (below a dam, over a fall): the fall is read off how the
//             water's level changes along the way it runs
//   shore     a darker band of wet sand along the sea's and the lakes' beaches, close up
// and it sits in the land's light like everything else: a hill's shadow and a cloud's fall across it, and outside
// Washington it is paled and greyed as the land there is.
//
//   WATER_GLSL: the text of
//     vec4 waterLook(vec2 p, vec3 world, vec3 toEye, vec4 w, vec2 body, vec3 bed, vec3 ground, vec4 here)
//       p: the place on the map (x east, z south; km);  world: the surface point;  toEye: a unit vector to the camera
//       w: the water picture's texel here, as water.js packs it: R = 0.5 + shore distance / 6 (km; under 0.5 is
//          water), G = sqrt(depth / 400) (m), B and A = 0.5 + 0.5 x the way the water runs (east, south)
//       body: (this water's level in map height, its kind: 1 sea, 2 lake, 3 river), from the mesh's aWater. Between
//          two waters it is somewhere between their two, so it is used as a blend and never compared
//       bed: the paint of the ground here (under water its bed; on the shore, the beach)
//       ground: the ground's unit normal here (land.texA's): under a river, which way and how steeply it falls
//       here: (the baked shade, 0 dark .. 1 lit;  the cloud's shadow, 0 none .. 1 full;  how mountainous, land.mtn;
//          how far inside Washington, 0 .. 1)
//       returns rgb: the water as it should appear, lit and ready for the tone curve; a: how much of the pixel is
//          water (0 land .. 1 water, soft across the shoreline), or on a wet beach how much darker sand to lay on it
//     It needs from the shader it is put into (ground.js's): uTime (s); uSunDir, uSunLight, uSkyUp (the sun's
//     and the sky's light, as the ground adds them up); uWater and uMap (the water picture and the rectangle: the
//     surf looks out across the water); windAt, windAmp, uCloudSet.y, uWindSet2 (the wind's bands and gusts, read
//     as the grass reads them); uHaze.w (how far water outside Washington is greyed); vnoise and unlift; the
//     derivatives, where the machine has them (without them the shoreline is a little softer, and the surf
//     comes in on every salt shore without looking out across the water); and, on a machine of the lowest tier,
//     LITE defined (one size of waves, no seeds of sparkle, surf on every salt shore, a river at one speed)
//   WATER_LOOK: every number and colour of the look;   WAVES: the waves' picture's own
//   makeWaterLook() -> { glsl, uniforms, setSun(sky) }
//     uniforms: this module's own, to be added to the material's (uRipple is its one picture)
//     setSun(sky): takes the sky's colours for the hour from sky.js's sky (its light's day: zenith, horizon and
//       toward the sun; and the sky light's strength)
import * as THREE from 'three';
import { ink } from './sky.js';

// every colour as it should show on screen (in open sun, looking down, before the sky's share and the sun's sheen
// are laid on it); lengths in km unless said
export const WATER_LOOK = {
  sea: ['#3d9e94', '#0c4c5c'],                         // salt water: over the shallows and tide flats (teal), over the deeps (the dark blue-green of the Sound)
  ocean: { colour: '#0b3a6c', from: 120, full: 400 },  // the open Pacific past the shelf: bluer and darker, coming in from `from` m deep, wholly by `full` (the picture holds no more)
  lake: ['#3f9cc4', '#175a88'],                        // lakes and reservoirs: a calmer blue
  river: ['#47a6ae', '#1f6f88'],                       // rivers: a little greener and lighter than the lakes they feed
  ice: ['#62c8bf', '#2a98a2'],                         // glacial water: milky turquoise
  glacial: { from: 250, full: 1000, mtn: [0.2, 0.65], river: 0.5 },   // (m) a lake turns glacial from this high to this; only in mountain country (land.mtn from, full); a river this much as far
  fall: { sea: 45, lake: 22, river: 4 },               // (m) the depth over which each goes most of the way from its shallow colour to its deep one
  floor: '#7f7a5c',                                    // what shows through the shallows: silt and gravel, never the land's paint (which under a river is forest crowns: 2026-12-01, to Jacob's eye)
  clear: { sea: 2.5, lake: 5, river: 1.6, ice: 1.2 },  // (m) the bed shows through about this much water: the Sound is murky, a lake clearer, glacial milk hardly at all
  waves: { size: [3.6, 1.05], drift: [0.03, 0.018], tip: [0.24, 0.1], turn: 33, shade: 1.6 },   // the two sizes of waves (km to one repeat of the picture); how fast they run downwind (km a second); how far their slopes tip the light; the second layer of each turned this far (degrees) off the wind, and 1.37 times the size; how strongly the waves shade the water's own colour (against the land's relief shading: 1)
  wind: [1, 0.85],                                     // the way the wind blows (east, south): the way the ground's wind bands roll (wind.js's first wave, rolling forward in ground.js)
  gusts: { calm: 0.45, windy: 1.5, paws: 0.45 },       // how far the waves stand up where the wind is calm, and in a strong gust; and how much more and less in the cat's paws, patches a km or two across
  run: { turn: 6, speed: 0.05, narrow: 0.5, most: 2.2 },   // a river's two turns, each this long (s); its waves carried at this speed (km a second), as many times faster as the river is narrower than `narrow` km a bank (at most `most`)
  sky: { down: 0.04, power: 4, bright: 1.3, gusts: 0.45, cloud: 0.4 },   // the sky's share looking straight down, and how fast it grows toward a glancing view (the power of 1 - cos); how bright the sky in the water is, against white paper under the sky's light; how much more (and less) of it a gust (and a calm) shows; how much of it a cloud overhead takes
  story: { glitter: 0.09, tight: 500, glow: 0.016, size: 2.6, up: 0.22 },   // A STORYBOOK SUN SPOT, true to no sun (2026-12-01, Jacob: one bright spot, not white water all over): a light set each frame so its mirror image falls on the water a little up the screen from the middle (`up`: a share of the screen's height); round it a soft glow (how strong; `size`: its radius as an angle, degrees) and in it and just round it the ripples glitter (how strong, how tight). Everywhere else no shine at all
  glint: { rough: 0.035, strength: 0.3, sheen: 0.05, sheenPower: 24, wide: 0.5 },   // the sun's mirror image: the roughness of the smallest ripples (never drawn), how strong the glitter is; the broad sheen's strength and tightness; how far waves too small to see widen the glitter
  sparkle: { from: 0.55, strength: 1.6, tight: 40, near: [0.025, 0.06] },   // points of sun where two scatters of seeds meet over this much; how bright; how tightly round the sun's mirror image they gather; seen only where a pixel is under `near` km (fading out between)
  surf: { reach: 0.45, apart: 0.13, speed: 0.012, share: 0.7, wash: 0.35, fetch: 1.6 },   // foam lines: within `reach` of a shore, `apart` between them, running in at `speed` km a second; at most this much foam; the wash of foam at the water's very edge; only where the water is still open `fetch` km out from the shore
  froth: { from: 16, full: 140, share: 0.75 },         // (m a km) a river falling this steeply starts to froth, whiter evenly until `full` (a dam's face); at most this much white
  foam: '#eef6f3',                                     // foam and white water
  wetSand: { wide: 0.05, dark: 0.62, share: 0.8 },     // the wet band of a beach: how wide (km), how dark against the dry sand, how much of it shows
  beyond: '#a9b4bc',                                   // water outside Washington loses most of its colour and is lifted a little toward this grey (as far as the ground's LOOK.water.beyond says)
  shadow: 0.4,                                         // how much of the sun still reaches water in a hill's shadow (as the ground's)
  cloud: 0.45,                                         // how much of the sun a cloud's shadow takes (less than on land: dark water under a dark cloud goes black)
};

// the waves' picture (makeRipples): how many wave trains; their sizes, as waves across the tile (spread evenly
// between the two by ratio); how far they fan out from the wind (radians); how fast they shrink as they get
// shorter (height as the length to this power: a little over 1, so the short waves' slopes count about as much as
// the long ones' and no one train rules the pattern)
export const WAVES = { trains: 72, k: [4, 32], fan: 1.35, fall: 1.15 };

export const WATER_GLSL = /* glsl */`
  #if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
  #define WATER_SLOPES
  #endif
  uniform sampler2D uRipple;                           // tiling: R, G the waves' slope along and across the wind (0.5 level), B slow blotches, A seeds of sparkle
  uniform vec3 uSeaShallow, uSeaDeep, uOcean, uLakeShallow, uLakeDeep, uRiverShallow, uRiverDeep, uIceShallow, uIceDeep, uWaterFoam, uWaterBeyond, uWaterFloor;
  uniform vec3 uSkyZenith, uSkyHorizon, uSkyToward;    // the sky as the water mirrors it
  uniform vec4 uWaterFall, uWaterClear;                // (m) sea, lake, river, the ocean's start;  sea, lake, river, glacial
  uniform vec4 uIceSet;                                // (m) from, full; mountain country from, full
  uniform vec4 uWaveSize, uWaveTip;                    // sizes (km), drifts (km a second);  tips, calm, windy
  uniform vec4 uWaveWay;                               // the wind's way (unit), and the second layer's
  uniform vec4 uRunSet, uSurfSet, uGlint, uSparkle;    // turn, speed, narrow, most;  reach, apart, speed, share;  rough, glitter, sheen, sheen power;  from, strength, near from, near to
  uniform vec4 uSkyShare;                              // down, power, gusts, cloud
  uniform vec4 uFroth;                                 // from, full, share, the ice's share on a river
  uniform vec4 uWetSand;                               // wide, dark, share, the wash's share
  uniform vec4 uWaveVar;                               // the waves' slopes' spread (per tip squared), the two sizes, how far the cat's paws stand the waves up and lay them down
  uniform vec2 uWaterSun;                              // the sun in a hill's shadow, the sun a cloud takes
  uniform vec4 uStory;                                 // the storybook sun spot: glitter, tightness, glow, size (degrees)
  uniform vec3 uSpotDir;                               // the way to the spot's light (set each frame from the camera: spotFrom)
  uniform float uSurfFetch, uGlintWide, uSparkleTight, uOceanFull, uWaveShade;   // (km) how far out the water must be open for surf; how far unseen waves widen the glitter; the sparkle's tightness; (m) the ocean's full depth; the waves' shading

  // the sky as the water mirrors it, along the ray r: the zenith overhead, the horizon's colour low, warm toward the sun
  vec3 waterSky(vec3 r) {
    vec3 c = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.75, r.y));
    float toward = max(dot(normalize(r.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0), low = 1.0 - smoothstep(0.0, 0.5, r.y);
    return mix(c, uSkyToward, low * low * toward);
  }
  // how much of the light a surface of roughness sqrt(a2) sends along a half-way vector at cosine nh (GGX)
  float waterLobe(float nh, float a2) { float d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
  // a read of the waves at q (km) on a layer laid along the unit vector way, size km to a repeat, slid downwind by
  // drift km: the slope back in the map's own x and z, the blotches, the seeds
  vec4 waveRead(vec2 q, vec2 way, float size, float drift) {
    vec4 t = texture2D(uRipple, vec2(dot(q, way) - drift, dot(q, vec2(-way.y, way.x))) / size);
    vec2 s = (t.rg - 0.5) * 2.0;
    return vec4(s.x * way + s.y * vec2(-way.y, way.x), t.b, t.a);
  }

  vec4 waterLook(vec2 p, vec3 world, vec3 toEye, vec4 w, vec2 body, vec3 bed, vec3 ground, vec4 here) {
    float shade = here.x, cloud = here.y, mtn = here.z, inside = here.w;
    float sdf = (w.r - 0.5) * 6.0;                                     // (km) under 0 on the water
    // first everything that asks for the derivatives (none may wait behind a branch): a pixel's size on the
    // ground, and the way to the nearest land, turned from the screen's two ways into the map's (by the inverse of
    // how the place moves across the screen)
    #ifdef WATER_SLOPES
    vec2 ex = dFdx(p), ey = dFdy(p), sd = vec2(dFdx(sdf), dFdy(sdf));
    float px = max(length(ex), length(ey)), det = ex.x * ey.y - ex.y * ey.x, soft = max(abs(sd.x) + abs(sd.y), 1e-4);
    vec2 toLand = (abs(det) > 1e-12 ? 1.0 / det : 0.0) * vec2(ey.y * sd.x - ex.y * sd.y, ex.x * sd.y - ey.x * sd.x);
    #else
    float px = length(cameraPosition - world) * 6e-4, soft = max(px, 0.02);   // (km: about a pixel, on a screen a thousand pixels high)
    vec2 toLand = vec2(0.0);
    #endif
    float sea = 1.0 - smoothstep(1.0, 2.0, body.y), river = smoothstep(2.0, 3.0, body.y), lake = 1.0 - sea - river;

    // the light that reaches the water: the sun, less in a hill's shadow and a cloud's, and the sky's
    float sunHere = mix(uWaterSun.x, 1.0, shade) * (1.0 - uWaterSun.y * cloud);
    vec3 light = uSunLight * max(uSunDir.y, 0.0) * sunHere + uSkyUp * (1.0 - 0.3 * cloud);

    // ON THE SHORE: a band of darker, wet sand along the sea and the lakes, close up only (no outline from far off)
    if (sdf > soft) {
      float band = (1.0 - smoothstep(0.0, uWetSand.x, sdf - soft)) * (1.0 - smoothstep(0.4, 1.0, px / uWetSand.x)) * (sea + 0.6 * lake);
      return vec4(bed * light * uWetSand.y, band * uWetSand.z);
    }
    float a = 1.0 - smoothstep(-soft, soft, sdf);
    float off = max(-sdf, 0.0), depth = w.g * w.g * 400.0;            // (km) how far off the shore; (m)
    vec2 flow = (w.ba - 0.5) * 2.0;
    float running = clamp(length(flow) * 2.5, 0.0, 1.0);
    vec2 way = flow / max(length(flow), 1e-4);

    // COLOUR: by depth, each kind of water its own, glacial high in the mountains; the bed through the shallows
    float ice = smoothstep(uIceSet.x, uIceSet.y, unlift(body.x)) * smoothstep(uIceSet.z, uIceSet.w, mtn) * (lake + uFroth.w * river);
    vec3 shallow = mix(sea * uSeaShallow + lake * uLakeShallow + river * uRiverShallow, uIceShallow, ice);
    vec3 deep = mix(sea * mix(uSeaDeep, uOcean, smoothstep(uWaterFall.w, uOceanFull, depth)) + lake * uLakeDeep + river * uRiverDeep, uIceDeep, ice);
    vec3 col = mix(shallow, deep, 1.0 - exp(-depth / (sea * uWaterFall.x + lake * uWaterFall.y + river * uWaterFall.z)));
    float clear = mix(sea * uWaterClear.x + lake * uWaterClear.y + river * uWaterClear.z, uWaterClear.w, ice);
    vec3 under = uWaterFloor * (0.82 + 0.36 * vnoise(p * 7.0));   // (the bed itself: silt and gravel, a little mottled; the paint passed in is the land's, crowns and fields and all)
    col = mix(col, under * mix(vec3(1.0), col * 2.2, 0.5), 0.85 * exp(-depth / clear));

    // GUSTS: the ground's own wind bands and gusts (ground.js, step 5), so a gust crosses grass and water together
    vec2 lean = windAt(p) / max(windAmp, 1e-5);
    float gust = smoothstep(uWindSet2.y, uWindSet2.z, vnoise((p - vec2(uTime * uCloudSet.y * 0.6, 0.0)) / uWindSet2.x));
    float windy = clamp(0.2 + 0.5 * gust + 0.5 * (smoothstep(-0.2, 1.7, lean.x + 0.5 * lean.y) - 0.3) * gust, 0.0, 1.0);

    // WAVES: two layers of each size. On still water they slide downwind each at its own pace; on a river both are
    // carried down its course, each over a turn of uRunSet.x seconds and then back, the two turns half a turn apart
    // and each faded out as its turn ends (a narrow river runs faster: how far its far bank is, looked for across it)
    float speed = uRunSet.y;
    #ifndef LITE
    if (running > 0.0) {
      vec2 across = vec2(-way.y, way.x) * 0.35;
      float l = (texture2D(uWater, (p + across - uMap.xy) * uMap.zw).r - 0.5) * 6.0, r = (texture2D(uWater, (p - across - uMap.xy) * uMap.zw).r - 0.5) * 6.0;
      speed *= clamp(uRunSet.z / max(max(off, 0.35 - min(l, r)), 0.05), 1.0 / uRunSet.w, uRunSet.w);   // (the bank's distance, or from a point a third of a km across, its distance plus that third: about half the river's width where narrow)
    }
    #endif
    float turn = uTime / uRunSet.x, t0 = fract(turn), t1 = fract(turn + 0.5);
    float w0 = mix(0.5, 1.0 - abs(2.0 * t0 - 1.0), running), w1 = 1.0 - w0, keep = inversesqrt(w0 * w0 + w1 * w1);   // (keep: two patterns half and half are flatter than either alone)
    vec2 q0 = p - flow * speed * uRunSet.x * (t0 - 0.5), q1 = p - flow * speed * uRunSet.x * (t1 - 0.5) + 7.3;
    float still = 1.0 - running;
    vec4 m0 = waveRead(q0, uWaveWay.xy, uWaveSize.x, uTime * uWaveSize.z * still), m1 = waveRead(q1, uWaveWay.zw, uWaveSize.x * 1.37, uTime * uWaveSize.z * 0.71 * still);
    vec2 s = (m0.xy * w0 + m1.xy * w1) * keep * uWaveTip.x;
    float blot = mix(m0.z, m1.z, w1), seeds = m0.w * m1.w;
    // (and within the gusts, cat's paws: patches a km or two across where the waves stand up, drifting with them)
    float rough = mix(uWaveTip.z, uWaveTip.w, windy) * mix(1.0 - uWaveVar.w, 1.0 + uWaveVar.w, smoothstep(0.25, 0.75, blot));
    #ifndef LITE
    vec4 f0 = waveRead(q0 * 1.03, uWaveWay.xy, uWaveSize.y, uTime * uWaveSize.w * still), f1 = waveRead(q1, uWaveWay.zw, uWaveSize.y * 1.37, uTime * uWaveSize.w * 0.83 * still);
    s += (f0.xy * w0 + f1.xy * w1) * keep * uWaveTip.y;
    #endif
    s *= rough;
    vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
    // what the waves too small for a pixel would have added to the slopes, by how far each size is lost under it
    float lost = uWaveTip.x * uWaveTip.x * smoothstep(0.012, 0.09, px / uWaveVar.y);
    #ifndef LITE
    lost += uWaveTip.y * uWaveTip.y * smoothstep(0.012, 0.09, px / uWaveVar.z);
    #else
    lost += uWaveTip.y * uWaveTip.y;
    #endif
    float a2 = uGlint.x * uGlint.x + uGlintWide * uWaveVar.x * lost * rough * rough;

    // SURF: lines of foam running in to the shore, where the water off it is open (the sea, a broad lake)
    float surf = 0.0, open = sea;
    if (off < uSurfSet.x && sea + lake > 0.01) {
      #if defined(WATER_SLOPES) && !defined(LITE)
      float far = (texture2D(uWater, (p - toLand / max(length(toLand), 1e-6) * uSurfFetch - uMap.xy) * uMap.zw).r - 0.5) * 6.0;   // (the shore distance uSurfFetch km out from this shore)
      open = (sea + lake) * (1.0 - smoothstep(-1.4, -0.6, far));
      #endif
      float ph = off / uSurfSet.y + uTime * uSurfSet.z / uSurfSet.y, f = fract(ph), fw = soft / uSurfSet.y;
      float line = smoothstep(0.0, max(0.05, 1.5 * fw), f) * exp(-5.0 * f);          // (a sharp front on the shore side, trailing out to sea)
      float broken = smoothstep(0.32, 0.62, vnoise(p / 0.8 + floor(ph) * vec2(5.3, 2.9)));   // (each line its own breaks)
      line = mix(line * broken, 0.08, smoothstep(0.12, 0.45, fw));      // (lines closer than a few pixels: their average, as a faint tint)
      float reach = 1.0 - smoothstep(0.35 * uSurfSet.x, uSurfSet.x, off);
      float wash = (1.0 - smoothstep(0.0, 0.035, off)) * (1.0 - smoothstep(0.02, 0.07, px)) * uWetSand.w;
      surf = clamp((line * reach * (0.35 + 0.65 * smoothstep(0.0, 0.08, off)) + wash) * open * uSurfSet.w, 0.0, 1.0);
    }

    // FROTH: where a river falls steeply along its way: the ground under it holds the water's level, so its slope
    // down the river's course is the river's fall (m a km, from map height a km). Only on a big river, as strongly
    // as it runs (fading in where the still water above a dam starts to run), growing evenly with the fall, kept
    // off the banks, and broken into streaks that are carried down with the waves
    float drop = dot(ground.xz, way) / max(ground.y, 0.1) * (unlift(body.x + 0.01) - unlift(body.x)) * 100.0;
    float froth = clamp((drop - uFroth.x) / (uFroth.y - uFroth.x), 0.0, 1.0) * smoothstep(0.15, 0.75, length(flow)) * smoothstep(0.0, 0.2, off) * uFroth.z * smoothstep(0.25, 0.75, blot + 0.6 * seeds + 0.15 * s.x / max(rough, 0.1));

    // LIGHT: the water's own colour in the light, under a share of the sky mirrored on the waves
    float cosv = max(dot(toEye, n), 0.0);
    float mirror = min((uSkyShare.x + (1.0 - uSkyShare.x) * pow(1.0 - cosv, uSkyShare.y)) * mix(1.0 - uSkyShare.z, 1.0 + uSkyShare.z, windy), 1.0);   // (rough water mirrors more of the sky's paler low part: gusts show lighter, calm patches dark and glassy)
    vec3 r = reflect(-toEye, n); r.y = max(r.y, 0.0);
    // (the waves shade the water's own colour as relief shades the land, a little: so they read from any side of the sun)
    vec3 own = col * (light + uSunLight * sunHere * uWaveShade * (dot(n, uSunDir) - uSunDir.y));
    vec3 lit = mix(own, waterSky(r) * (1.0 - uSkyShare.w * cloud), mirror);
    // the sun: its glitter (narrow, round its mirror image), its sheen on the sunward slopes, and close up its sparkle
    vec3 h = normalize(uSunDir + toEye);
    float nh = max(dot(n, h), 0.0), sunUp = step(0.0, uSunDir.y) * sunHere * shade;   // (a hill's shadow takes the sun's image wholly, not only its light)
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(h, toEye), 0.0), 5.0);
    float glitter = waterLobe(nh, a2) * fres / (4.0 * max(cosv, 0.15)) * uGlint.y;
    float sheen = uGlint.z * pow(nh, uGlint.w);
    #ifndef LITE
    float sparkle = smoothstep(uSparkle.x, 1.0, seeds * 2.0) * (1.0 - smoothstep(uSparkle.z, uSparkle.w, px)) * uSparkle.y * pow(nh, uSparkleTight);
    #else
    float sparkle = 0.0;
    #endif
    // the storybook sun spot: one light whose mirror image lies a little up the screen, wherever the camera is: a
    // soft glow round that spot, and in it the ripples' glitter (flat water there would be one round highlight)
    vec3 hs = normalize(uSpotDir + toEye);
    float near = dot(reflect(-toEye, vec3(0.0, 1.0, 0.0)), uSpotDir);   // (how near this spot's mirror direction is to the light: 1 at the spot's middle)
    float glow = smoothstep(cos(radians(uStory.w)), 1.0, near);   // (soft all the way out: brightest in the middle, nothing at the edge)
    float story = (uStory.x * pow(max(dot(n, hs), 0.0), uStory.y) + uStory.z) * glow * glow * glow;
    lit += uSunLight * 3.14159 * (glitter + sheen + sparkle + story) * sunUp * (1.0 - surf) * (1.0 - froth);

    // foam and white water, lit as the land is
    lit = mix(lit, uWaterFoam * light, clamp(surf + froth, 0.0, 1.0));
    // outside Washington: paled toward a grey, as the land there is
    float grey = dot(lit, vec3(0.2126, 0.7152, 0.0722));
    lit = mix(lit, mix(lit, vec3(grey), 0.6) * 1.1 + uWaterBeyond * 0.015, uHaze.w * (1.0 - inside) * (1.0 - 0.8 * sea));   // (the open sea beyond the state's line keeps most of its blue: it is the sea, not a neighbour's land: 2026-12-01, to Jacob's eye)
    return vec4(lit, a);
  }
`;

// the waves' picture, a tile that wraps. R, G: the slope of a sum of wave trains, along and across the wind (each
// a whole number of waves across the tile, so the tile wraps; most running with the wind and the rest fanned out
// from it; the longer the wave, the taller, as the sea's are), scaled so the steepest just fit a byte.
// B: slow blotches (a few sizes of smooth noise added up), for the foam's breaks and the froth. A: seeds of
// sparkle (a scatter of soft points). Hands back the texture, and the spread of the slopes (their mean square, as
// the shader reads them: -1 .. 1)
function makeRipples(size = 256, seed = 7001) {
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const S = size, n = S * S, sx = new Float32Array(n), sy = new Float32Array(n), blot = new Float32Array(n), seeds = new Float32Array(n), px = new Uint8Array(4 * n);
  const wrap = (i, m) => ((i % m) + m) % m, ease = (t) => t * t * (3 - 2 * t), TAU = 2 * Math.PI;
  // the wave trains: a sine along the tile's rows and one down its columns make every texel's wave by sums and
  // products (sin(a + b) = sin a cos b + cos a sin b), so all the trains over 65,000 texels cost no sines at all
  const cu = new Float32Array(S), su = new Float32Array(S), cv = new Float32Array(S), sv = new Float32Array(S);
  for (let made = 0; made < WAVES.trains;) {
    const k = WAVES.k[0] * (WAVES.k[1] / WAVES.k[0]) ** rnd(), turn = (rnd() * 2 - 1) * WAVES.fan, kx = Math.round(k * Math.cos(turn)), ky = Math.round(k * Math.sin(turn)), m = Math.hypot(kx, ky);
    if (m < WAVES.k[0] || kx < 0) continue;
    const amp = m ** -WAVES.fall * (0.3 + 0.7 * (kx / m) ** 2) * (0.5 + rnd()), ph = rnd() * TAU; made++;
    for (let i = 0; i < S; i++) { cu[i] = Math.cos(TAU * kx * i / S + ph); su[i] = Math.sin(TAU * kx * i / S + ph); cv[i] = Math.cos(TAU * ky * i / S); sv[i] = Math.sin(TAU * ky * i / S); }
    for (let j = 0, q = 0; j < S; j++) for (let i = 0; i < S; i++, q++) { const c = cu[i] * cv[j] - su[i] * sv[j]; sx[q] += amp * TAU * kx * c; sy[q] += amp * TAU * ky * c; }
  }
  for (const [cells, amp] of [[4, 1], [9, 0.5], [19, 0.25]]) {
    const v = Float32Array.from({ length: cells * cells }, rnd);
    for (let j = 0, q = 0; j < S; j++) for (let i = 0; i < S; i++, q++) {
      const fx = (i + 0.5) / S * cells, fy = (j + 0.5) / S * cells, a = Math.floor(fx), b = Math.floor(fy), u = ease(fx - a), w = ease(fy - b);
      const at = (x, y) => v[wrap(y, cells) * cells + wrap(x, cells)];
      blot[q] += amp * ((at(a, b) + (at(a + 1, b) - at(a, b)) * u) * (1 - w) + (at(a, b + 1) + (at(a + 1, b + 1) - at(a, b + 1)) * u) * w - 0.5);
    }
  }
  for (let s = 0; s < 700; s++) { const cx = rnd() * S, cy = rnd() * S, r = 1.5 + 2 * rnd(), top = 0.5 + 0.5 * rnd();
    for (let dj = -Math.ceil(r); dj <= Math.ceil(r); dj++) for (let di = -Math.ceil(r); di <= Math.ceil(r); di++) { const d = Math.hypot(di, dj) / r; if (d < 1) { const q = wrap(Math.round(cy) + dj, S) * S + wrap(Math.round(cx) + di, S); seeds[q] = Math.max(seeds[q], top * (1 - d * d)); } } }
  let most = 0, spread = 0;
  for (let q = 0; q < n; q++) most = Math.max(most, Math.abs(sx[q]), Math.abs(sy[q]));
  const byte = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let q = 0; q < n; q++) {
    const a = sx[q] / most, b = sy[q] / most; spread += a * a + b * b;
    px[4 * q] = byte(0.5 + 0.5 * a); px[4 * q + 1] = byte(0.5 + 0.5 * b); px[4 * q + 2] = byte(0.5 + blot[q] * 0.7); px[4 * q + 3] = byte(seeds[q]);
  }
  const tex = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return { tex, spread: spread / n };
}

export function makeWaterLook() {
  const L = WATER_LOOK, V2 = (a, b) => new THREE.Vector2(a, b), V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
  const ripples = makeRipples(), deg = Math.PI / 180;
  const [wx, wz] = L.wind, wl = Math.hypot(wx, wz), turned = L.waves.turn * deg;
  const uniforms = {
    uRipple: { value: ripples.tex },
    uSeaShallow: { value: ink(L.sea[0]) }, uSeaDeep: { value: ink(L.sea[1]) }, uOcean: { value: ink(L.ocean.colour) },
    uLakeShallow: { value: ink(L.lake[0]) }, uLakeDeep: { value: ink(L.lake[1]) }, uRiverShallow: { value: ink(L.river[0]) }, uRiverDeep: { value: ink(L.river[1]) },
    uWaterFloor: { value: ink(L.floor) }, uIceShallow: { value: ink(L.ice[0]) }, uIceDeep: { value: ink(L.ice[1]) }, uWaterFoam: { value: ink(L.foam) }, uWaterBeyond: { value: new THREE.Color(L.beyond) },
    uSkyZenith: { value: new THREE.Color() }, uSkyHorizon: { value: new THREE.Color() }, uSkyToward: { value: new THREE.Color() },
    uWaterFall: { value: V4(L.fall.sea, L.fall.lake, L.fall.river, L.ocean.from) }, uWaterClear: { value: V4(L.clear.sea, L.clear.lake, L.clear.river, L.clear.ice) },
    uIceSet: { value: V4(L.glacial.from, L.glacial.full, ...L.glacial.mtn) },
    uWaveSize: { value: V4(...L.waves.size, ...L.waves.drift) }, uWaveTip: { value: V4(...L.waves.tip, L.gusts.calm, L.gusts.windy) },
    uWaveWay: { value: V4(wx / wl, wz / wl, (wx * Math.cos(turned) - wz * Math.sin(turned)) / wl, (wx * Math.sin(turned) + wz * Math.cos(turned)) / wl) },
    uRunSet: { value: V4(L.run.turn, L.run.speed, L.run.narrow, L.run.most) }, uSurfSet: { value: V4(L.surf.reach, L.surf.apart, L.surf.speed, L.surf.share) },
    uStory: { value: V4(L.story.glitter, L.story.tight, L.story.glow, L.story.size) }, uSpotDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlint: { value: V4(L.glint.rough, L.glint.strength, L.glint.sheen, L.glint.sheenPower) }, uSparkle: { value: V4(L.sparkle.from, L.sparkle.strength, ...L.sparkle.near) },
    uSkyShare: { value: V4(L.sky.down, L.sky.power, L.sky.gusts, L.sky.cloud) }, uFroth: { value: V4(L.froth.from, L.froth.full, L.froth.share, L.glacial.river) },
    uWetSand: { value: V4(L.wetSand.wide, L.wetSand.dark, L.wetSand.share, L.surf.wash) },
    uWaveVar: { value: V4(ripples.spread, ...L.waves.size, L.gusts.paws) }, uWaterSun: { value: V2(L.shadow, L.cloud) }, uSurfFetch: { value: L.surf.fetch }, uGlintWide: { value: L.glint.wide }, uSparkleTight: { value: L.sparkle.tight }, uOceanFull: { value: L.ocean.full }, uWaveShade: { value: L.waves.shade },
  };
  // the sky as water shows it, for the hour: sky.js's zenith, horizon and the horizon toward the sun (the horizon
  // alone, or the sky light's colour, if the sky has no more), a little brighter than the sky's light makes white paper
  const setSun = (sky) => {
    const day = (sky.light && sky.light.day) || {}, horizon = sky.horizon || sky.hemi.color, k = sky.hemi.intensity / Math.PI * L.sky.bright;
    uniforms.uSkyHorizon.value.copy(horizon).multiplyScalar(k);
    uniforms.uSkyZenith.value.copy(day.zenith || horizon).multiplyScalar(k);
    uniforms.uSkyToward.value.copy(day.toward || horizon).multiplyScalar(k);
  };
  // the sun spot's light, once a frame: the ray through a point a little up the screen from the middle, met with the
  // sea's level (the spot then lies on the water there), turned about the level as a mirror turns it
  const ray = new THREE.Raycaster(), at = new THREE.Vector2(0, 2 * L.story.up), level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function spotFrom(camera) {
    ray.setFromCamera(at, camera);
    const d = ray.ray.intersectPlane(level, hit) ? hit.sub(camera.position) : ray.ray.direction.clone().setY(-Math.abs(ray.ray.direction.y) - 0.05);
    uniforms.uSpotDir.value.set(d.x, -d.y, d.z).normalize();
  }
  return { glsl: WATER_GLSL, uniforms, setSun, spotFrom };
}
