import { PLACES } from './geography';

/** Angel Rocks: granite columns that climb round a central tower, each one an easy jump from the last. */
export const TOR = { x: 209, z: -182, half: 3.1, base: PLACES.angel.h, top: PLACES.angel.h + 15 };
export const LEDGES = Array.from({ length: 11 }, (_, i) => {
  const a = 2.24 + i * 0.571;
  return { x: TOR.x + Math.cos(a) * 5.4, z: TOR.z + Math.sin(a) * 5.4, half: 1.75, top: TOR.base + (i + 1) * 1.25 };
});
