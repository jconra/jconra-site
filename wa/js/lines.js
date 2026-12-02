// THE LINES ON THE GROUND: the highways, Washington's outline and the districts' borders, drawn as three.js's fat
// lines (Line2's kind: every segment a strip whose width is set in screen pixels, so a line keeps one weight at any
// zoom, as on a printed map). Most kinds of line are two strips laid one over the other, a dark one under a lighter,
// narrower one, the way /src/objects/usMap.js draws its borders: so a line reads on dark forest and on pale wheat
// alike. All the lines of one kind are one LineSegments2, one draw.
//
// LYING ON THE GROUND. Every line is cut into steps of a quarter km and each point stood on the ground as it is
// drawn (mesh.heightAt), a hair up. Between two points the ground can still bulge over the straight line, so the
// lines' shader pulls every line a little toward the camera in depth only (LINES.bias): on screen it does not move,
// but the ground just under it no longer hides it, while a ridge truly in front still does. When the land changes
// (another range style: land.version) the points are stood on the new ground.
//
// WHAT SHOWS. The interstates are the boldest. From far off only the interstates and the US highways show (Jacob:
// "major highways should also be drawn, but not get over-crowded"); the state routes (rank 3) come in as the camera
// comes down. Washington's land borders with Oregon, Idaho and British Columbia are a quiet dark line; its legal line
// out across the water, a fainter, light, dashed one. The districts' borders are the lines two districts share (the coast is
// not drawn again), shown with the districts: the congressional districts' and the legislative districts', each set
// its own lines.
//
//   makeLines(app) -> lines
//     app: { data, water, land, mesh, camera, controls, scene, onFrame } (main.js). The lines put themselves in the
//       scene, follow the window's size and are brought up to date before every frame
//     lines.setRoads(on), lines.setDistricts(on), lines.setLegislative(on), lines.setOutline(on): each kind shown or hidden
//     lines.roads, lines.districts, lines.legislative, lines.outline: whether each is shown
//     lines.setRoadKinds({ interstate, us, state }): which highways are drawn, by what they are (the interstates, the
//       US routes, the state routes), whatever their look; any left out stay as they were;   lines.kinds
//     lines.setBorder(on), lines.setLegal(on): Washington's land border, and its legal line over the water, each by
//       itself (setOutline sets both);   lines.border, lines.legal
//     lines.setCut(on): the map cut at Washington's line (main.js's cut): the highways beyond it hidden;   lines.cut
//     lines.group: the THREE.Group holding them all
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { resample, smooth, at as fieldAt } from './fields.js';
import { KIND } from './water.js';
import { borders } from './overlay.js';

export const LINES = {
  step: 0.25,                                          // (km) a point every so far along every line
  lift: 0.03,                                          // (map units) each point stands this far above the drawn ground
  least: 1.5,                                          // (px of the canvas itself) no light strip is drawn thinner than this: a thinner one breaks up where the canvas has fewer pixels than the screen (the potato tier's three quarters)
  rim: 1.1,                                            // (px of the canvas itself) the least the dark strip shows on either side of the light one
  bias: 2.4e-4,                                        // how far each line is pulled toward the camera in depth, in the depth buffer's own measure (main.js's near and far planes make it about 0.6% of the distance to the spot looked at; eight steps of a 16-bit depth buffer)
  // each kind: [colour, width (px), opacity] for the dark strip under, then for the light one over it (a kind with only `over` is one strip); order: when it is drawn (higher over lower)
  interstate: { under: ['#2a1c10', 5.2, 0.85], over: ['#ffc65a', 2.6, 1], order: 6 },
  major: { under: ['#2a1c10', 3.8, 0.75], over: ['#fff1d2', 1.7, 1], order: 5 },
  minor: { under: ['#2a1c10', 2.8, 0.6], over: ['#f1e6cf', 1.1, 0.95], order: 4 },
  border: { over: ['#141b22', 1.6, 0.75], order: 2 },   // one dark line, quieter than a road's two
  legal: { over: ['#f4efe2', 1.1, 0.5], dash: [7, 6], order: 1 },   // the line out over the water: dashes and gaps (px, at the spot looked at)
  districts: { under: ['#0b1015', 4, 0.6], over: ['#ffffff', 1.7, 0.95], order: 8 },
  legislative: { under: ['#0b1015', 3.2, 0.55], over: ['#ffffff', 1.3, 0.9], order: 8 },   // a little finer: the districts round the Sound are small
  majorFar: [0.7, 0.3, 0.4],                           // (km a pixel; share) the lesser highways (the US routes, SR-20) are quieter from far off, so the whole state is not a net of roads: at the first zoom and further out they show at this share of their opacity, wholly by the second (the interstates stay bold)
  minorIn: [0.3, 0.19],                                // (km a pixel at the spot looked at) the state routes begin to show at the first and are wholly there by the second
  shortWater: 3,                                       // (km) a stretch of the legal line over water shorter than this is drawn as land border (a river crossing the line, not a sea)
};

// the lines' shader, pulled toward the camera in depth (three's own line shader, with one line added before its end)
const DEPTH_PULL = 'gl_Position = clip;';
function material([colour, width, opacity], { dashed = false } = {}) {
  const m = new LineMaterial({ color: new THREE.Color(colour), linewidth: width, transparent: true, opacity, depthWrite: false, dashed, resolution: new THREE.Vector2(innerWidth, innerHeight) });
  if (!m.vertexShader.includes(DEPTH_PULL)) console.warn("lines: three's line shader has changed; the lines are not pulled clear of the ground and may be cut by it");
  m.uniforms.uPull = { value: LINES.bias };
  m.vertexShader = `uniform float uPull;\n${m.vertexShader.replace(DEPTH_PULL, 'clip.z -= uPull * clip.w; gl_Position = clip;')}`;
  return m;
}

export function makeLines(app) {
  const { data, water, land, mesh, camera, controls, scene } = app;
  const group = new THREE.Group(); group.name = 'lines';
  const sets = [];                                     // every kind: { name, flat (x1, z1, x2, z2 a segment), geo (their one geometry), look (its LINES entry), objects, materials (under, over) }
  const lines = { group, roads: true, districts: false, legislative: false, outline: true, border: true, legal: true, cut: false, kinds: { interstate: true, us: true, state: true },
    setRoads, setDistricts, setLegislative, setOutline, setBorder, setLegal, setRoadKinds, setCut };

  // one kind of line from its segments (flat: x1, z1, x2, z2, ... a segment at a time)
  const strips = (name, flat, look) => {
    const n = flat.length / 4, geo = new LineSegmentsGeometry();
    geo.setPositions(new Float32Array(Math.max(1, n) * 6));
    const set = { name, flat, geo, look, objects: [], materials: [], n };
    for (const [part, at] of [['under', 0], ['over', 0.5]]) {
      if (!look[part]) continue;
      const m = material(look[part], { dashed: !!look.dash }), o = new LineSegments2(geo, m);
      o.renderOrder = 10 + 2 * look.order + at * 2; o.frustumCulled = false; o.raycast = () => {};   // (fat lines are tested segment by segment in script: kept out of what the pointer is tried against)
      set.objects.push(o); set.materials.push(m); group.add(o);
    }
    sets.push(set);
    return set;
  };
  // a line's segments, every step of the way, pushed onto `flat`
  const segments = (flat, line) => {
    const pts = resample(line, LINES.step);
    for (let k = 1; k < pts.length; k++) flat.push(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]);
  };

  // THE HIGHWAYS (land.roads: each unbroken line, already a point every quarter km)
  // (each look twice: the stretches inside Washington, and those beyond it, which go when the map is cut at the state's
  // line. Each set keeps its segments by what the road is, interstate, US or state route (set.parts), and holds only
  // those switched on: a switch makes its geometry again, and costs no draw of its own)
  const roadSets = {}, roadsBeyond = {}, inWA = (x, z) => fieldAt(land.inWA, land.G, x, z) >= 0.5;
  const what = (r) => (r.kind === 'interstate' || r.kind === 'us' ? r.kind : 'state');
  for (const kind of ['interstate', 'major', 'minor']) {
    const parts = { interstate: [], us: [], state: [] }, out = { interstate: [], us: [], state: [] };
    for (const r of land.roads) {
      if ((r.kind === 'interstate' ? 'interstate' : r.rank <= 2 ? 'major' : 'minor') !== kind) continue;
      for (let k = 1; k < r.pts.length; k++) {
        const [x1, z1] = r.pts[k - 1], [x2, z2] = r.pts[k];
        (inWA((x1 + x2) / 2, (z1 + z2) / 2) ? parts : out)[what(r)].push(x1, z1, x2, z2);
      }
    }
    roadSets[kind] = strips(kind, [].concat(...Object.values(parts)), LINES[kind]); roadsBeyond[kind] = strips(kind, [].concat(...Object.values(out)), LINES[kind]);
    roadSets[kind].parts = parts; roadsBeyond[kind].parts = out;
  }

  // WASHINGTON'S OUTLINE: its legal line, each step of it on land (a border with a neighbour) or over water. A short
  // run over water (a river crossing the line) counts as land, so the border is not broken by every creek
  const outline = [];
  if (data.land.waBoundary) {
    const ring = data.land.waBoundary, pts = resample([...ring, ring[0]], LINES.step), wet = pts.map(([x, z]) => water.kindAt(x, z) !== KIND.land);
    for (let k = 0; k < pts.length;) {                 // (runs of the same answer; a short wet run is made dry)
      let e = k; while (e < pts.length && wet[e] === wet[k]) e++;
      if (wet[k] && (e - k) * LINES.step < LINES.shortWater) for (let m = k; m < e; m++) wet[m] = false;
      k = e;
    }
    const border = [], legal = [];
    for (let k = 1; k < pts.length; k++) (wet[k - 1] && wet[k] ? legal : border).push(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]);
    outline.push(strips('border', border, LINES.border), strips('legal', legal, LINES.legal));
  }

  // THE DISTRICTS' BORDERS: the edges two districts share (overlay.js, borders), each drawn once
  let districtSet = null;
  if (data.districts) {
    const flat = [];
    for (const edge of borders(data.districts.districts)) segments(flat, edge);
    districtSet = strips('districts', flat, LINES.districts);
  }
  let legislativeSet = null;
  if (data.legislative) {
    const flat = [];
    for (const edge of borders(data.legislative.districts)) segments(flat, edge);
    legislativeSet = strips('legislative', flat, LINES.legislative);
  }

  // every point stood on the ground as it is drawn now
  let laid = -1;
  const lay = () => { for (const set of sets) layOne(set); laid = land.version; };
  function layOne(set) {
    const f = set.flat, attr = set.geo.attributes.instanceStart, buf = attr.data, arr = buf.array;
    for (let s = 0, n = f.length / 4; s < n; s++) {
      const x1 = f[4 * s], z1 = f[4 * s + 1], x2 = f[4 * s + 2], z2 = f[4 * s + 3];
      arr[6 * s] = x1; arr[6 * s + 1] = mesh.heightAt(x1, z1) + LINES.lift; arr[6 * s + 2] = z1;
      arr[6 * s + 3] = x2; arr[6 * s + 4] = mesh.heightAt(x2, z2) + LINES.lift; arr[6 * s + 5] = z2;
    }
    buf.needsUpdate = true;
    set.geo.computeBoundingSphere();
    if (set.look.dash && laid < 0) set.objects[0].computeLineDistances();   // (the dashes are measured once, on the first ground: measured again they would only move a little, and a new measure is a new buffer on the graphics card)
  }

  // a highways' set made again from the kinds of road switched on (its old geometry let go; an empty set is hidden)
  const refill = (set) => {
    set.flat = [].concat(...Object.entries(set.parts).filter(([k]) => lines.kinds[k]).map(([, f]) => f));
    set.n = set.flat.length / 4;
    const geo = new LineSegmentsGeometry();
    geo.setPositions(new Float32Array(Math.max(1, set.n) * 6));
    set.geo.dispose(); set.geo = geo;
    for (const o of set.objects) o.geometry = geo;
    if (set.n) layOne(set);
  };

  const show = (set, on) => { if (set) for (const o of set.objects) o.visible = on && set.n > 0; };
  function setRoads(on) { lines.roads = !!on; for (const s of Object.values(roadSets)) show(s, lines.roads); for (const s of Object.values(roadsBeyond)) show(s, lines.roads && !lines.cut); }
  function setRoadKinds(kinds) {
    const was = JSON.stringify(lines.kinds);
    for (const k of Object.keys(lines.kinds)) if (k in kinds) lines.kinds[k] = !!kinds[k];
    if (JSON.stringify(lines.kinds) === was) return;
    for (const s of [...Object.values(roadSets), ...Object.values(roadsBeyond)]) refill(s);
    setRoads(lines.roads);
  }
  function setCut(on) { lines.cut = !!on; setRoads(lines.roads); }   // (the map cut at the state's line: the roads beyond it go with the land)
  function setDistricts(on) { lines.districts = !!on; show(districtSet, lines.districts); }
  function setLegislative(on) { lines.legislative = !!on; show(legislativeSet, lines.legislative); }
  function setBorder(on) { lines.border = !!on; show(outline[0], lines.border); lines.outline = lines.border || lines.legal; }
  function setLegal(on) { lines.legal = !!on; show(outline[1], lines.legal); lines.outline = lines.border || lines.legal; }
  function setOutline(on) { setBorder(on); setLegal(on); }
  setDistricts(false); setLegislative(false);

  // (widths are in the page's pixels, but held to what the canvas's own pixels can draw: a light strip never under
  // LINES.least of them, and a dark one at least LINES.rim wider on each side, or on a coarse canvas the rim shows on
  // one side and then the other as the line drifts across the pixels, and reads as dashes. Each material keeps its
  // own copy of the size: three's LineMaterial copies it)
  const resize = () => {
    const ratio = app.renderer.getPixelRatio();
    for (const set of sets) {
      const { under, over } = set.look, core = Math.max(over[1] * ratio, LINES.least);
      set.materials.forEach((m, n) => {
        m.resolution.set(innerWidth, innerHeight);
        m.linewidth = (under && n === 0 ? core + Math.max((under[1] - over[1]) * ratio, 2 * LINES.rim) : core) / ratio;
      });
    }
  };
  resize();
  addEventListener('resize', resize);

  // before each frame: the points stood on the ground again if it has changed; the state routes faded in by how
  // close the camera is, and the lesser highways quieted from far off; the dashes kept about the same length on screen
  app.onFrame(() => {
    if (laid !== land.version) lay();
    const kmPx = 2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
    const minor = 1 - smooth(LINES.minorIn[1], LINES.minorIn[0], kmPx);
    const dim = LINES.majorFar[2] + (1 - LINES.majorFar[2]) * smooth(LINES.majorFar[0], LINES.majorFar[1], kmPx);
    for (const [sets, here] of [[roadSets, lines.roads], [roadsBeyond, lines.roads && !lines.cut]]) {
      sets.major.objects.forEach((o, n) => { o.material.opacity = LINES.major[n ? 'over' : 'under'][2] * dim; });
      sets.minor.objects.forEach((o, n) => { o.material.opacity = LINES.minor[n ? 'over' : 'under'][2] * minor; o.visible = here && minor > 0.01 && sets.minor.n > 0; });
    }
    for (const set of outline) if (set.look.dash) for (const m of set.materials) { m.dashSize = LINES.legal.dash[0] * kmPx; m.gapSize = LINES.legal.dash[1] * kmPx; }
  });
  scene.add(group);
  return lines;
}
