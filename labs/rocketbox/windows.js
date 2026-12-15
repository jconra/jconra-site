// THE ECOSYSTEM LAB'S MENUS (a copy of the Erosion Lab's windows.js, so this lab needs nothing from it; the one change:
// a window can ask for its own width with `w` on its item, for the charts), on the Crew Lab's design (the game's maker, 2026-11-11: "a small menu that lists out the
// different categories of controls ... can be dragged around, but never be dismissed, since it is the master menu ...
// When one of those buttons is pressed, then it opens that menu, which should be roughly rectangular, and can be dragged
// around the screen by its top bar, and dismissed with an X in the top-right"). A copy, so this lab needs nothing from
// either game.
//   THE MASTER MENU: small buttons, one a window; dragged by its top bar; never closes.
//     The button at the right of its bar minimises it to the bar alone and opens it again (kept with the places).
//   A WINDOW: dragged by its top bar, closed by its X (or Esc, the one in front); its inside wraps and scrolls up and
//   down only, never sideways. Where each is and which are open is kept for this browser tab.
//   const M = makeMenus({ items: [{ id, label, title }], store, onOpen(id, on) })
//   M.body(id), M.open(id, on), M.isOpen(id), M.fit()
const W0 = 340, GAP = 8;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function makeMenus({ items, store = 'ecosystemlab.windows.v1', onOpen = () => {}, title = 'Menu', top = () => GAP }) {
  let kept = {};
  try { kept = JSON.parse(sessionStorage.getItem(store) || '{}') || {}; } catch (_) { kept = {}; }
  const wins = new Map(), order = [];
  let z = 20;
  const master = document.createElement('nav');
  master.className = 'cm'; master.setAttribute('aria-label', title);
  const mbar = document.createElement('div'); mbar.className = 'cm-bar'; mbar.title = 'Drag me anywhere';
  mbar.innerHTML = '<span class="cm-grip" aria-hidden="true">⠿</span><span>' + title + '</span>';
  // (the master menu MINIMISES, never closes (the game's maker, 2026-12-06: "a master menu ... which can be minimized, but
  // never closed"): the button at the right of its bar shrinks it to the bar alone and opens it again; kept with the places)
  const mini = document.createElement('button'); mini.type = 'button'; mini.className = 'cm-min'; mbar.append(mini);
  let small = false;
  const list = document.createElement('div'); list.className = 'cm-items';
  const btn = {};
  for (const it of items) {
    const b = document.createElement('button'); b.className = 'cm-b'; b.textContent = it.label; b.title = it.title || it.label;
    b.setAttribute('aria-pressed', 'false'); b.onclick = () => open(it.id);
    list.append(b); btn[it.id] = b;
  }
  master.append(mbar, list); document.body.append(master);
  // (small: only the bar shows, everything else in the menu (its buttons, a lab's own rows) hidden by the css; its right
  // edge stays where it was; open windows stay open)
  function shrink(on, keep = true) {
    const r = master.getBoundingClientRect();
    small = !!on; master.classList.toggle('cm-small', small);
    master.style.maxWidth = small ? Math.ceil(r.width) + 'px' : '';          // (never wider than it is open)
    const say = small ? 'Open this menu' : 'Shrink this menu to its bar';
    // (its hover description: where the lab's hover tips have taken the title into data-tip, there)
    mini.textContent = small ? '+' : '−'; if (mini.dataset.tip != null) mini.dataset.tip = say; else mini.title = say;
    mini.setAttribute('aria-label', say); mini.setAttribute('aria-expanded', String(!small));
    if (keep) { master.style.left = '0px'; place(master, r.right - master.offsetWidth, r.top); save(); }          // (measured at the left, where nothing squeezes it)
  }
  shrink(false, false);
  mini.onclick = () => shrink(!small);
  function make(it) {
    const w = document.createElement('section'); w.className = 'cw'; w.id = 'win-' + it.id; w.hidden = true;
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', it.label);
    const bar = document.createElement('div'); bar.className = 'cw-bar';
    const t = document.createElement('span'); t.className = 'cw-title'; t.textContent = it.label;
    const x = document.createElement('button'); x.className = 'cw-x'; x.textContent = '×'; x.title = 'Close'; x.setAttribute('aria-label', 'Close ' + it.label);
    x.onclick = () => open(it.id, false);
    bar.append(t, x);
    const body = document.createElement('div'); body.className = 'cw-body';
    w.append(bar, body); document.body.append(w);
    w.addEventListener('pointerdown', () => front(it.id), true);
    drag(bar, w, save, (e) => e.target === x);
    const W = { el: w, body, it };
    wins.set(it.id, W);
    return W;
  }
  function drag(bar, el, done, skip) {
    let g = null;
    bar.addEventListener('pointerdown', (e) => {
      if (skip && skip(e)) return;
      if (e.button != null && e.button > 0) return;
      const r = el.getBoundingClientRect(); g = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
      bar.setPointerCapture(e.pointerId); e.preventDefault();
    });
    bar.addEventListener('pointermove', (e) => { if (!g || e.pointerId !== g.id) return; place(el, e.clientX - g.dx, e.clientY - g.dy); });
    const end = (e) => { if (!g || e.pointerId !== g.id) return; g = null; done(); };
    bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
  }
  function place(el, x, y) {
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.round(clamp(x, 0, Math.max(0, innerWidth - w))) + 'px';
    el.style.top = Math.round(clamp(y, 0, Math.max(0, Math.min(innerHeight - h, innerHeight - 40)))) + 'px';
  }
  const at = (el) => [parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0];
  function save() {
    const s = { master: at(master), small, open: order.slice(), at: { ...(kept.at || {}) } };
    for (const [id, W] of wins) if (!W.el.hidden) s.at[id] = at(W.el);
    try { sessionStorage.setItem(store, JSON.stringify(s)); } catch (_) { /* not kept */ }
    kept = s;
  }
  // (a window as wide as W0 where it fits, no taller than the screen under where its top is; its inside scrolls)
  function size(W, y) {
    W.el.style.width = Math.min(W.it.w || W0, innerWidth - 2 * GAP) + 'px';
    W.el.style.maxHeight = Math.max(160, innerHeight - y - GAP) + 'px';
  }
  function front(id) {
    const W = wins.get(id); if (!W || W.el.hidden) return;
    const i = order.indexOf(id); if (i >= 0) order.splice(i, 1); order.push(id);
    W.el.style.zIndex = ++z;
  }
  function open(id, on) {
    const W = wins.get(id) || make(items.find((i) => i.id === id));
    const want = on == null ? W.el.hidden : !!on;
    if (want === !W.el.hidden) { if (want) front(id); return; }
    W.el.hidden = !want; btn[id].classList.toggle('on', want); btn[id].setAttribute('aria-pressed', String(want));
    if (want) {
      onOpen(id, true);
      const k = !W.placed && kept.at && kept.at[id], n = order.length;
      const mb = master.getBoundingClientRect(), wide = innerWidth >= 2 * W0 + 3 * GAP + mb.width;
      // (a new window: on a wide screen side by side from the left, as many as fit beside the master menu, then a step
      // lower each; on a phone under the master menu)
      const cols = Math.max(1, Math.floor((innerWidth - mb.width - 2 * GAP) / (W0 + GAP))), col = n % cols, row = Math.floor(n / cols);
      const y = W.placed ? at(W.el)[1] : k ? k[1] : wide ? top() + GAP + row * 34 : mb.bottom + GAP + n * 24;
      size(W, y);
      if (!W.placed) { if (k) place(W.el, k[0], k[1]); else place(W.el, wide ? GAP + col * (W0 + GAP) + row * 24 : GAP, y); W.placed = true; }
      front(id);
    } else {
      const i = order.indexOf(id); if (i >= 0) order.splice(i, 1);
      onOpen(id, false);
    }
    save();
  }
  function fit() {
    place(master, ...at(master));
    for (const W of wins.values()) if (!W.el.hidden) { size(W, at(W.el)[1]); place(W.el, ...at(W.el)); }
    save();
  }
  requestAnimationFrame(() => {
    if (kept.small) shrink(true, false);
    if (kept.master) place(master, kept.master[0], kept.master[1]);
    // (the real-time lab: under the strip along the top on every screen, so the strip's buttons never hide under it)
    else place(master, innerWidth - master.offsetWidth - GAP, top() + GAP);
    for (const id of kept.open || []) if (items.some((i) => i.id === id)) open(id, true);
  });
  drag(mbar, master, save, (e) => mini.contains(e.target));
  addEventListener('resize', fit);
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !order.length) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    open(order[order.length - 1], false);
  });
  return { master, open, minimise: shrink, isSmall: () => small, front, fit, isOpen: (id) => !!(wins.get(id) && !wins.get(id).el.hidden), body: (id) => (wins.get(id) || make(items.find((i) => i.id === id))).body };
}
