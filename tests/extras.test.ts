import { describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { Bus } from '../src/core/bus';
import { freshSave, reviveSave } from '../src/core/save';
import { NOTES, RUNS, allNotes, medalFor, runInfo } from '../src/data/extras';
import { Player, sledView } from '../src/play/player';
import { SKETCH, Wildlife } from '../src/play/wildlife';
import { Trials } from '../src/play/trials';
import { wrapAngle } from '../src/render/camera';
import { Particles } from '../src/render/effects';
import { BOUND, HAUNTS, PIPE_TOP, PLACE_LIST, TRIAL_SPOTS, riverDistance, trailDistance, type AnimalId, type TrialId } from '../src/world/geography';

const { col, trees } = buildWorld();
const DT = 1 / 60;
const make = () => {
  const save = freshSave();
  save.hasLantern = true;
  save.lit = save.ready = ['creamers', 'icepark', 'dredge', 'northpole'];
  const bus = new Bus();
  const said: string[] = [];
  bus.on('banner', (b) => said.push(b.title));
  bus.on('toast', (t) => said.push(t.text));
  return { save, bus, said, wild: new Wildlife(() => save, bus, new Particles()), trials: new Trials(() => save, bus, new Particles(), () => {}) };
};

describe('field notes', () => {
  const ids = Object.keys(HAUNTS) as AnimalId[];

  it.each(ids)('gives the %s somewhere quiet and dry to live', (id) => {
    const h = HAUNTS[id];
    expect(riverDistance(h.x, h.z)).toBeGreaterThan(16 + h.roam);
    expect(trailDistance(h.x, h.z)).toBeGreaterThan(9);
    expect(trailDistance(h.x, h.z)).toBeLessThan(45);
    for (const p of PLACE_LIST) expect(Math.hypot(p.x - h.x, p.z - h.z)).toBeGreaterThan(p.r);
    const spot = col.resolve(h.x, 5, h.z, 1, 1.3);
    expect(Math.hypot(spot.x - h.x, spot.z - h.z)).toBeLessThan(0.01);
  });

  const approach = (id: AnimalId, push: number) => {
    const w = make();
    const a = w.wild.animals.find((o) => o.id === id)!;
    const p = new Player();
    p.place(a.x + 17, a.z, 0);
    for (let t = 0; t < 60 * 25; t++) {
      const dx = a.x - p.pos.x;
      const dz = a.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < SKETCH - 0.5) { a.door.run(); return { caught: true, ...w }; }
      p.step(DT, input({ moveX: (dx / d) * push, moveZ: (dz / d) * push }), 0, false, col, 0, true);
      w.wild.update(DT, p, col);
    }
    return { caught: false, ...w };
  };

  it.each(ids)('lets you creep up on the %s and sketch it', (id) => {
    const r = approach(id, 0.5);
    expect(r.caught).toBe(true);
    expect(r.save.notes).toEqual([id]);
  });

  it('is startled by running', () => {
    expect(approach('hare', 1).said.some((s) => s.includes('bolted'))).toBe(true);
  });

  it('fills the notebook', () => {
    const w = make();
    NOTES.forEach((n) => w.wild.sketchDoor(n.id, 0, 0).run());
    expect(allNotes(w.save)).toBe(true);
    expect(w.said.at(-1)).toBe('Notebook full');
  });
});

describe('timed runs', () => {
  it.each(TRIAL_SPOTS)('$id has a clear course', (t) => {
    for (const [x, z] of [t.post, ...t.gates]) {
      expect(Math.abs(x)).toBeLessThan(BOUND);
      expect(trees.filter((o) => Math.hypot(o.x - x, o.z - z) < 4).length).toBe(0);
    }
  });

  /** Plays a run the way a decent player would and returns the clock. */
  const play = (id: TrialId, throttle: number) => {
    const w = make();
    const run = runInfo(id);
    const p = new Player();
    const spot = TRIAL_SPOTS.find((t) => t.id === id)!;
    const [gx, gz] = spot.gates[0];
    if ((run.by === 'sled')) p.place(spot.post[0], spot.post[1], Math.atan2(gx - spot.post[0], gz - spot.post[1]));
    else { p.place(52.4, -150, Math.PI / 2); p.pos.y = p.prev.y = PIPE_TOP; }
    p.sledding = (run.by === 'sled');
    w.trials.start(id);
    p.rails = !w.trials.noRails;
    for (let t = 0; t < 60 * 100 && w.trials.going; t++) {
      const [x, z] = spot.gates[w.trials.going.gate];
      const dx = x - p.pos.x;
      const dz = z - p.pos.z;
      if ((run.by === 'sled')) {
        const a = Math.max(-1.6, Math.min(1.6, wrapAngle(Math.atan2(dx, dz) - p.yaw) * 2));
        p.step(DT, input({ moveX: -Math.sin(a) * throttle, moveZ: -Math.cos(a) * throttle }), sledView(p), false, col, 5, true);
      } else {
        const jump = p.grounded && [90.4, 119].some((e) => p.pos.x > e - 0.8 && p.pos.x < e);
        // Turn the corners square, because there is no railing.
        const corner = Math.abs(dz) > 0.5 && Math.abs(p.pos.x - (z < p.pos.z ? 72 : 108)) > 0.25;
        const cx = corner ? (z < p.pos.z ? 72 : 108) - p.pos.x : dx;
        const cz = corner ? 0 : Math.abs(dz) > 0.5 ? dz : dz * 0.5;
        const m = Math.hypot(cx, cz) || 1;
        const slow = corner && Math.abs(cx) < 1.5 ? 0.4 : throttle;
        p.step(DT, input({ moveX: corner ? (cx / m) * slow : Math.abs(dz) > 0.5 ? 0 : (cx / m) * slow, moveZ: (cz / m) * slow, jump, jumpHeld: !p.grounded }), 0, false, col, 0, true);
      }
      w.trials.update(DT, p);
    }
    return { time: w.save.best[id] ?? null, y: p.pos.y, ...w };
  };

  it.each(['river', 'dome', 'pipe'] as const)('%s can be finished, with gold in reach but not free', (id) => {
    const fast = play(id, 1);
    const easy = play(id, 0.5);
    console.info(`${id}: flat out ${fast.time?.toFixed(1)}, easy ${easy.time?.toFixed(1)}, gold ${runInfo(id).gold}, silver ${runInfo(id).silver}`);
    expect(fast.time).not.toBeNull();
    expect(easy.time).not.toBeNull();
    expect(medalFor(runInfo(id), fast.time)).toBe('gold');
    expect(medalFor(runInfo(id), easy.time)).not.toBe('gold');
  });

  it('really does let you fall during the pipeline dash', () => {
    const p = new Player();
    p.place(80, -156, 0);
    p.pos.y = p.prev.y = PIPE_TOP;
    p.rails = false;
    for (let t = 0; t < 90; t++) p.step(DT, input({ moveZ: 1 }), 0, false, col, 0, true);
    expect(p.pos.y).toBeLessThan(PIPE_TOP - 2);
  });

  it('stays shut until its lantern is lit', () => {
    const w = make();
    w.save.lit = [];
    w.save.hasLantern = false;
    for (const t of TRIAL_SPOTS) expect(w.trials.open(t.id)).toBe(false);
  });
});

describe('the save', () => {
  it('keeps notes and times, and copes with saves from before they existed', () => {
    const s = freshSave();
    s.notes = ['fox'];
    s.best = { river: 21.5 };
    expect(reviveSave(JSON.parse(JSON.stringify(s)))).toMatchObject({ notes: ['fox'], best: { river: 21.5 } });
    const { notes: _n, best: _b, ...old } = freshSave();
    expect(reviveSave(old)).toMatchObject({ notes: [], best: {} });
    expect(reviveSave({ best: { river: 'x', other: 4 } }).best).toEqual({});
    expect(RUNS.every((r) => r.gold < r.silver && r.silver < r.limit)).toBe(true);
  });
});
