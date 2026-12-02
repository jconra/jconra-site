// DATA: everything baked into wa/data, fetched together and handed over as plain objects and typed arrays. The
// .json files come as they are (see the scripts beside them for what each holds); the pictures are turned into
// fields on G, the map's half-km grid (proj.js). A picture is always asked for by the name its .json gives it:
// the names carry a mark of their contents, so a new bake is a new name and nothing old is shown from a cache.
//
//   loadData(base = './data/') -> { land, districts, counties, water, places, roads, landmarks, stories, legislative,
//     legislators, rasters }   (legislative: the 49 legislative districts, legislative.py; legislators: their members, legislators.py)
//     rasters: { guide: Float32Array on G: the cell's mean true height (metres above sea level; the sea floor below 0),
//                cover: { tree, crop, built, shrub, grass, bare, snow, water, wetland }: Float32Array on G each,
//                  the share of the cell under that kind of ground (0..1),
//                pop: Uint16Array on G, the people living in the cell, or null without places.json,
//                info: rasters.json itself (its source and date, for the credits) }
//     land, water, roads and rasters are needed: if one cannot be read loadData throws, naming the file.
//     districts, counties, places, landmarks, stories (the story pins', stories.js), legislative and legislators may be
//     missing: each is then null, with one warning.
//   pngData(url) -> { w, h, data }: a picture's pixels (four bytes each: red, green, blue, alpha), byte for byte
import { G } from './proj.js';

const NEEDED = ['land', 'water', 'roads', 'rasters'], EXTRA = ['districts', 'counties', 'places', 'landmarks', 'stories', 'legislative', 'legislators'];

// (the browser is told to change nothing on the way: no colour profile applied, no alpha multiplied in. The second
// way in is for a browser without createImageBitmap's options; a picture with no profile and no alpha comes through it the same)
export async function pngData(url) {
  const blob = await fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`The map's data: ${url} could not be read (${r.status}).`))));
  let img;
  try { img = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
  catch (e) { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`The map's data: ${url} is not a picture.`)); i.src = URL.createObjectURL(blob); }); }
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height).data;
  if (img.close) img.close(); else URL.revokeObjectURL(img.src);
  return { w: c.width, h: c.height, data };
}

export async function loadData(base = './data/') {
  const json = async (name, needed) => {
    let why = 'is not there';
    try { const r = await fetch(`${base}${name}.json`); if (r.ok) return await r.json(); why = `could not be read (${r.status})`; }
    catch (e) { why = `could not be read (${e.message})`; }
    if (needed) throw new Error(`The map's data: ${base}${name}.json ${why}.`);
    console.warn(`The map's data: ${base}${name}.json ${why}; going on without it.`);
    return null;
  };
  const [land, water, roads, info, districts, counties, places, landmarks, stories, legislative, legislators] = await Promise.all([...NEEDED.map((n) => json(n, true)), ...EXTRA.map((n) => json(n, false))]);
  if (info.grid.w !== G.w || info.grid.h !== G.h || info.grid.cell !== G.cell) throw new Error(`The map's data: rasters.json is on a ${info.grid.w} x ${info.grid.h} grid, not the map's ${G.w} x ${G.h}.`);
  const onG = async (file) => {
    const p = await pngData(base + file);
    if (p.w !== G.w || p.h !== G.h) throw new Error(`The map's data: ${base}${file} is ${p.w} x ${p.h}, not the map's ${G.w} x ${G.h}.`);
    return p.data;
  };
  const sets = ['coverA', 'coverB', 'coverC'], n = G.w * G.h;
  const density = places && places.density && places.density.w === G.w && places.density.h === G.h ? places.density.file : null;
  if (places && !density) console.warn("The map's data: places.json has no picture of where people live on the map's grid; going on without it.");
  const lost = (e) => { console.warn(`${e.message} Going on without the picture of where people live.`); return null; };
  const [g, people, ...shares] = await Promise.all([onG(info.guide.file), density ? onG(density).catch(lost) : null, ...sets.map((s) => onG(info[s].file))]);
  const guide = new Float32Array(n), cover = {}, pop = people ? new Uint16Array(n) : null;
  for (let k = 0; k < n; k++) guide[k] = (g[4 * k] * 256 + g[4 * k + 1]) / 10 - 1000;        // (rasters.json: metres = (R * 256 + G) / 10 - 1000)
  if (pop) for (let k = 0; k < n; k++) pop[k] = people[4 * k] * 256 + people[4 * k + 1];      // (places.json: people = R * 256 + G)
  sets.forEach((s, m) => info[s].channels.forEach((name, c) => {
    const f = cover[name] = new Float32Array(n), d = shares[m];
    for (let k = 0; k < n; k++) f[k] = d[4 * k + c] / 255;
  }));
  return { land, districts, counties, water, places, roads, landmarks, stories, legislative, legislators, rasters: { guide, cover, pop, info } };
}
