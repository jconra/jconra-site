// THE MAP CUT AT THE STATE'S LINE. The map is a slab, a rectangle of land and sea with Washington in the middle and
// its neighbours greyed round it; cut, only Washington is left: the ground beyond its legal line is not drawn (the
// ground's shader drops it: ground.setCut), and in place of the slab's square sides a wall runs down from the edge
// of the cut all the way round the state, so it stands as a piece cut out of the slab. The highways and the names
// beyond the line go with the land (a style's own pieces, the Model kit's, stand where they stand). Washington's
// legal line takes in its waters (the Sound, its half of the Strait and of the Columbia, three nautical miles of the
// Pacific), so they stay. The panel's switch sets it, and ?cut in the address opens the page cut.
//
//   makeCut(app) -> { on, set(on), wall }    app: { data, land, mesh, ground, lines, labels, scene, onFrame } (main.js)
import * as THREE from 'three';
import { resample } from './fields.js';

export const CUT = {
  step: 0.25,                                          // (km) between the wall's posts along the state's line
  under: -6,                                           // the height the wall hangs down to: the slab's underside, as mesh.js's skirt
  side: 0x4f5862,                                      // the wall's colour: a grey slate, unlit, about as the slab's lit skirt shows
};

export function makeCut(app) {
  const { data, land, mesh, ground, scene } = app;
  const ring = data.land.waBoundary, pts = ring ? resample([...ring, ring[0]], CUT.step) : [];
  const n = pts.length, pos = new Float32Array(n * 6), list = [];
  for (let m = 0; m < n; m++) {
    pos.set([pts[m][0], 0, pts[m][1], pts[m][0], CUT.under, pts[m][1]], 6 * m);
    if (m) { const v = 2 * m; list.push(v - 2, v, v - 1, v, v + 1, v - 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(list);
  const wall = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: CUT.side, side: THREE.DoubleSide }));   // (one even grey: lit post by post, a line this crooked shows stripes)
  wall.name = 'cut wall'; wall.visible = false; wall.frustumCulled = false;
  scene.add(wall);

  // the wall's top stood on the ground as it is drawn now (again whenever the land changes: a new style)
  let laid = -1;
  const lay = () => {
    for (let m = 0; m < n; m++) pos[6 * m + 1] = mesh.heightAt(pts[m][0], pts[m][1]);
    geo.attributes.position.needsUpdate = true; geo.computeBoundingSphere(); laid = land.version;
  };
  app.onFrame(() => { if (cut.on && laid !== land.version) lay(); });

  const cut = { on: false, wall, set };
  function set(on) {
    cut.on = !!on;
    if (cut.on && laid !== land.version) lay();
    ground.setCut(cut.on); wall.visible = cut.on; mesh.skirt.visible = !cut.on;
    if (app.lines) app.lines.setCut(cut.on);
    if (app.labels) app.labels.setCut(cut.on);
    const box = document.getElementById('lCut'); if (box) box.checked = cut.on;   // (the panel's switch says so, however it was set)
  }
  return cut;
}
