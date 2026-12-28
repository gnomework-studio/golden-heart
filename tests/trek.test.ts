import { describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { Bus } from '../src/core/bus';
import { freshSave, reviveSave } from '../src/core/save';
import { fernTalk, WOOD, FERN } from '../src/data/trek';
import { talkTo } from '../src/data/story';
import { Player, sledView } from '../src/play/player';
import { EMBER, Trek } from '../src/play/trek';
import { Halos, Particles } from '../src/render/effects';
import { heightAt, inBounds, surfaceAt } from '../src/world/geography';
import { BOUGHS, TREK, beside, inLead, lateral, lineX, onTrek, plantTrek, stormAt } from '../src/world/trek';
import { buildTrekscape } from '../src/world/trekscape';
import { rng } from '../src/world/geography';
import { wrapAngle } from '../src/render/camera';
import type { InputFrame } from '../src/types';

const done = () => ({ ...freshSave(), hasLantern: true, lit: ['creamers', 'icepark', 'dredge', 'northpole'], finale: true });
const { col } = buildWorld();
buildTrekscape(col, new Halos());
const trees = plantTrek(rng(1925));
for (const t of trees) col.addPost({ x: t.x, z: t.z, r: 0.38 * t.scale, minY: t.y - 1, maxY: t.y + 5 });

function setOut() {
  const save = reviveSave(done());
  save.trek.on = true;
  const trek = new Trek(() => save, new Bus(), new Particles(), col, () => undefined);
  const p = new Player();
  p.place(lineX(24), -24, Math.PI);
  p.sledding = true;
  return { save, trek, p };
}
/** Rides until `end` metres or the clock runs out. Returns seconds taken and how close the flame came to going out. */
function ride(drive: (p: Player, time: number) => Partial<InputFrame>, end: number, limit: number) {
  const { save, trek, p } = setOut();
  let time = 0;
  let low = 1;
  let wet = false;
  for (; -p.pos.z < end && time < limit; time += 1 / 60) {
    p.step(1 / 60, trek.steer(p, input(drive(p, time))), sledView(p), false, col, 5, false);
    trek.update(1 / 60, p);
    wet ||= inLead(p.pos.x, p.pos.z);
    low = Math.min(low, p.warmth / p.maxWarmth);
  }
  return { time, low, wet, p, trek, save };
}
/** What a person does: look at the marker and push toward it. */
const follow = (trekOf: () => Trek) => (p: Player) => {
  const goal = trekOf().objective(p.pos);
  const off = Math.max(-1.2, Math.min(1.2, wrapAngle(Math.atan2(goal.x - p.pos.x, goal.z - p.pos.z) - p.yaw)));
  return { moveX: -Math.sin(off), moveZ: -Math.cos(off) };
};

describe('the White Mountains trail', () => {
  it('leaves the valley as it was and answers for its own ground', () => {
    expect(onTrek(280)).toBe(false);
    expect(heightAt(lineX(TREK.river), -TREK.river)).toBeLessThan(-1);
    expect(surfaceAt(lineX(TREK.river), -TREK.river)).toBe('ice');
    expect(surfaceAt(lineX(400), -400)).toBe('trail');
    const far = inBounds(1400, -500);
    expect(Math.abs(far.x - lineX(500))).toBeLessThanOrEqual(TREK.roam + 0.01);
  });

  it('is gentle enough to sled and has nothing standing in the way', () => {
    for (let t = 0; t < TREK.cabin; t += 2) {
      const h = heightAt(lineX(t), -t);
      expect(Math.abs(heightAt(lineX(t + 2), -t - 2) - h) / 2).toBeLessThan(0.36);
      const at = col.resolve(lineX(t), h, -t, 0.42, 1.3);
      expect(Math.hypot(at.x - lineX(t), at.z + t)).toBeLessThan(0.01);
    }
  });

  it('has a dry way across the river beside the boughs, and wet ones either side', () => {
    for (let i = 1; i < BOUGHS.length; i++) for (let k = 0; k <= 1; k += 0.1) {
      const t = BOUGHS[i - 1][0] + (BOUGHS[i][0] - BOUGHS[i - 1][0]) * k;
      const s = beside(t, BOUGHS[i - 1][1] + (BOUGHS[i][1] - BOUGHS[i - 1][1]) * k);
      expect(inLead(s.x, s.z)).toBe(false);
    }
    expect(inLead(lineX(1031) + 2, -1031)).toBe(true);
  });

  it('can be ridden by following the marker without getting wet', () => {
    let trek!: Trek;
    const r = ride((p) => follow(() => trek ??= setOut().trek)(p), TREK.cabin - 20, 420);
    expect(-r.p.pos.z).toBeGreaterThan(TREK.cabin - 21);
    console.log(`leg one, riding steadily: ${r.time.toFixed(0)} s, flame at its lowest ${(r.low * 100).toFixed(0)}%`);
    expect(r.time).toBeGreaterThan(100);
    expect(r.low).toBeGreaterThanOrEqual(EMBER - 0.001);
    expect(r.wet).toBe(false);
  });

  it('gets there even if you only ever push forward', () => {
    const r = ride(() => ({ moveZ: -1 }), TREK.cabin - 40, 700);
    console.log(`only pushing forward: ${r.time.toFixed(0)} s to ${(-r.p.pos.z).toFixed(0)} m, x off ${lateral(r.p.pos.x, r.p.pos.z).toFixed(0)}`);
    expect(-r.p.pos.z).toBeGreaterThan(TREK.cabin - 41);
  });

  it('lets the dogs hold the trail in the whiteout', () => {
    const { trek, p } = setOut();
    p.place(lineX(1480), -1480, Math.PI);
    let worst = 0;
    while (-p.pos.z < 1740) {
      p.step(1 / 60, trek.steer(p, input({ moveZ: -1 })), sledView(p), false, col, 5, false);
      trek.update(1 / 60, p);
      worst = Math.max(worst, Math.abs(lateral(p.pos.x, p.pos.z)));
      expect(stormAt(-p.pos.z)).toBeGreaterThan(0.9);
    }
    expect(worst).toBeLessThan(9);
    expect(p.warmth).toBeGreaterThan(0);
  });
});

describe('the halfway cabin', () => {
  it('asks for wood, then lights the lantern', () => {
    const { save, trek, p } = setOut();
    expect(fernTalk(save).choice?.action).toBe('trek-wood');
    save.trek.met = true;
    for (const [t, s] of WOOD) {
      const at = beside(t, s);
      const spot = col.resolve(at.x, heightAt(at.x, at.z), at.z, 0.42, 1.3);
      expect(Math.hypot(spot.x - at.x, spot.z - at.z)).toBeLessThan(1);
      p.sledding = false;
      p.place(spot.x, spot.z, 0);
      trek.update(1 / 60, p);
    }
    expect(save.trek.wood).toHaveLength(3);
    expect(fernTalk(save).choice?.action).toBe('trek-light');
    expect(trek.objective({ x: FERN.x, z: FERN.z + 5 }).text).toContain('Fern');
  });

  it('looks after dogs without ever counting against you', () => {
    const { trek, p } = setOut();
    trek.update(1 / 60, p);
    expect(p.pep).toBe(1);
    trek.care(0, 0, 0);
    trek.update(1 / 60, p);
    expect(p.pep).toBeGreaterThan(1);
  });
});

describe('saves with a trail in them', () => {
  it('brings an older finished save forward, with Birdie ready to talk', () => {
    const s = reviveSave(done());
    expect(s.trek).toEqual({ on: false, stage: 0, met: false, wood: [] });
    expect(talkTo('birdie', s).choice?.action).toBe('trek-go');
  });
  it('remembers a spot on the trail, but never strands anyone there', () => {
    const on = { on: true, stage: 0, met: true, wood: [0, 9, 'x'] };
    const kept = reviveSave({ ...done(), x: 1010, z: -900, trek: on });
    expect(kept.trek).toEqual({ on: true, stage: 0, met: true, wood: [0] });
    expect(kept.z).toBe(-900);
    const lost = reviveSave({ ...done(), finale: false, x: 1010, z: -900, trek: on });
    expect(lost.trek.on).toBe(false);
    expect(Math.abs(lost.x)).toBeLessThan(270);
    expect(reviveSave({ ...done(), x: 5, z: 5, trek: on }).trek.on).toBe(false);
    expect(reviveSave({ ...done(), trek: 'no' }).trek.stage).toBe(0);
  });
});
