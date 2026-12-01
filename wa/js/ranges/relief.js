// CARVED RELIEF: the real mountains made readable, as a museum's raised-relief model is: every ridge and valley the
// guide has kept where it is, so the Skagit, the trench of Lake Chelan, the Stuart Range and the Methow are found
// where they should be, but finished by hand. The heights are made in five steps, all of them on G:
//   1. clean    the land smoothed more than the plain style has it, and the data's own detail given back little on
//               the valley floors and most at the tops: clean floors, crisp summits
//   2. carve    each spot's height over the floor of its valley (the lowest ground within RELIEF.reach) stood up
//               RELIEF.stand times, and bent within the valley so the floors widen into U shapes; the last stretch
//               below the tops stood up again, all along each ridge alike and most at the top, which creases the crests
//   3. flute    on the slopes, ribs and gullies running straight down the fall line: detail the half-km data has not
//               got, laid on a loose lattice of points each with its own downhill way, so no ring or seam shows
//   4. ease     all of it eased into the plain land by how mountainous the country is (land.mtn): no wall, no moat
//   5. volcanoes each one made a clean cone in its true place (wa/data/landmarks.json), taller and smoother than
//               the data: Rainier a broad dome, Adams flat-topped, Baker and Hood sharp, Glacier Peak among the crest's
//               ridges, St Helens cut off with its crater open to the north; radial flutes down every flank, and the
//               ice on them marked for the paint
// The page then cuts the roads, the rivers and the shores into it (land.js).
//
// THE PAINT colours mountain country as a model maker would: the land cover's forest, cooled on north faces and
// warmed on south ones, lit along the ridges and darkened down the gullies; a pale band of meadow and larch above
// the trees; warm granite on the steep ground, with a faint banding of strata in it; snow by height, by the way a
// slope faces and lower in the gullies; the volcanoes' glaciers, streaked down their fall lines; and close up, fine
// gouges down every slope, as a carver's tool leaves them, finer than the land's half-km points can hold. It reads the
// style's own picture: R how far a spot stands over the ground round it (0.5 level), G the volcanoes' ice, B bare
// pumice (St Helens), A how far the spot is a volcano's.
//
//   info: { id, name, blurb }
//   shape(ctx) -> Float32Array on G: the land's heights before the page cuts roads, water and shores into them (the
//     style's own array, filled again at each call: read it before calling again)
//   paint: { glsl, uniforms, map }: the colouring of mountain country (ground.js's hook)
//   RELIEF: every number of the look (the paint's colours are with its uniforms)
import * as THREE from 'three';
import { ink } from '../sky.js';
import { clamp, smooth, blur, minFilter, maxFilter, at, noise } from '../fields.js';
import { KIND } from '../water.js';

export const info = { id: 'relief', name: 'Carved relief', blurb: 'The real ridges and valleys, cleaned up and stood tall, like a museum relief model' };

// every number that shapes the mountains, and under `paint` the paint's numbers
export const RELIEF = {
  mtn: [0.04, 0.6],                                    // how mountainous (land.mtn) a cell must be for the style to touch it, and to have all of it
  clean: 2.2,                                          // (cells) the land smoothed this much first
  grain: [0.2, 0.75],                                  // and this much of what that took off given back, on a valley's floor and at its tops: clean floors, and the data's own crisper tops
  reach: 4,                                            // (km) a valley's floor and its tops: the lowest and highest ground within about this
  stand: 1.45,                                         // the height over the valley floor is multiplied by this
  floor: 1.8,                                          // and bent within its valley by a power of this at the floor, easing to 1 at the tops: the floors flattened and widened into U shapes
  crest: [0.6, 0.25],                                  // the crests: from this share of the way up from the floor to the tops, the ground stood up by as much again as this share of the valley's depth
  river: 1.6,                                          // (km) beside a river or a lake the style's part fades to nothing over this
  ridge: 1.1,                                          // how strongly the paint is told a spot stands over the ground round it
  flute: {                                             // ribs and gullies down the slopes
    lattice: 6,                                        // (cells: 3 km) the loose lattice of points, each with its own downhill way
    across: 1.1, along: 4,                             // (km) the noise's bump across the slope and down it: long gullies, close together
    depth: 0.4,                                        // (map units) how deep, on a full slope
    slope: [0.25, 1.2],                                // (map units a km) no flutes on ground flatter than the first, all of them from the second
  },
  // THE VOLCANOES, by their names in landmarks.json. reach: (km) the cone's foot; tall: its top over the true height
  // (lifted); round, fall: its profile, (1 - s^round)^fall at s of the way out (round over 1 gives a rounder top, fall
  // over 1 a concave flank); flutes: how many round it, and how deep (a share of the cone's height); ice: (s) the
  // glaciers' edge between the first and the second, wandering with `lobes` (how many long and short glaciers round it,
  // over six); streaks: how close the paint's streaks down the ice are
  volcanoes: {
    'Mount Rainier': { reach: 20, tall: 1.05, round: 1.8, fall: 2.1, flutes: 18, flute: 0.05, ice: [0.3, 0.58], lobes: 2.2, streaks: 4 },
    'Mount Adams': { reach: 16, tall: 1.04, round: 2.6, fall: 2.4, flutes: 15, flute: 0.045, ice: [0.22, 0.4], lobes: 1.8, streaks: 3.5 },
    'Mount Baker': { reach: 13, tall: 1.08, round: 1.3, fall: 1.9, flutes: 14, flute: 0.05, ice: [0.28, 0.5], lobes: 1.8, streaks: 3 },
    'Glacier Peak': { reach: 9, tall: 1.06, round: 1.2, fall: 1.8, flutes: 11, flute: 0.05, ice: [0.24, 0.44], lobes: 1.5, streaks: 2.5 },
    'Mount Hood': { reach: 12, tall: 1.06, round: 1.05, fall: 1.6, flutes: 14, flute: 0.05, ice: [0.22, 0.4], lobes: 1.6, streaks: 3 },
    // St Helens: its cone drawn whole as `whole` m, then cut off at its true height; a crater `crater` km across the
    // top, its floor `deep` m under the rim, open `open` degrees either side of north, the breach falling away north;
    // bare grey pumice to `bare` (s), and the blast's fan north of it
    'Mount St. Helens': { reach: 13, tall: 1, round: 1.25, fall: 1.8, flutes: 14, flute: 0.04, ice: [0.04, 0.14], lobes: 1.5, streaks: 2.5, whole: 3000, crater: 3.2, deep: 500, open: 32, bare: [0.4, 0.7] },
  },
  blend: 0.8,                                          // (map units) how softly a cone meets the ridges round it
  valleys: [3, 0.5],                                   // (km) on a cone's flanks, the land's own valleys (what lies under the land blurred over this) are kept this much
  paint: {                                             // the paint's numbers that are not colours
    snowLine: [2250, 1800, 260, 480],                  // (m) the snow line on the dry east and the wet west; how far lower a north face has it; how far noise moves it
    gully: 700,                                        // (m) how far higher the snow line is on a sharp ridge (and a little lower down a gully)
    rockFrom: [0.5, 0.72],                             // the slope from which rock shows, and at which it is all rock
    meadowDeep: 330,                                   // (m) how far under the snow line the meadow reaches
    carve: 0.34,                                       // how much lighter a ridge is painted, and darker a gully
    strata: [140, 0.12, 0.18],                         // (m) a band of rock's thickness; how far one band differs from the next; how dark the seam between them
    gouge: [2, 0.22, 1.4, 0.45, 0.1],                  // the gouges close up: (km) the squares each has its own from; how far apart across the slope, and how long down it; how much lighter and darker; (km) a pixel's size on the ground by which they are gone
  },
};

// ── the shape ─────────────────────────────────────────────────────────────────
const smax = (a, b, k) => { const d = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + d * d * k / 4; };
const smin = (a, b, k) => -smax(-a, -b, k);
const own = { data: null, filter: 'linear' };          // (the style's own picture: four bytes a cell, filled by shape)
let room = null;                                       // (shape's own fields, kept from one call to the next: no new megabytes each time)

export function shape(ctx) {
  const { G: { w, h, cell }, base, mtn, landMask, landmarks, lift, xOf, zOf, shore } = ctx, n = w * h, R = RELIEF;
  if (!room || room.n !== n) room = { n, share: new Float32Array(n), y: new Float32Array(n), ice: new Float32Array(n), cone: new Float32Array(n), bare: new Float32Array(n) };
  const { share, y, ice, cone, bare } = room;
  share.fill(0); ice.fill(0); cone.fill(0); bare.fill(0);
  for (let k = 0; k < n; k++) if (landMask[k] > 0 && mtn[k] > R.mtn[0]) share[k] = smooth(R.mtn[0], R.mtn[1], mtn[k]);

  // 1, 2. CLEAN AND CARVE. A valley's floor and its tops are found on a grid half as fine (a km a cell: four times
  // quicker, and they are slow-changing things), then each spot's height over the floor is stood up and bent
  const S = blur(base, w, h, R.clean);
  const cw = w / 2, ch = h / 2, top = new Float32Array(cw * ch), bottom = new Float32Array(cw * ch);
  for (let j = 0, c = 0; j < ch; j++) for (let i = 0, k = 2 * j * w; i < cw; i++, c++, k += 2) {
    top[c] = Math.max(S[k], S[k + 1], S[k + w], S[k + w + 1]); bottom[c] = Math.min(S[k], S[k + 1], S[k + w], S[k + w + 1]);
  }
  const lo = blur(minFilter(bottom, cw, ch, R.reach, 1), cw, ch, R.reach), hi = blur(maxFilter(top, cw, ch, R.reach, 1), cw, ch, R.reach);
  for (let j = 0, k = 0; j < h; j++) {
    const fj = clamp((j - 0.5) / 2, 0, ch - 1), j0 = Math.min(ch - 2, Math.floor(fj)), v = fj - j0, o = j0 * cw;   // (a cell's centre, counted in the coarse grid's cells)
    for (let i = 0; i < w; i++, k++) {
      if (share[k] === 0) { y[k] = base[k]; continue; }
      const fi = clamp((i - 0.5) / 2, 0, cw - 1), i0 = Math.min(cw - 2, Math.floor(fi)), u = fi - i0, c = o + i0;
      const floor = (lo[c] * (1 - u) + lo[c + 1] * u) * (1 - v) + (lo[c + cw] * (1 - u) + lo[c + cw + 1] * u) * v;
      const span = (hi[c] * (1 - u) + hi[c + 1] * u) * (1 - v) + (hi[c + cw] * (1 - u) + hi[c + cw + 1] * u) * v - floor, over = S[k] - floor;
      if (over <= 0 || span < 1e-3) { y[k] = S[k] + R.grain[0] * (base[k] - S[k]); continue; }
      // (t^q, q falling from floor - 1 at the floor to 0 at the tops: the floor flattened and widened, the upper walls
      // left as steep as the data has them; and the last stretch below the tops stood up again, along the whole of a
      // ridge alike, so the crests are sharp lines and not a crowd of points)
      const t = Math.min(1, over / span), crest = Math.max(0, (t - R.crest[0]) / (1 - R.crest[0]));   // (steepest at the very top: a crease, not a dome)
      y[k] = floor + R.stand * (over * Math.pow(t, (R.floor - 1) * (1 - t)) + R.crest[1] * span * crest * crest + (R.grain[0] + (R.grain[1] - R.grain[0]) * t) * (base[k] - S[k]));
    }
  }

  // 3. FLUTES: the lattice's points, each with the way downhill there (read off the cleaned land, stood up as the rest)
  const F = R.flute, L = F.lattice, nw = Math.ceil(w / L) + 1, nh = Math.ceil(h / L) + 1;
  const ax = new Float32Array(nw * nh), az = new Float32Array(nw * nh), seed = new Float32Array(nw * nh);
  for (let b = 0, m = 0; b < nh; b++) for (let a = 0; a < nw; a++, m++) {
    const i = clamp(a * L, 1, w - 2), j = clamp(b * L, 1, h - 2), k = j * w + i;
    const gx = S[k + 1] - S[k - 1], gz = S[k + w] - S[k - w], len = Math.sqrt(gx * gx + gz * gz);
    const turn = noise.value(a * 0.71, b * 0.71, 9) * 6.283;            // (a flat place has no downhill: any way will do)
    ax[m] = len > 1e-4 ? -gx / len : Math.cos(turn); az[m] = len > 1e-4 ? -gz / len : Math.sin(turn);
    seed[m] = noise.value(a * 3.1 + 0.5, b * 3.1 + 0.5, 4) * 97;
  }
  for (let j = 1; j < h - 1; j++) for (let i = 1, k = j * w + 1; i < w - 1; i++, k++) {
    if (share[k] === 0) continue;
    const gx = R.stand * (S[k + 1] - S[k - 1]) / (2 * cell), gz = R.stand * (S[k + w] - S[k - w]) / (2 * cell);
    const amp = F.depth * share[k] * smooth(F.slope[0], F.slope[1], Math.sqrt(gx * gx + gz * gz));
    if (amp < 1e-3) continue;
    const fa = i / L, fb = j / L, a0 = Math.floor(fa), b0 = Math.floor(fb);
    let u = fa - a0, v = fb - b0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    let sum = 0, weights = 0;
    for (let c = 0; c < 4; c++) {
      const a = a0 + (c & 1), b = b0 + (c >> 1), m = b * nw + a, wt = (c & 1 ? u : 1 - u) * (c >> 1 ? v : 1 - v);
      if (wt === 0) continue;
      const px = (i - a * L) * cell, pz = (j - b * L) * cell, across = (pz * ax[m] - px * az[m]) / F.across, down = (px * ax[m] + pz * az[m]) / F.along;
      sum += wt * (0.5 - Math.abs(2 * noise.value(across + seed[m], down, 1) - 1)); weights += wt * wt;   // (folded: a sharp rib where the noise is a half, a rounded gully either side)
    }
    y[k] += amp * sum / Math.sqrt(weights);                            // (over the root: two patterns half and half are flatter than either alone)
  }

  // 4. EASE into the plain land by how mountainous the country is
  for (let k = 0; k < n; k++) y[k] = base[k] + (y[k] - base[k]) * share[k];

  // 5. THE VOLCANOES
  if (!own.data) own.data = new Uint8Array(4 * n);
  const broad = blur(y, w, h, R.valleys[0] / cell), slots = 'ABCDEF'.split('').map((c) => paint.uniforms[`kVolc${c}`].value);
  for (const peak of (landmarks && landmarks.peaks) || []) {
    const V = R.volcanoes[peak.name]; if (!V || peak.kind !== 'volcano') continue;
    const cx = peak.x, cz = peak.z, reach = V.reach;
    if (slots.length) slots.shift().set(cx, cz, reach, V.streaks);
    let foot = 0;                                                      // the ground round its foot
    for (let q = 0; q < 32; q++) foot += at(y, { w, h, cell }, cx + reach * Math.cos(q * 0.196), cz + reach * Math.sin(q * 0.196)) / 32;
    const peakY = Math.max(lift((V.whole || peak.elev) * V.tall), foot + 1), cut = V.whole ? lift(peak.elev) : Infinity, span = peakY - foot;
    const i0 = Math.max(1, Math.floor((cx - reach - xOf(0)) / cell)), i1 = Math.min(w - 2, Math.ceil((cx + reach - xOf(0)) / cell));
    const j0 = Math.max(1, Math.floor((cz - reach - zOf(0)) / cell)), j1 = Math.min(h - 2, Math.ceil((cz + reach - zOf(0)) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * w + i, dx = xOf(i) - cx, dz = zOf(j) - cz, r = Math.sqrt(dx * dx + dz * dz), s = r / reach;
      if (s >= 1) continue;
      // the cone, and its flutes: ribs round it, wavering, deepest halfway down
      const turn = Math.atan2(dz, dx), wave = noise.value(Math.cos(turn) * 1.6 + 5, Math.sin(turn) * 1.6 + s * 2.5, 7);
      const g = Math.abs(2 * ((turn / 6.2832 * V.flutes + 1.2 * wave + 100) % 1) - 1), rib = g * g - 1 / 3;   // (g: 1 on a rib, 0 down the middle of a gully)
      let c = foot + span * Math.pow(1 - Math.pow(s, V.round), V.fall) + V.flute * span * rib * smooth(0.05, 0.25, s) * (1 - smooth(0.5, 0.95, s));
      c += R.valleys[1] * Math.min(0, y[k] - broad[k]) * smooth(0.15, 0.5, s);   // (the land's own valleys kept down its flanks, where its rivers run: no slot cut into a smooth cone)
      if (V.whole) {                                                   // ST HELENS: cut off, a crater in its top, breached to the north
        const floorY = cut - lift(V.deep), rim = V.crater / 2;
        c = smin(c, cut, 0.6);
        c = smin(c, floorY + (cut - floorY) * Math.pow(Math.min(1, r / rim), 2.5), 0.4);
        const north = -dz / Math.max(r, 1e-3), open = smooth(Math.cos((V.open + 14) * Math.PI / 180), Math.cos((V.open - 6) * Math.PI / 180), north);
        const ramp = floorY - Math.max(0, r - 0.3 * rim) * 0.55;          // (the breach: the crater floor falling away north)
        c += (Math.min(c, ramp) - c) * open * (1 - smooth(0.45, 0.8, s));
      }
      const inner = 1 - smooth(0.3, 0.8, s), land = y[k] + (Math.min(y[k], c) - y[k]) * inner;   // (the data's own bumps on its upper flanks taken down under the cone)
      y[k] = smax(land, c, R.blend * (1 - s) + 0.05);
      // the ice, for the paint: 1 near the top, a half at the glaciers' edge (further down the gullies than the ribs,
      // and the ribs bare where they stand out), nothing where the meadow round them ends
      const lobe = noise.value(Math.cos(turn) * V.lobes + 11, Math.sin(turn) * V.lobes + 3, 13);   // (some glaciers long, some short)
      const edge = (s + 0.08 * (0.5 - g) - V.ice[0]) / (V.ice[1] - V.ice[0]) - 1.2 * (lobe - 0.5);
      ice[k] = Math.max(ice[k], clamp(1 - 0.5 * edge, 0, 1) - 0.4 * smooth(0.72, 0.95, g) * smooth(0.1, 0.22, s) * smooth(0.4, 0.9, edge));
      cone[k] = Math.max(cone[k], 1 - smooth(0.85, 1, s));
      if (V.bare) bare[k] = Math.max(bare[k], Math.max(1 - smooth(V.bare[0], V.bare[1], s), smooth(0.2, 0.6, -dz / Math.max(r, 1e-3)) * (1 - smooth(0.6, 1, s))));   // (St Helens: grey pumice, and the blast's fan to the north)
    }
  }
  // back to the plain land beside rivers and lakes (the page cuts a canyon there anyway, but not in the first km or
  // two of a river, which may rise high on a volcano's flank)
  for (let k = 0; k < n; k++) if (shore.d[k] < R.river && (shore.kind[k] === KIND.river || shore.kind[k] === KIND.lake)) y[k] = base[k] + (y[k] - base[k]) * smooth(0, R.river, Math.max(0, shore.d[k]));

  // the style's own picture: how far each spot stands over the ground a km round it, the ice, bare pumice, the volcanoes
  const px = own.data, two = 2 * w;
  for (let k = 0; k < n; k++) {
    const raised = k >= two && k < n - two ? y[k] - 0.25 * (y[k - 2] + y[k + 2] + y[k - two] + y[k + two]) : 0;
    px[4 * k] = clamp(0.5 + R.ridge * raised, 0, 1) * 255 + 0.5;       // (a Uint8Array keeps the whole part: + 0.5 rounds)
    px[4 * k + 1] = ice[k] * 255 + 0.5; px[4 * k + 2] = bare[k] * 255 + 0.5; px[4 * k + 3] = cone[k] * 255 + 0.5;
  }
  return y;
}

// ── the paint ─────────────────────────────────────────────────────────────────
const V2 = (a, b) => new THREE.Vector2(a, b), V3 = (a, b, c) => new THREE.Vector3(a, b, c), V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d), P = RELIEF.paint;
export const paint = {
  map: own,
  uniforms: {
    kRock: { value: ink('#aca69e') }, kRockDark: { value: ink('#5e5853') },   // granite in the light, and in its cracks
    kMeadow: { value: ink('#a6c46c') }, kLarch: { value: ink('#cdb968') },     // the band above the trees: green meadow on the wet side, larch and dry grass on the east
    kSnow: { value: ink('#f1f5fa') }, kIce: { value: ink('#cfe2f0') },         // snow on the level; the glaciers' blue in their cracks
    kPumice: { value: ink('#b9ae9c') },                                         // St Helens' bare grey pumice and ash
    kCool: { value: V3(0.86, 0.95, 1.08) }, kWarm: { value: V3(1.1, 1.04, 0.88) },   // a forest's colour times these on a north face and a south one
    kSnowLine: { value: V4(...P.snowLine) }, kRockFrom: { value: V2(...P.rockFrom) },
    kCarve: { value: V4(P.carve, P.gully, P.meadowDeep, P.gouge[3]) }, kStrata: { value: V3(...P.strata) }, kGouge: { value: V4(P.gouge[0], P.gouge[1], P.gouge[2], P.gouge[4]) },
    // the volcanoes (x, z, reach, how many streaks round): set by shape from the landmarks; a slot with none is far off the map
    ...Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((c) => [`kVolc${c}`, { value: V4(1e4, 1e4, 1, 1) }])),
  },
  glsl: /* glsl */`
    uniform vec3 kRock, kRockDark, kMeadow, kLarch, kSnow, kIce, kPumice, kCool, kWarm, kStrata;
    uniform vec4 kCarve, kGouge, kSnowLine, kVolcA, kVolcB, kVolcC, kVolcD, kVolcE, kVolcF; uniform vec2 kRockFrom;
    vec4 reliefNearer(vec2 p, vec4 a, vec4 b) { return length(p - a.xy) / a.z < length(p - b.xy) / b.z ? a : b; }
    // one corner's gouges: long grooves down the slope, measured from the corner (c, in kGouge.x km squares) so the way
    // down may turn from place to place without the grooves far off swinging round with it
    float reliefGroove(vec2 p, vec2 c, vec2 down) {
      vec2 d = p - c * kGouge.x;
      return 1.0 - abs(2.0 * vnoise(vec2(dot(d, vec2(-down.y, down.x)) / kGouge.y + hash(c) * 37.0, dot(d, down) / kGouge.z)) - 1.0);
    }
    vec3 rangePaint(vec3 cover, float y, float metres, float slope, vec3 n, vec2 p, float mtn, vec4 own) {
      float crag = gGrain.a, glacier = iceIn(cover), ridge = own.r * 2.0 - 1.0, volcano = own.a;
      // (the nearest volcano, by how far out on it this is: its streaks run from its top, by the way to it alone, so they fan out)
      vec4 v = reliefNearer(p, reliefNearer(p, reliefNearer(p, kVolcA, kVolcB), reliefNearer(p, kVolcC, kVolcD)), reliefNearer(p, kVolcE, kVolcF));
      vec2 d = p - v.xy; float outward = length(d) / v.z;
      float streak = mix(0.5, vnoise(d / max(length(d), 1e-3) * v.w + outward * 1.3), smoothstep(0.03, 0.12, outward));
      // the forest as a model maker paints it: cooler on a north face, warmer on a south one, lit on the ridges, dark down the gullies
      float facing = -n.z / max(length(n.xz), 1e-3) * smoothstep(0.04, 0.25, slope);
      vec3 c = cover * mix(vec3(1.0), facing > 0.0 ? kCool : kWarm, abs(facing));
      c *= (1.0 + ridge * kCarve.x) * (1.0 + 0.22 * smoothstep(0.25, 0.6, ridge));   // (and a crisp light along the sharpest crests)
      // the snow line: lower on the wet west, on north faces and down the gullies; broken by noise. None by height on a
      // volcano: its glaciers are the shape's (own.g: a half at their edge), lobed by the streaks, with meadow round them
      float line = mix(kSnowLine.x, kSnowLine.y, gWet) + kSnowLine.z * n.z + kSnowLine.w * (fbm(p / 3.3) - 0.5) + 160.0 * (crag - 0.5) + kCarve.y * clamp(ridge, -0.25, 0.6);   // (not much lower in a hollow: or every small one holds a fleck of white)
      float snow = smoothstep(line - 60.0, line + 90.0, metres) * (1.0 - volcano);
      float ice = smoothstep(0.47, 0.53, own.g + 0.12 * (streak - 0.5));
      // the band above the trees: meadow on the wet side, larch gold on the dry
      float band = mix(smoothstep(line - kCarve.z, line - 60.0, metres), smoothstep(0.04, 0.4, own.g) * (1.0 - ice), volcano);
      vec3 meadow = mix(kLarch, kMeadow, gWet) * (0.84 + 0.32 * gGrain.g);
      c = mix(c, meadow, 0.65 * band * (1.0 - glacier));
      // rock on the steep ground, banded with strata (the seam between bands kept a pixel or two wide at any distance)
      float alpine = max(band, smoothstep(line - 60.0, line + 200.0, metres)) * (1.0 - volcano);   // (above the trees the rock comes through on gentler ground)
      float rock = smoothstep(kRockFrom.x - 0.14 * alpine, kRockFrom.y - 0.1 * alpine, slope + 0.16 * (crag - 0.5)) * mix(1.0 - 0.9 * gCover.r, 1.0, band);
      float layer = (metres + 70.0 * fbm(p / 5.0)) / kStrata.x, seam = 1.0 - smoothstep(0.0, 1.5 * fwidth(layer) + 0.04, abs(fract(layer) - 0.5) * 2.0 - 0.9);
      vec3 stone = mix(kRockDark, kRock, 0.45 + 0.55 * crag) * (1.0 + kStrata.y * (mod(floor(layer), 2.0) - 0.5)) * (1.0 - kStrata.z * (1.0 - seam)) * (1.0 + 0.25 * ridge);
      c = mix(c, stone, rock);
      c = mix(c, kPumice * (0.8 + 0.4 * crag) * (1.0 + 0.2 * ridge), own.b);
      #ifndef LITE
      // close up, gouges down the fall line, as a carver's tool leaves them: the four corners round the spot blended,
      // faded out before they are small enough on screen to shimmer
      float near = (1.0 - smoothstep(kGouge.w * 0.5, kGouge.w, length(fwidth(p)))) * smoothstep(0.12, 0.4, slope);
      if (near > 0.0) {
        vec2 down = n.xz / max(length(n.xz), 1e-3), q = p / kGouge.x, c0 = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
        float g = mix(mix(reliefGroove(p, c0, down), reliefGroove(p, c0 + vec2(1.0, 0.0), down), f.x), mix(reliefGroove(p, c0 + vec2(0.0, 1.0), down), reliefGroove(p, c0 + vec2(1.0, 1.0), down), f.x), f.y);
        float spread = sqrt(((1.0 - f.x) * (1.0 - f.x) + f.x * f.x) * ((1.0 - f.y) * (1.0 - f.y) + f.y * f.y));   // (four patterns blended are flatter than one: stretched back)
        c *= 1.0 + kCarve.w * near * clamp((g - 0.55) / spread, -1.0, 1.0);
      }
      #endif
      // snow on all but the steepest rock, the ice likewise; the glaciers bluer down their streaks
      float whiteness = max(snow * (1.0 - 0.85 * smoothstep(kRockFrom.y - 0.12, kRockFrom.y + 0.08, slope + 0.25 * max(ridge, 0.0))), ice * (1.0 - 0.3 * smoothstep(kRockFrom.y + 0.1, kRockFrom.y + 0.3, slope)));   // (the volcanoes' ice holds on their steep tops)
      vec3 white = mix(kIce, kSnow, mix(1.0, 0.6 + 0.4 * smoothstep(0.25, 0.7, streak + 0.3 * ridge), volcano));
      c = mix(c, white, whiteness);
      return mix(c, cover, glacier * (1.0 - whiteness));
    }`,
};
