/** Story text names keys. On a phone it should name the buttons on the screen. */
const TOUCH: ReadonlyArray<readonly [RegExp, string]> = [
  [/Press Shift/g, 'Tap Sled'],
  [/press Shift/g, 'tap Sled'],
  [/with Shift/g, 'with Sled'],
  [/Press M/g, 'Tap Map'],
  [/Hold X to creep closer/g, 'Push the stick gently to creep closer'],
  [/Press R\b/g, 'Tap Skis'],
  [/hold Space/g, 'hold Jump'],
  [/Space hops/g, 'Jump hops'],
  [/Hold Space/g, 'Hold Jump'],
  [/Space makes/g, 'Jump makes'],
  [/Ring them with E/g, 'Just tap them'],
  [/with F\b/g, 'with Throw'],
  [/press F\b/g, 'tap Throw'],
];

export const forDevice = (text: string, touch: boolean): string => (touch ? TOUCH.reduce((t, [from, to]) => t.replace(from, to), text) : text);

const KEYBOARD = [['W A S D', 'Move or steer'], ['Space', 'Jump, sprint the dogs'], ['Hold Space', 'Glide on your scarf'], ['E', 'Talk, light, ring'], ['Shift', 'Ride or whistle'], ['R', 'Skis on or off'], ['F or click', 'Throw a snowball'], ['X', 'Brake the sled, or creep'], ['Drag, Q, C', 'Look around'], ['Scroll', 'Zoom'], ['M', 'Trail map'], ['Esc or P', 'Pause']];
const BUTTONS = [['Stick', 'Move or steer. Gently to creep'], ['Jump', 'Jump, sprint the dogs'], ['Hold Jump', 'Glide on your scarf'], ['Sled', 'Ride or whistle'], ['Skis', 'Skis on or off, once you have them'], ['Throw', 'Throw a snowball'], ['Drag', 'Look around'], ['Pinch', 'Zoom']];
export const controls = (touch: boolean): string[][] => (touch ? BUTTONS : KEYBOARD);
