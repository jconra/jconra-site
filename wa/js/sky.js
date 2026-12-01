// THE SKY (plain, for now): one sun, the sky's own light, and the dark slate behind the map. The map opens late on
// a summer afternoon, the sun in the west-south-west a third of the way up: light from the side, which shows
// relief best. The two lights are three.js's own, put in the scene for whatever stands on the map with three's
// materials (the slab's sides now; towns and trees later); the ground's shader adds the same two up itself from
// what it is handed here (ground.js, setSun), so both are lit alike. There is no time of day yet: setHour only
// moves the sun along its true path (the site's /src/objects/daylight.js, at Washington's latitude) and has the
// land bake its shade again; the light keeps its afternoon colours whatever the hour.
//
//   makeSky(app) -> { sunDir, sun, hemi, background, hour, setHour(h) }
//     app: { renderer, scene } now; app.ground and app.land are looked for whenever the sun is set
//     sunDir: a unit Vector3 TOWARD the sun, kept up to date;   sun, hemi: the two lights (a DirectionalLight and a
//       HemisphereLight);   background: the slate's colour (the scene's own background);   hour: the hour now
//     setHour(h): the sun put where it stands at solar time h (0..24, 12 = noon), never lower than SKY.low; the
//       ground's shader told (ground.setSun) and the land's shade baked for it (land.bakeShade: the whole grid, some
//       tens of milliseconds, so not something to do on every step of a slider)
import * as THREE from 'three';
import { sunDirection } from '../../src/objects/daylight.js';

export const SKY = {
  hour: 15.5,                                          // (solar time) the opening hour: with lat and season below, the sun 34° up at 250° round from north (west-south-west)
  lat: 47.3,                                           // (degrees) Washington's middle
  season: 0.55,                                        // -1 midwinter .. 1 midsummer: about the middle of August
  low: 6,                                              // (degrees) the sun is never put lower than this: there is no night here yet
  far: 1000,                                           // (km) how far off the sun's light is stood (only its direction counts)
  sun: 0xfff1dc, sunStrength: 2.4,                     // the sun's colour and strength: the Terrain Lab's afternoon
  above: 0xcfe3ff, below: 0x6b5a44, skyStrength: 0.9,  // the sky's light from above and from the ground below, and its strength: likewise
  exposure: 1.25,                                      // the camera's: a map wants its plains bright
  slate: 0x0b1015,                                     // behind the map: the labs' own page colour
};

export function makeSky(app) {
  const { renderer, scene } = app, sunDir = new THREE.Vector3();
  const sun = new THREE.DirectionalLight(SKY.sun, SKY.sunStrength), hemi = new THREE.HemisphereLight(SKY.above, SKY.below, SKY.skyStrength), background = new THREE.Color(SKY.slate);
  scene.add(sun, hemi); scene.background = background;
  renderer.toneMappingExposure = SKY.exposure;

  const sky = { sunDir, sun, hemi, background, hour: SKY.hour, setHour };
  function setHour(h) {
    sky.hour = h;
    sunDirection(h, SKY, sunDir);
    const least = Math.tan(SKY.low * Math.PI / 180) * Math.sqrt(sunDir.x * sunDir.x + sunDir.z * sunDir.z);   // (the height that stands SKY.low up, the way the sun lies along the ground)
    if (sunDir.y < least) sunDir.setY(least).normalize();
    sun.position.copy(sunDir).multiplyScalar(SKY.far);                   // (the light shines from there toward the map's middle)
    if (app.ground) app.ground.setSun(sky);
    if (app.land) app.land.bakeShade(sunDir);
  }
  setHour(SKY.hour);
  return sky;
}
