// THE ROCKETBOX PEOPLE, as plain data: the groups the gallery shows, each person's plain name, the 25 shared clips by
// plain names in the groups their README gives, and the face shapes the Face window uses. Nothing here loads anything.
// The list of people itself is the release's index.json (115 of them: id, category, gender, age, profession, bones,
// each level's file, bytes and triangles).

// the gallery's groups, in order: everyday adults, the children, then the work clothes (the professions, the biggest
// first, the five with one or two people together at the end)
export const GROUPS = [
  ['adults', 'Adults', 'Everyday clothes: 19 women and 21 men.'],
  ['children', 'Children', 'Two girls and two boys. The line-up puts a woman and a man beside them, to show their size.'],
  ['Business', 'Business', 'Suits and office clothes.'],
  ['Fire', 'Firefighters', 'Turnout coats and helmets, some with breathing sets.'],
  ['Construction', 'Building site', 'Overalls, hard hats and high-visibility vests.'],
  ['Medical', 'Medical', 'Doctors\' coats, scrubs and paramedics.'],
  ['Military', 'Soldiers', 'Camouflage uniforms.'],
  ['Police', 'Police', 'Police uniforms, one in riot gear.'],
  ['Sports', 'Sports', 'Sports and swimming clothes.'],
  ['Pilot', 'Pilots', 'Airline pilots\' uniforms.'],
  ['rest', 'And the rest', 'Security guards, a chef, a delivery man, a gardener and a woodsman.'],
];
const REST = ['Security', 'Chef', 'Delivery', 'Gardener', 'Wood'];
export const groupOf = (p) => (p.category === 'adults' ? 'adults' : p.category === 'children' ? 'children' : REST.includes(p.profession) ? 'rest' : p.profession);

// a person's plain name: "Woman 7", "Girl 1", "Firefighter, man 3"
const JOB = { Business: 'Business', Fire: 'Firefighter', Construction: 'Builder', Medical: 'Medical', Military: 'Soldier', Police: 'Police', Sports: 'Sports', Pilot: 'Pilot',
  Security: 'Security guard', Chef: 'Chef', Delivery: 'Delivery', Gardener: 'Gardener', Wood: 'Woodsman' };
export function nameOf(p) {
  const n = +(p.id.match(/_(\d+)$/) || [0, 0])[1], she = p.gender === 'female';
  if (p.age === 'child') return (she ? 'Girl ' : 'Boy ') + n;
  if (/_Party_/.test(p.id)) return 'Woman ' + (17 + n);   // (two more everyday women, kept under "Party" upstream)
  if (p.category === 'adults') return (she ? 'Woman ' : 'Man ') + n;
  return JOB[p.profession] + ', ' + (she ? 'woman ' : 'man ') + n;
}

// the 25 clips, grouped as their README groups them: [name in the file, plain name, what it is]
export const CLIP_GROUPS = [
  ['Standing', [['idle', 'Stand', 'Standing about, shifting a little (a long, calm loop).'], ['idle_breathe', 'Breathe', 'Standing still, breathing (a short loop).'],
    ['idle_look_around', 'Look around', 'Standing, looking about.'], ['yawn', 'Yawn', 'A big yawn, once.']]],
  ['Walking', [['walk', 'Walk', 'A walk, played on the spot.'], ['stroll', 'Stroll', 'A slow, easy walk, on the spot.'], ['walk_start', 'Set off', 'From standing into a walk, once.'],
    ['walk_stop', 'Stop', 'From a walk to standing, once.'], ['turn_left_90', 'Turn left', 'A quarter turn to the left on the spot, once (it ends facing the side).'],
    ['turn_right_90', 'Turn right', 'A quarter turn to the right on the spot, once (it ends facing the side).']]],
  ['Sitting', [['sit_down_chair', 'Sit on a chair', 'Sitting down on a chair, once. There is no chair: the clips come without one.'], ['sit_chair_idle', 'Sitting (chair)', 'Sitting on a chair, a long loop.'],
    ['stand_up_chair', 'Get up (chair)', 'Getting up from a chair, once.'], ['sit_down_table', 'Sit at a table', 'Sitting down at a table, once. No table or chair: the clips come without them.'],
    ['sit_table_idle', 'Sitting (table)', 'Sitting at a table, a long loop.'], ['stand_up_table', 'Get up (table)', 'Getting up from a table, once.']]],
  ['Gestures', [['talk', 'Talk', 'Talking with the hands, a long loop (the body only: the Face window\'s Talk moves the mouth).'], ['listen', 'Listen', 'Listening to someone, a long loop.'],
    ['wave', 'Wave', 'A wave, once.']]],
  ['Doing things', [['phone_talk', 'On the phone', 'Talking on a phone (no phone in the hand: the clips come without props).'], ['phone_text', 'Texting', 'Typing on a phone held in front.'],
    ['drink', 'Drink', 'Drinking from a cup that is not there.'], ['newspaper', 'Newspaper', 'Reading a newspaper that is not there.'], ['knock_door', 'Knock', 'Knocking on a door, once.'],
    ['work_table', 'Work at a table', 'Working with the hands at a table, a long loop.']]],
];
export const CLIPS = new Map(CLIP_GROUPS.flatMap(([, list]) => list.map((c) => [c[0], c])));

// the face: shapes named by the end of their names in the file (ARKit: AK_44_MouthSmileLeft; visemes: AA_VI_13_O)
export const FACE_SLIDERS = [
  ['smile', 'Smile', 'Both corners of the mouth up.', ['MouthSmileLeft', 'MouthSmileRight']],
  ['blink', 'Blink', 'Both eyes closed.', ['EyeBlinkLeft', 'EyeBlinkRight']],
  ['brows', 'Brows up', 'Both eyebrows raised.', ['BrowInnerUp', 'BrowOuterUpLeft', 'BrowOuterUpRight']],
  ['jaw', 'Jaw open', 'The mouth falls open.', ['JawOpen']],
  ['frown', 'Frown', 'The corners of the mouth down and the brows drawn together.', ['MouthFrownLeft', 'MouthFrownRight', 'BrowDownLeft', 'BrowDownRight']],
];
// one-tap looks: how far each slider goes (0..1), plus single shapes for the wink and the puffed cheeks
export const LOOKS = [
  ['Happy', 'A smile with the cheeks lifted (the Rocketbox smile shape is a gentle, closed-mouth one).', { smile: 1, brows: 0.15 }, { CheekSquintLeft: 0.6, CheekSquintRight: 0.6, MouthDimpleLeft: 0.4, MouthDimpleRight: 0.4 }],
  ['Surprised', 'Brows up, eyes wide, mouth open.', { brows: 1, jaw: 0.45 }, { EyeWideLeft: 0.7, EyeWideRight: 0.7 }],
  ['Sad', 'The mouth turned down, the inner brows up.', { frown: 0.6 }, { BrowInnerUp: 0.8, MouthRollLower: 0.2 }],
  ['Cross', 'Brows down, the mouth pressed.', { frown: 0.5 }, { BrowDownLeft: 0.9, BrowDownRight: 0.9, MouthPressLeft: 0.6, MouthPressRight: 0.6, NoseSneerLeft: 0.4, NoseSneerRight: 0.4 }],
  ['Wink', 'One eye shut, a half smile.', { smile: 0.45 }, { EyeBlinkLeft: 1, CheekSquintLeft: 0.4 }],
];
// the visemes the Talk button runs through (the sounds of speech, made by the mouth: no sound is played)
export const VISEMES = ['PP', 'FF', 'TH', 'DD', 'KK', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'];
