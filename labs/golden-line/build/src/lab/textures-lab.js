// LAB: every texture the Golden Line paints at load, side by side, with the channels pulled apart.
// Not part of the upstream project (jconra.com labs). It calls the game's own texture makers unchanged,
// so what you see is exactly what the ride uploads. No WebGPU is needed: they all run on the CPU.
import { createSurfaceTextures, createIvyTexture, createSignTexture, SURF_METRES } from '../structures/textures.js';
import { createTrainTextures } from '../train/textures.js';
import { createFoliageAtlas, createBarkTexture } from '../vegetation/textures.js';
import { createGrassAtlas } from '../vegetation/grass-textures.js';
import { createNoiseTextures } from '../render/noise-textures.js';
import { PALETTES } from '../vegetation/palette.js';

// ------------------------------------------------------------------ colour and pixel helpers
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const hexLin = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => toLin(v / 255));
const hexStr = (hex) => '#' + hex.toString(16).padStart(6, '0');
const strHex = (s) => parseInt(s.slice(1), 16);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/** RGBA bytes of a three texture, whether it wraps a canvas or raw data. */
function pixelsOf(tex) {
  const img = tex.image;
  if (img && img.getContext) {
    const g = img.getContext('2d', { willReadFrequently: true });
    return { data: g.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  }
  return { data: img.data, w: img.width, h: img.height };
}

function fromRGBA(w, h, fill) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  fill(img.data);
  g.putImageData(img, 0, 0);
  return c;
}

/** One channel as grey (alpha shown as grey too). */
const channel = (px, ch) => fromRGBA(px.w, px.h, (o) => {
  for (let i = 0, n = px.w * px.h; i < n; i++) { const v = px.data[i * 4 + ch]; o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; o[i * 4 + 3] = 255; }
});
/** The texture's own bytes, alpha included (seen over a checkerboard). */
const raw = (px) => fromRGBA(px.w, px.h, (o) => o.set(px.data.subarray(0, px.w * px.h * 4)));
/** Only RGB, alpha ignored. */
const rgbOnly = (px) => fromRGBA(px.w, px.h, (o) => { for (let i = 0, n = px.w * px.h; i < n; i++) { o.set(px.data.subarray(i * 4, i * 4 + 3), i * 4); o[i * 4 + 3] = 255; } });

function tiled(src, n) {
  if (n <= 1) return src;
  const c = makeCanvas(src.width * n, src.height * n);
  const g = c.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g.drawImage(src, x * src.width, y * src.height);
  return c;
}

// ------------------------------------------------------------------ the game's textures
const surf = createSurfaceTextures();
const noise = createNoiseTextures();
const train = createTrainTextures();
const foliage = createFoliageAtlas();
const bark = createBarkTexture();
const grass = createGrassAtlas();
const ivy = createIvyTexture();
const sign = createSignTexture();

// ------------------------------------------------------------------ surfaces (8 layers of one array)
const N = surf.albedo.image.width;
const layerPixels = (tex, layer) => ({ data: tex.image.data.subarray(layer * N * N * 4, (layer + 1) * N * N * 4), w: N, h: N });

// Presets copy the game's per-kind table (structures/materials.js, KINDS) and, for ballast, the track shader.
// Base colours are the game's own where it fixes them (track ballast, the brick, roof and render palettes);
// elsewhere the game takes them from each building, so these are typical picks.
const K = (name, base, tone, grain, joint, jointAmount, bump, ao, hue, extra = {}) => ({ name, base, tone, grain, joint, jointAmount, bump, ao, hue, ...extra });
const HUE = [0.34, 0.04, -0.3];
const SURFACES = [
  { id: 'ashlar', name: 'Ashlar', layer: 0, about: 'Dressed stone blocks in courses of uneven height, with mortar joints, chipped edges and a weathered face. Viaducts, portals, bridge piers and station walls.',
    presets: [K('Station stone', 0xb8a98f, 0.28, 0.32, 0xaa9d87, 0.8, 1.0, 0.75, 0.45), K('Dark stone', 0x8d8270, 0.28, 0.32, 0xaa9d87, 0.8, 1.0, 0.75, 0.45)] },
  { id: 'brick', name: 'Brick', layer: 1, about: 'Stretcher-bond brickwork. Each brick gets its own tone and hue, so a wall reads as many bricks fired in different batches, not one printed pattern.',
    presets: [0x9a4f34, 0x8a4a35, 0xa9603c, 0x7c4636].map((b, i) => K(`Brick batch ${i + 1}`, b, 0.34, 0.3, 0xa89a86, 0.85, 1.0, 0.6, 0.55)) },
  { id: 'slate', name: 'Slate', layer: 2, about: 'Roof slates in overlapping courses, each slate a slightly different grey with a dark shadow line under its lower edge.',
    presets: [0x59606b, 0x4c525c, 0x626772].map((b, i) => K(`Slate roof ${i + 1}`, b, 0.3, 0.2, 0x23252a, 0.75, 1.0, 0.85, 0.35)) },
  { id: 'tile', name: 'Pantile', layer: 3, about: 'Curved clay roof tiles. The height channel carries the S-shaped profile, so a low sun picks out every ridge.',
    presets: [0x93543e, 0x7d4636, 0x9a6548, 0x876152].map((b, i) => K(`Clay roof ${i + 1}`, b, 0.36, 0.28, 0x4a2c1e, 0.7, 1.0, 0.8, 0.5)) },
  { id: 'ballast', name: 'Ballast', layer: 4, about: 'Crushed track stone: two overlapping layers of angular chips (Voronoi cells, warped by noise), each chip tilted so it catches the light on one face, with dark gaps between. Close to the camera the game also scatters real 3D stones over it, and far away it paints the sleepers into it.',
    presets: [K('Track ballast (the game\'s)', 0x918270, 0.46, 0.25, 0x000000, 0, 1.2, 0.86, 1, { hueVec: [0.42, 0.06, -0.34] }), K('Yard gravel', 0x8a7e6c, 0.3, 0.3, 0x2a241c, 0.35, 0.8, 0.45, 0.3)] },
  { id: 'paving', name: 'Paving', layer: 5, about: 'Flagstones in rows for station platforms and town squares, with worn joints and stained slabs.',
    presets: [K('Platform flags', 0x9b9384, 0.2, 0.32, 0x4c463c, 0.85, 1.0, 0.5, 0.25), K('Coping', 0xa8a090, 0.14, 0.34, 0x5a5348, 0.5, 0.8, 0.35, 0.2)] },
  { id: 'plaster', name: 'Plaster', layer: 6, about: 'Rendered walls: soft blotches of tone and fine grain, no joints. Most houses in the towns wear it in one of eight colours.',
    presets: [0xe4dccb, 0xd9c7a0, 0xcfab74, 0xc7a291, 0xaeb29c].map((b, i) => K(`Render ${i + 1}`, b, 0.16, 0.14, 0x8a8274, 0, 0.9, 0, 0.1)) },
  { id: 'timber', name: 'Timber', layer: 7, about: 'Planks with grain, knots and dark gaps. The same layer makes barn boards, sleepers and, stretched, straw bales.',
    presets: [K('Boards', 0x7a5a3c, 0.28, 0.4, 0x14100c, 0.85, 1.0, 0.6, 0.2), K('Sleeper', 0x3b2f25, 0.12, 0.62, 0x080605, 0.9, 1.2, 0.7, 0.25), K('Straw bale', 0xc9a860, 0.25, 0.55, 0x5a431a, 0.55, 1.3, 0.55, 0.3)] },
];

/** The built-material colour formula, then a sun on the baked slopes, done on the CPU. */
function shadeSurface(s, preset, base, sun) {
  const a = layerPixels(surf.albedo, s.layer).data, b = layerPixels(surf.normal, s.layer).data;
  const col = hexLin(base), joint = hexLin(preset.joint), hv = preset.hueVec ?? HUE;
  const az = (sun.dir * Math.PI) / 180, el = (sun.height * Math.PI) / 180;
  const L = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  const bump = preset.bump * sun.bump;
  return fromRGBA(N, N, (o) => {
    for (let i = 0; i < N * N; i++) {
      const R = a[i * 4] / 255, G = a[i * 4 + 1] / 255, B = a[i * 4 + 2] / 255, A = a[i * 4 + 3] / 255;
      const su = b[i * 4] / 255, sv = b[i * 4 + 1] / 255, hue = b[i * 4 + 2] / 255;
      const k = (1 + (R - 0.5) * preset.tone * 2) * (1 + (B - 0.5) * preset.grain * 2);
      const occl = 1 - preset.ao + preset.ao * A;
      // normal from the stored slopes, as the shader bends a flat ground normal
      const nx = (su - 0.5) * bump * 4, nz = (sv - 0.5) * bump * 4;
      const len = Math.hypot(nx, 1, nz);
      const lit = 0.32 + 1.05 * Math.max(0, (nx * L[0] + L[1] + nz * L[2]) / len);
      for (let c = 0; c < 3; c++) {
        let v = col[c] * k * (1 + hv[c] * (hue - 0.5) * preset.hue);
        v += (joint[c] - v) * G * preset.jointAmount;
        o[i * 4 + c] = byte(toSrgb(v * occl * lit));
      }
      o[i * 4 + 3] = 255;
    }
  });
}

const slopesView = (s) => { const px = layerPixels(surf.normal, s.layer); return fromRGBA(N, N, (o) => { for (let i = 0; i < N * N; i++) { o[i * 4] = px.data[i * 4]; o[i * 4 + 1] = px.data[i * 4 + 1]; o[i * 4 + 2] = 255; o[i * 4 + 3] = 255; } }); };

// ------------------------------------------------------------------ alpha atlases: colour, and the mip chain
const FOLIAGE_PALETTES = ['Spruce A', 'Spruce B', 'Pine A', 'Pine B', 'Oak', 'Beech', 'Poplar', 'Birch', 'Bush', 'Bracken'];

function foliageColoured(px, paletteIndex, tint, exposure, cutoff) {
  const p = PALETTES[paletteIndex] ?? PALETTES[0];
  const A = p.pairs[tint * 2] ?? p.pairs[0], B = p.pairs[tint * 2 + 1] ?? p.pairs[1];
  return fromRGBA(px.w, px.h, (o) => {
    for (let i = 0, n = px.w * px.h; i < n; i++) {
      const r = px.data[i * 4] / 255, y = px.data[i * 4 + 1] / 255, al = px.data[i * 4 + 3] / 255;
      // the tree shader: mix the palette pair by the yellow channel, scale by brightness
      const lum = r * 1.55 + 0.14;
      for (let c = 0; c < 3; c++) o[i * 4 + c] = byte(toSrgb((A[c] + (B[c] - A[c]) * y) * lum * exposure));
      o[i * 4 + 3] = al > cutoff ? 255 : 0;
    }
  });
}

function barkColoured(px, paletteIndex, exposure) {
  const col = (PALETTES[paletteIndex] ?? PALETTES[0]).bark;
  return fromRGBA(px.w, px.h, (o) => {
    for (let i = 0, n = px.w * px.h; i < n; i++) {
      const lum = (px.data[i * 4] / 255) * 2;
      for (let c = 0; c < 3; c++) o[i * 4 + c] = byte(toSrgb(col[c] * lum * exposure));
      o[i * 4 + 3] = 255;
    }
  });
}

/** Plain box-filtered mips, the way a GPU would make them, to compare with the game's. */
function plainChain(level0, count) {
  const chain = [level0];
  for (let l = 1; l < count; l++) {
    const prev = chain[l - 1], w = Math.max(1, prev.width >> 1), h = Math.max(1, prev.height >> 1);
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += prev.data[((Math.min(prev.height - 1, y * 2 + (k >> 1))) * prev.width + Math.min(prev.width - 1, x * 2 + (k & 1))) * 4 + c];
      out[(y * w + x) * 4 + c] = s / 4;
    }
    chain.push({ data: out, width: w, height: h });
  }
  return chain;
}

/** Each mip level blown back up to the same size and alpha-tested at the game's cutoff, in two rows. */
function mipComparison(tex, cutoff, cell) {
  const levels = tex.mipmaps.length;
  const show = Math.min(levels, 6);
  const plain = plainChain(tex.mipmaps[0], levels);
  const size = 200, gap = 10, labelH = 22;
  const c = makeCanvas(show * (size + gap) - gap, 2 * (size + labelH) + gap);
  const g = c.getContext('2d');
  const crop = (lv, l) => {
    const f = 1 << l;
    const x0 = Math.floor(cell.x / f), y0 = Math.floor(cell.y / f), w = Math.max(1, Math.floor(cell.w / f)), h = Math.max(1, Math.floor(cell.h / f));
    return fromRGBA(w, h, (o) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const s = ((y0 + y) * lv.width + (x0 + x)) * 4, d = (y * w + x) * 4;
        const v = lv.data[s];
        o[d] = v; o[d + 1] = Math.min(255, v + 20); o[d + 2] = v * 0.6;
        o[d + 3] = lv.data[s + 3] > cutoff * 255 ? 255 : 0;
      }
    });
  };
  g.font = '12px system-ui, sans-serif';
  [['The game\'s coverage-keeping mips', tex.mipmaps], ['Plain mips (what a GPU would make)', plain]].forEach(([label, chain], row) => {
    const top = row * (size + labelH + gap);
    g.fillStyle = '#9c8d74';
    g.fillText(label, 0, top + 14);
    for (let l = 0; l < show; l++) {
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#5f7f5a';
      g.fillRect(l * (size + gap), top + labelH, size, size);
      g.drawImage(crop(chain[l], l), l * (size + gap), top + labelH, size, size);
      g.fillStyle = '#fff';
      g.fillText(`mip ${l}`, l * (size + gap) + 6, top + labelH + 16);
    }
  });
  return c;
}

// ------------------------------------------------------------------ the catalogue
const entries = [];
const add = (e) => entries.push(e);

for (const s of SURFACES) {
  add({
    id: s.id, group: 'Surfaces', name: s.name, tileable: true,
    meta: `512 × 512, layer ${s.layer + 1} of 8 in one texture array · one tile covers ${SURF_METRES[s.layer]} m`,
    about: s.about + ' The texture stores no colour: its channels are data, and the shader colours it from the base colour of whatever it is laid on. "Coloured & lit" repeats that sum here on the CPU.',
    modes: ['Coloured & lit', 'Tone (R)', 'Joints (G)', 'Grain (B)', 'Cavity (A)', 'Hue (B of 2nd)', 'Height (A of 2nd)', 'Slopes (RG of 2nd)'],
    surface: s,
    render(mode, st) {
      if (mode === 0) return shadeSurface(s, s.presets[st.preset] ?? s.presets[0], st.base ?? (s.presets[st.preset] ?? s.presets[0]).base, st);
      if (mode <= 4) return channel(layerPixels(surf.albedo, s.layer), mode - 1);
      if (mode === 5) return channel(layerPixels(surf.normal, s.layer), 2);
      if (mode === 6) return channel(layerPixels(surf.normal, s.layer), 3);
      return slopesView(s);
    },
  });
}

add({ id: 'noise', group: 'Shared noise', name: 'Noise', tileable: true, meta: '256 × 256 RGBA, tiles seamlessly',
  about: 'The one noise texture nearly every shader samples, at many scales, to break things up: R is broad fractal noise, G medium, B fine grain, A a cellular (Voronoi) distance field. The ground, the ballast\'s drifts of new and oily stone, weathering on walls and the far ridges all read from it.',
  modes: ['RGB', 'Broad (R)', 'Medium (G)', 'Fine (B)', 'Cells (A)'],
  render(mode) { const px = pixelsOf(noise.noise); return mode === 0 ? rgbOnly(px) : channel(px, mode - 1); } });
add({ id: 'noise2', group: 'Shared noise', name: 'Noise slopes', tileable: true, meta: '256 × 256 RGBA, tiles seamlessly',
  about: 'A partner to the noise: R and G are the slopes of the medium field, so a shader can bend normals without working them out; B and A are more fine noise.',
  modes: ['RGB', 'Slope u (R)', 'Slope v (G)', 'Fine (B)', 'Fine 2 (A)'],
  render(mode) { const px = pixelsOf(noise.normal); return mode === 0 ? rgbOnly(px) : channel(px, mode - 1); } });

add({ id: 'foliage', group: 'Trees & grass', name: 'Foliage atlas', alpha: true,
  meta: `${foliage.image.width} × ${foliage.image.height}, 4 × 4 cells, ${foliage.mipmaps.length} hand-made mip levels`,
  about: 'Every leaf card on every tree comes from this one atlas: oak, beech, spruce and pine sprays, poplar, birch, bushes, bracken, a spruce top and bark. Each leaf and needle is drawn one by one on a canvas. R is brightness, G how yellow, A coverage; the tree shader picks the greens from a palette per species, so one atlas makes every tree in every season tint.',
  modes: ['Coloured', 'Brightness (R)', 'Yellow (G)', 'Bark mix (B)', 'Coverage (A)', 'Mip chain'],
  render(mode, st) {
    const px = pixelsOf(foliage);
    if (mode === 0) return foliageColoured(px, st.palette, st.tint, st.exposure, 0.45);
    if (mode === 5) return mipComparison(foliage, 0.45, { x: (px.w / 4) * 3, y: 0, w: px.w / 4, h: px.h / 4 });   // the spruce spray: thin needles show the thinning best
    return channel(px, mode - 1);
  } });
add({ id: 'bark', group: 'Trees & grass', name: 'Bark', tileable: true,
  meta: `${bark.image.width} × ${bark.image.height}, strips for each kind of trunk`,
  about: 'Bark in vertical strips: furrowed oak, smooth beech, plated pine and spruce (Voronoi plates), and birch with its dark marks. R is brightness, G marks the birch scars; the colour comes from the species palette.',
  modes: ['Coloured', 'Brightness (R)', 'Marks (G)'],
  render(mode, st) { const px = pixelsOf(bark); return mode === 0 ? barkColoured(px, st.palette, st.exposure) : channel(px, mode - 1); } });
add({ id: 'grass', group: 'Trees & grass', name: 'Grass atlas', alpha: true,
  meta: `${grass.image.width} × ${grass.image.height}, ${grass.mipmaps.length} hand-made mip levels`,
  about: 'Wheat ears, grass seed heads and wildflowers for the near grass, and along the bottom the two painted cards used for the far ring of wheat and grass. Near blades themselves are plain geometry and take no texture.',
  modes: ['As painted', 'Brightness (R)', 'Head (G)', 'Coverage (A)', 'Mip chain'],
  render(mode) {
    const px = pixelsOf(grass);
    if (mode === 0) return raw(px);
    if (mode === 4) return mipComparison(grass, 0.4, { x: 0, y: 768, w: 512, h: 256 });
    return channel(px, mode === 3 ? 3 : mode - 1);
  } });

const trainCanvas = (t) => (t.texture ?? t).image;
add({ id: 'decals', group: 'The train', name: 'Lettering & plates', alpha: true, meta: '2048 × 1024 canvas',
  about: 'Gilded lettering for the coaches, the tender crest, number plates and the cab gauges, drawn with canvas gradients and text.',
  modes: ['As painted'], render() { return trainCanvas(train.decals); } });
add({ id: 'wood', group: 'The train', name: 'Mahogany', tileable: true, meta: 'canvas, repeats',
  about: 'Mahogany grain for the saloon panelling: hundreds of wavy lines in three tones, with darker figure.', modes: ['As painted'], render() { return trainCanvas(train.wood); } });
add({ id: 'inlay', group: 'The train', name: 'Marquetry', alpha: true, meta: 'canvas atlas',
  about: 'Inlaid panels for the saloon: stringing, crossbanding, vines, leaves, flowers, shell fans and urns.', modes: ['As painted'], render() { return trainCanvas(train.inlay); } });
add({ id: 'carpet', group: 'The train', name: 'Carpet', tileable: true, meta: 'canvas, repeats',
  about: 'The saloon carpet\'s pattern.', modes: ['As painted'], render() { return trainCanvas(train.carpet); } });
add({ id: 'art', group: 'The train', name: 'Framed prints', alpha: true, meta: 'canvas atlas',
  about: 'Small landscape paintings for the frames on the saloon walls, in a day and a dusk version.', modes: ['As painted'], render() { return trainCanvas(train.art); } });

add({ id: 'ivy', group: 'Towns', name: 'Ivy', alpha: true, meta: '256 × 256 canvas',
  about: 'A cluster of ivy leaves along twisting stems, for the creepers on tunnel portals and old walls.', modes: ['As painted', 'Over stone'],
  render(mode) { const img = ivy.image; if (mode === 0) return img; const c = shadeSurface(SURFACES[0], SURFACES[0].presets[0], SURFACES[0].presets[0].base, { dir: 220, height: 30, bump: 1 }); c.getContext('2d').drawImage(img, 128, 128); return c; } });
add({ id: 'sign', group: 'Towns', name: 'Station sign', meta: '1024 × 192 canvas, redrawn for each town',
  about: 'The enamel station nameboard, with rust spots. One canvas per sign is redrawn whenever a new town comes up the line. Type a name to repaint it.',
  modes: ['As painted'], text: true, render() { return sign.texture.image; } });

// ------------------------------------------------------------------ page
const list = document.getElementById('list'), main = document.getElementById('main'), pick = document.getElementById('mobilePick');
const state = { id: 'ballast', mode: 0, tiles: 2, zoom: 'fit', preset: 0, base: null, dir: 225, height: 24, bump: 1, palette: 4, tint: 1, exposure: 3, sign: 'Thorncombe Junction' };
try { Object.assign(state, JSON.parse(localStorage.getItem('gl-textures') || '{}')); } catch {}
const save = () => { try { localStorage.setItem('gl-textures', JSON.stringify(state)); } catch {} };

let lastGroup = null;
for (const e of entries) {
  if (e.group !== lastGroup) {
    lastGroup = e.group;
    const h = document.createElement('h2'); h.textContent = e.group; list.appendChild(h);
    const og = document.createElement('optgroup'); og.label = e.group; pick.appendChild(og);
  }
  const b = document.createElement('button');
  b.dataset.id = e.id;
  const thumb = makeCanvas(60, 60);
  try { const src = e.render(0, { ...state, preset: 0, base: null }); const side = Math.min(src.width, src.height); thumb.getContext('2d').drawImage(src, 0, 0, side, side, 0, 0, 60, 60); } catch {}
  b.append(thumb, document.createTextNode(e.name));
  b.onclick = () => select(e.id);
  list.appendChild(b);
  const o = document.createElement('option'); o.value = e.id; o.textContent = e.name; pick.lastChild.appendChild(o);
}
pick.onchange = () => select(pick.value);

function select(id) {
  if (state.id !== id) { state.id = id; state.mode = 0; state.preset = 0; state.base = null; }
  save();
  draw();
}

function draw() {
  const e = entries.find((x) => x.id === state.id) ?? entries[0];
  list.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === e.id));
  pick.value = e.id;
  const s = e.surface;
  const preset = s ? (s.presets[state.preset] ?? s.presets[0]) : null;
  const mode = Math.min(state.mode, e.modes.length - 1);
  main.innerHTML = `
    <h2>${e.name}</h2>
    <div class="meta">${e.meta}</div>
    <p class="about">${e.about}</p>
    <div class="bar">${e.modes.map((m, i) => `<button data-mode="${i}" class="${i === mode ? 'on' : ''}">${m}</button>`).join('')}</div>
    <div class="bar">
      ${e.tileable ? `<span class="lbl">Repeat</span>${[1, 2, 3].map((n) => `<button data-tiles="${n}" class="${state.tiles === n ? 'on' : ''}">${n} × ${n}</button>`).join('')}` : ''}
      <span class="lbl" style="margin-left:${e.tileable ? 10 : 0}px">Size</span>
      <button data-zoom="fit" class="${state.zoom === 'fit' ? 'on' : ''}">Fit</button><button data-zoom="1" class="${state.zoom === '1' ? 'on' : ''}">Actual pixels</button><button data-zoom="2" class="${state.zoom === '2' ? 'on' : ''}">2×</button>
    </div>
    ${s && mode === 0 ? `<div class="controls">
      <label>Preset<select id="preset">${s.presets.map((p, i) => `<option value="${i}" ${i === state.preset ? 'selected' : ''}>${p.name}</option>`).join('')}</select></label>
      <label>Base colour<input type="color" id="base" value="${hexStr(state.base ?? preset.base)}"></label>
      <label>Sun direction <b>${state.dir}°</b><input type="range" id="dir" min="0" max="359" value="${state.dir}"></label>
      <label>Sun height <b>${state.height}°</b><input type="range" id="height" min="3" max="90" value="${state.height}"></label>
      <label>Bump strength <b>× ${(+state.bump).toFixed(1)}</b><input type="range" id="bump" min="0" max="3" step="0.1" value="${state.bump}"></label>
    </div>` : ''}
    ${(e.id === 'foliage' || e.id === 'bark') && mode === 0 ? `<div class="controls">
      <label>Species palette<select id="palette">${FOLIAGE_PALETTES.map((n, i) => `<option value="${i}" ${i === state.palette ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${e.id === 'foliage' ? `<label>Tint pair <b>${state.tint + 1}</b><input type="range" id="tint" min="0" max="3" value="${state.tint}"></label>` : ''}
      <label>Brightness <b>× ${(+state.exposure).toFixed(1)}</b><input type="range" id="exposure" min="1" max="8" step="0.1" value="${state.exposure}"></label>
    </div>` : ''}
    ${e.text ? `<div class="controls"><label>Town name<input id="signText" value="${state.sign.replace(/"/g, '&quot;')}" style="width:100%;height:28px"></label></div>` : ''}
    <div class="view ${e.alpha ? 'check' : ''} ${state.zoom !== 'fit' ? 'pixels' : ''}" id="view"></div>
    ${mode === e.modes.indexOf('Mip chain') ? '<p class="note">Alpha-tested leaves thin out and vanish in the distance with ordinary mipmaps, because averaging pulls the alpha of thin leaves below the cutoff. The game rebuilds each level and rescales alpha per cell until the same share of it stays opaque. On this spruce spray the difference shows at mips 4 and 5, where the plain row has lost its outer needles and the game\'s has not; the further a tree is, the smaller the mip it uses.</p>' : ''}
    ${s && mode === 0 ? '<p class="note">The lighting here is a plain sun and sky on a flat patch. In the ride the same numbers go through the full material (shadows, haze, the sky\'s light), so it looks richer there.</p>' : ''}`;

  let img = e.render(mode, { ...state, preset: state.preset });
  if (e.tileable && e.modes[mode] !== 'Mip chain') img = tiled(img, state.tiles);
  const view = main.querySelector('#view');
  view.appendChild(img);
  if (state.zoom !== 'fit') { img.style.maxWidth = 'none'; img.style.width = `${img.width * +state.zoom}px`; }

  main.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { state.mode = +b.dataset.mode; save(); draw(); }; });
  main.querySelectorAll('[data-tiles]').forEach((b) => { b.onclick = () => { state.tiles = +b.dataset.tiles; save(); draw(); }; });
  main.querySelectorAll('[data-zoom]').forEach((b) => { b.onclick = () => { state.zoom = b.dataset.zoom; save(); draw(); }; });
  const on = (id, fn) => { const el = main.querySelector('#' + id); if (el) el.addEventListener(el.type === 'range' || el.type === 'color' || el.tagName === 'INPUT' ? 'change' : 'change', fn); };
  on('preset', (ev) => { state.preset = +ev.target.value; state.base = null; save(); draw(); });
  on('base', (ev) => { state.base = strHex(ev.target.value); save(); draw(); });
  for (const key of ['dir', 'height', 'bump', 'tint', 'exposure']) on(key, (ev) => { state[key] = +ev.target.value; save(); draw(); });
  on('palette', (ev) => { state.palette = +ev.target.value; save(); draw(); });
  on('signText', (ev) => { state.sign = ev.target.value || 'Thorncombe Junction'; sign.draw(state.sign); save(); draw(); });
  // live labels while dragging, the picture on release
  main.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('input', () => {
    const b = r.parentElement.querySelector('b');
    if (b) b.textContent = r.id === 'bump' || r.id === 'exposure' ? `× ${(+r.value).toFixed(1)}` : r.id === 'tint' ? String(+r.value + 1) : `${r.value}°`;
  }));
}

if (state.sign !== 'Thorncombe Junction') sign.draw(state.sign);
draw();
