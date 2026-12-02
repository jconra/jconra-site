// THE PANEL: the map's settings, in the site's own panel (the Terrain Lab's: sections that fold, rows and switches
// in the accent green), at the top right, folded to its title until it is shown. Every control only asks the app to
// do the thing, and show() then marks what is on.
//
//   Light       the time of day. While the slider is dragged the sun moves but the land's shade is not baked again:
//               that waits for letting go (sky.js)
//   Land        Relief: how tall the land is drawn, from flat-ish to tall (proj.js's RELIEF). While the slider is dragged only
//               its number moves: letting go makes the land again (a second or two, 'working...' meanwhile). It is
//               remembered for the visitor (localStorage) and kept in the address (?relief=80, in per cent), which
//               wins over what was remembered
//   Quality     the site's own choice of tier (/src/quality.js): automatic, potato, normal, gaming; a change is
//               remembered for the whole site and the page loads again with it
//   About       what the map is, what a town's house stands for, the sources of the data files it has loaded (the
//               data maps add theirs once loaded: maps.js), and who made it
// The rest is in the bar along the top (bar.js): the stories, the maps, the filters and the views. The range style is
// the Filters' 'Storybook peaks' switch, which asks choose(id) here.
// On a phone (700 px wide or less) the panel is a sheet along the bottom.
//
//   makeUI(app) -> { show(), covers(), choose(id), relieve(tall) }
//     app: { styles, style, quality, tier, data, sky, towns, setStyle(id), setRelief(tall), fit() } (main.js). The page
//       holds the elements named below
//     show(): the panel brought up to date with the app
//     covers() -> { right, bottom }: how much of the window the open panel covers (CSS px), along the right edge or
//       along the bottom (0 and 0 when it is folded): the camera keeps its picture in the rest (main.js, fit)
//     choose(id): a range style put on (about a second's work, so a frame is drawn first), and kept in the address
//       (?style=id; none for the first style); a style asked for while another is being made follows it
//     relieve(tall): the land made again at that relief (1 is 100%), remembered; asked for while the land is being
//       made, it follows
//   firstRelief() -> the relief the map opens at: the address's, else the visitor's last, else proj.js's own (RELIEF.tall)
import { saveTier } from '../../src/quality.js';
import { RELIEF, tall } from './proj.js';

const $ = (id) => document.getElementById(id);
const RELIEF_KEY = 'jconra.wa.relief';                // where the relief is remembered (localStorage)
const PHONE = 700;                                     // (px) at this width or less the panel is a sheet along the bottom (the site's one breakpoint)
// what each data file is, in the credits
const CREDITS = [['land', "Washington's shape and its neighbours"], ['districts', 'The congressional districts'], ['legislative', 'The legislative districts'],
  ['legislators', 'The legislators'], ['counties', 'The counties'], ['places', 'Towns and people'],
  ['roads', 'Highways'], ['water', 'Lakes, rivers and the sea'], ['landmarks', 'Peaks, passes and landmarks']];

// (a share, from ?relief=N per cent or what was kept; nothing that is not a number within RELIEF.range)
const reliefOf = (text) => { const v = parseFloat(text) / 100; return v >= RELIEF.range[0] && v <= RELIEF.range[1] ? v : null; };
export const firstRelief = () => {
  const asked = reliefOf(new URLSearchParams(location.search).get('relief'));
  if (asked != null) return asked;
  try { return reliefOf(localStorage.getItem(RELIEF_KEY)) ?? RELIEF.tall; } catch (e) { return RELIEF.tall; }
};

export function makeUI(app) {
  const { styles, sky } = app;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ── the range style, and the relief: each makes the land again, one at a time ──
  let busy = false, next = null, nextTall = null;
  // (a frame is drawn before the second of work that makes the land again; whatever was asked meanwhile follows)
  const work = (job, done) => {
    busy = true; show();
    requestAnimationFrame(() => setTimeout(() => {
      job().then(done, (e) => { console.error(e); }).finally(() => {
        busy = false; show();
        if (next) { const then = next; next = null; choose(then); } else if (nextTall != null) { const then = nextTall; nextTall = null; relieve(then); }
      });
    }));
  };
  function choose(id) {
    if (busy) { next = id; return; }
    if (app.style && app.style.info.id === id) return;
    work(() => app.setStyle(id), () => keepIn('style', id !== styles[0].info.id ? encodeURIComponent(id) : null));
  }
  function relieve(t) {
    if (busy) { nextTall = t; return; }
    if (Math.abs(t - tall()) < 1e-6) return;
    work(() => app.setRelief(t), () => {
      const pc = Math.round(100 * tall());
      try { localStorage.setItem(RELIEF_KEY, String(pc)); } catch (e) { /* no storage: the relief lasts the visit */ }
      keepIn('relief', Math.abs(tall() - RELIEF.tall) < 1e-6 ? null : pc);
    });
  }
  // one setting kept in the address (none: taken out), and everything else there left as it was written (?probe, ?q, ?gl1)
  const keepIn = (key, value) => {
    const rest = location.search.slice(1).split('&').filter((p) => p && !p.startsWith(`${key}=`));
    if (value != null) rest.push(`${key}=${value}`);
    try { history.replaceState(null, '', `${location.pathname}${rest.length ? `?${rest.join('&')}` : ''}${location.hash}`); } catch (e) { /* no history */ }
  };

  // ── Light ──
  $('hour').oninput = () => { sky.setHour(+$('hour').value, { bake: false }); show(); };
  $('hour').onchange = () => { sky.setHour(+$('hour').value); show(); };

  // ── Relief ──
  $('relief').min = Math.round(100 * RELIEF.range[0]); $('relief').max = Math.round(100 * RELIEF.range[1]);
  $('relief').oninput = () => { $('reliefOut').textContent = `${$('relief').value}%`; };
  $('relief').onchange = () => relieve(+$('relief').value / 100);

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
  const filled = (k) => k !== 'legislators' || (Array.isArray(app.data[k].members) && app.data[k].members.length > 0);   // (the legislators only once the file names some)
  const sources = CREDITS.filter(([k]) => app.data[k] && app.data[k].source && filled(k)).map(([k, what]) => [what, app.data[k].source]);
  if (app.data.rasters && app.data.rasters.info && app.data.rasters.info.source) sources.push(['Heights and land cover', app.data.rasters.info.source]);
  for (const [what, source] of sources) { const li = el('li'); li.append(el('b', null, what), document.createTextNode(` ${source}`)); $('credits').appendChild(li); }

  // ── the panel itself: folded to its title until it is shown ──
  const fold = (min) => { $('panel').classList.toggle('min', min); $('min').textContent = min ? 'show' : 'hide'; $('min').setAttribute('aria-expanded', String(!min)); app.fit(); };
  $('min').onclick = () => fold(!$('panel').classList.contains('min'));
  fold(true);

  function show() {
    const h = sky.hour, m = Math.round(h * 60) % 1440;
    $('hour').value = h; $('hourOut').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (busy) $('reliefOut').textContent = 'working...';
    else { $('relief').value = Math.round(100 * tall()); $('reliefOut').textContent = `${Math.round(100 * tall())}%`; }
  }
  function covers() {
    const p = $('panel');
    if (!p || p.classList.contains('min')) return { right: 0, bottom: 0 };
    const r = p.getBoundingClientRect();
    return innerWidth <= PHONE ? { right: 0, bottom: Math.max(0, innerHeight - r.top) } : { right: Math.max(0, innerWidth - r.left), bottom: 0 };
  }
  return { show, covers, choose, relieve };
}
