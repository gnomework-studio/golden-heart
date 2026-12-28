import type { Surface } from '../types';

/**
 * The White Mountains trail: chapter two's country. It lies far to one side of the valley in the same
 * world, so physics, dogs and camera work there unchanged. `t` is metres along the trail, heading
 * north (-z), and everything here is a pure function of position.
 */
export const TREK = {
  x: 1000, len: 2400,
  /** How far off the trail you can wander, and how wide the detailed ground is on each side. */
  roam: 72, strip: 90,
  herd: 600, river: 1040, ridge: 1600, cabin: 2310,
  storm: [1390, 1830] as const,
};
/** Anything east of this belongs to the trail, not the valley. */
export const TREK_EDGE = 720;
export const onTrek = (x: number): boolean => x > TREK_EDGE;
const ICE = -1.2;
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where the trail runs, side to side. The ground shader repeats this sum, so change both together. */
export const lineX = (t: number): number => {
  const free = smooth(10, 160, t) * (1 - smooth(2140, 2290, t));
  return TREK.x + free * (34 * Math.sin(t * 0.0063) + 22 * Math.sin(t * 0.0131 + 1.1) + 9 * Math.sin(t * 0.027 + 0.5));
};
export const LINE_GLSL = `
  float lineX(float t){ float f = smoothstep(10.,160.,t)*(1.-smoothstep(2140.,2290.,t));
    return ${TREK.x.toFixed(1)} + f*(34.*sin(t*.0063) + 22.*sin(t*.0131+1.1) + 9.*sin(t*.027+.5)); }`;
/** Which way the trail heads at t, as a player's yaw. */
export const lineYaw = (t: number): number => Math.atan2(lineX(t + 2) - lineX(t - 2), -4);
/** Signed metres to the side of the trail. Positive is east. */
export const lateral = (x: number, z: number): number => (x - lineX(-z)) / Math.hypot(1, (lineX(-z + 1) - lineX(-z - 1)) / 2);
/** A spot beside the trail. */
export const beside = (t: number, side: number): { x: number; z: number } => ({ x: lineX(t) + side, z: -t });

/** Metres from the middle of the Tolovana, which crosses the trail from east to west. */
export const crossing = (x: number, z: number): number => Math.abs(-z - TREK.river - 10 * Math.sin((x - TREK.x) * 0.025));

/** Open water in the river ice: [t, side, radius]. */
export const LEADS: ReadonlyArray<readonly [number, number, number]> = [[1031, 2.5, 5.6], [1052, -13.5, 5], [1053, 11, 5.4], [1022, -18, 4.6], [1036, 19, 4.4]];
/** Spruce boughs somebody stuck in the ice to show a safe way through. */
export const BOUGHS: ReadonlyArray<readonly [number, number]> = [[996, -1.5], [1006, -4], [1016, -6.5], [1026, -7.5], [1036, -7], [1046, -4.5], [1056, -2], [1066, -0.5]];
export const inLead = (x: number, z: number): boolean => LEADS.some(([t, s, r]) => Math.hypot(x - lineX(t) - s, z + t) < r);

/** Level ground: where you set out, and the halfway cabin's yard. */
const PADS = [{ ...beside(6, 0), r: 16, h: 4 }, { ...beside(TREK.cabin, 8), r: 27, h: 8 }];

export function trekHeight(x: number, z: number): number {
  const t = -z;
  const d = Math.abs(lateral(x, z));
  const ridge = smooth(1170, 1520, t) * (1 - smooth(1760, 2160, t));
  let h = 4 + 1.5 * Math.sin(t * 0.011) + 0.7 * Math.sin(t * 0.031 + 1) + 33 * ridge;
  h += (Math.sin(x * 0.041 + 1.3) * Math.cos(z * 0.037) * 1.7 + Math.sin(x * 0.11 + z * 0.07) * 0.4) * smooth(3, 18, d);
  // Wooded walls down in the flats. Up on the ridge the ground falls away on both sides.
  h += smooth(30, 150, d) * (17 * (1 - ridge) - 30 * ridge) + 15 * (smooth(-14, -150, t) + smooth(TREK.len + 20, TREK.len + 170, t));
  for (const p of PADS) {
    const pd = Math.hypot(x - p.x, z - p.z);
    if (pd < p.r + 18) h += (p.h - h) * smooth(p.r + 18, p.r, pd);
  }
  const rd = crossing(x, z);
  if (rd < 70) h = ICE + (h - ICE) * smooth(27, 68, rd);
  return h;
}

/** The hills beyond reach, for looking at. */
export function trekLand(x: number, z: number): number {
  const d = Math.abs(x - lineX(-z));
  const swell = 0.5 + 0.5 * Math.sin(x * 0.0113 + 1.7) * Math.cos(z * 0.0097 + 0.6) + 0.22 * Math.sin(x * 0.029 + z * 0.021);
  return trekHeight(x, z) + smooth(110, 380, d) * smooth(30, 150, crossing(x, z)) * swell * 40;
}

export function trekSurface(x: number, z: number): Surface {
  if (crossing(x, z) < 26) return 'ice';
  const d = Math.abs(lateral(x, z));
  if (d < 3.2) return 'trail';
  const c = PADS[1];
  return Math.hypot(x - c.x, z - c.z) < 13 ? 'trail' : 'snow';
}

export function boundTrek(x: number, z: number): { x: number; z: number } {
  const bz = Math.max(-TREK.len - 8, Math.min(14, z));
  const mid = lineX(-bz);
  return { x: Math.max(mid - TREK.roam, Math.min(mid + TREK.roam, x)), z: bz };
}

/** 0 in clear air, 1 in the thick of the blow up on the ridge. */
export const stormAt = (t: number): number => smooth(TREK.storm[0], TREK.storm[0] + 90, t) * (1 - smooth(TREK.storm[1] - 90, TREK.storm[1], t));

export const trekPlace = (t: number): string =>
  t < 40 ? 'White Mountains Trail' : t < 960 ? 'Goldstream Flats' : t < 1120 ? 'Tolovana Crossing' : t < 1380 ? 'The Long Climb' : t < 1840 ? 'Windy Ridge' : t < 2240 ? 'Down to the Timber' : 'Halfway Cabin';

export interface Tree { x: number; z: number; y: number; kind: 'spruce' | 'birch'; scale: number; lean: number; rot: number }

export function plantTrek(rand: () => number): Tree[] {
  const trees: Tree[] = [];
  for (let i = 0; i < 9000 && trees.length < 3300; i++) {
    const t = -34 + rand() * (TREK.len + 68);
    const side = (rand() * 2 - 1) * (TREK.strip - 3);
    const [r1, r2, r3] = [rand(), rand(), rand()];
    const x = lineX(t) + side;
    const z = -t;
    if (Math.abs(lateral(x, z)) < 5.5 || crossing(x, z) < 31) continue;
    if (PADS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 1)) continue;
    const y = trekHeight(x, z);
    if (y > 22 && r2 < smooth(22, 31, y)) continue; // Thinning out toward the bare ridge
    const grove = Math.sin(x * 0.03 + 2) + Math.cos(z * 0.021) + (y - 6) * 0.05;
    const kind = grove + r1 * 1.4 > 1.35 && y < 26 ? 'birch' : 'spruce';
    trees.push({ x, z, y, kind, scale: (0.75 + r2 * 0.75) * (1 - 0.4 * smooth(22, 34, y)), lean: (kind === 'spruce' ? 0.16 : 0.07) * (r3 - 0.5) * 2, rot: r1 * Math.PI * 2 });
  }
  return trees;
}
