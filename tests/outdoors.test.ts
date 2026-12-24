import { describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { Bus } from '../src/core/bus';
import { freshSave, reviveSave } from '../src/core/save';
import { medalFor, runInfo } from '../src/data/extras';
import { FISH } from '../src/data/outdoors';
import { PEOPLE } from '../src/data/story';
import { Adventures } from '../src/play/adventures';
import { Fishing } from '../src/play/fishing';
import { Player, sledView } from '../src/play/player';
import { Trials } from '../src/play/trials';
import { wrapAngle } from '../src/render/camera';
import { Particles } from '../src/render/effects';
import { FISH_HOLES, TRIAL_SPOTS, heightAt, surfaceAt } from '../src/world/geography';
import { DOOR, MAZE, MAZE_PLAN, cellOf } from '../src/world/maze';
import { LEDGES, TOR } from '../src/world/tor';

const { col } = buildWorld();
const DT = 1 / 60;
const make = () => {
  const save = { ...freshSave(), hasLantern: true, skis: true, garden: true };
  const bus = new Bus();
  const said: string[] = [];
  bus.on('banner', (b) => said.push(b.title));
  bus.on('toast', (t) => said.push(t.text));
  return { save, said, adv: new Adventures(() => save, bus, new Particles()), trials: new Trials(() => save, bus, new Particles(), () => {}) };
};
const toward = (p: Player, x: number, z: number) => {
  const d = Math.hypot(x - p.pos.x, z - p.pos.z) || 1;
  return { d, moveX: (x - p.pos.x) / d, moveZ: (z - p.pos.z) / d };
};

describe('the snow maze', () => {
  it('can be walked to every packet and back out', () => {
    const w = make();
    const p = new Player();
    p.place(MAZE_PLAN.door[0] + 2, MAZE_PLAN.door[1], 0);
    let at = DOOR;
    const walk = (path: ReadonlyArray<readonly [number, number]>) => path.forEach(([x, z]) => {
      let t = 0;
      for (; t < 60 * 5; t++) {
        const s = toward(p, x, z);
        if (s.d < 0.35) break;
        p.step(DT, input({ moveX: s.moveX, moveZ: s.moveZ }), 0, false, col, 0, true);
        w.adv.update(DT, p);
      }
      expect(t).toBeLessThan(60 * 5);
    });
    for (const [x, z] of MAZE_PLAN.seeds) {
      const to = cellOf(x, z);
      walk(MAZE_PLAN.path(at, to));
      at = to;
    }
    walk([...MAZE_PLAN.path(at, DOOR), MAZE_PLAN.door]);
    expect(w.adv.seedsDone).toBe(true);
    expect(w.said).toContain('June in December');
  });

  it('cannot be jumped over', () => {
    const p = new Player();
    p.place(MAZE_PLAN.door[0] + 2, MAZE_PLAN.door[1] + MAZE.cell, 0);
    for (let t = 0; t < 60 * 4; t++) p.step(DT, input({ moveX: -1, jump: t % 20 === 0 }), 0, false, col, 0, true);
    expect(p.pos.x).toBeGreaterThan(MAZE.x + (MAZE.n * MAZE.cell) / 2);
  });
});

describe('ice fishing', () => {
  it('has its holes on the ice', () => FISH_HOLES.forEach(([x, z]) => expect(surfaceAt(x, z)).toBe('ice')));

  it('lands a fish on a bite, and never on a nibble', () => {
    const f = new Fishing(() => 0.7);
    f.drop(0);
    expect(f.pull([])[0].kind).toBe('spooked');
    const seen: string[] = [];
    for (let t = 0; t < 60 * 30 && f.state !== 'bite'; t++) f.update(DT).forEach((e) => seen.push(e.kind));
    expect(seen).toContain('nibble');
    expect(f.pull([])[0].kind).toBe('caught');
    expect(f.state).toBe('idle');
  });

  it('gives a fair chance to react, then lets the fish go but keeps the line down', () => {
    const f = new Fishing(() => 0.1);
    f.drop(0);
    let held = 0;
    let missed = false;
    for (let t = 0; t < 60 * 20 && !missed; t++) { missed = f.update(DT).some((e) => e.kind === 'missed'); if (f.state === 'bite') held += DT; }
    expect(held).toBeGreaterThan(1.2);
    expect(f.state).toBe('wait');
  });

  it('fills the set in a sensible number of catches', () => {
    let total = 0;
    for (let i = 0; i < 200; i++) {
      const had: string[] = [];
      while (had.length < FISH.length) {
        const f = new Fishing();
        f.drop(0);
        while (f.state !== 'bite') f.update(DT * 6);
        const [e] = f.pull(had);
        if (e.kind === 'caught' && !had.includes(e.fish.id)) had.push(e.fish.id);
        total++;
      }
    }
    expect(total / 200).toBeLessThan(9);
  });
});

/** Up the ledges with a jump at each, and onto the top. */
function climb(p: Player): boolean {
  p.place(LEDGES[0].x - 3.4, LEDGES[0].z + 4.2, 0);
  for (const l of [...LEDGES, { x: TOR.x, z: TOR.z + TOR.half - 0.4, top: TOR.top }]) {
    for (let t = 0; t < 60 * 4; t++) {
      const s = toward(p, l.x, l.z);
      if (p.grounded && s.d < 0.5 && Math.abs(p.pos.y - l.top) < 0.1) break;
      p.step(DT, input({ moveX: s.moveX, moveZ: s.moveZ, jump: p.grounded && p.pos.y < l.top - 0.6 && s.d < 3 }), 0, false, col, 0, true);
    }
  }
  return p.grounded && Math.abs(p.pos.y - TOR.top) < 0.1;
}

describe('Angel Rocks', () => {
  it('can be climbed to the top', () => {
    const p = new Player();
    expect({ up: climb(p), y: p.pos.y }).toEqual({ up: true, y: TOR.top });
  });

  const glide = (hold: boolean, wobble = 0) => {
    const w = make();
    const p = new Player();
    climb(p);
    w.trials.start('glide');
    const gates = TRIAL_SPOTS.find((t) => t.id === 'glide')!.gates;
    let jumped = false;
    const gaps: string[] = [];
    let gate = 0;
    for (let t = 0; t < 60 * 40 && w.trials.going; t++) {
      const g = w.trials.going.gate;
      if (g !== gate) { gaps.push((p.pos.y - (gates[gate][2] ?? heightAt(p.pos.x, p.pos.z))).toFixed(1)); gate = g; }
      const s = toward(p, gates[g][0], gates[g][1]);
      const a = Math.atan2(s.moveX, s.moveZ) + Math.sin(t / 25) * wobble;
      const edge = !jumped && p.grounded && Math.max(Math.abs(p.pos.x - TOR.x), Math.abs(p.pos.z - TOR.z)) > TOR.half - 0.2;
      if (edge) jumped = true;
      p.step(DT, input({ moveX: Math.sin(a), moveZ: Math.cos(a), jump: edge, jumpHeld: hold && jumped }), 0, false, col, 0, false);
      w.trials.update(DT, p);
    }
    return { time: w.save.best.glide ?? null, warmth: p.warmth, gaps, end: [p.pos.x, p.pos.y, p.pos.z].map((v) => +v.toFixed(1)), said: w.said };
  };

  it('can be glided from top to landing, even with a shaky thumb', () => {
    const clean = glide(true);
    const shaky = glide(true, 0.6);
    console.info('glide flat out', JSON.stringify(clean), 'shaky', JSON.stringify(shaky));
    expect(clean.time).not.toBeNull();
    expect(shaky.time).not.toBeNull();
    expect(clean.warmth).toBeGreaterThan(20);
  });

  it('takes the scarf, not just a jump', () => expect(glide(false).time).toBeNull());
});

describe('skis', () => {
  const spot = TRIAL_SPOTS.find((t) => t.id === 'ski')!;
  const loop = (throttle: number) => {
    const w = make();
    const p = new Player();
    p.place(97, -55, 0.3 + Math.PI);
    p.skiing = true;
    w.trials.start('ski');
    let top = 0;
    for (let t = 0; t < 60 * 95 && w.trials.going; t++) {
      const [x, z] = spot.gates[w.trials.going.gate];
      const a = Math.max(-1.6, Math.min(1.6, wrapAngle(Math.atan2(x - p.pos.x, z - p.pos.z) - p.yaw) * 2));
      p.step(DT, input({ moveX: -Math.sin(a) * throttle, moveZ: -Math.cos(a) * throttle }), sledView(p), false, col, 0, true);
      w.trials.update(DT, p);
      top = Math.max(top, p.speed);
    }
    return { time: w.save.best.ski ?? null, top };
  };

  it('get round the loop, with gold in reach but not free', () => {
    const fast = loop(1);
    const easy = loop(0.55);
    console.info('ski flat out', JSON.stringify(fast), 'easy', JSON.stringify(easy));
    expect(medalFor(runInfo('ski'), fast.time)).toBe('gold');
    expect(easy.time).not.toBeNull();
    expect(medalFor(runInfo('ski'), easy.time)).not.toBe('gold');
    expect(fast.top).toBeGreaterThan(13);
  });
});

it('nobody new is standing inside anything', () => {
  for (const p of PEOPLE) {
    const s = col.resolve(p.x, heightAt(p.x, p.z), p.z, 0.3, 1.3);
    expect([p.id, Math.hypot(s.x - p.x, s.z - p.z) < 0.01]).toEqual([p.id, true]);
  }
});

it('loads saves from before the new places', () => {
  const { skis: _a, garden: _b, seeds: _c, fish: _d, bigFish: _e, ...old } = freshSave();
  expect(reviveSave(old)).toMatchObject({ skis: false, garden: false, seeds: [], fish: [], bigFish: 0 });
});
