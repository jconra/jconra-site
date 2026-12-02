// THE BAR: the row of buttons along the top of the page (Stories, Maps, Filters, Views, and the way back to
// jconra.com), each opening its own menu under it. One menu is open at a time: opening one closes the others, and
// Escape or a click anywhere outside the open menu and its button closes it. On a desktop a menu opens under its own
// button; on a phone (the site's 700 px) every menu opens as a sheet across the top, under the bar, reaching no
// further than about the middle of the window, so the map is still seen below it. The bar scrolls sideways on a
// window too narrow for it.
//
// The Views menu is made here: the named places to look from (main.js's VIEWS that have a name), each flying the
// camera there, and a line on how to move the map. The other menus are their own modules' (stories.js, maps.js,
// filters.js), which hand the bar their button, their menu and their way of opening it, and tell the bar when they
// open. The keys M and V open and close the Maps and the Views (F is the Filters', filters.js).
//
//   makeBar(app) -> bar
//     app: { views, fly(name) } (main.js). The page holds #bar, #viewsBtn, #viewsMenu, #viewsList and #viewsClose
//     bar.add(name, { btn, panel, set(on) }): a menu the bar looks after
//     bar.opened(name): said by a menu as it opens: the others are closed and it is put under its button
//     bar.toggle(name): that menu opened, or closed if it is open;   bar.close(): whichever is open closed
//     bar.which() -> the name of the open menu, or null
const $ = (id) => document.getElementById(id);
const PHONE = 700;                                     // (px) the site's one breakpoint (ui.js says the same)
const BAR = { edge: 12 };                              // (px) a menu keeps this far inside the window

export function makeBar(app) {
  const menus = new Map();
  const bar = { add, opened, toggle, close, which };

  function add(name, menu) { menus.set(name, menu); }
  function which() { for (const [name, m] of menus) if (!m.panel.hidden) return name; return null; }
  // under its button on a desktop, kept inside the window; across the top on a phone (the page's CSS)
  const place = (m) => {
    if (innerWidth <= PHONE) { m.panel.style.left = ''; return; }
    const left = m.btn.getBoundingClientRect().left;
    m.panel.style.left = `${Math.round(Math.max(BAR.edge, Math.min(left, innerWidth - m.panel.offsetWidth - BAR.edge)))}px`;
  };
  function opened(name) {
    for (const [other, m] of menus) if (other !== name && !m.panel.hidden) m.set(false);
    const m = menus.get(name);
    if (m) place(m);
  }
  function toggle(name) { const m = menus.get(name); if (m && !m.btn.hidden) m.set(m.panel.hidden); }
  function close() { const name = which(); if (name) menus.get(name).set(false); }

  // a press anywhere but the open menu and its own button closes it (taken early, before the map or a pin has it)
  addEventListener('pointerdown', (e) => {
    const name = which();
    if (!name) return;
    const m = menus.get(name);
    if (!m.panel.contains(e.target) && !m.btn.contains(e.target)) m.set(false);
  }, true);
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'm' || e.key === 'M') toggle('maps');
    else if (e.key === 'v' || e.key === 'V') toggle('views');
  });
  addEventListener('resize', () => { const name = which(); if (name) place(menus.get(name)); });

  // ── the Views ──
  const btn = $('viewsBtn'), panel = $('viewsMenu');
  for (const [name, v] of Object.entries(app.views)) {
    if (!v.name) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mitem'; b.textContent = v.name; b.title = `Fly to ${v.name}`;
    b.onclick = () => { app.fly(name); if (innerWidth <= PHONE) views(false); };
    $('viewsList').append(b);
  }
  function views(on) {
    panel.hidden = !on; btn.setAttribute('aria-expanded', String(!!on)); btn.classList.toggle('on', !!on);
    if (on) opened('views');
  }
  btn.onclick = () => views(panel.hidden);
  $('viewsClose').onclick = () => views(false);
  add('views', { btn, panel, set: views });
  views(false);
  return bar;
}
