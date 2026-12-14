// FIELDS: the number work on grids that the water, the land and the range styles share. A grid is { w, h, cell }
// over the map's rectangle and a FIELD is a typed array with one value a cell, row by row from the north edge (see
// proj.js). Everything here is plain loops over typed arrays, with nothing random and no canvas, so the same data
// gives the same land in every browser (and in Node, where the tests run). Distances are in CELLS unless a line
// says km; shapes are in map km as the data files give them: a ring is [[x, z], ...] without its first point
// repeated, a polygon is [outer, hole, ...], a line is [[x, z], ...].
//
//   clamp(v, lo, hi), lerp(a, b, t), smooth(lo, hi, v), far(dx, dz)   (smooth: 0 at lo, 1 at hi, eased at both ends;
//     far: the length of a step dx east and dz south)
//   blur(src, w, h, r, passes = 2) -> Float32Array: every cell the mean of the cells within r of it (r may be a
//     fraction), each way, `passes` times over: two passes are close to a Gaussian blur about r cells wide
//   minFilter(src, w, h, r, round = 0), maxFilter(src, w, h, r, round = 0) -> Float32Array: the lowest, the highest
//     value within r cells (a square 2r + 1 cells across), and then `round` cells further along the rows and columns
//     only, which cuts the square's corners off: r 3 with round 2 is close to a circle of 5 cells
//   distance(mask, w, h) -> { d, near }: for every cell how far the nearest cell with mask != 0 is, centre to
//     centre (Float32Array, 0 on the marked cells themselves), and which cell that is (Int32Array of indices).
//     With nothing marked d is Infinity and near -1. (mask: a Uint8Array for choice; another kind works, slower)
//   signedDistance(cover, w, h) -> { sdf, nearIn, nearOut }: how far every cell's centre is from the edge of a
//     shape given as COVER, the share (0..1) of each cell the shape takes up: + outside, - inside, 0 where the edge
//     runs through the centre. Read between cells, its zero line passes where the shape's own edge does, not round
//     the cells' corners. nearIn: for a cell clear of the shape, the nearest cell with any of it (the cell itself
//     anywhere else); nearOut: for a cell wholly inside, the nearest cell not wholly inside. A 0-or-1 mask works too
//   cones(field, w, h, slope): in place, every cell becomes the lowest of field[c] + slope x its distance from c,
//     over every cell c: a cone opening upward stood on every value, and each cell takes the lowest cone over it
//     (Infinity where no cone should stand)
//   coverPolygons(grid, polys) -> Float32Array: the share (0..1) of every cell inside the polygons, by exact areas:
//     a drawing of them with smooth edges. Holes are cut out; polygons that share an edge leave no seam
//   stampPolygons(out, grid, polys, id) -> how many cells: writes id into every cell of `out` whose CENTRE is
//     inside the polygons, so a cell is one polygon's or another's and never a blend of two ids
//   resample(line, step) -> [[x, z], ...]: the line again in equal steps of about `step` km, both ends kept
//   nearLines(grid, x, z, line, reach, coarse = 1) -> { d, at }: for every cell, how far (km) its centre is from the
//     nearest of a set of lines and where along them that is. The lines are given as their points one after another
//     (x, z: Float32Array, km; line: each point's line number, so the last point of one line is not joined to the
//     first of the next), with a point at least every cell. at: the place as a point number with a fraction (12.25
//     is a quarter of the way from point 12 to point 13). Exact within `reach` km of a line; further off it is
//     measured to the nearest point, not to the line between two, and that point is the nearest only to within a
//     cell (or `coarse` cells: the far part is then worked out on a grid that much coarser, which is quicker)
//   coverLines(grid, lines, width) -> Float32Array: the share (0..1) of every cell under lines drawn `width` km thick
//     with round ends (judged by how far the cell's centre is inside the line's edge: right to about a twentieth)
//   at(field, grid, x, z) -> the field read at a place (km), blended from the four cells round it
//   gradient(src, w, h, cell) -> { gx, gz }: the rise of the field per km eastward and southward
//   noise.value(x, z, seed), noise.fbm(x, z, octaves, seed), noise.ridged(x, z, octaves, seed) -> 0..1: smooth
//     noise whose bumps are 1 across (so divide km by the size wanted); fbm adds finer bumps on top, ridged turns
//     them into sharp crests. From whole-number hashing and plain arithmetic only: the same on every machine
import { X0, Z0 } from './proj.js';

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (lo, hi, v) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
export const far = (dx, dz) => Math.sqrt(dx * dx + dz * dz);          // (not Math.hypot: a square root comes out the same in every browser, to the last bit)

// ── blur ──────────────────────────────────────────────────────────────────────
// one box blur along the rows (or, with `down`, along the columns) by a running sum: each cell the mean of the
// cells within r of it. A fraction of r counts the two outermost cells in part; past an edge the edge cell repeats
function box(src, dst, w, h, r, down) {
  const n = Math.floor(r), f = r - n, norm = 1 / (2 * r + 1);
  if (!down) {
    for (let j = 0; j < h; j++) {
      const o = j * w, last = o + w - 1; let sum = 0;
      for (let i = -n; i <= n; i++) sum += src[i < 0 ? o : i >= w ? last : o + i];
      for (let i = 0; i < w; i++) {
        const a = src[i - n - 1 < 0 ? o : o + i - n - 1], b = src[i + n + 1 >= w ? last : o + i + n + 1];
        dst[o + i] = (sum + f * (a + b)) * norm;
        sum += b - src[i - n < 0 ? o : o + i - n];
      }
    }
    return;
  }
  const sum = new Float64Array(w);                                     // one running sum a column, so the rows are still read in order
  for (let j = -n; j <= n; j++) { const o = clamp(j, 0, h - 1) * w; for (let i = 0; i < w; i++) sum[i] += src[o + i]; }
  for (let j = 0; j < h; j++) {
    const o = j * w, oa = Math.max(0, j - n - 1) * w, ob = Math.min(h - 1, j + n + 1) * w, oc = Math.max(0, j - n) * w;
    for (let i = 0; i < w; i++) { const a = src[oa + i], b = src[ob + i]; dst[o + i] = (sum[i] + f * (a + b)) * norm; sum[i] += b - src[oc + i]; }
  }
}

export function blur(src, w, h, r, passes = 2) {
  const out = new Float32Array(src), tmp = new Float32Array(w * h);
  if (r > 0) for (let p = 0; p < passes; p++) { box(out, tmp, w, h, r, false); box(tmp, out, w, h, r, true); }
  return out;
}

// ── lowest and highest nearby ─────────────────────────────────────────────────
// the highest of every run of 2r + 1 values along a line, by van Herk's two running passes over blocks of 2r + 1:
// about three comparisons a value however long the run. `line` holds n values and has r values of -Infinity added at
// each end; a and b are scratch as long as it. The answer for the run that starts at x is the higher of b[x] and a[x + 2r]
function runs(line, n, r, a, b) {
  const span = 2 * r + 1;
  for (let x = 0; x < n; x++) a[x] = x % span === 0 || line[x] > a[x - 1] ? line[x] : a[x - 1];
  for (let x = n - 1; x >= 0; x--) b[x] = x % span === span - 1 || x === n - 1 || line[x] > b[x + 1] ? line[x] : b[x + 1];
}

export function maxFilter(src, w, h, r, round = 0) {
  r = Math.max(0, Math.round(r));
  let out = new Float32Array(src);
  if (r > 0) square(out, w, h, r);
  for (let step = 0, next = round > 0 ? new Float32Array(w * h) : null; step < round; step++) {    // one cell further, along the rows and columns
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
      let v = out[k];
      if (i > 0 && out[k - 1] > v) v = out[k - 1]; if (i < w - 1 && out[k + 1] > v) v = out[k + 1];
      if (j > 0 && out[k - w] > v) v = out[k - w]; if (j < h - 1 && out[k + w] > v) v = out[k + w];
      next[k] = v;
    }
    const was = out; out = next; next = was;
  }
  return out;
}
// the highest within r cells each way, in place: along the rows, then down the columns
function square(out, w, h, r) {
  const k = 2 * r, span = k + 1;
  const line = new Float32Array(w + k).fill(-Infinity), a = new Float32Array(w + k), b = new Float32Array(w + k);
  for (let j = 0; j < h; j++) {                                        // along the rows
    const o = j * w;
    for (let i = 0; i < w; i++) line[r + i] = out[o + i];
    runs(line, w + k, r, a, b);
    for (let i = 0; i < w; i++) out[o + i] = b[i] > a[i + k] ? b[i] : a[i + k];
  }
  // then down the columns, of what the rows gave: the same two running passes, done for every column at once a row
  // at a time, so the memory is still gone through in order. A and B have r rows of -Infinity at each end
  const rows = h + k, A = new Float32Array(rows * w).fill(-Infinity), B = new Float32Array(rows * w).fill(-Infinity);
  for (let y = r; y < h + r; y++) {
    const o = y * w, from = (y - r) * w, fresh = y % span === 0;
    for (let i = 0; i < w; i++) { const v = out[from + i], was = A[o - w + i]; A[o + i] = fresh || v > was ? v : was; }
  }
  for (let y = h + r; y < rows; y++) if (y % span !== 0) for (let i = 0, o = y * w; i < w; i++) A[o + i] = A[o - w + i];
  for (let y = h + r - 1; y >= r; y--) {
    const o = y * w, from = (y - r) * w, fresh = y % span === span - 1;
    for (let i = 0; i < w; i++) { const v = out[from + i], was = B[o + w + i]; B[o + i] = fresh || v > was ? v : was; }
  }
  for (let y = r - 1; y >= 0; y--) if (y % span !== span - 1) for (let i = 0, o = y * w; i < w; i++) B[o + i] = B[o + w + i];
  for (let j = 0; j < h; j++) for (let i = 0, o = j * w, end = (j + k) * w; i < w; i++) out[o + i] = B[o + i] > A[end + i] ? B[o + i] : A[end + i];
}
// (the lowest is the highest of everything turned upside down)
export function minFilter(src, w, h, r, round = 0) {
  const flip = new Float32Array(src.length);
  for (let k = 0; k < flip.length; k++) flip[k] = -src[k];
  const out = maxFilter(flip, w, h, r, round);
  for (let k = 0; k < out.length; k++) out[k] = -out[k];
  return out;
}

// ── distance ──────────────────────────────────────────────────────────────────
// THE DISTANCE TO THE NEAREST MARKED CELL, exactly, in two passes (after Felzenszwalb and Huttenlocher, "Distance
// Transforms of Sampled Functions", 2012), keeping which cell it was. First down the columns: each cell finds the
// nearest marked cell in its own column, above or below. Then along each row: the nearest marked cell of all is in
// one of the row's columns, i' say, at (i - i')² + (that column's own distance)², a parabola in i for each column;
// the answer is the lowest parabola over each cell, found by keeping only the parabolas that are lowest somewhere
export function distance(mask, w, h) {
  const n = w * h, row = h < 32768 ? new Int16Array(n) : new Int32Array(n), below = new Int32Array(w).fill(-1);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) row[k] = mask[k] ? j : j ? row[k - w] : -1;   // the nearest marked row at or above
  for (let j = h - 1; j >= 0; j--) for (let i = 0, k = j * w; i < w; i++, k++) {                                   // or below, if that is nearer
    if (mask[k]) below[i] = j;
    const a = row[k], b = below[i];
    if (b >= 0 && (a < 0 || b - j < j - a)) row[k] = b;
  }
  const d = new Float32Array(n), near = new Int32Array(n);
  const v = new Int32Array(w), from = new Float64Array(w + 1), f = new Float64Array(w);   // v: the columns whose parabolas are lowest somewhere, west to east; from: where each takes over
  for (let j = 0; j < h; j++) {
    const o = j * w; let m = -1;
    for (let i = 0; i < w; i++) {
      const r = row[o + i]; if (r < 0) continue;
      f[i] = (r - j) * (r - j) + i * i;
      if (m < 0) { m = 0; v[0] = i; from[0] = -Infinity; continue; }
      let s = (f[i] - f[v[m]]) / (2 * (i - v[m]));                     // where this column's parabola goes under the last one kept
      while (s <= from[m]) { m--; s = (f[i] - f[v[m]]) / (2 * (i - v[m])); }   // (the last one is lowest nowhere: drop it)
      m++; v[m] = i; from[m] = s;
    }
    if (m < 0) { for (let i = 0; i < w; i++) { d[o + i] = Infinity; near[o + i] = -1; } continue; }
    from[m + 1] = Infinity;
    for (let i = 0, c = 0; i < w; i++) {
      while (from[c + 1] < i) c++;
      const p = v[c], r = row[o + p];
      d[o + i] = Math.sqrt((i - p) * (i - p) + (r - j) * (r - j)); near[o + i] = r * w + p;
    }
  }
  return { d, near };
}

// THE DISTANCE FROM A SHAPE'S EDGE, + outside and - inside, from its cover (the share of each cell it takes up). A
// cell the edge runs through knows where: half covered, the edge is at its centre; three quarters, a quarter of a
// cell beyond it. So such a cell's own distance is 0.5 - cover, and every other cell's is its distance to the nearest
// cell that has an edge in it, plus that cell's own
export function signedDistance(cover, w, h) {
  const n = w * h, mark = new Uint8Array(n), sdf = new Float32Array(n);
  for (let k = 0; k < n; k++) mark[k] = cover[k] > 0 ? 1 : 0;
  const outside = distance(mark, w, h), nearIn = outside.near;
  for (let k = 0; k < n; k++) if (!mark[k]) sdf[k] = nearIn[k] < 0 ? Infinity : outside.d[k] + 0.5 - cover[nearIn[k]];
  for (let k = 0; k < n; k++) mark[k] = cover[k] < 1 ? 1 : 0;
  const inside = distance(mark, w, h), nearOut = inside.near;
  for (let k = 0; k < n; k++) {
    if (!mark[k]) sdf[k] = nearOut[k] < 0 ? -Infinity : 0.5 - cover[nearOut[k]] - inside.d[k];
    else if (cover[k] > 0) sdf[k] = 0.5 - cover[k];
  }
  return { sdf, nearIn, nearOut };
}

// two sweeps, each cell taking the lowest of itself and its neighbours already passed plus the climb from them (the
// eight neighbours: distances come out as steps along rows, columns and diagonals, up to 8% long between those)
export function cones(field, w, h, slope) {
  const a = slope, b = slope * Math.SQRT2;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    let v = field[k];
    if (i > 0 && field[k - 1] + a < v) v = field[k - 1] + a;
    if (j > 0) {
      if (field[k - w] + a < v) v = field[k - w] + a;
      if (i > 0 && field[k - w - 1] + b < v) v = field[k - w - 1] + b;
      if (i < w - 1 && field[k - w + 1] + b < v) v = field[k - w + 1] + b;
    }
    field[k] = v;
  }
  for (let j = h - 1, k = w * h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, k--) {
    let v = field[k];
    if (i < w - 1 && field[k + 1] + a < v) v = field[k + 1] + a;
    if (j < h - 1) {
      if (field[k + w] + a < v) v = field[k + w] + a;
      if (i < w - 1 && field[k + w + 1] + b < v) v = field[k + w + 1] + b;
      if (i > 0 && field[k + w - 1] + b < v) v = field[k + w - 1] + b;
    }
    field[k] = v;
  }
  return field;
}

// ── shapes onto a grid ────────────────────────────────────────────────────────
// POLYGONS AS COVER, by exact areas (the way font drawing does it: after Raph Levien's font-rs, 2016). Every edge of
// every ring is walked down the rows it crosses; in each row the cells it passes through are given the share of
// their area that lies east of it, as a change to a tally kept one row at a time, and a running sum along the row
// then gives every cell east of the edge the whole of it. An edge going south adds and one going north takes away,
// so between a ring's two sides the sum is 1 and outside it 0. Rings are turned the same way round first: an outer
// ring adds, a hole takes away. (What an edge would hand to cells past the east edge is dropped: nothing reads it.)
const SNAP = 0.004;                                                    // cover this near 0 or 1 is rounding left over from the sums: made exact
function addEdge(tally, w, h, x0, y0, x1, y1, sign) {
  if (y0 === y1) return;
  if (y0 > y1) { let t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; sign = -sign; }
  const slope = (x1 - x0) / (y1 - y0);
  let x = x0;
  if (y0 < 0) { x -= y0 * slope; y0 = 0; }
  for (let y = Math.floor(y0), end = Math.min(h, y1); y < end; y++) {
    const dy = Math.min(y + 1, y1) - Math.max(y, y0), next = x + slope * dy, d = dy * sign, o = y * w;
    const xa = clamp(Math.min(x, next), 0, w), xb = clamp(Math.max(x, next), 0, w), ia = Math.floor(xa), ib = Math.ceil(xb);
    x = next;
    if (ia >= w) continue;
    if (ib <= ia + 1) {                                                // the edge stays inside one cell in this row
      const mid = 0.5 * (xa + xb) - ia;
      tally[o + ia] += d - d * mid; if (ia + 1 < w) tally[o + ia + 1] += d * mid;
    } else {                                                           // it crosses several: the first and last get triangles, those between a slice each
      const s = 1 / (xb - xa), fa = xa - ia, first = 0.5 * s * (1 - fa) * (1 - fa), fb = xb - ib + 1, last = 0.5 * s * fb * fb;
      tally[o + ia] += d * first;
      if (ib === ia + 2) tally[o + ia + 1] += d * (1 - first - last);
      else {
        const second = s * (1.5 - fa);
        tally[o + ia + 1] += d * (second - first);
        for (let i = ia + 2; i < ib - 1; i++) tally[o + i] += d * s;
        tally[o + ib - 1] += d * (1 - second - (ib - ia - 3) * s - last);
      }
      if (ib < w) tally[o + ib] += d * last;
    }
  }
}

export function coverPolygons(grid, polys) {
  const { w, h, cell } = grid, out = new Float32Array(w * h);         // the tally first, then (summed along each row) the cover itself
  for (const poly of polys) for (let r = 0; r < poly.length; r++) {
    const ring = poly[r], n = ring.length;
    let area = 0;
    for (let a = 0, b = n - 1; a < n; b = a++) area += ring[b][0] * ring[a][1] - ring[a][0] * ring[b][1];
    const sign = (area < 0) === (r === 0) ? 1 : -1;                    // (a ring that goes round the other way would count backwards)
    for (let a = 0, b = n - 1; a < n; b = a++) addEdge(out, w, h, (ring[b][0] - X0) / cell, (ring[b][1] - Z0) / cell, (ring[a][0] - X0) / cell, (ring[a][1] - Z0) / cell, sign);
  }
  for (let j = 0, k = 0; j < h; j++) {
    let sum = 0;
    for (let i = 0; i < w; i++, k++) { sum += out[k]; out[k] = sum < SNAP ? 0 : sum > 1 - SNAP ? 1 : sum; }
  }
  return out;
}

// POLYGONS AS IDS: a cell is inside if its centre is. For each polygon, every edge notes where it crosses each row's
// centre line; a row's crossings in order, the cells between the first and second, the third and fourth, and so on
// are inside (so a hole's edges take its cells out again)
export function stampPolygons(out, grid, polys, id) {
  const { w, h, cell } = grid, rows = [];
  let count = 0;
  for (const poly of polys) {
    let j0 = h, j1 = -1;
    for (const ring of poly) for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      const xa = ring[a][0], za = ring[a][1], xb = ring[b][0], zb = ring[b][1];
      const lo = Math.max(0, Math.ceil((Math.min(za, zb) - Z0) / cell - 0.5)), hi = Math.min(h - 1, Math.ceil((Math.max(za, zb) - Z0) / cell - 0.5) - 1);
      for (let j = lo; j <= hi; j++) {                                 // the rows whose centre line lies between the edge's ends (the upper end counted, the lower not)
        const z = Z0 + (j + 0.5) * cell;
        (rows[j] || (rows[j] = [])).push(xa + (z - za) / (zb - za) * (xb - xa));
        if (j < j0) j0 = j; if (j > j1) j1 = j;
      }
    }
    for (let j = j0; j <= j1; j++) {
      const xs = rows[j]; if (!xs || !xs.length) continue;
      xs.sort((p, q) => p - q);
      for (let c = 0; c + 1 < xs.length; c += 2) {
        const i0 = Math.max(0, Math.ceil((xs[c] - X0) / cell - 0.5)), i1 = Math.min(w - 1, Math.ceil((xs[c + 1] - X0) / cell - 0.5) - 1);
        for (let i = i0; i <= i1; i++) out[j * w + i] = id;
        if (i1 >= i0) count += i1 - i0 + 1;
      }
      xs.length = 0;
    }
  }
  return count;
}

// ── lines onto a grid ─────────────────────────────────────────────────────────
export function resample(line, step) {
  const last = line.length - 1, piece = (k) => far(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
  if (last < 1) return line.map((p) => [p[0], p[1]]);
  let len = 0;
  for (let k = 1; k <= last; k++) len += piece(k);
  const n = Math.max(1, Math.round(len / step)), out = [[line[0][0], line[0][1]]];
  for (let m = 1, k = 1, done = 0; m < n; m++) {                       // done: the length walked as far as point k - 1
    const want = m * len / n;
    while (k < last && done + piece(k) < want) done += piece(k++);
    const t = piece(k) > 0 ? clamp((want - done) / piece(k), 0, 1) : 0;
    out.push([lerp(line[k - 1][0], line[k][0], t), lerp(line[k - 1][1], line[k][1], t)]);
  }
  out.push([line[last][0], line[last][1]]);
  return out;
}

// HOW FAR FROM THE LINES, AND WHERE ALONG THEM. Each point marks the cell it falls in (a later point taking a cell
// from an earlier one, so give the lines that matter most last); the distance transform then tells every cell which
// marked cell, and so which point, is nearest: far from the lines that is as good as exact, and it can be done on a
// grid `coarse` times coarser to save time. Close to the lines it is not good enough (it is the cells that were
// measured, not the points in them), so each piece of line then goes over the cells within `reach` of itself and
// measures to each centre exactly
export function nearLines(grid, x, z, line, reach = 0, coarse = 1) {
  const { w, h, cell } = grid, n = w * h, N = x.length, cw = Math.ceil(w / coarse), ch = Math.ceil(h / coarse), big = cell * coarse;
  const mark = new Uint8Array(cw * ch), point = new Int32Array(cw * ch);
  for (let p = 0; p < N; p++) {
    const i = Math.floor((x[p] - X0) / big), j = Math.floor((z[p] - Z0) / big);
    if (i >= 0 && j >= 0 && i < cw && j < ch) { mark[j * cw + i] = 1; point[j * cw + i] = p; }
  }
  const near = distance(mark, cw, ch).near, d = new Float32Array(n), at = new Float32Array(n);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0, o = Math.floor(j / coarse) * cw; i < w; i++, k++) {
    const m = near[o + Math.floor(i / coarse)];
    if (m < 0) { d[k] = Infinity; at[k] = -1; continue; }
    const p = point[m], dx = X0 + (i + 0.5) * cell - x[p], dz = Z0 + (j + 0.5) * cell - z[p];
    d[k] = Math.sqrt(dx * dx + dz * dz); at[k] = p;
  }
  const pad = reach / cell;
  for (let a = 0; a + 1 < N; a++) {
    if (line[a] !== line[a + 1]) continue;
    const ax = (x[a] - X0) / cell - 0.5, az = (z[a] - Z0) / cell - 0.5, ux = (x[a + 1] - X0) / cell - 0.5 - ax, uz = (z[a + 1] - Z0) / cell - 0.5 - az, len2 = ux * ux + uz * uz;   // (in cells from here on)
    const i0 = Math.max(0, Math.ceil(Math.min(ax, ax + ux) - pad)), i1 = Math.min(w - 1, Math.floor(Math.max(ax, ax + ux) + pad));
    const j0 = Math.max(0, Math.ceil(Math.min(az, az + uz) - pad)), j1 = Math.min(h - 1, Math.floor(Math.max(az, az + uz) + pad));
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * w + i0; i <= i1; i++, k++) {
      const t = len2 > 0 ? clamp(((i - ax) * ux + (j - az) * uz) / len2, 0, 1) : 0, dx = i - ax - ux * t, dz = j - az - uz * t, dd = Math.sqrt(dx * dx + dz * dz) * cell;
      if (dd < d[k]) { d[k] = dd; at[k] = a + t; }
    }
  }
  return { d, at };
}

export function coverLines(grid, lines, width) {
  const pts = lines.map((l) => resample(l, grid.cell)), N = pts.reduce((sum, l) => sum + l.length, 0);
  const x = new Float32Array(N), z = new Float32Array(N), line = new Int32Array(N);
  let p = 0;
  pts.forEach((l, n) => { for (const q of l) { x[p] = q[0]; z[p] = q[1]; line[p++] = n; } });
  const out = nearLines(grid, x, z, line, width / 2 + grid.cell).d;
  for (let k = 0; k < out.length; k++) out[k] = clamp(0.5 + (width / 2 - out[k]) / grid.cell, 0, 1);   // (a cell half a cell inside the line's edge is wholly under it)
  return out;
}

// ── reading a field ───────────────────────────────────────────────────────────
export function at(field, grid, x, z) {
  const { w, h, cell } = grid, fi = clamp((x - X0) / cell - 0.5, 0, w - 1), fj = clamp((z - Z0) / cell - 0.5, 0, h - 1);
  const i = Math.min(w - 2, Math.floor(fi)), j = Math.min(h - 2, Math.floor(fj)), u = fi - i, v = fj - j, k = j * w + i;
  return (field[k] * (1 - u) + field[k + 1] * u) * (1 - v) + (field[k + w] * (1 - u) + field[k + w + 1] * u) * v;
}

export function gradient(src, w, h, cell) {
  const gx = new Float32Array(w * h), gz = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const e = i < w - 1 ? k + 1 : k, wst = i > 0 ? k - 1 : k, s = j < h - 1 ? k + w : k, nth = j > 0 ? k - w : k;   // (at an edge: the one-sided difference)
    gx[k] = (src[e] - src[wst]) / ((e - wst) * cell); gz[k] = (src[s] - src[nth]) / ((s - nth) / w * cell);
  }
  return { gx, gz };
}

// ── noise ─────────────────────────────────────────────────────────────────────
// a whole-number corner and a seed scrambled into 0..1 (multiply-and-shift mixing, exact in 32 bits everywhere)
const corner = (i, j, seed) => {
  let n = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed + 1, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);               // (smooth enough that slopes read off the noise have no creases)
function value(x, z, seed = 0) {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return lerp(lerp(corner(i, j, seed), corner(i + 1, j, seed), u), lerp(corner(i, j + 1, seed), corner(i + 1, j + 1, seed), u), v);
}
// each octave: bumps half the size and half the height, on a grid of its own (moved along, so they do not line up)
function fbm(x, z, octaves = 4, seed = 0) {
  let sum = 0, amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) { sum += amp * value(x, z, seed + o * 131); total += amp; amp *= 0.5; x = x * 2 + 19.19; z = z * 2 + 47.63; }
  return sum / total;
}
// the same, each octave folded about its middle and squared into a crest, finer crests standing only on coarser ones
function ridged(x, z, octaves = 4, seed = 0) {
  let sum = 0, amp = 0.5, total = 0, on = 1;
  for (let o = 0; o < octaves; o++) {
    let r = 1 - Math.abs(2 * value(x, z, seed + o * 131) - 1); r *= r;
    sum += amp * r * on; total += amp; on = r; amp *= 0.5; x = x * 2 + 19.19; z = z * 2 + 47.63;
  }
  return sum / total;
}
export const noise = { value, fbm, ridged };
