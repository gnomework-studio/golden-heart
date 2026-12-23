import * as THREE from 'three';
import { heightAt } from '../world/geography';

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

type Blocked = (x: number, y: number, z: number) => boolean;

const MIN_PITCH = 0.08;
const MAX_PITCH = 0.85;

/**
 * Third-person follow camera. The follow behaviour is Zwergenwald's: a calm cone where small
 * steering nudges never swing the view, and a pause after any manual orbit.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  yaw = Math.PI;
  pitch = 0.3;
  private dist = 10;
  private readonly look = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private hold = 0;
  private turning = 0;
  private backward = 0;
  private shakeAmount = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.2, 1100);
  }

  shake(amount: number): void { this.shakeAmount = Math.max(this.shakeAmount, amount); }

  orbit(yaw: number, pitch: number): void {
    if (!yaw && !pitch) return;
    this.yaw = wrapAngle(this.yaw + yaw);
    this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch + pitch));
    this.hold = 2;
  }

  snapBehind(target: THREE.Vector3, playerYaw: number, blocked: Blocked): void {
    this.yaw = wrapAngle(playerYaw + Math.PI);
    this.look.copy(target).y += 1.3;
    this.placeClear(target, blocked);
    this.camera.position.copy(this.want);
    this.camera.lookAt(this.look);
  }

  pose(pos: THREE.Vector3, look: THREE.Vector3, fov: number): void {
    this.camera.position.copy(pos);
    this.look.copy(look);
    this.camera.lookAt(look);
    this.setFov(fov);
  }

  private setFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) < 0.02) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  private place(t: THREE.Vector3, dist: number): void {
    const c = Math.cos(this.pitch) * dist;
    this.want.set(t.x + Math.sin(this.yaw) * c, t.y + 1.2 + Math.sin(this.pitch) * dist, t.z + Math.cos(this.yaw) * c);
  }

  /** Walks out from the player and stops short of any wall, so buildings never fill the screen. */
  private placeClear(target: THREE.Vector3, blocked: Blocked): void {
    let clear = this.dist;
    for (let d = 1.6; d <= this.dist; d += 0.6) {
      this.place(target, d);
      if (blocked(this.want.x, this.want.y, this.want.z)) {
        clear = Math.max(2.2, d - 0.6);
        break;
      }
    }
    this.place(target, clear);
    this.want.y = Math.max(this.want.y, heightAt(this.want.x, this.want.z) + 0.8);
  }

  update(
    dt: number,
    target: THREE.Vector3,
    playerYaw: number,
    speed: number,
    opts: { sledding: boolean; team: number; calm: boolean; blocked: Blocked },
  ): void {
    this.hold = Math.max(0, this.hold - dt);
    if (this.hold <= 0 && speed > 0.5) {
      const diff = wrapAngle(playerYaw + Math.PI - this.yaw);
      const abs = Math.abs(diff);
      const cone = opts.sledding ? 0.06 : 0.35;
      if (abs <= cone) {
        this.turning = this.backward = 0;
      } else if (abs > 2.45 && !opts.sledding) {
        this.backward += dt;
        if (this.backward > 0.85) this.yaw = wrapAngle(this.yaw + Math.sign(diff) * 1.35 * dt);
      } else {
        this.backward = 0;
        this.turning += dt;
        const ramp = Math.min(1, Math.max(0, this.turning - (opts.sledding ? 0 : 0.16)) / 0.25);
        const rate = Math.min(opts.sledding ? 2.8 : 1.6, (abs - cone) * (opts.sledding ? 3 : 1.9)) * ramp;
        this.yaw = wrapAngle(this.yaw + Math.sign(diff) * rate * dt);
      }
    }

    const wantDist = opts.sledding ? 9.5 + opts.team * 0.85 : 8.6;
    this.dist += (wantDist - this.dist) * (1 - Math.exp(-3 * dt));

    this.placeClear(target, opts.blocked);

    const follow = 1 - Math.exp(-(opts.sledding ? 11 : 9) * dt);
    this.camera.position.lerp(this.want, follow);
    const ahead = opts.sledding ? Math.min(3.4, speed * 0.16) : 0;
    this.want.set(target.x + Math.sin(playerYaw) * ahead, target.y + 1.35, target.z + Math.cos(playerYaw) * ahead);
    this.look.lerp(this.want, follow);

    if (this.shakeAmount > 0.001) {
      if (!opts.calm) this.camera.position.y += (Math.random() - 0.5) * this.shakeAmount;
      this.shakeAmount *= Math.exp(-7 * dt);
    }
    this.camera.lookAt(this.look);
    const kick = opts.calm || !opts.sledding ? 0 : Math.min(13, Math.max(0, speed - 8) * 1.05);
    this.setFov(this.camera.fov + (50 + kick - this.camera.fov) * (1 - Math.exp(-3.5 * dt)));
  }
}
