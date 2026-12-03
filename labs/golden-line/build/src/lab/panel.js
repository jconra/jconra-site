// LAB: a panel over the ride for taking it apart. Not part of the upstream project (jconra.com labs).
// It only drives what main.js already exposes on window.__ride, plus the lab groups and uniforms it adds.

const PARTS = [
  ['train', 'Train', 'Engine, tender, coaches, lamps'],
  ['steam', 'Steam', 'The plume and the shadow it throws'],
  ['grass', 'Grass & wheat', 'GPU-placed tufts in three rings'],
  ['trees', 'Trees', 'Near meshes, merged mid, impostors'],
  ['reeds', 'Reeds', 'At the edges of lakes and rivers'],
  ['water', 'Water', 'Lakes and rivers'],
  ['track', 'Track & ballast', 'Rails, sleepers, loose stones'],
  ['towns', 'Towns & lineside', 'Stations, houses, poles, fences'],
  ['structures', 'Bridges & tunnels', 'Viaducts, portals, bores'],
  ['terrain', 'Ground', 'The streamed land itself'],
  ['birds', 'Birds', 'Rooks, geese, woodpigeons'],
  ['motes', 'Dust motes', 'Only seen from the window seat'],
];

const CAMERAS = [
  ['drone', 'Drone'], ['trackside', 'Trackside'], ['bridge', 'Viaduct'],
  ['interior', 'Window'], ['tunnel', 'Tunnel exit'], ['cab', 'Cab'],
];

const CSS = `
#lab { position: fixed; top: 14px; right: 14px; z-index: 50; width: 270px; max-height: calc(100vh - 28px);
  overflow-y: auto; background: rgba(14, 11, 8, 0.82); color: #efe2c8; border: 1px solid rgba(233, 185, 107, 0.35);
  border-radius: 10px; font: 12px/1.35 system-ui, sans-serif; backdrop-filter: blur(6px); }
#lab, #lab * { cursor: default; }
#lab button, #lab header, #lab label.part, #lab a, #lab input { cursor: pointer; }
#lab.closed { width: auto; }
#lab.closed .body { display: none; }
#lab header { display: flex; align-items: center; justify-content: space-between; padding: 9px 12px; cursor: pointer;
  user-select: none; }
#lab header b { font: 600 11px/1 system-ui, sans-serif; letter-spacing: 2px; text-transform: uppercase; color: #e9b96b; }
#lab header span { color: #9c8d74; font-size: 11px; margin-left: 12px; }
#lab .body { padding: 0 12px 12px; }
#lab h3 { margin: 12px 0 6px; font: 600 10px/1 system-ui, sans-serif; letter-spacing: 1.2px; text-transform: uppercase; color: #9c8d74; }
#lab label.part { display: flex; gap: 8px; align-items: flex-start; padding: 3px 0; cursor: pointer; }
#lab label.part input { margin: 2px 0 0; accent-color: #e9b96b; }
#lab label.part small { display: block; color: #8d7f69; font-size: 10.5px; }
#lab .row { margin: 7px 0; }
#lab .row > div { display: flex; justify-content: space-between; margin-bottom: 3px; color: #cdbd9f; }
#lab .row b { color: #fff3dc; font-weight: 600; font-variant-numeric: tabular-nums; }
#lab input[type=range] { width: 100%; accent-color: #e9b96b; }
#lab .btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
#lab button { background: rgba(233, 185, 107, 0.08); color: #efe2c8; border: 1px solid rgba(233, 185, 107, 0.3);
  border-radius: 6px; padding: 5px 4px; font: 11px system-ui, sans-serif; cursor: pointer; }
#lab button:hover { background: rgba(233, 185, 107, 0.18); }
#lab button.on { background: rgba(233, 185, 107, 0.32); border-color: #e9b96b; }
#lab .quick { display: flex; gap: 5px; margin-bottom: 4px; }
#lab .quick button { flex: 1; }
#lab .stats { margin-top: 10px; color: #9c8d74; font-size: 11px; font-variant-numeric: tabular-nums; }
#lab a { color: #e9b96b; }
#lab .foot { margin-top: 10px; font-size: 11px; color: #9c8d74; }
`;

const phaseName = (t) => (t < 0.22 ? 'golden hour' : t < 0.45 ? 'sunset' : t < 0.7 ? 'dusk' : 'blue hour');

export function createLabPanel(ride) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const box = document.createElement('div');
  box.id = 'lab';
  const narrow = innerWidth < 700;
  if (narrow) box.classList.add('closed');
  box.innerHTML = `
    <header><b>Lab</b><span>${narrow ? 'open' : 'hide'}</span></header>
    <div class="body">
      <h3>Show</h3>
      <div class="quick"><button data-all="1">All</button><button data-all="0">None</button><button data-all="land">Bare land</button></div>
      ${PARTS.map(([id, name, note]) => `<label class="part"><input type="checkbox" data-part="${id}" checked><span>${name}<small>${note}</small></span></label>`).join('')}
      <label class="part"><input type="checkbox" id="lab-ridges" checked><span>Far ridges<small>Painted into the sky shader</small></span></label>

      <h3>Time</h3>
      <div class="row"><div>Time of day <b id="lab-t"></b></div><input type="range" id="lab-time" min="0" max="1" step="0.001"></div>
      <div class="row"><div>Day speed <b id="lab-dayv"></b></div><input type="range" id="lab-day" min="0" max="6" step="1"></div>
      <label class="part"><input type="checkbox" id="lab-loop"><span>Loop the day<small>Start a new evening as soon as night ends, not at the next tunnel</small></span></label>

      <h3>Ride</h3>
      <div class="row"><div>Train speed <b id="lab-speedv"></b></div><input type="range" id="lab-speed" min="0" max="130" step="1"></div>
      <div class="btns">${CAMERAS.map(([id, name]) => `<button data-cam="${id}">${name}</button>`).join('')}</div>
      <div class="btns" style="grid-template-columns:1fr;margin-top:5px"><button id="lab-director">Director mode</button></div>

      <h3>Look</h3>
      <div class="row"><div>Haze <b id="lab-hazev"></b></div><input type="range" id="lab-haze" min="0" max="2.5" step="0.05" value="1"></div>
      <div class="row"><div>Bloom <b id="lab-bloomv"></b></div><input type="range" id="lab-bloom" min="0" max="4" step="0.1" value="1"></div>

      <div class="stats" id="lab-stats"></div>
      <div class="foot"><a href="textures/">Texture lab</a> · <a href="../">all labs</a> · <a href="?lab=0">ride without the lab</a></div>
    </div>`;
  document.body.appendChild(box);
  const $ = (sel) => box.querySelector(sel);

  // Keys typed into the panel must not drive the ride (W/S, 1-5, C, D...).
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.querySelector('header').addEventListener('click', () => {
    box.classList.toggle('closed');
    $('header span').textContent = box.classList.contains('closed') ? 'open' : 'hide';
  });

  // ---- parts
  const groups = ride.lab.groups;
  const setPart = (id, on) => {
    if (groups[id]) groups[id].visible = on;
    const input = $(`[data-part="${id}"]`);
    if (input) input.checked = on;
  };
  const setRidges = (on) => { ride.atmosphere.uniforms.ridges.value = on ? 1 : 0; $('#lab-ridges').checked = on; };
  box.querySelectorAll('[data-part]').forEach((input) => { input.onchange = () => setPart(input.dataset.part, input.checked); });
  $('#lab-ridges').onchange = (e) => setRidges(e.target.checked);
  box.querySelectorAll('[data-all]').forEach((button) => {
    button.onclick = () => {
      const mode = button.dataset.all;
      for (const [id] of PARTS) setPart(id, mode === '1' || (mode === 'land' && id === 'terrain'));
      setRidges(mode !== '0');
    };
  });

  // ---- time
  const DAY = [0, 1, 3, 10, 30, 100, 300];
  const dayLabel = (v) => (v === 0 ? 'paused' : `×${v}`);
  const timeIn = $('#lab-time'), dayIn = $('#lab-day');
  let draggingTime = false;
  timeIn.addEventListener('pointerdown', () => { draggingTime = true; });
  addEventListener('pointerup', () => { draggingTime = false; });
  timeIn.oninput = () => ride.setTime(+timeIn.value);
  dayIn.value = String(Math.max(0, DAY.indexOf(ride.tod.speed)));
  $('#lab-dayv').textContent = dayLabel(DAY[+dayIn.value]);
  dayIn.oninput = () => { ride.tod.speed = DAY[+dayIn.value]; $('#lab-dayv').textContent = dayLabel(ride.tod.speed); };

  // ---- ride
  const speedIn = $('#lab-speed');
  let draggingSpeed = false;
  speedIn.addEventListener('pointerdown', () => { draggingSpeed = true; });
  addEventListener('pointerup', () => { draggingSpeed = false; });
  speedIn.oninput = () => ride.setSpeed(+speedIn.value / 3.6);
  box.querySelectorAll('[data-cam]').forEach((button) => { button.onclick = () => ride.setShot(button.dataset.cam); });
  $('#lab-director').onclick = () => ride.setDirector(!ride.info().director);

  // ---- look
  $('#lab-haze').oninput = (e) => { ride.lab.haze = +e.target.value; $('#lab-hazev').textContent = (+e.target.value).toFixed(2); };
  $('#lab-bloom').oninput = (e) => { ride.post.bloomScale = +e.target.value; $('#lab-bloomv').textContent = (+e.target.value).toFixed(1); };
  $('#lab-hazev').textContent = '1.00';
  $('#lab-bloomv').textContent = '1.0';

  // ---- follow the ride
  let statsAt = 0;
  function follow(now) {
    const info = ride.info();
    if (!draggingTime) timeIn.value = String(info.tod);
    $('#lab-t').textContent = `${info.tod.toFixed(2)} · ${phaseName(info.tod)}`;
    if (!draggingSpeed) speedIn.value = String(Math.round(info.speed * 3.6));
    $('#lab-speedv').textContent = `${Math.round(info.speed * 3.6)} km/h`;
    box.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', !info.director && b.dataset.cam === info.shot));
    $('#lab-director').classList.toggle('on', info.director);
    if ($('#lab-loop').checked && info.tod >= 0.999 && ride.tod.speed > 0) ride.tod.newDay();
    if (now - statsAt > 500) {
      statsAt = now;
      const s = ride.stats();
      $('#lab-stats').textContent = `${s.fps} fps · ${s.drawCalls} draws · ${(s.triangles / 1e6).toFixed(2)} M triangles`;
    }
    requestAnimationFrame(follow);
  }
  requestAnimationFrame(follow);
}
