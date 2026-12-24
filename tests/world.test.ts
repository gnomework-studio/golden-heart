import { describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { Player, sledView } from '../src/play/player';
import { wrapAngle } from '../src/render/camera';
import { MAIL_LIMIT } from '../src/play/quests';
import { PEOPLE } from '../src/data/story';
import { BRIDGE, COCOA, ICE_LEVEL, MAIL_GATES, NUGGETS, PIPE_RUNS, PIPE_TOP, PLACES, TRAILS, heightAt, riverZ, temperatureAt, trailDistance } from '../src/world/geography';

const { col, trees } = buildWorld();
const DT = 1 / 60;

/** Heads straight for each waypoint at full throttle and never brakes. */
function drive(player: Player, points: ReadonlyArray<readonly [number, number]>, team: number, reach = 4, limit = 120) {
  let i = 0;
  let t = 0;
  for (; i < points.length && t < limit; t += DT) {
    const dx = points[i][0] - player.pos.x;
    const dz = points[i][1] - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < reach) i++;
    else if (player.sledding) {
      // Leans on the stick about twice as far as the sled is off line, like a hand would.
      const off = wrapAngle(Math.atan2(dx, dz) - player.yaw);
      const a = Math.max(-1.6, Math.min(1.6, off * 2));
      player.step(DT, input({ moveX: -Math.sin(a), moveZ: -Math.cos(a) }), sledView(player), false, col, team, true);
    } else player.step(DT, input({ moveX: dx / d, moveZ: dz / d }), 0, false, col, team, true);
  }
  return { done: i >= points.length, at: i, t };
}

describe('the valley', () => {
  it('keeps trees off the trails', () => {
    expect(trees.length).toBeGreaterThan(1200);
    expect(trees.filter((t) => trailDistance(t.x, t.z) < 4)).toEqual([]);
  });

  it('has a flat frozen river and warmer air uphill', () => {
    for (let x = -250; x <= 250; x += 25) expect(heightAt(x, riverZ(x))).toBeCloseTo(ICE_LEVEL, 5);
    expect(temperatureAt(PLACES.dome.x, PLACES.dome.z)).toBeGreaterThan(temperatureAt(0, 48) + 20);
  });

  it.each(PEOPLE.map((p) => [p.name, p] as const))('leaves room to stand beside %s', (_n, p) => {
    const open = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => {
      const x = p.x + Math.cos((i * Math.PI) / 4) * 1.6;
      const z = p.z + Math.sin((i * Math.PI) / 4) * 1.6;
      const c = col.resolve(x, heightAt(x, z), z, 0.42, 1.3);
      return Math.hypot(c.x - x, c.z - z) < 0.01;
    });
    expect(open.length).toBeGreaterThanOrEqual(5);
  });

  it.each(COCOA.map((c) => [c.id, c] as const))('puts the %s cocoa where it can be reached', (_n, c) => {
    const y = c.y ?? heightAt(c.x, c.z);
    const hit = col.resolve(c.x, y, c.z, 0.42, 1.3);
    expect(Math.hypot(hit.x - c.x, hit.z - c.z)).toBeLessThan(1.2);
    expect(hit.support).toBeCloseTo(y, 1);
  });

  it.each(TRAILS.map((t, i) => [i, t] as const))('can be sledded along trail %i both ways with one dog', (_i, trail) => {
    for (const line of [trail, [...trail].reverse()]) {
      const path: Array<[number, number]> = [];
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1];
        const [bx, bz] = line[i];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 6);
        for (let k = 1; k <= n; k++) path.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
      }
      // Trails meet in the middle of a landmark (one is a hot spring), so its outskirts count as the end.
      const from = (p: readonly [number, number]) => (q: readonly [number, number]) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= 11;
      const [start, ...rest] = path.filter(from(line[0])).filter(from(line[line.length - 1]));
      const p = new Player();
      p.sledding = true;
      p.place(start[0], start[1], Math.atan2(rest[0][0] - start[0], rest[0][1] - start[1]));
      expect(drive(p, rest, 1)).toMatchObject({ done: true });
    }
  });

  it('lets you cross the footbridge above the river, or pass beneath it', () => {
    const over = new Player();
    over.place(BRIDGE.x, 50, Math.PI);
    drive(over, [[BRIDGE.x, 15]], 0, 1);
    expect(over.pos.y).toBeCloseTo(BRIDGE.top, 1);
    const under = new Player();
    under.place(BRIDGE.x + 20, riverZ(BRIDGE.x + 20), -Math.PI / 2);
    expect(drive(under, [[BRIDGE.x, riverZ(BRIDGE.x)], [BRIDGE.x - 20, riverZ(BRIDGE.x - 20)]], 0, 1).done).toBe(true);
    expect(under.pos.y).toBeLessThan(0);
  });
});

describe('the pipeline', () => {
  it('can be run end to end, jumping both gaps, past every nugget', () => {
    const p = new Player();
    p.place(41, -150, Math.PI / 2);
    const path: Array<[number, number]> = [[50, -150]];
    for (const [x0, x1, z] of PIPE_RUNS) path.push([x0 + 0.6, z], [x1 - 0.2, z]);
    const seen = new Set<number>();
    let i = 0;
    for (let t = 0; i < path.length && t < 90; t += DT) {
      const [tx, tz] = path[i];
      const dx = tx - p.pos.x;
      const dz = tz - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.7) { i++; continue; }
      const atEdge = p.grounded && [90, 118].some((e) => p.pos.x > e - 0.9 && p.pos.x < e + 0.3);
      p.step(DT, input({ moveX: dx / d, moveZ: dz / d, jump: atEdge, jumpHeld: true }), 0, false, col, 0, true);
      if (i > 1) expect(p.pos.y).toBeGreaterThan(PIPE_TOP - 1.2);
      NUGGETS.forEach(([x, z], n) => { if (Math.hypot(p.pos.x - x, p.pos.z - z) < 1.3) seen.add(n); });
    }
    expect(i).toBe(path.length);
    expect(seen.size).toBe(NUGGETS.length);
  });
});

describe('the pipeline for a clumsy player', () => {
  const start = (x: number, z: number) => {
    const p = new Player();
    p.place(x, z, Math.PI / 2);
    p.pos.y = p.prev.y = PIPE_TOP;
    return p;
  };

  it('cannot be walked off, whichever way you push', () => {
    for (const [x, z] of [[60, -150], [72, -153], [90, -156], [94, -156], [108, -153], [118.8, -150], [123.4, -150]]) {
      for (let a = 0; a < 16; a++) {
        const p = start(x, z);
        for (let t = 0; t < 50; t++) p.step(DT, input({ moveX: Math.cos((a * Math.PI) / 8), moveZ: Math.sin((a * Math.PI) / 8) }), 0, false, col, 0, true);
        expect([x, a, p.grounded, p.pos.y]).toEqual([x, a, true, PIPE_TOP]);
      }
    }
  });

  it.each([[90.4, 93.6, -156], [119, 123, -150]])('can jump the gap at %f from a standstill or a run, up to 30 degrees off', (from, to, z) => {
    for (const run of [0, 6]) for (const off of [-30, 0, 30]) for (const side of [-0.5, 0, 0.5]) for (const hold of [true, false]) {
      const p = start(from + 0.2 - run, z + side);
      const a = (off * Math.PI) / 180;
      const push = { moveX: Math.cos(a), moveZ: Math.sin(a), jumpHeld: hold };
      for (let t = 0; t < 120 && p.pos.x < from - 0.3; t++) p.step(DT, input(push), 0, false, col, 0, true);
      p.step(DT, input({ ...push, jump: true }), 0, false, col, 0, true);
      for (let t = 0; t < 150 && !p.grounded; t++) p.step(DT, input(push), 0, false, col, 0, true);
      expect({ run, off, side, hold, over: p.pos.x > to - 0.5, y: p.pos.y }).toEqual({ run, off, side, hold, over: true, y: PIPE_TOP });
    }
  });

  it('still lets you hop off sideways', () => {
    const p = start(80, -156);
    p.step(DT, input({ moveZ: 1, jump: true }), 0, false, col, 0, true);
    for (let t = 0; t < 120; t++) p.step(DT, input({ moveZ: 1 }), 0, false, col, 0, true);
    expect(p.pos.y).toBeLessThan(PIPE_TOP - 2);
  });
});

describe('the mail run', () => {
  it.each([1, 4])('beats the clock with %i dog(s)', (team) => {
    const p = new Player();
    p.sledding = true;
    p.place(MAIL_GATES[0][0], MAIL_GATES[0][1], 2.4);
    const run = drive(p, MAIL_GATES.slice(1), team);
    console.info(`mail run, ${team} dog(s): ${run.t.toFixed(1)} s`);
    expect(run.done).toBe(true);
    expect(run.t).toBeLessThan(MAIL_LIMIT * 0.8);
  });
});
