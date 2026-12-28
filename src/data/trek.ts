import type { Save } from '../core/save';
import type { Person, Talk } from './story';
import { TREK, beside } from '../world/trek';

/** Chapter two: carrying a flame from the Heart Lanterns north to Quill Creek, the one village still dark. */
export const FERN: Omit<Person, 'id'> = {
  name: 'Fern', role: 'Keeps the halfway cabin', ...beside(TREK.cabin - 3, 8), yaw: 0.4, voice: 400, look: { parka: 0x2f6f6a, hat: 0xe0703c },
};

/** Split wood the wind scattered round Fern's yard: [t, side]. */
export const WOOD: ReadonlyArray<readonly [number, number]> = [[TREK.cabin - 17, 19], [TREK.cabin + 15, -5], [TREK.cabin + 16, 20]];

export function fernTalk(s: Save): Talk {
  const { stage, wood, met } = s.trek;
  if (stage > 0)
    return {
      lines: [
        'Your flame’s burning tall again, and mine’s lit off it. That’s two lights in the dark where there was one.',
        'Quill Creek is two more days north, over the pass. The trail past here is drifted shut tonight, so rest up. I’ll hold the fire.',
      ],
      choice: { label: 'Head back to Fairbanks', action: 'trek-home' },
    };
  if (!met)
    return {
      lines: [
        'Whoa, whoa! Come in out of that. Nobody’s crossed the ridge in a blow like this since my grandmother.',
        'Is that the flame from the Heart Lantern? Oh, she’s small. Wind’s been at her. She needs a proper stove to sit by.',
        'Trouble is, the wind took my woodpile too. Three bundles, blown all over the yard. Bring them in and I’ll get us a fire going.',
      ],
      choice: { label: 'Gather the wood', action: 'trek-wood' },
    };
  if (wood.length < WOOD.length) return { lines: [`That’s ${wood.length} of ${WOOD.length}. They’ll be half buried, so look for the orange twine.`] };
  return {
    lines: ['That’s the lot! Now watch. A little birch bark, a little patience, and we’ll put your flame to it.'],
    choice: { label: 'Light the stove', action: 'trek-light' },
  };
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
