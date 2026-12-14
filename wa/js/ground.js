// THE GROUND: the material the whole map is drawn with, land and water in one shader. A vibrant illustrated map
// seen from above: the paint picture (paint.js) gives each spot its colour, the grain (grain.js) its texture, the
// range style its mountains' colouring, the baked shade and the slope their light, and waterlook.js the water. No
// lights of three's are used: the shader adds up the sun and the sky itself from what sky.js hands setSun, so the
// same sums run on every machine, and nothing here needs more than WebGL1 gives (8 pictures, GLSL ES 1.00, and the
// derivatives, which the material asks for).
//
// A PIXEL, in order:
//   1. paint    the land's colour from the paint picture; where the quilt has a field, that field's colour over it,
//               read a texel at a time so a field's edge is sharp at any zoom, with a centre pivot's circle drawn
//               in the fields that have one
//   2. grain    the four patterns, read at the two sizes that suit the distance (grainAt, below: there is grain at
//               every zoom, and never a repeat small enough to show): tree tops on forest, streaks on dry ground,
//               rows on fields (turned to the way each field is worked, and bent round the hills), cracks on what
//               is left
//   3. cliffs   steep ground anywhere shows bare earth
//   4. range    the range style's colouring of mountain country: rangePaint, below
//   5. wind     bands of light crossing grass and crops: the SAME wave as /src/objects/wind.js bends blades with
//               (windAt, at this spot), so anything planted on the map later sways in step with them
//   6. light    the sun on the slope (the normal and the baked shade from land.texA; a hill's shadow keeps
//               LOOK.shadow of the sun, since this is a map and must stay readable), a cloud's shadow drifting east,
//               the sky's light from above, and a little light from the side away from the sun to give the shaded
//               slopes their shape
//   7. water    waterLook's colour wherever it says there is water; outside Washington it is greyed like the land
//   8. haze     far ground seen along a shallow line of sight pales toward the sky
//   9. overlay  a picture over the whole map (the districts, or a data map), laid over the LAND by its alpha, after
//               the tone curve: its colours are the screen's, as drawn. A data map asks for more (setOverlay's
//               look): the range style's own colouring is let go under it, so a snowy peak takes the map's colour as
//               a meadow does, and the map's colour is lit as the land is, so the relief still shows through it
//
// THE RANGE PAINT HOOK. A range style (wa/js/ranges/<id>.js) may export `paint`, its own colouring of mountain
// country. The default, RANGE_PAINT below, is what a style without one looks like, and the worked example of the
// glsl and the uniforms:
//
//   export const paint = { glsl, uniforms, map };        (map is optional; so are the uniforms)
//
//   paint.glsl   text put into the ground's fragment shader in place of RANGE_PAINT's. GLSL ES 1.00: no textureLod,
//                no loops whose bounds are not constants, no integer or bit operations, no arrays indexed by
//                variables, no `#version`. It declares the style's own uniforms at its top, may hold helper
//                functions of its own (name them after the style, so they never meet the ground's), and must define
//
//     vec3 rangePaint(vec3 cover, float y, float metres, float slope, vec3 n, vec2 p, float mtn, vec4 own)
//
//       cover    the paint the land cover gives this spot (steps 1 to 3: forest, meadow, snowfield, quilt, cliff)
//       y        the ground's map height here;   metres: about its true height (unlift(y))
//       slope    0 level .. 1 sheer (1 - n.y; toy-tall mountains are mostly 0.3 to 0.7)
//       n        the ground's unit normal (y up; n.x over 0 faces east, n.z under 0 faces north)
//       p        the place: map x (east) and z (south), in km
//       mtn      0..1 how mountainous (land.mtn, read between cells). It is called for every pixel of the ground, mtn 0
//                or not (so derivatives and texture reads inside it are always well defined)
//       own      this spot's texel of the style's own picture (paint.map), or vec4(0.0) when it has none
//       returns  the paint of the spot, before light. The ground takes   mix(cover, rangePaint(...), smoothstep(0.0,
//                LOOK.rangeEdge, mtn))   so a style colours mountain country only, and it never starts at a line
//
//     In scope for it (the ground's own, defined before the style's text):
//       float hash(vec2)       0..1, the same for the same whole numbers (no sine in it)
//       float vnoise(vec2)     smooth noise 0..1, bumps 1 across;   float fbm(vec2): the same with finer bumps on top
//                              (four sizes; two on the lowest tier)
//       vec4 detail(vec2 q)    the four patterns at q (x tree tops, y grass, z crop rows, w rock), each 0..1, 0.5
//                              plain: two reads of the grain at the sizes that suit how big q's pixels are, so the
//                              patterns are about the same size on SCREEN at any zoom (detail(p * 2.0) is the same
//                              patterns again, elsewhere). Costs two texture reads: use gGrain when that will do
//       vec4 gGrain            detail(p) here, already read (on a field: turned and bent with its rows)
//       vec4 gCover            land.texB here: x tree, y crop, z dry ground (shrub and grass), w how far inside
//                              Washington (each a share, 0..1)
//       float gWet             0 the dry east .. 1 the wet west (the paint picture's alpha; past the Cascade crest
//                              by PAINT.wetCrest, wet again where forest stands thick)
//       float gShade           the baked shade here, 0 dark .. 1 lit (the hills' shadow times the hollows')
//       float iceIn(vec3)      how much of a paint is permanent snow and ice (0..1): mix(c, cover, iceIn(cover))
//                              lets the glaciers through
//       float unlift(float)    map height -> metres (proj.js's unlift)
//       vec2 windAt(vec2 p)    the wind's lean at a place now (/src/objects/wind.js's wave, in km)
//       uniform float uTime    seconds since the map opened
//       uniform vec3 uSunDir   the way to the sun (unit);   uSunLight, uSkyUp: the sun's and the sky's light
//       uniform sampler2D uGrain   the grain's picture itself (it repeats), for a read at a size of the style's own
//                              choosing: texture2D(uGrain, p / 6.0) is the four patterns 6 km to a repeat
//       the derivatives (dFdx, dFdy, fwidth); and LITE is defined on the lowest tier (potato), to choose cheaper sums
//
//   paint.uniforms   { name: { value } }: added to the material while the style is on, taken off when another
//                comes. Name them k-something (the ground's begin with u, the wind's with wind; a name the ground
//                already has is refused with a warning). A colour should be made with sky.js's ink('#rrggbb'),
//                which gives the paint that SHOWS as that colour on open level ground at the opening hour: a paint is
//                not held under 1 (snow is about 3). A uniform's value may be changed at any time, the shader is not
//                built again for it. No pictures among them: the ground reads eight (the water, the land's two, the
//                paint, the grain, the ripples, the style's own, the overlay), which is all a WebGL1 machine is sure of
//   paint.map    { data: Uint8Array(G.w * G.h * 4), filter: 'nearest' | 'linear' } (G: proj.js's, 1280 x 848): the
//                style's own picture, four bytes a cell, row j * G.w + i the cell at x = -320 + (i + 0.5) / 2,
//                z = -212 + (j + 0.5) / 2 (row 0 the north edge), read at each pixel as `own` (bytes / 255). With
//                'linear' it is read between cell centres; with 'nearest' each cell is one flat colour (half-km
//                squares). The picture is handed to the graphics card each time the style is switched on, after its
//                shape(ctx) has run: so a style can fill map.data from the land inside shape(ctx)
//
//   makeGround(app) -> { material, uniforms, setPaint(stylePaint), setOverlay(texture, amount, look), setDebug(name),
//                        setSun(sky), setClouds(amount), tick(seconds), paint, overlay, debug, clouds, picture }
//     app: { tier, data, water, land } now; app.sky if it is there yet
//     material: a THREE.ShaderMaterial for the ground's mesh, whose points carry `position` and aWater (the nearest
//       water's level and kind: mesh.setField('aWater', land.shore.level, land.shore.kind)); uniforms: its uniforms
//     setPaint(stylePaint or null): a range style's own colouring swapped in (the shader built again, the last
//       style's uniforms taken off and its picture let go); null is the default. .paint is the one that is on, or null
//     setCut(on): nothing drawn beyond Washington's line (the map cut at the state's edge), or the whole rectangle;   .cut
//     setOverlay(texture or null, amount = 1, look = { mute: 0, light: 0 }): a picture over the whole rectangle (row 0
//       the north edge), mixed over the land by its alpha x amount. It should NOT be tagged as colour: its bytes are
//       taken as the screen's own. look.mute: how much of the range style's own colouring (snow, rock) is let go
//       under it, times amount (0..1); look.light: how much the picture is lit as the land is, by the slope and the
//       shade (0: flat, as the districts' wash; 1: lit). .overlay is { texture, amount, look }, or null
//     setDebug(name or null): one of the map's own fields in colours in place of the land's (DEBUG's names), or
//       the map again. The field is made into a picture when asked for, and the last one let go; while one shows the
//       shader is a small one of its own (the field, the water where the field is not about water, no more).
//       .debug is the name showing, or null
//     setSun(sky): the sun's direction and the colours of its light and the sky's, from sky.js's sky (its two
//       lights are read, so the ground is lit as anything standing on it with three's own materials is)
//     setClouds(amount): the clouds' shadows, 0 none .. 1 full. .clouds is the amount now
//     tick(seconds): once a frame, with the seconds gone by: moves the wind, the clouds and the water on
//     picture: what paint.js made (its texture is the paint picture)
//   DEBUG: the names setDebug takes;   LOOK: every number of the look;   RANGE_PAINT: the default range paint
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1, lift, iOf, jOf } from './proj.js';
import { clamp } from './fields.js';
import { WIND, WIND_GLSL, tickWind } from '../../src/objects/wind.js';
import { ink } from './sky.js';
import { makePaint, PAINT, QUILT } from './paint.js';
import { makeGrain, GRAIN } from './grain.js';
import { makeWaterLook } from './waterlook.js';

// every number of the look that is not a colour of the land (those are paint.js's) or of the water (waterlook.js's)
export const LOOK = {
  grain: { tile: 4.2, least: 4, strength: 1.15 },      // the grain's smallest size: one repeat of its picture (km: a tree's crown is then 160 m); no crown is drawn smaller than `least` pixels: by then the next size, twice as big, has taken over; how strongly the patterns count
  tree: { dark: [0.42, 0.6, 0.78], light: [1.5, 1.42, 1.0] },     // forest's paint times the first in the gaps between crowns, times the second on their lit sides (darker and bluer, lighter and warmer)
  depth: { dry: 0.5, dryFar: 0.6, rows: 0.34, rock: 0.4 },   // how far the other three patterns lighten and darken their ground; and how much of the grass's goes as its streaks grow to km from far off
  beyond: 0.45,                                        // the grain's strength outside Washington
  pivot: { radius: 0.45, rings: 0.05, corner: '#c9b888' },   // a centre pivot's circle (in km squares: its radius), its wheel tracks' depth, and the dry corners left outside it
  contour: 0.55,                                       // (km a map unit of height) how far crop rows are pushed along by the ground's height: what bends them round the hills
  cliff: { from: 0.4, to: 0.62, most: 0.8, dry: '#8f7860', wet: '#6f6a52' },   // steep ground (the slope from and to) shows bare earth, at most this much: brown basalt east, darker and mossy west
  rangeEdge: 0.2,                                      // the range style's colouring comes in over this much of mtn
  wind: { freq: 0.45, speed: -0.9, amp: 0.15,          // the wave's three numbers for a map in km: waves about 11 and 20 km long, rolling east (the speed negative) at about 1.5 km a second
    light: 0.42, sway: [0.9, 1, 0.12],                 // how far a band lightens; how much dry ground, crops and forest take part
    gust: 34, gusty: [0.3, 0.62] },                    // the bands come in gusts: a gust's size (km), and the noise from which one starts and is at full strength
  cloud: { on: 1, size: 52, speed: 1.3, cover: [0.57, 0.7], sun: 0.6, sky: 0.12 },   // cloud shadows: a blotch's size (km), its drift east (km a second), the noise from which a shadow starts and is full, how much of the sun and of the sky's light it takes
  shadow: 0.42,                                        // how much of the sun still reaches ground in a hill's shadow
  fill: 0.2,                                           // the light from the side away from the sun, as a share of the sky's
  water: { beyond: 0.7 },                              // how far water outside Washington is greyed
  haze: { from: 2.4, full: 7, most: 0.18, far: [140, 650], bright: 1.0 },   // (2026-12-01, to Jacob's eye on a phone: was from 1.9, full 5.5, most 0.45, far 60-420, bright 1.5, and a low view went silvery)
    // ground pales where the line of sight to it is shallow: from a flatness of `from` (the distance over the camera's height above it: 1.9 is 32° below level) to `full` (10°), by at most `most`, and only as it gets far (km: from, full); the haze is the horizon's colour, this much brighter than the sky's light makes white paper
};

// THE DEFAULT RANGE PAINT: rock, a snow line, meadow under it
export const RANGE_PAINT = {
  uniforms: {
    kRock: { value: ink('#a29c96') }, kRockDark: { value: ink('#6e6763') },   // rock in the light of its facets, and in its cracks
    kSnow: { value: ink('#e9eff6') },                                     // on the level: a slope toward the sun shows whiter, one away from it blue-grey
    kMeadow: { value: ink('#a3b56c') },                                   // the band under the snow: heather and meadow
    kSnowLine: { value: new THREE.Vector4(2050, 1560, 230, 520) },        // (m) the snow line on the dry east and on the wet west; how far lower a north face has it (and higher a south face); how far the noise moves it
    kRockFrom: { value: new THREE.Vector2(0.5, 0.7) },                    // the slope from which rock shows, and at which it is all rock
    kMeadowDeep: { value: 420 },                                          // (m) how far under the snow line the meadow reaches
  },
  glsl: /* glsl */`
    uniform vec3 kRock, kRockDark, kSnow, kMeadow; uniform vec4 kSnowLine; uniform vec2 kRockFrom; uniform float kMeadowDeep;
    vec3 rangePaint(vec3 cover, float y, float metres, float slope, vec3 n, vec2 p, float mtn, vec4 own) {
      float crag = gGrain.a, ice = iceIn(cover);
      // the snow line: lower on the wet west and on north faces, moved up and down by noise so its edge is broken
      float line = mix(kSnowLine.x, kSnowLine.y, gWet) + kSnowLine.z * n.z + kSnowLine.w * (fbm(p / 3.3) - 0.5) + 160.0 * (crag - 0.5);
      float snow = smoothstep(line - 70.0, line + 110.0, metres);
      // under it a paler band where the trees thin out to meadow
      float band = smoothstep(line - kMeadowDeep, line - 40.0, metres);
      vec3 c = mix(cover, kMeadow * (0.82 + 0.36 * gGrain.g), 0.78 * band * (1.0 - ice));
      // rock on steep ground: all of it above the trees, less of it under them
      float rock = smoothstep(kRockFrom.x, kRockFrom.y, slope + 0.16 * (crag - 0.5)) * mix(1.0 - 0.7 * gCover.r, 1.0, band);
      c = mix(c, mix(kRockDark, kRock, crag), rock);
      // snow lies on all but the steepest rock; glaciers show whatever the height
      c = mix(c, kSnow, snow * (1.0 - 0.8 * smoothstep(kRockFrom.y, kRockFrom.y + 0.2, slope)));
      return mix(c, cover, ice);
    }`,
};

const VERTEX = /* glsl */`
  attribute vec2 aWater;                               // the nearest water's level and kind
  varying vec3 vWorld; varying vec2 vBody;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz; vBody = aWater;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// what stands in front of the range paint: the pictures, the noise, the grain, the things a style may use
const HEAD = /* glsl */`
  varying vec3 vWorld; varying vec2 vBody;
  uniform sampler2D uWater, uLandA, uLandB, uPaint, uGrain;
  uniform float uCut;                                  // 1: the map cut at Washington's line (nothing drawn beyond it); 0: the whole rectangle
  #ifdef OWN_MAP
  uniform sampler2D uOwn;
  #endif
  #ifdef OVERLAY
  uniform sampler2D uOverlay; uniform float uOverlayAmount; uniform vec2 uOverlayLook;   // (look: the range paint let go under it, and how much it is lit)
  #endif
  uniform vec4 uMap;                                   // the rectangle: its west and north edges (km), one over its width and over its depth
  uniform vec2 uPaintLand; uniform vec4 uPaintQuilt;   // where the paint picture's two parts are (paint.js)
  uniform float uPaintTop, uQuiltKm;
  uniform vec4 uGrainSet, uGrainDepth;                 // the smallest size's repeat (km), what turns a pixel's size into a rung of the ladder, the strength, -;  how far the grass's streaks fade from far off, dry, rows, rock
  uniform float uBeyond;                               // the grain's strength outside Washington
  uniform vec4 uMirror;                                // the odd sizes' mirror, as two rows
  uniform vec3 uTreeDark, uTreeLight, uCorner, uEarthDry, uEarthWet;
  uniform vec4 uCliff, uPivot;                         // from, to, most, the range's edge;  radius, rings, contour, -
  uniform vec2 uLift, uIce;
  uniform vec3 uSunDir, uSunLight, uSkyUp, uSkyDown, uFillDir, uHazeCol;
  uniform vec4 uCloudSet, uLightSet, uWindSet, uHaze;  // size, speed, from, to;  shadow, fill, cloud's sun, cloud's sky;  light, dry, crop, forest;  from, full, most, the water's greying
  uniform vec3 uWindSet2;                              // a gust's size, and the noise from which a gust starts and is full
  uniform float uTime, uClouds;
  uniform vec2 uHazeFar;                               // (km) the haze starts and is full
  ${WIND_GLSL}

  // 0..1 from a pair of whole numbers, with no sine in it (after Dave Hoskins, "Hash without Sine": a sine of a big
  // number loses its digits on some graphics cards)
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  #ifdef LITE
  float fbm(vec2 p) { return 0.67 * vnoise(p) + 0.33 * vnoise(p * 2.03 + 7.1); }   // two sizes for four: about the same spread
  #else
  float fbm(vec2 p) { return (0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + 7.1) + 0.125 * vnoise(p * 4.1 + 3.3) + 0.0625 * vnoise(p * 8.3 + 1.7)) / 0.9375; }
  #endif
  float unlift(float y) { return 1000.0 * (sqrt(max(0.0, uLift.x * uLift.x + 4.0 * uLift.y * y)) - uLift.x) / (2.0 * uLift.y); }
  vec3 fourth(vec3 c) { c *= c; return c * c; }

  vec4 gGrain = vec4(0.5), gCover = vec4(0.0); float gWet = 0.0, gShade = 1.0;
  // THE GRAIN, at a place q where a pixel is px km across. The picture is laid at a ladder of sizes, each twice the
  // last, and read at two of them: the size at which its crowns are a few pixels across here, and the next one up,
  // the first giving way to the second as the ground gets further off. So there is grain at every zoom, and the
  // picture is never so small on screen that its repeat shows. The even sizes are read by one of the two reads and
  // the odd sizes by the other (laid mirrored about the light's own line, north for south, so the two never line
  // up and the crowns' lit sides still face west): a read only changes size while it counts for nothing, so no seam shows
  vec4 grainAt(vec2 q, float px) {
    float rung = max(0.0, log2(px * uGrainSet.y)), k = floor(rung), up = rung - k, odd = mod(k, 2.0);
    float share = mix(1.0 - up, up, odd);                              // the even read's share; the odd read has the rest
    vec4 a = texture2D(uGrain, q / (uGrainSet.x * exp2(k + odd)));
    vec4 b = texture2D(uGrain, vec2(dot(q, uMirror.xy), dot(q, uMirror.zw)) / (uGrainSet.x * exp2(k + 1.0 - odd)) + 0.37);
    return clamp(0.5 + ((a - 0.5) * share + (b - 0.5) * (1.0 - share)) * uGrainSet.z / sqrt(share * share + (1.0 - share) * (1.0 - share)), 0.0, 1.0);   // (over the root: two patterns half and half are flatter than either alone)
  }
  vec4 detail(vec2 p) { return grainAt(p, max(length(dFdx(p)), length(dFdy(p)))); }
  float iceIn(vec3 paint) { return smoothstep(uIce.x, uIce.y, min(paint.r, paint.g)); }
  // the slow noise the clouds are cut from, drifting east: finer bumps on top of broad ones, the broad ones bent a
  // little so the blotches are not round (on the lowest tier one size of bump, stretched to the same spread)
  float drifting(vec2 p) {
    vec2 q = (p - vec2(uTime * uCloudSet.y, 0.0)) / uCloudSet.x;
    #ifdef LITE
    return 0.5 + 0.62 * (vnoise(q) - 0.5);
    #else
    return fbm(q + 0.6 * vnoise(q * 0.5 + 9.1));
    #endif
  }
`;

const MAIN = /* glsl */`
  void main() {
    vec2 p = vWorld.xz, uv = (p - uMap.xy) * uMap.zw;
    vec4 A = texture2D(uLandA, uv), B = texture2D(uLandB, uv), W = texture2D(uWater, uv);
    vec3 n = vec3(A.r * 2.0 - 1.0, 0.0, A.g * 2.0 - 1.0); n.y = sqrt(max(0.02, 1.0 - n.x * n.x - n.z * n.z)); n = normalize(n);
    float shade = A.b, mtn = A.a, slope = 1.0 - n.y, tree = B.r, dry = B.b, inside = B.a;
    if (uCut > 0.5 && inside < 0.5) discard;           // (cut at the state's line: texB's inWA, softened over a km, crosses a half there)
    gCover = B; gShade = shade;

    // 1. PAINT: the land's colour; the quilt's field over it where crops grow
    vec4 P = texture2D(uPaint, uv * uPaintLand);
    vec3 col = fourth(P.rgb) * uPaintTop; gWet = P.a;
    // (read at the texel's middle, but within half a pixel of an edge between two texels slid across it: sharp, and not jagged)
    vec2 q = (p - uMap.xy) / uQuiltKm, qpx = max(fwidth(q), vec2(1e-5)), f = fract(q) - 0.5, edge = floor(q + 0.5);
    vec4 Q = texture2D(uPaint, uPaintQuilt.xy + (edge + clamp((q - edge) / qpx, -0.5, 0.5)) * uPaintQuilt.zw);
    float crop = smoothstep(0.05, 0.25, Q.a), rowsEW = crop * (1.0 - step(0.4, Q.a)), rows = 1.0 - step(0.6, Q.a);
    if (crop > 0.0) {
      vec3 field = fourth(Q.rgb) * uPaintTop;
      if (Q.a > 0.8) {                                                 // a centre pivot: a disc in each km square, its wheel tracks as faint rings, dry corners
        float r = length(f), blur = max(qpx.x, qpx.y), tracks = 1.0 + uPivot.y * sin(r * 82.0) * (1.0 - smoothstep(0.015, 0.05, blur));
        // (each square its own: one in eight left dry, one in three sown in two halves, one a little lighter than the other)
        float sq = hash(floor(q)), turn = sq * 40.0, side = smoothstep(-blur, blur, f.x * cos(turn) + f.y * sin(turn));
        field *= tracks * mix(1.0, mix(0.8, 1.14, side), step(sq, 0.45) * step(0.125, sq));
        field = mix(uCorner, field, (1.0 - smoothstep(uPivot.x - blur, uPivot.x + blur, r)) * step(0.125, sq));
      }
      col = mix(col, field, crop);
    }

    // 2. GRAIN: the patterns at the sizes that suit this distance; a field worked east-west reads them turned, and its rows bend with the ground
    vec2 gp = mix(p, p.yx, rowsEW); gp.x += vWorld.y * uPivot.z * crop;
    float px = max(length(dFdx(p)), length(dFdy(p)));                  // (km) a pixel's size on the ground here
    vec4 grain = grainAt(gp, px); gGrain = grain;
    float coarse = 1.0 - uGrainDepth.x * smoothstep(1.0, 16.0, px * uGrainSet.y);   // (from far off the streaks of grass are km wide, and read as scratches: they are let fade, where crowns and crags only grow)
    float wild = 1.0 - crop, rest = max(0.0, 1.0 - tree - B.g - dry) * (0.3 + 0.7 * smoothstep(0.08, 0.4, slope)), calm = mix(uBeyond, 1.0, inside);   // (rest: rock, and whatever else is neither forest, field nor dry ground; cracks belong on slopes, less on a level town or marsh)
    col *= mix(vec3(1.0), mix(uTreeDark, uTreeLight, grain.r), tree * wild * calm);
    col *= 1.0 + ((grain.g - 0.5) * uGrainDepth.y * dry * wild * coarse + (grain.b - 0.5) * uGrainDepth.z * crop * rows + (grain.a - 0.5) * uGrainDepth.w * rest * wild) * calm;

    // 3. CLIFFS: steep ground shows bare earth, less under trees
    float cliff = smoothstep(uCliff.x, uCliff.y, slope + 0.12 * (grain.a - 0.5)) * (1.0 - 0.6 * tree) * uCliff.z;
    col = mix(col, mix(uEarthDry, uEarthWet, gWet) * (0.7 + 0.6 * grain.a), cliff);

    // 4. RANGE: the style's colouring of mountain country
    #ifdef OWN_MAP
    vec4 own = texture2D(uOwn, uv);
    #else
    vec4 own = vec4(0.0);
    #endif
    // (called everywhere, not only where mtn is over 0, so a style's derivatives and texture reads are never in a branch some pixels of a square skip)
    float ranged = smoothstep(0.0, uCliff.w, mtn);
    #ifdef OVERLAY
    ranged *= 1.0 - uOverlayLook.x * uOverlayAmount * texture2D(uOverlay, uv).a;   // (under a data map the style's snow and rock are let go: the peaks take the map's colour)
    #endif
    col = mix(col, rangePaint(col, vWorld.y, unlift(vWorld.y), slope, n, p, mtn, own), ranged);

    // 5. WIND: bands of light where the wind's wave leans the grass over
    vec2 lean = windAt(p) / max(windAmp, 1e-5);
    float sway = clamp(dry * wild * uWindSet.y + crop * uWindSet.z + tree * wild * uWindSet.w, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.6, mtn));
    // (the bands come in patches, as gusts do, drifting the same way: on the lowest tier wherever the clouds' noise is low, to save working out another)
    #ifdef LITE
    float slow = drifting(p), gust = 1.0 - slow * 1.15;
    #else
    float slow = uClouds > 0.0 ? drifting(p) : 0.0, gust = vnoise((p - vec2(uTime * uCloudSet.y * 0.6, 0.0)) / uWindSet2.x);
    #endif
    float band = (smoothstep(-0.2, 1.7, lean.x + 0.5 * lean.y) - 0.3) * smoothstep(uWindSet2.y, uWindSet2.z, gust);
    col *= 1.0 + uWindSet.x * band * sway * (0.5 + grain.g);

    // 6. LIGHT: the sun on the slope, through hill shadow and cloud shadow; the sky from above; a little from the far side
    float cloud = uClouds * smoothstep(uCloudSet.z, uCloudSet.w, slow);
    float sun = max(dot(n, uSunDir), 0.0) * mix(uLightSet.x, 1.0, shade) * (1.0 - uLightSet.z * cloud);
    vec3 sky = mix(uSkyDown, uSkyUp, 0.5 + 0.5 * n.y);
    vec3 light = uSunLight * sun + sky * (1.0 - uLightSet.w * cloud) + uSkyUp * uLightSet.y * max(dot(n, uFillDir), 0.0);
    vec3 lit = col * light;

    // 7. WATER
    vec4 wet = waterLook(p, vWorld, normalize(cameraPosition - vWorld), W, vBody, col, n, vec4(shade, cloud, mtn, max(inside, P.a)));   // (how far inside Washington: over water the paint's alpha is the state's own water, widely softened)
    lit = mix(lit, wet.rgb, wet.a);

    // 8. HAZE: ground seen far off along a shallow line of sight pales toward the sky (looking down on the map, none)
    vec3 eye = cameraPosition - vWorld;
    float reach = length(eye), flatness = reach / max(eye.y, 0.5);    // (flatness: 1 looking straight down, 2 at 30° below level, 6 at 10°)
    float haze = uHaze.z * smoothstep(uHaze.x, uHaze.y, flatness) * smoothstep(uHazeFar.x, uHazeFar.y, reach);
    lit = mix(lit, uHazeCol, haze);

    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>

    // 9. OVERLAY: over the land, in the screen's own colours
    #ifdef OVERLAY
    vec4 over = texture2D(uOverlay, uv);
    // (lit: the light here against level ground's in full sun, so a slope away from the sun or a hill's shadow darkens the map's colour as it does the land's)
    float level = dot(uSunLight * max(uSunDir.y, 0.05) + uSkyUp, vec3(1.0)), here = dot(light, vec3(1.0));
    over.rgb *= mix(1.0, clamp(here / max(level, 1e-3), 0.5, 1.2), uOverlayLook.y);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, over.rgb, over.a * uOverlayAmount * (1.0 - wet.a) * (1.0 - haze));
    #endif
  }
`;

// A FIELD's own shader (setDebug): the field's picture in place of the land, as written (after the tone curve, so
// its colours are not bent by it), the land's shape shaded into it if it asks; and the water as ever, unless the
// field is about the water too
const FIELD_MAIN = /* glsl */`
  uniform sampler2D uField; uniform vec2 uShow;        // the field's picture; it is laid over the water too, the relief is shaded into it (each 1 or 0)
  // a colour as a screen takes it -> the same colour as light is added up
  vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  void main() {
    vec2 p = vWorld.xz, uv = (p - uMap.xy) * uMap.zw;
    vec4 A = texture2D(uLandA, uv), W = texture2D(uWater, uv), P = texture2D(uPaint, uv * uPaintLand);
    if (uCut > 0.5 && texture2D(uLandB, uv).a < 0.5) discard;
    vec3 n = vec3(A.r * 2.0 - 1.0, 0.0, A.g * 2.0 - 1.0); n.y = sqrt(max(0.02, 1.0 - n.x * n.x - n.z * n.z));
    vec4 wet = waterLook(p, vWorld, normalize(cameraPosition - vWorld), W, vBody, fourth(P.rgb) * uPaintTop, normalize(n), vec4(A.b, 0.0, A.a, 1.0));
    gl_FragColor = vec4(wet.rgb, 1.0);
    #include <tonemapping_fragment>
    vec3 field = toLinear(texture2D(uField, uv).rgb);
    field *= mix(1.0, 0.6 + 0.4 * clamp(dot(normalize(n), uSunDir) / max(uSunDir.y, 0.1), 0.0, 1.25), uShow.y);   // (level ground as written, slopes toward the sun a little lighter, slopes away darker)
    gl_FragColor.rgb = mix(field, gl_FragColor.rgb, wet.a * (1.0 - uShow.x));
    #include <colorspace_fragment>
  }
`;

// ── the fields setDebug shows ─────────────────────────────────────────────────
// Each is painted a cell at a time into a picture on its own grid (G, or the water's finer F) in the colours the
// screen should show. on: the grid; wet: it is laid over the water as well as the land; relief: the land's shape is
// shaded into it; crisp: read a texel at a time, not blended (kinds and steps must not smear); colour(app): makes
// ready whatever it needs and hands back paint(px, o, k), which writes cell k's colour at px[o], px[o + 1], px[o + 2]
const rgb = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
const HEAT = [0xf4efdc, 0xf2d27a, 0xe8873a, 0xbf3a2b, 0x4d1238].map(rgb);        // little .. much
const BLUES = [0xd6eef2, 0x7cc4de, 0x2f7fc0, 0x15408c, 0x08184a].map(rgb);       // shallow .. deep; at the shore .. far out
const GREENS = [0xf4efc8, 0xb5d07a, 0x5a9e4a, 0x1f5c33].map(rgb);                // at the shore .. far inland
const HEIGHTS = [0x1f3f9c, 0x2596be, 0x35b779, 0xb5de2b, 0xfde725, 0xf89540, 0xd4436e, 0x7e1fa8].map(rgb);   // the sea's level .. the highest lakes
const INSIDE = [0x6f6a7d, 0xe9e2ae].map(rgb);                                    // outside Washington .. inside
const PALE = rgb(0xd8d2c0);                                                      // land, under a field that is about something else
const KINDS = [PALE, rgb(0x1f4e9c), rgb(0x35c4d8), rgb(0xe4439a)];               // land, sea, lake, river (water.js's KIND)
const COVER = { tree: 0x2f6b2f, crop: 0xd9b53a, built: 0xb0413e, shrub: 0xa89a5b, grass: 0xb9c26a, bare: 0x9b8f85, snow: 0xf4f7fa, water: 0x3d7fc4, wetland: 0x4f9f93 };
const ROADS = { 1: rgb(0x1c2b6b), 2: rgb(0x5b2a86), 3: rgb(0x3d3d3d) }, PULL = rgb(0xf6c58f), BED = rgb(0xe2702a);   // interstates, US highways, state routes; where a style's additions are drawn back to a road's height, and where the land itself is

const put = (px, o, c) => { px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; };
const toward = (px, o, c, share) => { for (let m = 0; m < 3; m++) px[o + m] += (c[m] - px[o + m]) * share; };
// the colour t of the way (0..1) along a list of colours
function ramp(colours, t, px, o) {
  const f = clamp(t, 0, 1) * (colours.length - 1), i = Math.min(colours.length - 2, Math.floor(f)), u = f - i, a = colours[i], b = colours[i + 1];
  px[o] = a[0] + (b[0] - a[0]) * u; px[o + 1] = a[1] + (b[1] - a[1]) * u; px[o + 2] = a[2] + (b[2] - a[2]) * u;
}

const FIELDS = {
  mtn: { on: 'G', relief: true, colour: ({ land }) => (px, o, k) => ramp(HEAT, land.mtn[k], px, o) },
  relief: { on: 'G', relief: true, colour: ({ land }) => (px, o, k) => ramp(HEAT, land.relief[k] / 2000, px, o) },   // (2,000 m of relief within 5 km: the darkest)
  kind: { on: 'F', wet: true, relief: true, crisp: true, colour: ({ water }) => (px, o, k) => put(px, o, KINDS[water.kind[k]]) },
  // the shore distance: greens inland and blues out on the water, each to 3 km; the shore itself dark, and a fainter line every km from it
  sdf: { on: 'F', wet: true, colour: ({ water }) => (px, o, k) => {
    const d = water.sdf[k], far = Math.abs(d), cell = water.F.cell;
    ramp(d < 0 ? BLUES : GREENS, far / 3, px, o);
    if (far < 0.6 * cell) toward(px, o, [0, 0, 0], 0.75); else if (far % 1 < cell) toward(px, o, [0, 0, 0], 0.25);
  } },
  // the water's level (0 to 6 map units, the low end spread out), and on land its nearest water's, washed out
  level: { on: 'F', wet: true, relief: true, crisp: true, colour: ({ water }) => (px, o, k) => {
    ramp(HEIGHTS, Math.sqrt(water.level[k] / 6), px, o);
    if (!water.kind[k]) toward(px, o, [235, 235, 235], 0.6);
  } },
  depth: { on: 'F', wet: true, relief: true, colour: ({ water }) => (px, o, k) => { if (water.kind[k]) ramp(BLUES, Math.sqrt(water.depth[k] / 400), px, o); else put(px, o, PALE); } },
  shade: { on: 'G', colour: ({ land }) => (px, o, k) => { px[o] = px[o + 1] = px[o + 2] = 255 * land.shade[k]; } },
  // the slope: red where it faces east, green where it faces north, blue where it lies level
  normal: { on: 'G', colour: ({ land }) => (px, o, k) => { px[o] = 127.5 + 127.5 * land.normal[3 * k]; px[o + 1] = 127.5 - 127.5 * land.normal[3 * k + 2]; px[o + 2] = 255 * land.normal[3 * k + 1]; } },
  cover: { on: 'G', relief: true, colour: ({ land }) => {
    const kinds = Object.keys(COVER).map((name) => [land.cover[name], rgb(COVER[name])]);
    return (px, o, k) => { let r = 0, g = 0, b = 0; for (const [share, c] of kinds) { r += share[k] * c[0]; g += share[k] * c[1]; b += share[k] * c[2]; } px[o] = r; px[o + 1] = g; px[o + 2] = b; };
  } },
  inWA: { on: 'G', relief: true, colour: ({ land }) => (px, o, k) => ramp(INSIDE, land.inWA[k], px, o) },
  // the highways by rank, drawn a cell wide (an interstate three) over the lesser ones. Round them, pale orange: how far
  // whatever a style adds is drawn back to the road's height (land.road.pull); deep orange: how far the land's own shape is (land.road.bed)
  roads: { on: 'G', relief: true, crisp: true, colour: ({ land }) => {
    const { w, h } = G, rank = new Uint8Array(w * h);
    for (const r of [...land.roads].sort((p, q) => q.rank - p.rank)) for (const [x, z] of r.pts) {
      const i = Math.round(iOf(x)), j = Math.round(jOf(z)), k = j * w + i;
      if (i < 1 || j < 1 || i > w - 2 || j > h - 2) continue;
      rank[k] = r.rank;
      if (r.rank === 1) rank[k - 1] = rank[k + 1] = rank[k - w] = rank[k + w] = 1;
    }
    return (px, o, k) => { if (rank[k]) put(px, o, ROADS[rank[k]]); else { put(px, o, PALE); toward(px, o, PULL, land.road.pull[k]); toward(px, o, BED, land.road.bed[k]); } };
  } },
};
export const DEBUG = Object.keys(FIELDS);

const fragment = (paintGlsl, waterGlsl, field) => `${HEAD}\n${paintGlsl}\n${waterGlsl}\n${field ? FIELD_MAIN : MAIN}`;

export function makeGround(app) {
  const { tier, data, water, land } = app, V2 = (a, b) => new THREE.Vector2(a, b), V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d), L = LOOK;
  const picture = makePaint({ data, water, land }), surface = makeWaterLook();
  // the wind's wave, for a map in km (wind.js's own numbers are the Terrain Lab's, in metres)
  WIND.uniforms.windFreq.value = L.wind.freq; WIND.uniforms.windSpeed.value = L.wind.speed; WIND.uniforms.windAmp.value = L.wind.amp;
  const b = (lift(2000) - 2 * lift(1000)) / 2, a = lift(1000) - b;     // proj.js's lift is k * (a + b * k): its two numbers, read off it
  const [lx, lz] = GRAIN.light, snow = ink(PAINT.snow);
  const uniforms = {
    uWater: { value: water.tex }, uLandA: { value: land.texA }, uLandB: { value: land.texB }, uPaint: { value: picture.texture }, uGrain: { value: makeGrain() },
    uCut: { value: 0 }, uOwn: { value: null }, uOverlay: { value: null }, uOverlayAmount: { value: 1 }, uOverlayLook: { value: V2(0, 0) }, uField: { value: null }, uShow: { value: V2(0, 0) },
    uMap: { value: V4(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)) },
    uPaintLand: { value: V2(...picture.land) }, uPaintQuilt: { value: V4(...picture.quilt) }, uPaintTop: { value: picture.top }, uQuiltKm: { value: QUILT.km },
    uGrainSet: { value: V4(L.grain.tile, 2 * L.grain.least * GRAIN.crowns / L.grain.tile, L.grain.strength, 0) },   // (a crown is 1 / GRAIN.crowns of the picture: at `least` pixels a crown, a size has handed over to the one twice as big)
    uGrainDepth: { value: V4(L.depth.dryFar, L.depth.dry, L.depth.rows, L.depth.rock) }, uBeyond: { value: L.beyond },
    uMirror: { value: V4(2 * lx * lx - 1, 2 * lx * lz, 2 * lx * lz, 2 * lz * lz - 1) },
    uTreeDark: { value: new THREE.Vector3(...L.tree.dark) }, uTreeLight: { value: new THREE.Vector3(...L.tree.light) },
    uCorner: { value: ink(L.pivot.corner) }, uEarthDry: { value: ink(L.cliff.dry) }, uEarthWet: { value: ink(L.cliff.wet) },
    uCliff: { value: V4(L.cliff.from, L.cliff.to, L.cliff.most, L.rangeEdge) }, uPivot: { value: V4(L.pivot.radius, L.pivot.rings, L.contour, 0) },
    uLift: { value: V2(a, b) }, uIce: { value: V2(0.5 * Math.min(snow.r, snow.g), 0.85 * Math.min(snow.r, snow.g)) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunLight: { value: new THREE.Color(1, 1, 1) }, uSkyUp: { value: new THREE.Color(0.3, 0.3, 0.3) }, uSkyDown: { value: new THREE.Color(0.1, 0.1, 0.1) },
    uFillDir: { value: new THREE.Vector3(1, 0, 0) }, uHazeCol: { value: new THREE.Color(1, 1, 1) },
    uCloudSet: { value: V4(L.cloud.size, L.cloud.speed, L.cloud.cover[0], L.cloud.cover[1]) }, uLightSet: { value: V4(L.shadow, L.fill, L.cloud.sun, L.cloud.sky) },
    uWindSet: { value: V4(L.wind.light, ...L.wind.sway) }, uWindSet2: { value: new THREE.Vector3(L.wind.gust, ...L.wind.gusty) }, uHaze: { value: V4(L.haze.from, L.haze.full, L.haze.most, L.water.beyond) },
    uTime: { value: 0 }, uClouds: { value: L.cloud.on }, uHazeFar: { value: V2(...L.haze.far) },
    ...surface.uniforms, ...WIND.uniforms,
  };
  // (the lowest tier reads its two tiling pictures from the nearest smaller copy alone, not between two: half the reads, and a faint step where one copy gives way to the next)
  if (tier === 'potato') for (const picture of [uniforms.uGrain.value, uniforms.uRipple.value]) picture.minFilter = THREE.LinearMipmapNearestFilter;
  let style = RANGE_PAINT, own = null, taken = Object.keys(style.uniforms);   // (taken: the uniforms the paint that is on added, to take off again)
  Object.assign(uniforms, style.uniforms);
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: fragment(style.glsl, surface.glsl, false),
    defines: tier === 'potato' ? { LITE: '' } : {}, extensions: { derivatives: true },   // (fwidth: WebGL1 has it only when asked)
  });
  material.name = 'ground';
  const ground = { material, uniforms, setPaint, setOverlay, setDebug, setSun, setClouds, setCut, tick, cut: false, paint: null, overlay: null, debug: null, clouds: L.cloud.on, picture };
  // the shader put together again from what is on now: the style's paint, and a field's own shader or the map's
  const build = () => { material.fragmentShader = fragment(style.glsl, surface.glsl, !!ground.debug); material.needsUpdate = true; };

  function setPaint(stylePaint) {
    const map = stylePaint && stylePaint.glsl ? stylePaint.map : null;
    if (map && !(map.data && map.data.length === G.w * G.h * 4)) throw new Error(`A range style's paint.map must hold ${G.w * G.h * 4} bytes (four for each cell of G), not ${map.data ? map.data.length : 'none'}.`);
    for (const name of taken) delete uniforms[name];
    taken = [];
    if (own) { own.dispose(); own = null; }
    ground.paint = stylePaint && stylePaint.glsl ? stylePaint : null;
    style = ground.paint || RANGE_PAINT;
    for (const [name, u] of Object.entries(style.uniforms || {})) {
      if (name in uniforms) { console.warn(`ground: a range style's uniform "${name}" is a name the ground already uses; it is left out (name a style's own k-something)`); continue; }
      uniforms[name] = u; taken.push(name);
    }
    if (map) {
      own = new THREE.DataTexture(map.data, G.w, G.h, THREE.RGBAFormat, THREE.UnsignedByteType);
      own.magFilter = own.minFilter = map.filter === 'nearest' ? THREE.NearestFilter : THREE.LinearFilter; own.generateMipmaps = false; own.needsUpdate = true;
      material.defines.OWN_MAP = '';
    } else delete material.defines.OWN_MAP;
    uniforms.uOwn.value = own;
    build();
  }

  function setCut(on) { ground.cut = !!on; uniforms.uCut.value = on ? 1 : 0; }

  function setOverlay(texture, amount = 1, look = {}) {
    const { mute = 0, light = 0 } = look;
    ground.overlay = texture ? { texture, amount, look: { mute, light } } : null;
    uniforms.uOverlayLook.value.set(mute, light);
    if (!!texture !== ('OVERLAY' in material.defines)) { if (texture) material.defines.OVERLAY = ''; else delete material.defines.OVERLAY; material.needsUpdate = true; }
    uniforms.uOverlay.value = texture || null; uniforms.uOverlayAmount.value = amount;
  }

  function setDebug(name) {
    const field = name ? FIELDS[name] : null, was = !!ground.debug;
    if (name && !field) console.warn(`ground: there is no field called "${name}" to show (there are ${DEBUG.join(', ')}); showing the map`);
    if (uniforms.uField.value) uniforms.uField.value.dispose();
    uniforms.uField.value = null;
    if (field) {
      const grid = field.on === 'F' ? water.F : G, n = grid.w * grid.h, px = new Uint8ClampedArray(4 * n).fill(255), paintCell = field.colour(app);   // (clamped: a colour a hair over 255 must not wrap round to 0)
      for (let k = 0; k < n; k++) paintCell(px, 4 * k, k);
      const tex = uniforms.uField.value = new THREE.DataTexture(new Uint8Array(px.buffer), grid.w, grid.h, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.magFilter = tex.minFilter = field.crisp ? THREE.NearestFilter : THREE.LinearFilter; tex.needsUpdate = true;
      uniforms.uShow.value.set(field.wet ? 1 : 0, field.relief ? 1 : 0);
    }
    ground.debug = field ? name : null;
    if (was !== !!field) build();
  }

  function setClouds(amount) { ground.clouds = uniforms.uClouds.value = amount; }

  // (the lights' own colours and strengths, over pi: as three.js has it for a matt surface)
  function setSun(sky) {
    const { sun, hemi } = sky, horizon = sky.horizon || hemi.color;
    uniforms.uSunDir.value.copy(sky.sunDir);
    uniforms.uSunLight.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    uniforms.uSkyUp.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI); uniforms.uSkyDown.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity / Math.PI);
    uniforms.uFillDir.value.set(-sky.sunDir.x, 0, -sky.sunDir.z).normalize();   // (level, from the side away from the sun: nothing of it falls on level ground, so ink's sums hold)
    uniforms.uHazeCol.value.copy(horizon).multiplyScalar(hemi.intensity / Math.PI * LOOK.haze.bright);
    surface.setSun(sky);
  }

  function tick(seconds) {
    uniforms.uTime.value += seconds;
    if (WIND.on) tickWind(seconds);
  }

  if (app.sky) setSun(app.sky);
  return ground;
}
