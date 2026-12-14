// THE SLAB'S SIDES: the earth the map is cut from, seen in section. Under dry land a band of dark topsoil, then
// layers of browns and tans in wavy beds (laid level through the whole slab, so a bed runs on from one side to the
// next); where the edge crosses water, a layer of water on top, as deep as the water is there (the sea grows deeper,
// and its layer thicker and bluer, away from the shore), its top a pale line where the light comes through.
// Both the slab's square skirt (mesh.js) and the wall round the state when the map is cut (cut.js) wear it.
//
//   makeSidesMaterial() -> THREE.ShaderMaterial    the material; each side's geometry carries aSurf (below)
//   paintSides(geo, app)                           fill geo's aSurf from its positions: (the ground's height at the
//                                                  post, the water's thickness there in map units); call again when
//                                                  the land changes. A post is two points, top then bottom, as both sides lay them
import * as THREE from 'three';
import { ink } from './sky.js';
import { at } from './fields.js';

export const SIDES = {
  soil: '#4a3222',                                     // the topsoil under dry ground
  soilDepth: 0.35,                                     // (map units) how thick
  beds: ['#8b5a36', '#a87444', '#6e472c', '#b98d58', '#7d5232', '#9c6a3e'],   // the beds, from the top down, over and over
  bed: 1.3,                                            // (map units) how thick a bed is, about
  wave: [0.35, 0.045],                                 // how far the beds rise and fall (map units), and how fast along the edge (a wave every 1 / this km)
  water: ['#5fb8c4', '#2a7fa6', '#0b3a6c'],            // the water's layer: at its top, part way down, at the bottom of the deep sea
  waterDeep: 4.2,                                      // (map units) the sea's layer at its deepest (400 m and more)
  waterLeast: 0.25,                                    // (map units) the thinnest water layer shown (a river, a shallow shore)
  shade: 0.82,                                         // the sides are lit evenly, this bright (a side is never in the sun's full light)
};

export function makeSidesMaterial() {
  const S = SIDES, beds = S.beds.map((c) => ink(c));
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uSoil: { value: ink(S.soil) }, uBeds: { value: beds }, uWater: { value: S.water.map((c) => ink(c)) },
      uSet: { value: new THREE.Vector4(S.soilDepth, S.bed, S.wave[0], S.wave[1]) }, uShade: { value: S.shade }, uDeep: { value: S.waterDeep },
    },
    vertexShader: /* glsl */`
      attribute vec2 aSurf;
      varying vec3 vWorld; varying vec2 vSurf;
      void main() { vWorld = position; vSurf = aSurf; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSoil, uBeds[6], uWater[3]; uniform vec4 uSet; uniform float uShade, uDeep;
      varying vec3 vWorld; varying vec2 vSurf;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      vec3 bedColour(float i) {                        // (no indexing by a variable in GLSL ES 1.00: picked out one by one)
        float k = mod(i, 6.0);
        vec3 c = uBeds[0];
        c = mix(c, uBeds[1], step(0.5, k)); c = mix(c, uBeds[2], step(1.5, k)); c = mix(c, uBeds[3], step(2.5, k));
        c = mix(c, uBeds[4], step(3.5, k)); c = mix(c, uBeds[5], step(4.5, k));
        return c;
      }
      void main() {
        float y = vWorld.y, top = vSurf.x, wet = vSurf.y, along = vWorld.x * 0.7 + vWorld.z;
        vec3 c;
        if (wet > 0.0 && y > top - wet) {
          // the water's layer: pale at its top, bluer and darker going down, the darkest only where the sea is deep
          float t = clamp((top - y) / max(wet, 1e-3), 0.0, 1.0), deep = clamp(wet / uDeep, 0.0, 1.0);
          c = mix(uWater[0], uWater[1], smoothstep(0.0, 0.35, t));
          c = mix(c, uWater[2], smoothstep(0.3, 1.0, t) * deep);
          c = mix(c, vec3(0.85, 0.95, 1.0), (1.0 - smoothstep(0.0, 0.06, t)) * 0.5);   // (the surface: a pale line)
        } else {
          float under = top - wet - y;                 // (how far below the ground or the water's bed)
          float wave = uSet.z * (sin(along * uSet.w * 6.2832) + 0.5 * sin(along * uSet.w * 15.0 + 1.7));
          float b = (y + 20.0 + wave) / uSet.y, i = floor(b), f = fract(b);
          c = bedColour(i) * (0.9 + 0.2 * hash(i * 7.13));
          c *= 0.86 + 0.14 * smoothstep(0.0, 0.08, f) * smoothstep(1.0, 0.92, f);   // (a dark seam between beds)
          if (wet <= 0.0) c = mix(uSoil, c, smoothstep(0.0, uSet.x, under));   // (topsoil only under dry ground)
        }
        gl_FragColor = vec4(c * uShade, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// the water's thickness at a place (map units): none on land, the deeper the water the thicker, never under SIDES.waterLeast
const waterAt = (water, x, z) => {
  if (water.kindAt(x, z) === 0) return 0;
  const m = at(water.depth, water.F, x, z);
  return Math.max(SIDES.waterLeast, SIDES.waterDeep * Math.sqrt(Math.min(1, m / 400)));
};

export function paintSides(geo, app) {
  const p = geo.attributes.position.array, n = p.length / 3;
  let a = geo.attributes.aSurf;
  if (!a) { a = new THREE.BufferAttribute(new Float32Array(n * 2), 2); geo.setAttribute('aSurf', a); }
  for (let v = 0; v < n; v += 2) {                     // (a post: its top point, then its bottom)
    const x = p[3 * v], z = p[3 * v + 2], top = p[3 * v + 1], wet = waterAt(app.water, x, z);
    a.array.set([top, wet, top, wet], 2 * v);
  }
  a.needsUpdate = true;
}
