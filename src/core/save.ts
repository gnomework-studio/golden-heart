import type { LanternId } from '../types';
import { LEGS, TREK, onTrek, setLeg } from '../world/trek';
import { BOUND, PLACES, inBounds, TRIAL_SPOTS, type TrialId } from '../world/geography';

export const LANTERNS: readonly LanternId[] = ['creamers', 'icepark', 'dredge', 'northpole'];
export const SAVE_KEY = 'golden-heart-save';
export const GHOST_KEY = 'golden-heart-ghosts';
export const SETTINGS_KEY = 'golden-heart-settings';

export interface Save {
  version: 1;
  x: number;
  z: number;
  seconds: number;
  hasLantern: boolean;
  met: string[];
  places: string[];
  /** Quests whose keeper has explained what they need. */
  started: LanternId[];
  /** Quests finished, with the lantern ready to light. */
  ready: LanternId[];
  lit: LanternId[];
  bells: number[];
  nuggets: number[];
  cocoa: string[];
  soaked: boolean;
  mailBest: number | null;
  finale: boolean;
  /** Animals sketched in the field notebook. */
  notes: string[];
  /** Best time in seconds for each timed run. */
  best: Partial<Record<TrialId, number>>;
  /** Juniper has lent you a pair of skis. */
  skis: boolean;
  /** Opal has asked for her seeds. */
  garden: boolean;
  seeds: number[];
  fish: string[];
  bigFish: number;
  /** Chapter two: out on the trail or not, legs finished, the leg being ridden, and how its host's favour is going. */
  trek: { on: boolean; stage: number; leg: number; met: boolean; wood: number[] };
}

export const freshSave = (): Save => ({
  version: 1, x: PLACES.plaza.x + 1, z: PLACES.plaza.z + 14, seconds: 0, hasLantern: false,
  met: [], places: [], started: [], ready: [], lit: [], bells: [], nuggets: [], cocoa: [],
  soaked: false, mailBest: null, finale: false, notes: [], best: {},
  skis: false, garden: false, seeds: [], fish: [], bigFish: 0,
  trek: { on: false, stage: 0, leg: 0, met: false, wood: [] },
});

/** Accepts anything that was in storage and returns something safe to play. */
export function reviveSave(raw: unknown): Save {
  const base = freshSave();
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const list = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? [...new Set(v.filter(ok))] : []);
  const isStr = (x: unknown): x is string => typeof x === 'string';
  const isLantern = (x: unknown): x is LanternId => LANTERNS.includes(x as LanternId);
  const upTo = (n: number) => (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n;
  const lit = list(o.lit, isLantern);
  const ready = [...new Set([...list(o.ready, isLantern), ...lit])];
  const finale = o.finale === true && lit.length === LANTERNS.length;
  const t = (o.trek && typeof o.trek === 'object' ? o.trek : {}) as Record<string, unknown>;
  const [x, z] = [num(o.x, base.x), num(o.z, base.z)];
  // Out on the trail only if the story got that far and the spot agrees
  const on = finale && t.on === true && onTrek(x) && Math.abs(x - TREK.x) < 200;
  const stage = finale ? Math.max(0, Math.min(LEGS.length, Math.floor(num(t.stage, 0)))) : 0;
  // Nobody can be on a leg they haven't reached
  const leg = Math.max(0, Math.min(stage, LEGS.length - 1, Math.floor(num(t.leg, 0))));
  setLeg(leg);
  const at = on || Math.abs(x) <= BOUND + 1 ? inBounds(x, z) : base;
  const wood = list(t.wood, upTo(3));
  return {
    version: 1,
    x: at.x,
    z: at.z,
    seconds: Math.max(0, num(o.seconds, 0)),
    hasLantern: o.hasLantern === true || lit.length > 0,
    met: list(o.met, isStr),
    places: list(o.places, isStr),
    started: [...new Set([...list(o.started, isLantern), ...ready])],
    ready,
    lit,
    bells: list(o.bells, upTo(3)),
    nuggets: list(o.nuggets, upTo(6)),
    cocoa: list(o.cocoa, isStr),
    soaked: o.soaked === true,
    mailBest: typeof o.mailBest === 'number' && o.mailBest > 0 ? o.mailBest : null,
    notes: list(o.notes, isStr),
    skis: o.skis === true,
    garden: o.garden === true,
    seeds: list(o.seeds, upTo(5)),
    fish: list(o.fish, isStr),
    bigFish: Math.max(0, num(o.bigFish, 0)),
    best: Object.fromEntries(TRIAL_SPOTS.flatMap(({ id }) => {
      const t = (o.best as Record<string, unknown> | undefined)?.[id];
      return typeof t === 'number' && Number.isFinite(t) && t > 0 ? [[id, t]] : [];
    })),
    finale,
    trek: { on, stage, leg, met: finale && t.met === true, wood },
  };
}

/** Private browsing and sandboxed frames can throw on any storage access. */
export const storage = {
  read(key: string): unknown {
    try {
      const text = localStorage.getItem(key);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* Playing without a save is fine. */
    }
  },
};
