import type { Place, PlaceId, Surface } from '../types';
import { boundTrek, onTrek, trekHeight, trekSurface } from './trek';

/**
 * The Tanana Valley, squeezed into a playable square. +x is east and +z is south, and every
 * landmark sits in roughly its true compass direction from downtown.
 *
 * Pure functions only: physics, rendering, the paper map and the tests all read this one source.
 */
export const WORLD_SIZE = 560;
export const HALF = WORLD_SIZE / 2;
/** How far from the centre the player can go. */
export const BOUND = HALF - 20;
export const ICE_LEVEL = -1.2;

export const PLACES: Record<PlaceId, Place> = {
  plaza: { id: 'plaza', name: 'Golden Heart Plaza', blurb: 'Downtown Fairbanks, on the Chena River', x: 0, z: 48, r: 25, h: 2 },
  creamers: { id: 'creamers', name: 'Creamer’s Field', blurb: 'The old dairy, now run by birds', x: -30, z: -105, r: 36, h: 3 },
  icepark: { id: 'icepark', name: 'Ice Park', blurb: 'Carved from river ice clear enough to read through', x: -125, z: 62, r: 28, h: 1.5 },
  dredge: { id: 'dredge', name: 'Gold Dredge & Pipeline', blurb: 'Fox, ten miles up the road', x: 95, z: -160, r: 60, h: 4 },
  northpole: { id: 'northpole', name: 'North Pole', blurb: 'The town. Yes, really', x: 150, z: 150, r: 32, h: 2.5 },
  hotsprings: { id: 'hotsprings', name: 'Chena Hot Springs', blurb: '106 degrees above, 40 below', x: 218, z: -70, r: 24, h: 6 },
  dome: { id: 'dome', name: 'Murphy Dome', blurb: 'Above the ice fog, above the trees', x: -180, z: -150, r: 15, h: 40 },
  birchhill: { id: 'birchhill', name: 'Birch Hill', blurb: 'Ski trails through the birches', x: 96, z: -50, r: 14, h: 4.5 },
  garden: { id: 'garden', name: 'Georgeson Botanical Garden', blurb: 'Asleep under the snow, mostly', x: -72, z: -66, r: 21, h: 3.5 },
  lake: { id: 'lake', name: 'Chena Lake', blurb: 'Two feet of ice and plenty of fish', x: 80, z: 200, r: 27, h: 1 },
  angel: { id: 'angel', name: 'Angel Rocks', blurb: 'Granite towers, and a long way down', x: 205, z: -176, r: 17, h: 17 },
};
export const PLACE_LIST = Object.values(PLACES);

/** Level ground that isn't a destination: the far end of the footbridge. */
const PADS = [...PLACE_LIST, { x: 16, z: -24, r: 14, h: 2 }];

export const BRIDGE = { x: 16, halfWidth: 3, minZ: -14, maxZ: 43, top: 2.35 };

export const TRAILS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[0, 48], [16, 44], [16, -24], [-5, -60], [-30, -88]],
  [[-30, -88], [-80, -122], [-128, -130], [-180, -150]],
  [[16, -24], [50, -66], [68, -110], [95, -140]],
  [[95, -140], [150, -118], [218, -70]],
  [[0, 48], [-50, 60], [-90, 68], [-125, 62]],
  [[0, 48], [30, 53], [56, 86], [100, 124], [150, 150]],
  [[150, 150], [204, 92], [228, 12], [218, -70]],
  [[-125, 62], [-134, 8], [-142, -64], [-180, -150]],
  [[50, -66], [74, -58], [96, -50]],
  // Birch Hill's ski loop: up the back, down the front.
  [[96, -50], [102, -78], [122, -94], [144, -84], [140, -64], [162, -50], [146, -32], [120, -34], [96, -50]],
  [[-30, -88], [-54, -80], [-60, -72]],
  [[27, 53], [24, 84], [32, 130], [56, 170], [76, 192]],
  [[80, 200], [112, 184], [150, 150]],
  [[150, -118], [180, -146], [198, -168]],
  // The mail trail: leaves the river ice and heads back to North Pole.
  [[118, 14], [124, 60], [114, 100], [100, 124]],
];

export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Centre line of the Chena as it wanders from east to west. */
export const riverZ = (x: number): number => 18 * Math.sin(x * 0.016) + 10 * Math.sin(x * 0.037 + 1);

export function riverDistance(x: number, z: number): number {
  const slope = (riverZ(x + 1) - riverZ(x - 1)) / 2;
  return Math.abs(z - riverZ(x)) / Math.hypot(1, slope);
}

export function trailDistance(x: number, z: number): number {
  let best = Infinity;
  for (const line of TRAILS) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1];
      const [bx, bz] = line[i];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) best = d;
    }
  }
  return best;
}

export function heightAt(x: number, z: number): number {
  if (onTrek(x)) return trekHeight(x, z);
  return valleyHeight(x, z);
}

/** Keeps anyone on foot or runners inside the country they're in. */
export const inBounds = (x: number, z: number): { x: number; z: number } =>
  onTrek(x) ? boundTrek(x, z) : { x: Math.max(-BOUND, Math.min(BOUND, x)), z: Math.max(-BOUND, Math.min(BOUND, z)) };

function valleyHeight(x: number, z: number): number {
  const roll =
    Math.sin(x * 0.041 + 1.3) * Math.cos(z * 0.037) * 1.5 +
    Math.sin(x * 0.017 - z * 0.023) * 2.2 +
    Math.sin(x * 0.11 + z * 0.07) * 0.35;
  let h = 3.4 + roll;

  const dome = PLACES.dome;
  const domeD = Math.hypot(x - dome.x, z - dome.z);
  h += 38 * Math.exp(-((domeD / 62) ** 2));

  h += 27 * Math.exp(-((Math.hypot(x - 140, z + 64) / 36) ** 2)); // Birch Hill
  h += 13 * Math.exp(-((Math.hypot(x - 207, z + 181) / 42) ** 2)); // Angel Rocks

  // Birch hills ring the valley and quietly mark the edge of the world.
  const edge = Math.max(Math.abs(x), Math.abs(z)) / HALF;
  // Lower along the south, so the Alaska Range shows over the top of them.
  h += smooth(0.86, 1, edge) * (24 - 13 * smooth(0.1, 0.7, z / HALF));

  for (const p of PADS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 16) h += (p.h - h) * smooth(p.r + 16, p.r, d);
  }

  const rd = riverDistance(x, z);
  if (rd < 25) h = ICE_LEVEL + (h - ICE_LEVEL) * smooth(11, 25, rd);
  return h;
}

/** The hills carry on past the edge of the map, to be looked at and never reached. */
export function landHeight(x: number, z: number): number {
  const out = Math.max(Math.abs(x), Math.abs(z));
  const h = valleyHeight(x, z);
  if (out <= HALF) return h;
  const t = smooth(HALF - 10, HALF + 220, out) * smooth(22, 130, riverDistance(x, z));
  const swell = 0.5 + 0.5 * Math.sin(x * 0.0113 + 1.7) * Math.cos(z * 0.0127 + 0.6) + 0.22 * Math.sin(x * 0.029 + z * 0.021);
  return h + t * swell * (46 - 36 * smooth(0.1, 0.7, z / HALF));
}

export const LAKE = { x: PLACES.lake.x, z: PLACES.lake.z, r: 19 };
export const FISH_HOLES: ReadonlyArray<readonly [number, number]> = [[71, 205], [83, 212], [91, 202]];
const POND = { x: PLACES.icepark.x + 2, z: PLACES.icepark.z - 2, r: 13 };

export function surfaceAt(x: number, z: number): Surface {
  if (onTrek(x)) return trekSurface(x, z);
  if (riverDistance(x, z) < 11.5) return 'ice';
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r) return 'ice';
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r) return 'ice';
  const p = PLACES.plaza;
  if (Math.hypot(x - p.x, z - p.z) < 14) return 'trail';
  return trailDistance(x, z) < 3.2 ? 'trail' : 'snow';
}

export function nearestPlace(x: number, z: number, pad = 14): Place | null {
  let best: Place | null = null;
  let bestD = Infinity;
  for (const p of PLACE_LIST) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + pad && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/**
 * Fahrenheit. Fairbanks sits in a bowl of settled cold air, so climbing makes it *warmer*:
 * the winter inversion that locals drive uphill to enjoy.
 */
export const temperatureAt = (x: number, z: number): number =>
  Math.round(-40 + Math.max(0, Math.min(30, (heightAt(x, z) - 2) * 0.75)));

/** Small deterministic generator, so the forest is the same every time. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ground for things that aren't physics bodies, such as the dogs. Knows whether you're on the bridge or under it. */
export function walkHeight(x: number, z: number, nearY: number): number {
  const onBridge = Math.abs(x - BRIDGE.x) < BRIDGE.halfWidth && z > BRIDGE.minZ && z < BRIDGE.maxZ && nearY > 0.9;
  return onBridge ? Math.max(BRIDGE.top, heightAt(x, z)) : heightAt(x, z);
}

export interface Tree {
  x: number;
  z: number;
  y: number;
  kind: 'spruce' | 'birch';
  scale: number;
  lean: number;
  rot: number;
}

/** Lived-in cabins along the trails. [x, z, door faces, wall colour] */
export const HOMES: ReadonlyArray<readonly [number, number, 'n' | 's' | 'e' | 'w', number]> = [
  [-62, 74, 'n', 0x7d5140], [44, 92, 'n', 0x4a6a7a], [34, -70, 'e', 0x9b5a45], [-96, -112, 's', 0x6d7a4a],
  [186, 124, 'w', 0x8a5a3c], [-150, 14, 'e', 0x7e4a4a], [160, -104, 's', 0x5a6a86],
];

export function plantForest(): Tree[] {
  const rand = rng(1903); // The year E. T. Barnette's trading post became a town.
  const trees: Tree[] = [];
  for (let i = 0; i < 5200 && trees.length < 2300; i++) {
    const x = (rand() - 0.5) * (WORLD_SIZE - 6);
    const z = (rand() - 0.5) * (WORLD_SIZE - 6);
    const r1 = rand();
    const r2 = rand();
    const r3 = rand();
    if (trailDistance(x, z) < 6 || riverDistance(x, z) < 15) continue;
    if (PADS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 2)) continue;
    if (HOMES.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 8)) continue;
    if (MAIL_GATES.some(([gx, gz]) => Math.hypot(x - gx, z - gz) < 8)) continue;
    if (TRIAL_SPOTS.some((t) => [t.post, ...t.gates].some(([gx, gz]) => Math.hypot(x - gx, z - gz) < 6))) continue;
    if (Object.values(HAUNTS).some((a) => Math.hypot(x - a.x, z - a.z) < 8)) continue;
    const y = heightAt(x, z);
    if (y > 27 && Math.hypot(x - PLACES.dome.x, z - PLACES.dome.z) < 90) continue; // Treeline
    const grove = Math.sin(x * 0.03 + 2) + Math.cos(z * 0.034) + (y - 4) * 0.08;
    const kind = grove + r1 * 1.4 > 1.1 ? 'birch' : 'spruce';
    trees.push({
      x, z, y, kind,
      scale: 0.75 + r2 * 0.75,
      // Black spruce on permafrost tilt every which way. People call it a drunken forest.
      lean: (kind === 'spruce' ? 0.16 : 0.07) * (r3 - 0.5) * 2,
      rot: r1 * Math.PI * 2,
    });
  }
  return trees;
}

/** Pippa's mail run: out along the hot springs trail, home by the frozen river. */
export const MAIL_GATES: ReadonlyArray<readonly [number, number]> = [
  [172, 126], [190, 107], [204, 92], [213, 62], [221, 36], [212, riverZ(212)], [190, riverZ(190)],
  [166, riverZ(166)], [142, riverZ(142)], [121, 38], [122, 70], [113, 102], [124, 135],
];

/** Flat-topped pipeline runs, [x0, x1, z]. The breaks between them have to be jumped. */
export const PIPE_RUNS: ReadonlyArray<readonly [number, number, number]> = [
  [52, 72, -150], [72, 90.4, -156], [93.6, 108, -156], [108, 119, -150], [123, 143, -150],
];
export const PIPE_TOP = PLACES.dredge.h + 3.5;

/** Ladders beside the jumps, so a miss costs seconds and not the whole walk back. */
export const LADDERS: ReadonlyArray<readonly [number, number]> = [[87.6, -156], [116.2, -150]];
export const NUGGETS: ReadonlyArray<readonly [number, number]> = [
  [64, -150], [82, -156], [101, -156], [113, -150], [131, -150], [141, -150],
];

/** Thermoses of cocoa tucked around the valley. [x, z, height above whatever is underfoot] */
export const COCOA: ReadonlyArray<{ id: string; x: number; z: number; y?: number }> = [
  { id: 'bridge', x: 16, z: riverZ(16) },
  { id: 'plaza', x: -20, z: 34 },
  { id: 'barn', x: -46, z: -128 },
  { id: 'dredge', x: 72, z: -153, y: PIPE_TOP },
  { id: 'icepark', x: -146, z: 74 },
  { id: 'pole', x: 172, z: 166 },
  { id: 'river', x: -62, z: riverZ(-62) },
  { id: 'dome', x: -192, z: -152 },
];

export type TrialId = 'river' | 'dome' | 'pipe' | 'ski' | 'glide';
export interface TrialSpot {
  id: TrialId;
  /** Where the timing post stands. */
  post: readonly [number, number];
  /** Which way its sign faces: toward whoever is walking up. */
  face: number;
  /** [x, z, height if it isn't on the ground] */
  gates: ReadonlyArray<readonly [number, number, number?]>;
  /** Height of the post, if it isn't on the ground. */
  postY?: number;
}
export const TRIAL_SPOTS: readonly TrialSpot[] = [
  {
    // A slalom west along the river ice, from the footbridge to the edge of the valley.
    id: 'river', post: [4, -12], face: 2.36,
    gates: [-8, -50, -74, -98, -122, -146, -170, -194, -218, -240].map((x, i, all) => [x, riverZ(x) + (i === 0 || i === all.length - 1 ? 0 : i % 2 ? 5 : -5)] as const),
  },
  { id: 'dome', post: [-168, -139], face: -2.3, gates: [[-172, -131], [-162, -109], [-152, -87], [-142, -64], [-139, -37], [-136, -10], [-131, 16], [-112, 36], [-92, 54], [-70, 64], [-50, 60], [-28, 54]] },
  { id: 'pipe', post: [40, -146], face: 0.7, gates: ([[54, -150], [70, -150], [75, -156], [89, -156], [95, -156], [105, -156], [111, -150], [117.5, -150], [124.5, -150], [140, -150]] as const).map(([x, z]) => [x, z, PIPE_TOP] as const) },
  { id: 'ski', post: [89, -62], face: 0.5, gates: [[99, -64], [102, -78], [122, -94], [144, -84], [140, -64], [162, -50], [146, -32], [120, -34], [99, -48]] },
  {
    // Off the top of Angel Rocks and down over the trail. The last gate is where to land.
    id: 'glide', post: [207.5, -183.5], postY: PLACES.angel.h + 15, face: 2.4,
    gates: [16, 32, 48, 64, 90].map((s, i, all) => [209 - s * 0.678, -182 + s * 0.735, i === all.length - 1 ? undefined : 34.4 - (s - 6) * 0.29] as const),
  },
];

export type AnimalId = 'hare' | 'fox' | 'owl' | 'ptarmigan' | 'caribou' | 'lynx';
/** Quiet corners between the landmarks where the animals keep to themselves. */
export const HAUNTS: Record<AnimalId, { x: number; z: number; roam: number }> = {
  hare: { x: 56, z: -44, roam: 7 },
  fox: { x: -38, z: 100, roam: 10 },
  owl: { x: -108, z: -54, roam: 0 },
  ptarmigan: { x: -112, z: -156, roam: 5 },
  caribou: { x: 156, z: 62, roam: 10 },
  lynx: { x: 192, z: -28, roam: 9 },
};
