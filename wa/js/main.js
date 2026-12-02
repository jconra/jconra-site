// WASHINGTON: the page. A map of the state on a slab, seen from above through a narrow lens, as a board on a table
// is. This module makes the renderer and the camera, loads the map's data, has the water and the land worked out
// from it (water.js, land.js), lays the ground's mesh under the ground's material (mesh.js, ground.js), lights it
// (sky.js), and keeps the range styles (ranges/) so that they switch live. Everything else is handed the `app` made
// here and asks it for what it needs:
//
//   app = { renderer, scene, camera, controls, tier, quality, data, water, land, mesh, ground, sky, ui, bar, maps, overlay, legislative,
//           lines, labels, styles, style, dressed, views, setStyle(id), view(specOrName), fly(specOrName), fit(),
//           debug(name), onFrame(fn), render() }
//     tier: 'potato' | 'normal' | 'gaming' (TIER_SET says what each means here); quality: /src/quality.js's own
//       answer ({ tier, why, source })
//     styles: the range styles (ranges/index.js); style: the one that is on; dressed: what its dress() stood on
//       the land, or null
//     mesh: the ground as drawn. mesh.heightAt(x, z) is the height of the drawn surface, which on the potato tier's
//       coarse mesh is not quite land.heightAt(x, z): whatever must sit exactly on the ground sits on the mesh's
//     setStyle(id) -> a promise of the style: its shape made into the land, the mesh lifted to it, its paint
//       handed to the ground, its dress() swapped in and the last style's let go
//     setRelief(tall) -> a promise: the land drawn this tall (1 is 100%: proj.js's RELIEF; the panel's Relief slider).
//       The water's levels and the land's heights are carried over to the new curve, then the style made again on
//       them, so everything that stands on the land stands again (they watch land.version)
//     view(specOrName): the camera put somewhere. A spec is { at: [x, z] (km), dist (km from the spot looked at),
//       pitch (degrees down from level: 90 is straight down), turn (degrees clockwise from north that the camera
//       faces: 0 north, 90 east) }, and may say wide (km that must fit across the part of the window the panel
//       leaves free: the camera backs off until they do). The named ones are VIEWS below, and app.views; those
//       with a `name` are offered in the Views menu (bar.js)
//     fly(specOrName, seconds = CAMERA.fly): the same, but the camera glides there
//     fit(): the camera's picture fitted to the window again, centred in the part the panel leaves free (ui.covers)
//     overlay, legislative: the congressional and the legislative districts' pictures (overlay.js; each null without its file)
//     lines, labels, trees: the lines on the ground
//       (lines.js), the names (labels.js), the forest's little pines (trees.js)
//     landmarks: the dams, the orcas, the ferries, the barns and the wind turbines (landmarks.js)
//     works: the airports, and the industry and ports in the built-up land the towns leave empty (works.js)
//     filters, hover: the switches of what the map shows (filters.js, remembered for the visitor), and the card that
//       says what is under the pointer (hover.js)
//     stories: the stories' pins, their menu and the panel a story is read in (stories.js), or null without stories.json
//     bar: the row of menus along the top (bar.js);   maps: the Maps menu and the data map over the land (maps.js)
//     debug(name or null): one of the map's fields shown in colours (ground.js's DEBUG), or the map again
//     onFrame(fn) -> a function that stops it: fn(dt, seconds) is called before every frame is drawn
//     render(): one frame drawn now
//
// In the address: ?q=potato|normal|gaming forces a tier (/src/quality.js), ?gl1 a WebGL1 context, ?style=<id> opens
// on that range style (ranges/index.js: storybook or plain; otherwise the Filters' Storybook peaks switch decides), ?cut opens the map cut at the state's
// line (filters.js keeps it there), ?story=<id> opens on that story (stories.js), ?relief=<per cent> opens that tall (ui.js), and ?probe hands the page to a test rig as window.__wa (THE PROBE, below).
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { twoFingers } from './touch.js';
import { makeCut } from './cut.js';
import { makeGlide } from './glide.js';
import { makeStadiums } from './stadiums.js';
import { chooseTier } from '../../src/quality.js';
import { G, X0, X1, Z0, Z1, setTall, liftParts } from './proj.js';
import { clamp } from './fields.js';
import { loadData } from './data.js';
import { buildWater } from './water.js';
import { buildLand } from './land.js';
import { makeGroundMesh } from './mesh.js';
import { makeGround } from './ground.js';
import { makeSky } from './sky.js';
import { makeUI, firstRelief } from './ui.js';
import { makeOverlay } from './overlay.js';
import { makeLines } from './lines.js';
import { makeLabels } from './labels.js';
import { makeTrees } from './trees.js';
import { makeGrass } from './grass.js';
import { makeTowns } from './towns.js';
import { makeLandmarks } from './landmarks.js';
import { makeWorks } from './works.js';
import { makeFilters } from './filters.js';
import { makeHover } from './hover.js';
import { makeStories } from './stories.js';
import { makeBar } from './bar.js';
import { makeMaps } from './maps.js';
import { STYLES } from './ranges/index.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const rad = (degrees) => degrees * Math.PI / 180;

// QUALITY: what each tier means here. ratio: the most device pixels drawn for one pixel of the page; smooth: edges
// smoothed (multisampling: fixed once the renderer exists); stride: the ground has a point on every `stride`th cell
// of G; fine: the water's grid F has this many texels to a cell of G, each way. Potato is the machine with no
// graphics card, or with WebGL1 only: fewer pixels, a quarter of the points, the water worked out at half the detail
const TIER_SET = {
  potato: { ratio: 0.75, smooth: false, stride: 2, fine: 1 },
  normal: { ratio: 1.5, smooth: true, stride: 1, fine: 2 },
  gaming: { ratio: 2, smooth: true, stride: 1, fine: 2 },
};

const CAMERA = {
  fov: 30,                                             // (degrees, up and down) a narrow lens from far off: a table-top look, with little of a wide lens's stretch toward the edges
  dist: [6, 3200],                                     // (km) the nearest and the furthest the camera gets from the spot it looks at (the furthest lets an upright phone hold the whole map)
  tilt: 80,                                            // (degrees from straight down) the flattest the view gets: never level, never from below
  cursor: 68,                                          // (degrees from straight down) flatter than this the wheel zooms to the middle of the view, not to the pointer: three's zoom to the pointer gives up 20° above level, and drifts
  clear: [0.6, 0.03],                                  // the camera stays this far above the ground under it (map units), or this share of its distance if that is more
  settle: 0.25,                                        // (s) the spot looked at rides up and down with the land under it over about this long
  depth: [50, 0.5, 20, 900],                           // the nearest thing drawn is a 50th of the distance away, within 0.5 to 20 km; the furthest, 900 km beyond the spot looked at (the whole map from any corner)
  fly: 0.6,                                            // (s) how long the camera takes to glide to a view
};

// THE VIEWS: places worth looking from, by name
const VIEWS = {
  state: { at: [0, 20], dist: 940, pitch: 52, turn: 0, wide: 760, name: 'The whole state' },   // from the south
  sound: { at: [-115, -30], dist: 230, pitch: 80, turn: 0, name: 'Puget Sound' },
  cascades: { at: [-45, -10], dist: 330, pitch: 35, turn: 90, name: 'The Cascades from the Sound' },
  rainier: { at: [-66.6, 46.4], dist: 120, pitch: 30, turn: 110, name: 'Rainier' },
  snoqualmie: { at: [-40, -17], dist: 90, pitch: 32, turn: 100, name: 'Snoqualmie Pass' },
  north: { at: [-25, -145], dist: 210, pitch: 40, turn: 20, name: 'The North Cascades' },
  helens: { at: [-95, 138], dist: 190, pitch: 44, turn: 350, name: 'St Helens and the Gorge' },   // from the south, the Gorge in front
  olympics: { at: [-200, -62], dist: 200, pitch: 38, turn: 290, name: 'The Olympics' },             // from over the Sound, the ocean beyond
  basin: { at: [110, 45], dist: 330, pitch: 48, turn: 0, name: 'The Columbia Basin' },
  palouse: { at: [262, 50], dist: 170, pitch: 42, turn: 0, name: 'The Palouse' },
  gorge: { at: [-75, 180], dist: 150, pitch: 30, turn: 60 },
  chelan: { at: [15, -85], dist: 110, pitch: 40, turn: 320 },
};

// ── the renderer, the camera ──────────────────────────────────────────────────
// whatever stops the map being made is said on the page, in the loading note's place, and thrown on (to /src/oops.js)
const note = $('loading');
const fail = (e) => { note.textContent = `The map could not be made: ${e.message}`; throw e; };
const orFail = (work) => { try { return work(); } catch (e) { return fail(e); } };
// (?gl1: three.js is handed a WebGL1 context, so the weakest kind of machine can be tried on any)
const newRenderer = (smooth) => {
  if (!Q.has('gl1')) return new THREE.WebGLRenderer({ antialias: smooth });
  const canvas = document.createElement('canvas');
  return new THREE.WebGLRenderer({ canvas, context: canvas.getContext('webgl', { antialias: smooth }) });
};
// the tier is picked on a throwaway renderer first, so the real one can be made without smoothing on potato
// (smoothing cannot be changed once a context exists): the Terrain Lab's way
const QUAL = orFail(() => { const probe = newRenderer(false), q = chooseTier(probe); probe.dispose(); probe.forceContextLoss(); return q; }), TS = TIER_SET[QUAL.tier];
const renderer = orFail(() => newRenderer(TS.smooth));
renderer.setPixelRatio(Math.min(devicePixelRatio, TS.ratio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(CAMERA.fov, innerWidth / innerHeight, 1, 3000);
// MapControls: drag to slide over the ground, the wheel to zoom, toward the pointer; right-drag to turn and tilt.
// Two fingers on a touch screen are touch.js's: pinch to zoom, twist to turn, both up or down to tilt
const controls = new MapControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.12, zoomToCursor: true, zoomSpeed: 1.5, minDistance: CAMERA.dist[0], maxDistance: CAMERA.dist[1], maxPolarAngle: rad(CAMERA.tilt) });
twoFingers({ camera, controls, minDistance: CAMERA.dist[0], maxDistance: CAMERA.dist[1], maxPolar: rad(CAMERA.tilt) });   // (on a touch screen, two fingers pinch, twist and tilt as on a phone's own maps: touch.js)

const app = { renderer, scene, camera, controls, tier: QUAL.tier, quality: QUAL, data: null, water: null, land: null, mesh: null, ground: null, sky: null, ui: null,
  bar: null, maps: null, overlay: null, legislative: null, lines: null, labels: null, styles: STYLES, style: null, dressed: null, views: VIEWS, setStyle, setRelief, view, fly, fit, debug, onFrame, render };

// ── styles, views, fields ─────────────────────────────────────────────────────
const ms = {};                                                         // how long each part of the making took, and the last change of style (ms)
// everything an object and what hangs from it holds on the graphics card, let go
const scrap = (root) => root.traverse((o) => {
  if (o.geometry) o.geometry.dispose();
  for (const m of [].concat(o.material || [])) {
    for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u && u.value)]) if (v && v.isTexture) v.dispose();
    m.dispose();
  }
});

async function setStyle(id) {
  const style = STYLES.find((s) => s.info.id === id), t = performance.now();
  if (!style) throw new Error(`The map has no range style called "${id}".`);
  app.land.setStyle(style);                                            // its shape, then the roads, the water, the shores, the slopes and the shade
  app.mesh.setHeights(app.land.H);
  app.ground.setPaint(style.paint || null);
  if (app.ground.debug) app.ground.setDebug(app.ground.debug);         // (a field on show is painted again, from the new land)
  app.style = style; app.ui.show();
  if (app.dressed) { scene.remove(app.dressed); scrap(app.dressed); app.dressed = null; }
  if (style.dress) app.dressed = style.dress(app.land.ctx, app.land) || null;
  if (app.dressed) scene.add(app.dressed);
  ms.style = Math.round(performance.now() - t);
  return style;
}

async function setRelief(tall) {
  const t = performance.now(), was = setTall(tall);
  app.water.relift(was); app.land.relift(was);
  app.mesh.setField('aWater', app.land.shore.level, app.land.shore.kind);
  app.ground.uniforms.uLift.value.set(...liftParts());                 // (the ground's shader's own way back to metres)
  await setStyle(app.style.info.id);
  ms.relief = Math.round(performance.now() - t);
}

// where a view puts the spot looked at and the camera
function aim(specOrName) {
  const spec = typeof specOrName === 'string' ? VIEWS[specOrName] : specOrName;
  if (!spec) throw new Error(`The map has no view called "${specOrName}".`);
  const [x, z] = spec.at, y = app.land.heightAt(x, z), pitch = rad(clamp(spec.pitch, 90 - CAMERA.tilt, 89.9)), turn = rad(spec.turn || 0);   // (not quite straight down: from there the controls could not tell which way the camera faces)
  const free = app.ui ? innerWidth - app.ui.covers().right : innerWidth;
  const across = 2 * Math.tan(rad(camera.fov / 2)) * free / innerHeight, dist = clamp(Math.max(spec.dist, (spec.wide || 0) / across), ...CAMERA.dist);   // (across: the width seen at a distance of 1)
  return { target: new THREE.Vector3(x, y, z), position: new THREE.Vector3(x - Math.sin(turn) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist, z + Math.cos(turn) * Math.cos(pitch) * dist) };
}
// (whatever glide the last drag left is spent where it was, or it would carry the new view along)
const still = () => { controls.enableDamping = false; controls.update(); controls.enableDamping = true; };

function view(specOrName) {
  const { target, position } = aim(specOrName);
  flight.t = 1; still();
  controls.target.copy(target); camera.position.copy(position);
  controls.update();
}

// THE GLIDE: the spot looked at moves straight there, and the camera swings round it, the distance changing by the
// same share each moment (so a long zoom does not rush its last part), eased at both ends. Taking hold of the
// controls stops it where it is
const flight = { t: 1, s: CAMERA.fly, from: null, to: null };
function fly(specOrName, seconds = CAMERA.fly) {
  const { target, position } = aim(specOrName), arm = (t, p) => new THREE.Spherical().setFromVector3(p.clone().sub(t));
  still();
  Object.assign(flight, { t: seconds > 0 ? 0 : 1, s: seconds, from: { target: controls.target.clone(), arm: arm(controls.target, camera.position) }, to: { target, arm: arm(target, position) } });
  if (seconds <= 0) view(specOrName);
}
controls.addEventListener('start', () => { flight.t = 1; });
const glide = (dt) => {
  if (flight.t >= 1) return;
  flight.t = Math.min(1, flight.t + dt / flight.s);
  const t = flight.t, e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, { from, to } = flight;
  let turn = to.arm.theta - from.arm.theta;
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));                   // (the short way round)
  const arm = new THREE.Spherical(from.arm.radius * Math.pow(to.arm.radius / from.arm.radius, e), from.arm.phi + (to.arm.phi - from.arm.phi) * e, from.arm.theta + turn * e);
  controls.target.lerpVectors(from.target, to.target, e);
  camera.position.setFromSpherical(arm).add(controls.target);
  controls.update();
};

// the picture fitted to the window, its middle in the part the panel leaves free (the frustum is slid, not narrowed:
// what is seen keeps its size, and the spot looked at stays in the middle of the free part)
function fit() {
  const { right = 0, bottom = 0 } = app.ui ? app.ui.covers() : {};
  camera.aspect = innerWidth / innerHeight;
  if (right || bottom) camera.setViewOffset(innerWidth, innerHeight, right / 2, bottom / 2, innerWidth, innerHeight); else camera.clearViewOffset();
  camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  if (app.maps) app.maps.place();                                      // (the map's key kept clear of the panel on a phone)
}

function debug(name) { app.ground.setDebug(name || null); app.ui.show(); if (app.maps) app.maps.show(); }

// ── the loop ──────────────────────────────────────────────────────────────────
const frames = new Set(), clock = new THREE.Clock();
let seconds = 0, looping = true, fps = 60, shown = 0;
function onFrame(fn) { frames.add(fn); return () => frames.delete(fn); }

// THE CAMERA, each frame: the controls have their say, then the limits they do not keep. The spot looked at stays
// on the map and rides the land under it, the camera moving with it so the angle holds; the camera stays above the
// ground under it; and the nearest and furthest things drawn follow the distance, which keeps depth exact enough
// (a fixed pair wide enough for both a close look and the whole state leaves a 16-bit depth buffer too coarse)
function moveCamera(dt) {
  const t = controls.target, c = camera.position, land = app.land;
  controls.zoomToCursor = controls.getPolarAngle() < rad(CAMERA.cursor);
  controls.update();
  const x = clamp(t.x, X0, X1), z = clamp(t.z, Z0, Z1), rise = (land.heightAt(x, z) - t.y) * (1 - Math.exp(-dt / CAMERA.settle));
  c.x += x - t.x; c.y += rise; c.z += z - t.z; t.set(x, t.y + rise, z);
  const d = c.distanceTo(t), floor = land.heightAt(c.x, c.z) + Math.max(CAMERA.clear[0], CAMERA.clear[1] * d);
  if (c.y < floor) { c.y = floor; camera.lookAt(t); }
  camera.near = clamp(d / CAMERA.depth[0], CAMERA.depth[1], CAMERA.depth[2]); camera.far = d + CAMERA.depth[3];
  camera.updateProjectionMatrix();
}

function render(dt = 0) {
  moveCamera(dt);
  for (const fn of frames) fn(dt, seconds);
  app.ground.tick(dt);
  renderer.render(scene, camera);
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);                           // (a stall is not one long frame: nothing is moved on by more than a tenth of a second)
  seconds += dt;
  if (dt > 0) fps += (1 / dt - fps) * Math.min(1, dt * 2);
  render(dt);
  if ((shown += dt) > 0.5) {
    shown = 0; const info = renderer.info.render;
    $('hud').innerHTML = `<b>${Math.round(fps)} fps</b> · ${(1000 / Math.max(1, fps)).toFixed(1)} ms · ${info.calls} draws · ${(info.triangles / 1e6).toFixed(2)} M triangles · ${renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1'} · ${app.tier}`;
  }
}
// drawing goes on while the page is in sight and nobody has stopped it (the clock is read as it starts: time stood still is no frame's)
const run = () => { clock.getDelta(); renderer.setAnimationLoop(looping && !document.hidden ? frame : null); };
document.addEventListener('visibilitychange', run);
addEventListener('resize', fit);

// ── THE PROBE (?probe): the page handed to a test rig, the site's way ─────────
//   __wa.ready: true once the first whole frame is drawn;   __wa.app, __wa.THREE
//   __wa.loop(on): stops or starts the drawing;   __wa.snap(): draws ONE frame now and hands back the picture as a PNG
//     data URL (drawn and read in the same task: the drawing buffer is not kept from one task to the next)
//   __wa.view(specOrName), __wa.setStyle(id) and __wa.setRelief(tall) (promises), __wa.debug(name): the app's own
//   __wa.check(): the page's own checks (check.js, fetched only for the probe): [{ name, ok, got, want }], run again
//     whenever the land has changed
//   __wa.report(): { gl: 1 | 2, tier, style, tris (in the ground's mesh), calls, textures, geometries (as the last frame
//     left them), ms: { data, water, land, mesh, ground (the paint picture and the material), style (the last switch, all
//     of it), frame (the first one drawn), total },
//     failed: [the failed checks' names] }
const { runChecks } = Q.has('probe') ? await import('./check.js') : {};
let checks = null;
const check = () => { if (!checks || checks.version !== app.land.version) checks = { version: app.land.version, list: runChecks(app) }; return checks.list; };
const report = () => ({ gl: renderer.capabilities.isWebGL2 ? 2 : 1, tier: app.tier, style: app.style.info.id, tris: app.mesh.tris, calls: renderer.info.render.calls,
  textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, ms: { ...ms }, failed: check().filter((c) => !c.ok).map((c) => c.name) });
const probe = Q.has('probe') ? (window.__wa = { ready: false, app, THREE, loop: (on) => { looping = !!on; run(); }, snap: () => { render(); return renderer.domElement.toDataURL('image/png'); }, view, setStyle, setRelief, debug, check, report }) : null;

// ── the map made ──────────────────────────────────────────────────────────────
// (each step named on the page, with a breath after it so the words are on screen before the work starts; the page
// itself opens saying the first)
const say = (text) => { note.textContent = text; return new Promise((ok) => (document.hidden ? setTimeout(ok) : requestAnimationFrame(() => setTimeout(ok)))); };
const timed = async (name, work) => { const t = performance.now(), made = await work(); ms[name] = Math.round(performance.now() - t); return made; };
try {
  const t0 = performance.now();
  setTall(firstRelief());                                              // (how tall the land is drawn: the address's, else the visitor's last)
  app.data = await timed('data', () => loadData());
  await say('Working out the water');
  app.water = await timed('water', () => buildWater(app.data, { factor: TS.fine }));
  await say('Working out the land');
  app.land = await timed('land', () => buildLand(app.data, app.water, { tier: app.tier }));
  app.mesh = await timed('mesh', () => makeGroundMesh(G, { stride: TS.stride, shore: app.land.shore }));
  app.mesh.setField('aWater', app.land.shore.level, app.land.shore.kind);   // (the ground's shader tells whose water a pixel is by its point's nearest water)
  await say('Painting the land');
  app.sky = makeSky(app); app.ground = await timed('ground', () => makeGround(app));
  onFrame(glide);                                                       // (the camera's glide first: the lines and the names follow where it has put the camera)
  app.drift = makeGlide(app);                                           // (a quick drag slides on, and W A S D and the arrows move the map: glide.js)
  app.overlay = makeOverlay(app); app.legislative = makeOverlay(app, 'legislative'); app.lines = makeLines(app); app.labels = makeLabels(app); app.cut = makeCut(app);
  app.trees = makeTrees(app);                                         // (the forest's little pines: trees.js)
  app.grass = makeGrass(app);                                         // (the dry east's bunchgrass and sage: grass.js)
  app.towns = makeTowns(app);                                         // (the people as little houses, blocks and towers: towns.js)
  app.landmarks = makeLandmarks(app);                                 // (the dams, orcas, ferries, barns and wind turbines: landmarks.js)
  app.stadiums = makeStadiums(app);                                   // (Lumen Field and T-Mobile Park: stadiums.js; before works.js, which keeps its ground clear)
  app.works = makeWorks(app);                                         // (the airports, the industry and the ports: works.js)
  app.works.marks.push(...app.stadiums.marks);                        // (the stadiums' cards, by works.js's own way: hover.js reads its marks)
  app.bar = makeBar(app);                                              // (the menus along the top, and the Views: bar.js)
  app.ui = makeUI(app);
  app.maps = makeMaps(app);                                            // (the Maps menu, and a data map over the land: maps.js)
  app.filters = makeFilters(app); app.hover = makeHover(app);          // (what the map shows, and the card for what is pointed at)
  app.stories = makeStories(app);                                      // (the stories' pins and their menu: stories.js; null without stories.json)
  app.mesh.setMaterial(app.ground.material); scene.add(app.mesh.group);
  const asked = STYLES.find((s) => s.info.id === Q.get('style'));
  if (Q.has('style') && !asked) console.warn(`The map has no range style called "${Q.get('style')}"; it opens as the Filters say.`);
  await setStyle(asked ? asked.info.id : app.filters.on.storybook === false ? 'plain' : STYLES[0].info.id);   // (the Filters' Storybook peaks switch, unless the address says)
  app.filters.apply();                                                 // (the visitor's switches, or the defaults; ?cut opens the map cut at the state's line)
  fit(); view('state');
  await say('Drawing the map');
  await timed('frame', () => render());
  ms.total = Math.round(performance.now() - t0);
  note.remove(); run();
  app.maps.load();                                                     // (the data maps' list, for the menu and the credits, once the map is up)
  if (probe) probe.ready = true;
} catch (e) { fail(e); }
