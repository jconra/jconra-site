// THE DISTRICTS' PICTURE: a set of districts painted once onto a 2D canvas the size of the whole map's rectangle,
// which the ground's shader lays over the land (ground.js, setOverlay). There are two sets: the ten congressional
// districts (districts.json) and the 49 legislative districts (legislative.json), each made by its own call here and
// shown one at a time (filters.js). Each district is washed lightly
// with its own colour and carries a band of the same colour, stronger, along the inside of each border it shares
// with another district, the way a strategy game marks out whose ground is whose: the map's own greens, golds and
// blues still show through the wash, and where two districts meet their two bands stand side by side. (Along the
// coast there is no band: the shore is line enough, and banded it read as a second coastline.) Only the land takes it: the ground leaves the
// water clear. The borders themselves are drawn as lines on the ground (lines.js); the numbers stand over the map
// (labels.js). The picture is painted the first time its set is shown.
//
// The congressional colours were chosen by hand for these ten districts: no two that share a border, or face each other across
// the Sound, are alike, and none is the map's own green or gold, or the water's blue-green (a district washed in it
// read as shallows along its shore). The legislative districts are too many to choose by hand: each takes, in turn
// (the one with most neighbours first), the colour of OVERLAY.legislative.palette that none of its neighbours has
// taken and fewest districts have yet (its neighbours: legislative.json's `near`, a shared border or under 3 km of
// water between them). The same file always gives the same colours.
//
//   makeOverlay(app, kind = 'congress') -> overlay, or null when the map has not that set (data.districts or
//     data.legislative missing)
//     app: { data, ground } (main.js)
//     overlay.kind: 'congress' | 'legislative';   overlay.districts: the file's own districts
//     overlay.texture: the picture (a CanvasTexture over the whole rectangle, row 0 the north edge), once it has been shown
//     overlay.colours: { [district number]: '#rrggbb' }
//     overlay.legend: [{ id, colour, pop }] in number order (pop: the people counted there in 2020, from places.json
//       or the file itself, or null without it); overlay.total: their sum
//     overlay.label: [{ id, x, z }] where each district's number stands (the file's label point)
//     overlay.set({ on, amount, under }): shows or hides the picture over the land, and how strongly (0..1); under:
//       a data map (maps.js) lies over the land in its place, so the districts keep their lines and numbers but hand
//       the ground's picture to the map. Any may be left out. overlay.on, .amount and .under say what is set now
//   borders(districts) -> [[a, b], ...]: every edge two districts share (a, b: its two corners, [x, z] km), each once.
//     shapes.py and legislative.py cut the districts from one jigsaw, so neighbours share every corner of their border; an edge only one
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
  legislative: {                                       // the 49 legislative districts: many and, round the Sound, small
    wash: 0.4,
    band: { km: 1.1, alpha: 0.9 },                     // a narrower band: Seattle's districts are only 5 to 10 km across
    palette: ['#f2d541', '#4f73f0', '#e352b4', '#ef4b4f', '#9b6cf0', '#f5962a', '#b9e04a', '#ff8fae', '#f5f1e4'],   // (the congressional colours but the teal, which read as water)
  },
};

// each legislative district's colour (see the top): neighbours never alike, the colours used about evenly
const colourAll = (districts, palette) => {
  const out = {}, used = new Map(palette.map((c) => [c, 0]));
  for (const d of [...districts].sort((a, b) => (b.near || []).length - (a.near || []).length || a.id - b.id)) {
    const taken = new Set((d.near || []).map((n) => out[n]).filter(Boolean));
    const free = palette.filter((c) => !taken.has(c)), from = free.length ? free : palette;
    const c = from.reduce((best, q) => (used.get(q) < used.get(best) ? q : best), from[0]);
    out[d.id] = c; used.set(c, used.get(c) + 1);
  }
  return out;
};

export function borders(districts) {
  const seen = new Map(), key = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);
  for (const d of districts) for (const polygon of d.poly) for (const ring of polygon) ring.forEach((a, n) => {
    const b = ring[(n + 1) % ring.length], k = key(a, b), was = seen.get(k);
    if (was) was.n++; else seen.set(k, { a, b, n: 1 });
  });
  return [...seen.values()].filter((e) => e.n === 2).map((e) => [e.a, e.b]);
}

export function makeOverlay(app, kind = 'congress') {
  const { data, ground } = app, file = kind === 'legislative' ? data.legislative : data.districts;
  if (!file || !Array.isArray(file.districts)) return null;
  const look = kind === 'legislative' ? OVERLAY.legislative : OVERLAY, list = file.districts;
  const colours = kind === 'legislative' ? colourAll(list, look.palette) : { ...OVERLAY.colours };
  const colourOf = (id) => colours[id] || '#ffffff';
  // the picture, painted once, when the set is first shown
  const paint = () => {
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
    const shared = new Path2D();
    for (const [a, b] of borders(list)) { shared.moveTo((a[0] - X0) * k, (a[1] - Z0) * k); shared.lineTo((b[0] - X0) * k, (b[1] - Z0) * k); }
    for (const d of list) {
      const p = pathOf(d.poly);
      g.save();
      g.globalAlpha = look.wash; g.fillStyle = colourOf(d.id); g.fill(p, 'evenodd');
      // the band: a wide stroke along the shared borders, kept to the district's own side of them by the district as a clip
      g.clip(p, 'evenodd');
      g.globalAlpha = look.band.alpha; g.strokeStyle = colourOf(d.id); g.lineWidth = 2 * look.band.km * k; g.lineJoin = g.lineCap = 'round';
      g.stroke(shared);
      g.restore();
    }
    // (not a power of two: so clamped and without smaller copies, as WebGL1 wants; its bytes are the screen's colours, so not tagged as sRGB)
    const texture = new THREE.CanvasTexture(canvas);
    Object.assign(texture, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    texture.needsUpdate = true;
    return texture;
  };

  const pops = kind === 'legislative' ? null : (data.places && data.places.districtPop) || null;
  const legend = list.map((d) => ({ id: d.id, colour: colourOf(d.id), pop: d.pop ?? (pops ? pops[d.id] ?? null : null) })).sort((a, b) => a.id - b.id);
  const overlay = {
    kind, districts: list, texture: null, colours, legend, total: legend.reduce((sum, d) => sum + (d.pop || 0), 0),
    label: list.map((d) => ({ id: d.id, x: d.c[0], z: d.c[1] })),
    on: false, amount: OVERLAY.amount, under: false, set,
  };
  // (a set switched off lets go of the ground's picture only if the picture is its own: the other set may have it now)
  function set({ on = overlay.on, amount = overlay.amount, under = overlay.under } = {}) {
    const was = overlay.on && !overlay.under;
    overlay.on = !!on; overlay.amount = amount; overlay.under = !!under;
    if (overlay.on && !overlay.texture) overlay.texture = paint();
    if (!overlay.under && overlay.on) ground.setOverlay(overlay.texture, amount);
    else if (was && ground.overlay && ground.overlay.texture === overlay.texture) ground.setOverlay(null);
  }
  return overlay;
}
