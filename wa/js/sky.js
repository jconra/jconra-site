// THE SKY: the sun over the map, the colours of its light, the camera's exposure, and what stands behind the board.
// The sun follows /src/objects/daylight.js at Washington's own latitude (north is -z and east +x there as here), and
// the light's colours are that module's, so an afternoon here is the afternoon the Terrain Lab has. The map opens on a
// summer afternoon with the sun in the west-south-west a third of the way up: light from the side, which shows
// relief best. Two lights are put in the scene for whatever stands on the map (towns, trees: three's own materials);
// the ground's shader adds the same light up itself (ground.js, setSun). Behind the board is a dark slate, a little
// lighter in the middle, drawn by a shader of its own so it has no bands and needs no picture.
//
//   makeSky(app) -> { sunDir, sun, hemi, background, horizon, light, hour, setHour(h, { bake }) }
//     app: { renderer, scene } now; app.ground and app.land are looked for when the hour is set
//     sunDir: a unit Vector3 TOWARD the sun (kept up to date);  sun, hemi: the two lights (a DirectionalLight and a
//       HemisphereLight), in the hour's colours and strengths
//     background: the slate's colour in the middle (a Color, also the scene's own background behind the backdrop)
//     horizon: the sky's colour at the horizon for the hour (a Color): what far ground hazes toward and water mirrors
//     light: what lightAt gave for the hour now;  hour: the hour now
//     setHour(h, { bake = true }): moves the sun to solar time h (0..24, 12 = noon), sets the lights, the exposure
//       and the ground's colours, and has the land bake its shade for the new sun. The bake goes over the whole grid,
//       so a slider being dragged passes bake: false and bakes once on letting go
//   lightAt(hour, out) -> { dir, elev (degrees), sun, skyUp, skyDown (Colors, each times its strength), exposure, day }
//     the light of an hour, with nothing changed: the ground's shader, and ink below, work from this
//   ink(colour, out) -> Color: the paint that SHOWS as `colour` (a hex number or '#rrggbb', as on screen) on open level
//     ground at the map's opening hour: the colour taken back through three's ACES tone curve and the exposure, and
//     divided by the light such ground gets. So the paint's settings can be written as the colours wanted on screen.
//     A paint is not held under 1: snow as white as the screen goes is several times brighter than white paper
//   paintFor(r, g, b, out) -> out: the same for a colour given as three linear numbers, written into an array
//   shown(paint, out) -> Color: the other way, what a paint shows as there (sRGB, 0..1)
import * as THREE from 'three';
import { sunDirection, elevationOf, daylightAt, newDaylight } from '../../src/objects/daylight.js';

export const SKY = {
  hour: 15.5,                                          // (solar time) the opening hour: with lat and season below, the sun 34° up at 250° round from north (west-south-west)
  lat: 47.3,                                           // (degrees) Washington's middle
  season: 0.55,                                        // -1 midwinter .. 1 midsummer: about the middle of August
  turn: 0,                                             // (degrees) the sun's path left where it truly is
  far: 1000,                                           // (km) how far off the sun's light is stood (only its direction counts)
  gain: 1.9,                                           // the camera's exposure against the Terrain Lab's for the same hour: a map wants its snow white and its wheat bright, where the lab's noon leaves a white wall light grey
  slate: ['#27333f', '#0b1015'],                       // behind the board: in the middle, and at the screen's corners (the labs' own page colour)
  slateAt: [0.5, 0.56],                                // where on the screen the slate is lightest (across, up)
};

const LUMA = [0.2126, 0.7152, 0.0722];
// three r158's ACES curve (ACESFilmicToneMapping in its tonemapping_pars_fragment), as rows, and both ways round
const ACES_IN = [0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777];
const ACES_OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
const inverse = (m) => new THREE.Matrix3().set(...m).invert().transpose().elements;   // (three keeps a matrix by columns: turned over, its elements read as rows again)
const IN_BACK = inverse(ACES_IN), OUT_BACK = inverse(ACES_OUT);
const times = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
// the curve's fit backwards: the v that fit() turns into y (a quadratic's upper root; y kept under the curve's ceiling)
const fitBack = (y) => {
  y = Math.min(0.985, Math.max(0, y));
  const a = 1 - 0.983729 * y, b = 0.0245786 - 0.4329510 * y, c = -0.000090537 - 0.238081 * y;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
};

export function lightAt(hour, out = { dir: new THREE.Vector3(), sun: new THREE.Color(), skyUp: new THREE.Color(), skyDown: new THREE.Color(), day: newDaylight() }) {
  sunDirection(hour, SKY, out.dir);
  out.elev = elevationOf(out.dir);
  const day = daylightAt(out.elev, out.day);
  out.sun.copy(day.sun).multiplyScalar(day.sunI); out.skyUp.copy(day.hemiSky).multiplyScalar(day.hemiI); out.skyDown.copy(day.hemiGround).multiplyScalar(day.hemiI);
  out.exposure = day.exposure * SKY.gain;
  return out;
}

// the light open level ground gets at the opening hour, as the ground's shader adds it up (the sun by how high it
// stands, plus the sky's light from above, over pi), as one brightness; and the exposure then
const OPENING = (() => { const l = lightAt(SKY.hour), up = Math.max(0, l.dir.y); let lum = 0;
  ['r', 'g', 'b'].forEach((ch, i) => { lum += LUMA[i] * (l.sun[ch] * up + l.skyUp[ch]) / Math.PI; });
  return { level: lum, exposure: l.exposure }; })();

// a colour as the screen should show it (linear, 0..1) -> the paint for it, written into out[0..2]
export function paintFor(r, g, b, out) {
  const k = OPENING.exposure / 0.6 * OPENING.level;
  const x = OUT_BACK[0] * r + OUT_BACK[1] * g + OUT_BACK[2] * b, y = OUT_BACK[3] * r + OUT_BACK[4] * g + OUT_BACK[5] * b, z = OUT_BACK[6] * r + OUT_BACK[7] * g + OUT_BACK[8] * b;
  const u = fitBack(x), v = fitBack(y), w = fitBack(z);
  out[0] = Math.max(0, IN_BACK[0] * u + IN_BACK[1] * v + IN_BACK[2] * w) / k; out[1] = Math.max(0, IN_BACK[3] * u + IN_BACK[4] * v + IN_BACK[5] * w) / k; out[2] = Math.max(0, IN_BACK[6] * u + IN_BACK[7] * v + IN_BACK[8] * w) / k;
  return out;
}
const TRIPLE = [0, 0, 0];
export function ink(colour, out = new THREE.Color()) {
  out.set(colour);                                                     // (a hex is read as sRGB and kept as working, linear colour)
  paintFor(out.r, out.g, out.b, TRIPLE);
  return out.setRGB(TRIPLE[0], TRIPLE[1], TRIPLE[2]);
}
export function shown(paint, out = new THREE.Color()) {
  const k = OPENING.exposure / 0.6 * OPENING.level;
  const v = times(ACES_OUT, times(ACES_IN, [paint.r * k, paint.g * k, paint.b * k]).map(fit)).map((c) => Math.min(1, Math.max(0, c)));
  return out.setRGB(v[0], v[1], v[2]).convertLinearToSRGB();
}

// the slate behind everything: one big triangle over the whole screen, drawn first and furthest
function makeBackdrop() {
  const raw = (hex) => new THREE.Color(hex).convertLinearToSRGB();     // (the colour as the screen takes it: this shader writes it straight out)
  const uniforms = { uMid: { value: raw(SKY.slate[0]) }, uEdge: { value: raw(SKY.slate[1]) }, uAt: { value: new THREE.Vector2(...SKY.slateAt) }, uSize: { value: new THREE.Vector2(1, 1) } };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `
      uniform vec3 uMid, uEdge; uniform vec2 uAt, uSize;
      void main() {
        vec2 q = (gl_FragCoord.xy / uSize - uAt) * vec2(uSize.x / uSize.y, 1.0);
        vec3 c = mix(uMid, uEdge, smoothstep(0.0, 0.95, length(q)));
        vec3 r = fract(vec3(gl_FragCoord.xyx) * 0.1031); r += dot(r, r.yzx + 33.33);
        gl_FragColor = vec4(c + (fract((r.x + r.y) * r.z) - 0.5) / 255.0, 1.0);   // (a grain of noise under one step of colour: a dark, slow fade shows its steps otherwise)
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'backdrop'; mesh.frustumCulled = false; mesh.renderOrder = -1000;
  mesh.raycast = () => {};                                             // (not a thing in the scene: a ray looking for what is under the pointer passes it by)
  mesh.onBeforeRender = (renderer) => { renderer.getDrawingBufferSize(uniforms.uSize.value); };
  return mesh;
}

export function makeSky(app) {
  const { renderer, scene } = app;
  const light = lightAt(SKY.hour), sunDir = new THREE.Vector3(), horizon = new THREE.Color();
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sun = new THREE.DirectionalLight(0xffffff, 1);
  const background = new THREE.Color(SKY.slate[0]);
  scene.add(hemi, sun, sun.target, makeBackdrop());
  scene.background = background;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;                  // (ink() is worked out for this curve)

  const sky = { sunDir, sun, hemi, background, horizon, light, hour: SKY.hour, setHour };
  function setHour(h, { bake = true } = {}) {
    sky.hour = h; lightAt(h, light);
    sunDir.copy(light.dir); horizon.copy(light.day.horizon);
    sun.position.copy(sunDir).multiplyScalar(SKY.far);                   // (the light shines from there toward the map's middle)
    sun.color.copy(light.day.sun); sun.intensity = light.day.sunI;
    hemi.color.copy(light.day.hemiSky); hemi.groundColor.copy(light.day.hemiGround); hemi.intensity = light.day.hemiI;
    renderer.toneMappingExposure = light.exposure;
    if (app.ground) app.ground.setSun(sky);
    if (bake && app.land) app.land.bakeShade(sunDir);
  }
  setHour(SKY.hour);
  return sky;
}
