// THE GROUND'S MESH: one skin for the whole map, land and water alike (a point on water stands at its water's
// level, so the water lies flat without a mesh of its own). A point stands on the centre of every cell of G, the
// map's half-km grid (proj.js), or of every `stride`th cell on a slow machine, with the last row and column always
// kept, so the map ends at the same edge on every tier. The points are joined into triangles as one big sheet would
// be, and the sheet is cut into chunks of at most 128 squares each way. A chunk's points can then be numbered in 16
// bits, which every graphics card takes; the chunks out of sight are not drawn; and three.js's own tools work on
// each as on any mesh (any material, ray casting, bounding boxes). Neighbouring chunks hold the points of their
// shared edge at the very same places, so no crack opens between them, and chunks of one size share one list of
// triangles. The points carry their places and nothing else: no slopes (the ground's shader reads those from the
// land's picture) and no texture coordinates (it works them out from the place).
//
// ON A COARSE MESH (a stride over 1) a shore falls between two points, one on the water and one a km up the bank,
// and the water painted between them would climb the bank with the triangle. So there, given the land's `shore`, a
// point with water on a cell beside its own stands at that water's level too: a lake keeps a level rim a point
// wide, a river a level bed. Only such points leave the land's own heights, and only on a coarse mesh.
//
// Round the map's four edges a SKIRT hangs from the ground's own edge down to MESH.under, so the map reads as a
// slab on a table, not a sheet of paper. It has a plain material of its own, lit by the scene's lights.
//
//   makeGroundMesh(G, { stride = 1, shore = null }) -> mesh
//     G: { w, h, cell }, proj.js's;   shore: land.shore ({ d: km to the nearest water, under 0 on it; level: that
//     water's }), which only a coarse mesh needs
//   mesh.group: a THREE.Group holding every chunk and the skirt, to put in the scene
//   mesh.setHeights(H): the points lifted to H, a field on G (land.H), and each chunk's box and sphere set from
//     them (what three.js leaves undrawn when it is out of sight, and what a ray is tried against first)
//   mesh.setMaterial(material): the ground's material, on every chunk (the skirt keeps its own)
//   mesh.setField(name, ...fields): one more number for every point, or a few, read from fields on G at the point's
//     cell and handed to the shader as the attribute `name` (the nearest water's level and kind, say)
//   mesh.heightAt(x, z): the height of the DRAWN surface at a place (km): the triangles themselves, which on a
//     coarse mesh are not quite land.heightAt's smooth answer. What must stand exactly on the ground stands on this
//   mesh.chunks: [{ mesh, cells }] (cells: for each point of the chunk, its cell's index in G)
//   mesh.skirt: the skirt's THREE.Mesh;   mesh.tris: how many triangles there are in all
import * as THREE from 'three';
import { xOf, zOf, iOf, jOf } from './proj.js';
import { clamp } from './fields.js';

export const MESH = {
  chunk: 128,                                          // (squares) a chunk's size each way at most: 129 x 129 points, a quarter of what 16 bits can number
  under: -6,                                           // the height the skirt hangs down to: the slab's underside (the sea is 0, Rainier 20)
  side: 0x76808c,                                      // the skirt's colour: a grey slate (the tone curve leaves it dark, but lighter than the page behind it)
};

export function makeGroundMesh(G, { stride = 1, shore = null } = {}) {
  // the cells that get a point, along a row and down a column: every `stride`th, and the last
  const every = (n) => { const out = []; for (let i = 0; i < n - 1; i += stride) out.push(i); out.push(n - 1); return out; };
  const cols = every(G.w), rows = every(G.h), nx = cols.length, nz = rows.length, group = new THREE.Group(), chunks = [], spans = [], lists = {};
  const tops = new Float32Array(nx * nz);                              // every point's height, row by row (point (a, b) stands on cell (cols[a], rows[b]))
  let tris = 0;

  // a chunk's triangles: two a square, wound to face up, meeting along the square's south-west to north-east diagonal
  const triangles = (nc, nr) => {
    const key = `${nc} x ${nr}`;
    if (lists[key]) return lists[key];
    const list = new Uint16Array((nc - 1) * (nr - 1) * 6);
    for (let r = 0, o = 0; r < nr - 1; r++) for (let c = 0; c < nc - 1; c++) {
      const nw = r * nc + c, sw = nw + nc;
      list[o++] = nw; list[o++] = sw; list[o++] = nw + 1; list[o++] = sw; list[o++] = sw + 1; list[o++] = nw + 1;
    }
    return (lists[key] = new THREE.BufferAttribute(list, 1));
  };

  for (let r0 = 0; r0 < nz - 1; r0 += MESH.chunk) for (let c0 = 0; c0 < nx - 1; c0 += MESH.chunk) {
    const nc = Math.min(MESH.chunk, nx - 1 - c0) + 1, nr = Math.min(MESH.chunk, nz - 1 - r0) + 1;   // (its points: one more than its squares each way, the last shared with the next chunk)
    const pos = new Float32Array(nc * nr * 3), cells = new Int32Array(nc * nr);
    for (let r = 0, v = 0; r < nr; r++) for (let c = 0; c < nc; c++, v++) {
      const i = cols[c0 + c], j = rows[r0 + r];
      cells[v] = j * G.w + i; pos[3 * v] = xOf(i, G.cell); pos[3 * v + 2] = zOf(j, G.cell);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(triangles(nc, nr));
    geo.boundingBox = new THREE.Box3(); geo.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(geo);
    group.add(mesh); chunks.push({ mesh, cells }); spans.push([c0, r0, nc, nr]); tris += (nc - 1) * (nr - 1) * 2;   // (spans: which of the mesh's points are the chunk's: from which column and row, how many across and down)
  }

  // THE SKIRT: along each edge of the map a strip from the ground's edge straight down. Two points for each point
  // of the edge, one on the ground and one under it; each side faces outward (its triangles wound to match)
  const along = (count, point) => Array.from({ length: count }, (_, m) => point(m));
  const sides = [
    { points: along(nx, (a) => a), face: [0, 0, -1], turned: false },                          // north
    { points: along(nx, (a) => (nz - 1) * nx + a), face: [0, 0, 1], turned: true },            // south
    { points: along(nz, (b) => b * nx), face: [-1, 0, 0], turned: true },                      // west
    { points: along(nz, (b) => b * nx + nx - 1), face: [1, 0, 0], turned: false },             // east
  ];
  const edge = sides.flatMap((s) => s.points), sPos = new Float32Array(edge.length * 6), sFace = new Float32Array(edge.length * 6), sList = [];
  { let v = 0;
    for (const s of sides) for (let m = 0; m < s.points.length; m++, v += 2) {
      const p = s.points[m], x = xOf(cols[p % nx], G.cell), z = zOf(rows[Math.floor(p / nx)], G.cell);
      sPos.set([x, 0, z, x, MESH.under, z], 3 * v); sFace.set([...s.face, ...s.face], 3 * v);
      if (m) sList.push(...(s.turned ? [v - 2, v - 1, v, v, v - 1, v + 1] : [v - 2, v, v - 1, v, v + 1, v - 1]));   // (the square back to the last point: v - 2 and v on the ground, v - 1 and v + 1 under them)
    } }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('normal', new THREE.BufferAttribute(sFace, 3)); sGeo.setIndex(sList);
  const skirt = new THREE.Mesh(sGeo, new THREE.MeshLambertMaterial({ color: MESH.side }));
  group.add(skirt); tris += sList.length / 3;

  // on a coarse mesh, the height of the point on cell (i, j): where there is water on that cell or on one beside it
  // (any cell short of the next point), that water's level: of whichever such cell is deepest in its water
  const reach = stride - 1;
  const rimmed = (H, i, j) => {
    let best = -1;
    for (let y = Math.max(0, j - reach); y <= Math.min(G.h - 1, j + reach); y++) for (let x = Math.max(0, i - reach); x <= Math.min(G.w - 1, i + reach); x++) {
      const k = y * G.w + x;
      if (shore.d[k] < 0 && (best < 0 || shore.d[k] < shore.d[best])) best = k;
    }
    return best < 0 ? H[j * G.w + i] : shore.level[best];
  };

  function setHeights(H) {
    for (let b = 0, p = 0; b < nz; b++) for (let a = 0; a < nx; a++, p++) tops[p] = reach > 0 && shore ? rimmed(H, cols[a], rows[b]) : H[rows[b] * G.w + cols[a]];
    chunks.forEach(({ mesh }, m) => {
      const geo = mesh.geometry, at = geo.attributes.position, p = at.array, [c0, r0, nc, nr] = spans[m], n = nc * nr;
      let lo = Infinity, hi = -Infinity;
      for (let r = 0, v = 0; r < nr; r++) for (let c = 0, o = (r0 + r) * nx + c0; c < nc; c++, v++) { const y = tops[o + c]; p[3 * v + 1] = y; if (y < lo) lo = y; if (y > hi) hi = y; }
      at.needsUpdate = true;
      geo.boundingBox.min.set(p[0], lo, p[2]); geo.boundingBox.max.set(p[3 * n - 3], hi, p[3 * n - 1]);   // (its first point is its north-west corner, its last the south-east)
      geo.boundingBox.getBoundingSphere(geo.boundingSphere);
    });
    for (let m = 0; m < edge.length; m++) sPos[6 * m + 1] = tops[edge[m]];
    sGeo.attributes.position.needsUpdate = true; sGeo.computeBoundingSphere();
  }

  const setMaterial = (material) => { for (const c of chunks) c.mesh.material = material; };

  const setField = (name, ...fields) => {
    const size = fields.length;
    for (const { mesh, cells } of chunks) {
      const had = mesh.geometry.getAttribute(name), same = had && had.itemSize === size;   // (set again: the same buffer filled anew, so none is left behind on the graphics card)
      const a = same ? had.array : new Float32Array(cells.length * size);
      for (let v = 0; v < cells.length; v++) for (let f = 0; f < size; f++) a[v * size + f] = fields[f][cells[v]];
      if (same) had.needsUpdate = true; else mesh.geometry.setAttribute(name, new THREE.BufferAttribute(a, size));
    }
  };

  // the square of the mesh a place is in (its north-west point, and how far across and down it the place is), then
  // whichever of the square's two triangles the place is on
  function heightAt(x, z) {
    const fi = iOf(x, G.cell), fj = jOf(z, G.cell), a = clamp(Math.floor(fi / stride), 0, nx - 2), b = clamp(Math.floor(fj / stride), 0, nz - 2);
    const u = clamp((fi - cols[a]) / (cols[a + 1] - cols[a]), 0, 1), v = clamp((fj - rows[b]) / (rows[b + 1] - rows[b]), 0, 1), p = b * nx + a;
    const nw = tops[p], ne = tops[p + 1], sw = tops[p + nx], se = tops[p + nx + 1];
    return u + v <= 1 ? nw + (ne - nw) * u + (sw - nw) * v : se + (sw - se) * (1 - u) + (ne - se) * (1 - v);
  }

  return { group, setHeights, setMaterial, setField, heightAt, chunks, skirt, tris };
}
