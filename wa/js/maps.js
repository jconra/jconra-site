// THE MAPS: the Maps menu at the top of the page, and the data map laid over the land. A DATA MAP is one measure
// of Washington's census tracts (a household's income, a health measure, how vulnerable a place is to a disaster)
// shown the way a printed atlas would: every tract coloured by the class its value falls in, with a key on the map
// saying what each colour means, the map's year, a line about it and its source. Pointing at the land then says the
// tract's own value on the card (hover.js asks valueAt). One data map shows at a time.
//
// HOW IT IS DRAWN. wa/data/maps/index.json (baked by another script; its `tracts` and `maps` are described there)
// holds every map's values, one a tract, and the name of a picture of the tracts on the map's half-km grid: each
// cell's tract index + 1 in its green and blue (0: no tract, the water and everything beyond Washington). When a map
// is chosen, a picture the size of that grid is painted a cell at a time in the colour of its tract's class (no data:
// left clear, so the land shows), the edges between tracts a little darker so the tracts can be told apart, and the
// ground lays it over the land (ground.setOverlay) as it lays the districts: the style's snow and rock let go under
// it and the picture lit as the land is, so the relief still shows. The file and the tracts' picture are fetched
// only when the menu is first opened or a map is chosen; without the file the menu still offers the districts and
// the development maps.
//
// THE MENU, in collapsible groups: None (the land as it is); the data maps by the file's groups, each with its name
// and year; the congressional districts and, beside them, the legislative districts (each set its own colours,
// borders and numbers, and the Filters' switch; one set at a time: with a data map on, the set keeps its borders
// and numbers and the data map is the fill); and, last and folded, Development:
// the map's own fields in colours (ground.js's DEBUG), for whoever is building it. A slider sets how strongly the
// fill is laid over the land.
//
//   makeMaps(app) -> maps
//     app: { data, ground, overlay, legislative, filters, bar, debug(name) } (main.js; filters may come after;
//       overlay and legislative are the two sets of districts, overlay.js). The page holds
//       #mapsBtn, #mapsMenu, #mapsBody, #mapsStrength, #mapsStrengthOut, #mapKey and #credits
//     maps.load() -> a promise of index.json (or null without it), fetched once
//     maps.set(id or null) -> a promise: that data map laid over the land (and any development field taken off), or none
//     maps.field(name or null): a development field shown in place of the land's colours (and any data map taken off)
//     maps.current: the data map on (index.json's entry), or null;   maps.amount: how strongly it is laid on (0..1)
//     maps.valueAt(x, z) -> { map, value, text, tract, geoid, name } or null: the tract at that spot (km) and its
//       value on the map that is on (text: the value as the map writes it, or 'no data')
//     maps.open(on): the menu opened or closed;   maps.show(): the menu and the key brought up to date
//     maps.place(): the key put where the window has room for it (main.js's fit calls it)
//   DEVELOPMENT: each field's plain name and note;   MAPS: every number of the look
import * as THREE from 'three';
import { pngData } from './data.js';
import { X0, X1, Z0, Z1, G } from './proj.js';
import { DEBUG } from './ground.js';

const $ = (id) => document.getElementById(id);
const PHONE = 700;                                     // (px) the site's one breakpoint (ui.js says the same)

export const MAPS = {
  file: './data/maps/',                                // where index.json and the tracts' picture are
  amount: 0.85,                                        // the strength a data map opens at (the slider)
  edge: 0.22,                                          // how much darker a cell on the edge between two tracts is (0: no edges)
  look: { mute: 1, light: 1 },                         // the style's snow and rock let go under a data map, and the map lit as the land is (ground.js's setOverlay)
  gap: 10,                                             // (px) the key keeps this far from the window's edge and from the panel
};

// the development fields: plain names, and a line on what each shows
export const DEVELOPMENT = {
  sdf: ['Distance to shore', 'Greens inland and blues out on the water, to 3 km each way, with a line every km from the shore.'],
  kind: ['Land and water', 'The sea, the lakes and the rivers, as the map tells them apart.'],
  level: ['Water heights', 'The level each water stands at; on land, its nearest water\'s.'],
  depth: ['Water depth', 'How deep the sea and the lakes are, pale in the shallows.'],
  mtn: ['Mountain country', 'How much each place counts as mountains, from its relief.'],
  relief: ['Relief (height range within 5 km)', 'The highest ground less the lowest within 5 km; the darkest at 2,000 m.'],
  shade: ['Baked shadows', 'The hills\' shadows as baked for the time of day.'],
  normal: ['Slope directions', 'Red where the ground faces east, green north, blue where it lies level.'],
  cover: ['Land cover (ESA WorldCover 2021)', 'Forest, crops, towns, scrub, grass, bare ground, snow and wetland, as shares of each cell.'],
  inWA: ['Inside Washington', 'Pale inside the state, grey beyond its line.'],
  roads: ['Distance to highways', 'The highways by rank, and how far the land round them is drawn to their height.'],
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

// a map's way of writing a value, from its format ('$#,###', '#.#%', '#,###'): what comes before the digits and after,
// how many places after the point, and whether thousands are grouped. A bare rate is followed by its unit
const writer = (m) => {
  const f = m.format || ({ $: '$#,###', '%': '#.#%' }[m.unit]) || '#,###.#';
  const a = f.search(/[#0]/), b = f.length - [...f].reverse().join('').search(/[#0]/);
  if (a < 0) return (v) => (v == null ? 'no data' : `${v}`);
  const body = f.slice(a, b), dot = body.indexOf('.'), places = dot < 0 ? 0 : body.length - dot - 1, pre = f.slice(0, a);
  let post = f.slice(b);
  if (!pre && !post && /^per /.test(m.unit || '')) post = ` ${m.unit}`;   // ('per 100,000'; an index is written bare)
  return (v) => (v == null ? 'no data' : `${pre}${v.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: body.includes(',') })}${post}`);
};
// the class a value falls in: the first whose top it is under ('under $70,000': a top is the next class's own; the last takes the rest)
const binOf = (m, v) => m.bins.find((b) => b.to == null || v < b.to) || m.bins[m.bins.length - 1];
// a tract's name from its GEOID: the county's (counties.json) and the tract's number (its last six digits are the number x 100)
const tractName = (geoid, counties) => {
  if (!geoid) return 'Census tract';
  const n = Number(geoid.slice(5)) / 100, county = counties.get(geoid.slice(0, 5));
  return `Census tract ${n}${county ? `, ${county} County` : ''}`;
};

export function makeMaps(app) {
  const { data, ground } = app, sets = [app.overlay, app.legislative].filter(Boolean);
  const onSet = () => sets.find((o) => o.on) || null;   // (the set of districts showing, if one is)
  const btn = $('mapsBtn'), menuEl = $('mapsMenu'), body = $('mapsBody'), key = $('mapKey');
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const counties = new Map(((data.counties && data.counties.counties) || []).map((c) => [c.fips, c.name]));
  const maps = { index: null, current: null, amount: MAPS.amount, load, set, field, valueAt, open, show, place };
  const pictures = new Map();                          // (each data map's picture, made once)
  let tracts = null, tractsLoading = null, loading = null;

  // ── the file, and the tracts' picture ──
  function load() {
    if (loading) return loading;
    loading = fetch(`${MAPS.file}index.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((index) => {
      if (index && !(Array.isArray(index.maps) && index.tracts)) { console.warn('The map\'s data: maps/index.json has no maps or no tracts; going on without the data maps.'); index = null; }
      maps.index = index; build(); credit(); show();
      return index;
    });
    return loading;
  }
  const tractsOf = () => {
    if (tractsLoading) return tractsLoading;
    const t = maps.index.tracts;
    if (t.w !== G.w || t.h !== G.h || t.cell !== G.cell || t.x0 !== X0 || t.z0 !== Z0) console.warn(`The map's data: the tracts' picture is on a ${t.w} x ${t.h} grid from ${t.x0}, ${t.z0}, not the map's; it is laid over the whole map regardless.`);
    tractsLoading = pngData(MAPS.file + t.file).then((p) => {
      const n = p.w * p.h, idx = new Int32Array(n);
      for (let k = 0; k < n; k++) idx[k] = p.data[4 * k + 1] * 256 + p.data[4 * k + 2];   // (index.json: tract index + 1 = G * 256 + B)
      tracts = { w: p.w, h: p.h, idx, cell: t.cell || G.cell, x0: t.x0 ?? X0, z0: t.z0 ?? Z0 };
      return tracts;
    });
    return tractsLoading;
  };

  // a data map's picture: each cell its tract's class colour, no data left clear, the tracts' edges a little darker
  const pictureOf = (m) => {
    if (pictures.has(m.id)) return pictures.get(m.id);
    const { w, h, idx } = tracts, canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d'), img = g.createImageData(w, h), px = img.data;
    const colours = new Map(m.bins.map((b) => [b, hex(b.colour)])), of = new Array(maps.index.tracts.geoids.length + 1).fill(null);
    m.values.forEach((v, t) => { if (v != null && Number.isFinite(v)) of[t + 1] = colours.get(binOf(m, v)); });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, t = idx[k], c = t ? of[t] : null;
      if (!c) continue;
      const edge = (i > 0 && idx[k - 1] !== t) || (i < w - 1 && idx[k + 1] !== t) || (j > 0 && idx[k - w] !== t) || (j < h - 1 && idx[k + w] !== t);
      const s = edge ? 1 - MAPS.edge : 1, o = 4 * k;
      px[o] = c[0] * s; px[o + 1] = c[1] * s; px[o + 2] = c[2] * s; px[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // (not a power of two: so clamped and without smaller copies, as WebGL1 wants; its bytes are the screen's colours, so not tagged as sRGB)
    const texture = new THREE.CanvasTexture(canvas);
    Object.assign(texture, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    texture.needsUpdate = true;
    pictures.set(m.id, texture);
    return texture;
  };

  // ── what lies over the land: a data map, or else the districts (overlay.js), or nothing ──
  const lay = () => {
    if (maps.current) { for (const o of sets) o.set({ under: true }); ground.setOverlay(pictureOf(maps.current), maps.amount, MAPS.look); }
    else { for (const o of sets) o.set({ under: false }); if (!onSet()) ground.setOverlay(null); }
  };
  let asked = null;                                    // (the last map asked for: a slow load does not undo a later choice)
  async function set(id) {
    asked = id || null;
    if (!id) { maps.current = null; lay(); show(); return null; }
    const index = await load(), m = index && index.maps.find((q) => q.id === id);
    if (!m) { console.warn(`The map has no data map called "${id}".`); return null; }
    await tractsOf();
    if (asked !== id) return maps.current;
    if (ground.debug) app.debug(null);
    maps.current = m; lay(); show();
    if (items.maps.get(m)) items.maps.get(m).parentElement.open = true;   // (its group opened, so the menu shows which is on)
    return m;
  }
  function field(name) {
    if (name && maps.current) { maps.current = null; asked = null; lay(); }
    app.debug(name || null); show();
  }
  function valueAt(x, z) {
    if (!maps.current || !tracts) return null;
    const i = Math.floor((x - tracts.x0) / tracts.cell), j = Math.floor((z - tracts.z0) / tracts.cell);
    if (i < 0 || j < 0 || i >= tracts.w || j >= tracts.h) return null;
    const t = tracts.idx[j * tracts.w + i];
    if (!t) return null;
    const m = maps.current, value = m.values[t - 1], geoid = maps.index.tracts.geoids[t - 1], names = maps.index.tracts.names;
    m.write = m.write || writer(m);
    return { map: m, value: value ?? null, text: m.write(value ?? null), tract: t - 1, geoid, name: (names && names[t - 1]) || tractName(geoid, counties) };
  }

  // ── the menu ──
  const item = (html, title, go) => { const b = el('button', 'mitem', html); b.type = 'button'; if (title) b.title = title; b.onclick = go; return b; };
  const group = (name, count, open) => {
    const d = el('details', 'mgroup'); d.open = !!open;
    d.append(el('summary', null, `${esc(name)}${count != null ? ` <em>${count}</em>` : ''}`));
    body.append(d);
    return d;
  };
  const items = { maps: new Map(), fields: new Map(), none: null, districts: null, legislative: null };
  function build() {
    body.textContent = ''; items.maps.clear(); items.fields.clear();
    items.none = item('<b>None</b><small>the land as it is</small>', 'No map over the land', () => { set(null); field(null); });
    body.append(items.none);
    const index = maps.index;
    if (index) {
      const groups = [...(index.groups || []), ...index.maps.map((m) => m.group).filter((g) => !(index.groups || []).includes(g))].filter((g, n, all) => all.indexOf(g) === n);
      for (const name of groups) {
        const mine = index.maps.filter((m) => m.group === name);
        if (!mine.length) continue;
        const d = group(name, mine.length, false);
        for (const m of mine) {
          const b = item(`<b>${esc(m.name)}</b><small>${esc(m.year || '')}</small>`, m.about || m.name, () => set(maps.current === m ? null : m.id));
          d.append(b); items.maps.set(m, b);
        }
      }
    } else body.append(el('p', 'note', loading ? 'The data maps are not here yet.' : 'Loading the data maps&hellip;'));
    // the two sets of districts, each the Filters' own switch (which keeps one set on at a time)
    const flip = (o, id) => () => { if (maps.current) { set(null); app.filters.set(id, true); } else app.filters.set(id, !o.on); };
    if (app.overlay) {
      const d = group('Congressional districts (2022 lines)', null, false);
      items.districts = item('<b>The ten districts</b><small>their colours, borders and numbers</small>', 'The districts in use since 2022', flip(app.overlay, 'districts'));
      d.append(items.districts, el('p', 'note', 'With a data map on, the districts keep their borders and numbers over it.'));
    }
    if (app.legislative) {
      const d = group('Legislative districts (2024 lines)', null, false);
      items.legislative = item('<b>The 49 districts</b><small>each elects a senator and two representatives</small>', 'The legislative districts in force since 2024', flip(app.legislative, 'legislative'));
      d.append(items.legislative, el('p', 'note', 'Point at a district, or tap it, for its people and its members.'));
    }
    const d = group('Development', null, false);
    d.append(el('p', 'note', 'The map\'s own workings, in colours, in place of the land\'s: for whoever is building it.'));
    for (const name of DEBUG) {
      const [words, note] = DEVELOPMENT[name] || [name, ''];
      const b = item(`<b>${esc(words)}</b><small>${esc(note)}</small>`, null, () => field(ground.debug === name ? null : name));
      d.append(b); items.fields.set(name, b);
    }
    show();
  }

  // the data maps' sources, among the credits (About, in the panel)
  function credit() {
    const list = $('credits');
    if (!list || !maps.index) return;
    const sources = [...new Set(maps.index.maps.map((m) => m.source).filter(Boolean))];
    if (maps.index.source) sources.unshift(maps.index.source);
    if (!sources.length) return;
    const li = el('li'); li.append(el('b', null, 'The data maps')); li.append(document.createTextNode(` ${[...new Set(sources)].join('; ')}`));
    list.append(li);
  }

  // ── the key on the map: the classes and what they mean, or the districts and their people ──
  function showKey() {
    const m = maps.current;
    if (m) {
      const nulls = m.values.some((v) => v == null);
      key.innerHTML = `<button type="button" class="kclose" title="Take the map off">&times;</button><b>${esc(m.name)}</b><span class="kyear">${esc(m.year || '')}</span>`
        + `<table>${m.bins.map((b) => `<tr><td><i class="chip" style="background:${esc(b.colour)}"></i></td><td>${esc(b.label)}</td></tr>`).join('')}`
        + `${nulls ? '<tr class="none"><td><i class="chip"></i></td><td>no data</td></tr>' : ''}</table>`
        + `${m.about ? `<p>${esc(m.about)}</p>` : ''}${m.source ? `<p class="src">${esc(m.source)}</p>` : ''}`;
      key.querySelector('.kclose').onclick = () => set(null);
      key.hidden = false;
    } else if (onSet() && onSet().kind === 'congress' && !ground.debug) {
      const ov = onSet();
      key.innerHTML = '<button type="button" class="kclose" title="Take the districts off">&times;</button><b>Congressional districts</b><span class="kyear">2022 lines</span>'
        + `<table>${ov.legend.map((d) => `<tr><td><i class="chip" style="background:${d.colour}"></i></td><td>District ${d.id}</td><td>${d.pop == null ? '' : d.pop.toLocaleString('en-US')}</td></tr>`).join('')}`
        + `${ov.total ? `<tr class="total"><td></td><td>People, 2020</td><td>${ov.total.toLocaleString('en-US')}</td></tr>` : ''}</table>`;
      key.querySelector('.kclose').onclick = () => app.filters.set('districts', false);
      key.hidden = false;
    } else if (onSet() && !ground.debug) {
      // (49 are too many for a row each: a grid of numbers in their colours)
      const ov = onSet();
      key.innerHTML = '<button type="button" class="kclose" title="Take the districts off">&times;</button><b>Legislative districts</b><span class="kyear">2024 lines</span>'
        + `<div class="kgrid">${ov.legend.map((d) => `<span title="Legislative District ${d.id}${d.pop == null ? '' : `: ${d.pop.toLocaleString('en-US')} people in 2020`}"><i class="chip" style="background:${d.colour}"></i>${d.id}</span>`).join('')}</div>`
        + `${ov.total ? `<table><tr class="total"><td></td><td>People, 2020</td><td>${ov.total.toLocaleString('en-US')}</td></tr></table>` : ''}`
        + '<p>Each district elects one state senator and two state representatives. Point at one, or tap it, for its members.</p>';
      key.querySelector('.kclose').onclick = () => app.filters.set('legislative', false);
      key.hidden = false;
    } else if (ground.debug) {
      const [words, note] = DEVELOPMENT[ground.debug] || [ground.debug, ''];
      key.innerHTML = `<button type="button" class="kclose" title="Back to the map">&times;</button><b>${esc(words)}</b><span class="kyear">development</span><p>${esc(note)}</p>`;
      key.querySelector('.kclose').onclick = () => field(null);
      key.hidden = false;
    } else key.hidden = true;
    place();
  }
  function show() {
    const m = maps.current;
    if (items.none) items.none.classList.toggle('on', !m && !ground.debug);
    for (const [q, b] of items.maps) b.classList.toggle('on', q === m);
    for (const [name, b] of items.fields) b.classList.toggle('on', ground.debug === name);
    if (items.districts) items.districts.classList.toggle('on', !!app.overlay.on);
    if (items.legislative) items.legislative.classList.toggle('on', !!app.legislative.on);
    const ov = onSet(), amount = m ? maps.amount : ov ? ov.amount : maps.amount;
    $('mapsStrength').value = amount; $('mapsStrengthOut').textContent = `${Math.round(amount * 100)}%`;
    $('mapsStrengthRow').hidden = !(m || ov);
    showKey();
  }
  $('mapsStrength').oninput = () => {
    const v = +$('mapsStrength').value;
    if (maps.current) { maps.amount = v; lay(); } else for (const o of sets) o.set({ amount: v });
    show();
  };

  // ── opening and closing (the bar keeps one menu open at a time) ──
  function open(on) {
    menuEl.hidden = !on; btn.setAttribute('aria-expanded', String(!!on)); btn.classList.toggle('on', !!on);
    if (on) { load(); if (app.bar) app.bar.opened('maps'); }
  }
  btn.onclick = () => open(menuEl.hidden);
  $('mapsClose').onclick = () => open(false);
  if (app.bar) app.bar.add('maps', { btn, panel: menuEl, set: open });

  // the key at the bottom left, clear of the panel's sheet on a phone
  function place() {
    if (key.hidden) return;
    const sheet = $('panel'), r = sheet ? sheet.getBoundingClientRect() : null;
    key.style.bottom = `${innerWidth <= PHONE && r ? Math.max(MAPS.gap, innerHeight - r.top + MAPS.gap) : MAPS.gap + 2}px`;
  }

  build(); open(false);
  return maps;
}
