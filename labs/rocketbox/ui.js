// THE LAB'S CONTROLS: sliders, switches, choices and collapsible groups in the Erosion Lab's look, each with a plain
// description that shows as soon as the pointer rests on it (on a touch screen: tap the control's name).
//   control([path, label, min, max, step, description, format, needsNewRun], { get, set, changed }) -> [row, sync]
export function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

export function control(it, { get, set, changed }) {
  const [k, label, a, b, step, tip, fmt, fresh] = it;
  const row = el('div', 'cw-slider'); row.title = (tip || '') + (fresh ? ' (Takes effect with a new run.)' : '');
  row.append(el('span', 'kl-label', label));
  const done = () => changed(k, fresh);
  if (Array.isArray(a)) {
    const box = el('div', 'cw-row');
    const chips = a.map((v) => { const c = el('button', 'chip', Array.isArray(v) ? v[1] : String(v)); const val = Array.isArray(v) ? v[0] : v; c.onclick = () => { set(k, val); done(); sync(); }; box.append(c); return [val, c]; });
    const sync = () => chips.forEach(([v, c]) => c.classList.toggle('on', get(k) === v));
    sync(); row.append(box); return [row, sync];
  }
  if (a === 'toggle') {
    const c = el('button', 'chip'); const sync = () => { c.textContent = get(k) ? 'On' : 'Off'; c.classList.toggle('on', !!get(k)); };
    c.onclick = () => { set(k, !get(k)); done(); sync(); }; sync(); row.append(c); return [row, sync];
  }
  const r = el('input'); r.type = 'range'; r.min = a; r.max = b; r.step = step; r.setAttribute('aria-label', label);
  const v = el('span', 'kl-val');
  const show = () => { const x = get(k); v.textContent = fmt ? fmt(x) : String(x); };
  r.oninput = () => { set(k, +r.value); show(); done(); };
  const sync = () => { r.value = get(k); show(); };
  sync(); row.append(r, v); return [row, sync];
}
// (a group that folds away under its heading)
export function group(title, open = true, tip = '') {
  const d = el('details', 'cw-sec cw-fold'); d.open = open;
  const s = el('summary', 'cw-h', title); if (tip) s.title = tip;
  d.append(s); return d;
}
export const row = (...kids) => { const r = el('div', 'cw-row'); r.append(...kids); return r; };
export function chip(text, tip, on) { const c = el('button', 'chip', text); if (tip) c.title = tip; if (on) c.onclick = on; return c; }

// ---- hover tips: every control's description shows as soon as the pointer rests on it (the browser's own tooltip
// only appears after holding still for a second or two); on a touch screen, tapping a control's name shows it ----
export function hoverTips() {
  const tip = el('div', 'el-tip'); document.body.append(tip);
  let shown = null, timer = 0;
  const place = (x, y) => {
    const r = tip.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    let left = x + 14, top = y + 16;
    if (left + r.width > W - 8) left = Math.max(8, x - r.width - 10);
    if (top + r.height > H - 8) top = Math.max(8, y - r.height - 12);
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  };
  const show = (t, x, y) => { const s = t.dataset.tip || ''; if (!s) return; tip.textContent = s; tip.classList.add('on'); shown = t; place(x, y); };
  const hide = () => { clearTimeout(timer); tip.classList.remove('on'); shown = null; };
  const take = (n) => { if (n.title) { n.dataset.tip = n.title; n.removeAttribute('title'); } };
  const adopt = (root) => root.querySelectorAll('[title]').forEach(take);
  adopt(document);
  new MutationObserver((ms) => ms.forEach((m) => {
    if (m.type === 'attributes') { if (m.target.title) take(m.target); return; }
    m.addedNodes.forEach((n) => { if (n.nodeType === 1) { take(n); adopt(n); } });
  })).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const t = e.target.closest && e.target.closest('[data-tip]'); if (t === shown) return;
    clearTimeout(timer); if (!t) { hide(); return; }
    timer = setTimeout(() => show(t, e.clientX, e.clientY), 250);
  });
  document.addEventListener('pointermove', (e) => { if (shown && e.pointerType !== 'touch') place(e.clientX, e.clientY); });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') { hide(); return; }
    const lab = e.target.closest && e.target.closest('.kl-label, .cw-h, .tip-me'); const t = lab && lab.closest('[data-tip]');
    if (t && t !== shown) show(t, e.clientX, e.clientY); else hide();
  });
}
