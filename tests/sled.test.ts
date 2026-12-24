import { describe, expect, it } from 'vitest';
import { buildWorld, input } from './helpers';
import { CameraRig } from '../src/render/camera';
import { Player, sledView } from '../src/play/player';
import { Collision } from '../src/world/collision';

buildWorld(); // Stubs the document for the renderer
const DT = 1 / 60;
const deg = 180 / Math.PI;

/** Rides on open snow with the stick held at an angle from straight ahead, camera and all. */
function ride(plan: Array<[seconds: number, angle: number]>, team = 3) {
  const p = new Player();
  p.place(-60, 200, Math.PI / 2);
  p.sledding = true;
  const rig = new CameraRig();
  rig.setAspect(0.46);
  const clear = () => false;
  rig.snapBehind(p.pos, p.yaw, clear);
  const col = new Collision();
  const log: Array<{ yaw: number; cam: number; rate: number }> = [];
  let total = 0;
  let camTotal = 0;
  for (const [seconds, angle] of plan) {
    for (let t = 0; t < seconds; t += DT) {
      const before = p.yaw;
      const camBefore = rig.yaw;
      const a = angle / deg;
      p.step(DT, input({ moveX: Math.sin(a), moveZ: -Math.cos(a) }), sledView(p, rig.yaw), false, col, team, true);
      rig.update(DT, p.pos, p.yaw, p.speed, { sledding: true, team, calm: false, blocked: clear, pipe: false, steep: false, frame: null });
      const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
      const d = wrap(p.yaw - before) * deg;
      total += d;
      camTotal += wrap(rig.yaw - camBefore) * deg;
      log.push({ yaw: total, cam: camTotal, rate: d / DT });
    }
  }
  return log;
}

describe('sled steering', () => {
  it('holds its line when you straighten the stick', () => {
    const before = ride([[2, 0], [0.7, 60]]);
    const after = ride([[2, 0], [0.7, 60], [2, 0]]);
    const atRelease = before[before.length - 1].yaw;
    const settled = after[after.length - 1].yaw;
    const furthest = after.reduce((a, b) => (Math.abs(b.yaw) > Math.abs(a) ? b.yaw : a), 0);
    expect(Math.abs(furthest - settled)).toBeLessThan(1);
    expect(Math.abs(settled - atRelease)).toBeLessThan(14);
  });

  it('turns gently for a small push and hard for a full one', () => {
    const rate = (angle: number) => Math.abs(ride([[2, 0], [2, angle]]).at(-1)!.rate);
    const [small, half, full] = [rate(15), rate(45), rate(90)];
    expect(small).toBeLessThan(18);
    expect(half).toBeGreaterThan(small * 2);
    expect(full).toBeGreaterThan(half * 1.4);
    expect(full).toBeGreaterThan(60);
  });

  it('never jolts the camera', () => {
    const log = ride([[2, 0], [0.5, 60], [0.5, -60], [1, 20], [1, 0]]);
    let jolt = 0;
    for (let i = 2; i < log.length; i++) jolt = Math.max(jolt, Math.abs(log[i].cam - 2 * log[i - 1].cam + log[i - 2].cam) / DT);
    expect(jolt).toBeLessThan(8);
  });

  it('can still turn right around with the stick pulled back', () => {
    const log = ride([[2, 0], [6, 180]]);
    expect(Math.abs(log.at(-1)!.yaw)).toBeGreaterThan(150);
  });
});
