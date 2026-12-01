// TWO FINGERS, AS ON A MAP. three's MapControls turn the view only when the point between two fingers slides
// sideways, so twisting two fingers round each other (what a phone's own maps have taught everyone) turns it
// hardly at all, and unpredictably. So while two fingers are down this takes over from the controls:
//   pinch          zoom (the distance to the spot looked at goes as the fingers' spread)
//   twist          turn: the map turns with the fingers, as if they held it
//   both up/down   tilt: up looks out toward the horizon, down looks straight down
// Each starts only once it has clearly begun (TOUCH's thresholds), so a pinch does not tilt and a tilt does not turn.
// One finger is left to the controls (it slides the map); after a two-finger gesture the controls wait until every
// finger is off the glass, so the map does not jump to follow the finger left behind.
//
//   twoFingers({ camera, controls, minDistance, maxDistance, maxPolar }) -> { off() }   (maxPolar: radians from straight down)
import * as THREE from 'three';

export const TOUCH = {
  twist: 6,                                            // (degrees) the fingers turn this much round each other before the map turns
  tilt: 14,                                            // (px) the point between them moves this far up or down before the view tilts (and more than the spread changes)
  tiltRate: 1.6,                                       // (radians of tilt for a slide the height of the screen)
};

export function twoFingers({ camera, controls, minDistance, maxDistance, maxPolar }) {
  const el = controls.domElement, down = new Map();
  let start = null, waiting = false;
  const offset = new THREE.Vector3(), sph = new THREE.Spherical();
  const two = () => { const [a, b] = [...down.values()]; return { a, b, span: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x), midY: (a.y + b.y) / 2 }; };
  const begin = () => {
    offset.copy(camera.position).sub(controls.target); sph.setFromVector3(offset);
    start = { ...two(), radius: sph.radius, phi: sph.phi, theta: sph.theta, turning: false, tilting: false };
  };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  const onDown = (e) => {
    if (e.pointerType !== 'touch') return;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down.size >= 2) {
      controls.enabled = false; waiting = true;              // (the controls' own two-finger turning and tilting is set aside)
      e.stopImmediatePropagation();
      if (down.size === 2) begin();
    }
  };
  const onMove = (e) => {
    if (e.pointerType !== 'touch' || !down.has(e.pointerId)) return;
    down.get(e.pointerId).x = e.clientX; down.get(e.pointerId).y = e.clientY;
    if (down.size !== 2 || !start) return;
    const now = two(), D = THREE.MathUtils.degToRad;
    // pinch: the distance goes as the spread
    const radius = THREE.MathUtils.clamp(start.radius * start.span / Math.max(now.span, 1), minDistance, maxDistance);
    // twist: once past the threshold, the map turns with the fingers (a turn clockwise on the glass turns the map clockwise)
    let twist = wrap(now.angle - start.angle);
    if (!start.turning && Math.abs(twist) > D(TOUCH.twist)) start.turning = true;
    const theta = start.turning ? start.theta + twist : start.theta;
    // tilt: both fingers up or down together (the point between them moving more than the spread changes)
    const dy = now.midY - start.midY;
    if (!start.tilting && Math.abs(dy) > TOUCH.tilt && Math.abs(dy) > Math.abs(now.span - start.span)) start.tilting = true;
    const phi = start.tilting ? THREE.MathUtils.clamp(start.phi - dy / innerHeight * TOUCH.tiltRate, 0.01, maxPolar) : start.phi;
    sph.set(radius, phi, theta);
    camera.position.copy(controls.target).add(offset.setFromSpherical(sph));
    camera.lookAt(controls.target);
  };
  const onUp = (e) => {
    if (e.pointerType !== 'touch') return;
    down.delete(e.pointerId);
    if (down.size === 2) begin();                             // (a third finger lifted: carry on with the two left)
    else if (down.size < 2) start = null;
    if (down.size === 0 && waiting) { waiting = false; controls.enabled = true; }
  };
  el.addEventListener('pointerdown', onDown, true);
  el.addEventListener('pointermove', onMove, true);
  el.addEventListener('pointerup', onUp, true);
  el.addEventListener('pointercancel', onUp, true);
  return { off() { el.removeEventListener('pointerdown', onDown, true); el.removeEventListener('pointermove', onMove, true); el.removeEventListener('pointerup', onUp, true); el.removeEventListener('pointercancel', onUp, true); } };
}
