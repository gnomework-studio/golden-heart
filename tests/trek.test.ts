import { afterEach, describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { Bus } from '../src/core/bus';
import { freshSave, reviveSave } from '../src/core/save';
import { CHAPTERS, hostTalk } from '../src/data/trek';
import { talkTo, teamFor } from '../src/data/story';
import { Player, sledView } from '../src/play/player';
import { EMBER, HOST, Trek } from '../src/play/trek';
import { Halos, Particles } from '../src/render/effects';
import { heightAt, inBounds, rng, surfaceAt } from '../src/world/geography';
import { LEGS, TREK, TREK_EDGE, beside, inLead, legNow, lineX, lineYaw, onTrek, pathSide, plantTrek, setLeg, stormAt } from '../src/world/trek';
import { buildTrekscape } from '../src/world/trekscape';
import { wrapAngle } from '../src/render/camera';
import type { InputFrame } from '../src/types';

const done = () => ({ ...freshSave(), hasLantern: true, lit: ['creamers', 'icepark', 'dredge', 'northpole'], finale: true });
const { col } = buildWorld();
const each = LEGS.map((_, i) => i);
/** The same country the game lays out, without the drawing. */
function layOut(leg: number) {
  col.clearEast(TREK_EDGE);
  setLeg(leg);
  buildTrekscape(col, new Halos());
  for (const t of plantTrek(rng(1925 + leg))) col.addPost({ x: t.x, z: t.z, r: 0.38 * t.scale, minY: t.y - 1, maxY: t.y + 5 });
}
function setOut(leg: number) {
  layOut(leg);
  const save = reviveSave({ ...done(), x: 1000, z: -24, trek: { on: true, stage: leg, leg } });
  const trek = new Trek(() => save, new Bus(), new Particles(), col, () => undefined);
  const p = new Player();
  p.place(lineX(24), -24, Math.PI);
  p.sledding = true;
  return { save, trek, p };
}
function ride(leg: number, drive: (p: Player, trek: Trek) => Partial<InputFrame>, end: number, limit: number) {
  const { trek, p } = setOut(leg);
  const r = { time: 0, low: 1, wet: 0, helped: 0, z: 0 };
  for (; -p.pos.z < end && r.time < limit; r.time += 1 / 60) {
    p.step(1 / 60, trek.steer(p, input(drive(p, trek))), sledView(p), false, col, 5, false);
    trek.update(1 / 60, p);
    if (inLead(p.pos.x, p.pos.z)) r.wet += 1 / 60;
    if (trek.activity(p) === 'Tok has the reins') r.helped += 1 / 60;
    r.low = Math.min(r.low, p.warmth / p.maxWarmth);
  }
  r.z = -p.pos.z;
  return r;
}
const toward = (p: Player, x: number, z: number) => {
  const off = Math.max(-1.2, Math.min(1.2, wrapAngle(Math.atan2(x - p.pos.x, z - p.pos.z) - p.yaw)));
  return { moveX: -Math.sin(off), moveZ: -Math.cos(off) };
};
/** What a person does: follow the marker, and in the blow, go where Tok leans. */
const follow = (p: Player, trek: Trek) => {
  if (trek.hidesMarker(-p.pos.z)) return { moveX: trek.tok, moveZ: -0.8 };
  const goal = trek.objective(p.pos);
  return toward(p, goal.x, goal.z);
};
afterEach(() => setLeg(0));

describe.each(each)('leg %i', (leg) => {
  it('is gentle enough to sled, with nothing standing on the good line', () => {
    layOut(leg);
    for (let t = 0; t < TREK.cabin; t += 1) {
      const on = beside(t, pathSide(t));
      const next = beside(t + 1, pathSide(t + 1));
      const h = heightAt(on.x, on.z);
      expect(Math.abs(heightAt(next.x, next.z) - h)).toBeLessThan(0.36);
      const at = col.resolve(on.x, h, on.z, 0.42, 1.3);
      expect(Math.hypot(at.x - on.x, at.z - on.z), `blocked at ${t}`).toBeLessThan(0.01);
      expect(inLead(on.x, on.z), `wet at ${t}`).toBe(false);
    }
  });

  it('can be ridden by following the signs', () => {
    const r = ride(leg, follow, TREK.cabin - 20, 420);
    console.log(`leg ${leg + 1}, following: ${r.time.toFixed(0)} s, flame down to ${(r.low * 100).toFixed(0)}%, wet ${r.wet.toFixed(1)} s, helped ${r.helped.toFixed(0)} s`);
    expect(r.z).toBeGreaterThan(TREK.cabin - 21);
    expect(r.time).toBeGreaterThan(100);
    expect(r.time).toBeLessThan(260);
    expect(r.low).toBeGreaterThanOrEqual(EMBER - 0.001);
    expect(r.wet).toBe(0);
    expect(r.helped).toBeLessThan(3);
  });

  it('gets there even if you only ever push forward', () => {
    const r = ride(leg, () => ({ moveZ: -1 }), TREK.cabin - 40, 700);
    console.log(`leg ${leg + 1}, only forward: ${r.time.toFixed(0)} s to ${r.z.toFixed(0)} m, helped ${r.helped.toFixed(0)} s`);
    expect(r.z).toBeGreaterThan(TREK.cabin - 41);
  });

  it('has a host to meet and a favour that can be done', () => {
    const { save, trek, p } = setOut(leg);
    const favour = CHAPTERS[leg].favour;
    const spot = col.resolve(HOST.x + 1.5, heightAt(HOST.x, HOST.z), HOST.z + 1.5, 0.42, 1.3);
    expect(Math.hypot(spot.x - HOST.x, spot.z - HOST.z)).toBeLessThan(3.4);
    if (favour) {
      expect(hostTalk(save).choice?.action).toBe('trek-ask');
      save.trek.met = true;
      p.sledding = false;
      for (let i = 0; i < favour.spots.length; i++) {
        const goal = trek.objective({ x: HOST.x, z: HOST.z });
        const at = col.resolve(goal.x, heightAt(goal.x, goal.z), goal.z, 0.42, 1.3);
        expect(Math.hypot(at.x - goal.x, at.z - goal.z)).toBeLessThan(1);
        p.place(at.x, at.z, 0);
        trek.update(1 / 60, p);
        expect(save.trek.wood).toHaveLength(i + 1);
      }
    }
    expect(hostTalk(save).choice?.action).toBe('trek-light');
    save.trek.stage = leg + 1;
    expect(hostTalk(save).choice?.action).toBe(leg < 3 ? 'trek-on' : 'trek-home');
  });
});

describe('the long trail', () => {
  it('leaves the valley as it was and answers for its own ground', () => {
    expect(onTrek(280)).toBe(false);
    expect(surfaceAt(lineX(1040), -1040)).toBe('ice');
    expect(surfaceAt(lineX(400), -400)).toBe('trail');
    expect(Math.abs(inBounds(1400, -500).x - lineX(500))).toBeLessThanOrEqual(TREK.roam + 0.01);
    setLeg(2);
    expect(surfaceAt(lineX(1040), -1040)).toBe('ice');
    expect(surfaceAt(lineX(1040) + 40, -1040)).toBe('ice');
  });

  it('leaves the steering to you in a whiteout', () => {
    const { trek, p } = setOut(0);
    p.place(lineX(1500), -1500, Math.PI);
    const asked = input({ moveX: 0.4, moveZ: -0.7 });
    const got = trek.steer(p, asked);
    expect(stormAt(1500)).toBeGreaterThan(0.9);
    expect(Math.sign(got.moveX)).toBe(1);
    expect(got.moveX).toBe(asked.moveX);
    expect(trek.hidesMarker(1500)).toBe(true);
    // Off to the left, Tok pulls right
    const l = beside(1500, -7);
    p.place(l.x, l.z, lineYaw(1509));
    trek.update(1 / 60, p);
    expect(trek.tok).toBeGreaterThan(0);
    expect(trek.activity(p)).toContain('right');
  });

  it('looks after dogs without ever counting against you', () => {
    const { trek, p } = setOut(0);
    trek.update(1 / 60, p);
    expect(p.pep).toBe(1);
    trek.care(0, 0, 0);
    trek.update(1 / 60, p);
    expect(p.pep).toBeGreaterThan(1);
  });

  it('gives you Circle for good once Burl has', () => {
    expect(teamFor(reviveSave({ ...done(), trek: { stage: 1 } }))).toHaveLength(5);
    expect(teamFor(reviveSave({ ...done(), trek: { stage: 2 } })).map((d) => d.name)).toContain('Circle');
  });
});

describe('saves with a trail in them', () => {
  it('brings an older finished save forward, with Birdie ready to talk', () => {
    const s = reviveSave(done());
    expect(s.trek).toEqual({ on: false, stage: 0, leg: 0, met: false, wood: [] });
    expect(talkTo('birdie', s).choice?.action).toBe('trek-go');
  });
  it('picks up a save made at Fern’s cabin before the rest of the trail existed', () => {
    const s = reviveSave({ ...done(), x: 1010, z: -2306, trek: { on: true, stage: 1, met: true, wood: [0, 1, 2] } });
    expect(s.trek).toEqual({ on: true, stage: 1, leg: 0, met: true, wood: [0, 1, 2] });
    expect(s.z).toBe(-2306);
    expect(hostTalk(s).choice?.action).toBe('trek-on');
  });
  it('remembers a spot on the trail, but never strands anyone there', () => {
    const on = { on: true, stage: 2, leg: 2, met: true, wood: [0, 9, 'x'] };
    const kept = reviveSave({ ...done(), x: 1010, z: -900, trek: on });
    expect(kept.trek).toEqual({ on: true, stage: 2, leg: 2, met: true, wood: [0] });
    expect(kept.z).toBe(-900);
    expect(legNow()).toBe(LEGS[2]);
    const lost = reviveSave({ ...done(), finale: false, x: 1010, z: -900, trek: on });
    expect(lost.trek.on).toBe(false);
    expect(Math.abs(lost.x)).toBeLessThan(270);
    expect(reviveSave({ ...done(), x: 5, z: 5, trek: on }).trek.on).toBe(false);
    expect(reviveSave({ ...done(), trek: { stage: 1, leg: 3 } }).trek.leg).toBe(1);
    expect(reviveSave({ ...done(), trek: 'no' }).trek.stage).toBe(0);
  });
});
