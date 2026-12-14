// GLIDE AND KEYS: the map slides on after a quick drag, and the keyboard moves it.
//
// A drag (one finger, or the mouse's left button) slides the map as the controls have it; while it goes on, where the
// spot looked at has been is kept for the last fraction of a second. Let go, and the speed over that last moment
// carries the map on, slowing to a stop: a quick flick glides a long way, a slow drag hardly at all, and a drag held
// still for a moment before letting go (GLIDE.held) not at all. Any new touch, click or turn of the wheel stops it.
//
// The keys W A S D and the arrows move the map the way the view faces (up/W away from the viewer, down/S toward,
// left/A and right/D across), at a speed that grows with how far off the camera is, easing in and out; Shift faster.
// Left alone while something is being typed or chosen.
//
//   makeGlide(app) -> { stop() }      app: { camera, controls, onFrame } (main.js; called before the camera's own step)
import * as THREE from 'three';

export const GLIDE = {
  window: 0.1,                                         // (s) the speed at letting go is measured over this last stretch of the drag
  held: 0.25,                                          // (s) a drag held still this long before letting go does not glide
  least: 0.25,                                         // (screen heights a second) slower than this at letting go: no glide
  slow: 0.42,                                          // (s) the glide loses most of its speed (1 - 1/e) in this long
  keys: 0.9,                                           // (screen heights a second) how fast the keys move the map (Shift: twice)
  ease: 0.12,                                          // (s) how quickly the keys' speed comes up and dies away
};

const KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

export function makeGlide(app) {
  const { camera, controls } = app, el = controls.domElement;
  const trail = [], speed = new THREE.Vector2(), keySpeed = new THREE.Vector2(), held = new Set();
  let dragging = false, fast = false, pointers = 0;
  const screenKm = () => 2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));   // (km one screen height spans at the spot looked at)
  const stop = () => { speed.set(0, 0); };
  const move = (dx, dz) => { controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz; };

  el.addEventListener('pointerdown', (e) => {
    pointers++; stop();
    dragging = pointers === 1 && (e.pointerType === 'touch' || e.button === 0);
    trail.length = 0;
  });
  const up = () => {
    pointers = Math.max(0, pointers - 1);
    if (!dragging) return;
    dragging = false;
    const t = performance.now() / 1000, last = trail[trail.length - 1];
    if (!last || t - last.t > GLIDE.held) return;   // (the pointer still for a moment before letting go: no glide, however fast the drag was)
    const first = trail.find((p) => t - p.t <= GLIDE.window) || last, span = last.t - first.t;
    if (span < 0.02) return;
    speed.set((last.x - first.x) / span, (last.z - first.z) / span);
    if (speed.length() < GLIDE.least * screenKm()) stop();
  };
  // (where the spot looked at is at each move of the pointer, timed by the event: the controls have already moved it)
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const t = e.timeStamp / 1000; trail.push({ t, x: controls.target.x, z: controls.target.z });
    while (trail.length > 2 && t - trail[0].t > GLIDE.held + 0.05) trail.shift();
  });
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  el.addEventListener('wheel', stop, { passive: true });
  el.addEventListener('pointerdown', () => { if (pointers > 1) { dragging = false; stop(); } });   // (two fingers: a pinch or a turn, not a slide)

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    const k = e.key.toLowerCase();
    if (KEYS[k]) { held.add(k); fast = e.shiftKey; stop(); e.preventDefault(); }
  });
  addEventListener('keyup', (e) => { held.delete(e.key.toLowerCase()); fast = e.shiftKey; });
  addEventListener('blur', () => held.clear());

  const fwd = new THREE.Vector3(), right = new THREE.Vector3();
  app.onFrame((dt) => {
    dt = Math.min(dt, 0.1);
    // the glide
    if (!dragging && speed.lengthSq() > 0) {
      move(speed.x * dt, speed.y * dt);
      speed.multiplyScalar(Math.exp(-dt / GLIDE.slow));
      if (speed.length() < 0.02 * screenKm()) stop();
    }
    // the keys: along the ground, the way the view faces and across it
    let ax = 0, az = 0; for (const k of held) { ax += KEYS[k][0]; az += KEYS[k][1]; }
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
    right.set(-fwd.z, 0, fwd.x);
    const v = GLIDE.keys * screenKm() * (fast ? 2 : 1), want = new THREE.Vector2(right.x * ax + fwd.x * az, right.z * ax + fwd.z * az);
    if (want.lengthSq() > 1) want.normalize();
    keySpeed.lerp(want.multiplyScalar(v), 1 - Math.exp(-dt / GLIDE.ease));
    if (keySpeed.lengthSq() > 1e-8) move(keySpeed.x * dt, keySpeed.y * dt);
  });
  return { stop };
}
