// THE ROCKETBOX LAB: the 115 Microsoft Rocketbox people (MIT) in one place (the game's maker, 2026-12-13: "Can you please
// make a lab that shows off those models from Microsoft? I'm just curious to see them").
//   the gallery: every person as a picture (their release's thumbnails), by group, with quick filters; nothing 3D loads
//   one person: standing at real size (metres) on 1 m squares, playing any of the 25 shared clips with crossfades
//     (walks on the spot), the face moved by its own shapes (smile, blink, brows, jaw, a few looks, Talk runs the mouth
//     shapes in a loop: shapes only, no sound and no microphone), day or studio light, mid or low detail
//   the line-up: a group side by side at true size (low files, a few at a time), each playing the picked clip from its
//     own start point at its own pace, never in step; tap one to open them
// Built the way the Dino Models Lab (math-games/labs/dino-models) is, its patterns copied, nothing taken across repos:
//   the windows: windows.js (the labs' movable windows) and ui.js (controls with hover descriptions), copies
//   the camera: orbit.js (the labs' camera, copied unchanged): orbit by default, fly beside it
//   the people: the rocketbox-threejs loader 0.1.3 (MIT, lib/rocketbox-threejs/, its built files as published), files
//     from its release v0.1.3 (avatars/, thumbs/, animations/, index.json), Microsoft Rocketbox's licence beside them
import * as THREE from 'three';
import { loadAvatar, AvatarAnimator, loadClipSet, clipSetUrl, clipSkeletonFor } from './lib/rocketbox-threejs/index.js';
import { makeMenus } from './windows.js?v=2';
import { el, chip, row, group, control, hoverTips } from './ui.js?v=1';
import { makeCamera } from './orbit.js?v=1';
import { GROUPS, groupOf, nameOf, CLIP_GROUPS, CLIPS, FACE_SLIDERS, LOOKS, VISEMES } from './people.js?v=1';

const Q = new URLSearchParams(location.search);
const phone = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 820;
const canvas = document.getElementById('c'), statusEl = document.getElementById('status'), galleryEl = document.getElementById('gallery');
const say = (t) => { statusEl.textContent = t; };
const INDEX = await (await fetch(new URL('index.json?v=1', import.meta.url))).json();
const PEOPLE = INDEX.avatars.map((p) => ({ ...p, name: nameOf(p), group: groupOf(p) }));
const BY_ID = new Map(PEOPLE.map((p) => [p.id, p]));
const groupName = (g) => (GROUPS.find((x) => x[0] === g) || [g, g])[1];
const mb = (b) => (b / 1048576).toFixed(2) + ' MB';
const m2 = (v) => v.toFixed(2) + ' m';
const clipWord = (n) => (CLIPS.get(n) || [n, n])[1];
// (the gallery's order: by group, then as the release lists them)
const ORDER = GROUPS.flatMap(([g]) => PEOPLE.filter((p) => p.group === g));

// ---- the renderer (three r0.160 from unpkg; WebGL2, else WebGL1, else a plain message) ----
function cannot(why) { const d = document.getElementById('cannot'); d.hidden = false; d.querySelector('p').textContent = why; return new Promise(() => {}); }
let renderer;
try {
  const attrs = { alpha: false, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: navigator.webdriver === true, powerPreference: 'high-performance' };
  const context = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
  if (!context) await cannot('This browser gives no WebGL (it may be turned off, or the graphics driver blocked), so the people cannot be drawn.');
  renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, preserveDrawingBuffer: navigator.webdriver === true });
} catch (e) { await cannot('WebGL would not start here (' + (e.message || e) + ').'); }
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const PR = Math.min(devicePixelRatio || 1, phone ? 1.75 : 2);
renderer.setPixelRatio(PR); renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.03, 600);

// ---- the light: day (sky, sun) or studio (a dark room, a key light, a fill and a light from behind) ----
const SKY = new THREE.Color(0xbfd3e6), ROOM = new THREE.Color(0x2b2a2e);
const hemi = new THREE.HemisphereLight(0xdfeaff, 0x7a6a52, 1.1);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02;
const fill = new THREE.DirectionalLight(0xc8d8ff, 0.9), rim = new THREE.DirectionalLight(0xffffff, 1.6);
scene.add(hemi, sun, sun.target, fill, rim);
let sunBox = [0, 0, 2];
function sunOver(cx, cz, r) {   // (the key light's shadow box made to cover what is shown)
  sunBox = [cx, cz, r];
  const studio = view.light === 'studio';
  sun.position.set(cx + (studio ? -r * 0.9 : r * 0.6), r * 1.6 + 3, cz + r * (studio ? 1.2 : 0.9)); sun.target.position.set(cx, 0, cz);
  const c = sun.shadow.camera; c.left = c.bottom = -r * 1.3; c.right = c.top = r * 1.3; c.near = 0.1; c.far = r * 5 + 20; c.updateProjectionMatrix();
  fill.position.set(cx + r * 1.4, r * 0.8 + 1, cz + r * 0.6); fill.target = sun.target;
  rim.position.set(cx + r * 0.3, r * 1.2 + 2, cz - r * 1.6); rim.target = sun.target;
}
function applyLight() {
  const studio = view.light === 'studio';
  scene.background = studio ? ROOM : SKY; scene.fog = studio ? null : new THREE.Fog(SKY, 120, 500);
  hemi.intensity = studio ? 0.35 : 1.1; sun.intensity = studio ? 2.6 : 2.4; sun.color.set(studio ? 0xfff4e8 : 0xfff1dc);
  fill.visible = rim.visible = studio;
  groundMat.color.set(studio ? 0x6c6c70 : 0xffffff); plainGround.color.set(studio ? 0x48474c : 0xbfae8f);
  sunOver(...sunBox);
}

// ---- the ground: 1 m squares (every 10 m a stronger line) ----
const groundTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), p = 102.4;
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { g.fillStyle = (i + j) % 2 ? '#c4b496' : '#bcab8c'; g.fillRect(i * p, j * p, p + 1, p + 1); }
  g.fillStyle = '#8a7a5e'; for (let i = 0; i < 10; i++) { g.fillRect(i * p - 1, 0, 2, 1024); g.fillRect(0, i * p - 1, 1024, 2); }
  g.fillStyle = '#6e604a'; g.fillRect(0, 0, 4, 1024); g.fillRect(1020, 0, 4, 1024); g.fillRect(0, 0, 1024, 4); g.fillRect(0, 1020, 1024, 4);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.repeat.set(40, 40); return t;
})();
const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }), plainGround = new THREE.MeshStandardMaterial({ color: 0xbfae8f, roughness: 0.95 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), groundMat);
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

// ---- labels over the 3D view (names in the line-up) ----
const labelsEl = document.getElementById('labels'), labels = new Set();
function label(text, cls, pos, tip, pri = 0) { const e = el('div', 'rb-label ' + (cls || ''), text); if (tip) e.title = tip; labelsEl.append(e); const L = { e, pos: pos.clone(), pri }; labels.add(L); return L; }
function dropLabels(set) { for (const L of set) { L.e.remove(); labels.delete(L); } set.clear(); }
const pv = new THREE.Vector3();
// (where two labels would lie over each other the nearer one is shown; zoom in and the others come back)
function placeLabels() {
  const W = innerWidth, H = innerHeight, taken = [];
  const list = [...labels].filter((L) => !L.e.hidden && L.e.style.visibility !== 'hidden');
  for (const L of list) L.d = camera.position.distanceToSquared(L.pos) - L.pri * 1e4;
  list.sort((a, b) => a.d - b.d);
  for (const L of list) {
    pv.copy(L.pos).project(camera);
    if (pv.z > 1 || pv.z < -1 || Math.abs(pv.x) > 1.3 || Math.abs(pv.y) > 1.3) { L.e.style.display = 'none'; continue; }
    const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * H, w = (L.w || (L.w = L.e.textContent.length * 6.8 + 16)) / 2;
    if (taken.some((r) => x + w > r[0] && x - w < r[1] && y > r[2] && y - 19 < r[3])) { L.e.style.display = 'none'; continue; }
    taken.push([x - w, x + w, y - 19, y]);
    L.e.style.display = ''; L.e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
  }
}

// ---- the people: each file downloaded the first time it is shown, then kept; every use is a copy of it ----
const masters = new Map();   // 'id.lod' -> Promise<Avatar> (never in the scene; its copies are)
function master(id, lod) {
  const key = id + '.' + lod;
  if (!masters.has(key)) masters.set(key, loadAvatar({ id, lod, baseUrl: new URL('avatars/', import.meta.url).href }, { castShadow: true, receiveShadow: true }));
  return masters.get(key);
}
// the two clip files, one a skeleton (the women's and the men's), loaded the first time someone is shown
const clipSets = {};
const clipSet = (sk) => (clipSets[sk] || (clipSets[sk] = loadClipSet(clipSetUrl(sk, new URL('animations/', import.meta.url).href))));
const hitGeo = new THREE.BoxGeometry(0.56, 1, 0.42), hitMat = new THREE.MeshBasicMaterial({ visible: false });
// one person in the scene: a copy of the loaded file, its own animator, an invisible box to tap
class Person {
  constructor(av, P, clips, lod) {
    this.av = av; this.P = P; this.clips = clips; this.lod = lod; this.pace = 1;
    this.root = new THREE.Group(); this.root.add(av.scene);
    this.anim = new AvatarAnimator(av, { fade: 0.3, inPlace: true });
    this.hit = new THREE.Mesh(hitGeo, hitMat); this.hit.userData.person = this; this.root.add(this.hit);
    this.shapes = new Map(); for (const k of av.morphs.keys()) { const m = k.match(/^(?:AK_\d+_|AA_VI_\d+_)(.+)$/); if (m) this.shapes.set((k.startsWith('AA_VI') ? 'v:' : '') + m[1], k); }
  }
  // (a clip this body has, fitted to it; one it lacks falls back to standing)
  clip(name) { return this.clips.clipFor(name, this.av) || this.clips.clipFor('idle', this.av); }
  play(name, { fade = 0.3, at = null, pace = this.pace, loop, restart = false } = {}) {
    const c = this.clip(name); if (!c) return null;
    const a = this.anim.play(c, { fade, timeScale: pace, loop, restart, inPlace: true });
    if (at != null) a.time = at * c.duration;
    return a;
  }
  // its size in the pose it stands in now: the top of the head (or hat) and the lowest point (the feet)
  measure() {
    this.root.updateMatrixWorld(true); const b = new THREE.Box3(), mb = new THREE.Box3();
    for (const m of this.av.skinnedMeshes) { m.computeBoundingBox(); mb.copy(m.boundingBox).applyMatrix4(m.matrixWorld); b.union(mb); }
    this.top = b.max.y - this.root.position.y; this.feet = b.min.y - this.root.position.y; this.wide = Math.max(b.max.x - b.min.x, 0.3);
    this.hit.scale.y = this.top; this.hit.position.y = this.top / 2;
    return b;
  }
  shape(name, w) { const k = this.shapes.get(name); if (k) this.av.setMorph(k, Math.min(1, Math.max(0, w))); }
  dispose() { this.anim.dispose(); this.av.dispose(); this.root.removeFromParent(); }
}
async function makePerson(id, lod) {
  const P = BY_ID.get(id), M = await master(id, lod), av = M.clone();
  const sk = clipSkeletonFor(av) || (P.gender === 'male' ? 'male' : 'female');   // (children: the set of their gender, fitted)
  return new Person(av, P, await clipSet(sk), lod);
}

// ---- what is shown: the gallery, one person, or the line-up ----
const shown = { person: null, token: 0, loading: 0 };
const lineup = { group: null, root: new THREE.Group(), items: [], labels: new Set(), token: 0, box: new THREE.Box3(), got: 0, loading: 0 };
scene.add(lineup.root);
const view = { mode: 'gallery', id: PEOPLE[0].id, clip: 'idle_breathe', speed: 1, paused: false, group: 'adults', filter: 'all', names: true, squares: true, shadows: true, light: 'day', lod: 'mid' };
if (Q.get('p') && BY_ID.has(Q.get('p'))) { view.mode = 'one'; view.id = Q.get('p'); }
if (Q.get('lineup') && GROUPS.some((g) => g[0] === Q.get('lineup'))) { view.mode = 'lineup'; view.group = Q.get('lineup'); }
if (Q.get('clip') && CLIPS.has(Q.get('clip'))) view.clip = Q.get('clip');
if (Q.get('lod') === 'low') view.lod = 'low';
if (Q.get('light') === 'studio') view.light = 'studio';
if (Q.get('names') === '0') view.names = false;
const face = { smile: 0, blink: 0, brows: 0, jaw: 0, frown: 0, extra: {}, talk: false, t: 0, seq: null };

// ---- the strip along the top: the three ways to look ----
const modesEl = document.getElementById('modes');
const MODES = [['gallery', 'Gallery', 'Every person as a picture, by group. Pick one to see them in 3D.'], ['one', 'One person', 'The person you picked, at real size on 1 m squares, with every clip and their face.'],
  ['lineup', 'Line-up', 'A group side by side at true size, each moving in their own time.']];
const modeChips = MODES.map(([id, t, tip]) => { const c = chip(t, tip, () => setMode(id)); modesEl.append(c); return [id, c]; });

// ---- the windows ----
const MENU = [
  { id: 'person', label: 'Person', title: 'Who is shown: their name, group, height, triangles and file size; the one before and after' },
  { id: 'clips', label: 'Clips', title: 'Play any of the 25 shared clips, in plain names; pause, speed, from the start' },
  { id: 'face', label: 'Face', title: 'Move the face: smile, blink, brows, jaw, a few looks, and Talk (the mouth shapes of speech, no sound)' },
  { id: 'lineup', label: 'Line-up', title: 'Which group stands in the line-up, and their names' },
  { id: 'view', label: 'View', title: 'The 1 m squares, shadows, the light (day or studio) and the detail level (mid or low)' },
];
try { if (!sessionStorage.getItem('rocketbox.windows.v1')) sessionStorage.setItem('rocketbox.windows.v1', JSON.stringify({ open: phone || innerWidth < 720 ? [] : ['person', 'clips'] })); } catch (_) { /* not kept */ }
const menus = makeMenus({ items: MENU, title: 'Rocketbox', store: 'rocketbox.windows.v1', onOpen: (id, on) => { if (on) refresh(id); }, top: () => document.querySelector('.el-top').getBoundingClientRect().bottom });
const builders = {}, refreshers = {};
function refresh(id) { const body = menus.body(id); if (!body.dataset.built) { body.dataset.built = '1'; builders[id](body); } if (refreshers[id]) refreshers[id](); }
const refreshOpen = () => { for (const it of MENU) if (menus.isOpen(it.id)) refresh(it.id); };
const dd = (dl, k, v, tip) => { const t = el('dt', null, k); if (tip) t.title = tip; dl.append(t, el('dd', null, v)); };

// THE PERSON
builders.person = (body) => {
  const head = el('div', 'rb-big'), facts = el('dl', 'rb-facts');
  const nav = row(chip('◀ Previous', 'The person before this one in the gallery (with its filter).', () => step(-1)), chip('Next ▶', 'The next person in the gallery (with its filter).', () => step(1)),
    chip('Gallery', 'Back to all the pictures.', () => setMode('gallery')));
  const credit = el('div', 'cw-note'); credit.innerHTML = 'Microsoft Rocketbox (MIT, © 2020 Microsoft): <a href="LICENSE-ROCKETBOX.md" target="_blank" rel="noopener">licence</a> · <a href="CREDITS.md" target="_blank" rel="noopener">credits</a>';
  body.append(head, facts, nav, credit);
  refreshers.person = () => {
    const P = BY_ID.get(view.id), A = shown.person && shown.person.P.id === view.id ? shown.person : null, lod = A ? A.lod : view.lod, L = P.levels[lod];
    head.textContent = P.name; facts.replaceChildren();
    dd(facts, 'Group', groupName(P.group) + (P.profession && P.group === 'rest' ? ' (' + P.profession.toLowerCase() + ')' : ''));
    dd(facts, 'Height', A ? m2(A.top) + ' standing (to the top of the head, hair or hat)' : view.mode === 'one' ? 'loading…' : 'measured when they are shown', 'Measured in the pose they stand in now, feet on the ground (the files are in metres).');
    dd(facts, 'Triangles', L.triangles.toLocaleString('en') + ' at ' + lod + ' detail', 'Mid: the full mesh. Low: simplified for crowds and phones. Compare in the View window.');
    dd(facts, 'File size', mb(L.bytes) + ' (' + L.textures + ' skin pictures, ' + (lod === 'low' ? '512' : '1024') + ' px)', 'The file the page downloads: the shape packed small (meshopt), the pictures as WebP.');
    dd(facts, 'Bones', P.bones + (P.bones === 53 ? ' (no face bones: the eyes and jaw do not move with the clips)' : P.bones < 80 ? ' (no nose bone)' : ''));
    dd(facts, 'File', P.id + '.' + lod + '.glb', 'Its name in the Rocketbox set.');
  };
};
// THE CLIPS
let clipChips = [];
builders.clips = (body) => {
  for (const [g, list] of CLIP_GROUPS) {
    const sec = group(g, !phone || g === CLIP_GROUPS[0][0], 'Tap the heading to fold the group away or open it.'), r = el('div', 'cw-row'); sec.append(r); body.append(sec);   // (a phone: the first group open, the rest folded, so the window stays small)
    for (const [n, word, tip] of list) { const c = chip(word, tip, () => pickClip(n)); c.dataset.clip = n; r.append(c); clipChips.push(c); }
  }
  const play = group('Playing', true, 'Pause, how fast, and from the start.');
  const pause = chip('Pause', 'Stop where it is, or go on.', () => { view.paused = !view.paused; sync(); });
  const again = chip('From the start', 'Play the clip again from its start.', () => { if (view.mode === 'one' && shown.person) shown.person.play(view.clip, { restart: true }); else playLineup(true); });
  const [spRow, spSync] = control(['speed', 'Speed', 0.1, 2, 0.05, 'How fast the clips play: 1 is their real speed.', (v) => v.toFixed(2) + '×'], { get: () => view.speed, set: (k, v) => { view.speed = v; }, changed: () => {} });
  const tnow = el('div', 'cw-sum');
  play.append(row(pause, again), spRow, tnow, el('div', 'cw-note', 'Walks play on the spot. The clips come without props or furniture: the phone, the cup, the chair are not there. In the line-up each person plays it from their own start point at their own pace.'));
  body.append(play);
  const sync = () => { pause.textContent = view.paused ? 'Play' : 'Pause'; pause.classList.toggle('on', view.paused); spSync(); };
  refreshers.clips = () => { markClip(); sync(); };
  refreshers.clipsTime = () => {
    const a = view.mode === 'one' && shown.person && shown.person.anim.current; if (!a) { tnow.textContent = view.mode === 'lineup' ? clipWord(view.clip) + ': everyone in their own time' : '–'; return; }
    const d = a.getClip().duration; tnow.textContent = clipWord(view.clip) + ': ' + Math.min(a.time, d).toFixed(1) + ' of ' + d.toFixed(1) + ' s';
  };
};
const markClip = () => { for (const c of clipChips) c.classList.toggle('on', c.dataset.clip === view.clip); };
function pickClip(n) {
  view.clip = n;
  if (view.mode === 'lineup') playLineup(); else if (shown.person) shown.person.play(n);
  markClip(); status();
}
// THE FACE
builders.face = (body) => {
  const sl = group('Shapes', true, 'Each slider moves the face\'s own shapes (the ARKit set every Rocketbox file carries).'); body.append(sl);
  const syncs = FACE_SLIDERS.map(([k, word, tip]) => { const [r, s] = control([k, word, 0, 1, 0.01, tip, (v) => Math.round(v * 100) + '%'], { get: () => face[k], set: (kk, v) => { face[k] = v; }, changed: () => applyFace() }); sl.append(r); return s; });
  const lk = group('Looks', true, 'One tap sets the sliders (and a few other shapes) to a look.'), lr = el('div', 'cw-row'); lk.append(lr); body.append(lk);
  for (const [word, tip, set, extra] of LOOKS) lr.append(chip(word, tip, () => { for (const [k] of FACE_SLIDERS) face[k] = set[k] || 0; face.extra = extra || {}; applyFace(); sync(); }));
  const talk = chip('Talk', 'The mouth runs through the shapes of speech in a loop (the visemes). Shapes only: no sound, no microphone.', () => { face.talk = !face.talk; if (!face.talk) applyFace(); sync(); });
  const reset = chip('Reset', 'Every face shape back to rest.', () => { for (const [k] of FACE_SLIDERS) face[k] = 0; face.extra = {}; face.talk = false; applyFace(); sync(); });
  const close = chip('Close up', 'Bring the camera to the face.', () => frameFace());
  const whole = chip('Whole body', 'Back to the whole person.', () => frameOne());
  body.append(row(talk, reset, close, whole));
  const sync = () => { syncs.forEach((s) => s()); talk.classList.toggle('on', face.talk); };
  refreshers.face = sync;
};
function applyFace(P = shown.person) {
  if (!P) return;
  P.av.resetMorphs();
  const w = {};
  for (const [k, , , names] of FACE_SLIDERS) for (const n of names) w[n] = (w[n] || 0) + face[k];
  for (const [n, v] of Object.entries(face.extra)) w[n] = (w[n] || 0) + v;
  for (const [n, v] of Object.entries(w)) P.shape(n, v);
}
// Talk: one viseme after another, each a moment long, eased in and out, with a short rest now and then
function talkStep(dt) {
  const P = shown.person; if (!P || !face.talk || view.mode !== 'one') return;
  face.t += dt * view.speed;
  if (!face.seq || face.t >= face.seq.end) {
    const prev = face.seq ? face.seq.v : null, rest = Math.random() < 0.12;
    face.seq = { v: rest ? null : VISEMES[(Math.random() * VISEMES.length) | 0], from: prev, start: face.t, end: face.t + (rest ? 0.25 + Math.random() * 0.3 : 0.09 + Math.random() * 0.1), w: 0.55 + Math.random() * 0.45 };
  }
  const s = face.seq, k = Math.min(1, (face.t - s.start) / 0.07);
  for (const v of VISEMES) P.shape('v:' + v, 0);
  if (s.from && k < 1) P.shape('v:' + s.from, (1 - k) * 0.8);
  if (s.v) P.shape('v:' + s.v, k * s.w);
}
// THE LINE-UP
builders.lineup = (body) => {
  const g = group('Who', true, 'Which group stands in the line-up. Big groups stand in rows of ten.'), grow = el('div', 'cw-row'); g.append(grow);
  const chips = GROUPS.map(([id, t, tip]) => { const c = chip(t, tip, () => { view.group = id; setMode('lineup', true); sync(); }); grow.append(c); return [id, c]; });
  const names = chip('Names', 'Each person\'s name over their head.', () => { view.names = !view.names; for (const L of lineup.labels) L.e.hidden = !view.names; sync(); });
  const note = el('div', 'cw-note', 'The line-up uses the low-detail files (about half a megabyte each), a few at a time. Each person moves in their own time: their own start point in the clip and their own pace. Tap a person to see them alone.');
  body.append(g, row(names, chip('Show it all', 'Bring the whole line-up into view.', () => frameLineup())), note);
  const sync = () => { chips.forEach(([id, c]) => c.classList.toggle('on', id === view.group)); names.classList.toggle('on', view.names); };
  refreshers.lineup = sync;
};
// THE VIEW
builders.view = (body) => {
  const tog = (key, text, tip, on) => { const c = chip(text, tip, () => { view[key] = !view[key]; on(); sync(); }); return [key, c]; };
  const ts = [tog('squares', '1 m squares', 'The ground in squares a metre across, a stronger line every 10 m. Off: plain ground.', applyView), tog('shadows', 'Shadows', 'The shadows of the main light.', applyView)];
  const [lRow, lSync] = control(['light', 'Light', [['day', 'Day'], ['studio', 'Studio']], 0, 0, 'Day: sky and sun. Studio: a dark room with a warm key light, a cool fill and a light from behind.'], { get: () => view.light, set: (k, v) => { view.light = v; }, changed: () => applyLight() });
  const [dRow, dSync] = control(['lod', 'Detail', [['mid', 'Mid'], ['low', 'Low']], 0, 0, 'The person shown alone: mid is the full mesh with 1024 px pictures; low is simplified (about 60% of the triangles) with 512 px pictures, for crowds and phones. The line-up always uses low.'],
    { get: () => view.lod, set: (k, v) => { view.lod = v; }, changed: () => { if (view.mode === 'one') showOne(view.id, { frame: false }); refreshOpen(); } });
  body.append(row(...ts.map((t) => t[1])), lRow, dRow);
  const sync = () => { ts.forEach(([k, c]) => c.classList.toggle('on', view[k])); lSync(); dSync(); };
  refreshers.view = sync;
};
function applyView() {
  ground.material = view.squares ? groundMat : plainGround;
  renderer.shadowMap.enabled = view.shadows; sun.castShadow = view.shadows; scene.traverse((o) => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
}

// ---- the picture moved over when windows cover the left of the screen (on a phone: when the master menu covers the
// top), so the person stands in the free part ----
const shift = { now: 0, want: 0, nowY: 0, wantY: 0 };
function measureShift() {
  let cover = 0, coverY = 0;
  if (view.mode !== 'gallery' && innerWidth >= 720) for (const w of document.querySelectorAll('.cw')) { if (w.hidden) continue; const r = w.getBoundingClientRect(); if (r.left < innerWidth * 0.4) cover = Math.max(cover, r.right); }
  if (view.mode !== 'gallery' && innerWidth < 720) for (const w of document.querySelectorAll('.cm, .cw')) { if (w.hidden) continue; const r = w.getBoundingClientRect(); if (r.top < innerHeight * 0.3) coverY = Math.max(coverY, r.bottom); }
  shift.want = cover > innerWidth * 0.62 ? 0 : cover / 2; shift.wantY = coverY > innerHeight * 0.45 ? 0 : coverY / 2;
}
function applyShift(dt) {
  const k = Math.min(1, dt * 6);
  shift.now += (shift.want - shift.now) * k; if (Math.abs(shift.now - shift.want) < 0.5) shift.now = shift.want;
  shift.nowY += (shift.wantY - shift.nowY) * k; if (Math.abs(shift.nowY - shift.wantY) < 0.5) shift.nowY = shift.wantY;
  if (shift.now < 0.5 && shift.nowY < 0.5) { if (camera.view && camera.view.enabled) camera.clearViewOffset(); } else camera.setViewOffset(innerWidth, innerHeight, -shift.now, -shift.nowY, innerWidth, innerHeight);
}
const freeX = () => 1 - 2 * shift.want / innerWidth, freeY = () => 1 - 2 * shift.wantY / innerHeight;
// (what is under the pointer: a person's box, else the ground)
const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
function hitAt(cx, cy) {
  const r = canvas.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); rc.setFromCamera(ndc, camera);
  const what = [ground]; if (view.mode === 'one' && shown.person) what.push(shown.person.root); if (view.mode === 'lineup') what.push(lineup.root);
  return rc.intersectObjects(what, true)[0] || null;
}
const pickAt = (cx, cy) => { const h = hitAt(cx, cy); return h ? h.point.toArray() : null; };
// a tap (not a drag) on a person in the line-up opens them
{
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.id) return; const d = down; down = null;
    if (view.mode !== 'lineup' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 450) return;
    const h = hitAt(e.clientX, e.clientY), P = h && h.object.userData.person; if (P) openPerson(P.P.id);
  });
}

// ---- the camera: orbit by default, fly beside it ----
const cam = { pos: new THREE.Vector3(2, 1.6, 4), yaw: 0, pitch: -0.1 };
const placeCamera = () => { camera.position.copy(cam.pos); camera.rotation.set(cam.pitch, cam.yaw, 0, 'YXZ'); camera.updateMatrixWorld(); };
let reach = 4;
const C = makeCamera({
  canvas, cam, axes: 'three', fov: () => camera.fov * Math.PI / 180, ground: () => 0, pick: (cx, cy) => pickAt(cx, cy), clear: 0.05, store: 'rocketbox.camera', menus, hint: document.querySelector('.el-hint'),
  near: () => 0.25, far: () => 200, reach: () => reach, speed: () => Math.max(1, reach * 0.25),
  fly: { fast: 4, wheel: () => Math.max(0.02, cam.pos.y * 0.01), pinch: () => 0.01, slide: () => 0.01, look: 0.004, lookY: -1, level: true, floor: true },
});

// ---- ONE PERSON ----
function clearOne() { if (shown.person) shown.person.dispose(); shown.person = null; }
async function showOne(id, { frame = true } = {}) {
  view.id = id; const P = BY_ID.get(id), lod = view.lod;
  const me = ++shown.token; shown.loading++; say('Bringing in ' + P.name + ' (' + mb(P.levels[lod].bytes) + ')…'); refreshOpen();
  let A;
  try { A = await makePerson(id, lod); } finally { shown.loading--; }
  if (me !== shown.token || view.mode !== 'one') { A.dispose(); return; }
  // (the clip set before it is drawn, so no frame shows the bind pose)
  const keep = shown.person && shown.person.anim.current, t = keep ? keep.time : 0;
  clearOne(); shown.person = A;
  A.play(view.clip, { fade: 0 }); if (keep) A.anim.current.time = Math.min(t, A.anim.current.getClip().duration);
  A.anim.update(0); A.measure(); scene.add(A.root);
  applyFace(A); applyView(); sunOver(0, 0, 2);
  if (frame) frameOne();
  status(); refreshOpen();
}
function frameOne() {
  const A = shown.person; if (!A) return; measureShift();
  const h = A.top || 1.75, t = Math.tan(camera.fov * Math.PI / 360);
  const d = Math.max(h * 0.6 / (t * Math.max(0.5, freeY())), 0.5 / (t * camera.aspect * Math.max(0.3, freeX()))) * 1.05;
  reach = d; C.lookFrom([d * 0.42, h * 0.62 + d * 0.08, d * 0.9], [0, h * 0.5, 0]);
}
function frameFace() {
  const A = shown.person; if (!A) return; const h = A.top || 1.75, head = A.av.getBone('Bip01 Head'), p = new THREE.Vector3(0, h - 0.12, 0);
  if (head) head.getWorldPosition(p); p.y += 0.04;
  const d = 0.62 / Math.max(0.6, Math.min(1, camera.aspect)); reach = d; C.lookFrom([p.x + d * 0.3, p.y + 0.03, p.z + d * 0.95], [p.x, p.y, p.z]);
}
function step(dir) { const list = ORDER.filter(passes), i = list.findIndex((p) => p.id === view.id), P = list[(i + dir + list.length) % list.length] || ORDER[0]; showOne(P.id); }
function openPerson(id) { view.mode = 'one'; view.id = id; setMode('one'); }

// ---- THE LINE-UP: a group in rows of ten at most (the front row nearest), side by side, all at true size ----
const GAP = 0.85, ROW_GAP = 1.9, perRow = () => (innerWidth < innerHeight ? 6 : 10);   // (a phone held upright: rows of six)
function membersOf(g) {
  const list = ORDER.filter((p) => p.group === g);
  // (the children with a woman and a man beside them, to show their size)
  return g === 'children' ? [...list, BY_ID.get('Female_Adult_01'), BY_ID.get('Male_Adult_01')] : list;
}
function layout(g) {
  const list = membersOf(g), rows = Math.ceil(list.length / perRow()), per = Math.ceil(list.length / rows);
  return list.map((P, i) => { const r = Math.floor(i / per), k = i % per, n = Math.min(per, list.length - r * per); return { P, x: (k - (n - 1) / 2) * GAP + (r % 2 ? GAP / 2 : 0), z: -r * ROW_GAP, scale: g === 'children' && i >= list.length - 2 }; });
}
function clearLineup() { for (const it of lineup.items) if (it.A) it.A.dispose(); lineup.items = []; dropLabels(lineup.labels); lineup.group = null; }
async function buildLineup() {
  if (lineup.group === view.group) { status(); return; }
  clearLineup(); lineup.group = view.group; const me = ++lineup.token;
  const spots = layout(view.group); lineup.box.makeEmpty(); lineup.got = 0;
  for (const s of spots) {
    const it = { ...s, A: null }; lineup.items.push(it);
    it.L = label(s.P.name + (s.scale ? ' (for size)' : ''), s.scale ? 'size' : '', new THREE.Vector3(s.x, 1.95, s.z), s.P.id + ': ' + groupName(s.P.group) + '. Tap to see them alone.'); it.L.e.hidden = !view.names; lineup.labels.add(it.L);
    lineup.box.expandByPoint(new THREE.Vector3(s.x - 0.4, 0, s.z - 0.3)); lineup.box.expandByPoint(new THREE.Vector3(s.x + 0.4, 1.85, s.z + 0.3));
  }
  const c = lineup.box.getCenter(new THREE.Vector3()), r = lineup.box.getSize(new THREE.Vector3()).length() / 2;
  sunOver(c.x, c.z, Math.max(2.5, r)); frameLineup();
  // the people, four at a time, the front row first
  let next = 0; const n = lineup.items.length; lineup.loading = n;
  const one = async () => {
    while (next < n) {
      const it = lineup.items[next++];
      let A; try { A = await makePerson(it.P.id, 'low'); } catch (e) { window.__oops && window.__oops('Could not load ' + it.P.id + ': ' + (e.message || e)); lineup.loading--; continue; }
      if (me !== lineup.token) { A.dispose(); return; }
      A.root.position.set(it.x, 0, it.z); it.A = A;
      // (never in step: their own start point in the clip and their own pace)
      A.pace = 0.85 + Math.random() * 0.3; A.play(view.clip, { fade: 0, at: Math.random(), loop: true });
      A.anim.update(0); A.measure(); it.L.pos.y = A.top + 0.12; lineup.root.add(A.root);
      lineup.got++; lineup.loading--; if (view.mode === 'lineup') status();
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  applyView(); if (me === lineup.token) status();
}
function playLineup(restart = false) {
  for (const it of lineup.items) if (it.A) it.A.play(view.clip, { at: Math.random(), loop: true, restart });
}
function frameLineup() {
  const b = lineup.box; if (b.isEmpty()) return; measureShift(); const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const t = Math.tan(camera.fov * Math.PI / 360);
  const fit = Math.max((s.x / 2 + 0.6) / (t * camera.aspect * Math.max(0.4, freeX())), (s.z * 0.25 + s.y * 0.75) / (t * Math.max(0.5, freeY()))) * 1.08; reach = fit;
  const rows = Math.round(s.z / ROW_GAP) + 1, up = 0.16 + 0.07 * (rows - 1);   // (more rows: the camera higher, so the back rows show over the front)
  C.lookFrom([c.x, 1.2 + fit * up, c.z + s.z / 2 + fit * 0.98], [c.x, s.y * 0.45, c.z]);
}

// ---- the gallery ----
const FILTERS = [['all', 'Everyone', 'All 115.'], ['women', 'Women', 'Grown women only.'], ['men', 'Men', 'Grown men only.'], ['children', 'Children', 'The two girls and two boys.']];
function passes(P) { const f = view.filter; return f === 'all' || (f === 'children' ? P.age === 'child' : P.age === 'adult' && P.gender === (f === 'women' ? 'female' : 'male')); }
let filterChips = [], sections = [];
function buildGallery() {
  const top = el('p', 'rb-say'); top.innerHTML = PEOPLE.length + ' people from Microsoft Rocketbox: everyday clothes, children and work clothes. Pick one to see them in 3D at real size; nothing is downloaded until you do. ' +
    '<span class="rb-credit">MIT licence, © 2020 Microsoft (<a href="LICENSE-ROCKETBOX.md" target="_blank" rel="noopener">licence</a>, <a href="CREDITS.md" target="_blank" rel="noopener">credits</a>); made small for three.js by ch-bas/rocketbox-threejs (MIT, <a href="lib/rocketbox-threejs/LICENSE" target="_blank" rel="noopener">licence</a>).</span>';
  const fr = el('div', 'rb-filters'); filterChips = FILTERS.map(([id, t, tip]) => { const c = chip(t, tip, () => { view.filter = id; filterGallery(); }); fr.append(c); return [id, c]; });
  galleryEl.replaceChildren(top, fr); sections = [];
  for (const [gid, name, tip] of GROUPS) {
    const ps = PEOPLE.filter((p) => p.group === gid);
    const h = el('h2', null, name); h.append(chip('Line them up', 'All the ' + name.toLowerCase() + ' side by side at true size' + (gid === 'children' ? ', with a woman and a man for size' : '') + '.', () => { view.group = gid; setMode('lineup', true); }));
    const grid = el('div', 'rb-tiles'), tiles = [];
    for (const P of ps) {
      const t = el('button', 'rb-tile'); t.title = P.id + ' · ' + mb(P.levels.mid.bytes) + ' (mid), ' + mb(P.levels.low.bytes) + ' (low)'; t.onclick = () => openPerson(P.id);
      const img = el('img'); img.src = 'thumbs/' + P.id + '.webp'; img.alt = P.name; img.loading = 'lazy'; img.decoding = 'async';
      t.append(img, el('b', null, P.name)); grid.append(t); tiles.push([P, t]);
    }
    const say2 = el('p', 'rb-say', tip); galleryEl.append(h, say2, grid); sections.push({ h, say2, grid, tiles });
  }
  filterGallery();
}
function filterGallery() {
  for (const [id, c] of filterChips) c.classList.toggle('on', id === view.filter);
  for (const S of sections) { let n = 0; for (const [P, t] of S.tiles) { const ok = passes(P); t.hidden = !ok; n += ok; } S.h.hidden = S.say2.hidden = S.grid.hidden = n === 0; }
}

// ---- switching ----
function setMode(m, rebuild = false) {
  view.mode = m;
  // (a phone draws a line-up at one pixel per screen pixel: a crowd costs the most where a pixel costs the most)
  const pr = phone && m === 'lineup' ? 1 : PR; if (renderer.getPixelRatio() !== pr) { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); }
  for (const [id, c] of modeChips) c.classList.toggle('on', id === m);
  galleryEl.hidden = m !== 'gallery'; document.body.classList.toggle('in-gallery', m === 'gallery');
  if (shown.person) shown.person.root.visible = m === 'one';
  lineup.root.visible = m === 'lineup'; for (const L of lineup.labels) L.e.style.visibility = m === 'lineup' ? '' : 'hidden';
  if (m === 'one') { if (!shown.person || shown.person.P.id !== view.id || shown.person.lod !== view.lod) showOne(view.id); else { sunOver(0, 0, 2); frameOne(); } }
  if (m === 'lineup') { if (rebuild || lineup.group !== view.group) buildLineup(); else { const c = lineup.box.getCenter(new THREE.Vector3()); sunOver(c.x, c.z, Math.max(2.5, lineup.box.getSize(new THREE.Vector3()).length() / 2)); frameLineup(); } }
  status(); refreshOpen();
}
function status() {
  if (view.mode === 'gallery') say('Pick a person, or Line them up to see a group side by side.');
  else if (view.mode === 'one') { const A = shown.person, P = BY_ID.get(view.id); say(A && A.P.id === view.id ? P.name + ': ' + m2(A.top) + ' tall · ' + clipWord(view.clip) : 'Bringing in ' + P.name + '…'); }
  else say('Line-up: ' + groupName(view.group).toLowerCase() + ', ' + lineup.got + ' of ' + lineup.items.length + ' here' + (lineup.loading > 0 ? '…' : '') + ' · ' + clipWord(view.clip));
}
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---- the frame ----
const clock = new THREE.Clock(); let last = 0;
const frames = []; // (the last frames' times, for the rigs and the counts)
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, clock.getDelta());
  if (view.mode === 'gallery') return;
  const t0 = performance.now(), adt = view.paused ? 0 : dt * view.speed;
  if (shown.person && view.mode === 'one') { shown.person.anim.update(adt); talkStep(view.paused ? 0 : dt); }
  if (view.mode === 'lineup') for (const it of lineup.items) if (it.A) it.A.anim.update(adt * it.A.pace);
  C.update(dt); placeCamera(); applyShift(dt); renderer.render(scene, camera); placeLabels();
  frames.push(performance.now() - t0); if (frames.length > 240) frames.shift();
  const t = performance.now(); if (t - last > 200) { last = t; measureShift(); if (refreshers.clipsTime && menus.isOpen('clips')) refreshers.clipsTime(); }
}

// ---- for the rigs: checks and pictures ----
window.RB = {
  view, PEOPLE, menus, renderer, scene, camera, shown, lineup, face, frames,
  showOne, setMode, pickClip, frameOne, frameFace, frameLineup, applyFace, applyLight, refreshOpen, openPerson,
  busy: () => shown.loading + Math.max(0, lineup.loading),
  // (resolves when what is shown has come: the person, or everyone in the line-up)
  settle: () => new Promise((res) => { const f = () => (RB.busy() === 0 && (view.mode !== 'one' || (shown.person && shown.person.P.id === view.id)) && (view.mode !== 'lineup' || lineup.items.length > 0) ? res() : setTimeout(f, 100)); f(); }),
  lookFrom: (from, at) => C.lookFrom(from, at),
  // frames drawn over a few seconds: the mean and the slowest tenth, in ms (with the page's own work in each)
  measureFrames: (ms = 3000) => new Promise((res) => { const ts = []; const t0 = performance.now(); const f = (t) => { ts.push(t); if (t - t0 < ms) requestAnimationFrame(f); else { const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b); res({ n: d.length, mean: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(2), p90: +d[Math.floor(d.length * 0.9)].toFixed(2), work: +(frames.reduce((a, b) => a + b, 0) / frames.length).toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }); } }; requestAnimationFrame(f); }),
  setFace(o) { Object.assign(face, o); applyFace(); refreshOpen(); },
  look: (name) => { const L = LOOKS.find((x) => x[0] === name); for (const [k] of FACE_SLIDERS) face[k] = L[2][k] || 0; face.extra = L[3] || {}; applyFace(); refreshOpen(); },
  windows(open) { for (const it of MENU) menus.open(it.id, open.includes(it.id)); measureShift(); },
  // step the clock by hand (films and pictures)
  stepAll(dt) { if (shown.person) shown.person.anim.update(dt); for (const it of lineup.items) if (it.A) it.A.anim.update(dt * it.A.pace); },
  // one person loaded the way the page loads them, playing a clip for a while: their size, feet and anything odd
  async check(id, lod, clip = 'idle', secs = 2) {
    const A = await makePerson(id, lod), out = { id, lod, skeleton: A.clips.skeleton, bones: A.av.skeleton ? A.av.skeleton.bones.length : 0, morphs: A.av.morphs.size };
    A.play(clip, { fade: 0 }); A.anim.update(0); scene.add(A.root); A.measure(); out.top = +A.top.toFixed(3); out.feet = +A.feet.toFixed(3);
    let lo = Infinity, hi = -Infinity, bad = false;
    for (let i = 0; i < secs * 30; i++) { A.anim.update(1 / 30); A.measure(); lo = Math.min(lo, A.feet); hi = Math.max(hi, A.feet); if (!isFinite(A.top) || !isFinite(A.feet)) bad = true; }
    const pel = A.av.getBone('Bip01 Pelvis'), p = new THREE.Vector3(); if (pel) pel.getWorldPosition(p);
    Object.assign(out, { feetMin: +lo.toFixed(3), feetMax: +hi.toFixed(3), pelvisXZ: +Math.hypot(p.x, p.z).toFixed(3), nan: bad, playing: !!(A.anim.current && A.anim.current.isRunning()) });
    A.dispose(); return out;
  },
};

buildGallery(); hoverTips(); applyLight(); applyView();
setMode(view.mode);
// (the windows open a frame after the page starts: frame what is shown again once they are there, so it stands in the free part)
setTimeout(() => { measureShift(); if (view.mode === 'one') frameOne(); else if (view.mode === 'lineup') frameLineup(); }, 300);
requestAnimationFrame(frame);
window.RB.ready = true;
