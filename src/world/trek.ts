import type { Surface } from '../types';

/**
 * The long trail north: chapter two's country. It lies far to one side of the valley in the same
 * world, so physics, dogs and camera work there unchanged. `t` is metres along the trail, heading
 * north (-z). The journey is four legs. Each uses the same stretch of world, one at a time, and
 * everything here is a pure function of position and the leg you're on.
 */
export const TREK = {
  x: 1000, len: 2400, cabin: 2310,
  /** How far off the trail you can wander, and how wide the detailed ground is on each side. */
  roam: 72, strip: 90,
};
/** Anything east of this belongs to the trail, not the valley. */
export const TREK_EDGE = 720;
export const onTrek = (x: number): boolean => x > TREK_EDGE;

type Three = readonly [number, number, number];
type Pair = readonly [number, number];

export interface Leg {
  /** Side-to-side swings of the trail: [metres, per metre, phase]. */
  waves: readonly [Three, Three, Three];
  /** High ground: starts rising, up, starts falling, down, how high. */
  ridge: readonly [number, number, number, number, number];
  /** How far the country rises (or falls) away from the trail, down low and up on the ridge. */
  walls: Pair;
  /** Rivers that cross the trail. */
  rivers: readonly number[];
  /** Long ice: [from, to, half width, 1 if it lies flat like a river]. */
  ice: ReadonlyArray<readonly [number, number, number, number]>;
  /** Blowing snow that hides the trail, and wind that only pushes. */
  storm: Pair | null;
  gusts: Pair | null;
  /** Open water: [t, side, radius]. */
  leads: readonly Three[];
  /** The best line, as [t, side], where it isn't the middle of the trail. Out there it's marked with boughs. */
  path: readonly Pair[];
  /** Which side of the line the boughs stand on. */
  boughs: 1 | -1 | 0;
  /** Trunks blown down over the trail: [t, from side, to side]. */
  logs: readonly Three[];
  /** Walls of broken river ice, open only where the line goes through. */
  pressure: readonly number[];
  caribou: number | null;
  moose: number | null;
  wolves: Pair | null;
  raven: boolean;
  shelters: readonly Pair[];
  places: ReadonlyArray<readonly [number, string]>;
  yard: number;
}

/** A river crossing with a clear way through. `m` swaps left for right. */
const ford = (r: number, m: number): { leads: Three[]; path: Pair[] } => ({
  leads: [[r - 9, 2.5 * m, 5.6], [r + 12, -13.5 * m, 5], [r + 13, 11 * m, 5.4], [r - 18, -18 * m, 4.6], [r - 4, 19 * m, 4.4]],
  path: ([[-60, 0], [-44, -1.5], [-34, -4], [-24, -6.5], [-14, -7.5], [-4, -7], [6, -4.5], [16, -2], [26, -0.5], [44, 0]] as const).map(([t, s]) => [r + t, s * m] as const),
});
const tolovana = ford(1040, 1);
const beaver = ford(720, -1);
const fossil = ford(1060, -1);
/** Down the frozen Yukon the line wanders from bank to bank. */
const yukon = (t: number): number => 17 * Math.sin((t - 660) * 0.0098) * Math.min(1, Math.max(0, (t - 640) / 120)) * Math.min(1, Math.max(0, (1880 - t) / 120));
const range = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

export const LEGS: readonly Leg[] = [
  {
    waves: [[34, 0.0063, 0], [22, 0.0131, 1.1], [9, 0.027, 0.5]], ridge: [1170, 1520, 1760, 2160, 33], walls: [17, -30],
    rivers: [1040], ice: [], storm: [1390, 1830], gusts: null, leads: tolovana.leads, path: tolovana.path, boughs: 1,
    logs: [], pressure: [], caribou: 600, moose: null, wolves: null, raven: false, shelters: [[1186, 8], [1868, -8.5]], yard: 27,
    places: [[0, 'White Mountains Trail'], [40, 'Goldstream Flats'], [960, 'Tolovana Crossing'], [1120, 'The Long Climb'], [1380, 'Windy Ridge'], [1840, 'Down to the Timber'], [2240, 'Halfway Cabin']],
  },
  {
    waves: [[30, 0.0071, 2.2], [24, 0.0118, 0.3], [8, 0.031, 1.9]], ridge: [1190, 1540, 1740, 2170, 46], walls: [24, 26],
    rivers: [720, 1060], ice: [[1500, 1730, 26, 0]], storm: null, gusts: [1470, 1760], leads: [...beaver.leads, ...fossil.leads], path: [...beaver.path, ...fossil.path], boughs: -1,
    logs: [], pressure: [], caribou: null, moose: 430, wolves: null, raven: false, shelters: [[1240, -8.5], [1840, 8.5]], yard: 27,
    places: [[0, 'Halfway Cabin'], [40, 'Moose Country'], [620, 'Beaver Creek'], [840, 'Two Creeks'], [960, 'Fossil Creek'], [1160, 'Up to the Pass'], [1480, 'The Glare'], [1760, 'Down the Far Side'], [2240, 'Pass Cabin']],
  },
  {
    waves: [[26, 0.0052, 1.2], [18, 0.0112, 2.6], [6, 0.024, 0.2]], ridge: [120, 330, 390, 590, 15], walls: [15, 8],
    rivers: [], ice: [[640, 1880, 54, 1]], storm: null, gusts: null,
    leads: range(720, 1800, 72).map((t, i): Three => [t, yukon(t) + (i % 2 ? 1 : -1) * (15 + (i % 3) * 5), 4.4 + (i % 3)]).filter(([, s]) => Math.abs(s) < 44),
    path: [[600, 0], ...range(640, 1880, 20).map((t): Pair => [t, yukon(t)]), [1920, 0]], boughs: 1,
    logs: [], pressure: [905, 1240, 1560], caribou: null, moose: null, wolves: [1010, 1500], raven: false, shelters: [[1075, 26], [1960, -8.5]], yard: 27,
    places: [[0, 'Pass Cabin'], [40, 'Last of the Hills'], [600, 'The Yukon'], [1900, 'Up the Bank'], [2240, 'Yukon Fish Camp']],
  },
  {
    waves: [[32, 0.0066, 3.6], [20, 0.0124, 0.9], [9, 0.026, 2.4]], ridge: [720, 1020, 1480, 1880, 26], walls: [17, -22],
    rivers: [], ice: [], storm: [900, 1470], gusts: null, leads: [],
    path: [[250, 0], [290, -4.5], [335, 0], [370, 4.5], [420, 0], [455, -4.5], [505, 0], [545, 4.5], [590, 0]], boughs: 0,
    logs: [[290, -0.6, 15], [370, -15, 0.6], [455, -0.6, 15], [545, -15, 0.6]], pressure: [], caribou: null, moose: null, wolves: null, raven: true, shelters: [[690, 8.5], [1530, -8.5]], yard: 44,
    places: [[0, 'Yukon Fish Camp'], [40, 'Blowdown Woods'], [660, 'Up to the Dome'], [900, 'The White Mile'], [1500, 'The Last Hill'], [2200, 'Quill Creek']],
  },
];

let at = 0;
let leg: Leg = LEGS[0];
/** Turn to another leg. Anything already built for the old one has to be built again. */
export function setLeg(i: number): void {
  at = Math.max(0, Math.min(LEGS.length - 1, i));
  leg = LEGS[at];
}
export const legNow = (): Leg => leg;
export const legIndex = (): number => at;

const ICE = -1.2;
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where the trail runs, side to side. The ground shader repeats this sum, so change both together. */
export const lineX = (t: number): number => {
  const free = smooth(10, 160, t) * (1 - smooth(2140, 2290, t));
  let sum = 0;
  if (free) for (const [a, f, p] of leg.waves) sum += a * Math.sin(t * f + p);
  return TREK.x + free * sum;
};
const f = (n: number): string => n.toFixed(5);
const riverWave = (x: number): number => 10 * Math.sin((x - TREK.x) * 0.025);

/** Metres from the nearest ice. Less than nothing out on it. */
export function iceDist(x: number, z: number): number {
  let near = Infinity;
  for (const r of leg.rivers) near = Math.min(near, Math.abs(-z - r - riverWave(x)) - 28);
  for (const [a, b, half] of leg.ice) near = Math.min(near, Math.max(Math.abs(x - lineX(-z)) - half, a + z, -z - b));
  return near;
}

/** The same shapes for the ground shader: the trail's line, distance to ice, and how drifted in it is. */
export const trekGlsl = (): string => `
  float lineX(float t){ float f = smoothstep(10.,160.,t)*(1.-smoothstep(2140.,2290.,t));
    return ${f(TREK.x)} + f*(${leg.waves.map(([a, w, p]) => `${f(a)}*sin(t*${f(w)}+${f(p)})`).join(' + ')}); }
  float iceDist(vec2 q, float mid){ float t = -q.y, n = 999.;
    ${leg.rivers.map((r) => `n = min(n, abs(t-${f(r)}-10.*sin((q.x-${f(TREK.x)})*.025))-28.);`).join('\n    ')}
    ${leg.ice.map(([a, b, half]) => `n = min(n, max(abs(q.x-mid)-${f(half)}, max(${f(a)}-t, t-${f(b)})));`).join('\n    ')}
    return n; }
  float blown(float t){ return ${leg.storm ? `smoothstep(${f(leg.storm[0])}, ${f(leg.storm[0] + 90)}, t)*(1.-smoothstep(${f(leg.storm[1] - 90)}, ${f(leg.storm[1])}, t))` : '0.'}; }`;

/** Which way the trail heads at t, as a player's yaw. */
export const lineYaw = (t: number): number => Math.atan2(lineX(t + 2) - lineX(t - 2), -4);
/** Signed metres to the side of the trail. Positive is east. */
export const lateral = (x: number, z: number): number => (x - lineX(-z)) / Math.hypot(1, (lineX(-z + 1) - lineX(-z - 1)) / 2);
/** A spot beside the trail. */
export const beside = (t: number, side: number): { x: number; z: number } => ({ x: lineX(t) + side, z: -t });

/** How far to the side the best line runs. */
export function pathSide(t: number): number {
  const p = leg.path;
  for (let i = 1; i < p.length; i++) if (t >= p[i - 1][0] && t < p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (t - p[i - 1][0])) / (p[i][0] - p[i - 1][0]);
  return 0;
}
export const inLead = (x: number, z: number): boolean => leg.leads.some(([t, s, r]) => Math.hypot(x - lineX(t) - s, z + t) < r);

/** Level ground: where you set out, and the yard at the far end. */
const pads = () => [{ ...beside(6, 0), r: at ? 26 : 16, h: 4 }, { ...beside(TREK.cabin, 8), r: leg.yard, h: 8 }];

export function trekHeight(x: number, z: number): number {
  const t = -z;
  const d = Math.abs(lateral(x, z));
  const [r0, r1, r2, r3, high] = leg.ridge;
  const ridge = smooth(r0, r1, t) * (1 - smooth(r2, r3, t));
  let h = 4 + 1.5 * Math.sin(t * 0.011) + 0.7 * Math.sin(t * 0.031 + 1) + high * ridge;
  h += (Math.sin(x * 0.041 + 1.3) * Math.cos(z * 0.037) * 1.7 + Math.sin(x * 0.11 + z * 0.07) * 0.4) * smooth(3, 18, d);
  h += smooth(30, 150, d) * (leg.walls[0] * (1 - ridge) + leg.walls[1] * ridge) + 15 * (smooth(-14, -150, t) + smooth(TREK.len + 20, TREK.len + 170, t));
  for (const p of pads()) {
    const pd = Math.hypot(x - p.x, z - p.z);
    if (pd < p.r + 18) h += (p.h - h) * smooth(p.r + 18, p.r, pd);
  }
  let level = Infinity;
  for (const r of leg.rivers) level = Math.min(level, Math.abs(t - r - riverWave(x)) - 28);
  for (const [a, b, half, flat] of leg.ice) if (flat) level = Math.min(level, Math.max(Math.abs(x - lineX(t)) - half, a - t, t - b));
  if (level < 42) h = ICE + (h - ICE) * smooth(-1, 40, level);
  return h;
}

/** The hills beyond reach, for looking at. */
export function trekLand(x: number, z: number): number {
  const d = Math.abs(x - lineX(-z));
  const swell = 0.5 + 0.5 * Math.sin(x * 0.0113 + 1.7 + at) * Math.cos(z * 0.0097 + 0.6 + at) + 0.22 * Math.sin(x * 0.029 + z * 0.021);
  return trekHeight(x, z) + smooth(110, 380, d) * smooth(2, 122, iceDist(x, z)) * swell * 40;
}

export function trekSurface(x: number, z: number): Surface {
  if (iceDist(x, z) < -2) return 'ice';
  if (Math.abs(lateral(x, z)) < 3.2) return 'trail';
  const c = pads()[1];
  return Math.hypot(x - c.x, z - c.z) < c.r / 2 ? 'trail' : 'snow';
}

export function boundTrek(x: number, z: number): { x: number; z: number } {
  const bz = Math.max(-TREK.len - 8, Math.min(14, z));
  const mid = lineX(-bz);
  return { x: Math.max(mid - TREK.roam, Math.min(mid + TREK.roam, x)), z: bz };
}

const within = (span: Pair | null, t: number, ease: number): number => (span ? smooth(span[0], span[0] + ease, t) * (1 - smooth(span[1] - ease, span[1], t)) : 0);
/** 0 in clear air, 1 in the thick of the blow. */
export const stormAt = (t: number): number => within(leg.storm, t, 90);
/** Wind strong enough to shove a sled, snow in it or not. */
export const windAt = (t: number): number => Math.max(stormAt(t), within(leg.gusts, t, 60));

export const trekPlace = (t: number): string => leg.places.reduce((name, [from, n]) => (t >= from ? n : name), leg.places[0][1]);

export interface Tree { x: number; z: number; y: number; kind: 'spruce' | 'birch'; scale: number; lean: number; rot: number }

export function plantTrek(rand: () => number): Tree[] {
  const trees: Tree[] = [];
  const clear = pads();
  for (let i = 0; i < 9000 && trees.length < 3300; i++) {
    const t = -34 + rand() * (TREK.len + 68);
    const side = (rand() * 2 - 1) * (TREK.strip - 3);
    const [r1, r2, r3] = [rand(), rand(), rand()];
    const x = lineX(t) + side;
    const z = -t;
    if (Math.abs(lateral(x, z)) < 5.5 || iceDist(x, z) < 3) continue;
    if (clear.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 1)) continue;
    if (leg.logs.some(([lt]) => Math.abs(lt - t) < 7 && Math.abs(side) < 17)) continue;
    const y = trekHeight(x, z);
    if (y > 22 && r2 < smooth(22, 31, y)) continue; // Thinning out toward the bare tops
    const grove = Math.sin(x * 0.03 + 2 + at) + Math.cos(z * 0.021 + at) + (y - 6) * 0.05 - (at === 3 ? 0.7 : 0);
    const kind = grove + r1 * 1.4 > 1.35 && y < 26 ? 'birch' : 'spruce';
    trees.push({ x, z, y, kind, scale: (0.75 + r2 * 0.75) * (1 - 0.4 * smooth(22, 34, y)), lean: (kind === 'spruce' ? 0.16 : 0.07) * (r3 - 0.5) * 2, rot: r1 * Math.PI * 2 });
  }
  return trees;
}
