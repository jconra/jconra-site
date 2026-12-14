// THE MAP'S OWN CHECKS: things that must be true of the water and the land whatever is drawn on them, looked at
// again every time the page is opened with ?probe. Each check is one line of the answer: what was looked at, whether
// it held, what was found and what was wanted. Places are given as latitude, longitude and looked up on the map.
//
//   runChecks(app) -> [{ name, ok, got, want }]      (app: at least { water, land }, and style to say which range style is on)
//
// The checks of the land's heights against real places (Rainier, the passes, the Gorge) are made for the plain style,
// which leaves the land as the guide has it; under any other style they are left out, and the answer says so.
// Heights are asked for in true metres and lifted as the map now lifts them, and the leeway in map units is set on the
// curve the map was first drawn with and follows the relief (proj.js's tallness), so each check means the same at any
// relief the panel offers.
import { RGBAFormat, UnsignedByteType, LinearFilter, ClampToEdgeWrapping } from 'three';
import { G, toMap, lift, unlift, tallness, xOf, zOf } from './proj.js';
import { at } from './fields.js';
import { KIND } from './water.js';

const NAMES = ['land', 'sea', 'lake', 'river'];
const km = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fix = (v, places = 2) => +v.toFixed(places);
const sameRoad = (ref, want) => ref.replace(/[^A-Za-z0-9]/g, '').toUpperCase() === want.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

// THE PLACES (latitude, longitude). The three marked * are not where they were first put: 47.95, -120.30 is a 940 m
// ridge 7 km west of Lake Chelan, 45.70, -121.60 the Oregon slope 1.5 km south of the Columbia, and 46.946, -119.987
// the Columbia's west bank at Vantage, 40 m from the water (the guide heights round each say so). Each was moved
// onto the middle of its water
const CHELAN = [48.00, -120.25], GORGE_AT = [45.714, -121.60];
const KINDS = [
  ['Puget Sound', 47.62, -122.45, KIND.sea], ['the Pacific', 47.30, -124.90, KIND.sea],
  ['Lake Washington', 47.62, -122.26, KIND.lake], ['Lake Chelan *', ...CHELAN, KIND.lake],
  ['the Columbia at Vantage *', 46.946, -119.975, KIND.river], ['the Columbia in the Gorge *', ...GORGE_AT, KIND.river],
  ['Seattle', 47.61, -122.33, KIND.land], ['Mount Rainier', 46.85, -121.76, KIND.land],
];
const RAINIER = [46.8523, -121.7603];
const PEAKS = [['Rainier', 46.8523, -121.7603], ['Glacier Peak', 48.1125, -121.1139], ['Mount Olympus', 47.8013, -123.7108], ['Mount Stuart', 47.4751, -120.9024]];
const PLAINS = [['Seattle', 47.61, -122.33], ['Olympia', 47.04, -122.90], ['Moses Lake', 47.13, -119.28], ['the Tri-Cities', 46.23, -119.15]];
// each pass: the road, the pass, the true height its top must lie between (m: on the first curve, 2.3 to 3.6, 3.3 to
// 4.8, 3.7 to 5.4 and 4.8 to 6.9 map units), and the stretch looked at: between two towns, or (a number) within that many km of the pass
const PASSES = [
  ['I-90', 'Snoqualmie Pass', 47.4245, -121.4138, 760, 1120, [[47.495, -121.787], [47.195, -120.94]]],
  ['US-2', 'Stevens Pass', 47.7448, -121.0890, 1040, 1420, 25],
  ['US-12', 'White Pass', 46.6387, -121.3915, 1150, 1560, 25],
  ['SR-20', 'Washington Pass', 48.5246, -120.6494, 1420, 1900, 25],
];
const RAINIER_LEAST = 3800;                            // (m) Rainier's top cell, smoothed, stands at least this high (18 map units on the first curve)
const ROAD_OFF = 0.15, RIVER_OVER = 0.5;               // (map units on the first curve) how far the ground may leave a highway's height, and stand over a river's line
// THE GORGE, Bonneville to The Dalles: the river must stay under lift(`low` m) all the way while the ground `aside` km
// north and south of it stands over lift(`high` m) at more than half the points. (`high` was first 675 m, 2 map units on
// the first curve: but the true ground 6 km from the river is that high at only 3 points in 73 on the north side and
// 15 on the south, in the guide itself. 220 m is what the real walls clear; the count over 675 m is still reported)
const GORGE = { from: [45.6443, -121.9406], to: [45.614, -121.134], aside: 6, high: 220, first: 675, low: 60 };

export function runChecks(app) {
  const { water, land } = app, { F } = water, n = G.w * G.h, out = [];
  const say = (name, ok, got, want) => out.push({ name, ok: !!ok, got, want });
  const spot = (lat, lon) => toMap(lon, lat);

  // ── the water ──
  { let worst = 0, where = '';
    for (const r of water.rivers) for (let p = 1; p < r.level.length; p++) if (r.level[p] - r.level[p - 1] > worst) { worst = r.level[p] - r.level[p - 1]; where = r.name; }
    say('no river rises on its way down', worst <= 1e-6, worst ? `${where} rises ${fix(worst, 4)}` : `none of ${water.rivers.length} rises`, 'no rise at all'); }
  { let worst = 0, where = '', met = 0;
    for (const r of water.rivers) { if (r.mouth !== 'river') continue; met++; const gap = Math.abs(r.level[r.level.length - 1] - water.rivers[r.parent].level[r.joins]); if (gap > worst) { worst = gap; where = r.name; } }
    const ends = {}; for (const r of water.rivers) ends[r.mouth] = (ends[r.mouth] || 0) + 1;
    say('every tributary meets its parent at the parent\'s level', worst <= 0.05, `${met} tributaries, the worst ${fix(worst, 4)} apart${where ? ' (' + where + ')' : ''}; rivers ending in: ${Object.entries(ends).map(([k, v]) => `${k} ${v}`).join(', ')}`, 'within 0.05'); }
  { const lost = water.odd.filter((o) => o.what === 'parent'), deep = water.odd.filter((o) => o.what === 'climb');
    say('every river finds the river it is said to run into', lost.length === 0, lost.length ? lost.map((o) => o.text).join('; ') : 'all do', 'all of them');
    // (a river is never let rise, so where its line climbs it is cut through the ground: the data's to mend. Up to some 70 m
    // it is only a canyon narrower than the guide's half-km cells can show; beyond the state's line it is noted, not failed)
    const bad = deep.filter((o) => o.by > 100 && at(land.inWA, G, o.at[0], o.at[1]) > 0.5);
    say('no river in Washington is cut deep under the guide\'s ground', bad.length === 0, deep.length ? deep.map((o) => o.text).join('; ') : 'none is', 'none by over 100 m inside the state'); }
  { let tilted = 0, seaOff = 0, wrongSide = 0, lakeTexels = 0;
    for (let k = 0; k < F.w * F.h; k++) {
      const kind = water.kind[k];
      if (kind === KIND.lake) { lakeTexels++; if (!water.lakes[water.lakeOf[k] - 1].levels.includes(water.level[k])) tilted++; }
      if (kind === KIND.sea && water.level[k] !== 0) seaOff++;
      if (kind ? water.sdf[k] > 0 : water.sdf[k] <= 0) wrongSide++;
    }
    const split = water.lakes.filter((l) => l.levels.length > 1).map((l) => `${l.name} (${l.levels.map((v) => Math.round(unlift(v))).join(', ')} m)`);
    say('every lake is flat', tilted === 0, `${tilted} of ${lakeTexels} lake texels off their lake's level (${water.lakes.length} lakes)` + (split.length ? `; in separate pieces at levels of their own: ${split.join('; ')}` : ''), '0 off');
    say('the sea is at 0', seaOff === 0, `${seaOff} sea texels not at 0`, '0');
    say('the shore distance is under 0 on water and over 0 on land', wrongSide === 0, `${wrongSide} texels on the wrong side`, '0'); }

  // ── the land against the water ──
  { let low = 0, off = 0, lost = 0, wet = 0;
    for (let j = 0, k = 0; j < G.h; j++) for (let i = 0; i < G.w; i++, k++) {
      const x = xOf(i), z = zOf(j), y = land.H[k];
      if (!(y === y) || !(land.shade[k] === land.shade[k]) || !(land.normal[3 * k + 1] > 0)) lost++;
      if (water.kindAt(x, z)) { wet++; if (y !== water.levelAt(x, z)) off++; } else if (water.sdfAt(x, z) <= 0.6 && y < water.levelAt(x, z)) low++;
    }
    say('no land within 0.6 km of water lies below it', low === 0, `${low} cells`, '0');
    say('every cell on water holds its water\'s level', off === 0, `${off} of ${wet} cells on water`, '0');
    say('every cell has a height, a slope and a shade', lost === 0, `${lost} of ${n} without`, '0'); }

  { let worst = 0, where = '';                                            // (asked of every style: this is the canyon a river cuts through whatever is raised across it)
    for (const r of water.rivers) for (let p = r.from || 0; p < r.pts.length; p += 2) {   // (from where the river first shows: above that it is a line on the land, not water)
      const over = land.heightAt(r.pts[p][0], r.pts[p][1]) - r.level[p]; if (over > worst) { worst = over; where = r.name; } }
    const most = RIVER_OVER * tallness();
    say('every river runs at the bottom of its valley', worst <= most, `the ground along a river's line is ${fix(worst, 3)} over the river at most${where ? ' (' + where + ')' : ''}`, `within ${fix(most, 3)}`); }

  // ── known places ──
  for (const [name, lat, lon, kind] of KINDS) {
    const [x, z] = spot(lat, lon), got = water.kindAt(x, z);
    say(`${name} is ${NAMES[kind]}`, got === kind, `${NAMES[got]} (${fix(water.sdfAt(x, z))} km from the shore, water level ${fix(water.levelAt(x, z), 3)})`, NAMES[kind]);
  }
  { const [x, z] = spot(...CHELAN), level = water.levelAt(x, z), want = lift(335);
    say('Lake Chelan stands near its true 335 m', Math.abs(level - want) <= 0.2 * want, fix(level, 3), `${fix(want, 3)} give or take a fifth`); }
  { const [x, z] = spot(...GORGE_AT), level = water.levelAt(x, z);
    say('the Columbia in the Gorge is nearly down at the sea', level < lift(60), fix(level, 3), `under ${fix(lift(60), 3)} (60 m)`); }
  { const mtn = ([name, lat, lon]) => [name, at(land.mtn, G, ...spot(lat, lon))], high = PEAKS.map(mtn), low = PLAINS.map(mtn);
    say('the peaks are mountain country', high.every((p) => p[1] > 0.8), high.map((p) => `${p[0]} ${fix(p[1])}`).join(', '), 'mtn over 0.8 at each');
    say('the cities and the basin are not', low.every((p) => p[1] < 0.1), low.map((p) => `${p[0]} ${fix(p[1])}`).join(', '), 'mtn under 0.1 at each'); }

  // ── the plain style's land against real places ──
  const style = app.style && (app.style.info ? app.style.info.id : app.style);
  if (style && style !== 'plain') say('the heights of real places (the plain style only)', true, `left out: the style is "${style}"`, 'the plain style');
  else {
    { const top = spot(...RAINIER), y = land.heightAt(top[0], top[1]); let best = -Infinity, cell = 0;
      for (let k = 0; k < n; k++) if (land.inWA[k] > 0.5 && land.H[k] > best) { best = land.H[k]; cell = k; }
      const off = km(top, [xOf(cell % G.w), zOf(Math.floor(cell / G.w))]);
      say(`Rainier stands ${RAINIER_LEAST} m or more and is the highest ground in Washington`, y >= lift(RAINIER_LEAST) && off <= 2, `${fix(y)} at the summit (${Math.round(unlift(y))} m); the highest cell in Washington, ${fix(best)}, is ${fix(off, 1)} km from it`, `${fix(lift(RAINIER_LEAST))} or more; the highest cell within 2 km`); }
    const off = ROAD_OFF * tallness();
    for (const [ref, pass, lat, lon, loM, hiM, stretch] of PASSES) {
      const lo = fix(lift(loM)), hi = fix(lift(hiM));
      const here = spot(lat, lon), lines = land.roads.filter((r) => sameRoad(r.ref, ref));
      if (!lines.length) { say(`${ref} over ${pass}`, true, `left out: no ${ref} in roads.json`, 'the road'); continue; }
      // the part of the road looked at: within a few km of the pass, or between the two towns (from the point nearest one to the point nearest the other, along the one line that passes both)
      let worst = 0, top = -Infinity, topAt = here, count = 0;
      for (const r of lines) {
        let a = 0, b = r.pts.length - 1;
        if (typeof stretch !== 'number') {
          const ends = stretch.map(([la, lo2]) => { const q = spot(la, lo2); let best = 0; r.pts.forEach((p, m) => { if (km(p, q) < km(r.pts[best], q)) best = m; }); return km(r.pts[best], q) < 5 ? best : -1; });
          if (ends[0] < 0 || ends[1] < 0) continue;
          a = Math.min(...ends); b = Math.max(...ends);
        }
        for (let p = a; p <= b; p++) {
          if (typeof stretch === 'number' && km(r.pts[p], here) > stretch) continue;
          const y = land.heightAt(r.pts[p][0], r.pts[p][1]); count++;
          worst = Math.max(worst, Math.abs(y - r.target[p]));
          if (y > top) { top = y; topAt = r.pts[p]; }
        }
      }
      if (!count) { say(`${ref} over ${pass}`, false, `${ref} does not pass this way`, 'the road over the pass'); continue; }
      say(`${ref} over ${pass}`, worst <= off && top >= lo && top <= hi && km(topAt, here) <= 5,
        `the ground leaves the road's own height by ${fix(worst, 3)} at most over ${fix(count * 0.25, 0)} km; its top, ${fix(top)}, is ${fix(km(topAt, here), 1)} km from the pass`,
        `within ${fix(off, 3)}; a top of ${lo} to ${hi} (${loM} to ${hiM} m) within 5 km of the pass`);
    }
    { // the Gorge: along the Columbia's own line between the points nearest Bonneville and The Dalles
      const from = spot(...GORGE.from), to = spot(...GORGE.to); let river = null, a = 0, b = 0, gap = Infinity;
      for (const r of water.rivers) { let pa = 0, pb = 0; r.pts.forEach((p, m) => { if (km(p, from) < km(r.pts[pa], from)) pa = m; if (km(p, to) < km(r.pts[pb], to)) pb = m; }); const d = km(r.pts[pa], from) + km(r.pts[pb], to); if (d < gap) { gap = d; river = r; a = Math.min(pa, pb); b = Math.max(pa, pb); } }
      let north = 0, south = 0, north2 = 0, south2 = 0, count = 0, highest = 0; const high = lift(GORGE.high), first = lift(GORGE.first);
      for (let p = a; river && p <= b; p += 4) {                           // (every km)
        const [x, z] = river.pts[p], yn = land.heightAt(x, z - GORGE.aside), ys = land.heightAt(x, z + GORGE.aside); count++;
        if (yn > high) north++; if (ys > high) south++; if (yn > first) north2++; if (ys > first) south2++;
        highest = Math.max(highest, river.level[p]);
      }
      say('the Gorge is cut through the Cascades', river && gap < 10 && north > count / 2 && south > count / 2 && highest < lift(GORGE.low),
        river ? `${river.name}, ${count} km: the river at ${fix(highest, 3)} at most; ground over ${fix(high)} (${GORGE.high} m) at ${north} points ${GORGE.aside} km north and ${south} south (over ${fix(first)}, ${GORGE.first} m: ${north2} and ${south2})` : 'no river there',
        `the river under ${fix(lift(GORGE.low), 3)}; ground over ${fix(high)} at more than half the points on each side`); }
  }

  // ── the pictures, and the time it all took ──
  { // (the sizes the shader counts on, and the only kind of picture the weakest machines take at these sizes: bytes,
    // read between texels, clamped at the edges, no smaller copies)
    const size = (t) => `${t.image.width} x ${t.image.height}`, plain = (t) => t.image.data.length === 4 * t.image.width * t.image.height && t.format === RGBAFormat && t.type === UnsignedByteType
      && t.magFilter === LinearFilter && t.minFilter === LinearFilter && !t.generateMipmaps && t.wrapS === ClampToEdgeWrapping && t.wrapT === ClampToEdgeWrapping;
    const good = size(water.tex) === `${F.w} x ${F.h}` && size(land.texA) === `${G.w} x ${G.h}` && size(land.texB) === `${G.w} x ${G.h}` && [water.tex, land.texA, land.texB].every(plain);
    say('the pictures are as the shader expects', good, `water ${size(water.tex)}, land ${size(land.texA)} and ${size(land.texB)}${[water.tex, land.texA, land.texB].every(plain) ? '; all plain bytes, clamped, no smaller copies' : '; NOT all plain bytes, clamped, without smaller copies'}`, `water ${F.w} x ${F.h}, land ${G.w} x ${G.h} twice; four bytes a texel`); }
  { // (told, not judged: a slow machine is not a mistake in the map)
    const most = (ms) => Object.entries(ms).filter(([k, v]) => k !== 'total' && typeof v === 'number').sort((a, b) => b[1] - a[1])[0], st = land.ms.style;
    const told = (name, ms) => `${name} ${ms.total} ms (most of it ${most(ms)[0]}, ${most(ms)[1]})`;
    say('how long the build took', true, `${told('the water', water.ms)}, ${told('the land', land.ms)}${st ? `, ${told('the style', st)}` : ''}`, 'water and land together a second or two; a style well under a second'); }
  return out;
}

