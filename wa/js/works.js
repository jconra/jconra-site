// THE WORKS: the airports, and the industry and ports, which fill the built-up ground the towns leave empty. The towns
// (towns.js) are drawn from where people live, so the land that is built up but where few people live (the airfields,
// the docks, the warehouses of the Kent valley, the Boeing plants, the refineries, the rail yards, the big stores in
// their car parks) stood bare in the middle of the busiest country. Jacob: "there are weird areas with no houses
// right in the middle of busy areas ... Can you make some models for those? Especially SeaTac and Boeing Field".
//
// THE AIRPORTS, set by hand (WORKS.airports): each runway at its true place, heading and length (OurAirports' runway
// ends), laid on the ground as it is drawn, dark with a white centre line and white bars at its ends; the taxiways,
// the aprons, the terminal with its concourses, a control tower, hangars and parked planes (white jets, the tail in an
// airline's colour), all placed in the airport's own frame: u km along its main runway from its middle toward the
// runway's second end, v km across it, to the right going that way. On SeaTac, Boeing Field and Spokane a plane now
// and then pushes back, taxis out, takes off and climbs away, and later comes in to land and taxis back to its gate.
// McChord and Fairchild are plainer: grey aprons and grey planes. The buildings and planes are blown up a little past
// their true size so they read from the Sound; the runways keep their true length and are drawn a little wide.
//
// THE PORTS (WORKS.ports): rows of ship-to-shore container cranes along the real berths, their booms reaching out
// over the water, container ships moored under them, and the yards behind stacked with containers; Seattle's cranes
// red and blue, Tacoma's white and grey. Each berth is a line (longitude, latitude) set by hand, stood on the shore as
// this map draws it (the nearest dry ground to the water), its ship on the water beside it.
//
// THE INDUSTRY, found as the towns are placed: every half-km cell of Washington that is well built up (land.cover.built)
// but has few people (the census's count: data.rasters.pop) has its free lots (those the towns left: towns.taken; and
// none on water, a highway, a cliff or an airport) packed with buildings, the biggest that fit first: warehouses and
// factory sheds, flat-roofed or sawtooth, some with stacks; in a port, container yards; by a highway with people round
// it, a big store in its car park; and a truck yard or two. The rail yards (WORKS.yards), the refineries' tank farms
// (WORKS.refineries) and the Boeing plants (in WORKS.airports, `w`) are set by hand. All on the towns' grid, square to
// the compass, seeded, so every visitor sees the same.
//
// HOW THEY ARE DRAWN. As the towns and landmarks are: each shape one InstancedMesh in each square tile (WORKS.tile; the
// shapes there are few of, the towers, hangars, planes, cranes and ships, in one for the whole map), its colours in each
// instance (walls, roof, a band) and a few fixed ones, written as they should show on screen (sky.js's
// ink), lit by the sun and sky, darker in a hill's shadow. Each has a rank (the airports' and the big plants' 0, so they
// are the last to go): far off, only those under (keep / distance) ^ fall are drawn, the keep worked out each time the
// camera moves so the tiles in sight fit the tier's budget of triangles; each grows in as it crosses that line, and a
// thing too small on screen is drawn a little bigger, then not at all. What lies flat (runways, aprons, car parks, rail
// yards) is one mesh draped on the ground (mesh.heightAt), sunk out of sight and back. Everything grows up out of the
// ground when its switch is turned, and sinks back beyond Washington when the map is cut at the state's line.
//
//   makeWorks(app) -> works
//     app: { scene, camera, tier, data, water, land, mesh, towns, onFrame, style } (main.js; made after the towns)
//   works.group: the THREE.Group of all of it (in the scene)
//   works.on: { airports, industry } as switched;   works.setOn(on): both on or off, or setOn(kind, on): one
//   works.setCut(on): what stands beyond Washington goes (the map cut at the state's line: cut.js), or comes back
//   works.marks: [{ what: 'airport' | 'works', it: { name, kind, iata, serves, note }, x, y, z, on }] (hover.js)
//   works.at(x, z) -> the mark whose ground holds the place (an airport's, a plant's, a port's, a refinery's), or null
//   works.time: the seconds the moving planes go by;   works.placed: how many of each shape (and `store`: the big stores);   works.tris: the triangles
//     the last frame drew;   works.ms: how long the placing took (ms);   works.odd: [{ what, text }] what did not fit
//   WORKS: every number of the look
import * as THREE from 'three';
import { G, X0, X1, Z0, Z1, toMap } from './proj.js';
import { clamp, lerp, smooth, far, at } from './fields.js';
import { ink } from './sky.js';
import { TOWNS } from './towns.js';

// every number that shapes the works
export const WORKS = {
  seed: 7,                                             // a different seed is a different (equally true) layout of the industry
  plane: { jet: 0.15, wide: 0.27, mil: 0.22, small: 0.08 },   // (map units) a plane's length (a 737 is 40 m: 3.7 times; its span and height follow)
  runway: 0.1,                                         // (km) a main runway's width when an airport does not say (a true one is 45 m)
  taxi: 0.045,                                         // (km) a taxiway's width
  lift: { ground: 0.012, runway: 0.016, marks: 0.02 }, // (map units) how far over the drawn ground the flat things lie: aprons and yards, runways, the paint on them
  step: 0.25,                                          // (km) the flat things are draped on the ground in squares this big
  industry: {
    built: [0.28, 0.55],                                // the built-up share at which a cell begins to hold works, and at which it always does
    people: [220, 800],                                // (people in a half-km cell) fewer than the first: works wherever there is room; more than the second: none
    keep: { water: 0.12, road: 0.12, cliff: 0.3, snow: 0.2 },   // (km) none nearer water or a highway than this; nor on ground this steep (0 level, 1 sheer); nor on snow
    margin: 0.016,                                     // (km) a building stands this far in from its lots' edges
    slope: 0.9,                                        // none where the ground under it rises more than this share of its height from corner to corner (it stands on a footing)
    height: [0.07, 0.13],                              // (map units) a shed's height, small to big
    saw: 0.28, stacks: 0.14,                           // the share of sheds with sawtooth roofs, and with stacks
    store: { road: 1.2, people: 9000, reach: 2, chance: 0.6 },   // a big store with its car park: within `road` km of a highway, with `people` living within `reach` km, this often
    yard: 0.35,                                        // the share of a shed's lots left as its truck yard (when it has three lots' depth)
  },
  ports: [
    // each: its name, a word on it, the middle of its land and how far that reaches (km), the colours of its cranes, and
    // its berths: each a line along the quay (longitude, latitude, from one end to the other), its cranes, and the
    // ship moored there (0 none, or its length in km)
    { name: 'Port of Seattle', note: "The Northwest Seaport Alliance's Seattle harbour: container terminals on Harbor Island, at T-5 in West Seattle and at T-30 and T-46 on the SoDo waterfront.", at: [-122.352, 47.582], r: 2.6, cranes: ['#c4372c', '#2f5f9e', '#c4372c', '#2f5f9e', '#e7e4dc'],
      berths: [
        { name: 'Terminal 5', line: [[-122.3790, 47.5835], [-122.3665, 47.5862]], cranes: 4, ship: 0.85 },
        { name: 'Terminal 18 north', line: [[-122.3595, 47.5862], [-122.3500, 47.5872]], cranes: 3, ship: 0.65 },
        { name: 'Terminal 18 east', line: [[-122.3502, 47.5770], [-122.3500, 47.5850]], cranes: 3, ship: 0.7 },
        { name: 'Terminal 30', line: [[-122.3448, 47.5780], [-122.3445, 47.5860]], cranes: 3, ship: 0 },
        { name: 'Terminal 46', line: [[-122.3428, 47.5890], [-122.3398, 47.5975]], cranes: 4, ship: 0.8 },
      ] },
    { name: 'Port of Tacoma', note: "The Northwest Seaport Alliance's Tacoma harbour on the tideflats: the Husky, Washington United and Pierce County container terminals along the Blair and Sitcum waterways.", at: [-122.395, 47.272], r: 3.2, cranes: ['#e8e6e0', '#9aa1a8', '#e8e6e0', '#d8d6cf'],
      berths: [
        { name: 'Husky Terminal', line: [[-122.4175, 47.2885], [-122.4160, 47.2800]], cranes: 4, ship: 0.85 },
        { name: 'Husky Terminal, Blair Waterway', line: [[-122.4151, 47.2770], [-122.4092, 47.2715]], cranes: 3, ship: 0.6 },
        { name: 'Washington United Terminals', line: [[-122.4078, 47.2702], [-122.4006, 47.2635]], cranes: 4, ship: 0.8 },
        { name: 'Pierce County Terminal', line: [[-122.3963, 47.2641], [-122.3899, 47.2582]], cranes: 3, ship: 0.6 },
      ] },
    { name: 'Port of Everett', note: 'A deep-water port on Port Gardner Bay, where the parts for Boeing\'s wide-bodies come ashore.', at: [-122.222, 47.990], r: 1.2, cranes: ['#2f5f9e'],
      berths: [{ name: 'South Terminal', line: [[-122.2315, 47.9825], [-122.2318, 47.9895]], cranes: 2, ship: 0.6 }] },
    { name: 'Port of Vancouver USA', note: 'Grain, cars and steel on the Columbia, a hundred miles from the sea.', at: [-122.705, 45.636], r: 2.0, cranes: ['#e8e6e0'],
      berths: [{ name: 'Terminal 5', line: [[-122.7280, 45.6365], [-122.7120, 45.6330]], cranes: 2, ship: 0.7 }] },
    { name: 'Port of Longview', note: 'Logs, grain and bulk cargo on the Columbia.', at: [-122.955, 46.105], r: 1.5, cranes: ['#e8e6e0'], berths: [] },
    { name: 'Port of Olympia', note: 'Logs and cargo at the south end of Puget Sound.', at: [-122.907, 47.058], r: 0.7, cranes: ['#e8e6e0'], berths: [] },
  ],
  yardDepth: 0.55,                                     // (km) how far inland a berth's container yard reaches
  crane: { height: 0.5, boom: 0.5, apart: 0.24, shore: 1.2 },   // (map units, km) a crane's height to its boom (a true one is 80 m); twice its legs' span across the quay (its boom reaches three quarters of this out over the water); between cranes; how far a berth's line is moved to find the shore
  ship: { width: 0.11, height: 1.1, off: 0.07, deep: 8, hull: ['#23272c', '#6e2a24', '#1f3550', '#2a3a2c'] },   // (km, map units) a ship's beam; the height its shape is drawn to (its hull a sixteenth of it, its bridge a fifth); its side at least this far out from the quay, and further out until the water under it is `deep` m deep; its hull's colours
  refineries: [
    { name: 'March Point refineries', note: 'Two oil refineries on March Point by Anacortes, fed by tankers and the pipeline from Canada.', at: [-122.562, 48.485], r: 1.4 },
    { name: 'Cherry Point refinery', note: "BP's refinery at Cherry Point, the biggest in the state.", at: [-122.743, 48.884], r: 1.2 },
    { name: 'Ferndale refinery', note: "Phillips 66's refinery on the shore west of Ferndale.", at: [-122.697, 48.828], r: 0.9 },
    { name: 'U.S. Oil Tacoma refinery', note: 'A small refinery on the Tacoma tideflats.', at: [-122.400, 47.264], r: 0.35 },
  ],
  tank: { apart: 0.14, r: [0.03, 0.055], h: [0.045, 0.075], keep: 0.75 },   // (km, map units) between tanks; a tank's radius and height; the share of spots that hold one
  // THE RAIL YARDS: where (longitude, latitude), which way (degrees from north), how long (km), how many tracks
  yards: [
    { name: 'BNSF Seattle International Gateway', at: [-122.3305, 47.5770], turn: 0, length: 2.0, tracks: 9 },
    { name: 'Union Pacific Argo Yard', at: [-122.3200, 47.5490], turn: 160, length: 1.7, tracks: 9 },
    { name: 'BNSF Yardley Yard', at: [-117.3300, 47.6630], turn: 90, length: 2.6, tracks: 10 },
    { name: 'BNSF Pasco Yard', at: [-119.1180, 46.2450], turn: 125, length: 3.2, tracks: 12 },
    { name: 'BNSF Vancouver Yard', at: [-122.6950, 45.6440], turn: 104, length: 2.2, tracks: 8 },
    { name: 'Tacoma tideflats yard', at: [-122.3720, 47.2760], turn: 135, length: 1.4, tracks: 8 },
    { name: 'BNSF Delta Yard', at: [-122.1930, 48.0050], turn: 175, length: 1.6, tracks: 7 },
  ],
  track: 0.05,                                         // (km) between tracks (true ones are 5 m apart)
  // THE AIRPORTS. Each: its name, IATA code and the city it serves; `military` for the plainer fields; its runways
  // [end lon, lat, other end lon, lat, width km] (the first the main one, which sets the frame: u, v above); taxiways
  // (lines of [u, v]); aprons [u0, u1, v0, v1]; buildings [kind, u, v, along u, along v, height, front (which way its
  // doors face: 'u+', 'u-', 'v+', 'v-'), colours?] (kinds: term, shed, hangar, garage, tower; `w` on a building or a
  // plant makes it the industry's, under its switch, with a name of its own); planes in rows [kind, u, v, du, dv, how
  // many, facing (degrees from +u toward +v), livery]; `shift` (degrees of longitude and latitude) moves it all where
// this map's water would drown it; and movers: the planes that come and go [gate u, v, runway
  // (index), taxiway v, the way it takes off (+1 toward +u), how far into its loop it starts (s)]
  airports: [
    { name: 'Seattle-Tacoma International Airport', short: 'SeaTac', iata: 'SEA', serves: 'Seattle, Tacoma and the Puget Sound', note: 'The busiest airport in the Pacific Northwest: three parallel runways and some fifty million passengers a year.',
      runways: [[-122.307999, 47.463799, -122.307999, 47.431198, 0.1], [-122.310997, 47.463799, -122.310997, 47.438, 0.1], [-122.318001, 47.463799, -122.318001, 47.440498, 0.1]],
      taxi: [[[-1.95, -0.13], [1.75, -0.13]], [[-1.6, -0.22], [1.45, -0.22]], [[-1.5, 0.88], [1.05, 0.88]], [[-1.85, 0], [-1.85, 0.88]], [[-1.0, 0.1], [-1.0, 0.88]], [[0.3, 0.1], [0.3, 0.88]], [[1.0, 0.1], [1.0, 0.88]], [[-1.0, -0.22], [-1.0, -0.6]], [[1.4, -0.22], [1.4, -0.55]]],
      aprons: [[-0.95, 1.35, -0.6, -0.26], [-1.55, -0.95, -0.62, -0.3], [1.3, 1.75, -0.6, -0.3]],
      build: [['term', 0.2, -0.82, 1.1, 0.14, 0.12, 'v+'], ['term', -0.15, -0.62, 0.07, 0.28, 0.08, 'u-'], ['term', 0.25, -0.62, 0.07, 0.28, 0.08, 'u-'], ['term', 0.65, -0.62, 0.07, 0.28, 0.08, 'u+'],
        ['term', -0.65, -0.46, 0.36, 0.08, 0.08, 'v+'], ['term', 1.1, -0.46, 0.34, 0.08, 0.08, 'v+'], ['garage', 0.2, -1.03, 0.6, 0.2, 0.13, 'v+'],
        ['tower', 0.45, -0.4, 0, 0, 0.55], ['shed', -1.25, -0.68, 0.45, 0.13, 0.08, 'v+'], ['shed', -1.25, -0.25, 0.2, 0.1, 0.06, 'v-'], ['hangar', 1.55, -0.7, 0.24, 0.22, 0.13, 'v+'], ['hangar', 1.55, -0.95, 0.2, 0.18, 0.11, 'v+']],
      planes: [['jet', -0.07, -0.4, 0, -0.14, 2, 0, 'mix'], ['jet', -0.23, -0.4, 0, -0.14, 2, 180, 'mix'], ['jet', 0.33, -0.4, 0, -0.14, 2, 180, 'mix'], ['jet', 0.57, -0.4, 0, -0.14, 2, 0, 'mix'], ['jet', 0.73, -0.4, 0, -0.14, 2, 180, 'mix'],
        ['jet', -0.78, -0.36, 0.3, 0, 2, 90, 'mix'], ['wide', 0.95, -0.34, 0.25, 0, 2, 90, 'mix'], ['wide', -1.4, -0.42, 0.28, 0, 2, 90, 'cargo']],
      movers: [[0.17, -0.42, 0, -0.13, 1, 0], [-0.63, -0.36, 2, 0.88, 1, 85]] },
    { name: 'King County International Airport', short: 'Boeing Field', iata: 'BFI', serves: 'Seattle (Boeing, cargo and private flying)', note: "Boeing Field: where Boeing's new 737s from Renton are finished, tested and handed over, and home of the Museum of Flight.",
      runways: [[-122.311372, 47.540549, -122.291252, 47.516745, 0.1], [-122.30748, 47.538025, -122.30002, 47.5292, 0.05]],
      taxi: [[[-1.55, 0.15], [1.55, 0.15]], [[-1.2, -0.22], [1.0, -0.22]], [[-1.4, 0], [-1.4, 0.15]], [[0.2, 0], [0.2, 0.15]], [[1.45, 0], [1.45, 0.15]]],
      aprons: [[-0.55, 0.65, 0.2, 0.36], [-1.25, 0.8, -0.62, -0.28], [1.1, 1.5, 0.2, 0.36]],
      build: [['term', 0.05, 0.44, 0.22, 0.08, 0.07, 'v-'], ['tower', -0.25, 0.32, 0, 0, 0.4], ['hangar', 0.5, 0.45, 0.18, 0.16, 0.1, 'v-'], ['shed', 1.3, 0.46, 0.22, 0.12, 0.1, 'v-', 'glass'],
        ['hangar', -0.3, -0.75, 0.3, 0.26, 0.15, 'v+', 'boeing', 1], ['hangar', 0.15, -0.75, 0.3, 0.26, 0.15, 'v+', 'boeing', 1], ['hangar', 0.6, -0.72, 0.24, 0.22, 0.13, 'v+', 'boeing', 1], ['shed', -0.95, -0.82, 0.4, 0.16, 0.1, 'v+', 'boeing', 1]],
      planes: [['jet', -1.12, -0.36, 0.17, 0, 7, 90, 'new'], ['jet', -1.12, -0.55, 0.17, 0, 5, 90, 'new'], ['jet', -0.35, 0.28, 0.17, 0, 4, -90, 'mix'], ['wide', 1.3, 0.3, 0, 0, 1, -90, 'cargo']],
      movers: [[0.4, -0.36, 0, -0.22, -1, 40]] },
    { name: 'Spokane International Airport', short: 'Spokane', iata: 'GEG', serves: 'Spokane and the Inland Northwest', note: 'The second busiest airport in the state, on the West Plains.',
      runways: [[-117.55008, 47.610081, -117.518266, 47.631217, 0.1], [-117.553268, 47.616964, -117.519997, 47.616798, 0.09]],
      taxi: [[[-1.6, 0.16], [1.6, 0.16]], [[0.6, 0.16], [0.6, 0.45]], [[-0.6, 0], [-0.6, 0.16]]],
      aprons: [[0.25, 1.0, 0.22, 0.52]],
      build: [['term', 0.62, 0.66, 0.5, 0.12, 0.1, 'v-'], ['term', 0.45, 0.48, 0.07, 0.22, 0.07, 'u-'], ['term', 0.8, 0.48, 0.07, 0.22, 0.07, 'u+'], ['garage', 0.62, 0.84, 0.36, 0.14, 0.1, 'v-'],
        ['tower', 0.15, 0.4, 0, 0, 0.45], ['shed', 1.25, 0.45, 0.3, 0.14, 0.08, 'v-'], ['hangar', -0.3, 0.42, 0.2, 0.18, 0.1, 'v-']],
      planes: [['jet', 0.57, 0.36, 0, 0, 1, 180, 'mix'], ['jet', 0.68, 0.36, 0, 0, 1, 0, 'mix'], ['jet', 0.92, 0.36, 0, 0, 1, 180, 'mix'], ['wide', 1.25, 0.3, 0, 0, 1, -90, 'cargo']],
      movers: [[0.33, 0.35, 0, 0.16, 1, 60]] },
    { name: 'Paine Field', short: 'Paine Field', iata: 'PAE', serves: 'Everett and Snohomish County', note: "Snohomish County's airport, beside Boeing's Everett factory, where the wide-bodies are built and first flown.",
      runways: [[-122.285874, 47.921343, -122.285324, 47.896643, 0.1], [-122.271708, 47.906429, -122.271619, 47.898197, 0.05]],
      taxi: [[[-1.4, -0.16], [1.3, -0.16]], [[-1.2, 0.16], [1.2, 0.16]], [[-1.35, -0.16], [-1.6, -0.5]]],
      aprons: [[-1.45, -0.15, -0.95, -0.24], [-0.35, 0.05, 0.22, 0.36], [0.3, 0.9, -0.55, -0.24]],
      build: [['shed', -1.85, -1.04, 0.42, 1.05, 0.34, 'u+', 'boeing', 1], ['shed', -1.75, -0.35, 0.3, 0.26, 0.17, 'u+', 'boeing', 1], ['hangar', 0.55, -0.68, 0.26, 0.26, 0.15, 'v+', 'boeing', 1], ['hangar', 0.15, -0.66, 0.24, 0.24, 0.14, 'v+', 'boeing', 1],
        ['term', -0.15, 0.42, 0.2, 0.07, 0.06, 'v-'], ['tower', 0.3, 0.32, 0, 0, 0.38]],
      planes: [['wide', -1.3, -0.4, 0.28, 0, 4, 90, 'new'], ['wide', -1.3, -0.7, 0.28, 0, 4, 90, 'new'], ['wide', 0.45, -0.38, 0.3, 0, 2, 90, 'new'], ['jet', -0.25, 0.3, 0.18, 0, 2, -90, 'alaska']],
      movers: [] },
    { name: 'Renton Municipal Airport', short: 'Renton', iata: 'RNT', serves: 'Renton, and the Boeing Renton factory', note: 'Where every Boeing 737 first flies, from the factory beside it at the south end of Lake Washington.',
      shift: [-0.0065, 0],                             // (this map draws the Cedar River wide, over the true runway: the airport is moved onto the dry ground west of it, the factory stays east of it)
      runways: [[-122.216878, 47.500482, -122.214651, 47.485796, 0.07]],
      taxi: [[[-0.75, 0.12], [0.75, 0.12]]],
      aprons: [[-0.55, 0.5, -1.42, -1.24]],
      build: [['shed', -0.33, -1.58, 0.3, 0.24, 0.13, 'v+', 'boeing', 1], ['shed', 0.04, -1.58, 0.3, 0.24, 0.13, 'v+', 'boeing', 1], ['shed', 0.4, -1.56, 0.26, 0.2, 0.11, 'v+', 'boeing', 1], ['tower', 0.1, 0.24, 0, 0, 0.3], ['hangar', -0.35, 0.25, 0.16, 0.15, 0.08, 'v-']],
      planes: [['jet', -0.45, -1.33, 0.18, 0, 6, 90, 'new']],
      movers: [] },
    { name: 'Bellingham International Airport', short: 'Bellingham', iata: 'BLI', serves: 'Bellingham, Whatcom County and Canadians from the Lower Mainland', note: '',
      runways: [[-122.537557, 48.801873, -122.53748, 48.783509, 0.09]],
      taxi: [[[-0.95, -0.15], [0.95, -0.15]]], aprons: [[-0.25, 0.35, -0.42, -0.2]],
      build: [['term', 0.05, -0.5, 0.26, 0.08, 0.07, 'v+'], ['tower', -0.35, -0.32, 0, 0, 0.32], ['hangar', 0.55, -0.4, 0.16, 0.15, 0.09, 'v+']],
      planes: [['jet', -0.15, -0.32, 0.16, 0, 3, 90, 'mix']], movers: [] },
    { name: 'Tri-Cities Airport', short: 'Tri-Cities', iata: 'PSC', serves: 'Pasco, Kennewick and Richland', note: '',
      runways: [[-119.133492, 46.255957, -119.111674, 46.270709, 0.09], [-119.128935, 46.274162, -119.107679, 46.259034, 0.09], [-119.122002, 46.2607, -119.109495, 46.269119, 0.05]],
      taxi: [[[-1.1, 0.4], [0.7, 0.4]]], aprons: [[-0.45, 0.15, 0.45, 0.62]],
      build: [['term', -0.15, 0.72, 0.32, 0.09, 0.07, 'v-'], ['tower', 0.25, 0.55, 0, 0, 0.32], ['hangar', -0.75, 0.6, 0.16, 0.15, 0.09, 'v-']],
      planes: [['jet', -0.35, 0.55, 0.17, 0, 3, -90, 'mix']], movers: [] },
    { name: 'Yakima Air Terminal', short: 'Yakima', iata: 'YKM', serves: 'Yakima and the Yakima Valley', note: 'McAllister Field.',
      runways: [[-120.559539, 46.572552, -120.530998, 46.565399, 0.09], [-120.5479965, 46.5639, -120.535, 46.5692, 0.05]],
      taxi: [[[-1.05, 0.15], [1.05, 0.15]]], aprons: [[-0.1, 0.45, 0.2, 0.4]],
      build: [['term', 0.18, 0.48, 0.24, 0.08, 0.06, 'v-'], ['tower', 0.6, 0.3, 0, 0, 0.3], ['hangar', -0.4, 0.32, 0.15, 0.14, 0.08, 'v-']],
      planes: [['jet', 0.05, 0.31, 0.17, 0, 2, -90, 'alaska']], movers: [] },
    { name: 'Pullman-Moscow Regional Airport', short: 'Pullman-Moscow', iata: 'PUW', serves: 'Pullman, Moscow and the Palouse universities', note: 'Its runway was moved and lengthened in 2019.',
      runways: [[-117.124405, 46.737511, -117.098834, 46.745871, 0.08]],
      taxi: [[[-1.0, 0.14], [1.0, 0.14]]], aprons: [[-0.2, 0.25, 0.19, 0.36]],
      build: [['term', 0.02, 0.43, 0.2, 0.08, 0.06, 'v-'], ['tower', 0.4, 0.28, 0, 0, 0.26]],
      planes: [['jet', -0.08, 0.28, 0.17, 0, 2, -90, 'alaska']], movers: [] },
    { name: 'Pangborn Memorial Airport', short: 'Wenatchee', iata: 'EAT', serves: 'Wenatchee and East Wenatchee', note: 'Named for Clyde Pangborn, who landed near here in 1931 after the first nonstop flight across the Pacific.',
      runways: [[-120.217272, 47.405746, -120.197296, 47.392171, 0.09], [-120.214996, 47.398602, -120.196999, 47.398602, 0.05]],
      taxi: [[[-0.95, -0.14], [0.95, -0.14]]], aprons: [[-0.5, -0.05, -0.38, -0.19]],
      build: [['term', -0.28, -0.46, 0.22, 0.08, 0.06, 'v+'], ['tower', 0.2, -0.3, 0, 0, 0.26], ['hangar', -0.75, -0.32, 0.15, 0.14, 0.08, 'v+']],
      planes: [['jet', -0.36, -0.29, 0.17, 0, 1, 90, 'alaska']], movers: [] },
    { name: 'Walla Walla Regional Airport', short: 'Walla Walla', iata: 'ALW', serves: 'Walla Walla and the valley', note: 'A Second World War bomber training field.',
      runways: [[-118.291676, 46.085321, -118.276489, 46.099766, 0.09], [-118.294998, 46.1022, -118.294998, 46.085899, 0.06], [-118.296997, 46.098999, -118.279999, 46.099098, 0.06]],
      taxi: [[[-0.95, 0.15], [0.95, 0.15]]], aprons: [[-0.15, 0.3, 0.2, 0.38]],
      build: [['term', 0.08, 0.45, 0.2, 0.08, 0.06, 'v-'], ['tower', 0.45, 0.3, 0, 0, 0.26], ['hangar', -0.35, 0.36, 0.16, 0.16, 0.09, 'v-'], ['hangar', -0.6, 0.36, 0.16, 0.16, 0.09, 'v-']],
      planes: [['jet', 0.0, 0.29, 0.17, 0, 1, -90, 'alaska']], movers: [] },
    { name: 'McChord Field', short: 'McChord', iata: 'TCM', serves: 'Joint Base Lewis-McChord', military: true, note: "The Air Force's half of Joint Base Lewis-McChord, home of the C-17 airlifters.",
      runways: [[-122.476564, 47.151533, -122.476386, 47.123822, 0.1]],
      taxi: [[[-1.5, -0.16], [1.5, -0.16]]], aprons: [[-1.05, 0.95, -0.8, -0.22]],
      build: [['hangar', -0.7, -1.0, 0.26, 0.24, 0.13, 'v+'], ['hangar', -0.3, -1.0, 0.26, 0.24, 0.13, 'v+'], ['hangar', 0.1, -1.0, 0.26, 0.24, 0.13, 'v+'], ['hangar', 0.5, -1.0, 0.26, 0.24, 0.13, 'v+'], ['tower', 1.1, -0.35, 0, 0, 0.4]],
      planes: [['mil', -0.9, -0.36, 0.3, 0, 6, 90, 'grey'], ['mil', -0.75, -0.64, 0.3, 0, 5, 90, 'grey']], movers: [] },
    { name: 'Fairchild Air Force Base', short: 'Fairchild', iata: 'SKA', serves: 'the Air Force: its tankers refuel planes in the air', military: true, note: 'Home of the KC-135 tankers of the 92nd Air Refueling Wing.',
      runways: [[-117.681683, 47.607525, -117.629997, 47.622601, 0.1]],
      taxi: [[[-2.0, 0.17], [2.0, 0.17]]], aprons: [[-1.0, 1.0, 0.24, 0.8]],
      build: [['hangar', -0.8, 1.0, 0.28, 0.24, 0.13, 'v-'], ['hangar', -0.35, 1.0, 0.28, 0.24, 0.13, 'v-'], ['hangar', 0.1, 1.0, 0.28, 0.24, 0.13, 'v-'], ['hangar', 0.55, 1.0, 0.28, 0.24, 0.13, 'v-'], ['tower', 1.25, 0.4, 0, 0, 0.4]],
      planes: [['mil', -0.85, 0.38, 0.28, 0, 7, -90, 'grey'], ['mil', -0.7, 0.66, 0.28, 0, 6, -90, 'grey']], movers: [] },
  ],
  // THE PLANTS, named for the card: the airport they stand at and the middle of their ground ([u, v], km) and its size
  plants: [
    { name: 'Boeing Everett Factory', airport: 'PAE', at: [-1.7, -0.75], size: [0.75, 1.3], note: 'The largest building in the world by volume, where the 767, 777 and 787 are built.' },
    { name: 'Boeing Renton Factory', airport: 'RNT', at: [0.0, -1.5], size: [1.2, 0.6], note: 'Every Boeing 737 is built here, about one a day.' },
    { name: 'Boeing at Boeing Field', airport: 'BFI', at: [-0.3, -0.65], size: [1.9, 0.45], note: "Boeing's flight test centre and the delivery centre for its 737s." },
  ],
  liveries: {                                          // a plane's tail, and its engines'
    mix: [['#123a6b', '#123a6b'], ['#0d2a4f', '#e8e6e0'], ['#c3262e', '#1d2d50'], ['#2f6db3', '#c9cdd2'], ['#2e7d5b', '#e8e6e0'], ['#e8a417', '#1d2d50'], ['#6a2a7d', '#e8e6e0']],
    alaska: [['#123a6b', '#123a6b'], ['#0d2a4f', '#e8e6e0']],
    new: [['#2b5fa6', '#c9cdd2'], ['#6fa34a', '#6fa34a'], ['#e8e6e0', '#c9cdd2'], ['#c3262e', '#c9cdd2'], ['#7fae5a', '#7fae5a']],   // (new planes: painted, or still in their green primer)
    cargo: [['#4d2a7a', '#e8e6e0'], ['#5e3a1e', '#e8a417'], ['#1d2d50', '#c9cdd2']],
    grey: [['#7c838a', '#7c838a']],
  },
  colour: {
    plane: '#f2f2ee', grey: '#8a9096',
    asphalt: '#4f5458', runwayMil: '#5b5f62', taxi: '#7b7f80', apron: '#b4b2aa', apronMil: '#93979a', paint: '#f5f5f0',
    pad: '#a9a69c', park: '#5f6366', ballast: '#857b70', rail: '#3b3532', yard: '#7d7f7d',
    term: ['#eeece6', '#c9cdd2', '#2b4a66'], garage: ['#c9c6bd', '#a9a8a2', '#8f8d86'], hangar: ['#dcdfe2', '#9aa3ab', '#4a5560'], milHangar: ['#9aa0a5', '#7d848a', '#4a5058'],
    boeing: ['#eeede8', '#c4c8cc', '#2a5ca8'], glass: ['#d6dde3', '#b9c0c6', '#3b5e7e'], tower: ['#e6e4de', '#d0d3d6', '#2b4a66'],
    shed: { walls: ['#c9c4b8', '#b9b4a8', '#d6d0c2', '#a9aeb2', '#c2b49a', '#9fa6ab', '#b8a48a', '#a5644c'], roofs: ['#e2e0da', '#cfd2d4', '#bfc3c6', '#d8d4ca', '#b0b5b9'], saw: ['#8f969c', '#7f878e', '#9a8f82'] },
    store: { walls: ['#d8cbb0', '#cfc6b6', '#e2dccd'], roof: '#e6e4de', signs: ['#c8312b', '#1f5fa8', '#e0a526', '#2d7a3e', '#c8312b'] },
    tanks: ['#eceae4', '#d7d9db', '#c4c7c9', '#eceae4', '#6f7478'], crate: ['#e8e6e0', '#d9d6cf', '#8a4b33', '#5b6770', '#2f5f9e', '#7a2e2a'],
    boxes: ['#2f6db3', '#c4372c', '#2e7d5b', '#e07b2a', '#d9d2c0', '#6b4a8a'],   // the containers' colours
    dark: '#2c3238', white: '#f4f4ef', red: '#c8402e',
    shadow: 0.6,                                       // what a thing in a hill's shadow keeps of its light
    beyond: 0.6,                                       // outside Washington colours are greyed this much, as the land there is
  },
  budget: { potato: 120000, normal: 200000, gaming: 320000 },   // the most triangles a frame draws of them, by tier (the flat things not counted: they are few)
  tile: { potato: 48, normal: 48, gaming: 48 },        // (km) the instances are kept in square tiles this big: a draw for each shape in each (and each switch), but a tile is thinned all at once, by its nearest point, so smaller ones hold the budget better
  far: {
    fall: 2.5,                                         // how fast they thin with distance past `keep`
    band: 0.25,                                        // a piece grows over this share of its rank's line
    px: 2.5,                                           // (CSS px) a thing smaller than this on screen is not drawn (it grows in from here to 1.6 times it)
    lift: [2.5, 5],                                    // a thing smaller on screen than the second (CSS px) is drawn bigger, up to the first times
    port: [8, 20],                                     // and so for the container ships, the waterfronts' landmarks: they stay big from far off (2026-12-02, Jacob: the ships may stay big, the cranes shrink as the buildings do)
    ease: 0.35,                                        // (s) how quickly the share kept follows the camera
  },
  move: { taxi: 0.06, roll: 0.42, fly: 0.5, climb: 3, away: 9, gate: 25 },   // the planes that come and go: taxiing (km a second), at take-off and landing, in the air; how high they climb (map units) and how far out they go and come from (km); how long they wait at the gate (s)
  grow: { time: 0.9, stagger: 1, sink: 0.12 },         // (s) how long a switch takes to grow them in or sink them; how much each piece is staggered; how far a growing piece starts under the ground (map units)
};

const GROUPS = ['airports', 'industry'];
const HEROES = ['tower', 'hangar', 'plane', 'crane', 'ship'];   // (the shapes there are few of: drawn all together)
const fract = (v) => v - Math.floor(v);
const KINDS = ['shed', 'saw', 'hangar', 'tower', 'tank', 'crane', 'boxes', 'plane', 'ship', 'pad'];
const STRIDE = 20;                                     // a piece's numbers: x, y, z, yaw, size x, y, z, rank, beyond, seed, shade, wall r g b, roof r g b, band r g b

// a whole-number spot and a seed scrambled into 0..1 (the same on every machine)
const hash = (a, b, s) => {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul((s + WORKS.seed) | 0, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const pick = (list, u) => list[Math.min(list.length - 1, Math.floor(u * list.length))];
const rad = (degrees) => (degrees * Math.PI) / 180;

// ── THE SHAPES, flat-shaded, each corner with aPart: what it is part of and its tone (darker low down). Parts: 0 walls,
// 1 roof, 2 band (the instance's three colours), 3 dark, 4 white, 5 red (fixed), 10 and up a container (its colour by
// the instance's seed). Each is a unit standing on y = 0: a footprint 1 by 1 round its middle (x its length, +z its
// front), 1 high; a plane and a ship 1 long, nose toward +x
function shape(build, low = 0.75) {
  const pos = [], nor = [], part = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p, q, r, kind) => {
    a.subVectors(q, p); b.subVectors(r, p); n.crossVectors(a, b);
    if (n.lengthSq() < 1e-14) return;
    n.normalize();
    for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); part.push(kind, lerp(low, 1, smooth(0, 0.4, v.y))); }
  };
  const quad = (p, q, r, s, kind) => { tri(p, q, r, kind); tri(p, r, s, kind); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const box = (x0, x1, y0, y1, z0, z1, wall, top = wall) => {
    const ring = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    for (let m = 0; m < 4; m++) { const [p, q] = [ring[m], ring[(m + 1) % 4]]; quad(V(p[0], y0, p[1]), V(q[0], y0, q[1]), V(q[0], y1, q[1]), V(p[0], y1, p[1]), wall); }
    if (top != null) quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), top);
  };
  // a solid turned round an axis through (0, yc, 0): its outline as [along, radius, part of the band after it]; axis 'y' or 'x'
  const lathe = (outline, sides, axis = 'y', yc = 0) => {
    const ring = (u, r, s) => { const t = (s / sides) * Math.PI * 2, c = Math.cos(t) * r, d = Math.sin(t) * r; return axis === 'y' ? V(c, u, -d) : V(u, yc + c, d); };
    for (let m = 0; m + 1 < outline.length; m++) {
      const [u0, r0, kind] = outline[m], [u1, r1] = outline[m + 1];
      for (let s = 0; s < sides; s++) quad(ring(u0, r0, s), ring(u0, r0, s + 1), ring(u1, r1, s + 1), ring(u1, r1, s), kind);
    }
  };
  // a solid drawn out along z from z0 to z1: its outline in (x, y), convex, counter-clockwise seen from +z, and its ends
  const prism = (z0, z1, outline, kind, ends) => {
    const k = outline.length;
    for (let i = 0; i < k; i++) { const [xa, ya] = outline[i], [xb, yb] = outline[(i + 1) % k]; quad(V(xa, ya, z1), V(xa, ya, z0), V(xb, yb, z0), V(xb, yb, z1), kind); }
    for (let i = 1; i + 1 < k; i++) {
      tri(V(outline[0][0], outline[0][1], z1), V(outline[i][0], outline[i][1], z1), V(outline[i + 1][0], outline[i + 1][1], z1), ends);
      tri(V(outline[0][0], outline[0][1], z0), V(outline[i + 1][0], outline[i + 1][1], z0), V(outline[i][0], outline[i][1], z0), ends);
    }
  };
  build({ tri, quad, box, lathe, prism, V });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  return g;
}
const SHAPES = {
  // a shed: its walls, its roof, a band across the top of its front (a store's sign, a terminal's glass, a factory's
  // murals) and dark doors under it
  shed: () => shape(({ box, quad, V }) => {
    box(-0.5, 0.5, -0.7, 1, -0.5, 0.5, 0, 1);         // (its walls carried down below 0: its footing, into a slope)
    const f = 0.512;
    quad(V(-0.47, 0.55, f), V(0.47, 0.55, f), V(0.47, 0.86, f), V(-0.47, 0.86, f), 2);
    quad(V(-0.44, 0, f), V(0.44, 0, f), V(0.44, 0.4, f), V(-0.44, 0.4, f), 3);   // (its doors: a dark band along the front)
  }),
  // a factory under a sawtooth roof: the steep faces glazed, toward -x
  saw: () => shape(({ box, tri, quad, V }) => {
    const w = 0.62, n = 4;
    box(-0.5, 0.5, -0.7, w, -0.5, 0.5, 0, null);
    for (let k = 0; k < n; k++) {
      const xa = -0.5 + k / n, xb = xa + 1 / n;
      quad(V(xa, w, 0.5), V(xa, w, -0.5), V(xa, 1, -0.5), V(xa, 1, 0.5), 3);
      quad(V(xa, 1, 0.5), V(xa, 1, -0.5), V(xb, w, -0.5), V(xb, w, 0.5), 1);
      tri(V(xa, w, 0.5), V(xb, w, 0.5), V(xa, 1, 0.5), 0); tri(V(xb, w, -0.5), V(xa, w, -0.5), V(xa, 1, -0.5), 0);
    }
  }),
  // a hangar: an arched roof over low walls, its door across the front
  hangar: () => shape(({ prism, quad, V }) => {
    prism(-0.5, 0.5, [[0.5, 0], [0.5, 0.45], [0.34, 0.8], [0, 1], [-0.34, 0.8], [-0.5, 0.45], [-0.5, 0]], 1, 0);
    quad(V(-0.42, 0, 0.51), V(0.42, 0, 0.51), V(0.42, 0.62, 0.51), V(-0.42, 0.62, 0.51), 2);
  }),
  // a control tower: its shaft, the glass cab, its roof and mast (1 high, its cab 1 across)
  tower: () => shape(({ lathe }) => lathe([[0, 0.16, 0], [0.76, 0.13, 0], [0.8, 0.36, 0], [0.82, 0.36, 2], [0.92, 0.42, 1], [0.94, 0.03, 4], [1, 0.0, 4]], 8)),
  // a tank: its wall, a band near the top, its roof (and, thin and tall, a stack with a red band)
  tank: () => shape(({ lathe }) => lathe([[0, 0.5, 0], [0.82, 0.5, 2], [0.95, 0.5, 1], [1, 0.36, 1], [1.02, 0, 1]], 10), 0.85),
  // a ship-to-shore container crane: four legs over the quay (z from -0.5 to 0.5: the water at +z), the portal beams,
  // the boom out over the water to z = 2 and back to -1, the A-frame over it, the machinery house (1 high to the boom)
  crane: () => shape(({ box, quad, tri, V }) => {
    for (const x of [-0.42, 0.42]) for (const z of [-0.45, 0.45]) box(x - 0.04, x + 0.04, 0, 0.88, z - 0.04, z + 0.04, 0);
    for (const z of [-0.45, 0.45]) box(-0.46, 0.46, 0.8, 0.9, z - 0.05, z + 0.05, 0);
    for (const x of [-0.42, 0.42]) box(x - 0.04, x + 0.04, 0.3, 0.36, -0.45, 0.45, 0);
    box(-0.09, 0.09, 0.9, 1, -1.0, 2.0, 0);
    box(-0.12, 0.12, 1.0, 1.12, -0.95, -0.35, 4);
    for (const s of [-1, 1]) { const x = s * 0.07; tri(V(x, 1, -0.4), V(x, 1, 0.55), V(x, 1.55, 0.05), 0); tri(V(x, 1, 0.55), V(x, 1, -0.4), V(x, 1.55, 0.05), 0); }
    quad(V(-0.02, 1.55, 0.05), V(0.02, 1.55, 0.05), V(0.02, 1.0, 1.95), V(-0.02, 1.0, 1.95), 0);
  }),
  // a row of container stacks: three, each its own colour, one to three high (their bottoms, and the ends hidden
  // between them, left out)
  boxes: () => shape(({ quad, V }) => {
    const hs = [1, 0.66, 0.33];
    for (let k = 0; k < 3; k++) {
      const x0 = -0.5 + k / 3 + 0.01, x1 = x0 + 1 / 3 - 0.02, h = hs[k], c = 10 + k;
      quad(V(x0, 0, 0.5), V(x1, 0, 0.5), V(x1, h, 0.5), V(x0, h, 0.5), c); quad(V(x1, 0, -0.5), V(x0, 0, -0.5), V(x0, h, -0.5), V(x1, h, -0.5), c);
      quad(V(x0, h, 0.5), V(x1, h, 0.5), V(x1, h, -0.5), V(x0, h, -0.5), c);
      if (k === 0 || hs[k - 1] < h) quad(V(x0, 0, -0.5), V(x0, 0, 0.5), V(x0, h, 0.5), V(x0, h, -0.5), c);
      if (k === 2 || hs[k + 1] < h) quad(V(x1, 0, 0.5), V(x1, 0, -0.5), V(x1, h, -0.5), V(x1, h, 0.5), c);
    }
  }, 0.85),
  // a car park's (or a yard's) slab, its top at y = 0, with the bays' lines across it (and, of one colour, a truck's
  // trailer or a rail car)
  pad: () => shape(({ box, quad, V }) => {
    box(-0.5, 0.5, -1, 0, -0.5, 0.5, 0, 1);
    for (let k = 0; k < 6; k++) { const x = -0.4 + k * 0.16; quad(V(x - 0.006, 0.08, 0.4), V(x + 0.006, 0.08, 0.4), V(x + 0.006, 0.08, -0.4), V(x - 0.006, 0.08, -0.4), 2); }
  }, 1),
  // a jet: a round fuselage, swept wings, two engines, the tail fin in its livery (1 long: span 0.92, 0.32 high)
  plane: () => shape(({ lathe, quad, tri, box, V }) => {
    const y = 0.1;
    lathe([[-0.5, 0.012, 0], [-0.4, 0.048, 0], [-0.28, 0.056, 0], [0.34, 0.056, 0], [0.44, 0.042, 0], [0.5, 0.012, 0]], 6, 'x', y);
    for (const s of [-1, 1]) {
      quad(V(0.13, y - 0.02, 0), V(-0.08, y - 0.02, 0), V(-0.22, y + 0.01, 0.46 * s), V(-0.15, y + 0.01, 0.46 * s), 0);
      quad(V(-0.4, y + 0.02, 0), V(-0.5, y + 0.02, 0), V(-0.52, y + 0.03, 0.17 * s), V(-0.46, y + 0.03, 0.17 * s), 0);
      box(-0.02, 0.12, y - 0.075, y - 0.025, 0.17 * s - 0.028, 0.17 * s + 0.028, 2);
    }
    quad(V(-0.3, y + 0.04, 0), V(-0.47, y + 0.04, 0), V(-0.5, 0.32, 0), V(-0.43, 0.32, 0), 1);
    tri(V(0.4, y + 0.035, 0.03), V(0.44, y + 0.022, 0.028), V(0.42, y + 0.03, 0.04), 3);
  }),
  // a container ship: its hull (the band's colour) pointed at the bow (+x), the white bridge aft, rows of containers
  ship: () => shape(({ box, quad, V }) => {
    const hull = [[0.5, 0], [0.42, 0.5], [-0.48, 0.5], [-0.5, 0.42], [-0.5, -0.42], [-0.48, -0.5], [0.42, -0.5]];
    for (let m = 0; m < hull.length; m++) { const [ax, az] = hull[m], [bx, bz] = hull[(m + 1) % hull.length]; quad(V(bx, 0, bz), V(ax, 0, az), V(ax, 0.06, az), V(bx, 0.06, bz), 2); }
    for (let m = 1; m + 1 < hull.length; m++) quad(V(hull[0][0], 0.06, hull[0][1]), V(hull[m + 1][0], 0.06, hull[m + 1][1]), V(hull[m][0], 0.06, hull[m][1]), V(hull[0][0], 0.06, hull[0][1]), 1);
    box(-0.44, -0.36, 0.06, 0.2, -0.42, 0.42, 4, 4);
    for (let k = 0; k < 9; k++) { const x0 = -0.33 + k * 0.078, h = 0.1 + 0.04 * ((k * 7) % 3); box(x0, x0 + 0.07, 0.06, 0.06 + h * 0.5, -0.42, 0.0, 10 + (k % 6)); box(x0, x0 + 0.07, 0.06, 0.06 + h * 0.4, 0.0, 0.42, 10 + ((k + 3) % 6)); }
  }, 0.95),
};
const trisOf = (g) => g.attributes.position.count / 3;

// THE SHADER'S PART: each piece's size from its distance (thinned, lifted when small, gone when tiny), its growth when
// switched on, off or cut, its rise out of the ground; its colour by part; outside Washington greyed
const WK_VERT = /* glsl */`
  attribute vec2 aPart;                                // part, tone
  attribute vec3 aWall, aRoof, aBand;
  attribute vec4 aInfo;                                // rank, beyond Washington (0/1), its own seed, shade
  uniform vec4 uWkKeep;                                // keep (km), fall, CSS px a map unit makes at 1 km, least px
  uniform vec3 uWkLift;                                // the most it is lifted, the px it is lifted toward, the band it grows over
  uniform vec4 uWkGrow;                                // the industry shown 0..1, cut 0..1, stagger, sink (map units)
  uniform float uWkAir;                                // the airports shown 0..1 (an airport's piece has 2 added to its seed)
  uniform vec3 uWkDark, uWkWhite, uWkRed;
  uniform vec3 uWkBox[6];
  varying vec3 vWkCol;
  varying float vWkOut;
`;
const WK_MAIN = /* glsl */`
  #include <begin_vertex>
  {
    vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float d = max(distance(cameraPosition, base), 1e-3);
    float kept = min(1.0, pow(uWkKeep.x / d, uWkKeep.y));
    float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz), sz = length(instanceMatrix[2].xyz);
    float px = max(max(sx, sy), sz) * uWkKeep.z / d, lift = clamp(uWkLift.y / max(px, 1e-4), 1.0, uWkLift.x);
    float g = clamp((kept - aInfo.x) / (uWkLift.z * kept + 1e-4), 0.0, 1.0) * smoothstep(uWkKeep.w, 1.6 * uWkKeep.w, px * lift);
    float seed = fract(aInfo.z), st = uWkGrow.z, own = seed * st;
    g *= clamp(mix(uWkGrow.x, uWkAir, step(1.5, aInfo.z)) * (1.0 + st) - own, 0.0, 1.0);
    g *= 1.0 - aInfo.y * clamp(uWkGrow.y * (1.0 + st) - own, 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g);
    vec3 c = aWall;
    if (aPart.x > 9.5) c = uWkBox[int(mod(aPart.x - 10.0 + floor(seed * 6.0), 6.0))];
    else if (aPart.x > 4.5) c = uWkRed;
    else if (aPart.x > 3.5) c = uWkWhite;
    else if (aPart.x > 2.5) c = uWkDark;
    else if (aPart.x > 1.5) c = aBand;
    else if (aPart.x > 0.5) c = aRoof;
    vWkCol = c * aPart.y * aInfo.w;
    vWkOut = aInfo.y;
    transformed *= g * lift;
    transformed.y -= (1.0 - g) * uWkGrow.w / max(sy, 1e-3);
  }
`;
const WK_FRAG = /* glsl */`
  uniform float uWkGrey;
  varying vec3 vWkCol;
  varying float vWkOut;
`;
const WK_COLOUR = /* glsl */`
  #include <color_fragment>
  diffuseColor.rgb *= vWkCol;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), vWkOut * uWkGrey);
`;
// the flat things: sunk out of sight and back
const FLAT_VERT = /* glsl */`
  attribute vec2 aFlat;                                // beyond Washington (0/1), its own seed
  uniform vec4 uWkGrow;
`;
const FLAT_MAIN = /* glsl */`
  #include <begin_vertex>
  {
    float st = uWkGrow.z, own = aFlat.y * st;
    float g = clamp(uWkGrow.x * (1.0 + st) - own, 0.0, 1.0);
    g *= 1.0 - aFlat.x * clamp(uWkGrow.y * (1.0 + st) - own, 0.0, 1.0);
    transformed.y -= (1.0 - g * g * (3.0 - 2.0 * g)) * uWkGrow.w;
  }
`;

export function makeWorks(app) {
  const { scene, camera, tier, data, water, land, mesh } = app, W = WORKS, C = W.colour, I = W.industry;
  const budget = W.budget[tier] || W.budget.normal, TILE = W.tile[tier] || W.tile.normal;
  const geos = Object.fromEntries(KINDS.map((k) => [k, SHAPES[k]()])), tris = Object.fromEntries(KINDS.map((k) => [k, trisOf(geos[k])]));
  const group = new THREE.Group(); group.name = 'works'; scene.add(group);
  const on = { airports: true, industry: true };
  const works = { group, on, cut: false, marks: [], time: 0, placed: {}, tris: 0, ms: 0, odd: [], setOn, setCut, at: markAt };
  const odd = (what, text) => works.odd.push({ what, text });
  const pxUnit = () => innerHeight / (2 * Math.tan(rad(camera.fov / 2)));

  // ── the materials: one for each switch (so each grows and goes by itself), for the pieces and for the flat things ──
  const P = (h) => ink(h);
  const shownOf = { airports: 0, industry: 0 };
  const uni = {
    uWkKeep: { value: new THREE.Vector4(1e6, W.far.fall, 1000, W.far.px) }, uWkLift: { value: new THREE.Vector3(W.far.lift[0], W.far.lift[1], W.far.band) },
    uWkGrow: { value: new THREE.Vector4(0, 0, W.grow.stagger, W.grow.sink) }, uWkAir: { value: 0 }, uWkGrey: { value: C.beyond },
    uWkDark: { value: P(C.dark) }, uWkWhite: { value: P(C.white) }, uWkRed: { value: P(C.red) }, uWkBox: { value: C.boxes.map(P) },
  };
  // (the flat things: each switch's own growth)
  const flatGrow = Object.fromEntries(GROUPS.map((g) => [g, { value: new THREE.Vector4(0, 0, W.grow.stagger, W.grow.sink) }]));
  const pieceMat = {}, flatMat = {};
  const pieceMaterial = (u) => {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = WK_VERT + sh.vertexShader.replace('#include <begin_vertex>', WK_MAIN);
      sh.fragmentShader = WK_FRAG + sh.fragmentShader.replace('#include <color_fragment>', WK_COLOUR);
    };
    m.customProgramCacheKey = () => 'wa-works';
    return m;
  };
  // (one material for both switches' pieces: an airport's knows it by its seed; and the cranes and the ships, lifted
  // further from far off so the waterfronts read from the Sound, their own)
  pieceMat.all = pieceMaterial(uni);
  pieceMat.ports = pieceMaterial({ ...uni, uWkLift: { value: new THREE.Vector3(W.far.port[0], W.far.port[1], W.far.band) } });
  for (const gname of GROUPS) {
    flatMat[gname] = [1, 2].map((layer) => {
      const f = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -4 * layer });
      f.onBeforeCompile = (sh) => {
        sh.uniforms.uWkGrow = flatGrow[gname];
        sh.vertexShader = FLAT_VERT + sh.vertexShader.replace('#include <begin_vertex>', FLAT_MAIN);
      };
      f.customProgramCacheKey = () => 'wa-works-flat';
      return f;
    });
  }

  // ── what the land says at a place ──
  const cellOf = (x, z) => clamp(Math.round((z - Z0) / G.cell - 0.5), 0, G.h - 1) * G.w + clamp(Math.round((x - X0) / G.cell - 0.5), 0, G.w - 1);
  const beyondAt = (x, z) => (at(land.inWA, G, x, z) < 0.5 ? 1 : 0);
  const shadeAt = (x, z) => lerp(C.shadow, 1, land.shade[cellOf(x, z)]);
  const wet = (x, z) => water.sdfAt(x, z) < 0.02;
  const lowest = (x, z, hx, hz) => Math.min(mesh.heightAt(x - hx, z - hz), mesh.heightAt(x + hx, z - hz), mesh.heightAt(x - hx, z + hz), mesh.heightAt(x + hx, z + hz), mesh.heightAt(x, z)) - 0.006;

  // ── the airports' frames: a place [u, v] (km) in an airport's frame, on the map ──
  const fields = W.airports.map((a) => {
    const [sx, sz] = a.shift || [0, 0];
    const rw = a.runways.map(([lo0, la0, lo1, la1, w]) => {
      const [x0, z0] = toMap(lo0 + sx, la0 + sz), [x1, z1] = toMap(lo1 + sx, la1 + sz), L = far(x1 - x0, z1 - z0);
      return { x0, z0, x1, z1, L, w: w || W.runway, ux: (x1 - x0) / L, uz: (z1 - z0) / L, mx: (x0 + x1) / 2, mz: (z0 + z1) / 2 };
    });
    const m = rw[0], ux = m.ux, uz = m.uz, vx = -uz, vz = ux;
    const toW = (u, v) => [m.mx + ux * u + vx * v, m.mz + uz * u + vz * v];
    const toUV = (x, z) => { const dx = x - m.mx, dz = z - m.mz; return [dx * ux + dz * uz, dx * vx + dz * vz]; };
    const yawOf = (deg) => { const a = rad(deg), dx = ux * Math.cos(a) + vx * Math.sin(a), dz = uz * Math.cos(a) + vz * Math.sin(a); return Math.atan2(-dz, dx); };
    return { a, rw, ux, uz, vx, vz, toW, toUV, yawOf };
  });
  const byCode = Object.fromEntries(fields.map((p) => [p.a.iata, p]));

  // THE AIRPORTS' GROUND, kept clear of houses and industry: every runway, taxiway, apron and building, as rectangles
  // [middle x, z, along x, z, half length, half width], filed by the half-km cell they touch
  const clear = [], clearBy = new Map();
  const keepRect = (cx, cz, ax, az, hl, hw) => {
    const r = [cx, cz, ax, az, hl, hw], reach = Math.hypot(hl, hw);
    clear.push(r);
    for (let z = cz - reach; z <= cz + reach + G.cell; z += G.cell) for (let x = cx - reach; x <= cx + reach + G.cell; x += G.cell) {
      const k = cellOf(x, z); if (!clearBy.has(k)) clearBy.set(k, []); const l = clearBy.get(k); if (!l.includes(r)) l.push(r);
    }
  };
  const inRect = (r, x, z) => { const dx = x - r[0], dz = z - r[1], s = dx * r[2] + dz * r[3], t = -dx * r[3] + dz * r[2]; return Math.abs(s) <= r[4] && Math.abs(t) <= r[5]; };
  const kept = (x, z) => { const l = clearBy.get(cellOf(x, z)); return (!!l && l.some((r) => inRect(r, x, z))) || (!!app.stadiums && app.stadiums.rects.some((r) => (x - r.x) ** 2 + (z - r.z) ** 2 < r.r * r.r)); };   // (the stadiums' ground too: stadiums.js, made before this)
  const pad = 0.08;
  for (const p of fields) {
    for (const r of p.rw) keepRect(r.mx, r.mz, r.ux, r.uz, r.L / 2 + pad, r.w / 2 + pad);
    for (const t of p.a.taxi) for (let k = 0; k + 1 < t.length; k++) {
      const [x0, z0] = p.toW(...t[k]), [x1, z1] = p.toW(...t[k + 1]), L = far(x1 - x0, z1 - z0) || 1;
      keepRect((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / L, (z1 - z0) / L, L / 2 + pad, W.taxi / 2 + pad);
    }
    for (const [u0, u1, v0, v1] of p.a.aprons) { const [cx, cz] = p.toW((u0 + u1) / 2, (v0 + v1) / 2); keepRect(cx, cz, p.ux, p.uz, (u1 - u0) / 2 + pad, (v1 - v0) / 2 + pad); }
    for (const b of p.a.build) { const [cx, cz] = p.toW(b[1], b[2]); keepRect(cx, cz, p.ux, p.uz, Math.max(b[3], 0.1) / 2 + pad, Math.max(b[4], 0.1) / 2 + pad); }
    // (and its ground for the card: everything of it, in its own frame, and a little round)
    const us = [], vs = [];
    for (const r of p.rw) for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z1]]) { const [u, v] = p.toUV(x, z); us.push(u); vs.push(v); }
    for (const [u0, u1, v0, v1] of p.a.aprons) { us.push(u0, u1); vs.push(v0, v1); }
    for (const b of p.a.build) { us.push(b[1] - b[3] / 2, b[1] + b[3] / 2); vs.push(b[2] - b[4] / 2, b[2] + b[4] / 2); }
    p.box = [Math.min(...us) - 0.15, Math.max(...us) + 0.15, Math.min(...vs) - 0.15, Math.max(...vs) + 0.15];
  }

  // THE MARKS, for the card: the airports (their middle), the plants, the ports and the refineries, each with its ground
  const ground = [];                                   // [mark, test(x, z)]
  for (const p of fields) {
    const a = p.a, [x, z] = p.toW(0, 0), mark = { what: 'airport', it: { name: a.name, iata: a.iata, serves: a.serves, note: a.note, kind: a.military ? 'Military airfield' : 'Airport' }, x, y: 0.3, z, on: true, group: 'airports' };
    works.marks.push(mark);
    ground.push([mark, (px, pz) => { const [u, v] = p.toUV(px, pz), b = p.box; return u > b[0] && u < b[1] && v > b[2] && v < b[3]; }]);
  }
  for (const pl of W.plants) {
    const p = byCode[pl.airport]; if (!p) continue;
    const [x, z] = p.toW(...pl.at), mark = { what: 'works', it: { name: pl.name, kind: 'Aircraft factory', note: pl.note }, x, y: 0.3, z, on: true, group: 'industry' };
    works.marks.push(mark);
    ground.unshift([mark, (px, pz) => { const [u, v] = p.toUV(px, pz); return Math.abs(u - pl.at[0]) < pl.size[0] / 2 && Math.abs(v - pl.at[1]) < pl.size[1] / 2; }]);
  }
  for (const pt of W.ports) {
    const [x, z] = toMap(...pt.at), mark = { what: 'works', it: { name: pt.name, kind: 'Port', note: pt.note }, x, y: 0.3, z, on: true, group: 'industry' };
    works.marks.push(mark);
    ground.push([mark, (px, pz) => far(px - x, pz - z) < pt.r]);
  }
  for (const rf of W.refineries) {
    const [x, z] = toMap(...rf.at), mark = { what: 'works', it: { name: rf.name, kind: 'Oil refinery', note: rf.note }, x, y: 0.2, z, on: true, group: 'industry' };
    works.marks.push(mark);
    ground.unshift([mark, (px, pz) => far(px - x, pz - z) < rf.r]);
  }
  function markAt(x, z) {
    for (const [m, test] of ground) if (m.on && test(x, z)) return m;
    return null;
  }

  // ── placing ──
  let lists = null, flats = null, counts = null;
  // a piece put down: its kind, its switch, where, which way (radians: its +x turned to it), its size, its rank, its
  // colours. The few (HEROES) are kept in one list each for the whole map, the many in square tiles
  const put = (gname, kind, x, y, z, yaw, sx, sy, sz, rank, seed, wall, roof = wall, band = roof) => {
    const out = beyondAt(x, z), sh = shadeAt(x, z), hero = HEROES.includes(kind);
    const tx = hero ? 0 : clamp(Math.floor((x - X0) / TILE), 0, 1e4), tz = hero ? 0 : clamp(Math.floor((z - Z0) / TILE), 0, 1e4), id = `${tz}|${tx}|${kind}`;
    if (!lists.has(id)) lists.set(id, { kind, list: [] });
    lists.get(id).list.push([x, y, z, yaw, sx, sy, sz, rank, out, fract(seed) + (gname === 'airports' ? 2 : 0), sh, wall.r, wall.g, wall.b, roof.r, roof.g, roof.b, band.r, band.g, band.b]);
    counts[kind] = (counts[kind] || 0) + 1;
  };
  // THE FLAT THINGS: an oriented rectangle draped on the ground in squares (middle, along, half length and width, its
  // colour, its layer (0 under, 1 the paint on top), how far up it lies; `clip`: its squares on water left out)
  const flatSeed = { v: 0 };
  const patch = (gname, layer, cx, cz, ax, az, hl, hw, colour, lift, clip = true) => {
    const F = flats[gname][layer], nu = Math.max(1, Math.ceil((2 * hl) / W.step)), nv = Math.max(1, Math.ceil((2 * hw) / W.step)), seed = flatSeed.v;
    const nx = -az, nz = ax, c = ink(colour);
    const at2 = (a, b) => { const s = -hl + (2 * hl * a) / nu, t = -hw + (2 * hw * b) / nv; return [cx + ax * s + nx * t, cz + az * s + nz * t]; };
    let wetCount = 0;
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
      const q = [at2(a, b), at2(a + 1, b), at2(a + 1, b + 1), at2(a, b + 1)];
      if (q.some(([x, z]) => wet(x, z))) { wetCount++; if (clip) continue; }
      // (wound so its face is up)
      const order = (ax * nz - az * nx) > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const i of order) {
        const [x, z] = q[i], s = shadeAt(x, z);
        F.pos.push(x, mesh.heightAt(x, z) + lift, z); F.col.push(c.r * s, c.g * s, c.b * s); F.info.push(beyondAt(x, z), seed);
      }
    }
    return wetCount;
  };
  // a strip along a line [[x, z], ...]
  const strip = (gname, layer, pts, width, colour, lift, clip = true) => {
    let wetCount = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], L = far(x1 - x0, z1 - z0); if (L < 1e-6) continue;
      wetCount += patch(gname, layer, (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / L, (z1 - z0) / L, L / 2 + (layer ? 0 : width / 2), width / 2, colour, lift, clip);
    }
    return wetCount;
  };

  // THE AIRPORTS
  const movers = [];
  function placeAirports() {
    const LF = W.lift;
    for (const [ai, p] of fields.entries()) {
      const a = p.a, mil = !!a.military;
      flatSeed.v = hash(ai, 1, 300);
      // aprons, taxiways and runways, and the paint on the runways
      for (const [u0, u1, v0, v1] of a.aprons) { const [cx, cz] = p.toW((u0 + u1) / 2, (v0 + v1) / 2);
        for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1], [(u0 + u1) / 2, (v0 + v1) / 2]]) { const [qx, qz] = p.toW(u, v); if (at(land.road.d, G, qx, qz) < 0.08) odd('road', `${a.iata}: an apron runs over a highway (at u ${u}, v ${v})`); } patch('airports', 0, cx, cz, p.ux, p.uz, (u1 - u0) / 2, (v1 - v0) / 2, mil ? C.apronMil : C.apron, LF.ground); }
      for (const t of a.taxi) strip('airports', 0, t.map(([u, v]) => p.toW(u, v)), W.taxi, C.taxi, LF.ground + 0.002);
      for (const [ri, r] of p.rw.entries()) {
        const wetCount = patch('airports', 0, r.mx, r.mz, r.ux, r.uz, r.L / 2, r.w / 2, mil ? C.runwayMil : C.asphalt, LF.runway, false);
        if (wetCount) odd('runway', `${a.iata} runway ${ri + 1}: ${wetCount} of its squares are on water`);
        // its centre line, dashed, and the bars across each end
        const dash = 0.07, gap = 0.06, wl = Math.max(0.006, r.w * 0.09);
        for (let s = -r.L / 2 + 0.3; s + dash < r.L / 2 - 0.3; s += dash + gap) patch('airports', 1, r.mx + r.ux * (s + dash / 2), r.mz + r.uz * (s + dash / 2), r.ux, r.uz, dash / 2, wl / 2, C.paint, LF.marks);
        for (const e of [-1, 1]) for (let k = 0; k < 6; k++) {
          const t = (k < 3 ? -1 : 1) * (0.12 + 0.13 * (k % 3)) * r.w, s = e * (r.L / 2 - 0.05);
          patch('airports', 1, r.mx + r.ux * s - r.uz * t, r.mz + r.uz * s + r.ux * t, r.ux, r.uz, 0.035, r.w * 0.045, C.paint, LF.marks);
        }
        // and the slope along it, which should be small
        const hs = [-0.5, -0.25, 0, 0.25, 0.5].map((f) => mesh.heightAt(r.mx + r.ux * f * r.L, r.mz + r.uz * f * r.L));
        const rise = Math.max(...hs) - Math.min(...hs);
        if (rise > 0.25) odd('runway', `${a.iata} runway ${ri + 1}: its ground rises ${rise.toFixed(2)} along it`);
      }
      // the buildings
      for (const [bi, b] of a.build.entries()) {
        const [kind, u, v, du, dv, h, front, palette, isWorks] = b, gname = isWorks ? 'industry' : 'airports', [x, z] = p.toW(u, v), s = hash(ai, bi, 310);
        const pal = palette ? C[palette] : kind === 'term' ? C.term : kind === 'garage' ? C.garage : kind === 'hangar' ? (mil ? C.milHangar : C.hangar) : kind === 'tower' ? C.tower : C.hangar;
        const [cw, cr, cb] = pal.map(P);
        if (at(land.road.d, G, x, z) < 0.1) odd('road', `${a.iata}: a ${kind} stands on a highway (u ${u}, v ${v})`);
        if (kind === 'tower') { const w = h * 0.3; put(gname, 'tower', x, lowest(x, z, w / 2, w / 2), z, 0, w, h, w, 0, s, cw, cr, cb); continue; }
        // (the shape's +z is its front: turned to face the way given, its length along the other way)
        const face = { 'u+': 0, 'v+': 90, 'u-': 180, 'v-': -90 }[front] || 0, alongU = front === 'v+' || front === 'v-';
        const len = alongU ? du : dv, dep = alongU ? dv : du, yaw = p.yawOf(face - 90);
        put(gname, kind === 'hangar' ? 'hangar' : 'shed', x, lowest(x, z, du / 2, dv / 2), z, yaw, len, h, dep, 0, s, cw, cr, cb);
      }
      // the parked planes
      let n = 0;
      for (const [kind, u0, v0, du, dv, count, face, livery] of a.planes) for (let k = 0; k < count; k++, n++) {
        const u = u0 + du * k, v = v0 + dv * k, [x, z] = p.toW(u, v), L = W.plane[kind], tail = pick(W.liveries[livery] || W.liveries.mix, hash(ai, n, 320));
        if (wet(x, z)) { odd('plane', `${a.iata}: a parked plane is on water`); continue; }
        const body = mil ? P(C.grey) : P(C.plane);
        put('airports', 'plane', x, mesh.heightAt(x, z) + LF.ground, z, p.yawOf(face), L, L, L, 0, hash(ai, n, 321), body, P(tail[0]), P(tail[1]));
      }
      // the planes that come and go
      for (const mv of a.movers || []) movers.push(makeMover(p, ai, mv));
    }
  }

  // A PLANE THAT COMES AND GOES: from its gate pushed back, taxied out to the runway's end, its roll, its climb out until
  // it is gone; then in from far off, its landing, taxied back to the gate. Worked out once as samples every quarter
  // of a second (where, which way its nose points, how high, how big), read each frame
  function makeMover(p, ai, [gu, gv, ri, tv, dir, start]) {
    const M = W.move, r = p.rw[ri], ru = p.toUV(r.mx, r.mz), hl = r.L / 2, along = (s) => [ru[0] + s * dir, ru[1]];
    const keys = [];                                   // [u, v, h, size, seconds, how (0 steady, 1 speeding up, 2 slowing), backwards]
    const go = (u, v, h, g, speed, how = 0, back = 0) => { const l = keys[keys.length - 1], d = l ? Math.hypot(u - l[0], v - l[1], (h - l[2]) * 2) : 0; keys.push([u, v, h, g, l ? (speed ? d / speed * (how ? 2 : 1) : 0) : 0, how, back]); };
    const wait = (s) => { const l = keys[keys.length - 1]; keys.push([l[0], l[1], l[2], l[3], s, 0, 0]); };
    const [su, sv] = along(-hl + 0.12), [eu, ev] = along(hl - 0.3), [fu, fv] = along(-hl - M.away), [lu, lv] = along(-hl + 0.4), [xu] = along(hl * 0.55);
    go(gu, gv, 0, 1, 0); wait(M.gate);
    go(gu, gv + (tv - gv) * 0.5, 0, 1, M.taxi * 0.4, 0, 1);
    go(gu, tv, 0, 1, M.taxi); go(su, tv, 0, 1, M.taxi); go(su, sv, 0, 1, M.taxi); wait(5);
    go(eu, ev, 0, 1, M.roll, 1);
    const [cu] = along(hl + 1.5), [ou] = along(hl + M.away);
    go(cu, sv, M.climb * 0.25, 1, M.fly); go(ou, sv, M.climb, 0, M.fly);
    keys.push([fu, fv, M.climb, 0, 20, 0, 0]);          // (out of sight: round to the far end of the approach)
    const [au] = along(-hl - M.away * 0.6);
    go(au, sv, M.climb * 0.6, 1, M.fly); go(lu, lv, 0, 1, M.fly);
    go(xu, lv, 0, 1, M.roll, 2); go(xu + dir * 0.15, tv, 0, 1, M.taxi); go(gu, tv, 0, 1, M.taxi); go(gu, gv, 0, 1, M.taxi * 0.5);
    const total = keys.reduce((s, k) => s + k[4], 0), DT = 0.25, n = Math.ceil(total / DT), out = [];
    // (the ground under the runway, and its ends: a plane in the air is held over it)
    const rwY = (x, z) => { const s = clamp((x - r.mx) * r.ux + (z - r.mz) * r.uz, -hl, hl); return mesh.heightAt(r.mx + r.ux * s, r.mz + r.uz * s); };
    let k = 1, t0 = 0;
    for (let i = 0; i <= n; i++) {
      const t = Math.min(i * DT, total);
      while (k < keys.length - 1 && t > t0 + keys[k][4]) { t0 += keys[k][4]; k++; }
      const A = keys[k - 1], B = keys[k], T = B[4] > 0 ? clamp((t - t0) / B[4], 0, 1) : 1, e = B[5] === 1 ? T * T : B[5] === 2 ? 1 - (1 - T) * (1 - T) : T;
      const u = lerp(A[0], B[0], e), v = lerp(A[1], B[1], e), h = lerp(A[2], B[2], e), g = lerp(A[3], B[3], e), [x, z] = p.toW(u, v);
      const y = h > 0 ? Math.max(rwY(x, z) + h, mesh.heightAt(x, z) + 0.3 * Math.min(1, h * 4)) : mesh.heightAt(x, z) + W.lift.runway;
      out.push({ x, z, y, g, back: B[6] });
    }
    // which way its nose points: the way it goes (backwards while pushed), held while it stands, eased round its turns
    const nose = out.map((s, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)]; const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); return l > 1e-4 ? [(s.back ? -dx : dx) / l, (s.back ? -dz : dz) / l] : null; });
    for (let i = 1; i < nose.length; i++) if (!nose[i]) nose[i] = nose[i - 1];
    for (let i = nose.length - 2; i >= 0; i--) if (!nose[i]) nose[i] = nose[i + 1];
    out.forEach((s, i) => {
      let sx = 0, sz = 0;
      for (let j = -6; j <= 6; j++) { const q = nose[(i + j + nose.length) % nose.length] || [1, 0]; sx += q[0]; sz += q[1]; }
      s.yaw = Math.atan2(-sz, sx);
      const b = out[Math.min(out.length - 1, i + 1)], a = out[Math.max(0, i - 1)];
      s.pitch = clamp(Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z) + 1e-4), -0.12, 0.25);
    });
    const tail = pick(W.liveries.mix, hash(ai, gu * 100, 330));
    return { samples: out, total, start, DT, L: W.plane.jet, tail: [P(tail[0]), P(tail[1])], seed: hash(ai, gv * 100, 331) };
  }

  // THE PORTS: the cranes along each berth, stood on the shore as drawn; the ship under their booms; the yard behind
  // stacked with containers
  // the berths stood on the shore as this map draws it (the water does not change with the look, so this is done once,
  // and their ground, and the rail yards', kept clear of houses and trees)
  const CR = W.crane, berths = [], planned = [];
  for (const [pi, pt] of W.ports.entries()) for (const [bi, b] of pt.berths.entries()) {
    const [a0, a1] = b.line.map((ll) => toMap(...ll)), L = far(a1[0] - a0[0], a1[1] - a0[1]), ax = (a1[0] - a0[0]) / L, az = (a1[1] - a0[1]) / L;
    // which side the water is, and how far the quay must move to stand at it: tried along the berth's middle
    const mx = (a0[0] + a1[0]) / 2, mz = (a0[1] + a1[1]) / 2;
    let best = null;
    for (const side of [-1, 1]) for (let o = -CR.shore; o <= CR.shore; o += 0.02) {
      const nx = -az * side, nz = ax * side, qx = mx + nx * o, qz = mz + nz * o;
      // (the quay: dry here, and water a little way out toward this side)
      if (water.sdfAt(qx, qz) < 0.03 || water.sdfAt(qx + nx * 0.12, qz + nz * 0.12) > -0.02) continue;
      if (!best || Math.abs(o) < Math.abs(best.o)) best = { o, side, nx, nz };
    }
    if (!best) { planned.push({ what: 'berth', text: `${pt.name}, ${b.name}: no shore within ${CR.shore} km` }); continue; }
    const { o, nx, nz } = best, q0 = [a0[0] + nx * o, a0[1] + nz * o], back = W.yardDepth;
    const cx = q0[0] + ax * L / 2 - nx * (back / 2 + 0.06), cz = q0[1] + az * L / 2 - nz * (back / 2 + 0.06);
    berths.push({ pi, bi, pt, b, L, ax, az, nx, nz, q0, cx, cz, back });
    keepRect(cx + nx * 0.1, cz + nz * 0.1, ax, az, L / 2 + 0.05, back / 2 + 0.12);
  }
  for (const y of W.yards) {
    const [cx, cz] = toMap(...y.at), a = rad(y.turn);
    keepRect(cx, cz, Math.sin(a), -Math.cos(a), y.length / 2 + 0.03, (y.tracks * W.track) / 2 + 0.06);
  }
  for (const k of ['towns', 'trees', 'grass']) if (app[k]) app[k].keepOut = kept;

  function placePorts() {
    for (const { pi, bi, pt, b, L, ax, az, nx, nz, q0, cx, cz, back } of berths) {
      const craneCols = pt.cranes.map(P), lev = water.levelAt(q0[0] + nx * 0.4, q0[1] + nz * 0.4);
      // the cranes, evenly along it, each stepped out to the edge of its own bit of quay
      const n = b.cranes, step = Math.min(CR.apart, (L - 0.1) / Math.max(1, n - 1)), first = (L - step * (n - 1)) / 2;
      const yaw = Math.atan2(nx, nz), Wd = CR.height * 0.32, D = CR.boom / 2;   // (the crane's +z, its boom, turned to the water; its width along the quay, its depth)
      let reach = 0, qx = 0, qz = 0;                   // (how far out the quay's edge is, at its furthest; the middle of the cranes' edge)
      for (let k = 0; k < n; k++) {
        let x = q0[0] + ax * (first + k * step), z = q0[1] + az * (first + k * step), o = 0;
        for (; o < 0.4 && water.sdfAt(x + nx * 0.05, z + nz * 0.05) > 0; o += 0.02) { x += nx * 0.02; z += nz * 0.02; }
        for (; o > -0.4 && water.sdfAt(x, z) < 0.02; o -= 0.02) { x -= nx * 0.02; z -= nz * 0.02; }
        reach = Math.max(reach, o); qx += x / n; qz += z / n;
        x -= nx * D * 0.5; z -= nz * D * 0.5;          // (its waterside legs at the quay's edge)
        put('industry', 'crane', x, lowest(x, z, Wd / 2, D / 2), z, yaw, Wd, CR.height, D, 0, hash(pi, bi * 10 + k, 400), pick(craneCols, hash(pi, bi * 10 + k, 401)));
      }
      // the ship: on the water beside the quay, its length along it, out until it is clear of the shore with water deep
      // enough under it to show as water (the shallows show their bed); in a waterway too narrow for it, in the
      // middle of the channel, made as narrow as it must be
      if (b.ship) {
        const len = Math.min(b.ship, L + 0.1), hw = W.ship.width / 2, mx = qx, mz = qz;
        let best = null;
        for (let off = 0.02; off < 0.75 * CR.boom; off += 0.02) {
          const x = mx + nx * off, z = mz + nz * off, sd = water.sdfAt(x, z), depth = at(water.depth, water.F, x, z);
          if (!best || sd < best.sd) best = { x, z, sd };
          if (sd < -(hw + 0.03) && !(depth > 0 && depth < W.ship.deep)) { best = { x, z, sd: -hw }; break; }
        }
        if (!best || best.sd > -0.02) odd('ship', `${pt.name}, ${b.name}: no water beside the quay`);
        else put('industry', 'ship', best.x, lev - 0.012, best.z, Math.atan2(-az, ax), len, W.ship.height, Math.min(W.ship.width, -1.8 * best.sd), 0.05, hash(pi, bi, 411), P(C.white), P('#7b3a2c'), P(pick(W.ship.hull, hash(pi, bi, 410))));
      }
      // the yard behind: rows of container stacks between the quay and a few hundred metres inland
      flatSeed.v = hash(pi, bi, 420);
      patch('industry', 0, cx, cz, ax, az, L / 2, back / 2, C.pad, W.lift.ground);
      for (let s = 0.1; s < L - 0.1; s += 0.16) for (let t = 0.14; t < back; t += 0.085) {
        const x = q0[0] + ax * s - nx * (t + 0.06), z = q0[1] + az * s - nz * (t + 0.06), h = hash(Math.round(x * 50), Math.round(z * 50), 421);
        if (h < 0.12 || wet(x, z) || land.road.d[cellOf(x, z)] < 0.06) continue;
        put('industry', 'boxes', x, lowest(x, z, 0.07, 0.07), z, Math.atan2(-az, ax), 0.13, 0.05, 0.06, 0.1 + 0.5 * h, h, P(C.white));
      }
    }
  }

  // THE REFINERIES: tanks on a grid over the dry ground of their circle, a few stacks and sheds at the middle
  function placeRefineries() {
    const T = W.tank, tanks = C.tanks.map(P);
    for (const [ri, rf] of W.refineries.entries()) {
      const [cx, cz] = toMap(...rf.at);
      let n = 0;
      for (let z = cz - rf.r; z <= cz + rf.r; z += T.apart) for (let x = cx - rf.r; x <= cx + rf.r; x += T.apart) {
        const d = far(x - cx, z - cz), i = Math.round(x / T.apart), j = Math.round(z / T.apart), k = cellOf(x, z);
        if (d > rf.r || hash(i, j, 430) > T.keep || water.sdfAt(x, z) < 0.12 || land.road.d[k] < 0.1 || kept(x, z) || 1 - land.normal[3 * k + 1] > 0.3) continue;
        if (d < rf.r * 0.3) {                          // (the works at the middle: columns, a flare, sheds)
          const u = hash(i, j, 431);
          if (u < 0.35) put('industry', 'tank', x, lowest(x, z, 0.02, 0.02), z, 0, 0.035, 0.22 + 0.15 * u, 0.035, 0.05, u, P('#9aa0a5'), P('#3b3f44'), P(C.red));
          else if (u < 0.7) put('industry', 'shed', x, lowest(x, z, 0.05, 0.04), z, 0, 0.1, 0.06, 0.07, 0.2, u, P('#b9b4a8'), P('#8f969c'), P('#8f969c'));
          else put('industry', 'tank', x, lowest(x, z, 0.03, 0.03), z, 0, 0.05, 0.12, 0.05, 0.1, u, P('#c4c7c9'), P('#9aa0a5'), P('#9aa0a5'));
          continue;
        }
        const r = lerp(T.r[0], T.r[1], hash(i, j, 432)), h = lerp(T.h[0], T.h[1], hash(i, j, 433)), c = pick(tanks, hash(i, j, 434));
        put('industry', 'tank', x, lowest(x, z, r, r), z, 0, 2 * r, h, 2 * r, 0.1 + 0.5 * hash(i, j, 435), hash(i, j, 436), c, c, P('#9aa0a5'));
        n++;
      }
      if (!n) odd('refinery', `${rf.name}: no dry ground for its tanks`);
    }
  }

  // THE RAIL YARDS: the ballast, the rails, and strings of cars on some of the tracks
  function placeYards() {
    const crates = C.crate.map(P);
    for (const [yi, y] of W.yards.entries()) {
      const [cx, cz] = toMap(...y.at), a = rad(y.turn), ax = Math.sin(a), az = -Math.cos(a), nx = -az, nz = ax, half = (y.tracks * W.track) / 2 + 0.03;
      flatSeed.v = hash(yi, 0, 440);
      const wetCount = patch('industry', 0, cx, cz, ax, az, y.length / 2, half, C.ballast, W.lift.ground);
      if (wetCount) odd('yard', `${y.name}: ${wetCount} of its squares are on water`);
      for (let t = 0; t < y.tracks; t++) {
        const o = -half + 0.03 + W.track * (t + 0.5), tx = cx + nx * o, tz = cz + nz * o;
        patch('industry', 1, tx, tz, ax, az, y.length / 2 - 0.05, 0.007, C.rail, W.lift.marks);
        // (a string of cars on some of the tracks, from a place along it)
        if (hash(yi, t, 441) < 0.4) continue;
        const from = -y.length / 2 + 0.1 + hash(yi, t, 442) * y.length * 0.4, to = from + y.length * (0.25 + 0.4 * hash(yi, t, 443));
        for (let s = from; s < Math.min(to, y.length / 2 - 0.1); s += 0.07) {
          const x = tx + ax * s, z = tz + az * s;
          if (wet(x, z)) continue;
          put('industry', 'pad', x, mesh.heightAt(x, z) + W.lift.ground + 0.028, z, Math.atan2(-az, ax), 0.062, 0.028, 0.028, 0.4 + 0.5 * hash(yi, t, 444), hash(Math.round(s * 100), t, 445), pick(crates, hash(yi, t * 7 + Math.round(s * 20), 446)));
        }
      }
    }
  }

  // THE INDUSTRY: the built-up cells with few people, their free lots packed with buildings, the biggest that fit first
  const S = TOWNS.lot.street, LT = (G.cell - S) / 3;
  const lotX = (i) => X0 + Math.floor(i / 3) * G.cell + S / 2 + LT * ((i % 3) + 0.5), lotZ = (j) => Z0 + Math.floor(j / 3) * G.cell + S / 2 + LT * ((j % 3) + 0.5);
  const RECTS = [[3, 3], [3, 2], [2, 3], [2, 2], [3, 1], [1, 3], [2, 1], [1, 2], [1, 1]];
  function placeIndustry() {
    const cover = land.cover, pop = data.rasters.pop, towns = app.towns, K = I.keep;
    const pal = { walls: C.shed.walls.map(P), roofs: C.shed.roofs.map(P), saw: C.shed.saw.map(P), store: C.store.walls.map(P), signs: C.store.signs.map(P), storeRoof: P(C.store.roof), crates: C.crate.map(P), dark: P('#5b6066') };
    const portAt = (x, z) => W.ports.find((pt) => { const [px, pz] = toMap(...pt.at); return far(x - px, z - pz) < pt.r; });
    // (the people living within reach: a sum over a coarse square, for the big stores)
    const peopleNear = (i, j) => { if (!pop) return 0; const R = Math.round(I.store.reach / G.cell); let s = 0; for (let b = -R; b <= R; b += 2) for (let a = -R; a <= R; a += 2) { const k = (j + b) * G.w + i + a; if (k >= 0 && k < pop.length) s += pop[k] * 4; } return s; };
    const dry = (x, z) => {
      const k = cellOf(x, z);
      if (land.shore.d[k] < K.water || at(land.shore.d, G, x, z) < K.water || at(land.road.d, G, x, z) < K.road) return false;
      if (1 - land.normal[3 * k + 1] > K.cliff || cover.snow[k] > K.snow) return false;
      return !kept(x, z);
    };
    for (let j = 2; j < G.h - 2; j++) for (let i = 2; i < G.w - 2; i++) {
      const k = j * G.w + i;
      if (land.inWA[k] < 0.5 || cover.built[k] < I.built[0]) continue;
      const people = pop ? pop[k] : 0, want = smooth(I.built[0], I.built[1], cover.built[k]) * (1 - smooth(I.people[0], I.people[1], people));
      if (hash(i, j, 500) >= want) continue;
      const free = [];
      for (let q = 0; q < 9; q++) { const a = 3 * i + (q % 3), b = 3 * j + Math.floor(q / 3); free.push(!(towns && towns.taken(a, b)) && dry(lotX(a), lotZ(b))); }
      const x = G.cell * (i + 0.5) + X0, z = G.cell * (j + 0.5) + Z0, port = portAt(x, z);
      // a container yard: the whole block paved, its free lots stacked
      if (port && land.shore.d[k] < 0.9 && hash(i, j, 503) < 0.75) {
        flatSeed.v = hash(i, j, 504);
        patch('industry', 0, x, z, 1, 0, G.cell / 2 - 0.02, G.cell / 2 - 0.02, C.pad, W.lift.ground);
        for (let q = 0; q < 9; q++) {
          if (!free[q]) continue;
          const lx = lotX(3 * i + (q % 3)), lz = lotZ(3 * j + Math.floor(q / 3));
          for (const o of [-0.036, 0.036]) {
            const u = hash(3 * i + q, Math.round(o * 100), 505 + j);
            if (u < 0.12) continue;
            put('industry', 'boxes', lx, lowest(lx, lz + o, 0.065, 0.03), lz + o, 0, 0.13, 0.05, 0.06, 0.1 + 0.5 * u, u, P(C.white));
          }
        }
        continue;
      }
      const nearRoad = land.road.d[k] < I.store.road;
      let store = nearRoad && !port && hash(i, j, 501) < I.store.chance && pop && peopleNear(i, j) > I.store.people;
      // the rectangles, biggest first (of the same size, in an order of the cell's own)
      for (let pass = 0; pass < 9; pass++) {
        const [wa, wb] = RECTS[pass];
        const spots = [];
        for (let ob = 0; ob + wb <= 3; ob++) for (let oa = 0; oa + wa <= 3; oa++) spots.push([oa, ob, hash(i * 3 + oa, j * 3 + ob, 502 + pass)]);
        spots.sort((p, q) => p[2] - q[2]);
        for (const [oa, ob] of spots) {
          let all = true;
          for (let b = ob; b < ob + wb && all; b++) for (let a = oa; a < oa + wa; a++) if (!free[b * 3 + a]) { all = false; break; }
          if (!all) continue;
          for (let b = ob; b < ob + wb; b++) for (let a = oa; a < oa + wa; a++) free[b * 3 + a] = false;
          const A = 3 * i + oa, B = 3 * j + ob, x0 = lotX(A) - LT / 2 + I.margin, x1 = lotX(A + wa - 1) + LT / 2 - I.margin, z0 = lotZ(B) - LT / 2 + I.margin, z1 = lotZ(B + wb - 1) + LT / 2 - I.margin;
          building(i, j, A, B, wa, wb, x0, x1, z0, z1, { store, pal });
          if (store && wa * wb >= 2) store = false;   // (one store a cell)
        }
      }
    }
  }
  // a car park or a truck yard: a slab of the pad's colour, its top just over the highest ground under it (its lines in
  // the band's colour), thinned with its building (the same rank)
  const slab = (x, z, sx, sz, rank, seed, colour, lines, turn) => {
    const y = Math.max(...[[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => mesh.heightAt(x + a * sx / 2, z + b * sz / 2))) + 0.006;
    put('industry', 'pad', x, y, z, turn, turn ? sz : sx, 0.06, turn ? sx : sz, rank, seed, colour, colour, lines);
  };
  // one rectangle of lots built on
  function building(i, j, A, B, wa, wb, x0, x1, z0, z1, { store, pal }) {
    const h = (s) => hash(A, B, s), w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, area = w * d;
    const long = w >= d, H = I.height;
    // (none over a highway's edge)
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (at(land.road.d, G, lerp(x0, x1, a / 4), lerp(z0, z1, b / 4)) < I.keep.road * 0.6) return;
    // (and on a slope it stands on its footing, its downhill walls carried down to the ground, if the slope is not too much for it)
    const seat = (x, z, hx, hz, ht) => {
      const hs = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => mesh.heightAt(x + a * hx, z + b * hz)), lo = Math.min(...hs), hi = Math.max(...hs);
      return hi - lo > I.slope * ht ? null : Math.max(lo, hi - 0.3 * ht) - 0.004;
    };
    // (which of its long sides faces out: its doors, a store's front)
    const facing = h(510) < 0.5 ? 1 : -1;
    flatSeed.v = h(511);
    // a big store, its car park in front
    if (store && area > 0.05) {
      const deep = long ? d : w, fr = 0.52, sd = deep * fr;
      const [bx, bz] = long ? [cx, facing > 0 ? z0 + sd / 2 : z1 - sd / 2] : [facing > 0 ? x0 + sd / 2 : x1 - sd / 2, cz];
      const [px, pz] = long ? [cx, facing > 0 ? z0 + sd + (deep - sd) / 2 : z1 - sd - (deep - sd) / 2] : [facing > 0 ? x0 + sd + (deep - sd) / 2 : x1 - sd - (deep - sd) / 2, cz];
      const yaw = long ? (facing > 0 ? 0 : Math.PI) : (facing > 0 ? Math.PI / 2 : -Math.PI / 2);
      counts.store = (counts.store || 0) + 1;
      const y = seat(bx, bz, long ? w / 2 : sd / 2, long ? sd / 2 : d / 2, 0.075);
      if (y == null) return;
      put('industry', 'shed', bx, y, bz, yaw, long ? w : d, 0.075, sd, 0.05 * h(514), h(515), pick(pal.store, h(516)), pal.storeRoof, pick(pal.signs, h(517)));
      const ph = (deep - sd) / 2 - 0.01, pw = (long ? w : d) / 2;
      slab(px, pz, long ? 2 * pw : 2 * ph, long ? 2 * ph : 2 * pw, 0.05 * h(514), h(515), P(C.park), P(C.paint), long ? 0 : Math.PI / 2);
      return;
    }
    // a shed: a warehouse or a factory, its truck yard beside it when it is deep enough
    const deep = long ? d : w, wide = long ? w : d, yard = deep > 0.35 && h(518) < 0.7 ? deep * I.yard : 0, sd = deep - yard;
    const [bx, bz] = long ? [cx, facing > 0 ? z0 + sd / 2 : z1 - sd / 2] : [facing > 0 ? x0 + sd / 2 : x1 - sd / 2, cz];
    const yaw = long ? (facing > 0 ? 0 : Math.PI) : (facing > 0 ? Math.PI / 2 : -Math.PI / 2);   // (its doors toward its yard)
    const big = smooth(0.01, 0.15, area), ht = lerp(H[0], H[1], big) * lerp(0.85, 1.15, h(519)), rank = 0.08 + 0.85 * h(520) * (1 - 0.6 * big);
    const kind = h(521) < I.saw ? 'saw' : 'shed', wall = pick(pal.walls, h(522));
    const y = seat(bx, bz, long ? wide / 2 : sd / 2, long ? sd / 2 : wide / 2, ht);
    if (y == null) return;
    put('industry', kind, bx, y, bz, kind === 'saw' ? yaw + Math.PI / 2 : yaw, kind === 'saw' ? sd : wide, ht, kind === 'saw' ? wide : sd, rank, h(523), wall, kind === 'saw' ? pick(pal.saw, h(524)) : pick(pal.roofs, h(524)), wall.clone().multiplyScalar(0.8));
    if (h(525) < I.stacks && area > 0.03) {
      const n = 1 + Math.floor(h(526) * 3);
      for (let s = 0; s < n; s++) { const sx = bx + (long ? (s - (n - 1) / 2) * 0.05 : 0), sz = bz + (long ? 0 : (s - (n - 1) / 2) * 0.05); put('industry', 'tank', sx, lowest(sx, sz, 0.01, 0.01), sz, 0, 0.03, ht + 0.12 + 0.08 * h(527 + s), 0.03, rank, h(530 + s), P('#a9aeb2'), P('#3b3f44'), P(C.red)); }
    }
    if (yard) {
      const [yx, yz] = long ? [cx, facing > 0 ? z1 - yard / 2 : z0 + yard / 2] : [facing > 0 ? x1 - yard / 2 : x0 + yard / 2, cz];
      slab(yx, yz, long ? wide : yard - 0.01, long ? yard - 0.01 : wide, rank, h(523), P(C.yard), P(C.yard), 0);
      // (trailers backed up to the doors)
      const n = Math.floor(wide / 0.05) - 1;
      for (let s = 0; s < n; s++) {
        if (hash(A * 7 + s, B, 531) < 0.45) continue;
        const o = -wide / 2 + 0.05 * (s + 1), tx = yx + (long ? o : -facing * (yard / 2 - 0.045)), tz = yz + (long ? -facing * (yard / 2 - 0.045) : o);
        put('industry', 'pad', tx, lowest(tx, tz, 0.02, 0.02) + 0.022, tz, long ? Math.PI / 2 : 0, 0.07, 0.022, 0.02, rank + 0.1, hash(A, s, 532), pick(pal.crates, hash(A, s, 533)));
      }
    }
  }

  // each tile's pieces of each kind, sorted by rank, made into an InstancedMesh; and the flat things into one mesh a layer
  let tiles = [], flatMeshes = [];
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), e3 = new THREE.Euler(0, 0, 0, 'YZX'), UP = new THREE.Vector3(0, 1, 0);
  const instanced = (kind, n) => {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(geos[kind].attributes)) g.setAttribute(name, a);
    for (const [name, size] of [['aWall', 3], ['aRoof', 3], ['aBand', 3], ['aInfo', 4]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(size * Math.max(1, n)), size));
    const im = new THREE.InstancedMesh(g, pieceMat[kind === 'ship' ? 'ports' : 'all'], Math.max(1, n));   // (the ships stay big from far off; the cranes shrink as the buildings do)
    im.frustumCulled = false; im.count = n; im.name = `works ${kind}`;
    group.add(im);
    return im;
  };
  const fill = (im, q, d) => {
    m4.compose(v3.set(d[0], d[1], d[2]), q4.setFromAxisAngle(UP, d[3]), s3.set(d[4], d[5], d[6])); im.setMatrixAt(q, m4);
    const g = im.geometry.attributes;
    g.aInfo.array.set([d[7], d[8], d[9], d[10]], 4 * q); g.aWall.array.set([d[11], d[12], d[13]], 3 * q); g.aRoof.array.set([d[14], d[15], d[16]], 3 * q); g.aBand.array.set([d[17], d[18], d[19]], 3 * q);
  };
  function build() {
    for (const t of tiles) { group.remove(t.im); t.im.geometry.dispose(); }
    for (const f of flatMeshes) { group.remove(f); f.geometry.dispose(); }
    tiles = []; flatMeshes = [];
    for (const { kind, list } of lists.values()) {
      list.sort((a, b) => a[7] - b[7]);
      const im = instanced(kind, list.length), ranks = new Float32Array(list.length), box = new THREE.Box3();
      let beyond = true, big = 0, air = true, ind = true;
      list.forEach((d, q) => { fill(im, q, d); ranks[q] = d[7]; beyond = beyond && d[8] === 1; big = Math.max(big, d[4], d[5], d[6]); air = air && d[9] >= 2; ind = ind && d[9] < 2; box.expandByPoint(v3.set(d[0], d[1], d[2])); box.expandByPoint(v3.set(d[0], d[1] + d[5] * 1.6, d[2])); });
      box.expandByScalar(1.2);
      im.count = 0; im.visible = false;
      tiles.push({ im, kind, ranks, beyond, box, big, groups: [...(air ? [] : ['industry']), ...(ind ? [] : ['airports'])], dist: 0, inSight: false });
    }
    for (const gname of GROUPS) for (const layer of [0, 1]) {
      const F = flats[gname][layer]; if (!F.pos.length) continue;
      const g = new THREE.BufferGeometry(), n = F.pos.length / 3;
      g.setAttribute('position', new THREE.Float32BufferAttribute(F.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(F.col, 3)); g.setAttribute('aFlat', new THREE.Float32BufferAttribute(F.info, 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(3 * n).map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, flatMat[gname][layer]); m.name = `works ${gname} flat ${layer}`; m.userData.gname = gname; m.renderOrder = layer;
      group.add(m); flatMeshes.push(m);
    }
    // the planes that come and go: one mesh of them all
    if (moverMesh) { group.remove(moverMesh); moverMesh.geometry.dispose(); }
    moverMesh = instanced('plane', movers.length);
    movers.forEach((mv, q) => fill(moverMesh, q, [0, -50, 0, 0, 0.001, 0.001, 0.001, 0, 0, fract(mv.seed) + 2, 1, ...P(C.plane).toArray(), ...mv.tail[0].toArray(), ...mv.tail[1].toArray()]));
    moverMesh.visible = movers.length > 0;
  }
  let moverMesh = null;
  function moveMovers(t) {
    if (!moverMesh) return;
    movers.forEach((mv, q) => {
      const u = (((t + mv.start) % mv.total) + mv.total) % mv.total / mv.DT, i = Math.floor(u), f = u - i, a = mv.samples[Math.min(i, mv.samples.length - 1)], b = mv.samples[Math.min(i + 1, mv.samples.length - 1)];
      let dy = b.yaw - a.yaw; dy -= 2 * Math.PI * Math.round(dy / (2 * Math.PI));
      e3.set(0, a.yaw + dy * f, lerp(a.pitch, b.pitch, f)); q4.setFromEuler(e3);
      const g = Math.max(lerp(a.g, b.g, f), 1e-4) * mv.L;
      m4.compose(v3.set(lerp(a.x, b.x, f), lerp(a.y, b.y, f), lerp(a.z, b.z, f)), q4, s3.set(g, g, g)); moverMesh.setMatrixAt(q, m4);
    });
    moverMesh.instanceMatrix.needsUpdate = true;
  }

  let placedFor = -1;
  function place() {
    const t0 = performance.now();
    lists = new Map(); counts = {}; works.odd = [...planned]; movers.length = 0;
    flats = Object.fromEntries(GROUPS.map((g) => [g, [0, 1].map(() => ({ pos: [], col: [], info: [] }))]));
    placeAirports(); placePorts(); placeYards(); placeRefineries(); placeIndustry();
    build();
    for (const m of works.marks) m.y = mesh.heightAt(m.x, m.z) + 0.3;
    works.placed = counts; placedFor = land.version; works.ms = Math.round(performance.now() - t0); dists = null;
  }

  // ── each frame: growing, the moving planes, and the pieces thinned to the budget ──
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), seen = new THREE.Matrix4();
  let keep = 0, want = 1, cutT = 0, dists = null;
  const share = (d, K) => Math.min(1, Math.pow(K / d, W.far.fall));
  const upTo = (ranks, r) => { let a = 0, b = ranks.length; while (a < b) { const c = (a + b) >> 1; if (ranks[c] < r) a = c + 1; else b = c; } return a; };
  const total = (K) => { let s = 0; for (const t of tiles) if (t.inSight) s += upTo(t.ranks, share(t.dist, K)) * tris[t.kind]; return s; };
  app.onFrame((dt) => {
    if (!app.style || !land.version) return;
    if (placedFor !== land.version) { place(); for (const g of GROUPS) shownOf[g] = 0; }   // (after the towns: their onFrame comes first)
    works.time += dt;
    const step = dt ? dt / W.grow.time : 1, px = pxUnit();
    cutT = works.cut ? Math.min(1, cutT + step) : Math.max(0, cutT - step);
    for (const g of GROUPS) {
      const target = on[g] ? 1 : 0;
      shownOf[g] = shownOf[g] < target ? Math.min(target, shownOf[g] + step) : Math.max(target, shownOf[g] - step);
      flatGrow[g].value.x = shownOf[g]; flatGrow[g].value.y = cutT;
    }
    uni.uWkGrow.value.x = shownOf.industry; uni.uWkAir.value = shownOf.airports; uni.uWkGrow.value.y = cutT; uni.uWkKeep.value.z = px;
    const shownAny = (t) => t.groups.some((g) => shownOf[g] > 0);
    for (const f of flatMeshes) f.visible = shownOf[f.userData.gname] > 0;
    if (moverMesh) { moverMesh.visible = shownOf.airports > 0 && movers.length > 0; if (moverMesh.visible) moveMovers(works.time); }
    // (worked out again only when the camera has moved: which tiles are in sight, how far, and the keep that fits)
    if (!dists || !seen.equals(camera.matrixWorld)) {
      seen.copy(camera.matrixWorld); camera.updateMatrixWorld(); dists = true;
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      // (nothing on the ground is nearer the camera than its height over the ground: a big tile's nearest corner may be)
      const c = camera.position, near = 0.9 * (c.y - Math.max(0, mesh.heightAt(clamp(c.x, X0, X1), clamp(c.z, Z0, Z1)))) - 0.5;
      for (const t of tiles) {
        t.inSight = shownAny(t) && !(works.cut && cutT >= 1 && t.beyond) && frustum.intersectsBox(t.box);
        // (and only if its biggest piece, at its nearest, lifted as far as it goes, is big enough on screen to be drawn)
        if (t.inSight) t.inSight = (t.big * (t.kind === 'ship' ? W.far.port[0] : W.far.lift[0]) * px) / Math.max(0.5, t.box.distanceToPoint(camera.position)) >= W.far.px;
        t.dist = t.inSight ? Math.max(0.5, near, t.box.distanceToPoint(camera.position)) : 0;
      }
      let lo = 1, hi = 4000;
      if (total(hi) <= budget) lo = hi;
      else for (let it = 0; it < 20; it++) { const mid = Math.sqrt(lo * hi); if (total(mid) <= budget) lo = mid; else hi = mid; }
      want = lo;
    }
    keep = keep && dt ? keep + (want - keep) * Math.min(1, dt / W.far.ease) : want;
    let drawn = 0;
    for (const t of tiles) {
      const n = t.inSight && shownAny(t) ? upTo(t.ranks, share(t.dist, keep)) : 0;
      t.im.count = n; t.im.visible = n > 0; drawn += n * tris[t.kind];
    }
    works.tris = drawn;
    uni.uWkKeep.value.x = keep;
    for (const m of works.marks) m.on = on[m.group] && !(works.cut && beyondAt(m.x, m.z));
  });

  function setOn(kind, v) {
    if (typeof kind === 'boolean' || v === undefined) { for (const g of GROUPS) on[g] = !!kind; dists = null; return; }
    if (!(kind in on)) throw new Error(`The map has no works called "${kind}".`);
    on[kind] = !!v; dists = null;
  }
  function setCut(v) { works.cut = !!v; dists = null; }
  return works;
}
