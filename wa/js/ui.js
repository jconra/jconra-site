// THE PANEL: the map's settings, in the site's own panel (the Terrain Lab's: sections that fold, rows, switches and
// buttons in the accent green). Every control only asks the app to do the thing, and show() then marks what is on, so
// a style picked by a key, or by the probe, shows in the panel the same as one picked here.
//
//   Mountains   the range styles (ranges/index.js), each with its name and blurb, the one that is on marked; keys 1
//               to 9 pick them too. While the land is made again (about a second) a note says so. The address keeps
//               the style (?style=id), so a link opens on it
//   Layers      the congressional districts (with how strongly they are coloured, and a legend of their numbers,
//               colours and people), the highways, the names, the trees, the clouds' shadows
//   Light       the time of day. While the slider is dragged the sun moves but the land's shade is not baked again:
//               that waits for letting go (sky.js)
//   Views       the named places to look from (main.js's VIEWS that have a name), flown to
//   Quality     the site's own choice of tier (/src/quality.js): automatic, potato, normal, gaming; a change is
//               remembered for the whole site and the page loads again with it
//   About       what the map is, and the sources of the data files it has loaded
//   Checking    one of the map's own fields shown in colours (ground.js's DEBUG), for whoever is building it
// On a phone (700 px wide or less) the panel is a sheet along the bottom and opens folded, so the map is seen first.
//
//   makeUI(app) -> { show(), covers(), choose(id) }
//     app: { styles, style, views, quality, tier, data, ground, sky, overlay, lines, labels, setStyle(id), fly(name),
//       fit(), debug(name) } (main.js). The page holds the elements named below
//     show(): the panel brought up to date with the app
//     covers() -> { right, bottom }: how much of the window the open panel covers (CSS px), along the right edge or
//       along the bottom (0 and 0 when it is folded): the camera keeps its picture in the rest (main.js, fit)
//     choose(id): a range style put on with the 'working' note, and kept in the address
import { DEBUG } from './ground.js';
import { saveTier } from '../../src/quality.js';

const $ = (id) => document.getElementById(id);
const PHONE = 700;                                     // (px) at this width or less the panel is a sheet along the bottom (the site's one breakpoint)
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
// what each data file is, in the credits
const CREDITS = [['land', "Washington's shape and its neighbours"], ['districts', 'The congressional districts'], ['counties', 'The counties'], ['places', 'Towns and people'],
  ['roads', 'Highways'], ['water', 'Lakes, rivers and the sea'], ['landmarks', 'Peaks, passes and landmarks']];

export function makeUI(app) {
  const { styles, views, ground, sky } = app;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (text, title, go) => { const b = el('button', null, text); b.type = 'button'; if (title) b.title = title; b.onclick = go; return b; };

  // ── Mountains ──
  const looks = styles.length - 1;                     // (the first is the land as it stands, to compare the others with)
  $('stylesNote').textContent = `${NUMBER[looks] ? NUMBER[looks][0].toUpperCase() + NUMBER[looks].slice(1) : looks} looks for the Cascades to choose between, and the first, the land as it truly stands, to compare them with. The Olympics and the other ranges follow suit. Keys 1 to ${Math.min(9, styles.length)} choose.`;
  styles.forEach((s, n) => {
    const b = button('', null, () => choose(s.info.id));
    b.append(el('b', null, `${n < 9 ? `${n + 1} · ` : ''}${s.info.name}`), el('small', null, s.info.blurb));
    $('styles').appendChild(b);
  });
  let busy = false;
  // (the note is put up, and a frame drawn with it, before the second of work that makes the land again)
  function choose(id) {
    if (busy || (app.style && app.style.info.id === id)) return;
    busy = true; $('working').hidden = false;
    requestAnimationFrame(() => setTimeout(() => {
      app.setStyle(id).then(() => remember(id), (e) => { console.error(e); }).finally(() => { busy = false; $('working').hidden = true; show(); });
    }));
  }
  // the style kept in the address, and everything else there left as it was written (?probe, ?q, ?gl1)
  const remember = (id) => {
    const rest = location.search.slice(1).split('&').filter((p) => p && !p.startsWith('style='));
    if (id !== styles[0].info.id) rest.push(`style=${encodeURIComponent(id)}`);
    try { history.replaceState(null, '', `${location.pathname}${rest.length ? `?${rest.join('&')}` : ''}${location.hash}`); } catch (e) { /* no history */ }
  };

  // ── Layers ──
  const ov = app.overlay;
  if (ov) {
    $('lStrength').value = ov.amount;
    for (const d of ov.legend) {
      const row = el('tr'), chip = el('i', 'chip');
      chip.style.background = d.colour;
      const n = el('td'); n.append(chip, document.createTextNode(` ${d.id}`));
      row.append(n, el('td', null, d.pop == null ? '' : d.pop.toLocaleString('en-US')));
      $('legend').appendChild(row);
    }
    if (ov.total) { const row = el('tr', 'total'); row.append(el('td', null, 'Together'), el('td', null, ov.total.toLocaleString('en-US'))); $('legend').appendChild(row); }
  } else $('lDistricts').disabled = true;
  $('lDistricts').onchange = () => { const on = $('lDistricts').checked; if (ov) ov.set({ on }); app.lines.setDistricts(on); app.labels.setDistricts(on); show(); };
  $('lStrength').oninput = () => { if (ov) ov.set({ amount: +$('lStrength').value }); show(); };
  $('lRoads').onchange = () => { app.lines.setRoads($('lRoads').checked); show(); };
  $('lNames').onchange = () => { app.labels.setOn($('lNames').checked); show(); };
  $('lTrees').onchange = () => { app.trees.setOn($('lTrees').checked); show(); };
  $('lGrass').onchange = () => { app.grass.setOn($('lGrass').checked); show(); };
  if (app.towns) $('townsNote').textContent = app.towns.note;            // (what a house stands for)
  $('lTowns').onchange = () => { app.towns.setOn($('lTowns').checked); show(); };
  $('lClouds').onchange = () => { ground.setClouds($('lClouds').checked ? 1 : 0); show(); };
  $('lCut').onchange = () => {                                         // (the map cut at the state's line, and the address says so: ?cut)
    app.cut.set($('lCut').checked);
    const rest = location.search.slice(1).split('&').filter((p) => p && p !== 'cut' && !p.startsWith('cut='));
    if (app.cut.on) rest.push('cut');
    try { history.replaceState(null, '', `${location.pathname}${rest.length ? `?${rest.join('&')}` : ''}${location.hash}`); } catch (e) { /* no history */ }
    show();
  };

  // ── Light ──
  $('hour').oninput = () => { sky.setHour(+$('hour').value, { bake: false }); show(); };
  $('hour').onchange = () => { sky.setHour(+$('hour').value); show(); };

  // ── Views ──
  for (const [name, v] of Object.entries(views)) if (v.name) $('views').appendChild(button(v.name, `Fly to ${v.name}`, () => app.fly(name)));

  // ── Quality ── (automatic forgets the choice; any other is remembered for the whole site; the page then loads again
  // without a ?q= of its own, which would overrule the choice)
  const q = app.quality;
  $('qTier').value = q.source === 'detected' ? 'auto' : q.tier;
  $('qWhy').textContent = `Drawing at ${app.tier}: ${q.source === 'forced' ? 'set in the address (?q=)' : q.why}.`;
  $('qTier').onchange = () => {
    saveTier($('qTier').value === 'auto' ? null : $('qTier').value);
    const u = new URL(location.href); u.searchParams.delete('q'); location.replace(u);
  };

  // ── About ── (the credits come from the files the map has actually loaded)
  const sources = CREDITS.filter(([k]) => app.data[k] && app.data[k].source).map(([k, what]) => [what, app.data[k].source]);
  if (app.data.rasters && app.data.rasters.info && app.data.rasters.info.source) sources.push(['Heights and land cover', app.data.rasters.info.source]);
  for (const [what, source] of sources) { const li = el('li'); li.append(el('b', null, what), document.createTextNode(` ${source}`)); $('credits').appendChild(li); }

  // ── Checking ──
  $('debug').add(new Option('the map', ''));
  for (const name of DEBUG) $('debug').add(new Option(name, name));
  $('debug').addEventListener('change', (e) => app.debug(e.target.value || null));

  // ── the panel itself ──
  const fold = (min) => { $('panel').classList.toggle('min', min); $('min').textContent = min ? 'show' : 'hide'; app.fit(); };
  $('min').onclick = () => fold(!$('panel').classList.contains('min'));
  if (innerWidth <= PHONE) fold(true);

  // keys 1 to 9 (left alone while something is being typed or chosen, when the key is half of a shortcut, and while it is held down)
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    const style = styles[+e.key - 1];
    if (style) choose(style.info.id);
  });

  function show() {
    [...$('styles').children].forEach((b, n) => b.classList.toggle('on', styles[n] === app.style));
    $('lDistricts').checked = !!(ov && ov.on); $('districtsMore').hidden = !(ov && ov.on);
    if (ov) $('lStrengthOut').textContent = `${Math.round(ov.amount * 100)}%`;
    $('lRoads').checked = app.lines.roads; $('lNames').checked = app.labels.on; $('lClouds').checked = ground.clouds > 0; $('lCut').checked = app.cut.on;
    if (app.trees) $('lTrees').checked = app.trees.on;
    if (app.grass) $('lGrass').checked = app.grass.on;
    if (app.towns) { $('lTowns').checked = app.towns.on; $('townsNote').hidden = !app.towns.on; }
    const h = sky.hour, m = Math.round(h * 60) % 1440;
    $('hour').value = h; $('hourOut').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    $('debug').value = ground.debug || '';
  }
  function covers() {
    const p = $('panel');
    if (!p || p.classList.contains('min')) return { right: 0, bottom: 0 };
    const r = p.getBoundingClientRect();
    return innerWidth <= PHONE ? { right: 0, bottom: Math.max(0, innerHeight - r.top) } : { right: Math.max(0, innerWidth - r.left), bottom: 0 };
  }
  return { show, covers, choose };
}
