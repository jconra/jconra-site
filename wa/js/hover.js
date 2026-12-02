// THE CARD: point at anything on the map (or, on a touch screen, tap it) and a little card by the pointer says what
// it is. A town or a city: its name, what kind of place it is (a city, a town, or a census-designated place, which
// has no government of its own), the people counted there in 2020 and the latest estimate, its county, and its
// congressional district (with the second district's share where a place straddles two). A peak: its height in metres
// and feet, its range, and its note when that is short. A pass: its highway and height. A dam: its river, its lake
// and its note; a waterfall: its note; a ferry: its run. An airport: its IATA code and the city it serves; a port, a
// plant or a refinery: what it is (works.js). A lake, a river, a sea: its name, and for a lake its area
// and whether it is a reservoir. And with the districts on, a district: its number and the people counted in it; a
// legislative district (with that set on) also its counties and its members, a senator and two representatives,
// each with a photo, party, seat, phone, email and Olympia office (legislators.json; with no members there, "Members
// to come"). A name written on the map gives the card of what it names. With a data map on (maps.js), every card on the land also
// gives the value of the census tract under the pointer ("Median household income, 2018-2022: $84,250"), and
// the land itself, where nothing else is, gives the tract's own card.
//
// HOW WHAT IS UNDER THE POINTER IS FOUND, CHEAPLY. First the names showing on the map (labels.js keeps each one's
// box on the screen), then the peaks and passes by their marks on the screen (a hundred or so points projected), and
// the dams, waterfalls and ferries by theirs (landmarks.js: some sixty more). Then the ground: the ray from the
// camera through the pointer is marched down onto the drawn ground (mesh.heightAt, or the water's level where there
// is water), a step that grows with the distance, then halved to the spot. At that spot the water says whose it is
// (water.kindAt, lakeOf); a river is the nearest river line, a sea the nearest named sea's middle; a town is the
// place whose ground reaches it, a place reaching about sqrt(its people) / 90 km round its middle (Seattle 9.5 km, a
// town of 2,000 under a km and a half), or a few pixels of the screen from far off, the places kept in squares of
// CARD.bucket km so only the few near are tried. The districts are tried last, by their outlines. All of this is
// done at most once a frame, and only when the pointer or the camera has moved.
//
// WHERE THE CARD GOES. With a mouse, beside the pointer, below and to the right of it, turned to the other side where
// the window runs out. On a touch screen, a tap shows the card above the finger's spot (or below it, where there is no
// room above), never over it, and it follows that spot as the map moves; a tap on nothing, or Escape, hides it.
// HELD: a legislative district's card with members is held open by a click on the district (with a mouse) or by
// the tap that showed it, so that its phone and email links can be used: it takes the pointer then, and stays by its
// spot as the map moves, until a click or a tap elsewhere on the map, or Escape.
//
//   makeHover(app) -> hover
//     app: { camera, renderer, data, water, land, mesh, labels, towns, landmarks, works, overlay, legislative, maps, cut, onFrame } (main.js). The page holds #card
//     hover.at(x, y, touch = false) -> { what, name } or null: the card for whatever is at that point of the window
//       (CSS px) put up now, as a pointer or a tap there would (for the probe);   hover.hide()
//     hover.shown: { what, name } of the card up now, or null;   hover.held: whether it is held open
//   CARD: every number of how it behaves
import * as THREE from 'three';
import { X0, X1, Z0, Z1 } from './proj.js';
import { clamp, far, at as fieldAt } from './fields.js';
import { KIND } from './water.js';

export const CARD = {
  mark: 14,                                            // (px) a peak or a pass is under the pointer within this of its mark on the screen
  lift: 0.25,                                          // (map units) its mark is taken to stand this far over the ground (labels.js says the same of a peak's name)
  reach: [90, 1.2],                                    // a place's ground reaches sqrt(its people) / the first, in km, round its middle, and at least the second
  grab: [10, 2],                                       // (px) and at least this far on the screen, so that a town far off can still be pointed at; the second while the districts are on, so that from far off a district is what a pointer finds
  pad: 3,                                              // (px) a name is under the pointer within this of its box
  river: 4,                                            // (km) the nearest river line is looked for this far round the spot
  openSea: 0.4,                                        // the ocean and the great straits and sound are taken to be nearer by this share (they reach further than a bay's middle)
  gap: [16, 18],                                       // (px) the card's corner from the mouse pointer, across and down
  finger: 30,                                          // (px) above (or below) a finger's spot, the card's nearest edge
  edge: 8,                                             // (px) the card keeps this clear of the window's edges
  tap: [10, 450],                                      // (px, ms) a touch (or a click) that moves less than this and lifts within this is a tap
  every: 0.1,                                          // (s) while the camera moves under a still mouse, what is under it is worked out again this often
  note: 110,                                           // (characters) a peak's note is shown if it, or its first clause, is no longer than this
  bucket: 10,                                          // (km) the places are kept in squares this big
  feet: 3.28084,
};

const KIND_WORD = { city: 'City', town: 'Town', cdp: 'Census-designated place' };
const PARTY = { D: 'Democrat', R: 'Republican', I: 'Independent' };
const REGION = { OR: 'Oregon', ID: 'Idaho', BC: 'British Columbia' };
const OPEN = ['Pacific Ocean', 'Puget Sound', 'Strait of Juan de Fuca', 'Strait of Georgia'];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inside = (x, z) => x > X0 && x < X1 && z > Z0 && z < Z1;
const height = (m) => `<em>${fmt(m)} m</em> · ${fmt(Math.round(m * CARD.feet / 10) * 10)} ft`;   // (feet to the nearest 10, as the names on the map write them)
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// a peak's note, or its first clause, if short enough to be read at a glance
const shortNote = (note) => {
  if (!note) return '';
  if (note.length <= CARD.note) return note;
  const first = note.split(/[:;]|\.\s/)[0].trim();
  return first.length <= CARD.note && first.length > 12 ? first : '';
};

// is a point inside a district's outline (every ring of every piece, even-odd)?
const within = (rings, x, z) => {
  let odd = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
};

export function makeHover(app) {
  const { camera, renderer, data, water, land, mesh, labels } = app;
  const card = document.getElementById('card'), canvas = renderer.domElement;
  const hover = { shown: null, held: false, at: pickAt, hide };
  const outOfWA = (x, z) => fieldAt(land.inWA, land.G, x, z) < 0.5;
  const gone = (x, z) => app.cut && app.cut.on && outOfWA(x, z);      // (the map cut at the state's line: nothing beyond it is there to point at)

  // ── what can be pointed at, ready to be looked up ──
  const places = (app.towns ? app.towns.places : [...((data.places && data.places.places) || []), ...((data.places && data.places.context) || [])])
    .map((p) => ({ p, reach: Math.max(Math.sqrt(p.pop || 0) / CARD.reach[0], CARD.reach[1]), out: !!p.region }));
  const reachMost = places.reduce((m, q) => Math.max(m, q.reach), 0);
  const B = CARD.bucket, bw = Math.ceil((X1 - X0) / B), bh = Math.ceil((Z1 - Z0) / B);
  const bucketOf = (x, z) => clamp(Math.floor((x - X0) / B), 0, bw - 1) + bw * clamp(Math.floor((z - Z0) / B), 0, bh - 1);
  const buckets = new Map();
  const file = (k, v) => { if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(v); };
  for (const q of places) file(bucketOf(q.p.x, q.p.z), q);
  // the rivers, a point every km, in the same squares (kept apart from the places': keys offset by the squares' count)
  const RIV = bw * bh;
  for (const r of water.rivers) for (let k = 0; k < r.pts.length; k += 4) file(RIV + bucketOf(r.pts[k][0], r.pts[k][1]), { r, x: r.pts[k][0], z: r.pts[k][1] });
  const near = (x, z, reach, offset) => {
    const out = [], n = Math.ceil(reach / B), i0 = Math.floor((x - X0) / B), j0 = Math.floor((z - Z0) / B);
    for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) {
      if (i < 0 || j < 0 || i >= bw || j >= bh) continue;
      const list = buckets.get(offset + i + bw * j); if (list) out.push(...list);
    }
    return out;
  };
  const marks = [...((data.landmarks && data.landmarks.peaks) || []).map((p) => ({ what: 'peak', it: p })), ...((data.landmarks && data.landmarks.passes) || []).map((p) => ({ what: 'pass', it: p }))]
    .filter((m) => inside(m.it.x, m.it.z));
  const outlines = (list) => (list || []).map((d) => {
    const rings = d.poly.flat(), xs = rings.flat().map((p) => p[0]), zs = rings.flat().map((p) => p[1]);
    return { d, rings, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });
  const districts = outlines(data.districts && data.districts.districts), legislative = outlines(data.legislative && data.legislative.districts);
  const inOne = (list, x, z) => list.find((q) => x >= q.box[0] && x <= q.box[2] && z >= q.box[1] && z <= q.box[3] && within(q.rings, x, z));
  // the legislators by district (the senator first, then the representatives by position), and each district's counties
  const leg = data.legislators || {}, seat = (m) => (m.chamber === 'senate' ? 0 : m.position || 3);
  const members = new Map(), counties = new Map((leg.districts || []).map((d) => [d.district, d.counties || []]));
  for (const m of Array.isArray(leg.members) ? leg.members : []) { if (!members.has(m.district)) members.set(m.district, []); members.get(m.district).push(m); }
  for (const list of members.values()) list.sort((a, b) => seat(a) - seat(b));
  const sets = () => [app.overlay, app.legislative].some((o) => o && o.on);

  // ── the ground under a point of the window ──
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3();
  let top = 0, topFor = -1;                            // (the highest the land stands, worked out again when it changes)
  const surface = (x, z) => { const h = mesh.heightAt(x, z); return water.sdfAt(x, z) < 0 ? Math.max(h, water.levelAt(x, z)) : h; };
  const ground = (sx, sy) => {
    if (topFor !== land.version) { top = 0; for (let k = 0; k < land.H.length; k++) if (land.H[k] > top) top = land.H[k]; top += 1; topFor = land.version; }
    ndc.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1);
    camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y >= 0 && o.y > top) return null;
    let t = o.y > top ? (o.y - top) / -d.y : 0, last = t;
    const end = camera.far;
    for (let k = 0; k < 600 && t < end; k++) {
      const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t;
      if (!inside(x, z)) { if (d.y >= 0 || y < -2) return null; last = t; t += Math.max(0.2, t * 0.004); continue; }
      if (y <= surface(x, z)) {                        // (past the ground: halved back to it)
        let a = last, b = t;
        for (let m = 0; m < 10; m++) { const c = (a + b) / 2; if (o.y + d.y * c <= surface(o.x + d.x * c, o.z + d.z * c)) b = c; else a = c; }
        return { x: o.x + d.x * b, z: o.z + d.z * b, dist: b };
      }
      last = t; t += Math.max(0.15, t * 0.004);
    }
    return null;
  };
  const kmPerPxAt = (dist) => (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / innerHeight;

  // ── what is at a point of the window: { what, it } or null ──
  const find = (sx, sy) => {
    // a name showing there
    for (const it of labels.items) {
      if (!it.shown || !it.box || !it.of) continue;
      const [l, t, w, h] = it.box;
      if (sx >= l - CARD.pad && sx <= l + w + CARD.pad && sy >= t - CARD.pad && sy <= t + h + CARD.pad) return it.of;
    }
    // a peak's or a pass's mark
    let best = null, bd = CARD.mark;
    for (const m of marks) {
      if (gone(m.it.x, m.it.z)) continue;
      v.set(m.it.x, mesh.heightAt(m.it.x, m.it.z) + CARD.lift, m.it.z).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const d = far((v.x * 0.5 + 0.5) * innerWidth - sx, (-v.y * 0.5 + 0.5) * innerHeight - sy);
      if (d < bd) { bd = d; best = m; }
    }
    // a dam's or a ferry's (landmarks.js keeps where each is, and whether it is showing), an airport's or a port's (works.js)
    for (const m of [...((app.landmarks && app.landmarks.marks) || []), ...((app.works && app.works.marks) || [])]) {
      if (!m.on) continue;
      v.set(m.x, m.y, m.z).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const d = far((v.x * 0.5 + 0.5) * innerWidth - sx, (-v.y * 0.5 + 0.5) * innerHeight - sy);
      if (d < bd) { bd = d; best = m; }
    }
    if (best) return best;
    // the ground
    const g = ground(sx, sy);
    if (!g || gone(g.x, g.z)) return null;
    const works = app.works && app.works.at(g.x, g.z);   // (the ground of an airport, a plant, a port or a refinery)
    if (works) return works;
    const kind = water.kindAt(g.x, g.z);
    if (kind === KIND.lake) { const id = water.lakeOf[water.answering(g.x, g.z)]; if (id && water.lakes[id - 1]) return { what: 'lake', it: water.lakes[id - 1] }; }
    if (kind === KIND.river) {
      let r = null, rd = CARD.river;
      for (const q of near(g.x, g.z, CARD.river, RIV)) { const d = far(q.x - g.x, q.z - g.z); if (d < rd) { rd = d; r = q.r; } }
      if (r) return { what: 'river', it: r };
    }
    if (kind === KIND.sea && data.water && data.water.seas) {
      let s = null, sd = Infinity;
      for (const q of data.water.seas) { const d = far(q.c[0] - g.x, q.c[1] - g.z) * (OPEN.includes(q.name) ? CARD.openSea : 1); if (d < sd) { sd = d; s = q; } }
      if (s) return { what: 'sea', it: s };
    }
    if (kind === KIND.land || kind === KIND.river) {
      const grab = CARD.grab[sets() ? 1 : 0] * kmPerPxAt(g.dist);
      let p = null, ps = 1;
      for (const q of near(g.x, g.z, Math.max(reachMost, grab), 0)) {
        if (q.out && app.cut && app.cut.on) continue;
        const s = far(q.p.x - g.x, q.p.z - g.z) / Math.max(q.reach, grab);
        if (s < ps) { ps = s; p = q.p; }
      }
      if (p) return { what: 'place', it: p };
    }
    if (app.overlay && app.overlay.on) { const q = inOne(districts, g.x, g.z); if (q) return { what: 'district', it: q.d }; }
    if (app.legislative && app.legislative.on) { const q = inOne(legislative, g.x, g.z); if (q) return { what: 'ldistrict', it: q.d }; }
    return null;
  };

  // ── the card's words ──
  const pops = (data.places && data.places.districtPop) || {}, year = (data.places && data.places.year) || 2020, estYear = data.places && data.places.estYear;
  const words = ({ what, it }) => {
    const p = (html, cls) => `<p${cls ? ` class="${cls}"` : ''}>${html}</p>`;
    switch (what) {
      case 'place': {
        if (it.region) return [it.name, `Over the border, in ${REGION[it.region] || it.region}`, p(`${it.approx ? 'About ' : ''}<em>${fmt(it.pop)}</em> people`)];
        const cds = it.cds ? Object.entries(it.cds).sort((a, b) => b[1] - a[1]) : null;
        const cd = cds && cds.length > 1 ? `districts ${and(cds.map(([n, s]) => `${n} (${Math.round(s * 100)}%)`))}` : `district ${it.cd}`;
        return [it.name, `${KIND_WORD[it.kind] || 'Place'}${it.county ? ` in ${it.county} County` : ''}`,
          p(`<em>${fmt(it.pop)}</em> people in ${year}`) + (it.est ? p(`<em>${fmt(it.est)}</em> estimated in ${estYear}`) : '') + (it.cd ? p(`Congressional ${cd}`, 'more') : '')];
      }
      case 'group': {
        const all = it.of.reduce((s, q) => s + q.pop, 0);
        return [it.name, and(it.of.map((q) => q.name)), p(`<em>${fmt(all)}</em> people in ${year}, the three together`)];
      }
      case 'peak': {
        const kind = it.kind === 'volcano' ? 'Volcano' : it.kind === 'butte' ? 'Butte' : 'Peak', note = shortNote(it.note);
        return [it.name, `${kind}${it.range ? `, ${it.range}` : ''}`, p(height(it.elev)) + (note ? p(esc(note), 'more') : '')];
      }
      case 'pass': return [it.name, `Highway pass${it.road ? ` on ${it.road}` : ''}`, p(height(it.elev))];
      case 'lake': return [it.name, `${it.kind === 'reservoir' ? 'Reservoir' : 'Lake'}${it.out ? ', over the border' : ''}`, p(`<em>${fmt(it.area)} km²</em> · ${fmt(it.area / 2.58999)} sq mi`)];
      case 'river': return [it.name, 'River', it.into ? p(`Runs into ${/River|Ocean|Strait|Bar$/.test(it.into) ? 'the ' : ''}${esc(it.into)}`) : ''];
      case 'sea': return [it.name, 'Salt water', ''];
      case 'dam': return [it.name, `Dam${it.river ? ` on the ${it.river}` : ''}${it.lake ? `, holding ${/^Lake /.test(it.lake) ? '' : 'the '}${it.lake}` : ''}`, it.note ? p(esc(it.note), 'more') : ''];
      case 'falls': return [it.name, 'Waterfall', it.note ? p(esc(it.note), 'more') : ''];
      case 'ferry': return [it.name, 'Washington State Ferries', it.note ? p(esc(it.note), 'more') : ''];
      case 'airport': return [it.name, `${it.kind}${it.iata ? ` · ${it.iata}` : ''}`, p(`Serves ${esc(it.serves)}`) + (it.note ? p(esc(it.note), 'more') : '')];
      case 'works': return [it.name, it.kind, it.note ? p(esc(it.note), 'more') : ''];
      case 'tract': return [it.name, 'Census tract, 2020 lines', ''];
      case 'district': {
        const colour = app.overlay && app.overlay.colours[it.id];
        return [`District ${it.id}`, 'Congressional district, as drawn since 2022', p(`${colour ? `<i class="chip" style="background:${colour}"></i>` : ''}<em>${pops[it.id] != null ? fmt(pops[it.id]) : '?'}</em> people in ${year}`)];
      }
      case 'ldistrict': {
        const colour = app.legislative && app.legislative.colours[it.id], mine = members.get(it.id) || [], where = counties.get(it.id);
        return [`Legislative District ${it.id}`, 'State legislative district, 2024 lines',
          p(`${colour ? `<i class="chip" style="background:${colour}"></i>` : ''}${it.pop != null ? `<em>${fmt(it.pop)}</em> people in ${year}` : ''}`)
          + (where && where.length ? p(esc(where.join(', ')), 'more') : '')
          + (mine.length ? `<ul class="members">${mine.map(member).join('')}</ul>` : p('Members to come', 'more'))];
      }
      default: return null;
    }
  };
  // one member of the Legislature, as the card lists them: photo, name (a link to their page), seat and party, phone,
  // email (or the Legislature's form, where the file has no email), office
  const member = (m) => {
    const where = m.chamber === 'senate' ? 'Senator' : `Representative${m.position ? `, position ${m.position}` : ''}`;
    const tel = m.phone ? String(m.phone).replace(/[^\d+]/g, '') : '';
    const name = m.web ? `<a href="${esc(m.web)}" target="_blank" rel="noopener">${esc(m.name)}</a>` : esc(m.name);
    return `<li>${m.photo ? `<img src="./data/${esc(m.photo)}" alt="" loading="lazy">` : ''}<div class="who"><strong>${name}</strong>`
      + `<span>${where}${m.party ? ` · ${esc(PARTY[m.party] || m.party)}` : ''}</span>`
      + (m.phone ? `<a href="tel:${esc(tel)}">${esc(m.phone)}</a><br>` : '')
      + (m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a><br>` : m.contact ? `<a href="${esc(m.contact)}" target="_blank" rel="noopener">Write to them</a><br>` : '')
      + (m.office ? `<span>${esc(m.office)}</span>` : '') + (m.note ? `<span>${esc(m.note)}</span>` : '') + '</div></li>';
  };
  const holdable = (found) => !!found && found.what === 'ldistrict' && (members.get(found.it.id) || []).length > 0;

  // ── the card shown, hidden, put by the pointer ──
  let current = null, pin = null, shownFound = null;  // (pin: the spot a tap or a hold showed the card for, [x, z, touch] on the ground, followed as the map moves)
  const show = (found, sx, sy, touch) => {
    if (!found) { hide(); return null; }
    const value = found.value, key = `${found.what}:${found.it.name || found.it.id}|${value ? `${value.map.id}:${value.tract}` : ''}`;
    if (key !== current) {
      const [title, kind, rest] = words(found), m = value && value.map;
      const told = value ? `<p class="value">${esc(m.name)}${m.year ? `, ${esc(m.year)}` : ''}: <em>${esc(value.text)}</em></p>` : '';
      const hint = holdable(found) && !touch ? '<p class="hint">Click to keep this card open</p>' : '';
      card.innerHTML = `<b>${esc(title)}</b><span class="kind">${esc(kind)}</span>${rest}${told}${hint}`;
      card.classList.toggle('wide', found.what === 'ldistrict');
      current = key; hover.shown = { what: found.what, name: found.what === 'district' ? `District ${found.it.id}` : found.what === 'ldistrict' ? `Legislative District ${found.it.id}` : found.it.name };
    }
    shownFound = found;
    card.classList.add('on');
    put(sx, sy, touch);
    return hover.shown;
  };
  const put = (sx, sy, touch) => {
    const w = card.offsetWidth, h = card.offsetHeight, E = CARD.edge, bar = document.getElementById('bar');
    const top = Math.max(E, bar && bar.offsetWidth ? bar.getBoundingClientRect().bottom + E : E);   // (the card never goes under the menus' bar)
    let x, y;
    if (touch) {
      x = clamp(sx - w / 2, E, innerWidth - w - E);
      y = sy - CARD.finger - h;
      if (y < top) y = sy + CARD.finger;               // (no room above the finger: below it, still clear of it)
      if (y + h > innerHeight - E) y = clamp(innerHeight - E - h, top, innerHeight);   // (room neither side, as a tall member list wants on a phone: over the spot, inside the window)
    } else {
      x = sx + CARD.gap[0]; if (x + w > innerWidth - E) x = sx - CARD.gap[0] - w;
      y = sy + CARD.gap[1]; if (y + h > innerHeight - E) y = sy - CARD.gap[1] - h;
      x = clamp(x, E, Math.max(E, innerWidth - w - E)); y = clamp(y, top, Math.max(top, innerHeight - h - E));
    }
    card.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  };
  function hide() { card.classList.remove('on', 'held'); current = null; pin = null; hover.shown = null; hover.held = false; shownFound = null; }
  // the card held open where it is (a district's with members): it takes the pointer, and follows its spot on the map
  const hold = (sx, sy, touch) => {
    const g = ground(sx, sy);
    hover.held = true; card.classList.add('held'); pin = g ? [g.x, g.z, touch] : null;
    const hint = card.querySelector('.hint'); if (hint) hint.remove();
    put(sx, sy, touch);                                // (held, the card may be cut to the window's height: put again at its new size)
  };
  // the data map's value at the ground under the point (a second march down to the ground, only while a map is on)
  const valued = (found, sx, sy) => {
    if (!app.maps || !app.maps.current || (found && !['place', 'tract', 'district', 'ldistrict', 'peak', 'pass', 'group'].includes(found.what))) return found;
    const g = ground(sx, sy), value = g && !gone(g.x, g.z) && water.kindAt(g.x, g.z) !== KIND.sea && water.kindAt(g.x, g.z) !== KIND.lake ? app.maps.valueAt(g.x, g.z) : null;
    if (!value) return found;
    return found ? { ...found, value } : { what: 'tract', it: { name: value.name, id: value.geoid }, value };
  };
  function pickAt(sx, sy, touch = false) {
    if (hover.held) hide();
    const found = valued(find(sx, sy), sx, sy), shown = show(found, sx, sy, touch);
    if (shown && touch) { if (holdable(found)) hold(sx, sy, true); else { const g = ground(sx, sy); pin = g ? [g.x, g.z, true] : null; } }
    return shown;
  }

  // ── the pointer ──
  let mouse = null, want = false, lastPick = 0, down = null, click = null;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') { if (down && far(e.clientX - down.x, e.clientY - down.y) > CARD.tap[0]) down.moved = true; return; }
    if (click && far(e.clientX - click.x, e.clientY - click.y) > CARD.tap[0]) click.moved = true;
    if (hover.held) { mouse = null; return; }          // (a held card stays as it is while the mouse goes about, or drags the map)
    mouse = e.buttons ? null : [e.clientX, e.clientY]; want = true;
    if (e.buttons) hide();                             // (a drag moves the map: no card meanwhile)
  });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && !hover.held) { mouse = null; hide(); } });
  // a click (not a drag) on a district with members holds its card; a click on the map while one is held lets it go
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' && e.button === 0) click = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; });
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch' || !click) return;
    const c = click; click = null;
    if (c.moved || performance.now() - c.t > CARD.tap[1]) return;
    if (hover.held) { hide(); mouse = [e.clientX, e.clientY]; want = true; return; }
    if (holdable(shownFound)) hold(e.clientX, e.clientY, false);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    down = down ? { ...down, many: true } : { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, many: false };
  });
  const lift = (e) => {
    if (e.pointerType !== 'touch' || !down) return;
    const d = down; down = null;
    if (e.type === 'pointerup' && !d.moved && !d.many && performance.now() - d.t < CARD.tap[1]) pickAt(e.clientX, e.clientY, true);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

  // before each frame: the mouse's card worked out again if the pointer has moved (or the camera, now and then); a
  // tapped card kept by its spot as the map moves, and hidden when the spot leaves the window
  const seen = new THREE.Matrix4();
  app.onFrame(() => {
    const now = performance.now() / 1000, moved = !seen.equals(camera.matrixWorld);
    if (moved) seen.copy(camera.matrixWorld);
    if (pin && moved) {
      v.set(pin[0], mesh.heightAt(pin[0], pin[1]), pin[1]).project(camera);
      const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      if (v.z > 1 || sx < 0 || sy < 0 || sx > innerWidth || sy > innerHeight) hide(); else put(sx, sy, pin[2]);
      return;
    }
    if (!mouse) return;
    if (want || (moved && now - lastPick > CARD.every)) { want = false; lastPick = now; pickAt(mouse[0], mouse[1]); }
  });
  return hover;
}
