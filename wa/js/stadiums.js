// THE STADIUMS (and Pike Place Market): Seattle's two stadiums in SoDo, side by side south of downtown, and the market
// on the waterfront north of them, made in code like the map's other pieces.
//   Lumen Field (football): a bowl of stands round a green field running north and south, the two long roofs over
//     the sidelines on their arches, and the north end left open toward the city, as the real one is
//   T-Mobile Park (baseball): stands round three sides of a diamond (home plate at the south-west corner, the
//     outfield toward the north-east), the brown infield, and its retractable roof's panels rolled back over the
//     tracks to the east, as on a fine day
// Each stands on the drawn ground at its true place, bigger than true (STADIUMS.scale) so it reads beside the towers
// downtown, which are drawn taller than true too. Their ground is kept free of houses and trees (works.js keepOut).
// They go with the Industry and ports switch, and each has a card when pointed at.
//
//   makeStadiums(app) -> { group, marks, setOn(on), rects }      app: { scene, mesh, land, onFrame } (main.js)
//   STADIUMS.places: [{ name, kind, at: [lon, lat], turn (degrees clockwise from north that its field runs), note }]
import * as THREE from 'three';
import { toMap } from './proj.js';
import { ink } from './sky.js';

export const STADIUMS = {
  scale: 2.2,                                          // drawn this much bigger than true across, so they read from a little way off
  height: 0.07,                                        // (map units) the stands' top: low and wide, as a bowl of stands is
  places: [
    { name: 'Lumen Field', kind: 'football', at: [-122.3317, 47.5952], turn: 0, note: 'Home of the Seahawks and the Sounders' },
    { name: 'T-Mobile Park', kind: 'baseball', at: [-122.3325, 47.5914], turn: 45, note: 'Home of the Mariners, under its retractable roof' },
    { name: 'Pike Place Market', kind: 'market', at: [-122.3428, 47.6094], turn: 50, note: 'The public market on the waterfront, since 1907' },
  ],
  colour: { stands: '#9aa0a8', seats: '#2f4f7a', field: '#3f9a3c', stripe: '#4fae49', dirt: '#b07a4a', white: '#f2f2ee', roof: '#d8dadc', truss: '#55595f', brick: '#8a4a3a', glass: '#4d6a86', marketWall: '#c8b59a', marketRoof: '#6a6560', sign: '#e8692a', signPost: '#3a3a3a', pier: '#8a7a66', water: '#3a6f86' },
};

// a mesh of coloured flat faces: quads and triangles each with their own colour, lit by the page's lights
function faces(build) {
  const pos = [], col = [];
  const tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(k.r, k.g, k.b); };
  const quad = (a, b, c, d, k) => { tri(a, b, c, k); tri(a, c, d, k); };
  build({ tri, quad });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// a ring of stands round an oval (rx, rz: the field's half sizes; out: how far the stands reach beyond it), rising
// outward; the run of angles kept (from, to, radians from +x round to +z) lets a side stay open
function stands(quad, rx, rz, out, h, C, from = 0, to = Math.PI * 2, steps = 40) {
  for (let s = 0; s < steps; s++) {
    const a0 = from + (to - from) * (s / steps), a1 = from + (to - from) * ((s + 1) / steps);
    const at = (a, r, y) => [Math.cos(a) * (rx + r), y, Math.sin(a) * (rz + r)];
    const seat = C.seats;
    quad(at(a0, 0, 0.02), at(a1, 0, 0.02), at(a1, out, h), at(a0, out, h), seat);                     // (the seats, rising outward)
    quad(at(a0, out, h), at(a1, out, h), at(a1, out, -0.2), at(a0, out, -0.2), C.brick);              // (the outer wall, down into the ground)
    quad(at(a0, out, h), at(a0, out + 0.01, h + 0.01), at(a1, out + 0.01, h + 0.01), at(a1, out, h), C.stands);
  }
}

function football(C, H) {
  return faces(({ tri, quad }) => {
    const fx = 0.035, fz = 0.06;                                 // (km: the field's half width and half length, true; scaled up as a whole)
    for (let k = 0; k < 10; k++) {                               // the field in mown stripes
      const z0 = -fz + (2 * fz * k) / 10, z1 = z0 + (2 * fz) / 10;
      quad([-fx, 0.03, z1], [fx, 0.03, z1], [fx, 0.03, z0], [-fx, 0.03, z0], k % 2 ? C.field : C.stripe);
    }
    quad([-fx, 0.031, 0.002], [fx, 0.031, 0.002], [fx, 0.031, -0.002], [-fx, 0.031, -0.002], C.white);   // (the halfway line)
    // the bowl, open at the north end (-z), and the two long roofs over the sidelines
    stands(quad, fx + 0.01, fz + 0.01, 0.06, H, C, -Math.PI / 2 + 0.55, 1.5 * Math.PI - 0.55);
    for (const s of [-1, 1]) {
      const x0 = s * (fx + 0.015), x1 = s * (fx + 0.075), y0 = H * 1.25, y1 = H * 1.6;
      quad([x0, y0, fz + 0.02], [x1, y1, fz + 0.02], [x1, y1, -fz - 0.02], [x0, y0, -fz - 0.02], C.roof);
      for (const z of [fz + 0.02, -fz - 0.02]) tri([x0, y0, z], [x1, y1, z], [x1, 0, z], C.truss);   // (the arches at its ends)
    }
  });
}

function baseball(C, H) {
  return faces(({ tri, quad }) => {
    // home plate at the origin, the field opening toward +x and +z (the turn sets which way that is on the map)
    const R = 0.12, n = 16, at = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    for (let s = 0; s < n; s++) {                                // the outfield: a quarter circle of grass
      const a0 = (s / n) * Math.PI / 2, a1 = ((s + 1) / n) * Math.PI / 2;
      tri([0, 0.03, 0], at(a1, R, 0.03), at(a0, R, 0.03), s % 2 ? C.field : C.stripe);
    }
    const d = 0.04, diamond = [[0, 0], [d, 0], [d, d], [0, d]].map(([x, z]) => [x, 0.032, z]);
    quad(diamond[0], diamond[3], diamond[2], diamond[1], C.dirt);   // (the infield dirt)
    const g = 0.012, inner = [[g, g], [d - g, g], [d - g, d - g], [g, d - g]].map(([x, z]) => [x, 0.034, z]);
    quad(inner[0], inner[3], inner[2], inner[1], C.field);
    // stands round the infield's three sides, behind home and down both lines
    for (let s = 0; s < 24; s++) {
      const a0 = -Math.PI * 0.55 + (s / 24) * Math.PI * 1.1 + Math.PI * 1.25 - Math.PI * 0.25, a1 = a0 + (Math.PI * 1.1) / 24;
      const r0 = 0.03, r1 = 0.095, k = C.seats;
      quad(at(a0, r0, 0.02), at(a1, r0, 0.02), at(a1, r1, H), at(a0, r1, H), k);
      quad(at(a0, r1, H), at(a1, r1, H), at(a1, r1, -0.2), at(a0, r1, -0.2), C.brick);
    }
    // the outfield wall and a low bleacher behind it
    for (let s = 0; s < n; s++) {
      const a0 = (s / n) * Math.PI / 2, a1 = ((s + 1) / n) * Math.PI / 2;
      quad(at(a0, R, 0.03), at(a1, R, 0.03), at(a1, R + 0.03, H * 0.5), at(a0, R + 0.03, H * 0.5), C.stands);
      quad(at(a0, R + 0.03, H * 0.5), at(a1, R + 0.03, H * 0.5), at(a1, R + 0.03, -0.2), at(a0, R + 0.03, -0.2), C.brick);
    }
    // the roof's panels, rolled back and stacked beside the field (out past first base, along +x)
    for (let k = 0; k < 3; k++) {
      const z0 = -0.02 + k * 0.012, z1 = z0 + 0.13, x0 = 0.15 + k * 0.01, x1 = x0 + 0.05, y = H * (1.25 + 0.12 * k);
      quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], C.roof);
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) quad([x - 0.003, 0, z], [x + 0.003, 0, z], [x + 0.003, y, z], [x - 0.003, y, z], C.truss);
    }
  });
}

// Pike Place Market: one long low market hall along the bluff, the orange sign standing on its
// roof at the corner, and below it piers reaching out into Elliott Bay (the sign's words are too small to read here)
function market(C) {
  return faces(({ quad }) => {
    const box = (x0, x1, y0, y1, z0, z1, wall, top) => {
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], wall); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], wall);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], wall); quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], wall);
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
    };
    // the hall: one long low building along the street (x), the water on its +z side
    box(-0.09, 0.09, -0.3, 0.05, -0.01, 0.025, C.marketWall, C.marketRoof);   // (narrow: a long thin hall along the street, as the real one is)
    // the sign on the roof at the corner: two posts and a wide orange board facing the street (-z)
    for (const x of [-0.06, -0.02]) box(x - 0.002, x + 0.002, 0.05, 0.075, 0.004, 0.008, C.signPost, C.signPost);
    box(-0.08, 0.0, 0.068, 0.1, 0.002, 0.01, C.sign, C.sign);
    // the piers out into the bay below, on their piles
    for (const x of [-0.07, -0.01, 0.05]) {
      box(x - 0.014, x + 0.014, -0.05, 0.006, 0.025, 0.145, C.pier, C.pier);   // (from the hall's seaward wall out into the bay)
      box(x - 0.009, x + 0.009, 0.006, 0.022, 0.035, 0.135, C.marketWall, C.marketRoof);   // (its long low pier shed, the length of the pier, as the waterfront's piers and the aquarium are built)
    }
  });
}

export function makeStadiums(app) {
  const { scene, mesh, land } = app, S = STADIUMS, C = Object.fromEntries(Object.entries(S.colour).map(([k, v]) => [k, ink(v)]));
  const group = new THREE.Group(); group.name = 'stadiums'; scene.add(group);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const marks = [], rects = [];
  const pieces = S.places.map((p) => {
    const [x, z] = toMap(...p.at), geo = p.kind === 'football' ? football(C, S.height) : p.kind === 'market' ? market(C) : baseball(C, S.height);
    const m = new THREE.Mesh(geo, material);
    const k = p.kind === 'market' ? 2.2 : 1; m.scale.set(S.scale * k, p.kind === 'market' ? 3 : 1, S.scale * k);   // (the market is small: drawn bigger again, and taller, to stand among the towers)
    m.rotation.y = -THREE.MathUtils.degToRad(p.turn);
    m.name = p.name; group.add(m);
    marks.push({ what: 'works', it: { name: p.name, kind: p.kind === 'football' ? 'Stadium' : p.kind === 'market' ? 'Market' : 'Ballpark', note: p.note }, x, y: S.height, z, on: true, group: 'industry' });
    rects.push({ x, z, r: (p.kind === 'market' ? 0.12 : 0.17) * S.scale });   // (a circle round each that houses and trees keep off)
    return { m, x, z };
  });
  // stood on the ground as it is drawn now, again whenever it changes (a new mountain style)
  let laid = -1;
  app.onFrame(() => {
    if (laid === land.version) return;
    for (const p of pieces) { p.m.position.set(p.x, mesh.heightAt(p.x, p.z), p.z); }
    laid = land.version;
  });
  const setOn = (on) => { group.visible = !!on; for (const k of marks) k.on = !!on; };
  return { group, marks, rects, setOn };
}
