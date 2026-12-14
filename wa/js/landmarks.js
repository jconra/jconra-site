// THE LANDMARKS: the things that make the map read as Washington at a glance, as a board game's pieces: little,
// bright, made in code and blown up far past their true size so they can be seen. Jacob: "Anything that is kind of
// notable that people can use as landmarks should be included such as big rivers, dams, the Gorge, farming
// communities ... like orcas in the Puget sound". Five kinds, each with its own switch:
//
// DAMS. Every dam in landmarks.json, a concrete wall across its river where the water steps down (water.js holds the
// pools behind the dams flat, with a step at each: the wall is stood on the step nearest the dam's own place), turned
// square to the river's course and as long as the water is wide there, its ends buried in the banks, with a strip of
// white water churning below it. Grand Coulee is the biggest and its own shape: a long gravity wall with its white
// spillway face in the middle and a powerhouse at each end of its foot. The Columbia's and the Snake's dams are low
// run-of-river walls with spillway piers, a powerhouse, and a navigation lock where the dam has one; the small dams
// in the hills are concrete arches bowed against their lakes, or earth embankments. A dam that holds a lake with no
// river line of the same name is stood on that lake's shore nearest its own place, along the shore.
// ORCAS. A few pods, each of DATA.pods' size, swimming slowly round loops in the deep water of the Sound, the Haro
// Strait and the Strait of Juan de Fuca: black and white, with a tall dorsal fin, each now and then diving under
// and coming up again, and now and then leaping clear, with a white ring where it comes down. Their loops are pushed
// off every shore into water at least LANDMARKS.orcas.shore km from land and LANDMARKS.orcas.deep m deep.
// FERRIES. Washington State Ferries, white and green, going back and forth on their real runs (the terminals' true
// places, set on the water by the dock), a slow gentle curve over the water from dock to dock, easing in and out,
// stopping at each dock a while, with a white wake behind. The ferries are double-ended, as the real ones are: they
// never turn round. No two ever meet: each boat keeps to its lane, to the right of its run's line, so two on one run
// pass port to port; two runs from one terminal (Colman Dock) each have their own slip along the shore; the
// Fauntleroy, Vashon and Southworth triangle is sailed round, its boats all the same way; and every run's round is a
// whole number of one beat, so the timetable comes round again and a check can step through all of it.
// FARMS. Little red barns with white trim, and a silo or two, at the corners of the farm country's fields (the
// paint's quilt: paint.js) where the land is cropped, more in the farming regions (landmarks.json's regions), a barn
// every few km; and white wind turbines, three blades turning, along the crests of the Horse Heaven Hills and on
// Whiskey Dick Mountain (the Wild Horse wind farm).
//
// HOW THEY ARE DRAWN. Each shape is one InstancedMesh (so a few draws for all of it), flat-shaded, its colours in
// its corners (written as they should show on screen: sky.js's ink), lit by the page's sun and sky as the towns are
// and darker in a hill's shadow (the land's baked shade). Each grows up out of the ground (or the water) when it
// first appears, when its switch is turned and, beyond Washington, when the map is cut at the state's line, each a
// little after its neighbours, as the trees and towns do; outside Washington they are greyed as the land is. Far
// off, the barns are thinned to the tier's budget of triangles (the trees' way: each has a rank, and only those
// under (keep / distance) ^ fall are drawn, growing in as they cross it) and a thing too small on screen is drawn a
// little bigger, and then not at all. The orcas, the ferries and the rotors are moved each frame (a few dozen).
//
//   makeLandmarks(app) -> landmarks
//     app: { renderer, scene, camera, tier, data, water, land, mesh, ground, onFrame, style } (main.js)
//   landmarks.group: the THREE.Group of all of it (in the scene)
//   landmarks.on: { dams, orcas, ferries, farms } as switched;   landmarks.setOn(on): all of them on or off, or
//     setOn(kind, on): one kind (they grow in or sink away)
//   landmarks.setCut(on): what stands beyond Washington goes (the map cut at the state's line: cut.js), or comes back
//   landmarks.marks: [{ what: 'dam' | 'falls' | 'ferry', it: { name, ... }, x, y, z, on }] the places a pointer can find (hover.js)
//   landmarks.time: the seconds the moving things go by (moved on each frame; set it to see a moment)
//   landmarks.placed: how many of each shape;   landmarks.tris: the triangles the last frame drew (as counted)
//   landmarks.ms: how long the placing took (ms);   landmarks.odd: [{ what, text }] what did not fit (a path that
//     runs aground, a dam with no water by it, two ferries that come too near)
//   landmarks.ferryCheck(step = 0.1 s) -> { ok, closest (km), between: [two runs], at (s), pairs, ms }: the ferries'
//     timetable stepped through; under ?probe it is run once and kept as landmarks.ferries
//   LANDMARKS: every number of the look
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1, toMap } from './proj.js';
import { clamp, lerp, far, at } from './fields.js';
import { QUILT } from './paint.js';
import { ink } from './sky.js';
import { KIND } from './water.js';

// every number that shapes the landmarks
export const LANDMARKS = {
  seed: 11,                                            // a different seed is a different (equally true) layout of barns and pods
  dams: {
    grand: 'Grand Coulee Dam',                         // the one drawn as itself
    main: ['Columbia River', 'Snake River'],           // the rivers whose dams are the big run-of-river kind
    river: 2,                                          // (km) a dam stands on its river's line if one of that name passes this near
    step: 1.5,                                         // (km) the water's step is looked for this far up and down the river from the dam's own place
    over: 0.35,                                        // (km) a wall runs this far into each bank
    lake: 6,                                           // (km) a dam on a lake's end is looked for this far round its place
    falls: ['Palouse Falls', 'Snoqualmie Falls'],     // the waterfalls (landmarks.json's features) drawn as a lip of rock across their river with white water pouring over it
    rise: { grand: 0.45, main: 0.2, arch: 0.26, earth: 0.16, falls: 0.4 },   // (map units) a wall's top stands this far over the water behind it
    under: 0.2,                                        // (map units) and its foot this far under the water below it
    thick: { grand: 0.9, main: 0.6, arch: 0.4, earth: 0.75, falls: 0.7 },    // (km) a wall's thickness, up and down the river
    long: { arch: 0.9, earth: 1.4, "O'Sullivan Dam": 3.2, 'Dry Falls Dam': 1.6 },   // (km) a wall on a lake's shore is this long (a dam by its name, or by its kind)
    foam: { length: 0.8, height: 0.07 },               // (km, map units) the white water below a dam: how far down the river, how high its lumps
    lock: { width: 0.3, length: 1.7 },                 // (km) a navigation lock beside a main-stem dam
  },
  orcas: {
    length: 1.3,                                       // (km) an orca, nose to flukes (a true one is 7 m: the map's things are symbols)
    speed: 0.12,                                       // (km a second) how fast a pod goes round its loop
    shore: 1.1,                                        // (km) a pod's loop is kept at least this far from land ...
    deep: 30,                                          // (m) ... and over water at least this deep
    spread: [0.9, 0.45],                               // (km) how far a pod's whales are strung out along their way, and across it
    surface: { period: [13, 19], up: 0.55, dive: 0.12, under: 0.18 },   // (s) each whale's breathing cycle: its length; the share of it at the surface, diving, under water (the rest coming up)
    leap: 0.22,                                        // the share of comings-up that are leaps clear of the water
    ring: { time: 2.6, size: [0.25, 1.4] },            // (s; orca lengths) a white ring where a whale comes up or down: how long it lasts, and how it widens
  },
  ferries: {
    length: 0.7,                                       // (km) a ferry (a true Jumbo Mark II is 140 m; 2026-12-02, to Jacob's eye: 1.6, then 1.06, then this)
    speed: 0.22,                                       // (km a second) on average over a crossing (it eases out and in, so twice this at its fastest)
    dock: 7,                                           // (s) how long a ferry waits at each dock, at the least
    beat: 20,                                          // (s) every run's whole round is stretched (its waits a little longer) to a whole number of these, so the
                                                       //   timetable as a whole comes round again and can be checked through (below)
    off: 0.3,                                          // (km) a terminal stands this far out on the water from the shore
    lane: 0.4,                                         // (km) a boat keeps this far to the right of its run's line, so two boats on one run pass port to port ...
    ease: 1.5,                                         // (km) ... coming over to it over this far from each dock (less where the water is narrower)
    room: 0.15,                                        // (km) a boat keeps at least this far off the shore when it keeps to its lane
    wake: { length: 1.15, width: 0.4 },                // (km) the wake at full speed (with the ferries)
  },
  farms: {
    chance: [0.05, 0.0125],                            // (2026-12-02, to Jacob's eye: was 0.1, 0.025; half as many barns)
                                 // the chance that a corner of fields holds a farm: in the farming regions, and anywhere else with fields
    regions: ['Palouse', 'Big Bend wheat country', 'Columbia Basin Project', 'Yakima Valley', 'Skagit Valley', 'Walla Walla Valley', 'Nooksack lowland', 'Kittitas Valley', 'Horse Heaven Hills', 'Waterville Plateau'],
    fields: 2,                                         // of the four quilt squares round a corner, at least this many are fields
    keep: { water: 0.35, road: 0.3, town: 0.08, cliff: 0.25 },   // (km) none nearer water or a highway than this; nor where a town covers this share of the cell; nor on ground this steep (0 level, 1 sheer)
    yard: 0.22,                                        // (km) the barn stands this far off the corner, into one field's corner
    barn: { l: [0.44, 0.56], w: [0.28, 0.34], h: [0.3, 0.38] },   // (map units) a barn's length, width and height to its ridge
    silo: { r: [0.055, 0.075], h: [0.4, 0.56], two: 0.25, none: 0.2, off: 0.3 },
    tile: { potato: 128, normal: 64, gaming: 64 },     // (km) the barns are drawn in square tiles this big: a tile is thinned all at once, by its nearest point (two draws a tile: fewer, bigger ones on the lowest tier)   // a silo's radius and height; the share of farms with two, and with none; (km) how far from the barn's middle
  },
  turbines: {
    height: 1.5,                                       // (map units) a turbine's tower
    blade: 0.62,                                       // (map units) a blade's length
    spin: 0.9,                                         // (radians a second) how fast the rotors turn
    face: 250,                                         // (degrees from north) the way the wind comes from: the rotors face it (the Columbia's westerlies)
    apart: 1.6,                                        // (km) between turbines
    ridge: 0.04,                                       // (map units) a turbine stands only where the ground is this much over its surroundings (a crest)
    farms: [                                           // where: a ring of landmarks.json's regions (most), or a feature's circle (most)
      { region: 'Horse Heaven Hills', most: 30 },
      { feature: 'Wild Horse Wind Farm', most: 10 },
    ],
  },
  budget: { potato: 30000, normal: 90000, gaming: 160000 },   // the most triangles of barns and silos a frame draws, by tier
  far: {
    fall: 2.5,                                         // how fast the barns thin with distance past `keep`
    px: 2,                                             // (CSS px) a thing shorter than this on screen is not drawn (it grows in from here to 1.6 times it)
    lift: { dams: [1, 0], orcas: [1.5, 10], ferries: [1.4, 10], farms: [1.8, 8] },   // (2026-12-02: orcas and ferries were 2.2 and 2.6 times from far off and read as giants beside the cranes; the ferries then 1.6)
      // a thing lower on screen than the second (CSS px) is drawn bigger, up to the first times
    ease: 0.35,                                        // (s) how quickly the share of barns kept follows the camera
  },
  grow: { time: 0.9, stagger: 1, sink: 0.12 },         // (s) how long a kind takes to grow in or go; how much each piece is staggered; how far a growing piece starts under the ground (map units)
  colour: {
    concrete: '#dedad0', crest: '#b3b0a8', spill: '#f3f8fa', power: '#c8bea8', roof: '#6f6c68', windows: '#4a5866',
    basalt: '#5d544c', earth: '#9a9670', riprap: '#a29d90', grass: '#8fa25c',
    foam: '#f6fbfb',
    orca: '#16181c', belly: '#f4f4f0', saddle: '#9aa0a6',
    hull: '#1d6b4b', white: '#f4f4ee', deck: '#d5dadb', rim: '#16242c', glass: '#2c3e52', funnel: '#1b1b1b',
    barn: '#b8382b', trim: '#f4f0e6', barnRoof: '#8a2d24', barnOthers: ['#9a6a48', '#b8a88c', '#a9adb2', '#7e8389'],   // seven barns in ten take one of these, by their seed (brown, weathered tan, grey, dark grey: 2026-12-02); the rest stay red
    silo: ['#d6d8d8', '#c2c7c9', '#3f5f86'],
    tower: '#f2f2ee',
    shadow: 0.6,                                       // what a thing in a hill's shadow keeps of its light
    beyond: 0.6,                                       // outside Washington colours are greyed this much, as the land there is
  },
  // THE PODS: each a loop (longitude, latitude), its whales' number and a name for the code's own sake
  pods: [
    { name: 'Cattle Point', n: 5, loop: [[-123.105, 48.405], [-123.060, 48.358], [-122.928, 48.322], [-122.809, 48.340], [-122.862, 48.376], [-122.994, 48.394], [-123.070, 48.420]] },   // (south of the San Juans, where the Haro Strait opens into the Strait: on this map the US half of the Haro Strait itself is too narrow for a pod)
    { name: 'Strait of Juan de Fuca', n: 4, loop: [[-123.75, 48.20], [-123.45, 48.165], [-123.20, 48.19], [-123.0, 48.235], [-123.20, 48.225], [-123.50, 48.205], [-123.78, 48.23]] },
    { name: 'Puget Sound', n: 6, loop: [[-122.455, 47.88], [-122.47, 47.76], [-122.465, 47.66], [-122.45, 47.57], [-122.43, 47.55], [-122.43, 47.64], [-122.435, 47.74], [-122.43, 47.86]] },
    { name: 'Admiralty Inlet', n: 3, loop: [[-122.70, 48.12], [-122.64, 48.04], [-122.57, 47.96], [-122.52, 47.92], [-122.58, 47.98], [-122.66, 48.06]] },
  ],
  // THE FERRY RUNS: their docks (longitude, latitude, and where two runs share a terminal the km their own slip is moved
  // along the shore, + to the north, or the east where the shore runs east and west) in order, the way between them, how
  // many boats, and a word. A run goes out and back, its boats keeping to their lanes; a round (round: true) goes on
  // from its last dock to its first, its boats all the same way round, so they need no lanes
  routes: [
    { name: 'Seattle – Bainbridge Island', boats: 2, stops: [[-122.3385, 47.6025, 0.6], [-122.5106, 47.6229]], via: [[[-122.39, 47.612], [-122.45, 47.617]]], note: 'The busiest run in the system: 35 minutes across Elliott Bay and the Sound to Winslow.' },
    { name: 'Seattle – Bremerton', boats: 1, stops: [[-122.3385, 47.6025, -0.6], [-122.6247, 47.5622]], via: [[[-122.39, 47.589], [-122.44, 47.581], [-122.48, 47.574], [-122.53, 47.578], [-122.555, 47.587], [-122.585, 47.585], [-122.605, 47.570]]], note: 'An hour across the Sound and through the narrow Rich Passage to the Navy yard town.' },
    { name: 'Edmonds – Kingston', boats: 1, stops: [[-122.3853, 47.8133], [-122.4943, 47.7961]], via: [[[-122.44, 47.809]]], note: 'Half an hour across the Sound: the way to the Kitsap and Olympic peninsulas from the north end.' },
    { name: 'Mukilteo – Clinton', boats: 1, stops: [[-122.3047, 47.9497], [-122.3517, 47.9750]], via: [[]], note: 'Twenty minutes across Possession Sound to Whidbey Island.' },
    { name: 'Fauntleroy – Vashon – Southworth', boats: 2, round: true, stops: [[-122.3962, 47.5232], [-122.4636, 47.5108], [-122.4956, 47.5130]], via: [[[-122.43, 47.515]], [[-122.48, 47.508]], [[-122.475, 47.522], [-122.44, 47.527]]], note: 'The triangle route from West Seattle to Vashon Island and the Kitsap shore.' },
    { name: 'Anacortes – San Juan Islands', boats: 1, stops: [[-122.6797, 48.5070], [-122.8826, 48.5706], [-122.9437, 48.5973], [-123.0137, 48.5357]], via: [[[-122.74, 48.512], [-122.80, 48.527], [-122.85, 48.552]], [[-122.915, 48.588]], [[-122.985, 48.595], [-123.01, 48.575], [-123.005, 48.55]]], note: 'Through the islands by Thatcher Pass and Harney Channel: Lopez, Orcas and Friday Harbor.' },
    { name: 'Port Townsend – Coupeville', boats: 1, stops: [[-122.7600, 48.1123], [-122.6727, 48.1590]], via: [[[-122.72, 48.14]]], note: 'Half an hour across Admiralty Inlet, where the tide runs hard, to Keystone on Whidbey Island.' },
    { name: 'Point Defiance – Tahlequah', boats: 1, stops: [[-122.5145, 47.3060], [-122.5070, 47.3326]], via: [[]], note: 'Fifteen minutes across Dalco Passage from Tacoma to the south end of Vashon Island.' },
  ],
};

const KINDS = ['dams', 'orcas', 'ferries', 'farms'];

// a whole-number spot and a seed scrambled into 0..1 (the same on every machine)
const hash = (a, b, s) => {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul((s + LANDMARKS.seed) | 0, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const range = (r, u) => lerp(r[0], r[1], u);
const rad = (degrees) => (degrees * Math.PI) / 180;
// is a point inside a ring (even-odd)?
const within = (ring, x, z) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
};

// ── THE SHAPES, flat-shaded, each corner with its colour (a paint: ink) ──
function shape(build) {
  const pos = [], nor = [], col = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p, q, r, c) => {
    a.subVectors(q, p); b.subVectors(r, p); n.crossVectors(a, b);
    if (n.lengthSq() < 1e-14) return;                  // (a point's tip: no triangle)
    n.normalize();
    for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
  };
  const quad = (p, q, r, s, c) => { tri(p, q, r, c); tri(p, r, s, c); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // a box: its four walls and its top (c for the walls, top for the top)
  const box = (x0, x1, y0, y1, z0, z1, c, top = c) => {
    const ring = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    for (let m = 0; m < 4; m++) { const [p, q] = [ring[m], ring[(m + 1) % 4]]; quad(V(p[0], y0, p[1]), V(q[0], y0, q[1]), V(q[0], y1, q[1]), V(p[0], y1, p[1]), c); }
    quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), top);
  };
  // a solid drawn out along x from x0 to x1: its outline in (z, y), convex, each edge its own colour (or one), and its ends
  const prism = (x0, x1, outline, cols, ends) => {
    const k = outline.length, ce = (i) => (Array.isArray(cols) ? cols[i] : cols);
    for (let i = 0; i < k; i++) { const [z0, y0] = outline[i], [z1, y1] = outline[(i + 1) % k]; quad(V(x0, y0, z0), V(x0, y1, z1), V(x1, y1, z1), V(x1, y0, z0), ce(i)); }
    for (let i = 1; i + 1 < k; i++) {
      tri(V(x0, outline[0][1], outline[0][0]), V(x0, outline[i + 1][1], outline[i + 1][0]), V(x0, outline[i][1], outline[i][0]), ends);
      tri(V(x1, outline[0][1], outline[0][0]), V(x1, outline[i][1], outline[i][0]), V(x1, outline[i + 1][1], outline[i + 1][0]), ends);
    }
  };
  // a solid turned round an axis: its outline as [along, radius, colour of the band after it], `sides` round; axis 'y' or 'x'
  const lathe = (outline, sides, axis = 'y', tint = null) => {
    const at = (u, r, s) => { const t = (s / sides) * Math.PI * 2, c = Math.cos(t) * r, d = Math.sin(t) * r; return axis === 'y' ? V(c, u, -d) : V(u, c, d); };
    for (let m = 0; m + 1 < outline.length; m++) {
      const [u0, r0, c] = outline[m], [u1, r1] = outline[m + 1];
      for (let s = 0; s < sides; s++) {
        const p = at(u0, r0, s), q = at(u0, r0, s + 1), r = at(u1, r1, s + 1), w = at(u1, r1, s);
        const cc = tint ? tint((u0 + u1) / 2, (s + 0.5) / sides, c) : c;
        quad(p, q, r, w, cc);
      }
    }
  };
  build({ tri, quad, box, prism, lathe, V });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// every shape is a unit: a dam 1 across (x) its river, 1 high, 1 thick (+z downstream), standing on y = 0; the
// others 1 long, forward along +x
function makeShapes() {
  const C = LANDMARKS.colour, P = Object.fromEntries(Object.entries(C).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, ink(v)]));
  const silo = C.silo.map((h) => ink(h));
  return {
    // Grand Coulee: a gravity wall, its upstream face sheer and its downstream face sloping, the white spillway in
    // the middle third with piers along its crest, a powerhouse at each end of its foot
    grand: shape(({ prism, box }) => {
      const wall = [[-0.45, 0], [-0.45, 1], [-0.2, 1], [0.5, 0]];
      prism(-0.5, -0.17, wall, [P.concrete, P.crest, P.concrete, P.concrete], P.concrete);
      prism(-0.17, 0.17, wall, [P.concrete, P.crest, P.spill, P.concrete], P.concrete);
      prism(0.17, 0.5, wall, [P.concrete, P.crest, P.concrete, P.concrete], P.concrete);
      for (let k = 0; k <= 10; k++) { const x = -0.17 + (0.34 * k) / 10; box(x - 0.008, x + 0.008, 1, 1.07, -0.42, -0.24, P.concrete); }
      for (const s of [-1, 1]) {
        box(s > 0 ? 0.22 : -0.47, s > 0 ? 0.47 : -0.22, 0, 0.34, 0.32, 0.62, P.power, P.roof);
        box(s > 0 ? 0.24 : -0.45, s > 0 ? 0.45 : -0.24, 0.2, 0.26, 0.619, 0.625, P.windows);
      }
    }),
    // a run-of-river dam: a low wall, its spillway half with gate piers and a white face, a powerhouse on the other half
    main: shape(({ prism, box }) => {
      const wall = [[-0.3, 0], [-0.3, 1], [0.02, 1], [0.32, 0.12], [0.32, 0]];
      prism(-0.5, 0, wall, [P.concrete, P.crest, P.spill, P.spill, P.concrete], P.concrete);
      prism(0, 0.5, wall, [P.concrete, P.crest, P.concrete, P.concrete, P.concrete], P.concrete);
      for (let k = 0; k <= 9; k++) { const x = -0.48 + (0.46 * k) / 9; box(x - 0.012, x + 0.012, 1, 1.3, -0.28, -0.02, P.concrete, P.crest); }
      box(0.04, 0.46, 0, 0.8, 0.0, 0.5, P.power, P.roof);
      box(0.06, 0.44, 0.5, 0.62, 0.499, 0.505, P.windows);
    }),
    // a concrete arch in the hills, bowed upstream
    arch: shape(({ quad, V }) => {
      const n = 10, half = 0.1;
      const zc = (x) => 0.3 - 0.6 * (1 - 4 * x * x);
      for (let k = 0; k < n; k++) {
        const xa = -0.5 + k / n, xb = xa + 1 / n, ya = 1, yb = 1;   // (its spillway: the white chute down the middle of its face)
        quad(V(xa, 0, zc(xa) - half), V(xa, ya, zc(xa) - half), V(xb, yb, zc(xb) - half), V(xb, 0, zc(xb) - half), P.concrete);
        quad(V(xb, 0, zc(xb) + half), V(xb, yb, zc(xb) + half), V(xa, ya, zc(xa) + half), V(xa, 0, zc(xa) + half), P.concrete);
        quad(V(xa, ya, zc(xa) - half), V(xa, ya, zc(xa) + half), V(xb, yb, zc(xb) + half), V(xb, yb, zc(xb) - half), P.crest);
        if (k === n / 2 - 1 || k === n / 2) quad(V(xa, ya * 0.97, zc(xa) + half + 0.004), V(xb, yb * 0.97, zc(xb) + half + 0.004), V(xb, 0.25, zc(xb) + half + 0.004), V(xa, 0.25, zc(xa) + half + 0.004), P.spill);
      }
    }),
    // a waterfall: a lip of dark basalt across the river, white water pouring over the middle of its face in a
    // curtain bowed out downstream, and a white crest where it goes over
    falls: shape(({ prism, quad, V }) => {
      const rock = [[-0.5, 0], [-0.5, 0.85], [-0.2, 1], [0.1, 1], [0.15, 0.4], [0.2, 0]];
      prism(-0.5, -0.3, rock, P.basalt, P.basalt); prism(0.3, 0.5, rock, P.basalt, P.basalt);
      prism(-0.3, 0.3, [[-0.5, 0], [-0.5, 0.8], [-0.2, 0.93], [0.1, 0.93], [0.15, 0.4], [0.2, 0]], [P.basalt, P.foam, P.foam, P.foam, P.basalt, P.basalt], P.basalt);
      const n = 8, bow = (x) => 0.12 * (1 - Math.pow(x / 0.3, 2));
      for (let k = 0; k < n; k++) {
        const xa = -0.3 + (0.6 * k) / n, xb = xa + 0.6 / n;
        quad(V(xa, 0.93, 0.1), V(xa, 0.45, 0.16 + bow(xa)), V(xb, 0.45, 0.16 + bow(xb)), V(xb, 0.93, 0.1), P.foam);
        quad(V(xa, 0.45, 0.16 + bow(xa)), V(xa, 0, 0.24 + bow(xa)), V(xb, 0, 0.24 + bow(xb)), V(xb, 0.45, 0.16 + bow(xb)), P.spill);
      }
    }),
    // an earth embankment: stone on its upstream slope, grass on its downstream, a road along its crest
    earth: shape(({ prism }) => prism(-0.5, 0.5, [[-0.5, 0], [-0.07, 1], [0.07, 1], [0.5, 0]], [P.riprap, P.crest, P.grass, P.earth], P.earth)),
    // a navigation lock: its two long walls (1 wide, 1 long along the river, 1 high)
    lock: shape(({ box }) => { box(-0.5, -0.38, 0, 1, -0.5, 0.5, P.concrete, P.crest); box(0.38, 0.5, 0, 1, -0.5, 0.5, P.concrete, P.crest); }),
    // the white water below a dam: a low sheet of foam over a strip 1 across, 1 down the river (from z = 0), 1 high,
    // ragged at its far edge, with lumps of foam churning on it, thickest at the dam's foot
    foam: shape(({ tri, quad, V }) => {
      const n = 12, edge = (k) => 0.45 + 0.35 * hash(k, 5, 90);
      for (let k = 0; k < n; k++) { const xa = -0.5 + k / n, xb = xa + 1 / n; quad(V(xa, 0.15, 0), V(xa, 0.05, edge(k)), V(xb, 0.05, edge(k + 1)), V(xb, 0.15, 0), P.foam); }
      for (let k = 0; k < 90; k++) {
        const x = -0.49 + 0.98 * hash(k, 1, 90), z = Math.pow(hash(k, 2, 90), 1.8) * 0.85, r = 0.012 + 0.025 * hash(k, 3, 90), h = (0.5 + 0.5 * hash(k, 4, 90)) * (1 - 0.6 * z), rz = r * 3;
        const top = V(x, h, z + rz * 0.3), ring = [V(x - r, 0, z), V(x, 0, z - rz * 0.4), V(x + r, 0, z), V(x, 0, z + rz)];
        for (let m = 0; m < 4; m++) tri(ring[m], ring[(m + 1) % 4], top, P.foam);
      }
    }),
    // an orca: a spindle black above and white below, the white patch behind its eye, the grey saddle behind its fin,
    // a tall dorsal fin, flippers and flukes. 1 long, nose at +x, its middle at its back's height under y = 0.1
    orca: shape(({ lathe, tri, V }) => {
      const prof = [[-0.5, 0.004], [-0.42, 0.045], [-0.3, 0.085], [-0.15, 0.12], [0, 0.135], [0.12, 0.13], [0.22, 0.12], [0.32, 0.1], [0.4, 0.075], [0.46, 0.045], [0.5, 0.006]].map(([u, r]) => [u, r, P.orca]);
      lathe(prof, 10, 'x', (u, s) => {
        const ang = s * Math.PI * 2, up = Math.cos(ang), side = Math.abs(Math.sin(ang));
        if (up < -0.35 && u > -0.38) return P.belly;                       // (the white belly and chin)
        if (u > 0.2 && u < 0.33 && up > 0.05 && up < 0.6 && side > 0.6) return P.belly;   // (the eye patch)
        if (u > -0.17 && u < -0.05 && up > 0.75) return P.saddle;          // (the saddle)
        return P.orca;
      });
      tri(V(0.06, 0.12, 0.012), V(-0.08, 0.12, 0.012), V(-0.03, 0.42, 0), P.orca); tri(V(-0.08, 0.12, -0.012), V(0.06, 0.12, -0.012), V(-0.03, 0.42, 0), P.orca);
      for (const s of [-1, 1]) {
        tri(V(-0.44, 0, 0), V(-0.6, 0.01, 0.16 * s), V(-0.55, 0, 0), P.orca); tri(V(-0.44, 0, 0), V(-0.55, 0, 0), V(-0.6, 0.01, 0.16 * s), P.orca);
        tri(V(0.28, -0.06, 0.1 * s), V(0.14, -0.08, 0.24 * s), V(0.2, -0.06, 0.1 * s), P.orca); tri(V(0.28, -0.06, 0.1 * s), V(0.2, -0.06, 0.1 * s), V(0.14, -0.08, 0.24 * s), P.orca);
      }
    }),
    // a Washington State ferry: double-ended, a green-banded white hull pointed at both ends, the car deck, the
    // passenger cabin with its band of windows, a wheelhouse at each end, the funnel in the middle. 1 long, its
    // waterline at y = 0
    ferry: shape(({ tri, quad, box, V }) => {
      const hull = [[0.5, 0], [0.36, 0.13], [-0.36, 0.13], [-0.5, 0], [-0.36, -0.13], [0.36, -0.13]];
      const band = (y0, y1, c, inset = 0) => { for (let m = 0; m < 6; m++) { const [ax, az] = hull[m], [bx, bz] = hull[(m + 1) % 6], k = 1 - inset; quad(V(bx * k, y0, bz * k), V(ax * k, y0, az * k), V(ax * k, y1, az * k), V(bx * k, y1, bz * k), c); } };
      band(-0.05, 0.025, P.hull); band(0.025, 0.07, P.white);
      // (a dark rim on the water round it, as a board game outlines its pieces, so it reads on a bright sea)
      for (let m = 0; m < 6; m++) { const a = hull[m], b = hull[(m + 1) % 6]; tri(V(0, 0.004, 0), V(b[0] * 1.14, 0.004, b[1] * 1.5), V(a[0] * 1.14, 0.004, a[1] * 1.5), P.rim); }
      for (let m = 1; m < 5; m++) tri(V(hull[0][0], 0.07, hull[0][1]), V(hull[m + 1][0], 0.07, hull[m + 1][1]), V(hull[m][0], 0.07, hull[m][1]), P.deck);
      box(-0.4, 0.4, 0.07, 0.085, -0.125, 0.125, P.white); box(-0.4, 0.4, 0.085, 0.12, -0.118, 0.118, P.glass); box(-0.4, 0.4, 0.12, 0.135, -0.125, 0.125, P.white, P.deck);
      box(-0.28, 0.28, 0.135, 0.158, -0.12, 0.12, P.white); box(-0.28, 0.28, 0.158, 0.178, -0.118, 0.118, P.glass); box(-0.28, 0.28, 0.178, 0.2, -0.12, 0.12, P.white, P.deck);
      for (const s of [-1, 1]) { box(s > 0 ? 0.25 : -0.32, s > 0 ? 0.32 : -0.25, 0.2, 0.215, -0.06, 0.06, P.white); box(s > 0 ? 0.25 : -0.32, s > 0 ? 0.32 : -0.25, 0.215, 0.235, -0.058, 0.058, P.glass); box(s > 0 ? 0.25 : -0.32, s > 0 ? 0.32 : -0.25, 0.235, 0.245, -0.062, 0.062, P.white); }
      box(-0.035, 0.035, 0.2, 0.25, -0.045, 0.045, P.white); box(-0.035, 0.035, 0.25, 0.27, -0.045, 0.045, P.hull); box(-0.035, 0.035, 0.27, 0.29, -0.045, 0.045, P.funnel);
    }),
    // a barn: red walls, a gambrel roof, white trim along its eaves, at its corners and round its big doors at both
    // ends, and a white loft door. 1 long (x), 1 wide, 1 high to its ridge
    barn: shape(({ prism, quad, V }) => {
      prism(-0.5, 0.5, [[-0.5, 0], [-0.5, 0.55], [-0.36, 0.84], [0, 1], [0.36, 0.84], [0.5, 0.55], [0.5, 0]], [P.barn, P.barnRoof, P.barnRoof, P.barnRoof, P.barnRoof, P.barn, P.barn], P.barn);
      for (const s of [-1, 1]) {
        // (each layer stands clear of the one behind it, so they never fight for the same depth: the trim out from the
        // wall, the red door panel out from the trim round it; a barn is small, so the steps are a few hundredths)
        const out = (d) => s * (0.5 + d), f = (y0, y1, z0, z1, c, d = 0.02) => { const e = out(d); return s > 0 ? quad(V(e, y0, z1), V(e, y0, z0), V(e, y1, z0), V(e, y1, z1), c) : quad(V(e, y0, z0), V(e, y0, z1), V(e, y1, z1), V(e, y1, z0), c); };
        f(0, 0.44, -0.22, 0.22, P.trim); f(0.04, 0.4, -0.17, 0.17, P.barn, 0.04); f(0.62, 0.76, -0.08, 0.08, P.trim);
        f(0, 0.55, 0.44, 0.5, P.trim); f(0, 0.55, -0.5, -0.44, P.trim);
        quad(V(-0.52, 0.53, s * 0.52), V(0.52, 0.53, s * 0.52), V(0.52, 0.59, s * 0.52), V(-0.52, 0.59, s * 0.52), P.trim);
      }
    }),
    // a silo: a cylinder under a dome (white: its colour is the instance's). 1 across, 1 high
    silo: shape(({ lathe }) => lathe([[0, 0.5, P.trim], [0.88, 0.5, P.trim], [0.97, 0.3, P.trim], [1, 0, P.trim]], 6)),
    // a wind turbine's tower and nacelle (1 high; the rotor's hub at (0.06, 1, 0) toward +x, the way it faces)
    tower: shape(({ lathe, box }) => { lathe([[0, 0.035, P.tower], [0.97, 0.018, P.tower], [0.98, 0, P.tower]], 6); box(-0.06, 0.06, 0.975, 1.02, -0.022, 0.022, P.tower); }),
    // the rotor: three blades round its hub, in the y-z plane, turning about x (1 is a blade's length)
    rotor: shape(({ tri, V }) => {
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), p = (u, w) => V(0.01, c * u - s * w, s * u + c * w), q = (u, w) => V(-0.01, c * u - s * w, s * u + c * w);
        tri(p(0.04, -0.045), p(1, 0), p(0.04, 0.03), P.tower); tri(q(0.04, -0.045), q(0.04, 0.03), q(1, 0), P.tower);
        tri(p(0.04, -0.045), q(0.04, -0.045), q(1, 0), P.tower); tri(p(0.04, 0.03), q(1, 0), q(0.04, 0.03), P.tower);
      }
    }),
    silos: silo,
  };
}
const trisOf = (g) => g.attributes.position.count / 3;

// the flat white things laid on the water, added to its colour (a ring where a whale comes up, a ferry's wake):
// white at their strongest, black where they fade
function ringShape() {
  const pos = [], col = [], n = 28;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2;
    const P = [[0.78 * Math.cos(a), 0.78 * Math.sin(a), 0.2], [Math.cos(a), Math.sin(a), 1], [Math.cos(b), Math.sin(b), 1], [0.78 * Math.cos(b), 0.78 * Math.sin(b), 0.2]];
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(P[i][0], 0, P[i][1]); col.push(P[i][2], P[i][2], P[i][2]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// a wake: two arms of a V spreading back from the stern (x = 0) to x = -1, and the churned water between, fading
function wakeShape() {
  const pos = [], col = [], n = 10, arm = 0.05;
  const put = (x, z, c) => { pos.push(x, 0, z); col.push(c, c, c); };
  for (let k = 0; k < n; k++) {
    const u0 = k / n, u1 = (k + 1) / n, f0 = Math.pow(1 - u0, 1.6), f1 = Math.pow(1 - u1, 1.6);
    for (const s of [-1, 1]) {
      const z0 = s * (0.05 + 0.45 * u0), z1 = s * (0.05 + 0.45 * u1);
      put(-u0, z0, f0); put(-u1, z1, f1); put(-u1, z1 + s * arm, 0); put(-u0, z0, f0); put(-u1, z1 + s * arm, 0); put(-u0, z0 + s * arm, 0);
      put(-u0, z0, f0); put(-u1, z1 - s * arm, 0); put(-u1, z1, f1); put(-u0, z0, f0); put(-u0, z0 - s * arm, 0); put(-u1, z1 - s * arm, 0);
    }
    const w0 = 0.06 * (1 - u0 * 0.5), w1 = 0.06 * (1 - u1 * 0.5), g0 = 0.6 * f0, g1 = 0.6 * f1;
    put(-u0, -w0, g0); put(-u1, -w1, g1); put(-u1, w1, g1); put(-u0, -w0, g0); put(-u1, w1, g1); put(-u0, w0, g0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// THE SHADER'S PART: each piece's size from its distance (thinned, lifted when small, gone when tiny), its growth
// when switched on, off or cut, its rise out of the ground; outside Washington greyed, in a hill's shadow darker
const LM_VERT = /* glsl */`
  attribute vec4 aLm;                                  // beyond Washington (0/1), its own seed, rank, shade
  uniform vec4 uLmGrow;                                // shown 0..1, cut 0..1, stagger, sink (map units)
  uniform vec4 uLmFar;                                 // keep (km), fall, CSS px a map unit makes at 1 km, least px
  uniform vec3 uLmLift;                                // the most it is lifted, the px it is lifted toward, how much the foam churns
  uniform float uLmTime;
  varying vec3 vLm;
`;
const LM_MAIN = /* glsl */`
  #include <begin_vertex>
  {
    vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float d = max(distance(cameraPosition, base), 1e-3);
    float kept = min(1.0, pow(uLmFar.x / d, uLmFar.y));
    float sy = max(length(instanceMatrix[1].xyz), 1e-4);
    float px = sy * uLmFar.z / d, lift = clamp(uLmLift.y / max(px, 1e-4), 1.0, uLmLift.x);
    float g = clamp((kept - aLm.z) / (0.25 * kept + 1e-4), 0.0, 1.0) * smoothstep(uLmFar.w, 1.6 * uLmFar.w, px * lift);
    float st = uLmGrow.z, own = aLm.y * st;
    g *= clamp(uLmGrow.x * (1.0 + st) - own, 0.0, 1.0);
    g *= 1.0 - aLm.x * clamp(uLmGrow.y * (1.0 + st) - own, 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g);
    transformed.y *= 1.0 + uLmLift.z * (0.35 * sin(uLmTime * 5.0 + position.x * 31.0 + position.z * 17.0) - 0.1);
    transformed *= g * lift;
    transformed.y -= (1.0 - g) * uLmGrow.w / sy;
    vLm = vec3(aLm.x, aLm.w, aLm.y);
  }
`;
const LM_FRAG = /* glsl */`
  uniform float uLmGrey, uLmBarns;                     // how far greyed beyond Washington; 1 on the farms' material: barns take a colour of their own (below)
  uniform vec3 uLmBarn[4];                             // the barns' colours other than red
  varying vec3 vLm;
`;
const LM_COLOUR = /* glsl */`
  #include <color_fragment>
  // a barn's red (its walls, and its darker roof) given its own colour by its seed: a share stay red, the rest brown or
  // grey, as most modern barns are (2026-12-02, to Jacob's eye); the white trim and the silos are not red, so keep theirs
  if (uLmBarns > 0.5 && diffuseColor.r > 1.6 * diffuseColor.g + 0.02 && diffuseColor.r > 1.6 * diffuseColor.b + 0.02) {
    float k = fract(vLm.z * 7.31), f = diffuseColor.r / 0.48;
    vec3 c = k < 0.25 ? uLmBarn[0] : k < 0.5 ? uLmBarn[1] : k < 0.75 ? uLmBarn[2] : uLmBarn[3];
    if (fract(vLm.z * 3.17) > 0.3) diffuseColor.rgb = c * f;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), vLm.x * uLmGrey) * vLm.y;
`;

export function makeLandmarks(app) {
  const { scene, camera, tier, data, water, land, mesh } = app, L = LANDMARKS, C = L.colour;
  const budget = L.budget[tier] || L.budget.normal;
  const S = makeShapes();
  const group = new THREE.Group(); group.name = 'landmarks'; scene.add(group);
  const on = Object.fromEntries(KINDS.map((k) => [k, true]));
  const landmarks = { group, on, cut: false, marks: [], time: 0, placed: {}, tris: 0, ms: 0, odd: [], setOn, setCut };
  const odd = (what, text) => landmarks.odd.push({ what, text });
  const pxUnit = () => innerHeight / (2 * Math.tan(rad(camera.fov / 2)));   // (CSS px a map unit makes 1 km away)

  // ── the materials: one for each kind, so each grows and goes by itself ──
  const kinds = {};
  const material = (kind, churn = 0) => {
    const [most, toward] = L.far.lift[kind] || [1, 0];
    const u = {
      uLmGrow: { value: new THREE.Vector4(0, 0, L.grow.stagger, L.grow.sink) }, uLmFar: { value: new THREE.Vector4(1e6, L.far.fall, 1000, L.far.px) },
      uLmLift: { value: new THREE.Vector3(most, toward, churn) }, uLmTime: { value: 0 }, uLmGrey: { value: C.beyond }, uLmBarns: { value: kind === 'farms' ? 1 : 0 }, uLmBarn: { value: C.barnOthers.map((h) => ink(h)) },
    };
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = LM_VERT + sh.vertexShader.replace('#include <begin_vertex>', LM_MAIN);
      sh.fragmentShader = LM_FRAG + sh.fragmentShader.replace('#include <color_fragment>', LM_COLOUR);
    };
    m.customProgramCacheKey = () => `wa-landmarks-${churn ? 1 : 0}-${kind === 'farms' ? 1 : 0}`;
    m.userData.u = u;
    (kinds[kind] = kinds[kind] || { shown: 0, list: [] }).list.push(u);
    return m;
  };
  // an InstancedMesh of a shape for n pieces, each with its matrix and its aLm (beyond, seed, rank, shade)
  const instanced = (geo, mat, n, name) => {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
    g.setAttribute('aLm', new THREE.InstancedBufferAttribute(new Float32Array(4 * Math.max(n, 1)), 4));
    const im = new THREE.InstancedMesh(g, mat, Math.max(n, 1));
    im.count = n; im.frustumCulled = false; im.name = name;
    group.add(im);
    return im;
  };
  const glow = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  // ── what the land says at a place ──
  const cell = (x, z) => clamp(Math.round((z - Z0) / G.cell - 0.5), 0, G.h - 1) * G.w + clamp(Math.round((x - X0) / G.cell - 0.5), 0, G.w - 1);
  const beyondAt = (x, z) => (at(land.inWA, G, x, z) < 0.5 ? 1 : 0);
  const shadeAt = (x, z) => lerp(C.shadow, 1, land.shade[cell(x, z)]);
  const grad = (x, z, e = 0.25) => { const gx = water.sdfAt(x + e, z) - water.sdfAt(x - e, z), gz = water.sdfAt(x, z + e) - water.sdfAt(x, z - e), l = far(gx, gz) || 1; return [gx / l, gz / l]; };
  const depthAt = (x, z) => at(water.depth, water.F, x, z);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), e3 = new THREE.Euler(0, 0, 0, 'YZX');
  const setPiece = (im, i, x, y, z, yaw, sx, sy, sz, info, pitch = 0) => {
    e3.set(0, yaw, pitch); q4.setFromEuler(e3);
    m4.compose(v3.set(x, y, z), q4, s3.set(sx, sy, sz)); im.setMatrixAt(i, m4);
    if (info) im.geometry.attributes.aLm.array.set(info, 4 * i);
  };

  // ── PATHS over the water: a smooth curve through the given points, pushed off every shore ──
  // pts: [[x, z]]; closed: a loop; margin: (km) how far from land; deep: (m) how deep at least; fixed: the ends stay
  const STEP = 0.1;
  function path(pts, { closed = false, margin = 0.3, deep = 0, name = '' } = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal');
    let p = curve.getSpacedPoints(Math.max(8, Math.ceil(curve.getLength() / STEP))).map((v) => [v.x, v.z]);
    if (closed) p.pop();
    const n = p.length, fixed = (i) => !closed && (i < 3 || i > n - 4);
    const wet = (x, z) => water.sdfAt(x, z) < -margin && (!deep || depthAt(x, z) >= deep);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < n; i++) {
        if (fixed(i)) continue;
        let [x, z] = p[i];
        for (let k = 0; k < 60 && !wet(x, z); k++) { const [gx, gz] = grad(x, z); x -= gx * 0.1; z -= gz * 0.1; }
        p[i] = [x, z];
      }
      // (smoothed again, so the pushed points make no kinks)
      for (let s = 0; s < 3; s++) {
        const q = p.map((v) => v.slice());
        for (let i = 0; i < n; i++) {
          if (fixed(i)) continue;
          const a = p[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
          q[i] = [(a[0] + 2 * p[i][0] + b[0]) / 4, (a[1] + 2 * p[i][1] + b[1]) / 4];
        }
        p = q;
      }
    }
    let dry = 0;
    for (let i = 0; i < n; i++) if (!fixed(i) && water.sdfAt(p[i][0], p[i][1]) > -Math.min(margin, 0.15)) dry++;
    if (dry) odd('path', `${name}: ${dry} of ${n} points of its way are on land or by the shore`);
    const s = new Float32Array(n + (closed ? 1 : 0));
    for (let i = 1; i < s.length; i++) { const a = p[i - 1], b = p[i % n]; s[i] = s[i - 1] + far(b[0] - a[0], b[1] - a[1]); }
    const len = s[s.length - 1];
    // where along it: [x, z, dx, dz] at a distance from its start (a loop's distance taken round)
    const atS = (d) => {
      if (closed) d = ((d % len) + len) % len; else d = clamp(d, 0, len);
      let lo = 0, hi = s.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= d) lo = m; else hi = m; }
      const a = p[lo % n], b = p[hi % n], t = (d - s[lo]) / Math.max(s[hi] - s[lo], 1e-6), dx = b[0] - a[0], dz = b[1] - a[1], l = far(dx, dz) || 1;
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), dx / l, dz / l];
    };
    const nearest = (x, z) => { let best = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = far(p[i][0] - x, p[i][1] - z); if (d < bd) { bd = d; best = i; } } return s[best]; };
    return { pts: p, len, at: atS, nearest };
  }

  // ════ DAMS ════
  const D = L.dams, dams = [];
  function placeDams() {
    dams.length = 0;
    const lms = data.landmarks || {}, falls = (lms.features || []).filter((f) => D.falls.includes(f.name));
    for (const d of [...(lms.dams || []), ...falls]) {
      const kind = falls.includes(d) ? 'falls' : d.name === D.grand ? 'grand' : D.main.includes(d.river) ? 'main' : /earth/i.test(d.note || '') ? 'earth' : 'arch';
      // on its river's line: the nearest point of the river of its name (a waterfall: of any river), then the biggest step near it
      let best = null, bd = D.river;
      if (d.river || kind === 'falls') water.rivers.forEach((r) => { if (d.river && r.name !== d.river && !r.name.startsWith(d.river.split(' ')[0] + ' ')) return; r.pts.forEach((p, i) => { const q = far(p[0] - d.x, p[1] - d.z); if (q < bd) { bd = q; best = [r, i]; } }); });
      let x, z, dx, dz, up, down, across = null;
      if (best) {
        const [r, i] = best, reach = Math.round(D.step / 0.25), n = r.pts.length;
        let at0 = i, step = 0.01;
        for (let q = Math.max(1, i - reach); q <= Math.min(n - 1, i + reach); q++) { const s = r.level[q - 1] - r.level[q]; if (s > step) { step = s; at0 = q; } }
        const a = r.pts[Math.max(0, at0 - 1)], b = r.pts[at0], A = r.pts[Math.max(0, at0 - 3)], B = r.pts[Math.min(n - 1, at0 + 2)];
        x = (a[0] + b[0]) / 2; z = (a[1] + b[1]) / 2; dx = B[0] - A[0]; dz = B[1] - A[1];
        const l = far(dx, dz) || 1; dx /= l; dz /= l;
        up = r.level[Math.max(0, at0 - 3)]; down = r.level[Math.min(n - 1, at0 + 2)];
        // as wide as the water there: out each way across the river to the banks
        const ax = dz, az = -dx, out = (s) => { let t = 0; while (t < 8 && water.sdfAt(x + ax * s * t, z + az * s * t) < 0) t += 0.05; return t; };
        const l1 = out(1), l0 = out(-1);
        x += ax * (l1 - l0) / 2; z += az * (l1 - l0) / 2;
        across = l1 + l0 + 2 * D.over * (kind === 'grand' ? 2 : 1);
      } else {
        // on a lake's shore: the water nearest its place (its own lake's, when it has one), then the shore toward it
        const lakeId = d.lake ? (water.lakes.find((k) => k.name === d.lake) || {}).id : 0;
        let wx = null, wz = null, wd = Infinity;
        for (let j = -D.lake; j <= D.lake; j += 0.25) for (let i = -D.lake; i <= D.lake; i += 0.25) {
          const px = d.x + i, pz = d.z + j, q = far(i, j);
          if (q >= wd || water.sdfAt(px, pz) >= -0.05) continue;
          if (lakeId && water.lakeOf[water.answering(px, pz)] !== lakeId) continue;
          wd = q; wx = px; wz = pz;
        }
        if (wx == null) { odd('dam', `${d.name}: no water within ${D.lake} km`); continue; }
        x = wx; z = wz;
        const tx = d.x - wx, tz = d.z - wz, tl = far(tx, tz);
        if (tl > 0.01) for (let k = 0; k < 200 && water.sdfAt(x, z) < 0; k++) { x += (tx / tl) * 0.05; z += (tz / tl) * 0.05; }
        [dx, dz] = grad(x, z);
        up = water.levelAt(wx, wz); down = Math.min(up, mesh.heightAt(x + dx * 0.6, z + dz * 0.6));
        across = D.long[d.name] || D.long[kind] || 1;
        x += dx * D.thick[kind] * 0.15; z += dz * D.thick[kind] * 0.15;
      }
      const top = up + D.rise[kind], foot = Math.min(down, up) - D.under;
      dams.push({ d, kind, x, z, dx, dz, top, foot, across, onRiver: !!best, lock: kind === 'main' && /lock/i.test(d.note || '') });
    }
  }
  const DAM_SHAPES = ['grand', 'main', 'arch', 'earth', 'falls'], damMat = material('dams'), foamMat = material('dams', 1);
  const damMesh = {};
  function buildDams() {
    for (const k of [...DAM_SHAPES, 'lock', 'foam']) if (damMesh[k]) { group.remove(damMesh[k]); damMesh[k].geometry.dispose(); }
    const by = Object.fromEntries([...DAM_SHAPES, 'lock', 'foam'].map((k) => [k, []]));
    for (const m of dams) {
      by[m.kind].push(m);
      if (m.lock) by.lock.push(m);
      if (m.onRiver && m.kind !== 'earth') by.foam.push(m);
    }
    for (const k of Object.keys(by)) damMesh[k] = instanced(S[k], k === 'foam' ? foamMat : damMat, by[k].length, `dams ${k}`);
    landmarks.marks = landmarks.marks.filter((mk) => mk.what !== 'dam' && mk.what !== 'falls');
    for (const k of Object.keys(by)) by[k].forEach((m, i) => {
      const yaw = Math.atan2(m.dx, m.dz), out = m.d.out ? 1 : 0, seed = hash(i, 3, k.length), T = D.thick[m.kind], H = m.top - m.foot;
      const info = [out, seed, 0, shadeAt(m.x, m.z)];
      if (k === 'lock') {
        const ax = m.dz, az = -m.dx, o = m.across / 2 - D.over - D.lock.width * 0.6;
        setPiece(damMesh[k], i, m.x + ax * o, m.foot, m.z + az * o, yaw, D.lock.width, H * 0.92, D.lock.length, info);
      } else if (k === 'foam') {
        const o = T * 0.5;
        setPiece(damMesh[k], i, m.x + m.dx * o, (m.foot + D.under) - 0.01, m.z + m.dz * o, yaw, Math.max(0.3, m.across - 2 * D.over), D.foam.height, D.foam.length, info);
      } else setPiece(damMesh[k], i, m.x, m.foot, m.z, yaw, m.across, H, T, info);
      if (k !== 'lock' && k !== 'foam') landmarks.marks.push({ what: m.kind === 'falls' ? 'falls' : 'dam', it: m.d, x: m.x, y: m.top, z: m.z, on: true, out: !!m.d.out });
    });
    for (const k of Object.keys(by)) { damMesh[k].instanceMatrix.needsUpdate = true; damMesh[k].geometry.attributes.aLm.needsUpdate = true; }
    landmarks.placed.dams = dams.length;
  }

  // ════ ORCAS ════
  const O = L.orcas, whales = [];
  for (const [p, pod] of L.pods.entries()) {
    const way = path(pod.loop.map((ll) => toMap(...ll)), { closed: true, margin: O.shore + O.spread[1], deep: O.deep, name: `the ${pod.name} pod` });
    let out = 0;
    for (const [x, z] of way.pts) out += beyondAt(x, z);
    if (out) odd('path', `the ${pod.name} pod: ${out} of ${way.pts.length} points of its loop are beyond Washington's waters`);
    for (let k = 0; k < pod.n; k++) {
      whales.push({ way, s0: way.len * hash(p, 1, 40) + (k - pod.n / 2) * O.spread[0] * (0.6 + 0.8 * hash(p, k, 41)), side: (2 * hash(p, k, 42) - 1) * O.spread[1],
        period: range(O.surface.period, hash(p, k, 43)), phase: hash(p, k, 44), size: O.length * (0.85 + 0.3 * hash(p, k, 45)), id: p * 16 + k, seed: hash(p, k, 46) });
    }
  }
  const orcaMesh = instanced(S.orca, material('orcas'), whales.length, 'orcas');
  const ringMat = glow(), ringMesh = new THREE.InstancedMesh(ringShape(), ringMat, Math.max(1, whales.length));
  ringMesh.frustumCulled = false; ringMesh.name = 'orca rings'; group.add(ringMesh);
  whales.forEach((w, i) => { orcaMesh.geometry.attributes.aLm.array.set([0, w.seed, 0, 1], 4 * i); ringMesh.setColorAt(i, new THREE.Color(0, 0, 0)); });
  landmarks.placed.orcas = whales.length;
  // a whale's breath at a time: its height (orca lengths: its back is at the surface near 0) and its pitch (radians, nose up +)
  const U = O.surface;
  function breath(w, t) {
    const c = (t / w.period + w.phase), cycle = Math.floor(c), u = c - cycle, leap = hash(w.id, cycle, 47) < O.leap;
    const a = U.up, b = a + U.dive, e = b + U.under;
    if (u < a) return { y: -0.06 + 0.025 * Math.sin(u * 40), pitch: 0.06 * Math.sin(u * 40 + 1) };
    if (u < b) { const k = (u - a) / U.dive; return { y: -0.06 - 0.9 * k * k, pitch: -0.45 * Math.sin(Math.PI * Math.min(1, k * 1.4)) }; }
    if (u < e) return { y: -1.2, pitch: 0 };
    const k = (u - e) / (1 - e);
    if (!leap) return { y: -1.2 + 1.14 * Math.sin(k * Math.PI / 2), pitch: 0.4 * Math.sin(Math.PI * k) };
    // a leap: up through the surface, a high arc and back down nose first
    const h = Math.sin(k * Math.PI);
    return { y: -1.2 + 1.14 * k + 1.1 * h, pitch: 0.9 * Math.cos(k * Math.PI) };
  }
  const tone = new THREE.Color();
  function moveOrcas(t, show) {
    whales.forEach((w, i) => {
      const s = w.s0 + O.speed * t, [x0, z0, dx, dz] = w.way.at(s), wob = 0.12 * Math.sin(t * 0.21 + w.seed * 9);
      const x = x0 - dz * (w.side + wob), z = z0 + dx * (w.side + wob), b = breath(w, t);
      const yaw = Math.atan2(-dz, dx);
      setPiece(orcaMesh, i, x, b.y * w.size * 0.6, z, yaw, w.size, w.size, w.size, null, b.pitch);
      // the ring: from the moment it came up, where it came up, widening and fading
      const c = (t / w.period + w.phase), cycle = Math.floor(c), began = (cycle - w.phase) * w.period, age = t - began;
      const leapt = hash(w.id, cycle - 1, 47) < O.leap;
      if (age < O.ring.time) {
        const [rx, rz, rdx, rdz] = w.way.at(w.s0 + O.speed * began), k = age / O.ring.time, R = w.size * lerp(O.ring.size[0], O.ring.size[1] * (leapt ? 1.4 : 1), Math.sqrt(k));
        setPiece(ringMesh, i, rx - rdz * w.side, 0.004, rz + rdx * w.side, 0, R, 1, R, null);
        const f = (1 - k) * (1 - k) * show * (leapt ? 1 : 0.6);
        ringMesh.setColorAt(i, tone.setScalar(f));
      } else { setPiece(ringMesh, i, x, -5, z, 0, 0.001, 1, 0.001, null); ringMesh.setColorAt(i, tone.setScalar(0)); }
    });
    orcaMesh.instanceMatrix.needsUpdate = true; ringMesh.instanceMatrix.needsUpdate = true;
    if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
    ringMesh.visible = show > 0.01;
  }

  // ════ FERRIES ════
  const F = L.ferries, boats = [];
  const dock = (x, z) => { for (let k = 0; k < 80 && water.sdfAt(x, z) > -F.off; k++) { const [gx, gz] = grad(x, z); x -= gx * 0.05; z -= gz * 0.05; } return [x, z]; };
  // a terminal's slip: on the water by the dock, moved along the shore (+ north, or east) where it shares the terminal
  const slip = ([lon, lat, along = 0]) => {
    let [x, z] = dock(...toMap(lon, lat));
    if (!along) return [x, z];
    const [gx, gz] = grad(x, z);
    let tx = -gz, tz = gx;
    if (tz > 0.2 || (Math.abs(tz) <= 0.2 && tx < 0)) { tx = -tx; tz = -tz; }
    return dock(x + tx * along, z + tz * along);
  };
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (const [r, route] of L.routes.entries()) {
    const stops = route.stops.map(slip);
    if (route.round) stops.push(stops[0]);
    // each leg its own path, so the docks are kept where they are
    const legs = [];
    for (let k = 0; k + 1 < stops.length; k++) legs.push(path([stops[k], ...(route.via[k] || []).map((v) => toMap(...v)), stops[k + 1]], { margin: 0.25, name: `${route.name} (leg ${k + 1})` }));
    // the legs in the order sailed (out and back, or round), each a wait at its dock and then the crossing
    const ways = route.round ? legs.map((leg) => ({ leg, dir: 1 })) : [...legs.map((leg) => ({ leg, dir: 1 })), ...legs.map((leg) => ({ leg, dir: -1 })).reverse()];
    const sailed = ways.reduce((a, w) => a + w.leg.len / F.speed + F.dock, 0), beats = Math.ceil(sailed / F.beat), wait = F.dock + (beats * F.beat - sailed) / ways.length;
    for (const w of ways) { w.run = w.leg.len / F.speed; w.time = w.run + wait; }
    const cycle = beats * F.beat, phase = F.beat * Math.floor(beats * hash(r, 0, 50));
    for (let b = 0; b < route.boats; b++) boats.push({ route, ways, wait, cycle, beats, lanes: !route.round, offset: phase + (cycle * b) / route.boats, seed: hash(r, b, 51), name: route.name, mark: { what: 'ferry', it: { name: route.name, note: route.note }, x: stops[0][0], y: 0.3, z: stops[0][1], on: true } });
  }
  const ferryMesh = instanced(S.ferry, material('ferries'), boats.length, 'ferries');
  const wakeMesh = new THREE.InstancedMesh(wakeShape(), glow(), Math.max(1, boats.length));
  wakeMesh.frustumCulled = false; wakeMesh.name = 'ferry wakes'; group.add(wakeMesh);
  boats.forEach((b, i) => { ferryMesh.geometry.attributes.aLm.array.set([0, b.seed, 0, 1], 4 * i); wakeMesh.setColorAt(i, new THREE.Color(0, 0, 0)); landmarks.marks.push(b.mark); });
  landmarks.placed.ferries = boats.length;
  // where a boat is at a time: [x, z, dx, dz, speed 0..1], dx, dz the way it heads. At a dock it waits, turning
  // (the short way: a ferry is the same at both ends) from the way it came in to the way it will go out; under way
  // it keeps to its lane, to the right of its line, coming over to it away from the docks where the water has room
  const smooth = (g) => g * g * (3 - 2 * g);
  const ahead = (w, d) => { const [x, z, dx, dz] = w.leg.at(d); return [x, z, dx * w.dir, dz * w.dir]; };
  function boatAt(b, t) {
    let u = ((t + b.offset) % b.cycle + b.cycle) % b.cycle;
    const n = b.ways.length;
    for (let k = 0; k < n; k++) {
      const w = b.ways[k], len = w.leg.len;
      if (u >= w.time) { u -= w.time; continue; }
      if (u < b.wait) {
        const [x, z, dx, dz] = ahead(w, w.dir > 0 ? 0 : len), p = b.ways[(k - 1 + n) % n], [, , px, pz] = ahead(p, p.dir > 0 ? p.leg.len : 0);
        const a1 = Math.atan2(dz, dx), a0 = Math.atan2(pz, px);
        let turn = a1 - a0;
        turn -= Math.PI * Math.round(turn / Math.PI);
        const a = a0 + turn * smooth(u / b.wait);
        return [x, z, Math.cos(a), Math.sin(a), 0];
      }
      const v = (u - b.wait) / w.run, e = v - Math.sin(2 * Math.PI * v) / (2 * Math.PI), d = w.dir > 0 ? e * len : (1 - e) * len;
      let [x, z, dx, dz] = ahead(w, d);
      if (b.lanes) {
        let off = F.lane * smooth(clamp(Math.min(d, len - d) / F.ease, 0, 1));
        const rx = -dz, rz = dx;
        while (off > 0 && water.sdfAt(x + rx * off, z + rz * off) > -F.room) off -= 0.05;
        if (off > 0) { x += rx * off; z += rz * off; }
      }
      return [x, z, dx, dz, (1 - Math.cos(2 * Math.PI * v)) / 2];
    }
    const [x, z, dx, dz] = ahead(b.ways[0], 0); return [x, z, dx, dz, 0];
  }
  // THE FERRIES' CHECK (run by the probe): the timetable stepped through a whole round of each pair of boats whose ways
  // come near each other, the nearest any two come (km, centre to centre): no two may come within a ferry's length
  landmarks.ferryCheck = (step = 0.1) => {
    const t0 = performance.now(), boxes = boats.map((b) => {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const w of b.ways) for (const [x, z] of w.leg.pts) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
      return box;
    });
    const reach = 2 * F.lane + F.length;
    let closest = Infinity, between = null, when = 0, pairs = 0;
    for (let i = 0; i < boats.length; i++) for (let j = i + 1; j < boats.length; j++) {
      const A = boxes[i], B = boxes[j];
      if (A[0] - reach > B[2] || B[0] - reach > A[2] || A[1] - reach > B[3] || B[1] - reach > A[3]) continue;
      const round = F.beat * (boats[i].beats * boats[j].beats) / gcd(boats[i].beats, boats[j].beats);
      pairs++;
      for (let t = 0; t < round; t += step) {
        const p = boatAt(boats[i], t), q = boatAt(boats[j], t), d = far(p[0] - q[0], p[1] - q[1]);
        if (d < closest) { closest = d; between = [boats[i].name, boats[j].name]; when = t; }
      }
    }
    return { ok: closest >= F.length, closest: +closest.toFixed(3), between, at: +when.toFixed(1), pairs, ms: Math.round(performance.now() - t0) };
  };
  if (/[?&]probe\b/.test(location.search)) {
    landmarks.ferries = landmarks.ferryCheck();
    if (!landmarks.ferries.ok) odd('ferries', `${landmarks.ferries.between.join(' and ')}: two ferries come ${landmarks.ferries.closest} km apart at ${landmarks.ferries.at} s, under a ferry's length`);
  }
  const wakeCol = new THREE.Color();
  function moveFerries(t, show) {
    boats.forEach((b, i) => {
      const [x, z, dx, dz, v] = boatAt(b, t), yaw = Math.atan2(-dz, dx), Lf = F.length;
      setPiece(ferryMesh, i, x, 0, z, yaw, Lf, Lf, Lf * 1.1, null);
      const w = F.wake.length * Math.max(v, 0.02);
      setPiece(wakeMesh, i, x - dx * Lf * 0.45, 0.004, z - dz * Lf * 0.45, yaw, w, 1, F.wake.width * (0.4 + 0.6 * v), null);
      wakeMesh.setColorAt(i, wakeCol.setScalar(0.85 * Math.min(1, v * 2) * show));
      b.mark.x = x; b.mark.z = z;
    });
    ferryMesh.instanceMatrix.needsUpdate = true; wakeMesh.instanceMatrix.needsUpdate = true;
    if (wakeMesh.instanceColor) wakeMesh.instanceColor.needsUpdate = true;
    wakeMesh.visible = show > 0.01;
  }

  // ════ FARMS: barns and silos at the corners of fields, and the wind turbines ════
  const A = L.farms, T = L.turbines, farms = [], turbines = [];
  const regionRings = ((data.landmarks && data.landmarks.regions) || []).filter((r) => A.regions.includes(r.name)).map((r) => r.ring);
  // whether the paint's quilt has a field in a km square (its alpha: paint.js), as trees.js reads it
  const fieldAt = (() => {
    const pic = app.ground.picture, px = pic.texture.image.data, [W, H] = pic.size, top = Math.round(pic.quilt[1] * H), km = QUILT.km;
    return (x, z) => { const i = Math.floor((x - X0) / km), j = Math.floor((z - Z0) / km); return i >= 0 && j >= 0 && i < W && top + j < H && px[((top + j) * W + i) * 4 + 3] > 0; };
  })();
  function placeFarms() {
    farms.length = 0;
    const km = QUILT.km, cover = land.cover, K = A.keep;
    const nI = Math.floor((X1 - X0) / km), nJ = Math.floor((Z1 - Z0) / km);
    for (let j = 1; j < nJ; j++) for (let i = 1; i < nI; i++) {
      const cx = X0 + i * km, cz = Z0 + j * km;
      const sq = [[-1, -1], [1, -1], [-1, 1], [1, 1]], fields = sq.filter(([a, b]) => fieldAt(cx + 0.5 * a * km, cz + 0.5 * b * km));
      if (fields.length < A.fields) continue;
      const inRegion = regionRings.some((r) => within(r, cx, cz));
      if (hash(i, j, 60) >= A.chance[inRegion ? 0 : 1]) continue;
      // the barn in one field's corner, by the fence
      const [sx, sz] = fields[Math.floor(hash(i, j, 61) * fields.length)];
      const x = cx + sx * A.yard * (0.8 + 0.4 * hash(i, j, 62)), z = cz + sz * A.yard * (0.8 + 0.4 * hash(i, j, 63)), k = cell(x, z);
      if (land.shore.d[k] < K.water || land.road.d[k] < K.road || cover.built[k] > K.town || 1 - land.normal[3 * k + 1] > K.cliff) continue;
      farms.push({ i, j, x, z, sx, sz, turn: hash(i, j, 64) < 0.5 ? 0 : Math.PI / 2 });
    }
    // the turbines: on the crests of their farms' ground, apart from each other
    turbines.length = 0;
    const lms = data.landmarks || {};
    for (const f of T.farms) {
      const region = f.region && (lms.regions || []).find((r) => r.name === f.region), feat = f.feature && (lms.features || []).find((r) => r.name === f.feature);
      if (!region && !feat) continue;
      const inside = region ? (x, z) => within(region.ring, x, z) : (x, z) => far(x - feat.x, z - feat.z) < (feat.r || 5);
      const xs = region ? region.ring.map((p) => p[0]) : [feat.x - feat.r, feat.x + feat.r], zs = region ? region.ring.map((p) => p[1]) : [feat.z - feat.r, feat.z + feat.r];
      const spots = [];
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
        if (!inside(x, z)) continue;
        const k = cell(x, z);
        if (land.shore.d[k] < 0.5 || land.road.d[k] < 0.4 || land.cover.built[k] > 0.05) continue;
        const h = mesh.heightAt(x, z);
        let around = 0;
        for (let a = 0; a < 8; a++) around += mesh.heightAt(x + 2.5 * Math.cos(a * Math.PI / 4), z + 2.5 * Math.sin(a * Math.PI / 4));
        const ridge = h - around / 8;
        if (ridge > T.ridge) spots.push([x, z, ridge + 0.02 * hash(Math.round(x * 2), Math.round(z * 2), 70)]);
      }
      spots.sort((a, b) => b[2] - a[2]);
      let made = 0;
      for (const [x, z] of spots) {
        if (made >= f.most) break;
        if (turbines.some((t) => far(t.x - x, t.z - z) < T.apart)) continue;
        turbines.push({ x, z, seed: hash(Math.round(x * 4), Math.round(z * 4), 71) }); made++;
      }
    }
  }
  // the barns and silos are kept in square tiles (two draws each), each tile's farms sorted by rank, so a tile draws
  // just the farms its distance keeps; the turbines are few, and drawn all together
  const farmMat = material('farms'), turbMat = material('farms'), rotorMat = material('farms'), barnMesh = {};
  const barnTris = trisOf(S.barn), siloTris = trisOf(S.silo);
  let tiles = [];
  const pt = new THREE.Vector3();
  const dropMesh = (im) => { if (im) { group.remove(im); im.geometry.dispose(); } };
  function buildFarms() {
    for (const t of tiles) { dropMesh(t.barns); dropMesh(t.silos); }
    dropMesh(barnMesh.tower); dropMesh(barnMesh.rotor);
    const ground = (x, z, r) => Math.min(mesh.heightAt(x - r, z - r), mesh.heightAt(x + r, z - r), mesh.heightAt(x - r, z + r), mesh.heightAt(x + r, z + r)) - 0.01;
    const TILE = A.tile[tier] || A.tile.normal, nx = Math.ceil((X1 - X0) / TILE), lists = new Map();
    let siloCount = 0;
    for (const f of farms) {
      f.rank = hash(f.i, f.j, 76); f.l = range(A.barn.l, hash(f.i, f.j, 73)); f.y = ground(f.x, f.z, f.l / 2);
      // its silos beside the barn's long side, on the side toward the corner of the fields, one along from the other
      const u = hash(f.i, f.j, 65), count = u < A.silo.none ? 0 : u < A.silo.none + A.silo.two ? 2 : 1;
      f.silos = [];
      for (let k = 0; k < count; k++) {
        const along = (hash(f.i, f.j, 68) < 0.5 ? -1 : 1) * (0.08 + 0.16 * k), [ox, oz] = f.turn ? [-f.sx * A.silo.off, along] : [along, -f.sz * A.silo.off];
        f.silos.push({ x: f.x + ox, z: f.z + oz, r: range(A.silo.r, hash(f.i, f.j, 66 + k)), h: range(A.silo.h, hash(f.i, f.j, 69 + k)), colour: S.silos[Math.floor(hash(f.i, f.j, 72 + k) * S.silos.length)] });
      }
      siloCount += count;
      const id = clamp(Math.floor((f.z - Z0) / TILE), 0, 1e3) * nx + clamp(Math.floor((f.x - X0) / TILE), 0, nx - 1);
      if (!lists.has(id)) lists.set(id, []);
      lists.get(id).push(f);
    }
    tiles = [];
    for (const list of lists.values()) {
      list.sort((a, b) => a.rank - b.rank);
      const n = list.length, ns = list.reduce((c, f) => c + f.silos.length, 0);
      const t = { ranks: new Float32Array(n), silosUpTo: new Uint32Array(n + 1), trisUpTo: new Float32Array(n + 1), beyond: true, box: new THREE.Box3(), dist: 0, inSight: false };
      t.barns = instanced(S.barn, farmMat, n, 'barns'); t.silos = instanced(S.silo, farmMat, ns, 'silos');
      t.silos.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * Math.max(1, ns)), 3);
      let m = 0;
      list.forEach((f, q) => {
        const out = beyondAt(f.x, f.z), info = [out, hash(f.i, f.j, 77), f.rank, shadeAt(f.x, f.z)];
        setPiece(t.barns, q, f.x, f.y, f.z, f.turn, f.l, range(A.barn.h, hash(f.i, f.j, 75)), range(A.barn.w, hash(f.i, f.j, 74)), info);
        for (const sl of f.silos) {
          setPiece(t.silos, m, sl.x, ground(sl.x, sl.z, sl.r), sl.z, 0, 2 * sl.r, sl.h, 2 * sl.r, [out, hash(m, q, 78), f.rank, shadeAt(sl.x, sl.z)]);
          t.silos.setColorAt(m++, sl.colour);
        }
        t.ranks[q] = f.rank; t.silosUpTo[q + 1] = m; t.trisUpTo[q + 1] = t.trisUpTo[q] + barnTris + f.silos.length * siloTris;
        t.beyond = t.beyond && out === 1;
        t.box.expandByPoint(pt.set(f.x, f.y, f.z)); t.box.expandByPoint(pt.set(f.x, f.y + 1, f.z));
      });
      t.box.expandByScalar(0.5);
      t.barns.count = t.silos.count = 0;
      tiles.push(t);
    }
    // the turbines
    barnMesh.tower = instanced(S.tower, turbMat, turbines.length, 'turbine towers');
    barnMesh.rotor = instanced(S.rotor, rotorMat, turbines.length, 'turbine rotors');
    turbines.forEach((t, n) => {
      t.y = mesh.heightAt(t.x, t.z) - 0.02;
      setPiece(barnMesh.tower, n, t.x, t.y, t.z, rad(90 - T.face), T.height, T.height, T.height, [beyondAt(t.x, t.z), t.seed, 0, shadeAt(t.x, t.z)]);
      barnMesh.rotor.geometry.attributes.aLm.array.set([0, 0, 0, shadeAt(t.x, t.z)], 4 * n);
    });
    dists = null;
    landmarks.placed.barns = farms.length; landmarks.placed.silos = siloCount; landmarks.placed.turbines = turbines.length;
  }
  // the rotors turned, and grown with their towers (worked out here: their hub rides the tower's top)
  const faceYaw = rad(90 - T.face), turn = new THREE.Euler(0, 0, 0, 'YXZ');   // (the rotor turned about its own axis, then faced into the wind)
  function spinRotors(t, show, cutT) {
    const st = L.grow.stagger, sm = (g) => g * g * (3 - 2 * g);
    turbines.forEach((tb, n) => {
      const own = tb.seed * st, b = beyondAt(tb.x, tb.z);
      let g = clamp(show * (1 + st) - own, 0, 1) * (1 - b * clamp(cutT * (1 + st) - own, 0, 1));
      g = sm(g);
      const H = T.height * g, hub = tb.y + H - (1 - g) * L.grow.sink;
      q4.setFromEuler(turn.set(t * T.spin + tb.seed * 6.28, faceYaw, 0));
      v3.set(tb.x + Math.cos(faceYaw) * 0.06 * H, hub, tb.z - Math.sin(faceYaw) * 0.06 * H);
      m4.compose(v3, q4, s3.setScalar(Math.max(T.blade * g, 1e-4))); barnMesh.rotor.setMatrixAt(n, m4);
    });
    if (barnMesh.rotor) barnMesh.rotor.instanceMatrix.needsUpdate = true;
  }

  // ── placing, and again whenever the land changes (a new style) ──
  let placedFor = -1;
  function place() {
    const t0 = performance.now();
    landmarks.odd = landmarks.odd.filter((o) => o.what === 'path' || o.what === 'ferries');
    placeDams(); buildDams(); placeFarms(); buildFarms();
    placedFor = land.version; landmarks.ms = Math.round(performance.now() - t0);
  }

  // ── each frame: growing, moving, and the barns thinned to the budget ──
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), seen = new THREE.Matrix4();
  let keep = 0, want = 1, cutT = 0, dists = null;
  const share = (d, K) => Math.min(1, Math.pow(K / d, L.far.fall));
  const upTo = (ranks, r) => { let a = 0, b = ranks.length; while (a < b) { const c = (a + b) >> 1; if (ranks[c] < r) a = c + 1; else b = c; } return a; };   // how many ranks are under r
  const total = (K) => { let s = 0; for (const t of tiles) if (t.inSight) s += t.trisUpTo[upTo(t.ranks, share(t.dist, K))]; return s; };
  function thin(dt) {
    // (worked out again only when the camera has moved: which tiles are in sight, how far, and the keep that fits)
    if (!dists || !seen.equals(camera.matrixWorld)) {
      seen.copy(camera.matrixWorld); camera.updateMatrixWorld(); dists = true;
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const t of tiles) {
        t.inSight = !(landmarks.cut && cutT >= 1 && t.beyond) && frustum.intersectsBox(t.box);
        t.dist = t.inSight ? Math.max(0.5, t.box.distanceToPoint(camera.position)) : 0;
      }
      let lo = 1, hi = 4000;
      if (total(hi) <= budget) lo = hi;
      else for (let it = 0; it < 20; it++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= budget) lo = mid; else hi = mid; }
      want = lo;
    }
    keep = keep && dt ? keep + (want - keep) * Math.min(1, dt / L.far.ease) : want;
    let tris = 0;
    for (const t of tiles) {
      const n = t.inSight ? upTo(t.ranks, share(t.dist, keep)) : 0;
      t.barns.count = n; t.silos.count = t.silosUpTo[n]; t.barns.visible = n > 0; t.silos.visible = t.silosUpTo[n] > 0;
      tris += t.trisUpTo[n];
    }
    landmarks.tris = tris;
    for (const u of kinds.farms.list) u.uLmFar.value.x = keep;
  }
  app.onFrame((dt) => {
    if (!app.style || !land.version) return;
    if (placedFor !== land.version) { place(); for (const k of KINDS) kinds[k].shown = 0; }
    landmarks.time += dt;
    const step = dt ? dt / L.grow.time : 1, t = landmarks.time, px = pxUnit();
    cutT = landmarks.cut ? Math.min(1, cutT + step) : Math.max(0, cutT - step);
    for (const k of KINDS) {
      const K = kinds[k], target = on[k] ? 1 : 0;
      K.shown = K.shown < target ? Math.min(target, K.shown + step) : Math.max(target, K.shown - step);
      for (const u of K.list) { u.uLmGrow.value.x = K.shown; u.uLmGrow.value.y = cutT; u.uLmFar.value.z = px; u.uLmTime.value = t; }
    }
    // (the rotors grow on the CPU: their own shader is told they are shown)
    rotorMat.userData.u.uLmGrow.value.x = 1; rotorMat.userData.u.uLmGrow.value.y = 0;
    for (const k of [...DAM_SHAPES, 'lock', 'foam']) if (damMesh[k]) damMesh[k].visible = kinds.dams.shown > 0 && damMesh[k].count > 0;
    orcaMesh.visible = kinds.orcas.shown > 0; ferryMesh.visible = kinds.ferries.shown > 0;
    for (const k of ['tower', 'rotor']) if (barnMesh[k]) barnMesh[k].visible = kinds.farms.shown > 0 && barnMesh[k].count > 0;
    if (kinds.orcas.shown > 0) moveOrcas(t, kinds.orcas.shown); else ringMesh.visible = false;
    if (kinds.ferries.shown > 0) moveFerries(t, kinds.ferries.shown); else wakeMesh.visible = false;
    if (kinds.farms.shown > 0) { spinRotors(t, kinds.farms.shown, cutT); thin(dt); } else for (const tl of tiles) tl.barns.visible = tl.silos.visible = false;
    for (const m of landmarks.marks) m.on = m.what === 'ferry' ? on.ferries : on.dams && !(landmarks.cut && m.out);
  });

  function setOn(kind, v) {
    if (typeof kind === 'boolean' || v === undefined) { for (const k of KINDS) on[k] = !!kind; return; }
    if (!(kind in on)) throw new Error(`The map has no landmarks called "${kind}".`);
    on[kind] = !!v;
  }
  function setCut(v) { landmarks.cut = !!v; dists = null; }
  return landmarks;
}
