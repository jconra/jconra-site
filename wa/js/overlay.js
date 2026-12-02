// THE DISTRICTS' PICTURE: the ten congressional districts painted once onto a 2D canvas the size of the whole map's
// rectangle, which the ground's shader lays over the land (ground.js, setOverlay). Each district is washed lightly
// with its own colour and carries a band of the same colour, stronger, along the inside of each border it shares
// with another district, the way a strategy game marks out whose ground is whose: the map's own greens, golds and
// blues still show through the wash, and where two districts meet their two bands stand side by side. (Along the
// coast there is no band: the shore is line enough, and banded it read as a second coastline.) Only the land takes it: the ground leaves the
// water clear. The borders themselves are drawn as lines on the ground (lines.js); the numbers stand over the map
// (labels.js).
//
// The colours were chosen by hand for these ten districts: no two that share a border, or face each other across
// the Sound, are alike, and none is the map's own green or gold, or the water's blue-green (a district washed in it
// read as shallows along its shore).
//
//   makeOverlay(app) -> overlay, or null when the map has no districts (data.districts missing)
//     app: { data, ground } (main.js)
//     overlay.texture: the picture (a CanvasTexture over the whole rectangle, row 0 the north edge)
//     overlay.colours: { [district number]: '#rrggbb' }
//     overlay.legend: [{ id, colour, pop }] in number order (pop: the people counted there in 2020, from places.json,
//       or null without it); overlay.total: their sum
//     overlay.label: [{ id, x, z }] where each district's number stands (districts.json's label point)
//     overlay.set({ on, amount, under }): shows or hides the picture over the land, and how strongly (0..1); under:
//       a data map (maps.js) lies over the land in its place, so the districts keep their lines and numbers but hand
//       the ground's picture to the map. Any may be left out. overlay.on, .amount and .under say what is set now
//   borders(districts) -> [[a, b], ...]: every edge two districts share (a, b: its two corners, [x, z] km), each once.
//     shapes.py cuts the districts from one jigsaw, so neighbours share every corner of their border; an edge only one
//     district has is the coast or the state's own line
import * as THREE from 'three';
import { X0, X1, Z0, Z1 } from './proj.js';

export const OVERLAY = {
  width: 2048,                                         // (px) the picture's width; its height follows the rectangle's shape (1357): 0.31 km a pixel
  wash: 0.42,                                          // how strongly a district's inside is coloured (the picture's alpha, before the strength below)
  band: { km: 2.6, alpha: 0.95 },                      // the band inside each border: how wide (km) and how strong
  amount: 0.6,                                         // the strength the layer opens at (the panel's slider)
  colours: {                                           // by district number (shared borders: 1-2, 1-7, 1-8, 1-9, 2-4, 2-7, 2-8, 3-4, 3-6, 3-8, 3-10, 4-5, 4-8, 6-9, 6-10, 7-9, 8-9, 8-10, 9-10; across water: 2-6, 6-7)
    1: '#f2d541',                                      // yellow: north King and south Snohomish
    2: '#4f73f0',                                      // blue: the north Sound, the San Juans, Whatcom
    3: '#b9e04a',                                      // lime: the south-west
    4: '#e352b4',                                      // magenta: central and north-east
    5: '#18b39a',                                      // teal: the south-east and Spokane
    6: '#9b6cf0',                                      // violet: the Olympic Peninsula and Kitsap
    7: '#ef4b4f',                                      // red: Seattle
    8: '#f5962a',                                      // orange: the Cascades, east King to Chelan
    9: '#f5f1e4',                                      // ivory: south Seattle, Bellevue, Renton
    10: '#ff8fae',                                     // pink: Olympia and south Tacoma
  },
};

export function borders(districts) {
  const seen = new Map(), key = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);
  for (const d of districts) for (const polygon of d.poly) for (const ring of polygon) ring.forEach((a, n) => {
    const b = ring[(n + 1) % ring.length], k = key(a, b), was = seen.get(k);
    if (was) was.n++; else seen.set(k, { a, b, n: 1 });
  });
  return [...seen.values()].filter((e) => e.n === 2).map((e) => [e.a, e.b]);
}

export function makeOverlay(app) {
  const { data, ground } = app;
  if (!data.districts) return null;
  const W = OVERLAY.width, H = Math.round(W * (Z1 - Z0) / (X1 - X0)), k = W / (X1 - X0);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  // a district as one path of all its rings, in the picture's pixels (row 0 the north edge, as the map's z runs south)
  const pathOf = (poly) => {
    const p = new Path2D();
    for (const polygon of poly) for (const ring of polygon) {
      ring.forEach(([x, z], n) => (n ? p.lineTo : p.moveTo).call(p, (x - X0) * k, (z - Z0) * k));
      p.closePath();
    }
    return p;
  };
  const colourOf = (id) => OVERLAY.colours[id] || '#ffffff', shared = new Path2D();
  for (const [a, b] of borders(data.districts.districts)) { shared.moveTo((a[0] - X0) * k, (a[1] - Z0) * k); shared.lineTo((b[0] - X0) * k, (b[1] - Z0) * k); }
  for (const d of data.districts.districts) {
    const p = pathOf(d.poly);
    g.save();
    g.globalAlpha = OVERLAY.wash; g.fillStyle = colourOf(d.id); g.fill(p, 'evenodd');
    // the band: a wide stroke along the shared borders, kept to the district's own side of them by the district as a clip
    g.clip(p, 'evenodd');
    g.globalAlpha = OVERLAY.band.alpha; g.strokeStyle = colourOf(d.id); g.lineWidth = 2 * OVERLAY.band.km * k; g.lineJoin = g.lineCap = 'round';
    g.stroke(shared);
    g.restore();
  }
  // (not a power of two: so clamped and without smaller copies, as WebGL1 wants; its bytes are the screen's colours, so not tagged as sRGB)
  const texture = new THREE.CanvasTexture(canvas);
  Object.assign(texture, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  texture.needsUpdate = true;

  const pops = (data.places && data.places.districtPop) || null;
  const legend = data.districts.districts.map((d) => ({ id: d.id, colour: colourOf(d.id), pop: pops ? pops[d.id] ?? null : null })).sort((a, b) => a.id - b.id);
  const overlay = {
    texture, colours: { ...OVERLAY.colours }, legend, total: legend.reduce((sum, d) => sum + (d.pop || 0), 0),
    label: data.districts.districts.map((d) => ({ id: d.id, x: d.c[0], z: d.c[1] })),
    on: false, amount: OVERLAY.amount, under: false, set,
  };
  function set({ on = overlay.on, amount = overlay.amount, under = overlay.under } = {}) {
    overlay.on = !!on; overlay.amount = amount; overlay.under = !!under;
    if (!overlay.under) ground.setOverlay(overlay.on ? texture : null, amount);
  }
  return overlay;
}
