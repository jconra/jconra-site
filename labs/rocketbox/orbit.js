// THE LABS' CAMERA: orbit by default, fly beside it (the game's maker, 2026-12-10: "can you use orbit controls instead of
// flight controls as the default for the labs"). One small file with nothing from three.js or either game, copied
// unchanged into each lab that has a 3D view (as windows.js is); it drives the lab's own camera object.
//   ORBIT: drag turns round a point; the wheel (a pinch on a phone) zooms toward it; right-drag, Shift-drag (two fingers
//   on a phone) slides it; a double-click (a double tap) on the land or the model makes that spot the point. WASD moves
//   the point along the ground, Space and C raise and lower it, Shift faster. The camera never goes under the ground.
//   FLY: as the labs always had it: WASD, Space up, C down, Shift faster, drag to look, the wheel forward and back; on a
//   phone one finger looks, two pinch and slide.
// The choice is a pair of buttons, Orbit and Fly, at the foot of the lab's master menu, kept for each lab in this browser.
//
//   const C = makeCamera({
//     canvas, cam,                  // the lab's camera: { pos: [x, y, z] or a THREE.Vector3, yaw, pitch } (radians)
//     axes: 'gl' | 'three',         // gl: yaw 0 looks toward -z, + turns right (the plain-WebGL labs);
//                                   // three: yaw as three.js's rotation.y in 'YXZ' order, + turns left
//     fov: () => radians,           // the vertical field of view
//     ground: (x, z) => y | null,   // the ground's height there (null: none known)
//     pick: (cx, cy, ray) => [x, y, z] | null,   // optional: what is under the pointer (default: the ground)
//     clear: 1.5,                   // the least height the camera keeps over the ground (metres)
//     near: () => 2, far: () => 500,             // the nearest and furthest the camera orbits (metres)
//     reach: () => 100,             // how far off the point is when nothing lies under the middle of the screen
//     speed: () => 10,              // WASD, metres a second, both modes (orbit: also scaled by the distance)
//     store: 'mylab.camera',        // where the choice is kept (localStorage)
//     menus, hint,                  // the lab's makeMenus (the buttons go in its master menu); the hint line
//     fly: { fast: 4, wheel: () => m, pinch: () => m, slide: () => m, look: () => k, lookY: -1, level: true, floor: false },
//   })
//   each frame: C.update(dt)  (before the picture is drawn)
//   C.mode, C.setMode('orbit' | 'fly'), C.target, C.dist, C.aim([x, y, z]) (turn to a point and orbit it),
//   C.lookFrom(from, at), C.pickAt(cx, cy), C.groundAt(x, z), C.retarget() (the lab moved the camera itself: it is
//   noticed anyway)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fnOf = (v, d) => (typeof v === 'function' ? v : () => (v == null ? d : v));

export function makeCamera(o) {
  const { canvas, cam } = o, three = o.axes === 'three', S = three ? -1 : 1;
  const fov = fnOf(o.fov, 50 * Math.PI / 180), near = fnOf(o.near, 1), far = fnOf(o.far, 1000), reach = fnOf(o.reach, 100), speed = fnOf(o.speed, 10);
  const ground = o.ground || (() => null), clear = o.clear ?? 1;
  const followGround = o.follow !== false; let want = null, lastPitch = null;   // (o.follow: see place())
  const F = { fast: 4, lookY: -1, level: true, floor: false, ...(o.fly || {}) };
  const fwheel = fnOf(F.wheel, 0.5), fpinch = fnOf(F.pinch, 1), fslide = fnOf(F.slide, 0.5), flook = fnOf(F.look, 0.004);
  const win = o.win || globalThis;
  // (the camera's place, read and written whatever it is made of)
  const arr = Array.isArray(cam.pos) || ArrayBuffer.isView(cam.pos);
  const getP = () => (arr ? [cam.pos[0], cam.pos[1], cam.pos[2]] : [cam.pos.x, cam.pos.y, cam.pos.z]);
  const setP = (p) => { if (arr) { cam.pos[0] = p[0]; cam.pos[1] = p[1]; cam.pos[2] = p[2]; } else { cam.pos.x = p[0]; cam.pos.y = p[1]; cam.pos.z = p[2]; } };
  const fwd = (y, p) => [S * Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
  const rgt = (y) => [Math.cos(y), 0, S * Math.sin(y)];
  const upv = (y, p) => { const f = fwd(y, p), r = rgt(y); return [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]; };
  const facing = (v) => [Math.atan2(S * v[0], -v[2]), Math.atan2(v[1], Math.hypot(v[0], v[2]))];
  const gAt = (x, z) => { const g = ground(x, z); return g == null || !isFinite(g) ? null : g; };

  let mode = 'orbit';
  try { const m = win.localStorage && win.localStorage.getItem(o.store || 'lab.camera'); if (m === 'fly' || m === 'orbit') mode = m; } catch (_) { /* not kept */ }
  let T = [0, 0, 0], d = 10, written = null, loose = true, anim = null;

  // ---- what lies under a point of the screen ----
  function ray(cx, cy) {
    const r = canvas.getBoundingClientRect(), w = r.width || 1, h = r.height || 1;
    const x = ((cx - r.left) / w) * 2 - 1, y = 1 - ((cy - r.top) / h) * 2, t = Math.tan(fov() / 2), a = w / h;
    const f = fwd(cam.yaw, cam.pitch), rr = rgt(cam.yaw), u = upv(cam.yaw, cam.pitch);
    const v = [0, 1, 2].map((i) => f[i] + rr[i] * x * t * a + u[i] * y * t), l = Math.hypot(...v);
    return { o: getP(), d: v.map((c) => c / l) };
  }
  // (along the ray in steps that shrink as the ground comes near, then halved down to the crossing)
  function march(R) {
    const top = far() * 6, small = Math.max(0.02, near() * 0.05), at = (t) => [R.o[0] + R.d[0] * t, R.o[1] + R.d[1] * t, R.o[2] + R.d[2] * t];
    // (from under the ground, as flying can leave the camera, the ground is met where the ray next comes down into it)
    let t = 0, prev = 0, out = false;
    for (let k = 0; k < 4000 && t <= top; k++) {
      const p = at(t), g = gAt(p[0], p[2]);
      if (g == null || p[1] > g) out = true;
      else if (out) {
        let a = prev, b = t;
        for (let j = 0; j < 30; j++) { const m = (a + b) / 2, q = at(m), gq = gAt(q[0], q[2]); if (gq != null && q[1] <= gq) b = m; else a = m; }
        return at(b);
      }
      prev = t; t += g == null ? Math.max(small, top / 400) : clamp(Math.abs(p[1] - g) * 0.4, small, top / 200);
    }
    return null;
  }
  function pickAt(cx, cy) {
    const R = ray(cx, cy);
    const hit = o.pick ? o.pick(cx, cy, R) : march(R);
    return hit && hit.every(isFinite) ? [hit[0], hit[1], hit[2]] : null;
  }
  const centre = () => { const r = canvas.getBoundingClientRect(); return pickAt(r.left + r.width / 2, r.top + r.height / 2); };

  // ---- the orbit's point from wherever the camera now is (it does not move the camera) ----
  function retarget() {
    // (ground hit a long way off, as looking low past the model to the far bank: the point is put on the line of sight at
    // the lab's usual distance instead, so orbiting does not swing the camera far round)
    const P = getP(), f = fwd(cam.yaw, cam.pitch), hit = centre(), hd = hit ? Math.hypot(hit[0] - P[0], hit[1] - P[1], hit[2] - P[2]) : 0;
    if (hit && hd > 1e-6 && hd <= 2 * reach()) { T = hit; d = Math.max(1e-3, hd); loose = false; }
    else { d = reach(); T = [P[0] + f[0] * d, P[1] + f[1] * d, P[2] + f[2] * d]; loose = !hit; }
    anim = null; mark();
  }
  const mark = () => { const P = getP(); written = [P[0], P[1], P[2], cam.yaw, cam.pitch]; };
  const moved = () => { if (!written) return true; const P = getP(); return P[0] !== written[0] || P[1] !== written[1] || P[2] !== written[2] || cam.yaw !== written[3] || cam.pitch !== written[4]; };
  // the camera from the point, the distance and the turn; lifted over the ground by looking down more
  function place() {
    const at = (p) => { const f = fwd(cam.yaw, p); return [T[0] - f[0] * d, T[1] - f[1] * d, T[2] - f[2] * d]; };
    if (!followGround) {
      // (o.follow false: the camera does not follow the land's bumps. It keeps the tilt the viewer gave it (want), and the
      // one floor is the ground under the orbit's point: the camera may not look up at the point from under that height.
      // Zooming in and out then runs along one straight line, whatever the hills between.)
      if (want == null || cam.pitch !== lastPitch) want = cam.pitch;
      want = clamp(want, -1.55, 1.25);
      let p = want; const gT = gAt(T[0], T[2]);
      if (gT != null) { const s = (T[1] - gT - clear) / Math.max(d, 1e-6); if (Math.sin(p) > s) p = Math.asin(clamp(s, -1, 1)); }
      cam.pitch = lastPitch = clamp(p, -1.55, 1.25); setP(at(cam.pitch)); mark(); return;
    }
    const low = (P) => { const g = gAt(P[0], P[2]); return g != null && P[1] < g + clear; };
    cam.pitch = clamp(cam.pitch, -1.55, 1.25);
    if (low(at(cam.pitch))) {
      let a = -1.55, b = cam.pitch;   // (a: high over the point; b: under the ground)
      if (!low(at(a))) { for (let j = 0; j < 24; j++) { const m = (a + b) / 2; if (low(at(m))) b = m; else a = m; } cam.pitch = a; }
      else cam.pitch = a;
    }
    let P = at(cam.pitch);
    const g = gAt(P[0], P[2]); if (g != null && P[1] < g + clear) P = [P[0], g + clear, P[2]];
    setP(P); mark();
  }
  // the point kept on or over the ground
  const lift = () => { const g = gAt(T[0], T[2]); if (g != null && T[1] < g) T[1] = g; };
  function aim(p, smooth = true) {
    if (!p) return;
    if (smooth) { if (moved()) follow(); anim = { from: T.slice(), to: [p[0], p[1], p[2]], t: 0 }; return; }
    const P = getP(); T = [p[0], p[1], p[2]]; d = Math.max(1e-3, Math.hypot(T[0] - P[0], T[1] - P[1], T[2] - P[2]));
    [cam.yaw, cam.pitch] = facing([T[0] - P[0], T[1] - P[1], T[2] - P[2]]); loose = false; mark();
  }
  function lookFrom(from, at) { setP(from); aim(at, false); }
  const touched = () => { if (mode !== 'orbit') return; if (moved()) follow(); anim = null; loose = false; };

  // ---- the two modes' moves ----
  function orbitTurn(dx, dy) { touched(); cam.yaw += S * dx * 0.0055; if (!followGround && want != null && cam.pitch === lastPitch) cam.pitch = want; cam.pitch -= dy * 0.0055; place(); }
  function orbitZoom(k) { touched(); d = clamp(d * k, near(), Math.max(near(), far())); place(); }
  function orbitSlide(dx, dy) {
    touched();
    const r = canvas.getBoundingClientRect(), m = 2 * d * Math.tan(fov() / 2) / (r.height || 1), rr = rgt(cam.yaw), u = upv(cam.yaw, cam.pitch);
    for (let i = 0; i < 3; i++) T[i] += (-rr[i] * dx + u[i] * dy) * m;
    lift(); place();
  }
  function flyMove(fw, rt, up, level) {
    const P = getP(), f = level ? fwd(cam.yaw, 0) : fwd(cam.yaw, cam.pitch), r = rgt(cam.yaw);
    for (let i = 0; i < 3; i++) P[i] += f[i] * fw + r[i] * rt;
    P[1] += up;
    if (F.floor) { const g = gAt(P[0], P[2]); if (g != null) P[1] = Math.max(P[1], g + clear); }
    setP(P);
  }
  const flyLook = (dx, dy) => { const k = flook(); cam.yaw += S * dx * k; cam.pitch = clamp(cam.pitch + F.lookY * dy * k, -1.5, 1.5); };

  // ---- the pointer, the wheel, a phone's fingers ----
  const ptrs = new Map(); let two = null, slideBtn = false, tap = null;
  const onDown = (e) => {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* a synthetic pointer */ }
    two = null; slideBtn = e.button === 2 || e.button === 1 || !!e.shiftKey;
    if (e.pointerType === 'touch' && ptrs.size === 1) { const now = performance.now(); tap = { x: e.clientX, y: e.clientY, at: now, prev: tap && now - tap.up < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30 }; }
    else tap = null;
  };
  const onMove = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
    if (ptrs.size === 1) {
      if (mode === 'orbit') { if (slideBtn || e.shiftKey) orbitSlide(dx, dy); else orbitTurn(dx, dy); }
      else flyLook(dx, dy);
      return;
    }
    const [a, b] = [...ptrs.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (two) {
      if (mode === 'orbit') { if (dist > 1 && two.dist > 1) orbitZoom(two.dist / dist); orbitSlide(mid[0] - two.mid[0], mid[1] - two.mid[1]); }
      else flyMove((dist - two.dist) * fpinch(), -(mid[0] - two.mid[0]) * fslide(), (mid[1] - two.mid[1]) * fslide(), false);
    }
    two = { dist, mid };
  };
  const onUp = (e) => {
    ptrs.delete(e.pointerId); two = null;
    if (tap && e.pointerType === 'touch' && !ptrs.size) {
      if (tap.prev && mode === 'orbit') { aim(pickAt(e.clientX, e.clientY)); tap = null; } else tap.up = performance.now();
    }
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (mode === 'orbit') orbitZoom(Math.exp(clamp(dy, -300, 300) * 0.0015)); else flyMove(-dy * fwheel(), 0, 0, false);
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => { if (mode === 'orbit') aim(pickAt(e.clientX, e.clientY)); });

  // ---- the keys ----
  const keys = new Set(), KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight'];
  const typing = (e) => { const t = e.target; return t && ((t.tagName === 'INPUT' && t.type !== 'range') || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  if (win.addEventListener) {
    win.addEventListener('keydown', (e) => { if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; if (KEYS.includes(e.code)) { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); } });
    win.addEventListener('keyup', (e) => keys.delete(e.code));
    win.addEventListener('blur', () => keys.clear());
  }
  const held = (k) => (keys.has(k) ? 1 : 0);

  // ---- each frame ----
  // (the lab moved the camera itself: if it only stepped along its own line of sight, as toward or away from the point, the
  // point stays and only the distance changes; otherwise the point is found again under the middle of the view)
  function follow() {
    const P = getP(), f = fwd(cam.yaw, cam.pitch);
    if (written && cam.yaw === written[3] && cam.pitch === written[4]) {
      const v = [T[0] - P[0], T[1] - P[1], T[2] - P[2]], along = v[0] * f[0] + v[1] * f[1] + v[2] * f[2], off = Math.hypot(v[0] - f[0] * along, v[1] - f[1] * along, v[2] - f[2] * along);
      if (along > 1e-3 && off < 1e-4 * Math.max(1, along)) { d = along; anim = null; mark(); return; }
    }
    retarget();
  }
  function update(dt) {
    if (mode === 'orbit' && moved()) follow();
    // (the lab's land came in after the camera was placed: find the point under the middle now; the camera stays)
    else if (mode === 'orbit' && loose && !anim && centre()) retarget();
    if (anim) {
      anim.t = Math.min(1, anim.t + dt / 0.35); const e = anim.t * anim.t * (3 - 2 * anim.t);
      const A = anim; aim(A.from.map((v, i) => v + (A.to[i] - v) * e), false); anim = A.t >= 1 ? null : A;
    }
    const fw = held('KeyW') - held('KeyS'), rt = held('KeyD') - held('KeyA'), up = held('Space') - held('KeyC');
    if (!fw && !rt && !up) return;
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (mode === 'fly') { const sp = speed() * (fast ? F.fast : 1) * dt; flyMove(fw * sp, rt * sp, up * sp, F.level); return; }
    touched();
    // (orbit: the point walks along the ground, as fast as the camera is far from it, keeping its height over the ground)
    const sp = Math.max(speed() * 0.25, d * 0.9) * (fast ? 3 : 1) * dt, f = fwd(cam.yaw, 0), r = rgt(cam.yaw);
    const g0 = gAt(T[0], T[2]), over = g0 == null ? null : T[1] - g0;
    T[0] += (f[0] * fw + r[0] * rt) * sp; T[2] += (f[2] * fw + r[2] * rt) * sp;
    const g1 = gAt(T[0], T[2]); if (over != null && g1 != null) T[1] = g1 + over;
    T[1] += up * sp; lift(); place();
  }

  // ---- the buttons: Orbit and Fly, at the foot of the master menu ----
  const btns = {};
  const TIPS = {
    orbit: 'Orbit: drag turns round a point; the wheel (or a pinch) zooms toward it; right-drag, Shift-drag or two fingers slide it. Double-click (double-tap) the land or the model to orbit round that spot. WASD moves the point along the ground, Space and C raise and lower it.',
    fly: 'Fly: WASD, Space up, C down, Shift faster; drag to look, the wheel forward and back; on a phone one finger looks, two pinch and slide.',
  };
  const HINTS = { orbit: 'Drag to turn · right-drag to slide · wheel to zoom · double-click to orbit there · WASD moves the point', fly: 'WASD fly · Space up · C down · Shift faster · drag to look' };
  if (o.menus && o.menus.master && win.document) {
    const row = win.document.createElement('div'); row.className = 'cm-items cm-cam';
    row.style.gridTemplateColumns = '1fr 1fr'; row.style.borderTop = '1px solid rgba(255, 255, 255, 0.08)';
    for (const m of ['orbit', 'fly']) {
      const b = win.document.createElement('button'); b.className = 'cm-b'; b.textContent = m === 'orbit' ? 'Orbit' : 'Fly'; b.title = TIPS[m];
      b.onclick = () => setMode(m); row.append(b); btns[m] = b;
    }
    o.menus.master.append(row);
  }
  function show() {
    for (const m in btns) { btns[m].classList.toggle('on', m === mode); btns[m].setAttribute('aria-pressed', String(m === mode)); }
    if (o.hint) o.hint.textContent = HINTS[mode];
  }
  function setMode(m) {
    if (m !== 'orbit' && m !== 'fly') return;
    mode = m; keys.clear(); ptrs.clear(); two = null; anim = null;
    if (m === 'orbit') retarget();
    try { win.localStorage && win.localStorage.setItem(o.store || 'lab.camera', m); } catch (_) { /* not kept */ }
    show();
  }
  show();
  retarget();

  return {
    get mode() { return mode; }, setMode, update, aim, lookFrom, pickAt, retarget, ray,
    get target() { return T.slice(); }, get dist() { return d; }, keys, groundAt: gAt,
  };
}
