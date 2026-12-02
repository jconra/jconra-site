// THE FILTERS: a button on the map that opens a panel of switches, one for every kind of thing the map can show, in
// groups (the stories' pins, places' names, the mountains', the waters', the highways, the borders and districts, what stands on the
// land, the landmarks), each group with a way to show all of it or hide all of it. Out of the box little is written on the map: the
// big cities and the capital, the volcanoes (with Mount Olympus) without their heights, the ocean, the Strait and the
// Sound, the Columbia and the Snake; the rest is a switch away, and every place is told of by pointing at it anyway
// (hover.js). Jacob: "it would be better if there is less written on the map, but things like city names would be
// available on hover".
//
// REMEMBERED. The switches are kept for the visitor in the browser (localStorage, when it can be had: without it the
// page starts from the defaults every time), and the cut at the state's line is also kept in the address (?cut), so a
// link opens cut. The address wins over what was remembered.
//
// WHERE. On a desktop the button sits in the map's bottom left corner and the panel opens over the map above it; on a
// phone (the site's 700 px) the button sits at the left just above the settings sheet, and the panel opens as a sheet
// along the bottom. The key F opens and closes it, Escape closes it.
//
//   makeFilters(app) -> filters
//     app: { labels, lines, overlay, trees, grass, towns, landmarks, stories, ground, cut, ui } (main.js). The page holds #filtersBtn, #filters
//       and #filtersBody
//     filters.on: { [switch id]: true | false } as they stand;   FILTERS: the groups and their switches, with the defaults
//     filters.set(id, on): one switch turned (and remembered);   filters.setGroup(groupId, on): all of a group's
//     filters.reset(): every switch back to its default;   filters.apply(): every switch handed to the map again (main.js
//       does this once the map is made, after the address has had its say)
//     filters.open(on): the panel opened or closed;   filters.place(): the button put where the window has room for it
//       (main.js's fit calls it)
const $ = (id) => document.getElementById(id);
const PHONE = 700;                                     // (px) the site's one breakpoint (ui.js says the same)
const KEY = 'jconra.wa.filters';                       // where the switches are remembered (localStorage)

// every switch: [id, words, on by default, a note under it (or none)]
export const FILTERS = [
  { id: 'stories', name: 'Stories', items: [
    ['stories', "The stories' pins", true, 'demonstration stories for now'],
  ] },
  { id: 'places', name: "Places' names", items: [
    ['cities', 'The big cities and the capital', true, 'Seattle, Spokane, Tacoma, Vancouver, Bellevue; Olympia'],
    ['centres', "Other cities, and each region's centre", false, 'Yakima, Bellingham, Wenatchee, the Tri-Cities ...'],
    ['towns', 'Towns', false, 'from 2,000 people, as they come into view'],
    ['small', 'Small places', false],
    ['beyond', 'Towns and lakes over the border', false],
  ] },
  { id: 'mountains', name: "Mountains' names", items: [
    ['volcanoes', 'The volcanoes and Mount Olympus', true],
    ['peaks', 'Other peaks', false],
    ['peakHeights', "Peaks' heights", false],
    ['passes', 'Highway passes', false],
    ['passHeights', "Passes' heights", false],
  ] },
  { id: 'waters', name: "Waters' names", items: [
    ['seas', 'The ocean, the Strait and the Sound', true],
    ['bays', 'Bays, inlets and the other straits', false],
    ['lakes', 'Lakes', false],
    ['bigRivers', 'The Columbia and the Snake', true],
    ['rivers', 'Other rivers', false],
  ] },
  { id: 'roads', name: 'Highways', items: [
    ['interstate', 'Interstates', true],
    ['us', 'US routes', true],
    ['state', 'State routes', true, 'as the camera comes down'],
  ] },
  { id: 'lines', name: 'Borders and districts', items: [
    ['districts', 'Congressional districts', false],
    ['districtNumbers', "The districts' numbers", true, 'with the districts'],
    ['border', "Washington's border", true],
    ['legal', 'Its legal line over the water', true],
  ] },
  { id: 'land', name: 'On the land', items: [
    ['trees', 'Trees', true],
    ['grass', 'Grass', true],
    ['buildings', "Towns' buildings", true],
    ['clouds', "Clouds' shadows", true],
    ['neighbours', 'The land beyond Washington', true, 'off: the map cut at the state line'],
  ] },
  { id: 'landmarks', name: 'Landmarks', items: [
    ['dams', 'Dams', true],
    ['orcas', 'Orcas', true, 'in the Sound and the straits'],
    ['ferries', 'Ferries', true],
    ['farms', 'Barns and wind turbines', true],
  ] },
];
const NAME_SORTS = ['cities', 'centres', 'towns', 'small', 'beyond', 'volcanoes', 'peaks', 'peakHeights', 'passes', 'passHeights', 'seas', 'bays', 'lakes', 'bigRivers', 'rivers', 'districtNumbers'];
const DEFAULTS = Object.fromEntries(FILTERS.flatMap((g) => g.items.map(([id, , on]) => [id, on])));

// what was remembered, if anything (only switches the page knows, and only true or false)
const recall = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || '{}');
    return Object.fromEntries(Object.entries(kept).filter(([id, on]) => id in DEFAULTS && typeof on === 'boolean'));
  } catch (e) { return {}; }
};
const keep = (on) => { try { localStorage.setItem(KEY, JSON.stringify(on)); } catch (e) { /* no storage: the switches last the visit */ } };

export function makeFilters(app) {
  const on = { ...DEFAULTS, ...recall() };
  if (new URLSearchParams(location.search).has('cut')) on.neighbours = false;
  const filters = { on, set, setGroup, reset, apply, open, place };
  const btn = $('filtersBtn'), panel = $('filters'), body = $('filtersBody');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ── the panel ──
  const boxes = {};
  for (const g of FILTERS) {
    const sec = el('section', 'fgroup'), head = el('div', 'fhead');
    const all = el('button', null, 'all'), none = el('button', null, 'none');
    all.type = none.type = 'button'; all.title = `Show all: ${g.name.toLowerCase()}`; none.title = `Hide all: ${g.name.toLowerCase()}`;
    all.onclick = () => setGroup(g.id, true); none.onclick = () => setGroup(g.id, false);
    head.append(el('h2', null, g.name), all, none); sec.append(head);
    for (const [id, words, , note] of g.items) {
      const label = el('label', 'check'), box = el('input');
      box.type = 'checkbox'; box.id = `f-${id}`; box.onchange = () => set(id, box.checked);
      label.htmlFor = box.id; label.append(box, document.createTextNode(` ${words}`));
      if (note) label.append(el('small', null, note));
      sec.append(label); boxes[id] = box;
    }
    body.append(sec);
  }
  const foot = el('div', 'btns'), back = el('button', null, 'Back to the defaults');
  back.type = 'button'; back.onclick = reset; foot.append(back); body.append(foot);

  // ── each switch handed to the map ──
  function hand(id) {
    const v = on[id];
    if (NAME_SORTS.includes(id)) { app.labels.setAllow({ [id]: v }); return; }
    switch (id) {
      case 'interstate': case 'us': case 'state': app.lines.setRoadKinds({ [id]: v }); break;
      case 'districts': if (app.overlay) app.overlay.set({ on: v }); app.lines.setDistricts(v); app.labels.setDistricts(v); break;
      case 'border': app.lines.setBorder(v); break;
      case 'legal': app.lines.setLegal(v); break;
      case 'stories': if (app.stories) app.stories.setOn(v); break;
      case 'trees': if (app.trees) app.trees.setOn(v); break;
      case 'grass': if (app.grass) app.grass.setOn(v); break;
      case 'buildings': if (app.towns) app.towns.setOn(v); break;
      case 'dams': case 'orcas': case 'ferries': case 'farms': if (app.landmarks) app.landmarks.setOn(id, v); break;
      case 'clouds': app.ground.setClouds(v ? 1 : 0); break;
      case 'neighbours': if (app.cut.on !== !v) app.cut.set(!v); address(); break;
      default: break;
    }
  }
  // the cut kept in the address (?cut), everything else there left as it was written (?probe, ?q, ?style)
  const address = () => {
    const rest = location.search.slice(1).split('&').filter((p) => p && p !== 'cut' && !p.startsWith('cut='));
    if (app.cut.on) rest.push('cut');
    const search = rest.length ? `?${rest.join('&')}` : '';
    if (search !== location.search) try { history.replaceState(null, '', `${location.pathname}${search}${location.hash}`); } catch (e) { /* no history */ }
  };
  const show = () => {
    for (const [id, box] of Object.entries(boxes)) box.checked = on[id];
    if (app.ui) app.ui.show();
  };

  function set(id, v) {
    if (!(id in DEFAULTS)) throw new Error(`The map has no filter called "${id}".`);
    on[id] = !!v; hand(id); keep(on); show();
  }
  function setGroup(groupId, v) {
    const g = FILTERS.find((f) => f.id === groupId);
    if (!g) throw new Error(`The map has no group of filters called "${groupId}".`);
    for (const [id] of g.items) { on[id] = !!v; hand(id); }
    keep(on); show();
  }
  function reset() {
    Object.assign(on, DEFAULTS);
    try { localStorage.removeItem(KEY); } catch (e) { /* no storage */ }
    apply();
  }
  function apply() { for (const id of Object.keys(DEFAULTS)) hand(id); show(); }

  // ── opening and closing, and where the button goes ──
  function open(v) {
    panel.hidden = !v; btn.setAttribute('aria-expanded', String(!!v));
    btn.classList.toggle('on', !!v);
    app.labels.setAllow({});                           // (the names are gone through again: none is left under the panel)
  }
  btn.onclick = () => open(panel.hidden);
  $('filtersClose').onclick = () => open(false);
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    if (e.key === 'f' || e.key === 'F') open(panel.hidden);
    else if (e.key === 'Escape' && !panel.hidden) open(false);
  });
  // (on a phone, just above the settings sheet, however far it is open)
  function place() {
    if (innerWidth > PHONE) { btn.style.bottom = ''; return; }
    const sheet = $('panel'), top = sheet ? sheet.getBoundingClientRect().top : innerHeight;
    btn.style.bottom = `${Math.max(12, innerHeight - top + 10)}px`;
  }
  open(false); place();
  return filters;
}
