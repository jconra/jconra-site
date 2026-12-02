// THE STORIES: people's stories, each a pin standing on the town it belongs to, and a menu of them by district.
//
// A PIN is a map pin: a round head with its bottom pulled down to a point on the ground, in the colour of the
// district it stands in (the congressional or the legislative, as the menu groups them: the districts' own colours,
// overlay.js), with a white rim, a dark dot in the
// head and a little shadow where the point meets the ground. Pins are page elements in a layer over the canvas, as the
// names are (labels.js): moved before every frame to where their place is on the screen, the same size at every zoom,
// and hidden when a mountain stands between them and the camera (a ray marched from the pin to the camera over the
// land). A pin under the pointer takes the pointer from the map, so the card for what is under it (hover.js) gives way.
//
// A PIN'S STATES. Normal. ENLARGED, when the mouse is over it or a finger has tapped it once (or the menu has picked
// it): it grows, and its title and one line of summary stand beside it. OPEN, at one more click or tap: the whole
// story in a reading panel (on a desktop down the left side, the camera sliding so the pin stays in sight beside it;
// on a phone a sheet from the bottom). Only one pin is enlarged at a time. A click or tap on the map elsewhere, or
// Escape, steps back one state.
//
// CROWDING. Pins nearer than STORY.group px on the screen are drawn as one, with the number of stories in it (in
// their district's colour if they share one); a click on it flies the camera closer, and they split as it comes in.
// Close in (STORY.loose) nothing is grouped, and pins on the same spot are fanned out side by side.
//
// THE MENU. A 'Stories' button, the first in the bar along the top (bar.js, which keeps one menu open at a time), opens a list of the districts, each with its colour and the number
// of stories in it: the ten congressional districts, or (the choice at the top of the menu, remembered in the
// browser) the 49 legislative districts, the empty ones left out;
// a district opens to its stories' titles (cut to STORY.cut characters); a story there flies the
// camera to its pin and enlarges it, so one more click opens it. On a phone the menu closes once a story is picked.
//
// THE ADDRESS. ?story=<id> opens the page flown to that story and open, so a story can be shared as a link; the
// address follows the story that is open.
//
// The stories are wa/data/stories.json (data.js loads it; its `about` says how to add one). Each story is pinned to a
// town of places.json, or to its own lon and lat near it: never an address. Its districts are worked out here, from
// where its pin stands, against districts.json's and legislative.json's outlines.
//
//   makeStories(app) -> stories, or null when the map has no stories (data.stories missing)
//     app: { data, land, mesh, camera, controls, renderer, overlay, ui, bar, fly, onFrame } (main.js). The page holds
//       #pins, #storiesBtn, #storiesMenu and #story
//     stories.list: every story, as the file has it, with x, z (km), district and ldistrict (its congressional and its
//       legislative district's number, or 0 if outside them all)
//     stories.by, stories.setBy('congress' | 'legislative'): which districts the menu groups the stories by (and
//       the pins take the colours of)
//     stories.on, stories.setOn(on): the pins (and the menu's button) shown or hidden (the Filters switch)
//     stories.state: { enlarged: id or null (the one picked; the mouse's own is stories.state.hovered), open: id or null }
//     stories.select(id): that pin enlarged;   stories.open(id): its story opened;   stories.back(): one state back
//     stories.go(id, opening = false): the camera flown to the pin and the pin enlarged (or opened), as the menu does
//     stories.menu(on): the menu opened or closed;   stories.screen(id) -> [x, y] of the pin's point on the screen
//       (CSS px), or null while it is not shown (for the probe)
import * as THREE from 'three';
import { toMap, X0, X1, Z0, Z1 } from './proj.js';
import { clamp, far } from './fields.js';

export const STORY = {
  size: [28, 37],                                      // (px) a pin's width and height, the point at the bottom middle
  grow: 1.4,                                           // an enlarged pin is this much bigger
  lift: 0.6,                                           // (map units) the pin's head is taken to stand this far over the ground, for the test against the mountains
  group: 30,                                           // (px) pins nearer than this on the screen are drawn as one
  loose: 14,                                           // (km from the camera to the spot it looks at) closer than this nothing is grouped: pins on the same spot fan out
  fan: 26,                                             // (px) how far apart pins on the same spot are fanned out
  closer: 0.33,                                        // a click on a group flies the camera to this share of its distance, over the group
  fly: { dist: 80, pitch: 48 },                        // where the menu flies the camera: this far from the pin (km), this steep (degrees down from level)
  room: 70,                                            // (px) an open story's pin is kept at least this far inside the part of the window the panels leave free
  tip: 250,                                            // (px) the widest an enlarged pin's title and summary stand (the page's CSS says the same)
  cut: 35,                                             // (characters) a title in the menu is cut to about this
  tap: [8, 450],                                       // (px, ms) a touch or click on the map that moves less than this and lifts within this steps back
  fade: 0.25,                                          // (s) how long a pin takes to fade in or out (the page's CSS says the same)
  neutral: '#1d2731',                                  // a group of pins from more than one district
};

const PHONE = 700;                                     // (px) the site's one breakpoint (ui.js says the same)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cutTo = (s, n) => (s.length <= n ? s : `${s.slice(0, n).replace(/[\s,.;:]+\S*$/, '')}…`);   // (cut at a word, about n long)
const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;

// the pin's shape: a round head (r 11 about 14,13) pulled down to a point at 14,37; a dark edge under a white rim
const DROP = 'M14 37C11 30 3 23.5 3 13.5a11 11 0 0 1 22 0C25 23.5 17 30 14 37Z';
const pinSVG = `<svg viewBox="-2 -2 32 42" aria-hidden="true"><path class="edge" d="${DROP}"/><path class="fill" d="${DROP}"/><circle class="dot" cx="14" cy="13.5" r="4"/></svg>`;

// is a point inside a district's outline (every ring of every piece, even-odd)?
const within = (rings, x, z) => {
  let odd = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
};

export function makeStories(app) {
  const { data, land, mesh, camera, controls } = app;
  const $ = (id) => document.getElementById(id);
  if (!data.stories || !Array.isArray(data.stories.stories)) { $('storiesBtn').hidden = true; return null; }
  const layer = $('pins'), btn = $('storiesBtn'), menuEl = $('storiesMenu'), reader = $('story'), canvas = app.renderer.domElement;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  // (the colours of the set of districts the stories are grouped by)
  const setOf = () => (by === 'legislative' ? app.legislative : app.overlay), keyOf = () => (by === 'legislative' ? 'ldistrict' : 'district');
  const colourOf = (id) => (setOf() && setOf().colours[id]) || STORY.neutral;
  const BY_KEY = 'jconra.wa.storiesBy';               // (where the choice is remembered: localStorage)
  let by = 'congress';
  try { if (localStorage.getItem(BY_KEY) === 'legislative' && app.legislative) by = 'legislative'; } catch (e) { /* no storage: by congressional district */ }

  // ── the stories, each stood on its town, and its district found ──
  const towns = new Map(((data.places && data.places.places) || []).map((p) => [p.name, p]));
  const outlines = (file) => ((file && file.districts) || []).map((d) => ({ id: d.id, rings: d.poly.flat() }));
  const districts = outlines(data.districts), ldistricts = outlines(data.legislative);
  const list = [];
  for (const s of data.stories.stories) {
    const town = towns.get(s.place);
    let x, z;
    if (typeof s.lon === 'number' && typeof s.lat === 'number') [x, z] = toMap(s.lon, s.lat);
    else if (town) ({ x, z } = town);
    else { console.warn(`The story "${s.id}" is pinned to "${s.place}", which is not a town in places.json; it is left off the map.`); continue; }
    const d = districts.find((q) => within(q.rings, x, z)), ld = ldistricts.find((q) => within(q.rings, x, z));
    list.push({ ...s, x, z, district: d ? d.id : 0, ldistrict: ld ? ld.id : 0 });
  }
  const byId = new Map(list.map((s) => [s.id, s]));
  const stories = { list, on: true, by, state: { enlarged: null, hovered: null, open: null }, setOn, setBy, select, open, back, go, menu, screen };

  // ── the pins: one element a story, and a few for groups, made as needed ──
  for (const s of list) {
    const e = el('button', 'pin', `${pinSVG}<span class="tip"><b>${esc(s.title)}</b><small>${esc(s.summary || '')}</small><i>${esc(s.place)}</i></span>`);
    e.type = 'button'; e.style.setProperty('--c', colourOf(s[keyOf()]));
    e.setAttribute('aria-label', `Story: ${s.title}, ${s.place}`);
    e.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch') { stories.state.hovered = s.id; dirty = true; } });
    e.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch' && stories.state.hovered === s.id) { stories.state.hovered = null; dirty = true; } });
    e.addEventListener('click', () => { if (shownBig() === s.id) open(s.id); else select(s.id); });
    layer.appendChild(e);
    s.el = e; s.sx = 0; s.sy = 0; s.fx = 0; s.seen = false; s.shown = false; s.last = '';
  }
  const groups = [];
  const groupEl = (n) => {
    while (groups.length <= n) {
      const e = el('button', 'pin group', `${pinSVG}<b class="n"></b>`), g = { el: e, members: [], shown: false, last: '' };
      e.type = 'button';
      e.addEventListener('click', () => closer(g));
      layer.appendChild(e); groups.push(g);
    }
    return groups[n];
  };
  // (the wheel over a pin still zooms the map)
  layer.addEventListener('wheel', (e) => { e.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
  const shownBig = () => stories.state.hovered || stories.state.enlarged;

  // ── where each pin is on the screen, which are hidden, and which go together ──
  const v = new THREE.Vector3(), cam = new THREE.Vector3();
  const inside = (x, z) => x > X0 && x < X1 && z > Z0 && z < Z1;
  // is the way from the pin's head to the camera crossed by the land (labels.js's test)?
  const hidden = (x, y, z) => {
    const dx = cam.x - x, dy = cam.y - y, dz = cam.z - z, L = Math.hypot(dx, dy, dz), r = Math.pow(L / 0.5, 1 / 28);
    for (let t = 0.5, k = 0; k < 28; k++, t *= r) {
      const f = t / L, px = x + dx * f, pz = z + dz * f;
      if (!inside(px, pz)) break;
      if (land.heightAt(px, pz) > y + dy * f + 0.02) return true;
    }
    return false;
  };
  const free = () => {                                 // (the part of the window no panel covers: [left, top, right, bottom], CSS px)
    const c = app.ui ? app.ui.covers() : { right: 0, bottom: 0 }, box = [0, 0, innerWidth - c.right, innerHeight - c.bottom];
    for (const e of [reader, menuEl]) {
      if (!e || e.hidden || !e.offsetWidth) continue;
      const r = e.getBoundingClientRect();
      if (innerWidth <= PHONE && e === reader) box[3] = Math.min(box[3], r.top); else if (innerWidth > PHONE) box[0] = Math.max(box[0], r.right);
    }
    return box;
  };

  const place = (e, x, y, cls, z) => {
    const t = `translate(${Math.round(x - STORY.size[0] / 2)}px,${Math.round(y - STORY.size[1])}px)`, key = `${t}|${cls}|${z}`;
    if (e.last === key) return;
    e.el.style.transform = t; e.el.style.zIndex = z; e.el.className = cls; e.last = key;
  };
  // the side of its pin an enlarged pin's title stands: the right, else the left, else (a narrow window) above it
  const sideOf = (x, l, r) => (x + 40 + STORY.tip < r ? '' : x - 40 - STORY.tip > l ? ' flip' : ' above');
  let dirty = true;
  const seenM = new THREE.Matrix4(), seenP = new THREE.Matrix4();
  function draw() {
    camera.updateMatrixWorld(); cam.copy(camera.position);
    const moved = !seenM.equals(camera.matrixWorld) || !seenP.equals(camera.projectionMatrix);
    if (!moved && !dirty) return;
    seenM.copy(camera.matrixWorld); seenP.copy(camera.projectionMatrix); dirty = false;
    const big = shownBig(), loose = camera.position.distanceTo(controls.target) < STORY.loose, [fl, , fr] = free();
    // each pin's point on the screen, and whether it can be seen
    for (const s of list) {
      s.seen = false;
      if (!stories.on) continue;
      const y = mesh.heightAt(s.x, s.z);
      v.set(s.x, y, s.z).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      s.sx = (v.x * 0.5 + 0.5) * innerWidth; s.sy = (-v.y * 0.5 + 0.5) * innerHeight;
      if (s.sx < -40 || s.sy < -10 || s.sx > innerWidth + 40 || s.sy > innerHeight + STORY.size[1]) continue;
      s.seen = s.id === big || !hidden(s.x, y + STORY.lift, s.z);
    }
    // the groups: nearest the camera first (lowest on the screen), each pin joining the first group near enough;
    // the enlarged pin is always its own. Close in, nothing is grouped, and pins on one spot are fanned out
    const heads = [];
    for (const s of list.filter((q) => q.seen).sort((a, b) => b.sy - a.sy)) {
      const own = loose || s.id === big, h = own ? null : heads.find((q) => !q.own && far(q.x - s.sx, q.y - s.sy) < STORY.group);
      if (h) { h.members.push(s); continue; }
      const fan = own ? heads.filter((q) => q.own && far(q.y - s.sy, q.members[0].sx - s.sx) < 2).length : 0;
      heads.push({ x: s.sx + fan * STORY.fan, y: s.sy, own, members: [s] });
    }
    // the elements put where they go
    let g = 0;
    const showing = new Set();
    for (const h of heads) {
      if (h.members.length === 1) {
        const s = h.members[0], isBig = s.id === big, side = isBig ? sideOf(h.x, fl, fr) : '';
        s.fx = h.x; showing.add(s);
        if (side === ' above') s.el.style.setProperty('--dx', `${Math.round(clamp(h.x - STORY.tip / 2, 8, innerWidth - 8 - STORY.tip) - (h.x - STORY.tip / 2))}px`);
        place(s, h.x, h.y, `pin on${isBig ? ' big' : ''}${side}`, isBig ? 100000 : Math.round(h.y));
        continue;
      }
      const grp = groupEl(g++), ds = new Set(h.members.map((s) => s[keyOf()])), mixed = ds.size > 1;
      grp.members = h.members; grp.x = h.x; grp.y = h.y;
      grp.el.style.setProperty('--c', mixed ? STORY.neutral : colourOf([...ds][0]));
      grp.el.querySelector('.n').textContent = h.members.length;
      grp.el.setAttribute('aria-label', `${h.members.length} stories here: closer`);
      grp.el.title = h.members.map((s) => s.title).join('\n');
      place(grp, h.x, h.y, `pin group on${mixed ? ' mixed' : ''}`, Math.round(h.y));
    }
    for (const s of list) if (!showing.has(s) && s.last.includes(' on')) place(s, s.fx, s.sy, 'pin', 0);
    for (let k = g; k < groups.length; k++) if (groups[k].last.includes(' on')) { groups[k].members = []; place(groups[k], groups[k].x, groups[k].y, 'pin group', 0); }
    for (const s of list) s.shown = showing.has(s);
  }
  app.onFrame(draw);
  addEventListener('resize', () => { dirty = true; });

  // ── the camera: where it is now, and flown so a point of the ground lands at a point of the screen ──
  const here = () => {
    const o = camera.position.clone().sub(controls.target), d = o.length();
    return { dist: d, pitch: deg(Math.asin(clamp(o.y / d, -1, 1))), turn: deg(Math.atan2(-o.x, o.z)) };
  };
  // (the view's own middle is the middle of the part the settings panel leaves free (main.js, fit); the spot looked at
  // is moved along the ground so that (x, z) lands at (sx, sy) instead: near enough for a narrow lens)
  const flyTo = (x, z, { dist, pitch, turn }, sx, sy) => {
    const c = app.ui ? app.ui.covers() : { right: 0, bottom: 0 }, du = sx - (innerWidth - c.right) / 2, dv = sy - (innerHeight - c.bottom) / 2;
    const k = 2 * dist * Math.tan(rad(camera.fov / 2)) / innerHeight, t = rad(turn), p = rad(pitch);
    const rx = Math.cos(t), rz = Math.sin(t), fx = Math.sin(t), fz = -Math.cos(t), along = (dv * k) / Math.max(0.3, Math.sin(p));
    app.fly({ at: [x - rx * du * k + fx * along, z - rz * du * k + fz * along], dist, pitch, turn });
  };
  // the open story's pin kept in sight beside the reading panel: the camera slides only if it must
  const keepInSight = (s) => {
    const [l, t, r, b] = free(), R = STORY.room;
    v.set(s.x, mesh.heightAt(s.x, s.z), s.z).project(camera);
    const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
    if (v.z <= 1 && sx > l + R && sx < r - R && sy > t + R + STORY.size[1] && sy < b - R) return;
    flyTo(s.x, s.z, here(), (l + r) / 2, (t + b) / 2 + STORY.size[1] / 2);
  };
  // a group clicked: the camera flies closer over it
  function closer(g) {
    if (!g.members.length) return;
    const x = g.members.reduce((a, s) => a + s.x, 0) / g.members.length, z = g.members.reduce((a, s) => a + s.z, 0) / g.members.length, h = here();
    app.fly({ at: [x, z], dist: Math.max(STORY.loose * 0.8, h.dist * STORY.closer), pitch: h.pitch, turn: h.turn });
  }

  // ── the states ──
  function select(id) {
    if (id && !byId.has(id)) throw new Error(`The map has no story called "${id}".`);
    stories.state.enlarged = id || null; dirty = true;
    for (const b of menuEl.querySelectorAll('[data-story]')) b.classList.toggle('on', b.dataset.story === id);
  }
  function open(id) {
    const s = byId.get(id);
    if (!s) throw new Error(`The map has no story called "${id}".`);
    select(id); stories.state.open = id;
    $('storyTitle').textContent = s.title;
    const chip = (ov, id) => `<i class="chip" style="background:${(ov && ov.colours[id]) || STORY.neutral}"></i>`;
    $('storyWhere').innerHTML = `${esc(s.place)}${s.district ? ` · ${chip(app.overlay, s.district)}Congressional District ${s.district}` : ''}`
      + `${s.ldistrict ? ` · ${chip(app.legislative, s.ldistrict)}Legislative District ${s.ldistrict}` : ''}`;
    $('storyBody').innerHTML = (Array.isArray(s.body) ? s.body : String(s.body || '').split(/\n\s*\n/)).map((p) => `<p>${esc(p)}</p>`).join('');
    $('storyDemo').hidden = !s.demo;
    if (innerWidth <= PHONE) menu(false);
    reader.hidden = false; reader.scrollTop = 0;
    address(id); keepInSight(s);
  }
  function close() { reader.hidden = true; stories.state.open = null; address(null); dirty = true; }
  function back() {
    if (stories.state.open) close();
    else if (stories.state.enlarged) select(null);
  }
  function go(id, opening = false) {
    const s = byId.get(id);
    if (!s) throw new Error(`The map has no story called "${id}".`);
    if (innerWidth <= PHONE) menu(false);
    if (!stories.on) { if (app.filters && app.filters.set) app.filters.set('stories', true); else setOn(true); }   // (a story picked from the menu while the pins are switched off: the pins come back)
    select(id); stories.state.hovered = null;
    if (opening) { open(id); }
    const [l, t, r, b] = free(), h = here();
    flyTo(s.x, s.z, { dist: STORY.fly.dist, pitch: STORY.fly.pitch, turn: h.turn }, (l + r) / 2, (t + b) / 2 + STORY.size[1] / 2);
  }
  function setOn(on) {
    stories.on = !!on; layer.hidden = !stories.on; dirty = true;   // (the Stories button stays: the pins switched off in the Filters should not hide the way to the stories)
    if (!stories.on) { close(); select(null); }
  }
  function screen(id) { const s = byId.get(id); return s && s.shown ? [s.fx, s.sy] : null; }
  $('storyClose').onclick = close;

  // the open story kept in the address (?story=id), everything else there left as it was written
  const address = (id) => {
    const rest = location.search.slice(1).split('&').filter((p) => p && !p.startsWith('story='));
    if (id) rest.push(`story=${encodeURIComponent(id)}`);
    const search = rest.length ? `?${rest.join('&')}` : '';
    if (search !== location.search) try { history.replaceState(null, '', `${location.pathname}${search}${location.hash}`); } catch (e) { /* no history */ }
  };

  // a click or a tap on the map itself, not a drag, steps back
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary) return;
    const d = down; down = null;
    if (far(e.clientX - d.x, e.clientY - d.y) < STORY.tap[0] && performance.now() - d.t < STORY.tap[1] && e.button === 0) back();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat) back(); });

  // ── the menu: the districts, each opening to its stories (made again when the grouping changes) ──
  const body = $('storiesList');
  const build = () => {
    body.textContent = '';
    const key = keyOf(), leg = key === 'ldistrict', all = leg ? ldistricts : districts;
    const ids = [...new Set([...all.map((d) => d.id), ...list.map((s) => s[key])])].sort((a, b) => a - b);
    for (const id of ids) {
      const mine = list.filter((s) => s[key] === id);
      if (!mine.length && (!id || leg)) continue;      // (the 49 legislative districts are too many to list the empty ones)
      const row = el('div', 'sdist'), head = el('button', 'shead', `<i class="caret"></i><i class="chip" style="background:${colourOf(id)}"></i><span>${id ? `${leg ? 'Legislative District' : 'District'} ${id}` : 'Outside the districts'}</span><em>${mine.length}</em>`);
      head.type = 'button'; head.setAttribute('aria-expanded', 'false'); head.disabled = !mine.length;
      const sub = el('ul', 'sstories'); sub.hidden = true;
      head.onclick = () => { sub.hidden = !sub.hidden; head.setAttribute('aria-expanded', String(!sub.hidden)); row.classList.toggle('open', !sub.hidden); };
      for (const s of mine) {
        const li = el('li'), b = el('button', null, `${esc(cutTo(s.title, STORY.cut))}<small>${esc(s.place)}</small>`);
        b.type = 'button'; b.dataset.story = s.id; b.title = s.title;
        b.onclick = () => go(s.id);
        li.append(b); sub.append(li);
      }
      row.append(head, sub); body.append(row);
    }
  };
  // the grouping: congressional or legislative districts, remembered; the pins take that set's colours
  const choice = [...menuEl.querySelectorAll('.sby [data-by]')];
  function setBy(v, remember = true) {
    by = v === 'legislative' && app.legislative ? 'legislative' : 'congress'; stories.by = by;
    if (remember) try { localStorage.setItem(BY_KEY, by); } catch (e) { /* no storage: the choice lasts the visit */ }
    for (const b of choice) { const on = b.dataset.by === by; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    for (const s of list) s.el.style.setProperty('--c', colourOf(s[keyOf()]));
    build(); dirty = true;
    if (stories.state.enlarged) select(stories.state.enlarged);   // (the picked story marked in the new list)
  }
  for (const b of choice) b.onclick = () => setBy(b.dataset.by);
  if (!app.legislative) for (const b of choice) b.parentElement.hidden = true;
  setBy(by, false);
  $('storiesCount').textContent = list.length;
  function menu(on) {
    menuEl.hidden = !on; btn.setAttribute('aria-expanded', String(!!on)); btn.classList.toggle('on', !!on);
    if (on && app.bar) app.bar.opened('stories');
    if (app.labels) app.labels.setAllow({});           // (the names gone through again: none left under the menu)
  }
  btn.onclick = () => menu(menuEl.hidden);
  $('storiesClose').onclick = () => menu(false);
  if (app.bar) app.bar.add('stories', { btn, panel: menuEl, set: menu });
  menu(false);

  // ?story=<id>: once the first frame is drawn, the camera flown there and the story opened
  const asked = new URLSearchParams(location.search).get('story');
  if (asked) {
    if (!byId.has(asked)) console.warn(`The map has no story called "${asked}".`);
    else { const stop = app.onFrame(() => { stop(); setTimeout(() => go(asked, true)); }); }
  }
  return stories;
}
