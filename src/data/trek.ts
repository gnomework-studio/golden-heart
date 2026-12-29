import type { Save } from '../core/save';
import type { DogInfo, Person, Talk } from './story';
import { TREK, legIndex } from '../world/trek';

/** Chapter two: carrying a flame from the Heart Lanterns north to Quill Creek, the one village still dark. */
type Host = Omit<Person, 'id' | 'x' | 'z'>;
interface Say { from: number; to: number; title: string; sub: string }
interface Chapter {
  /** Where you set out from and where you're headed. */
  from: string; to: string;
  /** Shown on the gate as you leave. */
  gate: readonly [string, string];
  /** Behind the curtain, and as you arrive. */
  veil: string; setOut: string; hello: string;
  host: Host;
  /** Three things to do in the yard: [t, side], in any order unless they're a trail to follow. */
  favour: { spots: ReadonlyArray<readonly [number, number]>; ordered: boolean; goal: string; found: readonly string[]; done: string; hint: string } | null;
  talk: { hello: string[]; ask: string; waiting: string; ready: string[]; light: string; after: string[] };
  lit: readonly [string, string];
  /** What the goal says on the way: [until t, words]. */
  goals: ReadonlyArray<readonly [number, string]>;
  says: readonly Say[];
  /** The sky along the way: [until t, act]. */
  sky: ReadonlyArray<readonly [number, number]>;
}
const C = TREK.cabin;

export const CIRCLE: DogInfo = { name: 'Circle', line: 'Turns round nine times before lying down. Never eight.', from: null, look: { coat: 0xc98a52, mask: 0xfff3e2, harness: 0x3d8f8a } };

export const CHAPTERS: readonly Chapter[] = [
  {
    from: 'Fairbanks', to: 'the halfway cabin', gate: ['White Mountains Trail', 'Halfway Cabin, a good day north'],
    veil: 'Lashing the flame to the sled…', setOut: 'The flame goes north', hello: 'Say hello to the team, and they’ll run a little faster. Then press Shift when you’re ready.',
    host: { name: 'Fern', role: 'Keeps the halfway cabin', yaw: 0.4, voice: 400, look: { parka: 0x2f6f6a, hat: 0xe0703c } },
    favour: {
      spots: [[C - 17, 19], [C + 15, -5], [C + 16, 20]], ordered: false, goal: 'Bring in Fern’s firewood', hint: 'Look for orange twine around the yard',
      found: ['Firewood, 1 of 3', 'Firewood, 2 of 3'], done: 'That’s all of it. Take it to Fern',
    },
    talk: {
      hello: [
        'Whoa, whoa! Come in out of that. Nobody’s crossed the ridge in a blow like this since my grandmother.',
        'Is that the flame from the Heart Lantern? Oh, she’s small. Wind’s been at her. She needs a proper stove to sit by.',
        'Trouble is, the wind took my woodpile too. Three bundles, blown all over the yard. Bring them in and I’ll get us a fire going.',
      ],
      ask: 'Gather the wood', waiting: 'They’ll be half buried, so look for the orange twine.',
      ready: ['That’s the lot! Now watch. A little birch bark, a little patience, and we’ll put your flame to it.'], light: 'Light the stove',
      after: ['Your flame’s burning tall again, and mine’s lit off it. That’s two lights in the dark where there was one.', 'Next is Burl’s place, up at the pass. Two creeks to cross, and mind the Glare. The wind polishes it like a dinner plate.'],
    },
    lit: ['Two lights in the dark', 'Rest as long as you like. Fern will see you off when you’re ready to go on.'],
    goals: [[570, 'Follow the trail north'], [995, 'Carry the flame to the Tolovana'], [1068, 'Follow the spruce boughs across'], [1842, 'Over Windy Ridge'], [C - 45, 'Down to the halfway cabin']],
    says: [
      { from: 60, to: 240, title: 'Goldstream Flats', sub: 'Follow the orange markers. Fire builds the flame up, and wind wears it down, but it never goes out.' },
      { from: 410, to: 580, title: 'Caribou!', sub: 'The Fortymile herd has been using this crossing longer than we have. Let them by.' },
      { from: 870, to: 1020, title: 'The Tolovana', sub: 'The black patches are open water. Keep just left of the spruce boughs and you’ll be fine.' },
      { from: 1335, to: 1500, title: 'Windy Ridge', sub: 'Steer from one tripod light to the next, and lean into the gusts. If you lose them, watch which way Tok pulls.' },
      { from: 1840, to: 1950, title: 'Out of the wind', sub: 'All downhill from here. There’s a light in the trees.' },
    ],
    sky: [[130, 3], [430, 2], [1850, 1], [2130, 2], [9999, 3]],
  },
  {
    from: 'the halfway cabin', to: 'the pass cabin', gate: ['Over the Pass', 'Two creeks, then the Glare'],
    veil: 'Banking Fern’s stove…', setOut: 'Over the pass', hello: 'Morning on the trail. The dogs would love a hello before you go.',
    host: { name: 'Burl', role: 'Keeps the pass cabin', yaw: 0.4, voice: 190, look: { parka: 0x6b4a7c, hat: 0xd9a441 } },
    favour: {
      spots: [[C - 14, -14], [C + 12, -19], [C + 27, 2]], ordered: true, goal: 'Follow the paw prints', hint: 'The prints start across the trail from the cabin',
      found: ['One of Burl’s mittens, well chewed. The prints go on', 'The other mitten. Not far now'], done: 'There she is! One dog, very pleased with herself. Tell Burl',
    },
    talk: {
      hello: [
        'You came over the Glare on purpose? Ha! Stamp your feet and stand by the fire.',
        'I’d put the kettle on, but I’ve lost a dog. Circle, she’s called. Took both my mittens and went off to bury them.',
        'She’s left prints all over the yard. Follow them, would you? She’ll come to anyone with a flame like that.',
      ],
      ask: 'Follow the prints', waiting: 'She doesn’t go in straight lines, that one. Follow the prints.',
      ready: ['Ah, there you are, you mitten thief. She likes you. She’s sitting on your foot.', 'She was born to pull, and I’m too old to run behind her. Take her north with you. And let’s light this lantern off your flame.'], light: 'Light the lantern',
      after: ['Three lights now. On a clear night Fern can see mine, and I can see hers.', 'Below here it’s the Yukon. A mile and more of it, frozen, and there’s the wolves to sing you across. Ada’s fish camp is on the far bank.'],
    },
    lit: ['Circle joins the team', 'Six dogs, three lights. Burl will see you off when you’re ready to go on.'],
    goals: [[400, 'Follow the trail north'], [675, 'On to Beaver Creek'], [748, 'Follow the boughs over Beaver Creek'], [1015, 'On to Fossil Creek'], [1088, 'Follow the boughs over Fossil Creek'], [1500, 'Climb to the pass'], [1762, 'Across the Glare'], [C - 45, 'Down to the pass cabin']],
    says: [
      { from: 60, to: 200, title: 'Moose Country', sub: 'Willows on both sides, which is to say, breakfast. Go easy.' },
      { from: 275, to: 400, title: 'Somebody’s in the way', sub: 'You don’t argue with a moose. She’ll move when she’s finished thinking about it.' },
      { from: 560, to: 700, title: 'Beaver Creek', sub: 'The other way round this time. Keep just right of the boughs.' },
      { from: 1340, to: 1480, title: 'The Glare', sub: 'Bare ice, polished by the wind. Steer gently, start your turns early, and lean into the gusts.' },
      { from: 1765, to: 1900, title: 'Over the top', sub: 'You can see for a hundred miles. Not a light in any of them. Not yet.' },
    ],
    sky: [[160, 3], [420, 2], [1780, 1], [2060, 2], [9999, 3]],
  },
  {
    from: 'the pass cabin', to: 'the Yukon fish camp', gate: ['Yukon River', 'Ada’s fish camp, far bank'],
    veil: 'Counting mittens…', setOut: 'Down to the Yukon', hello: 'A night run, with Circle in harness. Say hello to her first. She expects it.',
    host: { name: 'Ada', role: 'Yukon fish camp', yaw: 0.4, voice: 330, look: { parka: 0x3a5f9a, hat: 0xc9473c } },
    favour: {
      spots: [[C - 27, -7], [C - 15, 17], [C + 14, -11]], ordered: false, goal: 'Light Ada’s trail lamps', hint: 'Three lamps on posts, around the camp',
      found: ['One lamp lit. You can see it from the river', 'Two lit. Somebody could steer by that'], done: 'All three. Nobody will miss the camp now. Tell Ada',
    },
    talk: {
      hello: [
        'I heard the wolves change their tune, and I thought, somebody’s on the ice. Come up, come up. There’s salmon.',
        'You’re making for Quill Creek? Good. I used to see their light from here every winter. I miss it like a tooth.',
        'My own lamps blew out in the storm. Three posts, around the camp. Touch your flame to them, so the next one across can find the bank.',
      ],
      ask: 'Light the lamps', waiting: 'Just hold your flame up to each one.',
      ready: ['Look at that. It’s a proper landing again. Now the big one. Go on, it’s your flame.'], light: 'Light the lantern',
      after: ['Four lights, all the way back to Fairbanks. That’s not a trail any more. That’s a road.', 'Last leg now. Woods full of blowdown, then a mile of nothing at all up on the dome. No markers there. But there’s a raven who knows the way, if she likes you.'],
    },
    lit: ['The river has a light again', 'One more leg. Ada will see you off when you’re ready to go on.'],
    goals: [[610, 'Down through the hills'], [900, 'Out onto the Yukon'], [1890, 'Follow the boughs down the river'], [C - 45, 'Up the bank to the fish camp']],
    says: [
      { from: 60, to: 200, title: 'Last of the hills', sub: 'It’s downhill to the river. The dogs know it, too.' },
      { from: 500, to: 650, title: 'The Yukon', sub: 'The river froze, broke, and froze again. The boughs lead through the gaps in the broken ice.' },
      { from: 1010, to: 1180, title: 'You have company', sub: 'Wolves, far out ahead on the ice. They’re only curious, and they’ll come no closer.' },
      { from: 1880, to: 2000, title: 'The far bank', sub: 'Solid ground, and wood smoke.' },
    ],
    sky: [[560, 3], [980, 4], [9999, 5]],
  },
  {
    from: 'the fish camp', to: 'Quill Creek', gate: ['Quill Creek', 'The last leg'],
    veil: 'Packing salmon for the road…', setOut: 'The last leg', hello: 'Quill Creek is over the hill. Everybody’s ready. Circle has gone round nine times.',
    host: { name: 'Lark', role: 'Quill Creek, aged nine', yaw: 0.4, voice: 620, look: { parka: 0xe8a13c, hat: 0x3f9c86 } },
    favour: null,
    talk: {
      hello: [], ask: '', waiting: '',
      ready: [
        'You’re real! I saw a light on the hill and I told everybody, and they said go to bed.',
        'It went out in October. Everyone’s been saving their lamp oil and going to sleep at four. It’s been so boring.',
        'Is it for us? All of it? You carried it the whole way? …Can we do it now?',
      ],
      light: 'Light the Heart Lantern',
      after: ['Nobody’s gone to bed yet! There’s cocoa in every single house. I checked.', 'If you go home, you can follow the lights the whole way. But you don’t have to go yet.'],
    },
    lit: ['Quill Creek', 'One by one, the lights come on.'],
    goals: [[250, 'Follow the trail north'], [600, 'Weave through the blowdown'], [920, 'Climb the dome'], [1485, 'Follow the raven'], [C - 45, 'Down to Quill Creek']],
    says: [
      { from: 60, to: 190, title: 'Blowdown Woods', sub: 'The storm laid half the forest over the trail. There’s always a way round the end of a log.' },
      { from: 760, to: 900, title: 'The White Mile', sub: 'No markers up here, only a raven who knows the way. Keep her in front of you.' },
      { from: 1480, to: 1600, title: 'Quill Creek', sub: 'Down there in the trees. Houses, and not one window lit.' },
    ],
    sky: [[300, 3], [700, 2], [1500, 0], [1760, 2], [2060, 3], [9999, 4]],
  },
];

export const chapter = (): Chapter => CHAPTERS[legIndex()];

export function hostTalk(s: Save): Talk {
  const { stage, leg, wood, met } = s.trek;
  const { talk, favour } = CHAPTERS[leg];
  if (stage > leg) return { lines: talk.after, choice: leg < CHAPTERS.length - 1 ? { label: `On to ${CHAPTERS[leg].to === 'the halfway cabin' ? 'the pass' : leg === 1 ? 'the Yukon' : 'Quill Creek'}`, action: 'trek-on' } : { label: 'Follow the lights home', action: 'trek-home' } };
  if (favour && !met) return { lines: talk.hello, choice: { label: talk.ask, action: 'trek-ask' } };
  if (favour && wood.length < favour.spots.length) return { lines: [`That’s ${wood.length} of ${favour.spots.length}. ${talk.waiting}`] };
  return { lines: talk.ready, choice: { label: talk.light, action: 'trek-light' } };
}

/** What each visit to the team turns up. The first three help them run, the rest is just love. */
export const DOG_CARE: readonly string[] = [
  'Tok leans on your leg until you nearly fall over. The whole team perks up',
  'Frozen salmon all round. Gone in four seconds. They’re raring to go',
  'Twenty booties, and Chicken only ate one. Paws are snug',
  'Ester rolls over for a belly rub. In this cold',
  'Nenana has opinions about how long you’ve been standing there',
  'Coldfoot’s feet are, once again, warm',
];
