// THE TOWNS: Washington's people as little buildings, a board game's towns: small, bright and blown up far past
// their true size so they can be seen. Each building stands for a share of the people the 2020 census counted where
// it stands (places.json's picture of the people in every half-km cell: data.rasters.pop), so the towns are as big,
// and as crowded, as they truly are.
//
// THE RULE. A little house stands for TOWNS.people.house people (about 100), and an apartment block for
// TOWNS.people.storey people (about 40) a storey, so a six-storey block is about 240. In every half-km cell the
// people living there are shared between houses and blocks: all houses where few live, more and more in blocks as
// the cell grows crowded (TOWNS.flats), and blocks again whenever the cell has no more room for houses. A share of a
// house is kept with that chance (a cell of 30 people has a house three times in ten), so the state's sum comes out
// right. The towers of the downtowns are not counted: they are set by hand (TOWNS.cores, each city's own height), as
// are the main streets' shops (two or three storeys, a few in every town of TOWNS.main.from people or more).
// Beyond Washington the census has no count here, so the towns there are drawn from their built-up land alone
// (TOWNS.people.beyond for a cell wholly built up), greyed as the land there is. `towns.note` says all this in a line
// the page can show.
//
// HOW THEY ARE LAID OUT. As American towns are: on a grid aligned to the compass. Every half-km cell is a town block
// of three lots by three, with a street round it, and a building stands square on its lot (a house turned with its
// ridge one way or the other, all nudged a little). A downtown's lots are filled with towers, tallest at its middle
// and thinning toward its edge, and blocks of offices between them; the cells round a downtown are more in blocks
// than their people alone would make them. No building stands on water or its bank, on a highway, on a cliff or on
// snow, and each stands on the ground as it is drawn (mesh.heightAt), sunk to its lowest corner.
//
// THE SHAPES (one InstancedMesh a shape in each tile, its own colours an instance): a house with a pitched roof
// (14 triangles), a block (10), a tower stepped back to a lit crown and a mast (30), a tower with a lit pyramid
// (12), and Seattle's Space Needle. Walls and roofs take colours of their own; the walls of blocks and towers have
// windows drawn on them by the shader, storey by storey, a few lit, which fade into the wall when a storey is under
// a few pixels. Lit by the page's sun and sky (sky.js's two lights), colours written as they should show on screen
// (sky.js's ink), darker low down, and darker in a hill's shadow (the land's baked shade).
//
// WHAT IT COSTS, AND NOTHING POPS: as the trees (trees.js). The buildings are kept in square tiles; each has a rank
// (towers lowest, so a skyline is the last to go, then blocks, then houses), and each frame the share kept is worked
// out so that the tiles in sight add up to the tier's budget of triangles. A building's size comes from its
// distance and rank in the vertex shader, so one crossing its rank's line grows up out of the ground, or sinks back
// into it, and the same growth plays, staggered building by building, when the Towns switch is turned and when the
// map's cut takes away the towns beyond Washington.
//
//   makeTowns(app) -> towns
//     app: { renderer, scene, camera, tier, data, land, mesh, onFrame, style } (main.js)
//   towns.group: the THREE.Group of every tile's meshes (in the scene)
//   towns.on: whether the towns are switched on;   towns.setOn(on): switched on or off (they grow or sink away)
//   towns.setCut(on): the towns beyond Washington's line go (the map cut at the state's line: cut.js) or come back
//   towns.count, towns.tris: how many buildings, and triangles, the last frame drew;   towns.placed: how many there
//     are of each shape ({ house, block, tower, spire, needle }), towns.people: how many people they stand for, and
//     towns.lost: how many people had no lot to stand on (their cell all water, highway or cliff)
//   towns.keepOut: null, or a function (x, z) -> true where no building may stand (works.js sets it: the airports'
//     ground), read when the towns are placed;   towns.taken(I, J) -> whether a building stands on the lot of that
//     number (counted, a third of a cell each, from the map's west and north edges: works.js fills the lots left)
//   towns.places: every place in places.json ({ name, kind, pop, x, z, ... }; those beyond Washington with region),
//     each with `core` (its downtown in TOWNS.cores) if it has one;   towns.at(x, z) -> the nearest place within
//     TOWNS.near km, or null: for whatever names or tells of a town under the pointer
//   towns.note: the rule in words;   towns.ms: how long the last placing took (ms);   TOWNS: every number of the look
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1, toMap } from './proj.js';
import { clamp, lerp, smooth, at, far } from './fields.js';
import { ink } from './sky.js';

// every number that shapes the towns
export const TOWNS = {
  seed: 3,                                             // a different seed is a different (equally true) layout
  people: {
    house: 100,                                        // the people a house stands for
    storey: 40,                                        // the people a storey of an apartment block stands for
    beyond: 450,                                       // beyond Washington: the people taken to live in a cell wholly built up (no count there)
  },
  flats: {
    from: [700, 2600],                                 // (people in a half-km cell) where blocks begin, and where they hold nearly everyone
    most: 0.9,                                         // the most of a cell's people in blocks (some houses stay, even in the busiest)
    least: 140,                                        // fewer people than this in blocks go into houses instead
    storeys: [3, 8, 12],                               // a block's storeys: the fewest, the usual, the most (a cell more crowded still has more blocks, and fewer houses)
  },
  lot: { street: 0.07, jitter: 0.006, turn: 2 },       // (km) the street round each half-km block (three lots by three inside it); how far a building stands off its lot's middle; how far it is turned (degrees)
  house: { w: [0.1, 0.13], d: [0.08, 0.104], h: [0.085, 0.11] },   // (map units) a house's width (along its ridge), depth and height to the ridge
  block: { w: [0.1, 0.128], storey: 0.032 },          // a block's width (each way, its own) and the height of a storey
  shop: { w: [0.11, 0.13], storeys: [2, 3] },
  tower: { w: [0.09, 0.125], spire: 0.22 },           // a tower's width; the share of towers with a lit pyramid in place of a stepped crown
  keep: { water: 0.1, road: 0.12, cliff: 0.32, snow: 0.3, needle: 0.32 },   // (km) none nearer water or a highway than this; nor on ground this steep (0 level, 1 sheer), nor on snow covering this share; nor this near the Space Needle
  // THE DOWNTOWNS, set by hand: where each is (longitude, latitude), its tallest tower (map units), its radius (km),
  // and for a long one how much longer it is than wide, and which way (degrees from north). (Each is where it stands on
  // this map, which draws its rivers wide: Spokane's and Wenatchee's sit beside their rivers.) Towers fill a downtown's
  // lots, `fill` of them at its middle and the second share at its edge, and fall to `fall` of the tallest there
  cores: [
    { name: 'Seattle', at: [-122.3335, 47.6075], tower: 2.0, r: 0.8, long: [1.9, 150] },
    { name: 'Bellevue', at: [-122.1975, 47.6150], tower: 1.55, r: 0.55 },
    { name: 'Tacoma', at: [-122.4395, 47.2540], tower: 0.9, r: 0.6, long: [1.6, 160] },
    { name: 'Spokane', at: [-117.4235, 47.6515], tower: 0.85, r: 0.65, long: [1.4, 90] },
    { name: 'Vancouver', at: [-122.6715, 45.6330], tower: 0.55, r: 0.45 },
    { name: 'Everett', at: [-122.2050, 47.9790], tower: 0.5, r: 0.45 },
    { name: 'Olympia', at: [-122.9005, 47.0435], tower: 0.42, r: 0.4 },
    { name: 'Yakima', at: [-120.5050, 46.6020], tower: 0.42, r: 0.4 },
    { name: 'Bellingham', at: [-122.4785, 48.7505], tower: 0.42, r: 0.4 },
    { name: 'Kennewick', at: [-119.1365, 46.2110], tower: 0.32, r: 0.35 },
    { name: 'Richland', at: [-119.2865, 46.2790], tower: 0.36, r: 0.35 },
    { name: 'Pasco', at: [-119.0915, 46.2335], tower: 0.3, r: 0.3 },
    { name: 'Wenatchee', at: [-120.3270, 47.4240], tower: 0.3, r: 0.3 },
    { name: 'Portland', at: [-122.6780, 45.5185], tower: 1.3, r: 0.75, long: [1.4, 160] },   // (beyond Washington: greyed, and gone when the map is cut)
  ],
  core: { fill: [0.85, 0.3], fall: 0.4, jitter: [0.72, 1.12], blocks: [0.36, 0.16], built: 0.3, ring: 2.4 },   // and the rest of its lots blocks of offices `blocks` of its tallest high (middle, edge), on cells at least `built` built up; the cells within `ring` radii are pushed toward blocks
  main: { from: 300, per: 900, most: 8, reach: 0.7 },  // main streets: in every town of `from` people or more, a shop block for every `per` people, at most `most`, along the streets that cross nearest its middle, within `reach` km
  needle: { at: [-122.3493, 47.6205], height: 2.3 },  // the Space Needle: where, and how tall (map units)
  colour: {
    walls: ['#ecdcb8', '#d9e4ec', '#f2e8d0', '#cfe0c0', '#efcfb5', '#e6e2d8', '#f3dc9a', '#c9d7e8'],   // house walls: painted clapboard
    roofs: ['#262322', '#2e2b29', '#1f2124', '#33373c', '#3b2e24', '#30251d', '#2a2d32', '#3a3633', '#261f1a', '#452f28', '#5a2a22', '#2c3a2c', '#273445'],   // house roofs, dark as real ones are (2026-12-02, to Jacob's eye: mostly dark grey and dark brown, darker still; a few dark red, green or blue are fine): charcoal, near-black greys and browns, and one in thirteen each a deep red, a deep green and a slate blue
    flats: ['#e6d5b8', '#d9c0a0', '#ebe5d6', '#c9ad8c', '#b06a4e', '#9c5640', '#d7cfc2'],              // blocks: stucco, and brick
    flatRoof: ['#7c8088', '#8e8a82', '#6b7078'],
    shops: ['#b4583e', '#9b4836', '#d6a65a', '#6f9fb0', '#c98f6a', '#e0c49a'],                         // main streets' fronts
    towers: ['#5f86a8', '#4a7896', '#7fa6c4', '#5c8f97', '#8aa0b4', '#c2ccd4'],                        // glass, and a few in pale stone
    crown: '#fff1c8',                                  // the lit crowns
    needle: '#f1efe9', halo: '#e27c3a',                // the Needle's white, and its orange halo and roof
    glass: '#22364a',                                  // windows by day
    light: '#ffd98a',                                  // windows lit
    shadow: 0.6,                                       // what a building in a hill's shadow keeps of its light
    low: 0.72,                                         // and what its walls keep at their foot (darker low down, as in the site's props)
    beyond: 0.6,                                       // outside Washington colours are greyed this much, as the land there is
  },
  windows: { storey: 0.032, bay: 0.028, lit: 0.22, towersLit: 0.5, blocksLit: 0.15, glow: 0.9, crown: 0.55 },   // (map units) a window's storey and bay; the share of windows lit in a building that has any, the share of towers and blocks that have; how bright a lit window and a crown glow
  budget: { potato: 200000, normal: 600000, gaming: 1200000 },   // the most triangles of buildings a frame draws, by tier
  tile: { potato: 32, normal: 40, gaming: 48 },        // (km) the tiles the buildings are drawn in: a draw for each kind in each, so bigger tiles are fewer draws, but a tile is thinned all at once, by its nearest point, so smaller ones hold the budget better (the lowest tier needs that most)
  far: {
    fall: 3,                                           // how fast the buildings thin with distance past `keep`, as the trees
    band: 0.25,                                        // a building grows over this share of its rank's line
    big: [1.6, 0.3],                                   // thinned buildings are bigger, up to this much, by (1 / the share kept) to this power
    px: 2.5,                                           // (CSS px) a building lower than this on screen is not drawn (it grows in from here to 1.6 times it)
    lift: [4, 6, 1.5],                                 // a building lower than this on screen (CSS px) is drawn bigger, up to this much, so a far town still reads; and only one in (the lift to this power) is drawn (2 would cover the same ground; less makes a far town bolder)
    ease: 0.35,                                        // (s) how quickly the share kept follows the camera
    rank: { tower: 0.02, block: 0.3, shop: 0.5 },      // the highest rank of each kind (houses take any): the lower, the further off it is still drawn
  },
  grow: { time: 0.8, stagger: 1, sink: 0.08 },         // (s) how long the towns take to grow in or go; how much each building is staggered; how far a growing one starts under the ground (map units)
  near: 3,                                             // (km) towns.at finds a place this near
};

const KINDS = ['house', 'block', 'tower', 'spire', 'needle'];
const STRIDE = 17;                                     // a building's numbers: x, y, z, rank, beyond (0/1), own seed, lit (0/1), width, height, depth, turn, wall r, g, b, roof r, g, b

// a whole-number spot and a seed scrambled into 0..1 (the same on every machine)
const hash = (a, b, s) => {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul((s + TOWNS.seed) | 0, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const pick = (list, u) => list[Math.min(list.length - 1, Math.floor(u * list.length))];

// ── THE SHAPES, each a unit (a footprint of 1 by 1 round its middle, 1 high, standing on y = 0), flat-shaded. Every
// corner carries aPart: what it is part of (0 wall, 1 roof, 2 lit, 3 wall with windows, 4 dark glass) and its tone (darker low down)
function shape(build) {
  const pos = [], nor = [], part = [], low = TOWNS.colour.low, a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p, q, r, kind) => {
    a.subVectors(q, p); b.subVectors(r, p); n.crossVectors(a, b);
    if (n.lengthSq() < 1e-12) return;                  // (a corner of a cone's tip: no triangle)
    n.normalize();
    for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); part.push(kind, lerp(low, 1, smooth(0, 0.35, v.y))); }
  };
  const quad = (p, q, r, s, kind) => { tri(p, q, r, kind); tri(p, r, s, kind); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // a box's walls (its corners from the south-west round by the south-east, seen from outside left to right) and its top
  const box = (x0, x1, z0, z1, y0, y1, wall, top) => {
    const ring = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    for (let m = 0; m < 4; m++) { const [p, q] = [ring[m], ring[(m + 1) % 4]]; quad(V(p[0], y0, p[1]), V(q[0], y0, q[1]), V(q[0], y1, q[1]), V(p[0], y1, p[1]), wall); }
    if (top != null) quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), top);
  };
  // a solid turned round the up axis: its outline from the bottom up as [radius, height, part of the band above it]
  const lathe = (outline, sides) => {
    const at = (r, y, s) => { const t = (s / sides) * Math.PI * 2; return V(r * Math.cos(t), y, -r * Math.sin(t)); };
    for (let m = 0; m + 1 < outline.length; m++) {
      const [r0, y0, kind] = outline[m], [r1, y1] = outline[m + 1];
      for (let s = 0; s < sides; s++) quad(at(r0, y0, s), at(r0, y0, s + 1), at(r1, y1, s + 1), at(r1, y1, s), kind);
    }
  };
  build({ box, lathe, tri, quad, V });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  return g;
}
const SHAPES = {
  // a house: walls to a little over half its height, a gable at each end, a roof with eaves over them (its ridge along x)
  house: () => shape(({ box, tri, quad, V }) => {
    const w = 0.55, e = 0.56, E = 0.54, ye = w - 0.05;
    box(-0.5, 0.5, -0.5, 0.5, 0, w, 0, null);
    tri(V(0.5, w, 0.5), V(0.5, w, -0.5), V(0.5, 1, 0), 0); tri(V(-0.5, w, -0.5), V(-0.5, w, 0.5), V(-0.5, 1, 0), 0);
    quad(V(-E, ye, e), V(E, ye, e), V(E, 1, 0), V(-E, 1, 0), 1); quad(V(E, ye, -e), V(-E, ye, -e), V(-E, 1, 0), V(E, 1, 0), 1);
  }),
  block: () => shape(({ box }) => box(-0.5, 0.5, -0.5, 0.5, 0, 1, 3, 1)),
  // a tower stepped back at the top to a lit crown, a roof, and a mast
  tower: () => shape(({ box }) => { box(-0.5, 0.5, -0.5, 0.5, 0, 0.9, 3, 1); box(-0.32, 0.32, -0.32, 0.32, 0.9, 0.965, 2, 1); box(-0.05, 0.05, -0.05, 0.05, 0.965, 1, 1, 1); }),
  // a tower under a lit pyramid
  spire: () => shape(({ box, tri, V }) => {
    box(-0.5, 0.5, -0.5, 0.5, 0, 0.86, 3, null);
    const c = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]], top = V(0, 1, 0);
    for (let m = 0; m < 4; m++) tri(V(c[m][0], 0.86, c[m][1]), V(c[(m + 1) % 4][0], 0.86, c[(m + 1) % 4][1]), top, 2);
  }),
  // the Space Needle, 1 high to its spire's tip (its real proportions, 184 m): three pairs of legs splayed at the
  // ground, pinched together a third of the way up and opening again to hold the top house; the elevator core up the
  // middle; the SkyLine level's disc at 30 m; the top house: its sloping underside, a band of dark glass, the wide
  // flared halo, the Galaxy Gold roof (the instance's roof colour) and the spire
  needle: () => shape(({ lathe, tri, V }) => {
    // a straight beam from p to q, w across, its four faces turned outward
    const beam = (p, q, w) => {
      const d = q.clone().sub(p).normalize(), u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize().multiplyScalar(w / 2);
      const v = new THREE.Vector3().crossVectors(d, u).normalize().multiplyScalar(w / 2), mid = p.clone().add(q).multiplyScalar(0.5);
      const c = [u.clone().add(v), u.clone().sub(v), u.clone().negate().sub(v), u.clone().negate().add(v)];
      for (let k = 0; k < 4; k++) {
        const a0 = p.clone().add(c[k]), a1 = p.clone().add(c[(k + 1) % 4]), b1 = q.clone().add(c[(k + 1) % 4]), b0 = q.clone().add(c[k]);
        const n = a1.clone().sub(a0).cross(b1.clone().sub(a0)), out = c[k].clone().add(c[(k + 1) % 4]);
        if (n.dot(out) >= 0) { tri(a0, a1, b1, 0); tri(a0, b1, b0, 0); } else { tri(a0, b1, a1, 0); tri(a0, b0, b1, 0); }
      }
    };
    const at = (r, y, t) => V(r * Math.cos(t), y, -r * Math.sin(t));
    for (let leg = 0; leg < 3; leg++) for (const side of [-1, 1]) {   // (each leg a pair of struts, apart at the ground and the top, close at the waist)
      const t = (leg / 3) * Math.PI * 2;
      const foot = at(0.105, 0, t + side * 0.2), waist = at(0.034, 0.34, t + side * 0.33), top = at(0.062, 0.72, t + side * 0.28);
      beam(foot, waist, 0.014); beam(waist, top, 0.012);
    }
    lathe([[0.022, 0, 0], [0.02, 0.71, 0]], 8);                                                       // the elevator core
    lathe([[0.02, 0.165, 0], [0.072, 0.168, 0], [0.072, 0.178, 0], [0.02, 0.184, 0]], 16);            // the SkyLine level
    lathe([[0.022, 0.704, 0], [0.052, 0.722, 0], [0.083, 0.748, 4], [0.088, 0.782, 0], [0.125, 0.796, 1], [0.127, 0.806, 1],
      [0.052, 0.832, 1], [0.022, 0.842, 0], [0.012, 0.85, 0], [0.008, 0.93, 0], [0, 1, 0]], 20);       // the top house, its halo, roof and spire
  }),
};
const trisOf = (g) => g.attributes.position.count / 3;

// THE SHADER'S PART: each building's size from its distance and rank, its growth when switched on, off or cut, its
// rise out of the ground; its colours by part, and its windows
const TOWN_VERT = /* glsl */`
  attribute vec2 aPart;                                // part (0 wall, 1 roof, 2 lit, 3 wall with windows), tone
  attribute vec3 aWall, aRoof;
  attribute vec4 aInfo;                                // rank, beyond Washington, its own seed, lit windows (0/1)
  uniform vec4 uTownKeep;                              // keep (km), fall, CSS px a map unit makes at 1 km, least px
  uniform vec4 uTownFar;                               // band, biggest, its power, the px a building is lifted to
  uniform vec2 uTownLift;                              // the most it is lifted, and the power of the lift by which they thin
  uniform vec4 uTownGrow;                              // shown 0..1, cut 0..1, stagger, sink (map units)
  uniform vec4 uTownWin;                               // storey, bay (map units), share of windows lit, -
  varying vec3 vTownCol, vTownWin, vTownPart;
`;
const TOWN_MAIN = /* glsl */`
  #include <begin_vertex>
  {
    vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float d = max(distance(cameraPosition, base), 1e-3);
    float kept = min(1.0, pow(uTownKeep.x / d, uTownKeep.y));
    float big = min(uTownFar.y, pow(1.0 / max(kept, 1e-4), uTownFar.z));
    float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz), sz = length(instanceMatrix[2].xyz);
    float px = sy * big * uTownKeep.z / d, lift = clamp(uTownFar.w / px, 1.0, uTownLift.x);
    float share = kept / pow(lift, uTownLift.y);
    big *= lift; px *= lift;
    float g = clamp((share - aInfo.x) / (uTownFar.x * share + 1e-4), 0.0, 1.0) * smoothstep(uTownKeep.w, 1.6 * uTownKeep.w, px);
    float st = uTownGrow.z, own = aInfo.z * st;
    g *= clamp(uTownGrow.x * (1.0 + st) - own, 0.0, 1.0);
    g *= 1.0 - aInfo.y * clamp(uTownGrow.y * (1.0 + st) - own, 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g);
    float across = abs(normal.x) > 0.5 ? position.z * sz : position.x * sx;
    vTownWin = vec3(position.y * sy / uTownWin.x, across / uTownWin.y + 0.5, smoothstep(2.5, 5.0, uTownWin.x * big * uTownKeep.z / d));
    vTownPart = vec3(aPart.x, aInfo.w, aInfo.z);
    vTownCol = (aPart.x > 0.5 && aPart.x < 2.5 ? aRoof : aWall) * aPart.y;
    transformed *= g * big;
    transformed.y -= (1.0 - g) * uTownGrow.w / max(sy, 1e-3);
  }
`;
const TOWN_FRAG = /* glsl */`
  uniform vec4 uTownWin;                               // storey, bay, share lit, how bright a lit window glows
  uniform vec3 uTownGlass, uTownLight;
  uniform float uTownCrown;
  varying vec3 vTownCol, vTownWin, vTownPart;
`;
const TOWN_COLOUR = /* glsl */`
  #include <color_fragment>
  diffuseColor.rgb *= vTownCol;
  float townGlow = 0.0;
  if (vTownPart.x > 3.5) diffuseColor.rgb = vec3(0.07, 0.1, 0.13) + uTownGlass * 0.6;   // (part 4: dark glass: the Needle's windows)
  else if (vTownPart.x > 2.5) {
    vec2 f = fract(vTownWin.xy);
    float pane = step(0.38, f.x) * step(f.x, 0.86) * step(0.22, f.y) * step(f.y, 0.78);
    float h = fract(sin(dot(floor(vTownWin.xy), vec2(12.9898, 78.233)) + vTownPart.z * 91.7) * 43758.5453);
    float lit = vTownPart.y * step(h, uTownWin.z) * pane * vTownWin.z;
    vec3 glass = diffuseColor.rgb * 0.3 + uTownGlass;
    vec3 townNear = mix(diffuseColor.rgb, mix(glass, uTownLight, lit), pane);
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, glass, 0.3), townNear, vTownWin.z);
    townGlow = lit;
  }
`;
const TOWN_GLOW = /* glsl */`
  #include <emissivemap_fragment>
  totalEmissiveRadiance += vTownCol * uTownCrown * step(1.5, vTownPart.x) * step(vTownPart.x, 2.5) + uTownLight * townGlow * uTownWin.w;
`;

export function makeTowns(app) {
  const { scene, camera, tier, data, land, mesh } = app, T = TOWNS, C = T.colour;
  const TILE = T.tile[tier] || T.tile.normal, budget = T.budget[tier] || T.budget.normal;
  const geos = Object.fromEntries(KINDS.map((k) => [k, SHAPES[k]()])), tris = Object.fromEntries(KINDS.map((k) => [k, trisOf(geos[k])]));

  const uniforms = {
    uTownKeep: { value: new THREE.Vector4(100, T.far.fall, 1000, T.far.px) }, uTownFar: { value: new THREE.Vector4(T.far.band, T.far.big[0], T.far.big[1], T.far.lift[0]) }, uTownLift: { value: new THREE.Vector2(T.far.lift[1], T.far.lift[2]) },
    uTownGrow: { value: new THREE.Vector4(0, 0, T.grow.stagger, T.grow.sink) }, uTownWin: { value: new THREE.Vector4(T.windows.storey, T.windows.bay, T.windows.lit, T.windows.glow) },
    uTownGlass: { value: ink(C.glass) }, uTownLight: { value: new THREE.Color(C.light) }, uTownCrown: { value: T.windows.crown },
  };
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = TOWN_VERT + sh.vertexShader.replace('#include <begin_vertex>', TOWN_MAIN);
    sh.fragmentShader = TOWN_FRAG + sh.fragmentShader.replace('#include <color_fragment>', TOWN_COLOUR).replace('#include <emissivemap_fragment>', TOWN_GLOW);
  };
  material.customProgramCacheKey = () => 'wa-towns';

  const group = new THREE.Group(); group.name = 'towns'; scene.add(group);
  const towns = { group, on: true, cut: false, count: 0, tris: 0, placed: {}, people: 0, lost: 0, ms: 0, places: [], note: '', setOn, setCut, at: placeAt, keepOut: null, taken: (I, J) => used.has(key(I, J)) };
  const used = new Set(), key = (I, J) => J * 4096 + I;   // (the lots taken, by their numbers: I + J * a big number)
  const nx = Math.ceil((X1 - X0) / TILE), nz = Math.ceil((Z1 - Z0) / TILE);
  let tiles = [], placedFor = -1;

  // ── the places, for whatever tells of a town later ──
  const cores = T.cores.map((c) => { const [x, z] = toMap(...c.at); const b = ((c.long ? c.long[1] : 0) * Math.PI) / 180; return { ...c, x, z, sin: Math.sin(b), cos: Math.cos(b), stretch: c.long ? c.long[0] : 1 }; });
  const P = data.places || { places: [], context: [] };
  towns.places = [...(P.places || []), ...(P.context || [])].map((p) => ({ ...p, core: cores.find((c) => c.name === p.name && far(c.x - p.x, c.z - p.z) < 6) || null }));
  function placeAt(x, z) {
    let best = null, bd = T.near;
    for (const p of towns.places) { const d = far(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  towns.note = `Each little house stands for about ${T.people.house} people, and each storey of an apartment block for about ${T.people.storey}: the people the 2020 census counted there, half a km at a time. The downtowns' towers and the main streets' shops are set by hand; beyond Washington the towns are drawn from their built-up land alone. From far off only some of the buildings are drawn.`;

  // how far a place is into a downtown: 0 at its middle, 1 at its edge (a long one measured along its length)
  const into = (c, x, z) => { const dx = x - c.x, dz = z - c.z, along = dx * c.sin - dz * c.cos, across = dx * c.cos + dz * c.sin; return far(along / c.stretch, across) / c.r; };
  const coreAt = (x, z) => { let best = null, r = Infinity; for (const c of cores) { const q = into(c, x, z); if (q < r) { r = q; best = c; } } return { c: best, r }; };

  // ── placing: every building's numbers, in its tile and its kind, sorted by rank ──
  const S = T.lot.street, L = (G.cell - S) / 3;        // (km) a lot's width: three to a block, a street round it
  const lotX = (I) => X0 + Math.floor(I / 3) * G.cell + S / 2 + L * ((I % 3) + 0.5);   // a lot's middle, from its number counted from the map's west (or north) edge
  const lotZ = (J) => Z0 + Math.floor(J / 3) * G.cell + S / 2 + L * ((J % 3) + 0.5);
  const inks = (list) => list.map((h) => ink(h));
  const pal = { walls: inks(C.walls), roofs: inks(C.roofs), flats: inks(C.flats), flatRoof: inks(C.flatRoof), shops: inks(C.shops), towers: inks(C.towers), crown: ink(C.crown), needle: ink(C.needle), halo: ink(C.halo) };
  const wall = new THREE.Color(), roof = new THREE.Color();

  function place() {
    const t0 = performance.now(), cover = land.cover, pop = data.rasters.pop, lists = Array.from({ length: nx * nz }, () => Object.fromEntries(KINDS.map((k) => [k, []])));
    const count = Object.fromEntries(KINDS.map((k) => [k, 0]));
    const [nxN, nzN] = toMap(...T.needle.at);
    let people = 0, lost = 0;
    const carry = new Float32Array(G.w * G.h), hops = new Uint8Array(G.w * G.h);   // (people of a cell with no free lot, handed on: below)

    // can a building stand on this lot?
    const free = (x, z) => {
      if (x < X0 + 0.3 || x > X1 - 0.3 || z < Z0 + 0.3 || z > Z1 - 0.3) return false;
      const i = clamp(Math.round((x - X0) / G.cell - 0.5), 0, G.w - 1), j = clamp(Math.round((z - Z0) / G.cell - 0.5), 0, G.h - 1), k = j * G.w + i;
      if (at(land.shore.d, G, x, z) < T.keep.water || at(land.road.d, G, x, z) < T.keep.road) return false;
      if (1 - land.normal[3 * k + 1] > T.keep.cliff || cover.snow[k] > T.keep.snow) return false;
      if (towns.keepOut && towns.keepOut(x, z)) return false;
      return far(x - nxN, z - nzN) > T.keep.needle;
    };
    // a building put down: on its lot, sunk to its lowest corner, coloured and shaded
    const put = (kind, x, z, w, h, d, turn, rank, seed, lit) => {
      const half = 0.5 * Math.max(w, d), k = clamp(Math.round((z - Z0) / G.cell - 0.5), 0, G.h - 1) * G.w + clamp(Math.round((x - X0) / G.cell - 0.5), 0, G.w - 1);
      const y = Math.min(mesh.heightAt(x - half, z - half), mesh.heightAt(x + half, z - half), mesh.heightAt(x - half, z + half), mesh.heightAt(x + half, z + half), mesh.heightAt(x, z)) - 0.004;
      const out = land.inWA[k] < 0.5, shade = lerp(C.shadow, 1, land.shade[k]);
      wall.multiplyScalar(shade); roof.multiplyScalar(shade);
      if (out) for (const c of [wall, roof]) { const g = 0.3 * c.r + 0.55 * c.g + 0.15 * c.b; c.lerp(new THREE.Color(g, g, g), C.beyond); }
      const tx = clamp(Math.floor((x - X0) / TILE), 0, nx - 1), tz = clamp(Math.floor((z - Z0) / TILE), 0, nz - 1);
      lists[tz * nx + tx][kind].push([x, y, z, rank, out ? 1 : 0, seed, lit ? 1 : 0, w, h, d, turn, wall.r, wall.g, wall.b, roof.r, roof.g, roof.b]);
      count[kind]++;
    };
    const nudge = (I, J, s) => [lotX(I) + T.lot.jitter * (2 * hash(I, J, s) - 1), lotZ(J) + T.lot.jitter * (2 * hash(I, J, s + 1) - 1), (T.lot.turn * (2 * hash(I, J, s + 2) - 1) * Math.PI) / 180];
    used.clear();
    const R = T.far.rank;
    const house = (I, J) => {
      const [x, z, t] = nudge(I, J, 10), H = T.house;
      wall.copy(pick(pal.walls, hash(I, J, 20))); roof.copy(pick(pal.roofs, hash(I, J, 21)));
      put('house', x, z, lerp(H.w[0], H.w[1], hash(I, J, 22)), lerp(H.h[0], H.h[1], hash(I, J, 23)), lerp(H.d[0], H.d[1], hash(I, J, 24)), t + (hash(I, J, 25) < 0.5 ? 0 : Math.PI / 2), hash(I, J, 26), hash(I, J, 27), false);
    };
    const block = (I, J, storeys, kind = 'flats', rank = R.block * hash(I, J, 30)) => {
      const [x, z, t] = nudge(I, J, 31), B = kind === 'shops' ? T.shop.w : T.block.w;
      wall.copy(pick(pal[kind], hash(I, J, 32))); roof.copy(pick(pal.flatRoof, hash(I, J, 33)));
      const w = lerp(B[0], B[1], hash(I, J, 34)), d = lerp(B[0], B[1], hash(I, J, 35));
      put('block', x, z, w, storeys * T.block.storey, d, t, rank, hash(I, J, 36), hash(I, J, 37) < T.windows.blocksLit);
    };
    const tower = (I, J, h) => {
      const [x, z, t] = nudge(I, J, 40), w = lerp(T.tower.w[0], T.tower.w[1], hash(I, J, 41)), spire = hash(I, J, 42) < T.tower.spire;
      wall.copy(pick(pal.towers, hash(I, J, 43))); roof.copy(pal.crown);
      put(spire ? 'spire' : 'tower', x, z, w, h, w * lerp(0.8, 1.15, hash(I, J, 44)), t, R.tower * hash(I, J, 45), hash(I, J, 46), hash(I, J, 47) < T.windows.towersLit);
    };

    // 1. the downtowns: towers, and blocks of offices between them
    const K = T.core, coreCell = new Uint8Array(G.w * G.h);
    for (const c of cores) {
      const reach = c.r * c.stretch + 0.5, i0 = Math.floor((c.x - reach - X0) / G.cell), i1 = Math.ceil((c.x + reach - X0) / G.cell), j0 = Math.floor((c.z - reach - Z0) / G.cell), j1 = Math.ceil((c.z + reach - Z0) / G.cell);
      for (let J = 3 * j0; J < 3 * j1; J++) for (let I = 3 * i0; I < 3 * i1; I++) {
        const x = lotX(I), z = lotZ(J), r = into(c, x, z), cell = Math.floor(J / 3) * G.w + Math.floor(I / 3);
        if (r > 1 || used.has(key(I, J)) || cover.built[cell] < K.built || !free(x, z)) continue;
        used.add(key(I, J)); coreCell[cell] = 1;
        if (hash(I, J, 50) < lerp(K.fill[0], K.fill[1], r)) tower(I, J, c.tower * lerp(1, K.fall, Math.pow(r, 1.3)) * lerp(K.jitter[0], K.jitter[1], hash(I, J, 51)));
        else block(I, J, Math.max(3, Math.round(c.tower * lerp(K.blocks[0], K.blocks[1], r) * lerp(0.7, 1.2, hash(I, J, 52)) / T.block.storey)));
      }
    }
    // the Space Needle
    {
      const h = T.needle.height, y = mesh.heightAt(nxN, nzN) - 0.01, tx = clamp(Math.floor((nxN - X0) / TILE), 0, nx - 1), tz = clamp(Math.floor((nzN - Z0) / TILE), 0, nz - 1);
      lists[tz * nx + tx].needle.push([nxN, y, nzN, 0, 0, 0.5, 0, h, h, h, 0, pal.needle.r, pal.needle.g, pal.needle.b, pal.halo.r, pal.halo.g, pal.halo.b]);
      count.needle++;
    }

    // 2. the main streets: shop blocks along the two streets that cross nearest a town's middle
    for (const p of P.places || []) {
      if (p.kind === 'cdp' || p.pop < T.main.from || cores.some((c) => into(c, p.x, p.z) < K.ring)) continue;
      const n = Math.min(T.main.most, 1 + Math.floor(p.pop / T.main.per));
      const I0 = Math.round((p.x - X0) / (G.cell / 3) - 0.5), J0 = Math.round((p.z - Z0) / (G.cell / 3) - 0.5), lots = [];
      const span = Math.ceil(T.main.reach / L);
      for (let s = -span; s <= span; s++) { lots.push([I0 + s, J0], [I0, J0 + s]); }
      lots.sort((a, b) => far(lotX(a[0]) - p.x, lotZ(a[1]) - p.z) - far(lotX(b[0]) - p.x, lotZ(b[1]) - p.z));
      let made = 0;
      for (const [I, J] of lots) {
        if (made >= n) break;
        if (used.has(key(I, J)) || far(lotX(I) - p.x, lotZ(J) - p.z) > T.main.reach || !free(lotX(I), lotZ(J))) continue;
        used.add(key(I, J));
        block(I, J, T.shop.storeys[hash(I, J, 60) < 0.6 ? 0 : 1], 'shops', R.shop * hash(I, J, 61));
        made++;
      }
    }

    // 3. the people: in every cell, houses and blocks enough for them on the lots left
    const F = T.flats, Pp = T.people;
    for (let j = 1; j < G.h - 1; j++) for (let i = 1; i < G.w - 1; i++) {
      const k = j * G.w + i;
      if (coreCell[k]) continue;
      const inWA = land.inWA[k] >= 0.5;
      const counted = (pop && pop[k]) || carry[k] > 0, n = counted ? (pop ? pop[k] : 0) + carry[k] : inWA ? 0 : cover.built[k] * Pp.beyond;
      if (n <= 0) continue;
      const x = X0 + (i + 0.5) * G.cell, z = Z0 + (j + 0.5) * G.cell;
      // the lots of this block still free, in an order of their own
      const lots = [];
      for (let q = 0; q < 9; q++) { const I = 3 * i + (q % 3), J = 3 * j + Math.floor(q / 3); if (!used.has(key(I, J)) && free(lotX(I), lotZ(J))) lots.push([I, J, hash(I, J, 70)]); }
      lots.sort((a, b) => a[2] - b[2]);
      if (!lots.length) {                              // (no free lot: the people are handed on to the cell east or south, the more built up, at most a few times)
        if (!counted) continue;
        if (hops[k] >= 3) { lost += n; continue; }
        const next = cover.built[k + 1] >= cover.built[k + G.w] ? k + 1 : k + G.w;
        carry[next] += n; hops[next] = Math.max(hops[next], hops[k] + 1);
        continue;
      }
      if (counted) people += n;
      // the share in blocks: by how crowded the cell is, more near a downtown
      const near = coreAt(x, z), ring = near.c ? 1 - smooth(1, K.ring, near.r) : 0;
      let inBlocks = n * Math.min(F.most, Math.max(smooth(F.from[0], F.from[1], n) * F.most, 0.8 * ring));
      if (inBlocks < F.least) inBlocks = 0;
      let houses = (n - inBlocks) / Pp.house;
      houses = Math.floor(houses) + (hash(i, j, 71) < houses % 1 ? 1 : 0);
      let blocks = inBlocks > 0 ? Math.max(1, Math.round(inBlocks / (Pp.storey * F.storeys[1]))) : 0;
      if (blocks + houses > lots.length) {             // (no room: houses give way to blocks)
        const room = Math.max(0, lots.length - Math.max(blocks, 1));
        inBlocks += (houses - Math.min(houses, room)) * Pp.house; houses = Math.min(houses, room); blocks = Math.max(blocks, 1);
      }
      if (blocks) blocks = Math.min(lots.length - houses, Math.max(blocks, Math.ceil(inBlocks / (Pp.storey * F.storeys[2]))));   // (and blocks too tall for their people are shared among more of them)
      const storeys = blocks ? inBlocks / (Pp.storey * blocks) : 0;
      let m = 0;
      for (let b = 0; b < blocks && m < lots.length; b++, m++) {
        const [I, J] = lots[m], s = storeys * lerp(0.8, 1.2, hash(I, J, 72));
        block(I, J, clamp(Math.round(s), F.storeys[0], F.storeys[2])); used.add(key(I, J));
      }
      for (let h = 0; h < houses && m < lots.length; h++, m++) { house(lots[m][0], lots[m][1]); used.add(key(lots[m][0], lots[m][1])); }
    }

    // each tile: its buildings of each kind by rank, its box (for what is in sight), whether it is wholly beyond Washington
    for (const t of tiles) drop(t);
    tiles = [];
    lists.forEach((byKind, id) => {
      const tx = id % nx, tz = (id / nx) | 0, x0 = X0 + tx * TILE, z0 = Z0 + tz * TILE;
      let lo = Infinity, hi = -Infinity, beyond = true, any = false;
      const kinds = {};
      for (const kind of KINDS) {
        const list = byKind[kind];
        if (!list.length) continue;
        any = true;
        list.sort((a, b) => a[3] - b[3]);
        const d = new Float32Array(list.length * STRIDE), ranks = new Float32Array(list.length);
        let tall = 0;
        list.forEach((b, q) => { d.set(b, q * STRIDE); ranks[q] = b[3]; lo = Math.min(lo, b[1]); hi = Math.max(hi, b[1] + b[8]); beyond = beyond && b[4] === 1; tall = Math.max(tall, b[8]); });
        kinds[kind] = { d, ranks, n: list.length, tall, im: null, count: 0 };
      }
      if (!any) return;
      const reach = 0.5;
      tiles.push({ kinds, beyond, box: new THREE.Box3(new THREE.Vector3(x0 - reach, lo - 0.2, z0 - reach), new THREE.Vector3(x0 + TILE + reach, lo + (hi - lo) * T.far.big[0] + 0.2, z0 + TILE + reach)) });
    });
    towns.placed = count; towns.people = Math.round(people); towns.lost = Math.round(lost);
    towns.ms = Math.round(performance.now() - t0); placedFor = land.version;
  }

  // a tile's mesh of one kind, made the first time it has buildings to show (the shape's own attributes shared)
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function make(kind, k) {
    const n = k.n, matrix = new THREE.InstancedBufferAttribute(new Float32Array(16 * n), 16), info = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4);
    const walls = new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3), roofs = new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3);
    for (let q = 0; q < n; q++) {
      const o = q * STRIDE, d = k.d;
      m4.compose(v3.set(d[o], d[o + 1], d[o + 2]), q4.setFromAxisAngle(UP, d[o + 10]), s3.set(d[o + 7], d[o + 8], d[o + 9])).toArray(matrix.array, 16 * q);
      info.array.set([d[o + 3], d[o + 4], d[o + 5], d[o + 6]], 4 * q); walls.array.set([d[o + 11], d[o + 12], d[o + 13]], 3 * q); roofs.array.set([d[o + 14], d[o + 15], d[o + 16]], 3 * q);
    }
    const g = new THREE.BufferGeometry(), src = geos[kind];
    for (const [name, a] of Object.entries(src.attributes)) g.setAttribute(name, a);
    g.setAttribute('aInfo', info); g.setAttribute('aWall', walls); g.setAttribute('aRoof', roofs);
    const im = new THREE.InstancedMesh(g, material, n);
    im.instanceMatrix = matrix; im.frustumCulled = false; im.count = 0; im.visible = false;
    group.add(im);
    k.im = im;
  }
  function drop(t) { for (const k of Object.values(t.kinds)) if (k.im) { group.remove(k.im); k.im.geometry.dispose(); } }

  // ── each frame: what is in sight, the share kept that fits the budget, the growing ──
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  const upTo = (ranks, n, r) => { let a = 0, b = n; while (a < b) { const c = (a + b) >> 1; if (ranks[c] < r) a = c + 1; else b = c; } return a; };   // how many ranks are under r
  let keep = 0, shown = 0, cutT = 0;
  const kept = (dist, K) => Math.min(1, Math.pow(K / dist, T.far.fall));
  const countAt = (t, k, K) => {
    const s = kept(t.dist, K), big = Math.min(T.far.big[0], Math.pow(1 / Math.max(s, 1e-4), T.far.big[1])), px = k.tall * big * uniforms.uTownKeep.value.z / t.dist;
    const lift = clamp(T.far.lift[0] / px, 1, T.far.lift[1]);   // (the tile's tallest: its lift is the least, so this counts a few more than are drawn)
    return px * lift < T.far.px ? 0 : upTo(k.ranks, k.n, s / Math.pow(lift, T.far.lift[2]));
  };
  app.onFrame((dt) => {
    if (!app.style || !land.version) return;
    if (placedFor !== land.version) { place(); shown = 0; }   // (a new land: the towns stood on it again, and grown in afresh)
    const target = towns.on ? 1 : 0, step = dt ? dt / T.grow.time : 1;   // (a frame drawn by itself, as the probe does, shows them settled)
    shown = shown < target ? Math.min(target, shown + step) : Math.max(target, shown - step);
    cutT = towns.cut ? Math.min(1, cutT + step) : Math.max(0, cutT - step);
    group.visible = shown > 0;
    if (!group.visible) { towns.count = towns.tris = 0; return; }
    uniforms.uTownGrow.value.x = shown; uniforms.uTownGrow.value.y = cutT;
    uniforms.uTownKeep.value.z = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));   // (CSS px a unit makes 1 km away)
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position, seen = [];
    for (const t of tiles) {
      t.inSight = !(towns.cut && cutT >= 1 && t.beyond) && frustum.intersectsBox(t.box);
      if (t.inSight) { t.dist = Math.max(t.box.distanceToPoint(eye), 0.5); seen.push(t); }
    }
    // the largest share kept whose buildings fit the budget (halving between a near and a far keep, on a log scale)
    const total = (K) => { let s = 0; for (const t of seen) for (const [kind, k] of Object.entries(t.kinds)) s += countAt(t, k, K) * tris[kind]; return s; };
    let lo = 1, hi = 4000;
    if (total(hi) <= budget) lo = hi;
    else for (let it = 0; it < 22; it++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= budget) lo = mid; else hi = mid; }
    keep = keep && dt ? keep + (lo - keep) * Math.min(1, dt / T.far.ease) : lo;
    uniforms.uTownKeep.value.x = keep;
    let count = 0, drawn = 0;
    for (const t of tiles) for (const [kind, k] of Object.entries(t.kinds)) {
      const c = t.inSight ? countAt(t, k, keep) : 0;
      if (c && !k.im) make(kind, k);
      if (!k.im) continue;
      k.im.count = c; k.im.visible = c > 0;
      count += c; drawn += c * tris[kind];
    }
    towns.count = count; towns.tris = drawn;
  });

  function setOn(on) { towns.on = !!on; }
  function setCut(on) { towns.cut = !!on; }
  return towns;
}
