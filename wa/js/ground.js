// THE GROUND (plain, for now): the one material the whole map is drawn with, land and water under the same shader.
// This is the plain first version behind the interface the finished one will keep: it colours the land by what
// covers it, lights it, and lays flat blue water where the water's picture says there is water. Nothing in it asks
// for more than the weakest machine has: GLSL ES 1.00, four pictures (a WebGL1 fragment shader is sure of eight),
// none read in the vertex shader, no extensions.
//
// A PIXEL, in order:
//   1. place   where it is on the map, from its position (the mesh carries no texture coordinates), and so where
//              to read the three pictures the water and the land made: water.tex, land.texA, land.texB
//   2. land    forest green, crop gold and dry tan by the share of each in the cell, and a neutral for whatever is
//              left (rock, snow, towns); darker outside Washington
//   3. water   where the shore distance is under 0: blue, darker the deeper, with a pale line along the shore. The
//              shoreline is smoothed over about a pixel's width on the ground, worked out from how far off the pixel
//              is (not from derivatives, which WebGL1 has only as an extension), so it neither crawls up close nor
//              breaks up far off
//   4. light   the sun on the slope and the sky's light, added up here from what sky.js hands setSun: the very sums
//              three.js does for its own materials, so whatever stands on the map later is lit like the ground under
//              it. The slope and the baked shade come from land.texA (the mesh has no normals). A hill's shadow
//              keeps a share of the sun: this is a map, and must stay readable in it
//   5. field   with setDebug, one of the map's own fields in colours instead of all that, shown as written (after
//              the tone curve, so a field's colours are not bent by it)
//
//   makeGround(app) -> { material, uniforms, setPaint(stylePaint), setOverlay(texture, amount), setDebug(name),
//                        setSun(sky), tick(seconds), paint, overlay, debug }
//     app: { renderer, camera, water, land } now; app.sky if it is there yet
//     material: a THREE.ShaderMaterial for the ground's mesh (mesh.setMaterial); uniforms: its uniforms
//     setPaint(stylePaint or null): a range style's own colouring of mountain country ({ glsl, uniforms, map }).
//       REMEMBERED ONLY (as .paint): the plain ground paints every style alike
//     setOverlay(texture or null, amount = 1): a picture over the whole map (the districts). REMEMBERED ONLY (as
//       .overlay: { texture, amount }): the plain ground does not draw it
//     setDebug(name or null): one field shown in colours, or the map again. The field is made into a picture when
//       asked for, and the last one let go. .debug is the name showing, or null
//     setSun(sky): the sun's direction and the two lights' colours and strengths, from sky.js's sky
//     tick(seconds): once a frame, with the seconds gone by. Nothing moves yet; it keeps the size of a pixel up to date
//   DEBUG: the names setDebug takes
//   GROUND: the plain look's colours and numbers
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1, iOf, jOf } from './proj.js';
import { clamp } from './fields.js';

export const GROUND = {
  forest: 0x3f7f3c, crop: 0xd9b84c, dry: 0xbfae7c, other: 0xb3aea2,   // the land: under trees, under crops, dry ground (shrub and grass), and all the rest
  beyond: [0.5, 0.5],                                  // land outside Washington: how much of its brightness it keeps, and how far it is greyed
  shallow: 0x58a8cc, deep: 0x163f7c,                   // the water at the shore, and where it is 400 m deep or more
  foam: 0xdcecee, line: 0.16, lineMost: 0.6,           // the pale line along the shore: its colour, how far out it reaches (km), and its strength at the water's edge
  shadow: 0.35,                                        // how much of the sun still reaches ground in a hill's shadow
  hollow: 0.7,                                         // how much of the sky's light reaches ground the baked shade calls dark
  edge: 0.75,                                          // (pixels) the shoreline is smoothed over this much to either side
};

const VERTEX = /* glsl */`
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAGMENT = /* glsl */`
  uniform sampler2D uWater, uLandA, uLandB, uField;
  uniform vec4 uMap;                                   // the rectangle: its west and north edges (km), then one over its width and one over its depth
  uniform vec3 uSunDir, uSun, uSkyUp, uSkyDown;        // toward the sun; the sun's light, and the sky's from above and from below (each a colour times its strength)
  uniform vec3 uForest, uCrop, uDry, uOther, uShallow, uDeep, uFoam;
  uniform vec4 uLook;                                  // beyond (kept, greyed), shadow, hollow (GROUND's)
  uniform vec3 uLine;                                  // the shore's pale line: how far out it reaches (km), and its strength; then the shoreline's smoothing (pixels)
  uniform vec3 uShow;                                  // a field is shown; it is laid over the water too; the relief is shaded into it (each 1 or 0)
  uniform float uPixel;                                // the angle one pixel takes up (radians): times how far off a spot is, a pixel's size there
  varying vec3 vWorld;

  // the light on ground that faces n: the sun by how squarely it strikes (less of it in a hill's shadow), and the
  // sky's by how much of the sky the ground faces. Over pi, as three.js has it for a matt surface
  vec3 lightOn(vec3 n, float shade) {
    float sun = max(dot(n, uSunDir), 0.0) * mix(uLook.z, 1.0, shade);
    return (uSun * sun + mix(uSkyDown, uSkyUp, 0.5 + 0.5 * n.y) * mix(uLook.w, 1.0, shade)) * 0.3183099;
  }
  // a colour as a screen takes it -> the same colour as light is added up
  vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }

  void main() {
    vec2 uv = (vWorld.xz - uMap.xy) * uMap.zw;
    vec4 a = texture2D(uLandA, uv), b = texture2D(uLandB, uv), w = texture2D(uWater, uv);
    vec3 n = vec3(a.r * 2.0 - 1.0, 0.0, a.g * 2.0 - 1.0);
    n.y = sqrt(max(1.0 - dot(n, n), 0.0));

    vec3 land = uForest * b.r + uCrop * b.g + uDry * b.b + uOther * max(1.0 - b.r - b.g - b.b, 0.0);
    land = mix(mix(land, vec3(dot(land, vec3(0.2126, 0.7152, 0.0722))), uLook.y) * uLook.x, land, b.a);   // (b.a: how far inside Washington)

    float shore = (w.r - 0.5) * 6.0;                                     // (km to the nearest shore: under 0 on the water)
    float soft = distance(vWorld, cameraPosition) * uPixel * uLine.z;
    float wet = 1.0 - smoothstep(-soft, soft, shore);
    vec3 water = mix(uShallow, uDeep, w.g);                              // (w.g: the square root of the depth over 400 m)
    water = mix(water, uFoam, uLine.y * (1.0 - smoothstep(0.0, uLine.x, -shore)));

    // (water is lit as level ground, whatever the cells along its shore slope like, and takes half of a shadow)
    vec3 colour = mix(land * lightOn(n, a.b), water * lightOn(vec3(0.0, 1.0, 0.0), 0.5 + 0.5 * a.b), wet);
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    if (uShow.x > 0.5) {
      vec3 field = toLinear(texture2D(uField, uv).rgb);
      if (uShow.z > 0.5) field *= 0.6 + 0.4 * clamp(dot(n, uSunDir) / uSunDir.y, 0.0, 1.25);   // (level ground as written, slopes toward the sun a little lighter, slopes away darker)
      gl_FragColor.rgb = mix(field, gl_FragColor.rgb, wet * (1.0 - uShow.y));
    }
    #include <colorspace_fragment>
  }`;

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

export function makeGround(app) {
  const colour = (hex) => ({ value: new THREE.Color(hex) }), light = () => ({ value: new THREE.Color() });
  const uniforms = {
    uWater: { value: app.water.tex }, uLandA: { value: app.land.texA }, uLandB: { value: app.land.texB }, uField: { value: null },
    uMap: { value: new THREE.Vector4(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: light(), uSkyUp: light(), uSkyDown: light(),
    uForest: colour(GROUND.forest), uCrop: colour(GROUND.crop), uDry: colour(GROUND.dry), uOther: colour(GROUND.other),
    uShallow: colour(GROUND.shallow), uDeep: colour(GROUND.deep), uFoam: colour(GROUND.foam),
    uLook: { value: new THREE.Vector4(...GROUND.beyond, GROUND.shadow, GROUND.hollow) }, uLine: { value: new THREE.Vector3(GROUND.line, GROUND.lineMost, GROUND.edge) },
    uShow: { value: new THREE.Vector3(0, 0, 0) }, uPixel: { value: 0.001 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
  const ground = { material, uniforms, setPaint, setOverlay, setDebug, setSun, tick, paint: null, overlay: null, debug: null }, size = new THREE.Vector2();

  function setPaint(stylePaint) { ground.paint = stylePaint || null; }
  function setOverlay(texture, amount = 1) { ground.overlay = texture ? { texture, amount } : null; }

  function setDebug(name) {
    const field = name ? FIELDS[name] : null;
    if (name && !field) console.warn(`ground: there is no field called "${name}" to show (there are ${DEBUG.join(', ')}); showing the map`);
    if (uniforms.uField.value) uniforms.uField.value.dispose();
    uniforms.uField.value = null;
    if (field) {
      const grid = field.on === 'F' ? app.water.F : G, n = grid.w * grid.h, px = new Uint8ClampedArray(4 * n).fill(255), paint = field.colour(app);   // (clamped: a colour a hair over 255 must not wrap round to 0)
      for (let k = 0; k < n; k++) paint(px, 4 * k, k);
      const tex = uniforms.uField.value = new THREE.DataTexture(new Uint8Array(px.buffer), grid.w, grid.h, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.magFilter = tex.minFilter = field.crisp ? THREE.NearestFilter : THREE.LinearFilter; tex.needsUpdate = true;
    }
    uniforms.uShow.value.set(field ? 1 : 0, field && field.wet ? 1 : 0, field && field.relief ? 1 : 0);
    ground.debug = field ? name : null;
  }

  function setSun(sky) {
    uniforms.uSunDir.value.copy(sky.sunDir);
    uniforms.uSun.value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity);
    uniforms.uSkyUp.value.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity); uniforms.uSkyDown.value.copy(sky.hemi.groundColor).multiplyScalar(sky.hemi.intensity);
  }

  function tick(/* seconds */) {
    uniforms.uPixel.value = 2 * Math.tan(app.camera.fov * Math.PI / 360) / app.renderer.getDrawingBufferSize(size).y;
  }

  if (app.sky) setSun(app.sky);
  return ground;
}
