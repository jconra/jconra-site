# THE LANDMARKS: the things people steer by, each one CHECKED against the layers the other scripts here have baked.
# Makes landmarks.json beside this file. Everything is in the map's own km (proj.py): [x, z] pairs, two decimals.
#
#   peaks     the five volcanoes and the summits a Washingtonian knows, with their true heights (metres)
#   passes    the named highway passes and summits, each moved onto its road's line in roads.json
#   ranges    the Cascade crest as a line along the REAL divide with how far the mountains reach to either side,
#             the lesser ranges and the long ridges of the Yakima fold belt likewise, and four massifs as circles
#   dams      the dams of the Columbia, the Snake and the other rivers, each moved onto its river's line in water.json
#   features  falls, coulees, capes, islands, bridges and the places everyone knows
#   regions   rough outlines of the country people name (the Palouse, the Yakima Valley ...) with what grows there
#
# In landmarks.json:
#   a peak     { name, kind ('volcano' | 'peak' | 'butte'), range (the name of its record in ranges, where it has
#                one: 'Palouse', 'San Juans' and 'Black Hills' have none), elev (the true height, m), x, z, show (1 = the map is
#                wrong without it, 2 = should be there, 3 = nice to have), note }, sorted by show, then highest first
#   a pass     { name, road (as roads.json calls it), elev (m), x, z }, highest first
#   a range    { name, crest (points in order: north to south, or west to east), and for each crest point how far the
#                mountains reach to their foot on either side (km): west and east for a range that runs north-south
#                (measured due west and due east), north and south for one that runs east-west; note }
#              or, for a massif, { name, c (its middle), r (km), note }. The Cascade Range comes first. NOTE: so a
#              crest range has west and east OR north and south (the three that run north-south, the Cascade Range,
#              Kettle River Range and Selkirk Mountains: west and east; the Wenatchee Mountains and the nine fold-belt
#              ridges: north and south); a reader looks for whichever pair is there, each as long as crest.
#   a dam      { name, river (as water.json names it wherever water.json has that river: so for 37 of the 43; the
#                Chelan, Kachess, Cle Elum, Tieton and North Fork Skokomish rivers are not in water.json, and Dry Falls
#                Dam, which closes Banks Lake, is on no river: null), lake (only for a dam that holds a lake of
#                water.json: its name there), x, z, note }
#   a feature  { name, kind, x and z or, for a long thing, line (points in order), r (a rough radius in km, where it
#                has a size), note }
#   a region   { name, kind, ring (8 to 24 points, not closed, turned so that its shoelace area is positive), note }
# and anything outside Washington (Mount Hood, Albeni Falls Dam, Multnomah Falls) carries out: true.
#
# WHERE IT COMES FROM. Nothing is downloaded. The names, positions and true heights are a gazetteer written out by
# hand below from the common reference sources: the USGS Geographic Names Information System and the heights on its
# topographic maps (as Wikipedia, TopoQuest, Lists of John and the Washington Trails Association repeat them), and
# the state Department of Transportation's pass elevations; the less certain ones were looked up again by web search
# on 2026-11-30. Where the sources differ by a few feet the commonly quoted figure is kept. A hand-written position
# is only believed once the baked layers agree with it:
#   rasters.json   the guide (each half-km cell's mean height, metres) and the land cover (the share of each cell under
#                  tree, crop, grass ...): Terrain Tiles 2017 and ESA WorldCover 2021
#   water.json     lakes, wide rivers as areas, river centrelines: Census TIGER/Line 2023
#   roads.json     highway centrelines: Census TIGER/Line 2023
#   land.json      Washington's land and its neighbours: Census 2023
# They are read afresh on every run: bake them first, then run this.
#
# HOW, kind by kind:
#   A PEAK must stand within 1.5 km of the highest guide cell for 4 km around, and is then moved to that cell's middle
#     (the guide is the map's own high ground: 42 of the 45 move, by 0.3 km on average). Three peaks have a higher or
#     broader neighbour inside 4 km (Kangaroo Ridge by Liberty Bell, Mount Teneriffe by Mount Si, Wenatchee Mountain
#     by Mission Peak): they keep their true spot and are tested against the highest cell within 1.5 km instead. The
#     guide may read up to 15% under the true height (a half-km mean cuts the top off a sharp summit) and no more than
#     60 m over it.
#   A PASS must be within 1.5 km of its road and is moved onto the road's line; the guide there must be within 150 m of
#     the true height; and it must be a saddle in the guide: going round it at some distance from 1 to 4 km the ground
#     is higher, lower, higher, lower (the crest either side, the valleys either way). A road summit that is not a
#     gap (the road climbs over a spur) is let through only if it is the highest point of its road for 5 km each way.
#   THE CASCADE CREST is the divide between the water that reaches the Columbia above the Gorge and the water that
#     reaches the sea any other way. Its points were laid along that divide by hand, a point every 8-12 km, the five
#     highway passes on it used as they stand; each other point is then settled on the highest cell of the east-west
#     line through it within 1 km. The divide itself is found again here by FLOODING the guide from the sea
#     (drains_east) and every crest point must touch it. From the border to the Goat Rocks it is also the line the
#     counties were drawn along (Whatcom, Skagit, Snohomish, King, Pierce and Lewis against Okanogan, Chelan, Kittitas
#     and Yakima): the points lie 0.3 km from that line on average. The divide goes over the very top of Mount Adams
#     (the county line passes 2.4 km west of it). South of Adams the divide followed is the one between the Wind River
#     and the White Salmon, over Indian Heaven to Dog Mountain on the Columbia.
#   HOW FAR THE CASCADES REACH (west, east: km due west and due east of each crest point to the foot of the range):
#     the guide, sea floor counted as 0 m, is smoothed over a few km (a Gaussian blur of 8 km along the range, north-
#     south, and 2 km across it, so that one valley running across the range does not look like its foot). Going out
#     from the crest point along its line of latitude, the foot is the first place where the smoothed ground is under
#     the foot level AND its mean over the next 10 km is too (a deep valley inside the range is passed over). The foot
#     level is the lowland's: 300 m on the west (the Puget Lowland) and 700 m on the east (the Okanogan and Columbia
#     trench and the plateau beyond), or six tenths of the smoothed crest's own height where that is lower (only near
#     the Gorge, where the crest itself stands under 1,170 m).
#   THE LESSER RANGES AND RIDGES (Kettle, Selkirk: west, east; Wenatchee Mountains and the fold-belt ridges, which run
#     east-west: north, south): hand-laid crest points, each settled on the highest ground of the line across the
#     range within 1.5 km. The foot on each side is where the ground, smoothed 4 km along the range and 1 km across,
#     has come down three quarters of the way from the crest point to the lowest ground within reach on that side
#     (30 km for a range, 25 for the Wenatchee Mountains, 20 for the long back slope of the Horse Heaven Hills, 12
#     for a ridge); where it never comes down that far, the lowest point itself.
#   A MASSIF (Olympics, Okanogan Highlands, Blue Mountains, Willapa Hills) is a circle drawn by hand; its ground must
#     stand higher on average than the ring of country just outside it.
#   A DAM must be within 1 km of its river's centreline or area, or of its lake, in water.json, and is moved onto the
#     centreline where there is one. A dam with a reservoir of its own in water.json must also stand where the river
#     leaves that lake; for the dams of the Columbia and the Snake the river's level in the guide must drop there.
#   A FEATURE is tested for what it is: an island or cape on Washington's land, a bridge or narrows on water or shore
#     and on its road, a falls on its river, a coulee lower than the plateau beside it. The Columbia River Gorge, the
#     Hanford Reach and the Yakima River Canyon are cut straight out of the rivers' own centrelines.
#   A REGION is a rough ring drawn by hand over the land-cover picture; the mean share of each cover inside it is
#     worked out and must be what the region is called for (wheat country mostly crop, rain forest nearly all tree).
#     WorldCover calls sagebrush grass, hay fields grass and orchards tree: read the shares with that in mind.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 landmarks.py      (WA_DEBUG, if set, is a folder that gets
#       check pictures). It writes the file, reads it back and checks it; a check that fails stops it with a message.
import heapq
import json
import math
import os
import pathlib

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import nearest_points, unary_union

from proj import CELL, H, W, X0, X1, Z0, Z1, r2, to_map

HERE = pathlib.Path(__file__).resolve().parent
MADE = '2026-12-01'
SOURCE = ('Landmarks (peaks, passes, ranges, dams, features, regions): a gazetteer compiled by hand for this map in 2026 from '
          'public reference sources (U.S. Geological Survey Geographic Names Information System and topographic map heights, '
          'Washington State Department of Transportation pass elevations, Wikipedia). Every position is checked against the '
          'map\'s other layers: Terrain Tiles heights (Mapzen and USGS, 2017), U.S. Census Bureau TIGER/Line 2023 water and '
          'roads, and ESA WorldCover 2021 land cover.')

# ══ THE GAZETTEER, written by hand. Places are (north latitude, west longitude as a negative number) in degrees. ══

# name, kind, range, true height (m), lat, lon, show (1 = the map is wrong without it, 2 = should be there, 3 = nice
# to have), a line for the map-maker, and now and then: near = km (test against the highest cell this near, and keep
# the true spot), out = True (outside Washington)
PEAKS = [
    ('Mount Rainier', 'volcano', 'Cascade Range', 4392, 46.8529, -121.7604, 1, "The state's summit and emblem: a huge rounded ice dome with 25 glaciers and two small craters on top, 3 km higher than everything round it; it fills the south-east sky from Seattle and Tacoma."),
    ('Mount Adams', 'volcano', 'Cascade Range', 3743, 46.2024, -121.4909, 1, 'Broad, flat-topped and massive, second only to Rainier; it stands astride the crest with glaciers all round, wet forest to its west and dry pine to its east: the mountain over Trout Lake and the Yakima Valley.'),
    ('Mount Baker', 'volcano', 'Cascade Range', 3286, 48.7768, -121.8144, 1, "A lone ice-clad cone well west of the crest, white all year and among the snowiest places on earth; steam rises at times from Sherman Crater just south of the top. Bellingham's mountain."),
    ('Glacier Peak', 'volcano', 'Cascade Range', 3213, 48.1119, -121.1139, 1, 'The hidden volcano: a glaciated cone deep in roadless wilderness just west of the crest, seen from few towns; from Seattle a white tooth low in the north-east.'),
    ('Mount St. Helens', 'volcano', 'Cascade Range', 2549, 46.1912, -122.1944, 1, 'Blown open on 18 May 1980: a grey, cut-off cone with a horseshoe crater 2 km wide open to the north, a lava dome and a young glacier inside it; the blast zone and Spirit Lake lie at its north foot.'),
    ('Mount Olympus', 'peak', 'Olympic Mountains', 2432, 47.8013, -123.7108, 1, 'Top of the Olympics: a cluster of rock summits over the Blue and Hoh glaciers, hidden in the middle of the range and seen from hardly any road; one of the wettest places in the lower 48.'),
    ('Mount Hood', 'volcano', 'Cascade Range', 3429, 45.3736, -121.6960, 2, "Oregon's sharp white pyramid at the map's south edge: the peak that stands over Portland and Vancouver.", {'out': True}),
    ('Bonanza Peak', 'peak', 'Cascade Range', 2899, 48.2378, -120.8661, 2, 'The highest summit in Washington that is not a volcano: a remote dark rock massif with glaciers, above Holden and the head of Lake Chelan.'),
    ('Mount Stuart', 'peak', 'Wenatchee Mountains', 2870, 47.4751, -120.9031, 2, 'A great grey granite pyramid, the second-highest non-volcanic peak in the state; it crowns the Stuart Range, with the Enchantments just east, and fills the view up the Teanaway.'),
    ('Mount Shuksan', 'peak', 'Cascade Range', 2783, 48.8312, -121.6029, 2, 'A dark rock pyramid hung with glaciers just east of Mount Baker: the much-photographed peak above Picture Lake.'),
    ('Gilbert Peak (Goat Rocks)', 'peak', 'Cascade Range', 2494, 46.4884, -121.4087, 2, 'Highest of the Goat Rocks, the jagged worn-down stump of an old volcano on the crest between Rainier and Adams: small glaciers, alpine meadows, mountain goats.'),
    ('Mount Daniel', 'peak', 'Cascade Range', 2426, 47.5651, -121.1806, 2, 'A five-topped snow dome on the crest, the highest point of King and Kittitas counties, with the biggest glaciers between Rainier and Glacier Peak.'),
    ('Mount Constance', 'peak', 'Olympic Mountains', 2364, 47.7724, -123.1280, 2, "The highest of the Olympics' eastern front: the craggy peak on the skyline seen from Seattle across the Sound."),
    ('Liberty Bell Mountain', 'peak', 'Cascade Range', 2353, 48.5154, -120.6579, 2, 'A bell-shaped granite tower with the Early Winters Spires beside it, straight above Washington Pass: the emblem of the North Cascades Highway.', {'near': 1.5}),
    ('Abercrombie Mountain', 'peak', 'Selkirk Mountains', 2227, 48.9284, -117.4602, 2, 'A rocky ridge top with a far view, the highest point between the Columbia and the Pend Oreille.'),
    ('Copper Butte', 'peak', 'Kettle River Range', 2177, 48.7023, -118.4651, 2, 'Highest point of the Kettle Crest: a rounded, half-open ridge top of meadow, sagebrush and burnt lodgepole pine.'),
    ('Mission Peak (Mission Ridge)', 'peak', 'Wenatchee Mountains', 2096, 47.2847, -120.4411, 2, 'The basalt-capped top of Mission Ridge, the ski hill above Wenatchee: forest and talus on the north side, open grass on the south.', {'near': 1.5}),
    ('The Brothers', 'peak', 'Olympic Mountains', 2085, 47.6537, -123.1407, 2, 'The double-topped peak in the middle of the Olympic skyline seen from Seattle.'),
    ('Moses Mountain', 'peak', 'Okanogan Highlands', 2065, 48.3716, -119.0611, 2, 'A forested dome with a fire lookout on the Colville Reservation, the most prominent summit of the Okanogan Highlands.'),
    ('Oregon Butte', 'peak', 'Blue Mountains', 1947, 46.1104, -117.6797, 2, "Highest of Washington's Blue Mountains: a grassy knob with a staffed lookout on a ridge between deep forested canyons."),
    ('Mount Index', 'peak', 'Cascade Range', 1826, 47.7745, -121.5809, 2, 'Three sharp towers rising 1,600 m straight above US-2 and the Skykomish River: the wall you drive under on the way to Stevens Pass.'),
    ('Mount Spokane', 'peak', 'Selkirk Mountains', 1793, 47.9234, -117.1124, 2, "A bald granite dome with ski runs and radio towers on Spokane's north-east skyline."),
    ('Mount Pilchuck', 'peak', 'Cascade Range', 1629, 48.0580, -121.7978, 2, 'The front-range peak east of Everett and Marysville: a lone hump with a lookout cabin on its granite top.'),
    ('Mount Si', 'peak', 'Cascade Range', 1270, 47.5079, -121.7401, 2, "A blunt cliffed block rising 1,100 m straight above North Bend, with the rock 'Haystack' on top: the mountain every Seattle hiker has climbed.", {'near': 1.5}),
    ('Steptoe Butte', 'butte', 'Palouse', 1101, 47.0321, -117.2969, 2, 'A quartzite cone standing 300 m out of the wheat with a road spiralling to its top: the classic view over the Palouse hills.'),
    ('Rattlesnake Mountain', 'peak', 'Rattlesnake Hills', 1075, 46.4057, -119.6106, 2, 'A long, bare, wind-scoured ridge over Hanford and the Tri-Cities, steep on its north-east face: called the tallest treeless mountain in the country.'),
    ('Wahatis Peak (Saddle Mountains)', 'peak', 'Saddle Mountains', 822, 46.8062, -119.5575, 2, 'High point of the Saddle Mountains east of the Columbia: a bare basalt ridge with a cliff face north over Crab Creek and a long slope south to the Wahluke orchards.'),
    ('Mount Constitution', 'peak', 'San Juans', 731, 48.6775, -122.8311, 2, 'Top of Orcas Island and of the San Juans, with a stone lookout tower: forested, falling steeply east to the sea.'),
    ('Mount Goode', 'peak', 'Cascade Range', 2810, 48.4829, -120.9107, 3, 'Highest peak of North Cascades National Park: a great dark wall above the head of the Stehekin valley.'),
    ('Jack Mountain', 'peak', 'Cascade Range', 2763, 48.7729, -120.9562, 3, 'A huge solitary peak rising 2,270 m straight above Ross Lake.'),
    ('Tiffany Mountain', 'peak', 'Cascade Range', 2513, 48.6696, -119.9325, 3, 'A gentle, bare alpine dome, the high point of the dry ranges between the Methow and the Okanogan.'),
    ('Mount Deception', 'peak', 'Olympic Mountains', 2374, 47.8132, -123.2330, 3, "Second-highest of the Olympics, in the drier north-east corner of the range."),
    ('Mount Aix', 'peak', 'Cascade Range', 2367, 46.7943, -121.2565, 3, 'A dry, bare-topped peak east of the crest between Rainier and Yakima, in the rain shadow.'),
    ('Gypsy Peak', 'peak', 'Selkirk Mountains', 2231, 48.9458, -117.1522, 3, 'The highest point of eastern Washington: a quartzite ridge in the Salmo-Priest corner, wild enough for grizzly bears.'),
    ('Mount Bonaparte', 'peak', 'Okanogan Highlands', 2212, 48.7853, -119.1223, 3, 'A broad forested dome alone above Tonasket, with the highest fire lookout in eastern Washington.'),
    ('Three Fingers', 'peak', 'Cascade Range', 2090, 48.1700, -121.6878, 3, 'Three rock summits over a glacier on the skyline north-east of Everett; a fire lookout cabin sits on the south one.'),
    ('Calispell Peak', 'peak', 'Selkirk Mountains', 2089, 48.4369, -117.5025, 3, 'A rounded summit, the high point of the forested range between the Colville valley and the Pend Oreille River.'),
    ('Whitehorse Mountain', 'peak', 'Cascade Range', 2085, 48.2114, -121.6781, 3, 'Rises 2,000 m straight above Darrington and the Stillaguamish valley, snow on its north face all year.'),
    ('Mount Angeles', 'peak', 'Olympic Mountains', 1967, 47.9953, -123.4613, 3, 'The rocky peak right behind Port Angeles, beside the Hurricane Ridge road.'),
    ('Lemei Rock (Indian Heaven)', 'peak', 'Cascade Range', 1806, 46.0180, -121.7600, 3, 'High point of Indian Heaven, a forested lava plateau of small cones, lakes and huckleberry fields on the crest between Adams and the Gorge.'),
    ('Silver Star Mountain', 'peak', 'Cascade Range', 1330, 45.7476, -122.2390, 3, 'A bare, flowery summit ridge at the west edge of the Cascades, burnt clear by the Yacolt Burn of 1902: the skyline north-east of Vancouver.'),
    ('Kamiak Butte', 'butte', 'Palouse', 1110, 46.8624, -117.1673, 3, 'A long quartzite ridge above the wheat north of Pullman, pine and fir on its north side and grass on its south.'),
    ('Boistfort Peak', 'peak', 'Willapa Hills', 949, 46.4881, -123.2153, 3, 'High point of the Willapa Hills (also Baw Faw Peak): a logged and replanted forest swell, nothing like a peak.'),
    ('Capitol Peak', 'peak', 'Black Hills', 810, 46.9730, -123.1393, 3, 'The antenna-topped summit of the Black Hills, the logged forest hills just west of Olympia.'),
    ('Badger Mountain', 'butte', 'Rattlesnake Hills', 481, 46.2343, -119.3137, 3, 'A bare grass hill at the edge of Richland and Kennewick, walked by half the Tri-Cities.'),
]

# name, the road it carries (as roads.json calls it), true height (m), lat, lon
PASSES = [
    ('Snoqualmie Pass', 'I-90', 921, 47.4281, -121.4136),
    ('Stevens Pass', 'US-2', 1238, 47.7462, -121.0890),
    ('White Pass', 'US-12', 1372, 46.6385, -121.3905),
    ('Chinook Pass', 'SR-410', 1655, 46.8725, -121.5157),
    ('Cayuse Pass', 'SR-410', 1425, 46.8674, -121.5387),
    ('Rainy Pass', 'SR-20', 1480, 48.5183, -120.7354),
    ('Washington Pass', 'SR-20', 1669, 48.5233, -120.6550),
    ('Loup Loup Pass', 'SR-20', 1225, 48.3907, -119.8793),
    ('Wauconda Pass', 'SR-20', 1314, 48.7261, -118.9594),
    ('Sherman Pass', 'SR-20', 1699, 48.6075, -118.4794),            # the highest pass in the state kept open all year
    ('Blewett Pass', 'US-97', 1250, 47.3350, -120.5790),
    ('Satus Pass', 'US-97', 947, 45.9843, -120.6536),
    ('Disautel Pass', 'SR-155', 991, 48.2819, -119.1436),           # the highway's broad top, 3 km long; the gap the old maps call by this name is 10 km north-west and lower
    ('Ryegrass Summit', 'I-90', 773, 46.9433, -120.2021),
    ('Manastash Ridge', 'I-82', 814, 46.8787, -120.4237),
    ('Umtanum Ridge', 'I-82', 706, 46.7710, -120.3746),
    ('Tiger Mountain Summit', 'SR-18', 419, 47.4658, -121.9337),
    ('Alpowa Summit', 'US-12', 849, 46.4361, -117.4262),            # not a gap: US-12 climbs over a spur of the Blue Mountains between Pomeroy and Clarkston
]

# rivers of the dams below that water.json has not got (its rivers are the main stems): a dam on one of these, or on
# no river at all (None), names its lake as well
NOT_IN_WATER = {'Chelan River', 'Kachess River', 'Cle Elum River', 'Tieton River', 'North Fork Skokomish River'}
# name, river, lat, lon, a line for the map-maker, and now and then: lake = the reservoir of its own in water.json
# (the dam must stand where the river leaves it, or at least on its shore), out = True (outside Washington)
DAMS = [
    ('Grand Coulee Dam', 'Columbia River', 47.9567, -118.9817, 'The biggest dam and power station in the United States (1942): a concrete wall 1.6 km long and 168 m high holding Lake Roosevelt, with pumps that lift water into Banks Lake for the Columbia Basin Project.'),
    ('Chief Joseph Dam', 'Columbia River', 47.9953, -119.6333, 'A concrete dam 1.8 km long at Bridgeport, second only to Grand Coulee in American hydropower; it has no fish ladder, so salmon go no further up the Columbia.'),
    ('Wells Dam', 'Columbia River', 47.9469, -119.8650, "Douglas County's dam between Pateros and Chelan: powerhouse, spillway and fish ladders built into one block."),
    ('Rocky Reach Dam', 'Columbia River', 47.5331, -120.2950, "Chelan County's dam 11 km above Wenatchee; Lake Entiat backs up behind it to Wells."),
    ('Rock Island Dam', 'Columbia River', 47.3425, -120.0936, 'The first dam built across the Columbia (1933), a low one just below Wenatchee.'),
    ('Wanapum Dam', 'Columbia River', 46.8750, -119.9706, "Grant County's dam below Vantage; its pool floods the canyon under the I-90 bridge."),
    ('Priest Rapids Dam', 'Columbia River', 46.6444, -119.9100, "Grant County's dam at the head of the Hanford Reach, the last free-flowing stretch of the river."),
    ('McNary Dam', 'Columbia River', 45.9361, -119.2978, 'Lock and dam at Umatilla, shared with Oregon; Lake Wallula backs up past the Tri-Cities and into the Snake.'),
    ('John Day Dam', 'Columbia River', 45.7150, -120.6936, 'Lock and dam with one of the highest lock lifts in the world (34 m); Lake Umatilla runs 120 km behind it.'),
    ('The Dalles Dam', 'Columbia River', 45.6144, -121.1344, 'Lock and dam at the dry east end of the Gorge; its pool drowned Celilo Falls, the great tribal fishery, in 1957.'),
    ('Bonneville Dam', 'Columbia River', 45.6442, -121.9406, 'The lowest dam on the Columbia (1938), in the heart of the Gorge: fish ladders, a hatchery and the first of the eight locks that take barges up to Lewiston.'),
    ('Ice Harbor Dam', 'Snake River', 46.2497, -118.8797, 'The lowest of the four lower Snake dams, 16 km above the Columbia; the four make Lewiston a seaport and are the dams argued over for the sake of salmon.'),
    ('Lower Monumental Dam', 'Snake River', 46.5636, -118.5383, 'The second of the lower Snake dams, in a bare basalt canyon below the mouth of the Palouse.'),
    ('Little Goose Dam', 'Snake River', 46.5847, -118.0261, 'The third of the lower Snake dams, near Starbuck.'),
    ('Lower Granite Dam', 'Snake River', 46.6606, -117.4283, 'The uppermost of the four lower Snake dams; its pool reaches Clarkston and Lewiston.'),
    ('Ross Dam', 'Skagit River', 48.7319, -121.0672, "Seattle City Light's 165 m concrete arch; Ross Lake behind it reaches 37 km to Canada.", {'lake': 'Ross Lake'}),
    ('Diablo Dam', 'Skagit River', 48.7142, -121.1314, 'A 119 m arch dam (1930), the tallest in the world when built; jade-green Diablo Lake behind it.', {'lake': 'Diablo Lake'}),
    ('Gorge Dam', 'Skagit River', 48.6978, -121.2083, "The lowest of Seattle's three Skagit dams, above Newhalem."),
    ('Upper Baker Dam', 'Baker River', 48.6492, -121.6908, "Puget Sound Energy's dam that holds Baker Lake under Mount Baker.", {'lake': 'Baker Lake'}),
    ('Lower Baker Dam', 'Baker River', 48.5478, -121.7414, 'An arch dam of 1925 in a slot canyon at Concrete, holding Lake Shannon.', {'lake': 'Lake Shannon'}),
    ('Boundary Dam', 'Pend Oreille River', 48.9872, -117.3478, "Seattle City Light's arch dam in a slot canyon of the Pend Oreille, 1.6 km short of Canada: the biggest of the city's power plants."),
    ('Box Canyon Dam', 'Pend Oreille River', 48.7806, -117.4136, "Pend Oreille County's low dam at Ione."),
    ('Albeni Falls Dam', 'Pend Oreille River', 48.1797, -116.9997, 'The dam just inside Idaho that holds the level of Lake Pend Oreille.', {'out': True}),
    ('Long Lake Dam', 'Spokane River', 47.8369, -117.8394, 'A power dam of 1915, then the highest spillway in the world; Long Lake (Lake Spokane) reaches 37 km back toward Spokane.'),
    ('Little Falls Dam', 'Spokane River', 47.8300, -117.9183, 'A small power dam of 1910 just below Long Lake, at the edge of the Spokane Reservation.'),
    ('Nine Mile Dam', 'Spokane River', 47.7747, -117.5444, 'A power dam of 1908 nine miles below Spokane.'),
    ('Lake Chelan Dam', 'Chelan River', 47.8347, -120.0128, 'A low dam at Chelan that raised the natural lake 6 m; below it the Chelan River drops 120 m to the Columbia in 6 km.', {'lake': 'Lake Chelan'}),
    ('Dry Falls Dam', None, 47.6200, -119.3069, 'The earth dam at Coulee City that closes the south end of Banks Lake, the feeder reservoir in the upper Grand Coulee; US-2 runs along its top.', {'lake': 'Banks Lake'}),
    ("O'Sullivan Dam", 'Crab Creek', 46.9836, -119.2725, "One of the longest earth dams in the country (5.6 km) across Crab Creek; Potholes Reservoir behind it collects the Columbia Basin Project's used water to use again.", {'lake': 'Potholes Reservoir'}),
    ('Keechelus Dam', 'Yakima River', 47.3225, -121.3394, 'The earth dam that raised Keechelus Lake, the first lake I-90 passes east of Snoqualmie Pass, to store water for the Yakima Valley.', {'lake': 'Keechelus Lake'}),
    ('Kachess Dam', 'Kachess River', 47.2619, -121.2011, 'The earth dam that raised Kachess Lake, the second of the three Yakima headwater reservoirs.', {'lake': 'Kachess Lake'}),
    ('Cle Elum Dam', 'Cle Elum River', 47.2456, -121.0733, 'The earth dam that raised Cle Elum Lake, the biggest of the Yakima headwater reservoirs.', {'lake': 'Cle Elum Lake'}),
    ('Roza Dam', 'Yakima River', 46.7494, -120.4656, 'A diversion dam in the Yakima River Canyon feeding the Roza Canal, which waters 29,000 hectares of the Yakima Valley.'),
    ('Tieton Dam', 'Tieton River', 46.6567, -121.1278, 'The earth dam that holds Rimrock Lake below White Pass, more storage for the Yakima Valley.', {'lake': 'Rimrock Lake'}),
    ('Howard Hanson Dam', 'Green-Duwamish River', 47.2769, -121.7836, "The flood dam on the Green River that keeps the Kent valley dry and stores Tacoma's drinking water, in a closed watershed.", {'lake': 'Howard A. Hanson Reservoir'}),
    ('Mud Mountain Dam', 'White River', 47.1392, -121.9317, 'A flood dam on the White River above Enumclaw, empty most of the year; the highest earth and rock dam in the world when finished in 1948.'),
    ('Alder Dam', 'Nisqually River', 46.8017, -122.3103, "Tacoma's arch dam on the Nisqually by Elbe, with the small LaGrande Dam just below it; Alder Lake behind.", {'lake': 'Alder Lake'}),
    ('Mossyrock Dam', 'Cowlitz River', 46.5347, -122.4258, "The tallest dam in Washington (185 m), Tacoma's concrete arch holding Riffe Lake.", {'lake': 'Riffe Lake'}),
    ('Mayfield Dam', 'Cowlitz River', 46.5033, -122.5914, "Tacoma's lower dam on the Cowlitz, below Mossyrock, holding Mayfield Lake.", {'lake': 'Mayfield Lake'}),
    ('Swift Dam', 'Lewis River', 46.0611, -122.2000, "An earth dam 156 m high under Mount St. Helens' south side, among the tallest of its kind when built (1958); Swift Reservoir behind it.", {'lake': 'Swift Reservoir'}),
    ('Yale Dam', 'Lewis River', 45.9636, -122.3344, 'The middle one of the three Lewis River power dams, holding Yale Lake.', {'lake': 'Yale Lake'}),
    ('Merwin Dam', 'Lewis River', 45.9567, -122.5553, 'The lowest and oldest (1931) of the Lewis River dams, a concrete arch holding Lake Merwin.', {'lake': 'Lake Merwin'}),
    ('Cushman Dam', 'North Fork Skokomish River', 47.4178, -123.2228, "Tacoma's dam of 1926 holding Lake Cushman in the south-east corner of the Olympics.", {'lake': 'Lake Cushman'}),
]

# name, kind, where, rough size (km: a radius, or None), a line for the map-maker, the test it must pass, and now and
# then out = True. Where is (lat, lon), or a list of them for a long thing (a coulee's list is in the map's km, laid
# on the guide), or ('river', name, from, to): the stretch of that river's centreline between the points nearest two
# places.
# Tests: 'land' on Washington's land; 'shore' on the land or within 0.3 km of it, its first point on the land (a sand
# spit, which the land layer draws thin or not at all); 'river:NAME' within 1 km of that river's centreline (and moved
# onto it); 'road:REF' within 0.5 km of that road and on water or shore (a bridge: moved onto the road); 'lake:NAME'
# on or within 1.5 km of that lake; 'low' lower than the highest ground 5 km round by 80 m or more (a coulee: each
# point is first settled on the lowest ground within 1.5 km); '' only inside the map.
FEATURES = [
    ('Columbia River Gorge', 'gorge', ('river', 'Columbia River', (45.5826, -122.3534), (45.6860, -120.8170)), None, "The Columbia's sea-level cut straight through the Cascades, from Washougal to Maryhill: 130 km of basalt walls up to 1,200 m high, rain forest and waterfalls at the west end, bunchgrass and oak at the east, and a wind that never stops.", 'river:Columbia River'),
    ('Hanford Reach', 'reach', ('river', 'Columbia River', (46.6444, -119.9100), (46.3450, -119.2620)), None, 'The last free-flowing stretch of the Columbia in the United States: 80 km from Priest Rapids past the White Bluffs and the old reactors to Richland, where the fall chinook still spawn in the gravel.', 'river:Columbia River'),
    ('Yakima River Canyon', 'canyon', ('river', 'Yakima River', (46.9200, -120.5000), (46.6900, -120.4700)), None, 'The Yakima cuts a winding canyon 30 km long straight through Manastash and Umtanum ridges between Ellensburg and Selah: basalt walls, bighorn sheep, hawks, drift boats.', 'river:Yakima River'),
    ('Grand Coulee', 'coulee', [(141.2, -74.0), (135.7, -73.0), (130.6, -68.0), (128.9, -62.0), (125.2, -56.0), (121.6, -50.0), (120.2, -44.0), (119.0, -39.5), (114.7, -37.3), (108.3, -32.4), (103.6, -27.5), (103.1, -22.5), (104.2, -17.5), (104.7, -14.6)], None, "The Ice Age Columbia's abandoned bed, a flat-floored trench 80 km long with basalt walls up to 270 m: the upper half now holds Banks Lake, Dry Falls stands in the middle, and a chain of lakes runs down the lower half to Soap Lake.", 'low'),
    ('Moses Coulee', 'coulee', [(95.0, -46.2), (90.75, -37.0), (87.75, -30.0), (84.0, -25.0), (79.5, -22.0), (75.75, -20.25), (71.75, -13.75), (67.25, -8.25), (62.25, -2.75)], None, 'The second great flood channel across the Waterville Plateau, dry and nearly empty: a sagebrush floor between basalt walls from Jameson Lake down to the Columbia below Rock Island.', 'low'),
    ('Dry Falls', 'falls', (47.6072, -119.3644), 2.5, 'The skeleton of the greatest waterfall known: a horseshoe of basalt cliffs 5.5 km wide and 120 m high cut by the Ice Age floods, now dry above a few small lakes.', ''),
    ('Steamboat Rock', 'butte', (47.8640, -119.1260), 1.5, 'A flat-topped basalt butte 250 m high standing in Banks Lake in the upper Grand Coulee, once an island in the flood river.', 'lake:Banks Lake'),
    ('Channeled Scablands', 'scabland', (47.2000, -118.0000), 30, 'Ice Age flood country: black basalt scoured bare into buttes, dry channels, rock basins and pothole lakes, in braided tracts among the wheat from Spokane to the Snake.', ''),
    ('Drumheller Channels', 'scabland', (46.9700, -119.2000), 6, 'The most tangled scabland of all, a maze of buttes and channels below Potholes Reservoir.', ''),
    ('Frenchman Coulee', 'coulee', (47.0300, -119.9800), 3, 'A short dry cataract canyon west of George, its basalt columns climbed by rock climbers and a waterfall in it in spring.', ''),
    ('Wallula Gap', 'gap', (46.0300, -118.9400), 2, 'The 2 km gateway in the Horse Heaven Hills through which the whole Columbia, and once the Ice Age floods, must squeeze; the Twin Sisters rock pillars stand on its east wall.', 'river:Columbia River'),
    ('White Bluffs', 'bluffs', (46.6700, -119.4400), 8, "Pale bluffs of old lake silt 150 m high along the east bank of the Hanford Reach.", 'river:Columbia River'),
    ('Palouse Falls', 'falls', (46.6635, -118.2236), None, 'The Palouse River drops 60 m into a round basalt bowl in bare scabland: the state waterfall, the last falls still running on the path of the Ice Age floods.', 'river:Palouse River'),
    ('Snoqualmie Falls', 'falls', (47.5417, -121.8375), None, 'An 82 m curtain of water below the town of Snoqualmie, with a lodge on the brink: the most visited waterfall in the state.', 'river:Snoqualmie River'),
    ('Spokane Falls', 'falls', (47.6612, -117.4253), None, 'The Spokane River falls in two steps through the middle of downtown Spokane, beside Riverfront Park.', 'river:Spokane River'),
    ('Kettle Falls', 'falls', (48.6297, -118.1150), None, 'The great salmon fishery of the upper Columbia, where the tribes gathered for thousands of years: under Lake Roosevelt since 1940, beside the town that took its name.', 'river:Columbia River'),
    ('Multnomah Falls', 'falls', (45.5762, -122.1158), None, "Oregon's 189 m two-step waterfall on the south wall of the Gorge.", '', {'out': True}),
    ('Beacon Rock', 'rock', (45.6287, -122.0217), 0.3, 'A basalt plug 258 m high, the core of an old volcano, alone on the north bank of the Columbia below Bonneville; a trail of switchbacks and railings climbs it.', 'land'),
    ('Cape Flattery', 'cape', (48.3831, -124.7144), None, 'The north-west tip of the lower 48: sea cliffs and caves on the Makah Reservation, with Tatoosh Island and its lighthouse just offshore.', 'land'),
    ('Cape Alava', 'cape', (48.1640, -124.7270), None, 'The westernmost point of the lower 48, on the roadless Olympic coast: reached by a boardwalk through the forest from Lake Ozette.', 'land'),
    ('Cape Disappointment', 'cape', (46.2790, -124.0480), None, 'The basalt headland on the north side of the mouth of the Columbia, with two lighthouses over the bar, the graveyard of the Pacific.', 'land'),
    ('Dungeness Spit', 'spit', [(48.1420, -123.1900), (48.1650, -123.1550), (48.1750, -123.1330), (48.1817, -123.1103)], None, 'One of the longest natural sand spits in the world, 9 km out into the Strait of Juan de Fuca, with a lighthouse near its tip.', 'shore'),
    ('Long Beach Peninsula', 'spit', [(46.3300, -124.0520), (46.3523, -124.0543), (46.4900, -124.0450), (46.6000, -124.0450), (46.6400, -124.0500)], None, 'A sand finger 45 km long and 3 km wide between the Pacific and Willapa Bay: one unbroken beach, cranberry bogs and oyster towns behind it, Leadbetter Point at its tip.', 'land'),
    ('Point Roberts', 'exclave', (48.9854, -123.0780), 2.5, 'The tip of a Canadian peninsula cut off by the 49th parallel: 12 square km of Washington reached by land only through British Columbia.', 'land'),
    ('San Juan Islands', 'islands', (48.5700, -122.9700), 22, 'An archipelago of some 170 named islands of rock, fir and madrona between the mainland and Vancouver Island, in the rain shadow of the Olympics; reached by ferry from Anacortes.', 'land'),
    ('Orcas Island', 'island', (48.6500, -122.9200), 11, 'The biggest and highest of the San Juans, shaped like a horseshoe round East Sound.', 'land'),
    ('San Juan Island', 'island', (48.5300, -123.0800), 12, 'The island of Friday Harbor, the county seat; orcas pass close under its west shore.', 'land'),
    ('Lopez Island', 'island', (48.4800, -122.8900), 10, 'The flattest and most farmed of the San Juans.', 'land'),
    ('Whidbey Island', 'island', (48.1200, -122.5800), 29, 'A crooked island 60 km long that walls Puget Sound off from the Strait: farms, bluffs and a naval air station, joined to the north by the Deception Pass bridge.', 'land'),
    ('Camano Island', 'island', (48.1800, -122.5000), 13, 'The wooded island between Whidbey and the mainland, reached by a short bridge at Stanwood.', 'land'),
    ('Fidalgo Island', 'island', (48.4600, -122.6200), 9, 'The island of Anacortes, split from the mainland only by the Swinomish Channel.', 'land'),
    ('Bainbridge Island', 'island', (47.6500, -122.5300), 8, 'The wooded island straight across from Seattle, 35 minutes by ferry.', 'land'),
    ('Vashon Island', 'island', (47.4200, -122.4600), 10, 'The rural island between Seattle and Tacoma, reached only by ferry.', 'land'),
    ('Mercer Island', 'island', (47.5700, -122.2200), 4, 'The island in Lake Washington that I-90 crosses on floating bridges.', 'land'),
    ('Deception Pass', 'bridge', (48.4063, -122.6446), None, 'A narrow tide race between Whidbey and Fidalgo islands under a high steel bridge of 1935 that carries SR-20.', 'road:SR-20'),
    ('Tacoma Narrows', 'bridge', (47.2690, -122.5517), None, "The 1.5 km strait between Tacoma and the Kitsap Peninsula and its twin suspension bridges, successors of 'Galloping Gertie', which shook itself apart in 1940.", 'road:SR-16'),
    ('Hood Canal Bridge', 'bridge', (47.8600, -122.6250), None, 'A floating bridge 2 km long carrying SR-104 across the mouth of Hood Canal, the road from Kitsap to the Olympic Peninsula; it draws open for submarines.', 'road:SR-104'),
    ('Lake Washington floating bridges', 'bridge', (47.5894, -122.2696), None, 'I-90 crosses Lake Washington to Mercer Island on two concrete pontoon bridges; SR-520, 6 km north, crosses on the longest floating bridge in the world.', 'road:I-90'),
    ('Vantage Bridge', 'bridge', (46.9429, -119.9708), None, 'Where I-90 crosses the Columbia, on a steel bridge over the drowned canyon at Vantage.', 'road:I-90'),
    ('Astoria-Megler Bridge', 'bridge', (46.2128, -123.8607), None, "6.5 km of trestle and steel truss carrying US-101 across the mouth of the Columbia to Astoria, Oregon.", 'road:US-101'),
    ('Interstate Bridge', 'bridge', (45.6163, -122.6758), None, 'The pair of lift bridges that carry I-5 over the Columbia between Vancouver and Portland.', 'road:I-5'),
    ('Bridge of the Gods', 'bridge', (45.6622, -121.9010), None, 'A steel bridge at Cascade Locks on the site of the landslide that once dammed the Columbia; the Pacific Crest Trail crosses the river on it.', 'river:Columbia River'),
    ('Hoh Rain Forest', 'forest', (47.8606, -123.9348), 8, 'Temperate rain forest in the Hoh valley: three and a half metres of rain a year, Sitka spruce and hemlock 70 m tall hung with moss, elk on the river flats.', ''),
    ('Hurricane Ridge', 'viewpoint', (47.9695, -123.4985), None, 'Subalpine meadows at 1,600 m, 27 km by road above Port Angeles, looking straight into the heart of the Olympics.', ''),
    ('Ruby Beach', 'beach', (47.7108, -124.4120), None, 'Sea stacks, drift logs and dark sand on the wild Olympic coast, beside US-101.', 'land'),
    ('The Enchantments', 'basin', (47.4810, -120.7960), 4, "A high granite basin of small lakes and tarns under the spires of the Stuart Range, golden with larch in October; entry is by lottery.", ''),
    ('Leavenworth', 'town', (47.5962, -120.6615), None, "A timber town rebuilt in the 1960s as a Bavarian alpine village, at the mouth of the Wenatchee River's canyon under the Enchantments.", ''),
    ('Stehekin', 'village', (48.3093, -120.6565), None, 'A village of about 75 people at the head of Lake Chelan with no road to it: reached by boat, floatplane or on foot.', 'lake:Lake Chelan'),
    ('Artist Point', 'viewpoint', (48.8463, -121.6925), None, 'The end of the Mount Baker Highway at about 1,550 m, between Baker and Shuksan; the ski area just below holds the world record for snow in one winter (29 m, 1998-99).', ''),
    ('Paradise', 'site', (46.7860, -121.7355), None, "The flower meadows on Rainier's south flank at 1,650 m: the park's main trailhead, and one of the snowiest places on earth where snow is measured.", ''),
    ('Sunrise', 'site', (46.9146, -121.6420), None, 'The highest point reached by road in Mount Rainier National Park (1,950 m), facing the Emmons Glacier.', ''),
    ('St Helens blast zone', 'blast zone', (46.2850, -122.1800), 12, 'Some 600 square km north of the crater flattened, scorched and buried on 18 May 1980: a grey pumice plain, hillsides of combed-down trunks, now greening with lupine, alder and elk; left to mend itself as a National Volcanic Monument.', ''),
    ('Spirit Lake', 'lake', (46.2730, -122.1350), 2.5, "The lake at the volcano's north foot, raised 60 m by the landslide and still carrying a floating raft of logs from 1980.", 'lake:Spirit Lake'),
    ('Johnston Ridge Observatory', 'viewpoint', (46.2752, -122.2167), None, 'Faces straight into the crater from 8 km away: named for the volcanologist who died on this ridge in 1980.', ''),
    ('Ape Cave', 'cave', (46.1080, -122.2110), None, "A lava tube 4 km long on St. Helens' south flank, the longest in the lower 48.", ''),
    ('Space Needle', 'landmark', (47.6205, -122.3493), None, "The 184 m tower built for the 1962 World's Fair, at Seattle Center just north of downtown.", ''),
    ('Hiram M. Chittenden Locks', 'site', (47.6655, -122.3972), None, 'The Ballard Locks: where boats, and salmon by a fish ladder, pass between Puget Sound and the fresh water of Lake Union and Lake Washington.', ''),
    ('Boeing Everett Factory', 'site', (47.9247, -122.2710), None, 'The largest building in the world by volume, where Boeing assembles its wide-body jets beside Paine Field.', ''),
    ('State Capitol', 'site', (47.0358, -122.9048), None, 'The Legislative Building in Olympia: a stone dome 87 m high above Capitol Lake and the head of Budd Inlet.', ''),
    ('Peace Arch', 'monument', (49.0021, -122.7565), None, 'A white arch 20 m high (1921) standing exactly on the border at Blaine, where I-5 ends and British Columbia begins.', ''),
    ('Fort Vancouver', 'historic site', (45.6258, -122.6561), None, "The Hudson's Bay Company's headquarters on the Columbia from 1825, rebuilt as a palisaded fort in today's Vancouver.", ''),
    ('Mima Mounds', 'site', (46.9050, -123.0480), None, 'A prairie of thousands of evenly spaced grassy mounds 2 m high, their origin still argued over.', ''),
    ('Ginkgo Petrified Forest', 'site', (46.9550, -119.9900), None, 'Petrified logs of ginkgo and fifty other kinds of tree in the basalt at Vantage, where I-90 comes down to the Columbia.', ''),
    ('Gorge Amphitheatre', 'site', (47.1016, -119.9958), None, "An outdoor concert bowl for 27,000 on the rim of the Columbia's canyon near George, the stage set against the river and its cliffs.", ''),
    ('Wild Horse Wind Farm', 'wind farm', (47.0200, -120.2000), 6, 'A hundred and fifty white turbines along the bare ridge of Whiskey Dick Mountain east of Ellensburg, in sight of I-90.', ''),
    ('Hanford B Reactor', 'site', (46.6303, -119.6474), None, "The world's first full-size plutonium reactor (1944): a windowless concrete block on the south bank of the Columbia, now part of the Manhattan Project National Historical Park.", ''),
    ('LIGO Hanford Observatory', 'site', (46.4551, -119.4075), None, 'One of the two detectors that first heard gravitational waves (2015): an L of two vacuum tubes each 4 km long, lying on the Hanford steppe.', ''),
    ('Whitman Mission', 'historic site', (46.0400, -118.4600), None, 'Waiilatpu, the mission of 1836 on the Oregon Trail west of Walla Walla, where the Cayuse killed the Whitmans in 1847.', ''),
    ('Maryhill Stonehenge', 'monument', (45.6940, -120.8060), None, 'A full-size concrete Stonehenge, a memorial of the First World War, on the bare bluff above the Columbia at Maryhill.', ''),
]

# name, kind, ring (hand-drawn over the land-cover picture, in the map's km: 8 to 24 points), a note saying what grows
# or stands there and what it looks like from the air, and what the cover inside must be (words, and the test on the
# shares; open = shrub + grass, which is how WorldCover sees sagebrush, bunchgrass, pasture and hay)
REGIONS = [
    ('Palouse', 'farmland', [(246, -12), (264, -20), (284, -18), (298, -6), (304, 12), (305, 40), (303, 66), (296, 84), (280, 80), (266, 70), (250, 64), (234, 70), (220, 72), (214, 60), (220, 40), (230, 22), (238, 4)],
     'Rolling loess hills like dunes, every one of them ploughed: winter wheat, lentils, peas and chickpeas, green in May and gold in August, with a few pines only on the buttes and along the creeks. From the air a quilt of curved stripes with no flat ground and hardly a tree.',
     ('mostly crop', lambda s: s['crop'] >= 0.5 and s['tree'] <= 0.15)),
    ('Big Bend wheat country', 'farmland', [(122, -62), (140, -72), (160, -66), (185, -62), (208, -58), (228, -52), (238, -36), (226, -18), (210, -2), (206, 20), (190, 34), (170, 30), (152, 22), (138, 6), (128, -12), (112, -30), (120, -46)],
     'The dry plateau inside the big bend of the Columbia (Lincoln and Adams counties): square miles of wheat and summer fallow in broad gold and brown strips, grain elevators at the railway sidings, cut by scabland channels of grey sagebrush and black rock.',
     ('about half crop, the rest open', lambda s: s['crop'] >= 0.45 and s['tree'] <= 0.05)),
    ('Waterville Plateau', 'plateau', [(62, -62), (75, -80), (95, -85), (112, -80), (122, -68), (117, -50), (113, -38), (104, -22), (92, -18), (78, -22), (64, -30), (56, -40), (55, -52)],
     'A high cold tableland (750 to 850 m) between the Columbia and Grand Coulee: dryland wheat in great squares, glacial boulders as big as houses left in the fields, hardly a tree; Moses Coulee cuts it in two.',
     ('about half crop, the rest open', lambda s: s['crop'] >= 0.45 and s['tree'] <= 0.05)),
    ('Columbia Basin Project', 'farmland', [(66, -2), (82, -12), (100, -14), (116, -6), (128, 6), (142, 22), (148, 42), (146, 62), (152, 82), (150, 98), (140, 108), (130, 100), (122, 82), (116, 64), (104, 58), (88, 62), (74, 60), (72, 48), (66, 32), (64, 12)],
     "Desert watered from Grand Coulee Dam by canal (Quincy, Moses Lake, Othello, down to Pasco): green circles a half mile across under centre pivots, potatoes, corn, alfalfa, onions, apples and vines, set in grey sagebrush with the bare Frenchman Hills and Saddle Mountains standing through it.",
     ('crop and open in equal parts', lambda s: s['crop'] >= 0.35 and s['tree'] <= 0.1)),
    ('Yakima Valley', 'valley', [(6, 64), (16, 58), (28, 61), (35, 70), (46, 76), (38, 81), (32, 83), (46, 88), (60, 94), (76, 100), (92, 105), (106, 107), (103, 112), (88, 120), (74, 119), (60, 113), (46, 110), (30, 103), (12, 100), (6, 92), (20, 86), (24, 80), (10, 80), (2, 72)],
     'An irrigated valley floor between bare brown ridges, from Naches and Selah down to Benton City: apple, cherry and pear orchards, most of the hops grown in the United States on tall trellises, vineyards, mint, dairies, fruit warehouses in every town.',
     ('a third or more crop, orchard (read as tree) and town', lambda s: s['crop'] + s['tree'] + s['built'] >= 0.35)),
    ('Wenatchee Valley', 'valley', [(13, -39), (22, -35), (32, -31.5), (40, -27), (46, -20), (51, -12), (62, -7), (61, -3), (48, -8), (40, -16), (34, -24), (22, -29), (13, -33)],
     "The narrow valley of the Wenatchee River from Leavenworth to the Columbia: apple and pear orchards on every bench and terrace under dry pine and sagebrush hills, with Wenatchee, 'apple capital of the world', at its mouth.",
     ('orchard (read as tree) and town a third or more', lambda s: s['tree'] + s['built'] + s['crop'] >= 0.33)),
    ('Okanogan Valley', 'valley', [(104, -192), (112, -192), (114, -175), (113, -160), (111, -140), (109, -125), (105, -108), (99, -92), (88, -87), (84, -92), (93, -99), (99, -112), (101, -128), (103, -145), (105, -162), (103, -178)],
     'A long dry trench from the Canadian border to the Columbia: apple, cherry and pear orchards on the river benches from Oroville to Brewster, hay on the bottom, sagebrush hills and scattered pine either side.',
     ('open country with some orchard and crop, not forest', lambda s: s['tree'] <= 0.3 and s['grass'] + s['shrub'] + s['crop'] >= 0.6)),
    ('Methow Valley', 'valley', [(38, -150), (46, -146), (54, -133), (58, -120), (62, -108), (70, -92), (66, -89), (58, -100), (52, -116), (48, -128), (40, -140), (34, -146)],
     'A sunny mountain valley on the dry side of the North Cascades (Mazama, Winthrop, Twisp): hay meadows and old ranches on the floor, bitterbrush and ponderosa pine on the slopes, ski trails in winter.',
     ('open valley floor between forest slopes', lambda s: s['grass'] + s['shrub'] + s['crop'] >= 0.4)),
    ('Kittitas Valley', 'valley', [(10, 16), (22, 14), (36, 18), (46, 26), (44, 36), (32, 40), (22, 38), (12, 28)],
     'A wide windy basin round Ellensburg, walled by the Wenatchee Mountains and Manastash Ridge: irrigated timothy hay sold to racing stables overseas, cattle, wind turbines on the ridges to the east.',
     ('hay (read as grass) and crop, hardly a tree', lambda s: s['grass'] + s['shrub'] + s['crop'] >= 0.8 and s['tree'] <= 0.15)),
    ('Skagit Valley', 'valley', [(-124, -149), (-113, -149), (-104, -140), (-104, -128), (-107, -116), (-116, -113), (-123, -118), (-125.5, -126), (-121.5, -133), (-121.5, -141)],
     "The Skagit's flat green delta behind sea dikes, round Mount Vernon and La Conner: fields of tulips and daffodils in April, vegetable seed, berries and potatoes, dairy pasture, snow geese and swans in winter.",
     ('fields and pasture, not forest', lambda s: s['crop'] + s['grass'] >= 0.5 and s['tree'] <= 0.35)),
    ('Nooksack lowland', 'farmland', [(-140, -192), (-118, -192), (-96, -192), (-98, -180), (-108, -172), (-122, -168), (-134, -172), (-142, -182)],
     'The flat plain against the border round Lynden: raspberries and blueberries in long rows, dairy pasture and silage corn, a tidy Dutch town, Mount Baker standing over it.',
     ('pasture and berry fields among woods', lambda s: s['crop'] + s['grass'] >= 0.4)),
    ('Walla Walla Valley', 'valley', [(158, 126), (172, 116), (190, 112), (206, 116), (214, 128), (210, 140), (198, 150), (182, 148), (166, 140)],
     'A sheltered basin at the foot of the Blue Mountains, running on into Oregon: wheat on the rolling hills round it, and on the floor vineyards, sweet onions, orchards and the old town of Walla Walla.',
     ('mostly crop', lambda s: s['crop'] >= 0.5)),
    ('Horse Heaven Hills', 'farmland', [(40, 130), (60, 124), (80, 124), (100, 116), (112, 124), (128, 133), (143, 138), (138, 146), (120, 150), (100, 152), (80, 156), (60, 162), (45, 160), (38, 145)],
     'A high treeless swell between the Yakima Valley and the Columbia: dryland wheat in huge strips on top, lines of wind turbines along the crest, vineyards and pivot circles on the slope down to the river.',
     ('crop and open grass, no forest', lambda s: s['crop'] >= 0.35 and s['grass'] + s['shrub'] >= 0.3 and s['tree'] <= 0.05)),
    ('Channeled Scablands', 'steppe', [(248, -32), (258, -22), (250, -5), (236, 12), (224, 30), (214, 48), (206, 62), (196, 62), (198, 45), (205, 25), (212, 8), (222, -8), (232, -22)],
     'The biggest of the flood tracts, from Cheney south-west to the Snake: the soil stripped to black basalt, a tangle of buttes, mesas, dry cataracts and long pothole lakes, grazed sagebrush and bunchgrass with pine at the Cheney end, wheat hills left standing like islands in it.',
     ('open range, little crop', lambda s: s['grass'] + s['shrub'] >= 0.6)),
    ('Hanford Site', 'steppe', [(80, 72), (88.5, 69.5), (94.8, 70), (98.5, 67), (103, 61), (105.5, 62), (108, 66.5), (111.5, 70), (112.5, 74), (117, 79), (121.5, 84), (122, 93), (122, 102), (115, 105), (104, 104), (97, 98), (88, 93), (80, 86)],
     "1,500 square km of fenced sagebrush and sand inside the bend of the Columbia, kept empty since 1943 to make plutonium: nine dead reactors along the river, tank farms and a waste plant on the central plateau, and the least disturbed shrub-steppe left in the state.",
     ('open and bare, no crop to speak of', lambda s: s['grass'] + s['shrub'] + s['bare'] >= 0.8 and s['crop'] <= 0.1)),
    ('Yakima Training Center', 'steppe', [(38, 40), (52, 40), (66, 40), (70, 50), (70, 66), (60, 72), (48, 72), (38, 68), (38, 55)],
     "The Army's firing range between I-82 and the Columbia: 1,300 square km of unbroken sagebrush and bunchgrass over three bare ridges, the biggest stretch of shrub-steppe left in Washington and a home of the sage grouse.",
     ('nearly all open', lambda s: s['grass'] + s['shrub'] >= 0.85)),
    ('Okanogan Highlands', 'highland', [(112, -192), (160, -192), (165, -175), (163, -150), (165, -125), (160, -105), (150, -95), (135, -100), (118, -108), (112, -125), (114, -150), (116, -175)],
     'Rounded mountains and high open valleys between the Okanogan and the Kettle Crest: ponderosa pine, Douglas fir and larch (gold in October) broken by grass parks and cattle range, old gold-mining towns, the Colville Reservation in the south.',
     ('forest with open range', lambda s: s['tree'] >= 0.5 and s['grass'] + s['shrub'] >= 0.2)),
    ('Puget Lowland', 'lowland', [(-125, -192), (-95, -192), (-100, -170), (-112, -150), (-100, -137), (-98, -110), (-86, -85), (-80, -62), (-80, -40), (-88, -20), (-86, 5), (-100, 22), (-108, 40), (-125, 50), (-145, 55), (-165, 40), (-165, 20), (-160, -5), (-150, -30), (-150, -55), (-142, -94), (-138, -125), (-130, -150), (-130, -185)],
     'The low glacial trough between the Olympics and the Cascades, from the border to south of Olympia: salt water running through it in long fingers, low wooded hills and lakes, river-delta farms, and four million people in one strip of city from Everett through Seattle to Tacoma.',
     ('woods, water and the big cities', lambda s: 0.3 <= s['tree'] <= 0.7 and s['built'] >= 0.05 and s['water'] >= 0.1)),
    ('Kitsap Peninsula', 'peninsula', [(-133, -73), (-124, -63), (-127.5, -52), (-128.5, -38), (-124, -30), (-121, -18), (-126, -4), (-134, 2), (-140, -8), (-147, -17), (-153, -27), (-151, -42), (-144, -55), (-137, -66)],
     'Low fir-covered hills between Puget Sound and Hood Canal, cut by bays and inlets: the naval shipyard at Bremerton, the submarine base at Bangor, ferry towns facing Seattle.',
     ('woods between the waters', lambda s: s['tree'] >= 0.5)),
    ('Olympic Peninsula', 'peninsula', [(-250, 28), (-262, -20), (-270, -60), (-292, -100), (-291, -124), (-260, -112), (-225, -98), (-195, -99), (-168, -100), (-142, -96), (-140, -75), (-150, -50), (-156, -25), (-160, -5), (-175, 15), (-195, 22), (-225, 28)],
     'The far north-west corner between the Pacific, the Strait and Hood Canal: a knot of glaciated mountains in the middle, a ring of dark conifer forest and clear-cuts round it, a wild coast of sea stacks, and one road, US-101, all the way round.',
     ('nearly all forest', lambda s: s['tree'] >= 0.75)),
    ('Olympic rain forest valleys', 'forest', [(-262, -70), (-240, -72), (-222, -68), (-212, -45), (-205, -30), (-212, -18), (-232, -15), (-250, -25), (-262, -45), (-266, -60)],
     'The west-facing valleys of the Bogachiel, Hoh, Queets and Quinault: flat gravel floors under Sitka spruce, hemlock and bigleaf maple draped in moss, three to four metres of rain a year, the darkest green on the map.',
     ('all forest', lambda s: s['tree'] >= 0.9)),
    ('Willapa Hills', 'forest', [(-228, 62), (-205, 45), (-180, 42), (-162, 58), (-158, 80), (-158, 105), (-162, 122), (-185, 124), (-210, 118), (-228, 100), (-232, 80)],
     'Low steep hills between the Chehalis River and the Columbia, none over 950 m: industrial timber land, a patchwork of fir plantations of every age and fresh clear-cuts laced with logging roads, hardly a town.',
     ('forest and clear-cuts', lambda s: s['tree'] >= 0.75)),
    ('San Juan Islands', 'islands', [(-178, -158), (-165, -165), (-145, -165), (-138, -150), (-141, -132), (-160, -128), (-172, -135), (-178, -148)],
     'Rocky islands in sheltered water: Douglas fir and red-barked madrona to the shore, dry grass balds on the south slopes, small farms and harbours, ferries threading between.',
     ('wooded islands in salt water', lambda s: s['water'] >= 0.4 and s['tree'] >= 0.5 * (1 - s['water']))),
]

# THE RANGES. Crest points are in the map's km, laid by hand on the guide's ridges and settled by the script.
# A name in the Cascade list is that pass in PASSES: the crest goes through it exactly.
CASCADE_CREST = [                                                      # north to south along the divide
    (2.0, -192.4),                                                    # the border, 49 N: the Skagit on one hand, the Pasayten on the other
    (9.5, -186.0), (11.0, -176.0), (12.3, -166.5),                    # by Holman Pass to Harts Pass
    (12.5, -156.4), (8.0, -147.4), 'Rainy Pass',                      # Methow Pass, Granite Pass
    (2.5, -142.0), (-5.7, -136.5), (-13.5, -132.5),                   # Black Peak, Mount Logan, Cascade Pass
    (-14.0, -123.7), (-11.4, -115.0), (-6.5, -107.0),                 # the Ptarmigan Traverse, Dome Peak, Suiattle Pass
    (-5.5, -97.7), (-9.5, -90.3), (-18.7, -87.0),                     # round the east and south of Glacier Peak
    (-20.5, -77.9), (-22.5, -68.8), (-16.2, -62.0), 'Stevens Pass',   # Indian Pass, Cady Pass
    (-19.0, -42.2), (-25.5, -33.0), (-32.0, -24.3), 'Snoqualmie Pass',    # Mount Daniel, Dutch Miller Gap
    (-42.0, -7.46), (-35.0, -0.96), (-32.5, 9.04),                    # Stampede Pass, Tacoma Pass
    (-39.64, 16.5), (-39.0, 26.74), (-43.0, 36.04), 'Chinook Pass',   # Naches Pass, Norse Peak
    (-43.0, 52.28), (-39.5, 60.98), 'White Pass',
    (-40.5, 80.0), (-41.0, 90.2), (-46.5, 98.7), (-45.0, 108.5),      # the Goat Rocks, Cispus Pass, Potato Hill
    (-46.23, 118.69),                                                 # the top of Mount Adams: the divide goes over it
    (-55.55, 121.0), (-63.05, 126.0), (-68.0, 135.05), (-70.0, 144.55),   # down to the lava plateau, Indian Heaven, Red Mountain
    (-68.5, 154.15), (-65.0, 163.05), (-62.0, 172.0),                 # Big Huckleberry Mountain, down to Dog Mountain on the Columbia
]
CASCADE_NOTE = ('The spine of the state, 440 km along its crest from the border to the Columbia Gorge, and the wall between its two climates: wet '
                'fir and hemlock forest to the west, dry pine and then sagebrush to the east. The crest is the true divide '
                'and runs at 1,500 to 2,400 m, lowest at Snoqualmie Pass (921 m); the five volcanoes stand apart from it, far '
                'higher, except Adams, which sits astride it. North of Snoqualmie Pass the range is a wide sea of sharp '
                'glaciated peaks reaching east to the Okanogan and the Columbia; south of it lower, rounder and forested. '
                'West is measured to the 300 m level of the Puget Lowland, east to the 700 m level of the plateau: the east foot '
                'follows the Okanogan and the Columbia down to Wenatchee, comes in to Leavenworth where the Wenatchee valley '
                'opens, and takes in the Simcoe Mountains south-east of Adams.')

# name, the way it runs ('ns': its feet are measured west and east; 'ew': north and south), its crest (north to
# south, or west to east), the reach of the search for its feet (km), a note
CRESTS = [
    ('Kettle River Range', 'ns', [(187.0, -191.0), (188.25, -182.75), (187.25, -173.75), (182.25, -166.25), (182.75, -157.25), (181.75, -148.25), (182.75, -139.25), (188.25, -131.75), (185.25, -123.25), (180.75, -115.25), (186.25, -107.75), (184.0, -97.5)], 30,
     'One unbroken north-south ridge from the border to the Columbia, between the Sanpoil and Curlew valleys and Lake Roosevelt: rounded tops near 2,100 m, open ridge-top meadows and sagebrush over larch, fir and lodgepole forest, crossed only at Sherman Pass.'),
    ('Selkirk Mountains', 'ns', [(258.75, -184.25), (254.75, -175.75), (253.75, -166.75), (252.25, -157.75), (256.75, -149.25), (255.75, -140.25), (255.25, -131.25), (255.75, -122.25), (250.75, -114.75), (253.75, -106.25), (251.5, -97.0)], 30,
     "The crest drawn is the forested range between the Colville valley and the Pend Oreille River, from Abercrombie Mountain south over Calispell Peak: the greater part of Washington's Selkirks. East of the Pend Oreille the range runs on, wilder and higher, through the Salmo-Priest corner (Gypsy Peak) into Idaho, and Mount Spokane is its southern outlier."),
    ('Wenatchee Mountains', 'ew', [(-20.75, -28.25), (-14.25, -21.75), (-5.25, -20.75), (2.25, -15.25), (11.25, -12.75), (19.25, -8.25), (27.75, -4.25), (36.25, -0.25), (43.75, 5.75), (52.0, 9.0)], 25,
     'A great spur running 80 km east-south-east from the Cascade crest to the Columbia, between the Wenatchee and Yakima basins. Its west end is granite: the Stuart Range (Mount Stuart, the Enchantments) stands just north of the line drawn. East of Blewett Pass it is a high basalt tableland, Table Mountain and Mission Ridge, falling to Colockum and the river.'),
    ('Frenchman Hills', 'ew', [(70.75, 30.25), (79.75, 32.25), (89.25, 33.75), (98.75, 35.75), (108.25, 36.25), (118.25, 35.25)], 12,
     'The northernmost ridge of the Yakima fold belt: a low bare swell 50 km long from the Columbia to Potholes Reservoir, its gentle south side, the Royal Slope, covered in orchards and pivot circles.'),
    ('Saddle Mountains', 'ew', [(50.25, 43.25), (58.75, 47.75), (67.75, 48.75), (76.25, 51.25), (85.25, 52.25), (94.25, 51.25), (103.25, 52.25), (112.25, 53.75), (121.25, 56.25)], 12,
     'A knife of bare basalt 75 km long with a cliff face to the north over Crab Creek and a long slope south to the Wahluke orchards; the Columbia cuts clean through it at Sentinel Gap.'),
    ('Manastash Ridge', 'ew', [(1.25, 33.75), (9.75, 36.25), (18.75, 37.75), (27.25, 41.75), (35.75, 43.75), (44.25, 47.25)], 12,
     'The south wall of the Kittitas Valley: pine at its west end, bare bunchgrass to the east, cut through by the Yakima River Canyon and crossed by I-82.'),
    ('Umtanum Ridge', 'ew', [(14.25, 43.75), (22.25, 47.25), (28.75, 56.25), (37.75, 55.25), (45.25, 61.25), (53.25, 65.75), (61.75, 69.25), (70.75, 71.75)], 12,
     'A long bare ridge from the Wenas country south-east to Priest Rapids on the Columbia, most of it inside the Yakima Training Center: bunchgrass, sagebrush and basalt rim rock.'),
    ('Yakima Ridge', 'ew', [(30.75, 70.25), (40.25, 69.75), (50.25, 72.75), (59.75, 75.25), (69.75, 76.25), (78.0, 79.5)], 12,
     'The bare ridge north of Yakima and the Moxee valley; the Yakima River cuts through its west end at Selah Gap and its east end sinks under the Hanford plain.'),
    ('Ahtanum Ridge', 'ew', [(1.75, 84.75), (9.75, 85.25), (17.75, 84.75), (25.75, 82.25)], 12,
     'The ridge between the Ahtanum valley and the Yakama Reservation; it ends at Union Gap, where the Yakima River cuts through, and the Rattlesnake Hills carry the same fold on to the east.'),
    ('Rattlesnake Hills', 'ew', [(30.25, 82.25), (38.75, 85.25), (47.75, 85.75), (56.75, 88.25), (65.75, 87.75), (74.75, 90.25), (83.25, 93.75), (92.25, 94.75), (99.75, 99.25)], 12,
     'The north wall of the lower Yakima Valley for 75 km, from Union Gap to Rattlesnake Mountain above Hanford: bare and brown, vineyards and orchards climbing its south foot, wheat on its gentler back.'),
    ('Toppenish Ridge', 'ew', [(10.0, 112.75), (20.0, 110.25), (30.0, 108.25), (38.0, 110.0), (45.0, 108.25)], 12,
     'A sharp bare ridge on the Yakama Reservation south of Toppenish, between the valley floor and the long rise to the Simcoe Mountains.'),
    ('Horse Heaven Hills', 'ew', [(40.0, 136.75), (50.0, 135.25), (60.0, 131.75), (70.0, 125.75), (80.0, 123.25), (90.0, 118.25), (100.0, 113.75), (108.0, 120.5), (116.5, 128.5), (125.0, 131.25), (133.0, 131.75), (140.5, 136.25)], 20,
     'The longest ridge of the fold belt, from the Simcoe Mountains near Bickleton to Wallula Gap: a steep north face over the Yakima Valley and the Tri-Cities and a long, gentle wheat-covered back falling 20 km south to the Columbia; wind turbines along the top.'),
]

# name, centre (km), radius (km), a note
MASSIFS = [
    ('Olympic Mountains', (-198.0, -57.0), 42,
     'A round knot of steep glaciated mountains, not a range with a crest: rivers run out from the middle like the spokes of a wheel. Mount Olympus, the top, is hidden in the wet west; the rocky eastern front (Constance, The Brothers) is the skyline seen from Seattle. Rain forest in the western valleys, a rain shadow at Sequim in the north-east.'),
    ('Okanogan Highlands', (137.0, -143.0), 32,
     'Rounded forested mountains with wide grassy valleys between the Okanogan River and the Kettle Crest, 1,200 to 2,200 m: lone domes (Bonaparte, Moses Mountain) rather than ridges.'),
    ('Blue Mountains', (240.0, 135.0), 40,
     'A broad forested upland at the south-east corner, most of it in Oregon: flat ridge tops of fir, pine and meadow at 1,500 to 1,900 m, cut by canyons 600 m deep (the Tucannon, the Wenaha), and falling north in long grassy spurs to the wheat of Walla Walla and Dayton.'),
    ('Willapa Hills', (-190.0, 90.0), 35,
     'Low steep hills between the Chehalis valley and the Columbia, the lowest part of the Coast Range: nowhere 950 m, all of it timber land.'),
]


# ══ THE BAKED LAYERS ══
def read_layers():
    """the other scripts' files, read afresh from this folder: a dict with the guide as metres and each cover as a share
    0..1 (H x W arrays), and the land, lakes, rivers and roads as shapes"""
    info = json.loads((HERE / 'rasters.json').read_text(encoding='utf-8'))
    assert info['guide']['encoding'] == 'metres above sea level = (R * 256 + G) / 10 - 1000', 'the guide is packed some other way'
    assert (info['grid']['w'], info['grid']['h'], info['grid']['cell']) == (W, H, CELL), 'the pictures are on another grid'
    px = {key: np.asarray(Image.open(HERE / info[key]['file']).convert('RGB')).astype(np.int64) for key in ('guide', 'coverA', 'coverB', 'coverC')}
    lay = {'guide': (px['guide'][..., 0] * 256 + px['guide'][..., 1]) / 10 - 1000, 'cover': {}}
    for key in ('coverA', 'coverB', 'coverC'):
        for c, name in enumerate(info[key]['channels']):
            lay['cover'][name] = px[key][..., c] / 255
    shape = lambda polys: unary_union([Polygon(p[0], p[1:]) for p in polys])
    land = json.loads((HERE / 'land.json').read_text(encoding='utf-8'))
    lay['wa'] = shape(land['wa'])
    lay['land'] = unary_union([lay['wa']] + [shape(v) for v in land['neighbours'].values()])
    water = json.loads((HERE / 'water.json').read_text(encoding='utf-8'))
    lay['river'] = {r['name']: LineString(r['line']) for r in water['rivers']}
    lay['area'] = {r['name']: shape(r['poly']) for r in water['riverAreas']}
    lay['lake'] = {}
    for lk in water['lakes']:                                           # two lakes may share a name (Spirit Lake, Silver Lake): keep them all
        lay['lake'].setdefault(lk['name'], []).append(shape(lk['poly']))
    lay['fresh'] = unary_union(list(lay['area'].values()) + [g for gs in lay['lake'].values() for g in gs])
    roads = json.loads((HERE / 'roads.json').read_text(encoding='utf-8'))
    lay['road'] = {r['ref']: MultiLineString(r['lines'] + r.get('beyond', [])) for r in roads['roads'] if r['lines'] or r.get('beyond')}
    lay['raw'] = {'land': land, 'water': water, 'roads': roads,
                  'places': json.loads((HERE / 'places.json').read_text(encoding='utf-8'))}
    return lay


def cell_of(x, z):
    """the (row, column) of the cell a point falls in"""
    return int((z - Z0) // CELL), int((x - X0) // CELL)


def middle(j, i):
    """the middle of a cell (km)"""
    return X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL


def inside_map(x, z):
    return X0 <= x <= X1 and Z0 <= z <= Z1


def highest_near(guide, x, z, rad):
    """the highest cell within rad km of a point: (its height, its middle's x and z, how far off it is)"""
    j0, i0 = cell_of(x, z)
    n = int(rad / CELL) + 1
    best = None
    for j in range(max(0, j0 - n), min(H, j0 + n + 1)):
        for i in range(max(0, i0 - n), min(W, i0 + n + 1)):
            cx, cz = middle(j, i)
            d = math.hypot(cx - x, cz - z)
            if d <= rad and (best is None or guide[j, i] > best[0]):
                best = (float(guide[j, i]), cx, cz, d)
    return best


def lowest_near(surface, x, z, rad):
    """the middle of the lowest cell within rad km of a point"""
    j0, i0 = cell_of(x, z)
    n = int(rad / CELL)
    cells = [(j, i) for j in range(j0 - n, j0 + n + 1) for i in range(i0 - n, i0 + n + 1) if (j - j0) ** 2 + (i - i0) ** 2 <= n * n]
    return middle(*min(cells, key=lambda c: surface[c]))


def settle(surface, x, z, across, win):
    """a hand-laid point moved to the highest ground of the line across the range through it, no further than win km:
    across is 'ew' (try east and west, for a range that runs north-south) or 'ns'"""
    j, i = cell_of(x, z)
    n = int(round(win / CELL))
    if across == 'ew':
        k = max(range(-n, n + 1), key=lambda q: (surface[j, i + q], -abs(q)))     # of two equal tops, the nearer
        return middle(j, i + k)
    k = max(range(-n, n + 1), key=lambda q: (surface[j + q, i], -abs(q)))
    return middle(j + k, i)


# ── the real divide, found by flooding the guide from the sea ──
GATE_X = -62.0                                                         # the Columbia is cut here, at Dog Mountain: water that passes this line comes from east of the Cascades


def drains_east(guide):
    """for every cell, whether its water reaches the Columbia ABOVE the Gorge (True) or the sea some other way: the
    edge of the True cells, between the border and the Columbia, is the Cascade divide.
    The sea rises from the lowest cells (the sea itself, and the map's edges, where rivers leave it) and each cell is
    reached first from its lowest neighbour already wet: that neighbour is where its water goes, hollows and lakes
    filling and spilling as real ones do. A cell takes its answer from the one it drains to; the cells of the Columbia
    on the gate line are where the answer turns to True."""
    east = np.zeros((H, W), bool)
    done = guide <= 0.0                                                 # the sea
    done[0, :] = done[-1, :] = done[:, 0] = done[:, -1] = True          # the edges of the map
    gi = int((GATE_X - X0) / CELL)
    gate = np.zeros((H, W), bool)
    gate[int((160 - Z0) / CELL):int((185 - Z0) / CELL), gi] = guide[int((160 - Z0) / CELL):int((185 - Z0) / CELL), gi] < 60   # the river's cells on the line (its pool stands at 22 m)
    assert gate.any(), 'the Columbia is not where the gate is'
    heap = []
    for j, i in zip(*np.nonzero(done)):
        if guide[j, i] > 0.0:                                           # an edge cell on land: which way does a river leaving here go?
            x = middle(j, i)[0]
            east[j, i] = (j == 0 and x > 8) or i == W - 1 or (j == H - 1 and x > GATE_X)   # north edge east of the crest (Pasayten, Similkameen, Kettle), the east edge, the south edge east of the Gorge
        heapq.heappush(heap, (max(float(guide[j, i]), 0.0), int(j), int(i)))
    while heap:
        level, j, i = heapq.heappop(heap)
        for dj in (-1, 0, 1):
            for di in (-1, 0, 1):
                a, b = j + dj, i + di
                if 0 <= a < H and 0 <= b < W and not done[a, b]:
                    done[a, b] = True
                    east[a, b] = east[j, i] or gate[a, b]
                    heapq.heappush(heap, (max(level, float(guide[a, b])), a, b))
    return east


def on_divide(east, x, z, rad=1.0):
    """whether water falls both ways within rad km of a point"""
    j0, i0 = cell_of(x, z)
    n = int(rad / CELL) + 1
    seen = set()
    for j in range(j0 - n, j0 + n + 1):
        for i in range(i0 - n, i0 + n + 1):
            cx, cz = middle(j, i)
            if math.hypot(cx - x, cz - z) <= rad + CELL / 2:
                seen.add(bool(east[j, i]))
    return len(seen) == 2


# ── how far a range reaches ──
def foot_by_level(surface, x, z, side, level, hold=10.0):
    """km from (x, z) due west (side -1) or east (+1) to the foot: the first place where the smoothed ground is under
    the level and its mean over the next `hold` km is too; the level is lowered to six tenths of the crest's own
    smoothed height where that is less"""
    j, i = cell_of(x, z)
    level = min(level, 0.6 * surface[j, i])
    m = int(hold / CELL)
    k = 1
    while 0 <= i + side * k < W:
        if surface[j, i + side * k] < level:
            ahead = [surface[j, i + side * q] for q in range(k, k + m) if 0 <= i + side * q < W]
            if np.mean(ahead) < level:
                return k * CELL
        k += 1
    return (k - 1) * CELL                                               # the edge of the map: the range runs off it


def foot_by_drop(surface, x, z, dj, di, reach):
    """km from (x, z) in the direction (dj, di) (rows south, columns east: one of them 0) to the foot: the first place
    where the smoothed ground has come down three quarters of the way from the crest point to the lowest ground within
    reach; if it never does, the lowest point itself"""
    j, i = cell_of(x, z)
    prof = []
    for k in range(int(reach / CELL) + 1):
        a, b = j + dj * k, i + di * k
        if not (0 <= a < H and 0 <= b < W):
            break
        prof.append(surface[a, b])
    prof = np.array(prof)
    level = prof.min() + 0.25 * (prof[0] - prof.min())
    under = np.flatnonzero(prof < level)
    return float(under[0] if len(under) else prof.argmin()) * CELL


# ── a pass is a saddle ──
def saddle(guide, x, z):
    """the distance (km) at which the ground round a point goes higher, lower, higher, lower (a gap in a crest), or None.
    Tried at 1 to 4 km; 'higher' and 'lower' mean by 15 m or more than the point's own cell."""
    j, i = cell_of(x, z)
    here = guide[j, i]
    for rad in (1.0, 1.5, 2.0, 2.5, 3.0, 4.0):
        signs = []
        for t in np.linspace(0, 2 * math.pi, 32, endpoint=False):
            a, b = cell_of(x + rad * math.cos(t), z + rad * math.sin(t))
            d = guide[a, b] - here
            if abs(d) >= 15 and (not signs or signs[-1] != (d > 0)):
                signs.append(d > 0)
        if len(signs) > 1 and signs[0] == signs[-1]:
            signs.pop()                                                 # the circle closes: the last arc is the first one
        if len(signs) >= 4:
            return rad
    return None


def road_top(guide, line, x, z, span=5.0):
    """how far along the road (km) its highest ground within `span` km either way is from the point: the road's
    heights are read every quarter km and evened over 1 km"""
    part = min(line.geoms, key=lambda g: g.distance(Point(x, z)))
    s0 = part.project(Point(x, z))
    s = np.arange(max(0.0, s0 - span), min(part.length, s0 + span) + 1e-9, 0.25)
    h = np.array([guide[cell_of(p.x, p.y)] for p in (part.interpolate(v) for v in s)])
    h = np.convolve(np.pad(h, 2, mode='edge'), np.ones(5) / 5, mode='valid')
    return float(abs(s[int(h.argmax())] - s0))


def river_level(guide, line, s0, a, b):
    """the river's level (m) between a and b km along its line from s0: the middle one of the lowest cells beside the
    line (banks and islands read high, the water is the lowest thing there)"""
    vals = []
    for v in np.arange(max(0.0, s0 + a), min(line.length, s0 + b), 0.25):
        p = line.interpolate(v)
        if inside_map(p.x, p.y):
            j, i = cell_of(p.x, p.y)
            vals.append(guide[max(0, j - 1):j + 2, max(0, i - 1):i + 2].min())
    return float(np.median(vals)) if vals else float('nan')


def shares_inside(cover, ring):
    """the mean share of each cover over the cells inside a ring"""
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon([((x - X0) / CELL, (z - Z0) / CELL) for x, z in ring], fill=1)
    mask = np.asarray(mask).astype(bool)
    return {name: float(a[mask].mean()) for name, a in cover.items()}, int(mask.sum())


def signed_area(ring):
    """the shoelace sum: positive for a ring that goes the way the data files want an outer ring to go"""
    return sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(ring, ring[1:] + ring[:1])) / 2


def pair(x, z):
    return [r2(x), r2(z)]


def stretch(line, a, b, tolerance=0.3):
    """the part of a river's centreline between the points nearest two places, thinned to `tolerance` km and running
    from the first place to the second"""
    sa, sb = sorted((line.project(Point(a)), line.project(Point(b))))
    pts = [line.interpolate(sa)] + [Point(c) for c in line.coords if sa < line.project(Point(c)) < sb] + [line.interpolate(sb)]
    out = [pair(x, z) for x, z in LineString([(p.x, p.y) for p in pts]).simplify(tolerance).coords]
    return out if line.project(Point(a)) <= line.project(Point(b)) else out[::-1]


# ══ MAKING IT ══
def make():
    lay = read_layers()
    guide = lay['guide']
    ground = np.maximum(guide, 0.0)                                     # the sea floor counts as sea level
    light = ndimage.gaussian_filter(ground, 1.0)                        # evened over half a km, to settle crest points on
    out = {'source': SOURCE, 'made': MADE}

    # the peaks: moved to the highest cell near them
    peaks = []
    for name, kind, rng, elev, lat, lon, show, note, *more in PEAKS:
        opt = more[0] if more else {}
        x, z = to_map(lon, lat)
        if 'near' not in opt:
            top = highest_near(guide, x, z, 4.0)
            assert top[3] <= 1.5, f'{name}: the highest ground for 4 km round is {top[3]:.1f} km off; wrong position, or a higher neighbour'
            x, z = top[1], top[2]
        peak = {'name': name, 'kind': kind, 'range': rng, 'elev': elev, 'x': r2(x), 'z': r2(z), 'show': show, 'note': note}
        if opt.get('out'):
            peak['out'] = True
        peaks.append(peak)
    out['peaks'] = sorted(peaks, key=lambda p: (p['show'], -p['elev']))

    # the passes: moved onto their roads
    passes = []
    for name, road, elev, lat, lon in PASSES:
        x, z = to_map(lon, lat)
        on = nearest_points(lay['road'][road], Point(x, z))[0]
        assert on.distance(Point(x, z)) <= 1.5, f'{name}: {on.distance(Point(x, z)):.1f} km from {road}'
        passes.append({'name': name, 'road': road, 'elev': elev, 'x': r2(on.x), 'z': r2(on.y)})
    out['passes'] = sorted(passes, key=lambda p: -p['elev'])
    at_pass = {p['name']: (p['x'], p['z']) for p in passes}

    # the Cascade crest and its feet
    crest = [at_pass[c] if isinstance(c, str) else settle(guide, c[0], c[1], 'ew', 1.0) for c in CASCADE_CREST]
    crest[0] = (crest[0][0], CASCADE_CREST[0][1])                       # the first point stays on the border
    wide = ndimage.gaussian_filter(ground, (8.0 / CELL, 2.0 / CELL), mode='nearest')    # 8 km north-south (rows), 2 km east-west
    ranges = [{'name': 'Cascade Range', 'crest': [pair(x, z) for x, z in crest],
               'west': [foot_by_level(wide, x, z, -1, 300.0) for x, z in crest],
               'east': [foot_by_level(wide, x, z, 1, 700.0) for x, z in crest], 'note': CASCADE_NOTE}]

    # the lesser ranges and the fold-belt ridges
    along = {'ns': ndimage.gaussian_filter(ground, (4.0 / CELL, 1.0 / CELL), mode='nearest'),    # smoothed 4 km along the range, 1 km across
             'ew': ndimage.gaussian_filter(ground, (1.0 / CELL, 4.0 / CELL), mode='nearest')}
    for name, runs, pts, reach, note in CRESTS:
        pts = [settle(light, x, z, 'ew' if runs == 'ns' else 'ns', 1.5) for x, z in pts]
        sides = {'west': (0, -1), 'east': (0, 1)} if runs == 'ns' else {'north': (-1, 0), 'south': (1, 0)}
        rec = {'name': name, 'crest': [pair(x, z) for x, z in pts]}
        for side, (dj, di) in sides.items():
            rec[side] = [foot_by_drop(along[runs], x, z, dj, di, reach) for x, z in pts]
        rec['note'] = note
        ranges.append(rec)
    for name, c, r, note in MASSIFS:
        ranges.append({'name': name, 'c': pair(*c), 'r': r, 'note': note})
    out['ranges'] = ranges

    # the dams: moved onto their rivers' lines
    dams = []
    for name, river, lat, lon, note, *more in DAMS:
        opt = more[0] if more else {}
        x, z = to_map(lon, lat)
        if river in lay['river']:
            on = nearest_points(lay['river'][river], Point(x, z))[0]
            assert on.distance(Point(x, z)) <= 1.0, f'{name}: {on.distance(Point(x, z)):.1f} km from the line of the {river}'
            x, z = on.x, on.y
        dam = {'name': name, 'river': river}
        if opt.get('lake'):
            dam['lake'] = opt['lake']
        dam.update(x=r2(x), z=r2(z), note=note)
        if opt.get('out'):
            dam['out'] = True
        dams.append(dam)
    out['dams'] = dams

    # the features
    features = []
    for name, kind, where, size, note, test, *more in FEATURES:
        opt = more[0] if more else {}
        rec = {'name': name, 'kind': kind}
        if isinstance(where, tuple) and where[0] == 'river':            # a stretch of a river's own line
            rec['line'] = stretch(lay['river'][where[1]], to_map(where[2][1], where[2][0]), to_map(where[3][1], where[3][0]))
        elif isinstance(where, list) and test == 'low':                 # a coulee, laid by hand in km: each point settles on the floor
            rec['line'] = [pair(*lowest_near(light, x, z, 1.5)) for x, z in where]
        elif isinstance(where, list):
            rec['line'] = [pair(*to_map(lon, lat)) for lat, lon in where]
        else:
            x, z = to_map(where[1], where[0])
            if test.startswith('river:'):
                on = nearest_points(lay['river'][test[6:]], Point(x, z))[0]
                assert on.distance(Point(x, z)) <= 1.0, f'{name}: {on.distance(Point(x, z)):.1f} km from the {test[6:]}'
                x, z = on.x, on.y
            if test.startswith('road:'):
                on = nearest_points(lay['road'][test[5:]], Point(x, z))[0]
                assert on.distance(Point(x, z)) <= 0.5, f'{name}: {on.distance(Point(x, z)):.1f} km from {test[5:]}'
                x, z = on.x, on.y
            rec['x'], rec['z'] = r2(x), r2(z)
        if size is not None:
            rec['r'] = size
        rec['note'] = note
        if opt.get('out'):
            rec['out'] = True
        features.append(rec)
    out['features'] = features

    # the regions: rings turned the way the data files want them
    regions = []
    for name, kind, ring, note, _ in REGIONS:
        ring = [pair(x, z) for x, z in ring]
        if signed_area(ring) < 0:
            ring.reverse()
        regions.append({'name': name, 'kind': kind, 'ring': ring, 'note': note})
    out['regions'] = regions

    (HERE / 'landmarks.json').write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')


# ══ THE CHECKS: the file is read back from disk, as the page will read it ══
def check():
    lay = read_layers()
    guide = lay['guide']
    data = json.loads((HERE / 'landmarks.json').read_text(encoding='utf-8'))
    failed = []

    def want(what, ok, said=''):
        if not ok:
            failed.append(f'{what} {said}'.strip())
        return 'ok' if ok else 'FAILED'

    by_name = lambda kind: {r['name']: r for r in data[kind]}
    assert data['made'] == MADE and data['source'] == SOURCE
    assert list(data) == ['source', 'made', 'peaks', 'passes', 'ranges', 'dams', 'features', 'regions']

    # every point inside the map, two decimals
    def points(rec):
        if 'x' in rec:
            yield rec['x'], rec['z']
        for key in ('crest', 'line', 'ring'):
            yield from (tuple(p) for p in rec.get(key, []))
        if 'c' in rec:
            yield tuple(rec['c'])
    n_points = 0
    for kind in ('peaks', 'passes', 'ranges', 'dams', 'features', 'regions'):
        names = [r['name'] for r in data[kind]]
        want(f'{kind}: a name twice', len(set(names)) == len(names))
        for rec in data[kind]:
            for x, z in points(rec):
                n_points += 1
                want(f'{rec["name"]}: outside the map', inside_map(x, z), f'({x}, {z})')
                want(f'{rec["name"]}: not two decimals', (x, z) == (r2(x), r2(z)))
            want(f'{rec["name"]}: no note', kind == 'passes' or len(rec.get('note', '')) > 20)
    print(f'{n_points} points, all inside the map: {want("inside", True)}')

    # the peaks
    loose = sorted({p['range'] for p in data['peaks']} - {r['name'] for r in data['ranges']})
    print(f'peaks whose range has no record in ranges: {loose}  {want("the peaks\' ranges", set(loose) <= {"Palouse", "San Juans", "Black Hills"}, "name a range by another name than its record")}')
    print(f'PEAKS ({len(data["peaks"])}: ' + ', '.join(f'{sum(p["show"] == s for p in data["peaks"])} of show {s}' for s in (1, 2, 3)) + ')')
    near = {p[0]: p[8]['near'] for p in PEAKS if len(p) > 8 and 'near' in p[8]}
    written = {p[0]: to_map(p[5], p[4]) for p in PEAKS}                 # where the gazetteer above puts each summit
    moved = []
    for p in data['peaks']:
        rad = near.get(p['name'], 4.0)
        top = highest_near(guide, *written[p['name']], rad)            # from the true spot ...
        here = highest_near(guide, p['x'], p['z'], rad)                 # ... and from where the file puts it: the same cell
        low = 100 * (1 - top[0] / p['elev'])
        moved.append(math.dist(written[p['name']], (p['x'], p['z'])))
        ok = top[3] <= 1.5 and here[0] == top[0] and here[3] <= 1.5 and top[0] >= 0.85 * p['elev'] and top[0] <= p['elev'] + 60
        print(f'  {p["name"]:32s} show {p["show"]} true {p["elev"]:5d} m | highest cell within {rad:.1f} km of the true spot: {top[0]:6.0f} m, {top[3]:4.2f} km off, '
              f'{low:5.1f}% under  {want(p["name"], ok, "does not agree with the guide")}')
    print(f'  moved to the highest cell: {sum(m > 0.005 for m in moved)} peaks, by {np.mean([m for m in moved if m > 0.005]):.2f} km on average and {max(moved):.2f} km at most')
    want('volcano count', sum(p['kind'] == 'volcano' for p in data['peaks']) == 6)
    want('the volcanoes are show 1', all(p['show'] == 1 for p in data['peaks'] if p['kind'] == 'volcano' and not p.get('out')))
    want('Mount Hood is flagged out', by_name('peaks')['Mount Hood'].get('out') is True)
    for p in data['peaks']:
        on_wa = lay['wa'].contains(Point(p['x'], p['z']))
        want(f'{p["name"]}: out flag', on_wa != bool(p.get('out')))

    # the passes
    print(f'PASSES ({len(data["passes"])})')
    written = {p[0]: to_map(p[4], p[3]) for p in PASSES}
    print(f'  moved onto their roads by {max(math.dist(written[p["name"]], (p["x"], p["z"])) for p in data["passes"]):.2f} km at most')
    for p in data['passes']:
        line = lay['road'][p['road']]
        d = line.distance(Point(p['x'], p['z']))
        g = float(guide[cell_of(p['x'], p['z'])])
        gap = saddle(guide, p['x'], p['z'])
        top = road_top(guide, line, p['x'], p['z'])
        ok = d <= 1.5 and abs(g - p['elev']) <= 150 and (gap is not None or top <= 1.0)
        how = f'a saddle at {gap:.1f} km' if gap else f'no saddle; the top of its road ({top:.2f} km off)'
        print(f'  {p["name"]:22s} {p["road"]:6s} {d:4.2f} km from its road | guide {g:5.0f} m against {p["elev"]:4d} ({g - p["elev"]:+4.0f}) | {how}  {want(p["name"], ok, "fails as a pass")}')

    # the ranges
    east = drains_east(guide)
    cas = data['ranges'][0]
    crest = [tuple(p) for p in cas['crest']]
    steps = [math.dist(a, b) for a, b in zip(crest, crest[1:])]
    cl = LineString(crest)
    print(f'RANGES ({len(data["ranges"])}: {sum("crest" in r for r in data["ranges"])} crest lines, {sum("c" in r for r in data["ranges"])} massifs)')
    print(f'  Cascade crest: {len(crest)} points, {cl.length:.0f} km, steps {min(steps):.1f} to {max(steps):.1f} km  {want("Cascade crest spacing", 8.0 <= min(steps) and max(steps) <= 12.0)}')
    off = [p for p in crest if not on_divide(east, *p)]
    print(f'  on the divide found by flooding the guide (water falls both ways within 1 km): {len(crest) - len(off)} of {len(crest)}  {want("Cascade crest off the divide", not off, str(off))}')
    passes = by_name('passes')
    for name in ('Rainy Pass', 'Stevens Pass', 'Snoqualmie Pass', 'Chinook Pass', 'White Pass'):
        d = cl.distance(Point(passes[name]['x'], passes[name]['z']))
        print(f'  the crest passes {d:.2f} km from {name}  {want("crest and " + name, d <= 2.0)}')
    want('the crest starts on the border', abs(crest[0][1] - to_map(0, 49.0)[1]) < 0.5)
    want('the crest ends by the Columbia', lay['area']['Columbia River'].distance(Point(crest[-1])) < 3.0)
    peaks = by_name('peaks')
    for name, lo, hi, words in (('Mount Baker', -200, -40, 'west of the crest'), ('Mount St. Helens', -200, -20, 'west of the crest'),
                                ('Glacier Peak', -15, -1, 'just west'), ('Mount Rainier', -30, -5, 'just west'), ('Mount Adams', -1, 5, 'on the crest or just east')):
        p = Point(peaks[name]['x'], peaks[name]['z'])
        on = nearest_points(cl, p)[0]
        d = math.copysign(p.distance(on), p.x - on.x) if p.distance(on) > 0 else 0.0
        where = f'{abs(d):.1f} km {"east" if d > 0 else "west"} of the crest line' if d else 'on the crest line itself'
        print(f'  {name}: {where} (wanted: {words})  {want(name + " and the crest", lo <= d <= hi)}')
    for side, lo, hi in (('west', 30, 130), ('east', 5, 120)):
        v = cas[side]
        print(f'  {side} foot: {min(v):.1f} to {max(v):.1f} km from the crest, mean {np.mean(v):.1f}  {want("Cascade " + side + " foot", len(v) == len(crest) and lo <= min(v) and max(v) <= hi)}')
    ground = np.maximum(guide, 0.0)
    for r in data['ranges'][1:]:
        if 'crest' in r:
            pts = [tuple(p) for p in r['crest']]
            steps = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
            sides = [k for k in ('west', 'east', 'north', 'south') if k in r]
            hs = [float(guide[cell_of(*p)]) for p in pts]
            ok = len(sides) == 2 and all(len(r[k]) == len(pts) for k in sides) and 7.0 <= min(steps) and max(steps) <= 12.0
            across = 'ew' if 'west' in r else 'ns'
            for (x, z), reach in ((p, 2.0) for p in pts):               # a crest point stands higher than the ground 2 km to either side across the range
                j, i = cell_of(x, z)
                n = int(reach / CELL)
                a, b = (guide[j, i - n], guide[j, i + n]) if across == 'ew' else (guide[j - n, i], guide[j + n, i])
                ok = ok and guide[j, i] >= min(a, b)
            print(f'  {r["name"]:20s} {len(pts):2d} points, {LineString(pts).length:4.0f} km, steps {min(steps):.1f}-{max(steps):.1f}, crest {min(hs):.0f}-{max(hs):.0f} m, ' +
                  ', '.join(f'{k} {min(r[k]):.1f}-{max(r[k]):.1f} km' for k in sides) + f'  {want(r["name"], ok, "is not a crest")}')
        else:
            jj, ii = np.mgrid[0:H, 0:W]
            d = np.hypot(X0 + (ii + 0.5) * CELL - r['c'][0], Z0 + (jj + 0.5) * CELL - r['c'][1])
            inside, around = ground[d <= r['r']].mean(), ground[(d > r['r']) & (d <= 1.3 * r['r'])].mean()
            print(f'  {r["name"]:20s} a circle of {r["r"]} km: mean height inside {inside:.0f} m, in the ring outside {around:.0f} m  {want(r["name"], inside > around + 100, "does not stand above its surroundings")}')

    # the dams
    print(f'DAMS ({len(data["dams"])})')
    lakes = {d[0]: d[5]['lake'] for d in DAMS if len(d) > 5 and 'lake' in d[5]}
    written = {d[0]: to_map(d[3], d[2]) for d in DAMS}
    print(f'  moved onto their rivers by {max(math.dist(written[d["name"]], (d["x"], d["z"])) for d in data["dams"]):.2f} km at most')
    for dam in data['dams']:
        p = Point(dam['x'], dam['z'])
        said, ok = [], False
        line = lay['river'].get(dam['river'])
        if line is not None:
            said.append(f'{line.distance(p):.2f} km from its centreline')
            ok = line.distance(p) <= 1.0
        if dam['river'] in lay['area']:
            ok = ok or lay['area'][dam['river']].distance(p) <= 1.0
        if dam['name'] in lakes:
            lake = min(lay['lake'][lakes[dam['name']]], key=lambda g: g.distance(p))
            said.append(f'{lake.distance(p):.2f} km from {lakes[dam["name"]]}')
            ok = (ok or lake.distance(p) <= 1.0) and lake.distance(p) <= 1.0
            if line is not None:                                        # where the river's line leaves the lake
                inside = [v for v in np.arange(0, line.length, 0.05) if lake.contains(line.interpolate(v))]
                if inside:
                    leaves = line.interpolate(inside[-1])
                    said.append(f'{leaves.distance(p):.2f} km from where the river leaves it')
                    ok = ok and leaves.distance(p) <= 1.0
        if dam['river'] in ('Columbia River', 'Snake River'):
            s0 = line.project(p)
            above, below = river_level(guide, line, s0, -4, -1), river_level(guide, line, s0, 1, 4)
            said.append(f'the river drops {above - below:.0f} m here in the guide')
            ok = ok and above - below >= 5
        want(f'{dam["name"]}: out flag', lay['wa'].distance(p) <= 1.0 or dam.get('out'))
        print(f'  {dam["name"]:22s} {str(dam["river"]):28s} ' + '; '.join(said) + f'  {want(dam["name"], ok, "is not on its water")}')
    # the names join: a dam's river is water.json's wherever water.json has that river, its lake is a lake of water.json
    missing = sorted({d['river'] for d in data['dams'] if d['river'] is not None and d['river'] not in lay['river']})
    print(f'  rivers water.json has not got: {missing}  {want("the dams\' rivers", set(missing) <= NOT_IN_WATER, "name rivers water.json has under other names")}')
    print(f'  lakes: {sum("lake" in d for d in data["dams"])}, all of water.json  '
          f'{want("the dams\' lakes", all(d["lake"] in lay["lake"] for d in data["dams"] if "lake" in d), "name a lake water.json has not got")}')

    # the features
    print(f'FEATURES ({len(data["features"])}: {sum("line" in f for f in data["features"])} lines)')
    tests = {f[0]: f[5] for f in FEATURES}
    sea = lambda p: not lay['land'].contains(p) or lay['fresh'].contains(p)
    wet = lambda p: sea(p) or lay['land'].boundary.distance(p) <= 0.5 or lay['fresh'].distance(p) <= 0.5
    tops = ndimage.maximum_filter(guide, 21)                            # the highest ground within 5 km
    rings = {r['name']: Polygon(r['ring']) for r in data['regions']}
    for f in data['features']:
        test = tests[f['name']]
        pts = [Point(q) for q in f['line']] if 'line' in f else [Point(f['x'], f['z'])]
        if test == 'land':
            ok, said = all(lay['wa'].contains(p) for p in pts), f'on Washington\'s land, {min(lay["wa"].boundary.distance(p) for p in pts):.2f} km in from the shore at least'
        elif test == 'shore':
            ok, said = all(lay['wa'].distance(p) <= 0.3 for p in pts) and lay['wa'].contains(pts[0]), 'on the land or its very edge, its root on the land'
        elif test.startswith('road:'):
            d = max(lay['road'][test[5:]].distance(p) for p in pts)
            ok, said = d <= 0.5 and all(wet(p) for p in pts), f'{d:.2f} km from {test[5:]}, on water or shore'
        elif test.startswith('river:'):
            d = max(lay['river'][test[6:]].distance(p) for p in pts)
            ok, said = d <= 1.0, f'{d:.2f} km from the line of the {test[6:]}'
        elif test.startswith('lake:'):
            d = max(min(g.distance(p) for g in lay['lake'][test[5:]]) for p in pts)
            ok, said = d <= 1.5, f'{d:.2f} km from {test[5:]}'
        elif test == 'low':
            deep = [float(tops[cell_of(p.x, p.y)] - guide[cell_of(p.x, p.y)]) for p in pts]
            ok, said = min(deep) >= 80, f'{min(deep):.0f} to {max(deep):.0f} m under the highest ground 5 km round'
        else:
            ok, said = True, 'inside the map'
        if f['kind'] in ('island', 'islands', 'cape'):
            ok = ok and test == 'land'
        if f['kind'] == 'bridge':
            ok = ok and all(wet(p) for p in pts)
            said += '; on water or shore'
        foreign = all(lay['land'].contains(p) and lay['wa'].distance(p) > 0.5 for p in pts)    # on a neighbour's land, clear of Washington
        ok = ok and foreign == bool(f.get('out'))
        if 'line' in f:
            said += f'; {len(pts)} points, {LineString(f["line"]).length:.0f} km'
        if f['name'] in rings:                                         # a feature named like a region is its label: it must lie inside the ring
            ok = ok and rings[f['name']].contains(pts[0])
            said += '; inside the region of its name'
        print(f'  {f["name"]:34s} {f["kind"]:13s} {said}  {want(f["name"], ok, "fails its test")}')

    # the regions
    print(f'REGIONS ({len(data["regions"])})')
    expect = {r[0]: r[4] for r in REGIONS}
    for r in data['regions']:
        ring = [tuple(p) for p in r['ring']]
        poly = Polygon(ring)
        s, cells = shares_inside(lay['cover'], ring)
        words, test = expect[r['name']]
        ok = 8 <= len(ring) <= 24 and ring[0] != ring[-1] and signed_area(ring) > 0 and poly.is_valid and test(s)
        print(f'  {r["name"]:28s} {len(ring):2d} points, {poly.area:6.0f} km2 | ' + ' '.join(f'{k} {v:.2f}' for k, v in s.items() if v >= 0.005) +
              f' | wanted: {words}  {want(r["name"], ok, "is not what it is called for, or its ring is wrong")}')

    size = (HERE / 'landmarks.json').stat().st_size
    print(f'landmarks.json: {size / 1024:.1f} KB; {len(data["peaks"])} peaks, {len(data["passes"])} passes, {len(data["ranges"])} ranges, {len(data["dams"])} dams, '
          f'{len(data["features"])} features, {len(data["regions"])} regions; {n_points} points')
    if os.environ.get('WA_DEBUG'):
        pictures_for_the_eye(pathlib.Path(os.environ['WA_DEBUG']), lay, data)
    if failed:
        raise SystemExit('FAILED: ' + '; '.join(failed))


# ══ pictures for the eye, not data: only when WA_DEBUG names a folder ══
TINT = [(-1000, (40, 70, 120)), (-1, (95, 145, 195)), (0, (80, 130, 80)), (300, (140, 170, 100)), (800, (200, 190, 120)),
        (1500, (170, 130, 90)), (2200, (200, 190, 185)), (4400, (255, 255, 255))]       # metres -> colour
PAINT = {'tree': (30, 110, 50), 'crop': (240, 200, 60), 'built': (220, 50, 50), 'shrub': (205, 190, 140), 'grass': (205, 190, 140),
         'bare': (150, 150, 150), 'snow': (255, 255, 255), 'water': (70, 120, 200), 'wetland': (60, 170, 160)}
MARK = {1: (255, 255, 255), 2: (255, 220, 0), 3: (255, 150, 60)}                        # a peak's colour by its show


def pictures_for_the_eye(folder, lay, data):
    """landmarks_all.png: the guide tinted and lit from the north-west, whole map at 2 px a km, with the peaks (white,
    yellow, orange by show), passes (red), crest lines (magenta) with their feet (yellow west or north, cyan east or
    south), massifs (magenta circles), dams (blue squares) and features (green); landmarks_regions.png: the region
    rings over the land cover; landmarks_cascades.png: the Cascades (x -120..40, z -200..190) at 4 px a km; and four
    closer views for reading the labels"""
    folder.mkdir(parents=True, exist_ok=True)
    metres = lay['guide']
    h = np.where(metres < 0, metres * 0.3, metres)
    dx, dz = (np.gradient(h, axis=a) / (CELL * 1000) * 3 for a in (1, 0))
    shade = np.clip((0.5 * dx + 0.5 * dz + 0.707) / np.sqrt(dx * dx + dz * dz + 1), 0, 1)
    tint = np.stack([np.interp(metres, [t[0] for t in TINT], [t[1][c] for t in TINT]) for c in range(3)], -1)
    relief = Image.fromarray(np.clip(tint * (0.4 + 0.85 * shade[..., None]), 0, 255).astype(np.uint8))
    cover = Image.fromarray(np.clip(sum(a[..., None] * np.array(PAINT[k], float) for k, a in lay['cover'].items()), 0, 255).astype(np.uint8))

    def view(base, x0, x1, z0, z1, ppk, what, labels=True):
        box = tuple(int(round(v)) for v in ((x0 - X0) / CELL, (z0 - Z0) / CELL, (x1 - X0) / CELL, (z1 - Z0) / CELL))
        im = base.crop(box).resize((int((x1 - x0) * ppk), int((z1 - z0) * ppk)), Image.BICUBIC)
        d = ImageDraw.Draw(im)
        at = lambda x, z: ((x - x0) * ppk, (z - z0) * ppk)
        text = lambda x, z, s, c=(0, 0, 0): labels and d.text((at(x, z)[0] + 5, at(x, z)[1] - 5), s, fill=c)
        for poly in lay['raw']['land']['wa']:
            d.line([at(*q) for q in poly[0]] + [at(*poly[0][0])], fill=(30, 30, 60), width=1)
        for rv in lay['raw']['water']['rivers']:
            d.line([at(*q) for q in rv['line']], fill=(60, 110, 230), width=1)
        for rd in lay['raw']['roads']['roads']:
            for ln in rd['lines']:
                d.line([at(*q) for q in ln], fill=(150, 40, 40), width=1)
        if 'regions' in what:
            for r in data['regions']:
                d.line([at(*q) for q in r['ring']] + [at(*r['ring'][0])], fill=(255, 0, 255), width=2)
                c = Polygon(r['ring']).representative_point()
                text(c.x - 12, c.y, r['name'])
        if 'ranges' in what:
            for r in data['ranges']:
                if 'crest' in r:
                    lo, hi = (('west', (-1, 0)), ('east', (1, 0))) if 'west' in r else (('north', (0, -1)), ('south', (0, 1)))
                    for (side, (sx, sz)), colour in ((lo, (255, 255, 0)), (hi, (0, 255, 255))):
                        d.line([at(x + sx * f, z + sz * f) for (x, z), f in zip(r['crest'], r[side])], fill=colour, width=1)
                    d.line([at(*q) for q in r['crest']], fill=(255, 0, 255), width=2)
                    for q in r['crest']:
                        d.ellipse((at(*q)[0] - 2, at(*q)[1] - 2, at(*q)[0] + 2, at(*q)[1] + 2), fill=(255, 0, 255))
                    text(*r['crest'][len(r['crest']) // 2], r['name'], (120, 0, 120))
                else:
                    (cx, cz), rad = r['c'], r['r']
                    d.ellipse((at(cx - rad, cz - rad), at(cx + rad, cz + rad)), outline=(255, 0, 255), width=2)
                    text(cx, cz, r['name'], (120, 0, 120))
        if 'features' in what:
            for f in data['features']:
                if 'line' in f:
                    d.line([at(*q) for q in f['line']], fill=(0, 230, 0), width=2)
                    text(*f['line'][len(f['line']) // 2], f['name'], (0, 90, 0))
                else:
                    px, pz = at(f['x'], f['z'])
                    d.polygon([(px, pz - 4), (px + 4, pz), (px, pz + 4), (px - 4, pz)], outline=(0, 0, 0), fill=(0, 230, 0))
                    text(f['x'], f['z'], f['name'], (0, 90, 0))
        if 'dams' in what:
            for dam in data['dams']:
                px, pz = at(dam['x'], dam['z'])
                d.rectangle((px - 3, pz - 3, px + 3, pz + 3), fill=(30, 60, 255), outline=(255, 255, 255))
                text(dam['x'], dam['z'], dam['name'].replace(' Dam', ''), (0, 0, 160))
        if 'passes' in what:
            for p in data['passes']:
                px, pz = at(p['x'], p['z'])
                d.line((px - 4, pz - 4, px + 4, pz + 4), fill=(255, 0, 0), width=2)
                d.line((px - 4, pz + 4, px + 4, pz - 4), fill=(255, 0, 0), width=2)
                text(p['x'], p['z'], p['name'], (160, 0, 0))
        if 'peaks' in what:
            for p in data['peaks']:
                px, pz = at(p['x'], p['z'])
                s = 7 - p['show']
                d.polygon([(px, pz - s), (px + s, pz + s), (px - s, pz + s)], fill=MARK[p['show']], outline=(0, 0, 0))
                text(p['x'], p['z'], f'{p["name"]} {p["elev"]}')
        return im

    everything = ('ranges', 'features', 'dams', 'passes', 'peaks')
    view(relief, X0, X1, Z0, Z1, 2, everything).save(folder / 'landmarks_all.png')
    view(cover, X0, X1, Z0, Z1, 2, ('regions',)).save(folder / 'landmarks_regions.png')
    view(relief, -120, 40, -200, 190, 4, everything).save(folder / 'landmarks_cascades.png')
    view(relief, -320, -60, -212, 30, 5, everything).save(folder / 'landmarks_northwest.png')
    view(relief, -320, -40, 0, 212, 5, everything).save(folder / 'landmarks_southwest.png')
    view(relief, 30, 320, -212, -20, 4.5, everything).save(folder / 'landmarks_northeast.png')
    view(relief, -20, 320, -30, 212, 4, everything).save(folder / 'landmarks_southeast.png')
    view(cover, -20, 320, -110, 190, 3.5, ('regions',)).save(folder / 'landmarks_regions_east.png')
    view(cover, -320, -40, -212, 140, 3.5, ('regions',)).save(folder / 'landmarks_regions_west.png')


if __name__ == '__main__':
    make()
    check()
