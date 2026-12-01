// THE PANEL (a stub, for now): the range styles as a row of buttons, the time of day as a slider and the clouds'
// shadows as a switch, the named views as a row of buttons, and a chooser for the field shown for checking. Each only asks the app to do the thing, and show() then marks what is on: so a
// style picked by a key, or by the probe, shows in the panel the same as one picked here. Keys 1 to 9 pick the
// first nine styles.
//
//   makeUI(app) -> { show() }
//     app: { styles, style, views, ground, sky, setStyle(id), view(name), debug(name) } (main.js); the page holds the
//       elements: #panel, #min, #styles, #blurb, #hour, #hourNow, #clouds, #views, #debug
//     show(): the panel brought up to date with the app: the style that is on, its blurb, the hour, the clouds, the
//       field shown
import { DEBUG } from './ground.js';

const $ = (id) => document.getElementById(id);

export function makeUI(app) {
  const button = (text, title, go) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.title = title; b.onclick = go; return b; };

  app.styles.forEach((s, n) => $('styles').appendChild(button(n < 9 ? `${n + 1} · ${s.info.name}` : s.info.name, s.info.blurb, () => app.setStyle(s.info.id))));
  // (while the slider is dragged the sun moves but the land's shade is not baked again: that waits for letting go)
  $('hour').oninput = () => { app.sky.setHour(+$('hour').value, { bake: false }); show(); };
  $('hour').onchange = () => { app.sky.setHour(+$('hour').value); show(); };
  $('clouds').onchange = () => app.ground.setClouds($('clouds').checked ? 1 : 0);
  for (const name of Object.keys(app.views)) $('views').appendChild(button(name, `Look at: ${name}`, () => app.view(name)));
  $('debug').add(new Option('the map', ''));
  for (const name of DEBUG) $('debug').add(new Option(name, name));
  $('debug').addEventListener('change', (e) => app.debug(e.target.value || null));
  $('min').onclick = () => { $('panel').classList.toggle('min'); $('min').textContent = $('panel').classList.contains('min') ? 'show' : 'hide'; };

  // (left alone while something is being typed or chosen, when the key is half of a shortcut, and while it is held down)
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    const style = app.styles[+e.key - 1];
    if (style) app.setStyle(style.info.id);
  });

  function show() {
    [...$('styles').children].forEach((b, n) => b.classList.toggle('on', app.styles[n] === app.style));
    $('blurb').textContent = app.style ? app.style.info.blurb : '';
    const h = app.sky.hour, m = Math.round((h % 1) * 60);
    $('hour').value = h; $('hourNow').textContent = `${Math.floor(h)}:${String(m).padStart(2, '0')}, solar time`;
    $('clouds').checked = app.ground.clouds > 0;
    $('debug').value = app.ground.debug || '';
  }
  return { show };
}
