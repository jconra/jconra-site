// THE NAMES: words standing over the map as page text, each an element of its own in a layer over the canvas, moved
// before every frame to where its place is on the screen. Page text stays sharp whatever the canvas's own sharpness
// (the potato tier draws the map at three quarters of the screen's pixels), takes the site's fonts, and costs the
// graphics card nothing.
//
// WHAT IS NAMED. The towns of places.json, ranked by their people, with every corner of the state sure of its centre:
// a REGIONAL CENTRE is a city or town that is the biggest place for NAMES.centre km around (Bellingham, Wenatchee,
// Omak, Colville, Forks ...), and stands with the big cities; Olympia, the capital, too; Kennewick, Pasco and Richland
// are "Tri-Cities" from far off. The volcanoes and chief peaks with their heights in feet (landmarks.json: its `show`
// ranks them), the highway passes, the seas and sounds, the largest lakes and the rivers (the great ones named more
// than once along their length, each name turned along its river), the towns over the border in a paler hand, and,
// while that layer is on, the districts' numbers (the congressional or the legislative: whichever set is on).
//
// WHICH KINDS. Every name has a sort (SORTS below: the big cities, the peaks, the lakes ...), and each sort can be
// switched off (the Filters panel, filters.js, does it: setAllow). The peaks' and the passes' heights are switched by
// themselves: without them a peak's name is its name alone.
//
// WHICH SHOW. Each name has a rank (lower is more important) and the zoom at which it comes in, measured as the km
// one pixel of the screen spans at the name's own place. Every so often while the camera moves, and once when it
// stops, the names are gone through in rank order: a name shows if the camera is close enough for it, its place is on
// the screen and not behind a mountain (a ray marched from it to the camera over land.heightAt), and its words would
// not touch a name already shown or the panel. A simple greedy pass; names fade in and out as the answer changes.
//
//   makeLabels(app) -> labels
//     app: { data, land, mesh, camera, controls, onFrame, overlay } (main.js; overlay may be null). The layer is
//       #labels, which the page holds
//     labels.setOn(on): all names shown or hidden;   labels.on
//     labels.setCut(on): the map cut at Washington's line: the names beyond it hidden;   labels.cut
//     labels.setDistricts(on): the congressional districts' numbers among them (they take the overlay's colours);   labels.districts
//     labels.setLegislative(on): the legislative districts' numbers likewise (app.legislative's colours);   labels.legislative
//     labels.setAllow({ sort: on, ... , peakHeights, passHeights }): which sorts of name may show (SORTS), and whether the
//       peaks' and the passes' heights are written; any left out stay as they were;   labels.allow
//     labels.settle(): the names gone through now and put in place at once, without waiting for the camera to stop
//       (for the probe, whose pictures are taken with the loop stopped)
//     labels.showing(): the words of the names showing now, most important first
//     labels.items: every name, most important first ({ kind, sort, text, x, z, rank, upTo, from, shown, box, of, ... }:
//       box is where it stands on the screen while it shows ([left, top, width, height], CSS px), and of is what it names
//       ({ what: 'place' | 'peak' | 'pass' | 'sea' | 'lake' | 'river' | 'district' | 'ldistrict', it: the data file's own entry }): for
//       the probe, and for the card a name gives when it is pointed at (hover.js)
import * as THREE from 'three';
import { X0, X1, Z0, Z1 } from './proj.js';
import { clamp, resample, at as fieldAt } from './fields.js';
import { KIND } from './water.js';

export const NAMES = {
  centre: 40,                                          // (km) a city or town that is the biggest place for this far round is its region's centre
  centreLeast: 1500,                                   // (people) and has at least this many
  capital: 'Olympia',
  group: { name: 'Tri-Cities', of: ['Kennewick', 'Pasco', 'Richland'], at: 0.22 },   // one name for three from far off: further than `at` km a pixel the one, nearer the three
  big: 150000,                                         // (people) a big city: the largest type
  townPx: 60000,                                       // a town comes in once a pixel spans no more than its people over this many km (Spokane, 229,000: from 3.8 km a pixel; a town of 6,000: from 0.1)
  cdp: 0.5,                                            // a census-designated place (a settlement with no government) counts as this share of its people when ranked
  pad: 3,                                              // (px) the least room kept clear round every name
  every: 0.25,                                         // (s) how often the names are gone through again while the camera moves
  still: 0.12,                                         // (s) and how long after it stops
  fade: 0.4,                                           // (s) how long a name takes to fade (the page's CSS says the same)
  lift: { town: 0.15, peak: 0.25, water: 0.05 },       // (map units) how far over the ground a name's place is taken to be, for the test against the mountains
  summit: 3,                                           // (km) a peak's name is hidden only by ground further than this from its top toward the camera
  riverEvery: 160,                                     // (km) a great river (rank 1) is named this often along its length
  riverAgain: 0.45,                                    // (km a pixel) but only its first name shows from further off than this, so the whole state is not written over with the Columbia
  feet: 3.28084,
  sorts: { centre: 20000, town: 2000 },                // (people, a census-designated place counting `cdp` of its own) a place this big that is not a big city is among the cities' names, and this big among the towns'; smaller, among the small places'
  // each kind of name: its rank (lower is gone through first; within a kind the bigger first), and the most km a pixel
  // may span at its place for it to show (Infinity: from anywhere). The towns that are neither big cities nor centres
  // rank from 40 by their people (townPx above says when each comes in)
  order: {
    district: [0, Infinity],
    city: [10, Infinity],                              // a big city
    volcano: [12, Infinity],                           // a peak the map is wrong without (landmarks.json's show 1)
    openSea: [14, Infinity],                           // the Pacific, Puget Sound, the Strait of Juan de Fuca
    centre: [20, Infinity],                            // a regional centre, the capital, the Tri-Cities
    greatRiver: [26, 1.4],                             // the Columbia and the Snake
    bigLake: [30, 1.2],                                // 50 km2 or more
    strait: [30, 0.4],                                 // the other straits and Hood Canal
    pass: [34, 0.3],
    peak: [36, 0.45],                                  // show 2
    river: [42, 0.35],                                 // rank 2 rivers
    bay: [46, 0.16],                                   // the other named salt water
    lake: [48, 0.3],                                   // 10 to 50 km2
    smallPeak: [55, 0.2],                              // show 3
    beyond: [58, 0.3],                                 // a town or lake over the border (a town: by its people, at most this)
    pond: [62, 0.12],                                  // 3 to 10 km2
    stream: [64, 0.12],                                // rank 3 rivers
  },
};
const O = NAMES.order;

// the sorts of name, each switched on or off by itself (filters.js names them for the panel)
export const SORTS = ['cities', 'centres', 'towns', 'small', 'beyond', 'volcanoes', 'peaks', 'passes', 'seas', 'bays', 'lakes', 'bigRivers', 'rivers', 'districtNumbers'];

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const feet = (m) => `${fmt(Math.round(m * NAMES.feet / 10) * 10)} ft`;   // (to the nearest 10 ft: the data's heights are whole metres)
const inside = (x, z) => x > X0 && x < X1 && z > Z0 && z < Z1;

export function makeLabels(app) {
  const { data, land, mesh, camera, controls } = app;
  const layer = document.getElementById('labels');
  const items = [];
  const labels = { on: true, districts: false, legislative: false, cut: false, allow: { peakHeights: true, passHeights: true }, setOn, setDistricts, setLegislative, setCut, setAllow, settle, showing, items };

  // a name: its sort, what it names, its element, its place, its rank, and from how far off (km a pixel) to how near it shows
  const add = (sort, of, kind, cls, html, x, z, rank, upTo = Infinity, from = 0, extra = {}) => {
    if (!inside(x, z)) return null;
    const el = document.createElement('div');
    el.className = `lab ${cls}`; el.innerHTML = html;
    const item = { kind, sort, of, el, text: el.textContent, x, z, rank, upTo, from, y: 0, ver: -1, shown: false, gone: 0, w: 0, h: 0, box: null, out: fieldAt(land.inWA, land.G, x, z) < 0.5, ...extra };   // (out: beyond Washington's line, so gone when the map is cut there)
    layer.appendChild(el); items.push(item);
    return item;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // THE TOWNS
  if (data.places) {
    const all = data.places.places, weight = (p) => p.pop * (p.kind === 'cdp' ? NAMES.cdp : 1);
    const centre = (p) => p.kind !== 'cdp' && p.pop >= NAMES.centreLeast && all.every((q) => q === p || q.pop <= p.pop || Math.hypot(q.x - p.x, q.z - p.z) > NAMES.centre);
    const group = NAMES.group, members = all.filter((p) => group.of.includes(p.name));
    for (const p of all) {
      const w = weight(p), isCentre = p.name === NAMES.capital || centre(p), isBig = p.kind !== 'cdp' && p.pop >= NAMES.big;
      const cls = isBig ? 'big' : isCentre ? 'centre' : w >= 20000 ? 'mid' : 'small';
      const dot = p.name === NAMES.capital ? '<i class="star">★</i>' : '<i class="dot"></i>';
      const rank = isBig ? O.city[0] + 1 / w : isCentre ? O.centre[0] + 1 / w : 40 + (6 - Math.log10(Math.max(10, w))) * 5;   // (a town of 1,000,000 at 40, of 1,000 at 55)
      let upTo = isBig || isCentre ? Infinity : clamp(w / NAMES.townPx, 0.015, 4);
      if (group.of.includes(p.name)) upTo = Math.min(upTo, group.at);
      const sort = isBig || p.name === NAMES.capital ? 'cities' : isCentre || w >= NAMES.sorts.centre ? 'centres' : w >= NAMES.sorts.town ? 'towns' : 'small';
      add(sort, { what: 'place', it: p }, 'town', `town ${cls}`, `${dot}<span>${esc(p.name)}</span>`, p.x, p.z, rank, upTo);
    }
    if (members.length) {
      const x = members.reduce((s, p) => s + p.x, 0) / members.length, z = members.reduce((s, p) => s + p.z, 0) / members.length;
      add('centres', { what: 'group', it: { name: group.name, of: members } }, 'town', 'town centre', `<i class="dot"></i><span>${esc(group.name)}</span>`, x, z, O.centre[0], Infinity, group.at);
    }
    for (const p of data.places.context || []) add('beyond', { what: 'place', it: p }, 'town', 'town beyond', `<i class="dot"></i><span>${esc(p.name)}</span>`, p.x, p.z, O.beyond[0] + 1 / p.pop, clamp(p.pop / (2 * NAMES.townPx), 0.03, O.beyond[1]));
  }

  // THE PEAKS AND THE PASSES
  if (data.landmarks) {
    for (const p of data.landmarks.peaks || []) {
      const [rank, upTo] = O[p.show === 1 ? 'volcano' : p.show === 2 ? 'peak' : 'smallPeak'];
      add(p.show === 1 ? 'volcanoes' : 'peaks', { what: 'peak', it: p }, 'peak', `peak${p.kind === 'volcano' ? ' volcano' : ''}`, `<b><span>${esc(p.name)}</span><small>${feet(p.elev)}</small></b><i>▲</i>`, p.x, p.z, rank + 1 / p.elev, upTo);
    }
    for (const p of data.landmarks.passes || []) add('passes', { what: 'pass', it: p }, 'pass', 'pass', `<i>)(</i><span>${esc(p.name)} <small>${feet(p.elev)}</small></span>`, p.x, p.z, O.pass[0] + 1 / p.elev, O.pass[1]);
  }

  // THE WATERS: the seas by hand (the first three named from anywhere), the lakes by size, the rivers along their lines
  if (data.water) {
    const SEAS = ['Pacific Ocean', 'Puget Sound', 'Strait of Juan de Fuca'], STRAITS = ['Strait of Georgia', 'Hood Canal', 'Haro Strait', 'Rosario Strait', 'Admiralty Inlet'];
    for (const s of data.water.seas || []) {
      const top = SEAS.indexOf(s.name), [rank, upTo] = O[top >= 0 ? 'openSea' : STRAITS.includes(s.name) ? 'strait' : 'bay'];
      add(top >= 0 ? 'seas' : 'bays', { what: 'sea', it: s }, 'water', `water sea${top >= 0 ? ' open' : ''}`, esc(s.name), s.c[0], s.c[1], rank + Math.max(0, top) / 10, upTo);
    }
    for (const l of data.water.lakes || []) {
      if (l.area < 3) continue;
      const [rank, upTo] = O[l.out ? 'beyond' : l.area >= 50 ? 'bigLake' : l.area >= 10 ? 'lake' : 'pond'];
      add(l.out ? 'beyond' : 'lakes', { what: 'lake', it: l }, 'water', `water lake${l.out ? ' beyond' : ''}`, esc(l.name), l.c[0], l.c[1], rank + 1 / l.area, upTo);
    }
    // a river is named where it runs as river (not through one of its lakes), turned along its line
    for (const r of data.water.rivers || []) {
      const pts = resample(r.line, 1), n = pts.length, onRiver = (k) => inside(...pts[k]) && app.water.kindAt(...pts[k]) === KIND.river;
      const near = (k) => { for (let d = 0; d < n; d++) for (const m of [k + d, k - d]) if (m >= 2 && m < n - 2 && onRiver(m)) return m; return -1; };
      const at = r.rank === 1 ? Array.from({ length: Math.max(1, Math.floor(n / NAMES.riverEvery)) }, (_, i) => Math.round((i + 0.5) * n / Math.max(1, Math.floor(n / NAMES.riverEvery)))) : [Math.round(n / 2)];
      const used = [];
      for (const k0 of at) {
        const k = near(Math.min(n - 1, k0));
        if (k < 0 || used.some((u) => Math.abs(u - k) < NAMES.riverEvery / 2)) continue;
        used.push(k);
        const [a, b] = [pts[k - 2], pts[k + 2]];
        const [rank, upTo] = O[r.rank === 1 ? 'greatRiver' : r.rank === 2 ? 'river' : 'stream'];
        add(r.rank === 1 ? 'bigRivers' : 'rivers', { what: 'river', it: r }, 'water', 'water river', esc(r.name), pts[k][0], pts[k][1], rank + 1 / r.len + used.length / 100, used.length > 1 ? Math.min(upTo, NAMES.riverAgain) : upTo, 0, { along: [a[0], a[1], b[0], b[1]] });
      }
    }
  }

  // THE DISTRICTS' NUMBERS (shown only with that layer)
  // (each number belongs to its set: `set` names the switch, labels.districts or labels.legislative, it shows with)
  for (const [ov, set, what, cls] of [[app.overlay, 'districts', 'district', 'district'], [app.legislative, 'legislative', 'ldistrict', 'district leg']]) {
    if (ov) for (const d of ov.label) {
      const it = ov.districts.find((q) => q.id === d.id) || d;
      const item = add('districtNumbers', { what, it }, 'district', cls, String(d.id), d.x, d.z, O.district[0] + d.id / 100, Infinity, 0, { set });
      if (item) item.el.style.setProperty('--chip', ov.colours[d.id]);
    }
  }
  items.sort((a, b) => a.rank - b.rank);

  // each name's size (and again when the site's own font has come)
  const measure = () => { for (const it of items) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; } dirty = true; };
  let dirty = true;
  measure();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  // where a name's words sit against its place on the screen (ox, oy: the top left corner from the place)
  // (a town's or a pass's words go to the right of its mark, else to the left; a peak's over its mark, else under it.
  // The second way round is the element's class `flip`, which turns its layout about)
  const offsets = (it) => {
    switch (it.kind) {
      case 'town': return [[-4, -it.h / 2], [4 - it.w, -it.h / 2]];      // (the dot is 7 or 8 px across: its middle on the place)
      case 'pass': return [[-5, -it.h / 2], [5 - it.w, -it.h / 2]];      // (the mark is 10 px)
      case 'peak': return [[-it.w / 2, 6 - it.h], [-it.w / 2, -6]];
      default: return [[-it.w / 2, -it.h / 2]];
    }
  };

  // ── the screen ────────────────────────────────────────────────────────────
  const v = new THREE.Vector3(), u = new THREE.Vector3(), cam = new THREE.Vector3();
  const heightOf = (it) => { if (it.ver !== land.version) { it.ver = land.version; it.y = mesh.heightAt(it.x, it.z) + (NAMES.lift[it.kind] ?? NAMES.lift.water); } return it.y; };
  // a place on the screen (CSS px), or null if it is behind the camera
  const screen = (x, y, z, out) => { v.set(x, y, z).project(camera); if (v.z > 1 || v.z < -1) return null; out[0] = (v.x * 0.5 + 0.5) * innerWidth; out[1] = (-v.y * 0.5 + 0.5) * innerHeight; return out; };
  // is the way from the place to the camera crossed by the land (a mountain in front of it)?
  // (a peak is tried from a little way down its own slopes, which would otherwise hide its own top)
  const hidden = (x, y, z, start = 0.8) => {
    const dx = cam.x - x, dy = cam.y - y, dz = cam.z - z, L = Math.hypot(dx, dy, dz), r = Math.pow(L / start, 1 / 28);
    for (let t = start, k = 0; k < 28; k++, t *= r) {
      const f = t / L, px = x + dx * f, pz = z + dz * f;
      if (!inside(px, pz)) break;
      if (land.heightAt(px, pz) > y + dy * f + 0.02) return true;
    }
    return false;
  };
  // the box a name takes on the screen, where it stands now (null if its place is off the screen or behind the camera)
  const P = [0, 0], Q = [0, 0];
  const place = (it) => {
    const y = heightOf(it);
    if (!screen(it.x, y, it.z, P)) return null;
    let [x0, y0] = P, w = it.w, h = it.h, turn = 0;
    if (it.along) {                                    // (a river's name turned along it, and never upside down)
      const A = screen(it.along[0], y, it.along[1], [0, 0]), B = screen(it.along[2], y, it.along[3], Q);
      if (A && B) { turn = Math.atan2(B[1] - A[1], B[0] - A[0]); if (turn > Math.PI / 2) turn -= Math.PI; if (turn < -Math.PI / 2) turn += Math.PI; }
      const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
      w = it.w * c + it.h * s; h = it.w * s + it.h * c;
      return { x: x0, y: y0, turn, box: [x0 - w / 2, y0 - h / 2, w, h] };
    }
    const [ox, oy] = offsets(it)[it.flip ? 1 : 0];
    return { x: x0, y: y0, turn, box: [x0 + ox, y0 + oy, w, h] };
  };
  const put = (it, at) => {
    const t = it.along ? `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px) rotate(${at.turn.toFixed(3)}rad) translate(${-it.w / 2}px,${-it.h / 2}px)`
      : `translate(${Math.round(at.box[0])}px,${Math.round(at.box[1])}px)`;
    if (t !== it.last) { it.el.style.transform = t; it.last = t; }   // (only what has changed is written)
    it.box = at.box;
  };

  // the km one pixel spans at the spot looked at; a place further off spans more
  const kmPerPx = () => 2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
  const touches = (a, b) => a[0] < b[0] + b[2] + NAMES.pad && b[0] < a[0] + a[2] + NAMES.pad && a[1] < b[1] + b[3] + NAMES.pad && b[1] < a[1] + a[3] + NAMES.pad;
  // the page's own things over the map: no name is put under them
  const furniture = () => ['panel', 'back', 'hud', 'filtersBtn', 'filters', 'storiesBtn', 'storiesMenu', 'story'].map((id) => document.getElementById(id)).filter((e) => e && e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });

  // THE PASS: which names show
  function choose(settled = true) {
    camera.updateMatrixWorld(); cam.copy(camera.position);
    const here = kmPerPx(), atTarget = camera.position.distanceTo(controls.target), taken = labels.on ? furniture() : [], now = performance.now() / 1000;
    for (const it of items) {
      let show = false;
      if (labels.on && labels.allow[it.sort] !== false && (it.kind !== 'district' || labels[it.set]) && !(labels.cut && it.out) && it.w) {
        const s = here * Math.hypot(cam.x - it.x, cam.y - (it.y || 0), cam.z - it.z) / atTarget;
        const at = s <= it.upTo && s >= it.from ? place(it) : null, near = at && at.x > -it.w && at.y > -it.h && at.x < innerWidth + it.w && at.y < innerHeight + it.h;
        if (near && (it.kind === 'district' || !hidden(it.x, it.y, it.z, it.kind === 'peak' ? NAMES.summit : 0.8))) {
          const ways = offsets(it), fits = (b) => b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= innerWidth && b[1] + b[3] <= innerHeight && !taken.some((t) => touches(b, t));
          // (while the camera moves, the way it stands now first, so that a name does not hop from side to side)
          const first = !settled && it.flip ? 1 : 0;
          for (const n of it.along ? [0] : [first, 1 - first].slice(0, ways.length)) {
            const b = it.along ? at.box : [at.x + ways[n][0], at.y + ways[n][1], it.w, it.h];
            if (!fits(b)) continue;
            if (!it.along && !!n !== !!it.flip) { it.flip = !!n; it.el.classList.toggle('flip', it.flip); }
            at.box = b; taken.push(b); show = true; put(it, at);
            break;
          }
        }
      }
      if (show !== it.shown) { it.shown = show; it.el.classList.toggle('on', show); if (!show) it.gone = now; }
    }
    dirty = false;
  }

  // before each frame: the names that show (or are fading) moved with their places; the pass run again while the
  // camera moves and once when it stops
  let lastPass = 0, lastMove = 0, moved = false;
  const seen = new THREE.Matrix4(), seenP = new THREE.Matrix4();
  app.onFrame(() => {
    if (!labels.on) return;
    const now = performance.now() / 1000;
    camera.updateMatrixWorld(); cam.copy(camera.position);
    if (!seen.equals(camera.matrixWorld) || !seenP.equals(camera.projectionMatrix)) { seen.copy(camera.matrixWorld); seenP.copy(camera.projectionMatrix); lastMove = now; moved = true; }
    if (dirty || (moved && (now - lastPass > NAMES.every || now - lastMove > NAMES.still))) { const settled = now - lastMove > NAMES.still; choose(settled); lastPass = now; moved = !settled; return; }
    for (const it of items) if (it.shown || now - it.gone < NAMES.fade) { const at = place(it); if (at) put(it, at); }
  });
  addEventListener('resize', () => { dirty = true; });

  function setCut(on) { labels.cut = !!on; dirty = true; }   // (the map cut at Washington's line: the names beyond it go)
  function setOn(on) { labels.on = !!on; layer.hidden = !labels.on; dirty = true; if (labels.on) measure(); }
  function setDistricts(on) { labels.districts = !!on; dirty = true; }
  function setLegislative(on) { labels.legislative = !!on; dirty = true; }
  // (a height written or not changes a name's size, so the names are measured again)
  function setAllow(map) {
    const was = [labels.allow.peakHeights, labels.allow.passHeights];
    Object.assign(labels.allow, map); dirty = true;
    layer.classList.toggle('noPeakHeights', labels.allow.peakHeights === false); layer.classList.toggle('noPassHeights', labels.allow.passHeights === false);
    if (was[0] !== labels.allow.peakHeights || was[1] !== labels.allow.passHeights) measure();
  }
  function settle() { choose(); lastPass = performance.now() / 1000; }
  function showing() { return items.filter((it) => it.shown).map((it) => it.text); }
  return labels;
}
