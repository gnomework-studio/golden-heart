import * as THREE from 'three';
import { snowballMesh } from '../art/creatures';
import type { Particles } from '../render/effects';
import type { Collision } from '../world/collision';
import { heightAt } from '../world/geography';
import { wrapAngle } from '../render/camera';

export interface Target { x: number; y: number; z: number; r: number; hit: () => void }

const SPEED = 27;
const GRAVITY = 14;

export class Snowballs {
  readonly group = new THREE.Group();
  private readonly balls = Array.from({ length: 10 }, () => ({ mesh: snowballMesh(), vel: new THREE.Vector3(), life: 0 }));
  private next = 0;
  cooldown = 0;

  constructor(private readonly fx: Particles, private readonly onHit: () => void) {
    for (const b of this.balls) {
      b.mesh.visible = false;
      this.group.add(b.mesh);
    }
  }

  /** Throws the way the player faces, bending toward a target if one is roughly ahead. Returns the throw yaw. */
  throw(from: THREE.Vector3, yaw: number, targets: readonly Target[]): number {
    this.cooldown = 0.42;
    let aim: Target | null = null;
    let score = 0.5; // About 28 degrees either side
    for (const t of targets) {
      const d = Math.hypot(t.x - from.x, t.z - from.z);
      if (d > 32 || d < 0.5) continue;
      const off = Math.abs(wrapAngle(Math.atan2(t.x - from.x, t.z - from.z) - yaw)) + d * 0.004;
      if (off < score) {
        score = off;
        aim = t;
      }
    }
    const ball = this.balls[this.next];
    this.next = (this.next + 1) % this.balls.length;
    ball.life = 2.5;
    ball.mesh.visible = true;
    ball.mesh.position.set(from.x, from.y + 1.15, from.z);
    if (aim) {
      const dx = aim.x - from.x;
      const dz = aim.z - from.z;
      const t = Math.max(0.12, Math.hypot(dx, dz) / SPEED);
      ball.vel.set(dx / t, (aim.y - ball.mesh.position.y) / t + 0.5 * GRAVITY * t, dz / t);
      return Math.atan2(dx, dz);
    }
    ball.vel.set(Math.sin(yaw) * SPEED * 0.8, 4.5, Math.cos(yaw) * SPEED * 0.8);
    return yaw;
  }

  update(dt: number, targets: readonly Target[], col: Collision): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
    for (const b of this.balls) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.vel.y -= GRAVITY * dt;
      const p = b.mesh.position.addScaledVector(b.vel, dt);
      const target = targets.find((t) => (t.x - p.x) ** 2 + (t.y - p.y) ** 2 + (t.z - p.z) ** 2 < t.r * t.r);
      if (target) target.hit();
      if (target || b.life <= 0 || p.y < heightAt(p.x, p.z) || col.blocksView(p.x, p.y, p.z, 0)) {
        this.fx.puff(p.x, p.y, p.z);
        b.life = 0;
        b.mesh.visible = false;
        this.onHit();
      }
    }
  }
}
