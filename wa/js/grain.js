// THE GRAIN: four small patterns in one tiling picture, which the ground's shader lays over the paint so the land
// has texture at every zoom: what the paint says is forest gets tree tops, what is dry gets grass, a field gets
// its rows, rock gets its cracks. One 512 x 512 picture, a pattern in each of its four channels, each made to wrap
// at the picture's edges and each averaging 0.5 over any part of it: read from far enough off that the pattern is
// smaller than a pixel, its smaller copies come to an even 0.5, which the shader takes as "no change", so the grain
// fades out by itself and its repeat never shows as a lattice.
//
//   R  TREE TOPS: rounded crowns packed together, lit from the west, the side the afternoon sun is on (GRAIN.light),
//      and dark in the gaps between: a canopy as it looks from above
//   G  GRASS: fine streaks lying east-west, as if combed by the wind, with a scatter of darker clumps (sagebrush)
//   B  CROP ROWS: hatching that runs north-south (the shader turns it for a field worked east-west), wavering a
//      little and broken here and there
//   A  ROCK: crags as flat facets, each its own shade and tilt, with dark cracks between and finer cracks across
//
// Worked out as plain sums over the pixels, with seeded numbers and no canvas: the same picture in every browser,
// and four whole channels (a canvas would multiply the colour by the alpha).
//
//   makeGrain() -> DataTexture: 512 x 512 RGBA bytes, repeating, with smaller copies (a power of two, and not tagged
//     as colour, so it keeps them on WebGL1)
import * as THREE from 'three';

export const GRAIN = {
  size: 512,                                           // (pixels) a power of two
  light: [-1, 0],                                      // the way to the light across the picture (east, south): due west, near enough to where the afternoon sun stands, and square to the picture, so the ground's shader can lay it mirrored north for south and the crowns' lit sides (and the grass's streaks) still lie the same way
  crowns: 26,                                          // tree crowns across the picture (so one is about 20 pixels)
  crown: [0.5, 0.78],                                  // a crown's radius, in crown spacings: the smallest and the largest
  rows: 32,                                            // crop rows across the picture (16 pixels each)
  crags: 11,                                           // rock facets across the picture
  even: 40,                                            // (pixels) each pattern is evened out over this: a little over a facet, two crowns
  seed: 20261130,
};

// seeded numbers, 0..1 (mulberry32)
const seeded = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// smooth noise that wraps, as a whole picture: a lattice of nx by ny random values over it, eased between
function wrapNoise(S, nx, ny, rnd) {
  const v = Float32Array.from({ length: nx * ny }, rnd), out = new Float32Array(S * S), ease = (t) => t * t * (3 - 2 * t);
  // (where each pixel falls in the lattice, worked out once for a row and once for a column)
  const along = (cells) => { const lo = new Int32Array(S), hi = new Int32Array(S), t = new Float32Array(S);
    for (let p = 0; p < S; p++) { const f = (p + 0.5) / S * cells, i = Math.floor(f); lo[p] = i % cells; hi[p] = (i + 1) % cells; t[p] = ease(f - i); }
    return { lo, hi, t }; };
  const X = along(nx), Y = along(ny);
  for (let j = 0, k = 0; j < S; j++) { const a = Y.lo[j] * nx, b = Y.hi[j] * nx, w = Y.t[j];
    for (let i = 0; i < S; i++, k++) { const u = X.t[i], top = v[a + X.lo[i]] + (v[a + X.hi[i]] - v[a + X.lo[i]]) * u, low = v[b + X.lo[i]] + (v[b + X.hi[i]] - v[b + X.lo[i]]) * u; out[k] = top + (low - top) * w; } }
  return out;
}

// a picture blurred widely, wrapping at its edges: each pixel the mean of the pixels within r of it, each way, twice over
function wrapBlur(src, S, r) {
  let a = Float32Array.from(src), b = new Float32Array(S * S);
  const span = 2 * r + 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < S; j++) { const o = j * S; let sum = 0;        // along the rows
      for (let i = -r; i <= r; i++) sum += a[o + ((i + S) % S)];
      for (let i = 0; i < S; i++) { b[o + i] = sum / span; sum += a[o + ((i + r + 1) % S)] - a[o + ((i - r + S) % S)]; } }
    for (let i = 0; i < S; i++) { let sum = 0;                         // then down the columns
      for (let j = -r; j <= r; j++) sum += b[((j + S) % S) * S + i];
      for (let j = 0; j < S; j++) { a[j * S + i] = sum / span; sum += b[((j + r + 1) % S) * S + i] - b[((j - r + S) % S) * S + i]; } }
  }
  return a;
}

// points scattered one to a square of an n x n grid, each with three numbers of its own (a, b, c), and a way to
// visit every point within a square or so of a place, the picture wrapping
function scatter(n, rnd, own) {
  const x = new Float32Array(n * n), y = new Float32Array(n * n), a = new Float32Array(n * n), b = new Float32Array(n * n), c = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { x[k] = (i + 0.15 + 0.7 * rnd()) / n; y[k] = (j + 0.15 + 0.7 * rnd()) / n; [a[k], b[k], c[k]] = own(rnd); }
  const near = (px, py, visit) => {
    const ci = Math.floor(px * n), cj = Math.floor(py * n);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      let i = ci + di, j = cj + dj, ox = 0, oy = 0;                     // (a square off the picture's edge is the one at the other edge, a whole picture away)
      if (i < 0) { i += n; ox = -1; } else if (i >= n) { i -= n; ox = 1; }
      if (j < 0) { j += n; oy = -1; } else if (j >= n) { j -= n; oy = 1; }
      const k = j * n + i;
      visit(k, px - x[k] - ox, py - y[k] - oy);
    }
  };
  return { near, a, b, c };
}

export function makeGrain() {
  const S = GRAIN.size, n = S * S, px = new Uint8Array(4 * n), rnd = seeded(GRAIN.seed);
  const tree = new Float32Array(n), grass = new Float32Array(n), rows = new Float32Array(n), rock = new Float32Array(n);

  // tree tops: each crown a dome (a: its radius, b: its own tone); a pixel shows the highest dome over it, lit by its slope there
  const crowns = scatter(GRAIN.crowns, rnd, (r) => [(GRAIN.crown[0] + (GRAIN.crown[1] - GRAIN.crown[0]) * r()) / GRAIN.crowns, 0.82 + 0.36 * r(), 0]);
  const [lx, ly] = GRAIN.light, lit = [lx * 0.72, ly * 0.72, 0.69];    // (the light 44° up: low enough to round the crowns, high enough to leave their tops bright)
  // grass: long thin streaks at two sizes, and clumps (a: a clump's radius, b: how dark)
  const streakA = wrapNoise(S, 14, 150, rnd), streakB = wrapNoise(S, 40, 256, rnd), tufts = scatter(34, rnd, (r) => [(0.16 + 0.2 * r()) / 34, 0.3 + 0.5 * r(), 0]);
  // crop rows: a wave across the picture, its phase wandering, its depth coming and going
  const waver = wrapNoise(S, 6, 9, rnd), gaps = wrapNoise(S, 24, 5, rnd);
  // rock: facets by nearest point (a: a facet's tone; b, c: its tilt), cracks where two facets meet, finer cracks from folded noise
  const crags = scatter(GRAIN.crags, rnd, (r) => [0.35 + 0.55 * r(), r() - 0.5, r() - 0.5]), fine = wrapNoise(S, 28, 28, rnd), finer = wrapNoise(S, 64, 64, rnd);

  let top = 0, shade = 0, v = 0, d1 = 0, d2 = 0, facet = 0, fx = 0, fy = 0;
  const crown = (k, dx, dy) => { const r = crowns.a[k], d2 = (dx * dx + dy * dy) / (r * r); if (d2 >= 1) return; const nz = Math.sqrt(1 - d2);
    if (nz * r > top) { top = nz * r; shade = (0.3 + 0.7 * Math.max(0, (dx * lit[0] + dy * lit[1]) / r + nz * lit[2])) * crowns.b[k] * (0.55 + 0.45 * nz); } };
  const tuft = (k, dx, dy) => { const d = (dx * dx + dy * dy) / (tufts.a[k] * tufts.a[k]); if (d < 1) v -= tufts.b[k] * (1 - d) * 0.5; };
  const crag = (k, dx, dy) => { const d = Math.sqrt(dx * dx + dy * dy); if (d < d1) { d2 = d1; d1 = d; facet = k; fx = dx; fy = dy; } else if (d < d2) d2 = d; };
  for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
    const x = (i + 0.5) / S, y = (j + 0.5) / S;
    top = 0; shade = 0.16; crowns.near(x, y, crown); tree[k] = shade;   // (0.16: the dark between crowns)
    v = 0.6 * streakA[k] + 0.4 * streakB[k]; tufts.near(x, y, tuft); grass[k] = v;
    rows[k] = 0.5 + 0.5 * Math.sin((x * GRAIN.rows + 0.9 * (waver[k] - 0.5)) * 2 * Math.PI) * (0.45 + 0.55 * Math.min(1, gaps[k] * 1.7));
    d1 = d2 = 9; crags.near(x, y, crag);
    const crack = Math.min(1, (d2 - d1) * GRAIN.crags * 5), fold = 1 - Math.abs(2 * fine[k] - 1), hair = 1 - Math.abs(2 * finer[k] - 1);
    rock[k] = (crags.a[facet] + (fx * crags.b[facet] + fy * crags.c[facet]) * GRAIN.crags * 0.9) * (0.35 + 0.65 * crack) * (0.72 + 0.28 * Math.min(1, fold * 3)) * (0.86 + 0.14 * Math.min(1, hair * 2.5));
  }
  // each pattern evened out (what is left of it after a wide blur is taken away: no part of the picture lighter or
  // darker than another, so its smallest copies are an even grey and a far-off repeat shows no lattice), then
  // stretched about 0.5 to use most of the byte
  [tree, grass, rows, rock].forEach((f, ch) => {
    const wide = wrapBlur(f, S, GRAIN.even);
    let dev = 0;
    for (let k = 0; k < n; k++) { f[k] -= wide[k]; dev += f[k] * f[k]; }
    dev = Math.sqrt(dev / n) || 1;
    for (let k = 0; k < n; k++) px[4 * k + ch] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + f[k] / dev * 0.21)));   // (0.21: one deviation is a fifth of the range, so little is cut off at either end)
  });
  const tex = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}
