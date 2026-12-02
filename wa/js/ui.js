// THE PANEL: the map's settings, in the site's own panel (the Terrain Lab's: sections that fold, rows and switches
// in the accent green), at the top right, folded to its title until it is shown. Every control only asks the app to
// do the thing, and show() then marks what is on.
//
//   Light       the time of day. While the slider is dragged the sun moves but the land's shade is not baked again:
//               that waits for letting go (sky.js)
//   Quality     the site's own choice of tier (/src/quality.js): automatic, potato, normal, gaming; a change is
//               remembered for the whole site and the page loads again with it
//   About       what the map is, what a town's house stands for, the sources of the data files it has loaded (the
//               data maps add theirs once loaded: maps.js), and who made it
// The rest is in the bar along the top (bar.js): the stories, the maps, the filters and the views. The range style is
// the Filters' 'Storybook peaks' switch, which asks choose(id) here.
// On a phone (700 px wide or less) the panel is a sheet along the bottom.
//
//   makeUI(app) -> { show(), covers(), choose(id) }
//     app: { styles, style, quality, tier, data, sky, towns, setStyle(id), fit() } (main.js). The page holds the
//       elements named below
//     show(): the panel brought up to date with the app
//     covers() -> { right, bottom }: how much of the window the open panel covers (CSS px), along the right edge or
//       along the bottom (0 and 0 when it is folded): the camera keeps its picture in the rest (main.js, fit)
//     choose(id): a range style put on (about a second's work, so a frame is drawn first), and kept in the address
//       (?style=id; none for the first style); a style asked for while another is being made follows it
import { saveTier } from '../../src/quality.js';

const $ = (id) => document.getElementById(id);
const PHONE = 700;                                     // (px) at this width or less the panel is a sheet along the bottom (the site's one breakpoint)
// what each data file is, in the credits
const CREDITS = [['land', "Washington's shape and its neighbours"], ['districts', 'The congressional districts'], ['counties', 'The counties'], ['places', 'Towns and people'],
  ['roads', 'Highways'], ['water', 'Lakes, rivers and the sea'], ['landmarks', 'Peaks, passes and landmarks']];

export function makeUI(app) {
  const { styles, sky } = app;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ── the range style ──
  let busy = false, next = null;
  // (a frame is drawn before the second of work that makes the land again)
  function choose(id) {
    if (busy) { next = id; return; }
    if (app.style && app.style.info.id === id) return;
    busy = true;
    requestAnimationFrame(() => setTimeout(() => {
      app.setStyle(id).then(() => remember(id), (e) => { console.error(e); }).finally(() => {
        busy = false; show();
        if (next) { const then = next; next = null; choose(then); }
      });
    }));
  }
  // the style kept in the address, and everything else there left as it was written (?probe, ?q, ?gl1)
  const remember = (id) => {
    const rest = location.search.slice(1).split('&').filter((p) => p && !p.startsWith('style='));
    if (id !== styles[0].info.id) rest.push(`style=${encodeURIComponent(id)}`);
    try { history.replaceState(null, '', `${location.pathname}${rest.length ? `?${rest.join('&')}` : ''}${location.hash}`); } catch (e) { /* no history */ }
  };

  // ── Light ──
  $('hour').oninput = () => { sky.setHour(+$('hour').value, { bake: false }); show(); };
  $('hour').onchange = () => { sky.setHour(+$('hour').value); show(); };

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
  if (app.towns) $('townsNote').textContent = app.towns.note;            // (what a house stands for)
  const sources = CREDITS.filter(([k]) => app.data[k] && app.data[k].source).map(([k, what]) => [what, app.data[k].source]);
  if (app.data.rasters && app.data.rasters.info && app.data.rasters.info.source) sources.push(['Heights and land cover', app.data.rasters.info.source]);
  for (const [what, source] of sources) { const li = el('li'); li.append(el('b', null, what), document.createTextNode(` ${source}`)); $('credits').appendChild(li); }

  // ── the panel itself: folded to its title until it is shown ──
  const fold = (min) => { $('panel').classList.toggle('min', min); $('min').textContent = min ? 'show' : 'hide'; $('min').setAttribute('aria-expanded', String(!min)); app.fit(); };
  $('min').onclick = () => fold(!$('panel').classList.contains('min'));
  fold(true);

  function show() {
    const h = sky.hour, m = Math.round(h * 60) % 1440;
    $('hour').value = h; $('hourOut').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  function covers() {
    const p = $('panel');
    if (!p || p.classList.contains('min')) return { right: 0, bottom: 0 };
    const r = p.getBoundingClientRect();
    return innerWidth <= PHONE ? { right: 0, bottom: Math.max(0, innerHeight - r.top) } : { right: Math.max(0, innerWidth - r.left), bottom: 0 };
  }
  return { show, covers, choose };
}
