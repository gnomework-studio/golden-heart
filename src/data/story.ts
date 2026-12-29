import type { GnomeLook, DogLook } from '../art/creatures';
import type { LanternId, PlaceId } from '../types';
import { NOTES } from './extras';
import { CIRCLE } from './trek';
import { LANTERNS, type Save } from '../core/save';
import { COCOA, NUGGETS, PLACES } from '../world/geography';

export type PersonId = 'birdie' | 'hollis' | 'margo' | 'gus' | 'pippa' | 'sol' | 'wren' | 'juniper' | 'opal' | 'walt' | 'rowan';
export type StoryAction = 'give-lantern' | 'start-creamers' | 'start-icepark' | 'start-dredge' | 'start-northpole' | 'run-mail' | 'take-skis' | 'start-garden' | 'trek-go' | 'trek-home' | 'trek-ask' | 'trek-on' | 'trek-light';

export interface Person { id: PersonId; name: string; role: string; x: number; z: number; yaw: number; voice: number; look: GnomeLook }

export const PEOPLE: readonly Person[] = [
  { id: 'birdie', name: 'Birdie', role: 'Keeper of the town clock', x: 5, z: 50, yaw: 0.5, voice: 300, look: { parka: 0x7a3f63, hat: 0xe0a13c, beard: 0xf2eee9 } },
  { id: 'hollis', name: 'Hollis', role: 'Bird counter, retired dairy hand', x: -25, z: -88, yaw: 0.3, voice: 210, look: { parka: 0x3d6a5c, hat: 0xb8473d, beard: 0xa9785a } },
  { id: 'margo', name: 'Margo', role: 'Ice carver', x: -121, z: 60, yaw: 2.4, voice: 440, look: { parka: 0x3a6f9c, hat: 0xf0edf4 } },
  { id: 'gus', name: 'Gus', role: 'Night watch at the dredge', x: 88, z: -144, yaw: 0.7, voice: 170, look: { parka: 0x9b5d3a, hat: 0x47506e, beard: 0x5c4a45 } },
  { id: 'pippa', name: 'Pippa', role: 'Postmaster, North Pole', x: 143, z: 146, yaw: 2.6, voice: 520, look: { parka: 0xc93a34, hat: 0x3d6a5c } },
  { id: 'sol', name: 'Sol', role: 'Hot springs attendant', x: 213, z: -61, yaw: 1.6, voice: 360, look: { parka: 0xd98a4a, hat: 0x2f8a8c, beard: 0xf4f6fb } },
  { id: 'wren', name: 'Wren', role: 'Aurora watcher', x: -174, z: -147, yaw: 1.2, voice: 470, look: { parka: 0x3a3f7a, hat: 0x5fc7a0 } },
  { id: 'juniper', name: 'Juniper', role: 'Ski coach, Birch Hill', x: 90, z: -46, yaw: 0.6, voice: 500, look: { parka: 0x2f8a8c, hat: 0xd5382f } },
  { id: 'opal', name: 'Opal', role: 'Head gardener, off season', x: -58, z: -67, yaw: 1.2, voice: 330, look: { parka: 0x5c7a3f, hat: 0xf08ab0 } },
  { id: 'walt', name: 'Walt', role: 'Has been fishing since Tuesday', x: 67, z: 192, yaw: -1.2, voice: 190, look: { parka: 0x47506e, hat: 0xc9473c, beard: 0xd8d2cc } },
  { id: 'rowan', name: 'Rowan', role: 'Climber', x: 201, z: -164, yaw: -0.8, voice: 410, look: { parka: 0xe0a13c, hat: 0x7a3f63 } },
];

export interface DogInfo { name: string; line: string; from: LanternId | null; look: DogLook }

/** The team, in hitching order. Every one is named for a real Alaska town. */
export const DOGS: readonly DogInfo[] = [
  { name: 'Tok', line: 'Lead dog. Knows every trail and most of the shortcuts.', from: null, look: { coat: 0x5b5868, mask: 0xf1edf0, harness: 0xd5382f } },
  { name: 'Ester', line: 'Runs like someone just opened a bag of kibble.', from: 'creamers', look: { coat: 0xa86c42, mask: 0xf5e8d8, harness: 0x3f9c86 } },
  { name: 'Chicken', line: 'Named for the town. The town was named because nobody could spell ptarmigan.', from: 'icepark', look: { coat: 0xe9e3e0, mask: 0xffffff, harness: 0xe8a13c } },
  { name: 'Coldfoot', line: 'Has never once had cold feet.', from: 'dredge', look: { coat: 0x2f2b38, mask: 0xd9c8b8, harness: 0x4f86d9 } },
  { name: 'Nenana', line: 'Delivers. Mail, sleds, opinions.', from: 'northpole', look: { coat: 0x7d6f78, mask: 0xf7efe6, harness: 0xb45fb0 } },
];

export const teamFor = (s: Save): DogInfo[] => (s.hasLantern ? [...DOGS.filter((d) => !d.from || s.lit.includes(d.from)), ...(s.trek.stage >= 2 ? [CIRCLE] : [])] : []);

export interface Talk { lines: string[]; choice?: { label: string; action: StoryAction } }

export function talkTo(id: PersonId, s: Save): Talk {
  const lit = s.lit.length;
  const left = LANTERNS.length - lit;
  switch (id) {
    case 'birdie':
      if (s.finale && s.trek.stage >= 4)
        return {
          lines: ['I saw it! From up in the tower, clear as anything. One small light, right on the edge of the world, and then all the rest of them.', 'There’s a row of them now, all the way north. People are already talking about making the trip. If you feel like running it again, just say.'],
          choice: { label: 'Run the whole trail again', action: 'trek-go' },
        };
      if (s.finale && s.trek.stage > 0)
        return {
          lines: [['', 'Fern radioed from the halfway cabin. Said a small person with very good dogs came out of the blow carrying a light.', 'Burl says you’ve got his dog, and he’s never seen her so happy. He’s knitting more mittens.', 'Ada’s lamps are lit on the Yukon. First time all winter. One more leg to go!'][s.trek.stage], 'Your flame’s keeping warm out there. Shall I run you up the trail to where you left off?'],
          choice: { label: 'Back to the trail', action: 'trek-go' },
        };
      if (s.finale)
        return {
          lines: [
            'Would you look at that sky. I forgot to wind the clock, and for once nobody minded.',
            'I’ve been watching the north from up in the tower. There’s one place still dark. Quill Creek, way out past the White Mountains. Their lantern went cold weeks ago.',
            'In 1925 the mushers ran medicine to Nome, team to team, through the worst of it. We’ve no need to hurry like that. But a flame off our Heart Lantern, carried by sled? That could light theirs.',
            'It’s a long trail, so take it a cabin at a time. The wind will pull at the flame, but it won’t go out. It’s stubborn. You’d get along.',
          ],
          choice: { label: 'Carry the flame north', action: 'trek-go' },
        };
      if (!s.hasLantern)
        return {
          lines: [
            'There you are! Forty below, solstice night coming on, and the ice fog has sat down on Fairbanks like a cat on a newspaper.',
            'It snuffed all four Heart Lanterns, and the sled dogs bolted when the lights went. Only old Tok came home.',
            'Take my lantern and take the sled. Light a Heart Lantern and the fog lifts a little. Light all four and we might see the sky tonight.',
            'Press Shift to step on the runners, and whistle with Shift if you leave the team behind. Creamer’s Field is closest: over the footbridge, then north.',
          ],
          choice: { label: 'Take the lantern', action: 'give-lantern' },
        };
      if (left === 0) return { lines: ['All four! Now get yourself up Murphy Dome, northwest of here. The best seat in the Interior is up above the fog.'] };
      return {
        lines: [
          `${lit === 0 ? 'Four lanterns to go' : left === 1 ? 'One lantern left' : `${left} lanterns left`}, and the fog ${lit === 0 ? 'is thick as chowder' : 'is thinning already'}. Press M for the trail map.`,
          'When you want a break, there’s skiing on Birch Hill, a snow maze at the botanical garden, ice fishing at Chena Lake and climbing out at Angel Rocks. They’re all on the map.',
          'Get chilly and you’ll slow down. Stand by a fire barrel, or find the cocoa I keep losing around the valley. It’s warmer uphill, too. Cold air sinks.',
        ],
      };
    case 'hollis':
      if (s.lit.includes('creamers')) return { lines: ['Bells back on the harness, light in the lantern. The ravens are sulking on the barn. They’ll steal my mittens by Tuesday.', s.notes.length ? `${s.notes.length} of ${NOTES.length} animals in the notebook so far. ${NOTES.find((n) => !s.notes.includes(n.id))?.hint ?? 'That’s every one of them. I’m jealous.'}` : 'Counting birds is slow work, so take a notebook. Hare, fox, lynx and more live out between the trails. Go on foot, creep up, and sketch what you find.', 'And if you like speed, there’s a timing post on top of Murphy Dome now. The drop into town is a wild ride.'] };
      if (s.ready.includes('creamers')) return { lines: ['All three bells! Go on, light the lantern. Ester’s been pacing around it all day.'] };
      return {
        lines: [
          'Cranes and geese left in September. Ravens, though. Ravens stay, and ravens get bored.',
          'Three of them swiped the bells off my harness. Walk up and they just hop to the next perch, laughing.',
          s.started.includes('creamers') ? `That’s ${s.bells.length} of 3 back. Face one and toss a snowball with F. From a distance, mind.` : 'So keep your distance and toss a snowball: face a raven and press F. They think it’s a wonderful game.',
        ],
        choice: s.started.includes('creamers') ? undefined : { label: 'Get the bells back', action: 'start-creamers' },
      };
    case 'margo':
      if (s.lit.includes('icepark')) return { lines: ['Hear that? The whole park is humming. Chicken sang along, badly. It was perfect.', 'The ice is good for more than carving. There’s a timing post at the north end of the footbridge, for a slalom down the river.'] };
      if (s.ready.includes('icepark')) return { lines: ['That was it, note for note. The lantern’s awake now, so go and light it!'] };
      return {
        lines: [
          'Best ice in the world comes out of a pond right here in Fairbanks. Clear enough to read your mail through.',
          'I carved four chimes from it. They’ll play a tune, and you play it back. Ring them with E, or show off and hit them with snowballs.',
        ],
        choice: { label: s.started.includes('icepark') ? 'Play it again' : 'Listen to the chimes', action: 'start-icepark' },
      };
    case 'gus':
      if (s.lit.includes('dredge')) return { lines: ['Eight hundred miles of pipe, and you danced along the top of it. Don’t tell anyone in a hard hat.', 'Too easy? There’s a timing post by the stairs. Same pipe, against the clock, and this time nothing stops you walking off the edge.'] };
      if (s.ready.includes('dredge')) return { lines: ['All six nuggets! That’s the lantern’s old wick weight, that is. Go and light it.'] };
      return {
        lines: [
          'This dredge chewed up the creek for thirty-odd years and still missed a bit. Six nuggets, and a raven dropped the lot on top of the pipeline.',
          'Stairs are at the west end. Two sections are out for repair, so take a run at the gaps. Hold Space in the air and your scarf will carry you. If you fall, look for the orange ladders.',
          s.started.includes('dredge') ? `You’ve got ${s.nuggets.length} of ${NUGGETS.length}.` : 'Fall off and you’ll land in a snowbank. I’ve tested it plenty.',
        ],
        choice: s.started.includes('dredge') ? undefined : { label: 'Climb the pipeline', action: 'start-dredge' },
      };
    case 'pippa':
      if (s.ready.includes('northpole'))
        return {
          lines: [s.lit.includes('northpole') ? `Every letter, on time! Your best run is ${s.mailBest?.toFixed(1)} seconds. More dogs, more speed, just saying.` : 'Every letter delivered! The lantern’s yours to light.'],
          choice: { label: 'Run the mail again', action: 'run-mail' },
        };
      return {
        lines: [
          'Welcome to North Pole! Population two thousand, and about half a million letters every December.',
          'The mail truck’s frozen solid. Would you run the route by dog sled? Follow the candy-cane gates out the hot springs trail and home along the river.',
          'Clock starts at the first gate. Get through all of them in 90 seconds, before the ink freezes. Space makes the team sprint.',
        ],
        choice: { label: 'Run the mail', action: 'run-mail' },
      };
    case 'sol':
      return s.soaked
        ? { lines: ['Look at that hair! We hold a contest for it, you know. You’d place.', 'Come back any time. The water’s been 106 degrees since before anybody was counting.'] }
        : { lines: ['Go on, wade in. Hundred and six in the water, forty below on top. Your hair will freeze straight up.', 'Warms you right to the bones. I’ve seen people come out hardier for good.'] };
    case 'wren':
      if (s.finale) return { lines: ['Green is oxygen, a hundred kilometres up. Purple is nitrogen. The rest is just showing off.', 'Stay as long as you like. It’s the longest night of the year.'] };
      if (left === 0) return { lines: ['You did it. Look down there, four lights and not a scrap of fog.', 'One more. Light the beacon, and let’s see if she’ll dance.'] };
      return { lines: ['You feel that? It’s warmer up here than downtown. The cold pools in the valley, and the fog with it.', `The aurora’s up there right now, I’d bet my hat. But with ${left} lantern${left === 1 ? '' : 's'} dark, we’d never see it from town.`] };
    case 'juniper':
      if (!s.hasLantern) return { lines: ['Groomed this morning and not a soul on it. Go and see Birdie in town first. It’s no night to be out without a light.'] };
      if (!s.skis)
        return {
          lines: [
            'Welcome to Birch Hill! Miles and miles of ski trail, and tonight you’ve got the lot to yourself.',
            'Here, borrow a pair. Press R to step in and out of them, anywhere in the valley. Up on the pipeline or the rocks they come off by themselves.',
            'They steer like the sled: lean the way you want to go. The loop climbs the back of the hill and comes down the front, and the front is the fun bit.',
          ],
          choice: { label: 'Borrow the skis', action: 'take-skis' },
        };
      return { lines: ['Slow climbing, fast coming down. Space hops you over a bump.', s.best.ski ? `${s.best.ski.toFixed(1)} seconds round the loop. The dogs and I are impressed.` : 'There’s a timing post by the lodge, if you want to put a number on it.'] };
    case 'opal':
      if (s.seeds.length >= 5) return { lines: ['Go on in and smell it. Peonies! Up here they bloom in July, when everyone else’s are long gone. Tonight we’re a little early.', 'All that summer sun is why the cabbages get so big. This one could seat a family.'] };
      if (s.garden) return { lines: [`${s.seeds.length} of 5 so far. The way into the maze is right across from the greenhouse. The marker points at the nearest packet, but the walls won’t move for it.`] };
      return {
        lines: [
          'You’ve found the botanical garden! Five acres of flowers. You’ll have to take my word for it until June.',
          'I built a snow maze to keep busy, then the wind took five packets of my best seed right into the middle of it. I’ve been lost in there twice today.',
        ],
        ...(s.hasLantern ? { choice: { label: 'Find the seeds', action: 'start-garden' as const } } : {}),
      };
    case 'walt':
      if (s.fish.length >= 5) return { lines: [`All five kinds, and a ${s.bigFish}-incher among them. The chowder’s on. Don’t tell anyone what bait we used.`] };
      return { lines: ['Shh. There’s trout down there, and grayling, char, silver salmon and burbot.', 'Drop a line in any hole and watch the bobber. A little shiver is only a nibble. When it goes right under, pull.', s.fish.length ? `That’s ${s.fish.length} of 5 kinds. The fish can wait. So can I.` : 'Catch me one of each and I’ll make a chowder that’ll keep you warm till March.'] };
    case 'rowan':
      return { lines: ['Angel Rocks. Solid granite, and every ledge is an easy hop from the one before. Go up to the left and just keep circling.', 'From the top, hold Space and your scarf will carry you half way to Fox. There are rings to fly through. Start warm, because gliding is chilly work.', s.best.glide ? 'You landed it! I heard the cheer from here. That was me, cheering.' : 'If you miss a ring, no harm done. Snow’s soft. Come round and climb again.'] };
  }
}

export interface Objective { text: string; place: PlaceId; x: number; z: number; /** Ground level unless given. */ y?: number; /** Metres still to go, when the way there isn't straight. */ far?: number }

const TASK: Record<LanternId, (s: Save) => string> = {
  creamers: (s) => `Get the bells back from the ravens, ${s.bells.length} of 3`,
  icepark: () => 'Play the ice chimes for Margo',
  dredge: (s) => `Collect nuggets along the pipeline, ${s.nuggets.length} of ${NUGGETS.length}`,
  northpole: () => 'Run the mail for Pippa',
};
export const LANTERN_SPOT: Record<LanternId, readonly [number, number]> = {
  creamers: [-20, -84], icepark: [-112, 56], dredge: [102, -140], northpole: [158, 141],
};
const KEEPER: Record<LanternId, PersonId> = { creamers: 'hollis', icepark: 'margo', dredge: 'gus', northpole: 'pippa' };

/** What to do next, worked out from the save alone. The player is free to ignore the order. */
export function objectiveFor(s: Save, x = s.x, z = s.z): Objective {
  const person = (id: PersonId) => PEOPLE.find((p) => p.id === id)!;
  if (!s.hasLantern) return { text: 'Talk to Birdie by the clock tower', place: 'plaza', x: person('birdie').x, z: person('birdie').z };
  const lightable = s.ready.find((l) => !s.lit.includes(l));
  if (lightable) return { text: 'Light the Heart Lantern', place: lightable, x: LANTERN_SPOT[lightable][0], z: LANTERN_SPOT[lightable][1] };
  const open = LANTERNS.filter((l) => !s.lit.includes(l));
  if (!open.length) {
    if (s.finale && s.trek.stage < 4) return { text: s.trek.stage ? 'Birdie can take you back to the trail' : 'Birdie has spotted something to the north', place: 'plaza', x: person('birdie').x, z: person('birdie').z };
    if (s.finale) return { text: `Explore the valley. Cocoa found: ${s.cocoa.length} of ${COCOA.length}`, place: 'plaza', x: PLACES.plaza.x, z: PLACES.plaza.z };
    return { text: 'Climb Murphy Dome and light the beacon', place: 'dome', x: PLACES.dome.x + 1, z: PLACES.dome.z - 1 };
  }
  // Prefer a quest already under way nearby, then the suggested order.
  const here = open.find((l) => Math.hypot(PLACES[l].x - x, PLACES[l].z - z) < PLACES[l].r + 25);
  const next = here ?? open.find((l) => s.started.includes(l)) ?? open[0];
  if (s.started.includes(next)) {
    // Chimes and mail are (re)started by their keeper; the other two are out in the world.
    const k = person(KEEPER[next]);
    const [tx, tz] = next === 'dredge' ? [44, -150] : next === 'creamers' ? [PLACES.creamers.x, PLACES.creamers.z] : [k.x, k.z];
    return { text: TASK[next](s), place: next, x: tx, z: tz };
  }
  const k = person(KEEPER[next]);
  return { text: `Find ${k.name} at ${PLACES[next].name.replace('Gold Dredge & Pipeline', 'the gold dredge')}`, place: next, x: k.x, z: k.z };
}
