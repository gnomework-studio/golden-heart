import { describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { Bus } from '../src/core/bus';
import { LANTERNS, freshSave, reviveSave } from '../src/core/save';
import { PIPE_TOP } from '../src/world/geography';
import { PEOPLE, objectiveFor, talkTo, teamFor } from '../src/data/story';
import { ChimeGame, TUNES } from '../src/play/chimes';
import { Player } from '../src/play/player';
import { Quests } from '../src/play/quests';
import { forDevice } from '../src/ui/words';
import { Particles } from '../src/render/effects';

const { col, marks } = buildWorld();
const DT = 1 / 60;

describe('moving', () => {
  it('keeps falling when input is frozen (Zwergenwald let you hover)', () => {
    const p = new Player();
    p.place(0, 60, 0);
    p.step(DT, input({ jump: true }), 0, false, col, 0, false);
    for (let i = 0; i < 12; i++) p.step(DT, input(), 0, false, col, 0, false);
    expect(p.pos.y).toBeGreaterThan(2.8);
    for (let i = 0; i < 90; i++) p.step(DT, input({ jumpHeld: true, moveX: 1 }), 0, true, col, 0, false);
    expect(p.grounded).toBe(true);
    expect(p.pos.y).toBeCloseTo(2, 1);
  });

  it('goes faster with every dog', () => {
    const run = (team: number) => {
      const p = new Player();
      p.sledding = true;
      p.place(-200, -12, Math.PI / 2);
      for (let i = 0; i < 240; i++) p.step(DT, input({ moveX: 1 }), 0, false, col, team, true);
      return p.speed;
    };
    const speeds = [1, 2, 3, 4, 5].map(run);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1] + 0.5);
  });

  it('chills you outdoors, warms you by a fire, and only ever slows you down', () => {
    const p = new Player();
    p.place(0, 62, 0);
    for (let i = 0; i < 60 * 260; i++) p.step(DT, input(), 0, false, col, 0, false);
    expect(p.cold).toBe(true);
    for (let i = 0; i < 40; i++) p.step(DT, input({ moveX: 1 }), 0, false, col, 0, false);
    expect(p.speed).toBeGreaterThan(3);
    for (let i = 0; i < 60 * 5; i++) p.step(DT, input(), 0, false, col, 0, true);
    expect(p.warmth).toBe(p.maxWarmth);
  });
});

describe('ice chimes', () => {
  it('plays each tune, forgives a wrong note, and can be won', () => {
    const g = new ChimeGame();
    g.start();
    const listen = () => { const out: number[] = []; for (let i = 0; i < 900 && g.state === 'listen'; i++) for (const e of g.update(DT)) if (e.kind === 'play') out.push(e.note); return out; };
    expect(listen()).toEqual(TUNES[0]);
    expect(g.strike((TUNES[0][0] + 1) % 4)[0].kind).toBe('wrong');
    TUNES.forEach((tune) => {
      expect(listen()).toEqual(tune);
      tune.forEach((n) => g.strike(n));
    });
    expect(g.state).toBe('won');
  });
});

describe('the story', () => {
  const make = () => {
    const bus = new Bus();
    return { q: new Quests(freshSave(), marks, new Particles(), bus), bus };
  };

  it('points at the next nugget on the pipe, and at a way up from the ground', () => {
    const q = make().q;
    q.save.hasLantern = true;
    q.start('dredge');
    expect(q.objective(70, -150, PIPE_TOP)).toMatchObject({ x: 64 });
    q.save.nuggets.push(0);
    expect(q.objective(70, -150, PIPE_TOP)).toMatchObject({ x: 82, z: -156 });
    expect(q.objective(91, -154, 4)).toMatchObject({ x: 87.6, z: -155 });
    expect(q.objective(44, -140, 4)).toMatchObject({ x: 43 });
  });

  it('can be finished in any order, and always has somewhere to go next', () => {
    for (let shift = 0; shift < 4; shift++) {
      const { q } = make();
      expect(objectiveFor(q.save).text).toContain('Birdie');
      q.save.hasLantern = true;
      const order = [...LANTERNS.slice(shift), ...LANTERNS.slice(0, shift)];
      order.forEach((id, i) => {
        q.light(id);
        expect(q.save.lit).toHaveLength(i); // Can't skip the quest
        q.start(id);
        q.finish(id, '');
        expect(objectiveFor(q.save)).toMatchObject({ text: 'Light the Heart Lantern', place: id });
        q.light(id);
        expect(q.act).toBe(i + 1);
        expect(teamFor(q.save)).toHaveLength(i + 2);
      });
      expect(objectiveFor(q.save).place).toBe('dome');
      q.save.finale = true;
      expect(objectiveFor(q.save).text).toContain('Birdie');
      q.save.trek.stage = 4;
      expect(objectiveFor(q.save).text).toContain('Explore');
    }
  });

  it('gives everyone something to say at every stage', () => {
    const s = freshSave();
    const check = () => PEOPLE.forEach((p) => { const t = talkTo(p.id, s); expect(t.lines.length).toBeGreaterThan(0); t.lines.forEach((l) => { expect(l).not.toMatch(/undefined|NaN/); expect(forDevice(l, true)).not.toMatch(/\bShift\b|\bSpace\b|Press [A-Z]\b/); }); });
    check();
    s.hasLantern = true;
    s.mailBest = 48;
    for (const id of LANTERNS) { s.started.push(id); check(); s.ready.push(id); check(); s.lit.push(id); check(); }
    s.finale = true;
    check();
  });

  it('runs and expires the mail clock', () => {
    const { q } = make();
    const p = new Player();
    p.sledding = true;
    q.start('northpole');
    p.place(marks.gates[0].x, marks.gates[0].z, 0);
    q.update(DT, 0, p);
    expect(q.mail).toMatchObject({ gate: 1, running: true });
    p.place(0, 60, 0);
    for (let t = 0; t < 91; t += 0.1) q.update(0.1, t, p);
    expect(q.mail).toBeNull();
    expect(q.save.ready).toEqual([]);
  });
});

describe('saves', () => {
  it('survives a round trip', () => {
    const s = freshSave();
    Object.assign(s, { hasLantern: true, started: ['creamers'], ready: ['creamers'], lit: ['creamers'], bells: [0, 1, 2], cocoa: ['barn'], mailBest: 48.2 });
    expect(reviveSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it.each([null, 7, 'x', [], {}, { lit: 'all', x: NaN, bells: [9, 'a', 1.5], cocoa: [3], finale: true, seconds: -4 }])('turns junk into a playable game: %j', (junk) => {
    const s = reviveSave(junk);
    expect(s.finale).toBe(false);
    expect(s.bells).toEqual([]);
    expect(Number.isFinite(s.x) && Number.isFinite(s.z)).toBe(true);
    expect(s.seconds).toBeGreaterThanOrEqual(0);
  });

  it('repairs a lantern that is lit without its quest', () => {
    expect(reviveSave({ lit: ['dredge'] })).toMatchObject({ ready: ['dredge'], started: ['dredge'], hasLantern: true });
  });
});
