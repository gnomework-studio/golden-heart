import * as THREE from 'three';
import { heightAt } from '../world/geography';

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

type Blocked = (x: number, y: number, z: number) => boolean;

const MIN_PITCH = 0.08;
const MAX_PITCH = 0.95;
const BASE_FOV = 50;

export interface Framing { x: number; y: number; z: number; width: number }
export interface View { sledding: boolean; team: number; calm: boolean; blocked: Blocked; pipe: boolean; /** Look down into the snow maze. */ steep: boolean; frame: Framing | null }

/**
 * Third-person follow camera. The follow behaviour is Zwergenwald's: a calm cone where small
 * steering nudges never swing the view, and a pause after any manual orbit.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  yaw = Math.PI;
  pitch = 0.36;
  private dist = 10;
  private zoom = 1;
  /** Vertical field of view. A phone held upright needs more, or it's like looking through a tube. */
  private base = BASE_FOV;
  private far = 1;
  private readonly look = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private hold = 0;
  private turning = 0;
  private backward = 0;
  private settle = 0;
  private wasSteep = false;
  private shakeAmount = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.2, 1100);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    const across = Math.atan(Math.tan((22 * Math.PI) / 180) / aspect) * (360 / Math.PI);
    this.base = Math.max(BASE_FOV, Math.min(68, across));
    this.far = aspect < 1 ? 1.2 : 1;
    this.camera.fov = this.base;
    this.camera.updateProjectionMatrix();
  }

  get fov(): number { return this.base; }

  zoomBy(k: number): void { this.zoom = Math.max(0.6, Math.min(1.7, this.zoom * k)); }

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
    this.setFov(Math.max(fov, this.base));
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

  /** Walks out from the player and stops short of any wall. Hemmed in, it climbs to look over instead. */
  private placeClear(target: THREE.Vector3, blocked: Blocked): void {
    const flat = this.pitch;
    const roomAt = (pitch: number): number => {
      this.pitch = pitch;
      for (let d = 1.6; d <= this.dist; d += 0.6) {
        this.place(target, d);
        // Roofs stand higher than the walls that hold them up
        if (blocked(this.want.x, this.want.y, this.want.z) || (pitch > flat && blocked(this.want.x, this.want.y - 1.7, this.want.z))) return Math.max(2.2, d - 0.6);
      }
      return this.dist;
    };
    let best = flat;
    let clear = roomAt(flat);
    const enough = Math.min(this.dist, 6.5);
    for (let p = flat + 0.2; clear < enough && p < 1.02; p += 0.15) {
      const room = roomAt(p);
      if (room > clear + 0.3) { clear = room; best = p; }
    }
    this.pitch = best;
    this.place(target, clear);
    this.pitch = flat;
    this.want.y = Math.max(this.want.y, heightAt(this.want.x, this.want.z) + 0.8);
  }

  update(
    dt: number,
    target: THREE.Vector3,
    playerYaw: number,
    speed: number,
    opts: View,
  ): void {
    this.hold = Math.max(0, this.hold - dt);
    if (opts.frame) {
      this.frame(dt, opts.frame);
      return;
    }
    if (opts.pipe) {
      // Always look east along the pipe, a little from above, so forward stays forward at the corners.
      if (this.hold <= 0) {
        const ease = 1 - Math.exp(-3 * dt);
        this.yaw = wrapAngle(this.yaw + wrapAngle(-Math.PI / 2 - this.yaw) * ease);
        this.pitch += (0.5 - this.pitch) * ease;
      }
    } else if (opts.sledding) {
      // Swing round behind the sled in one smooth motion, easing in after a look around.
      this.settle = this.hold <= 0 && speed > 0.5 ? Math.min(1, this.settle + dt * 1.6) : 0;
      this.yaw = wrapAngle(this.yaw + wrapAngle(playerYaw + Math.PI - this.yaw) * (1 - Math.exp(-3.6 * this.settle * dt)));
    } else if (this.hold <= 0 && speed > 0.5) {
      const diff = wrapAngle(playerYaw + Math.PI - this.yaw);
      const abs = Math.abs(diff);
      const cone = 0.35;
      if (abs <= cone) {
        this.turning = this.backward = 0;
      } else if (abs > 2.45) {
        this.backward += dt;
        if (this.backward > 0.85) this.yaw = wrapAngle(this.yaw + Math.sign(diff) * 1.35 * dt);
      } else {
        this.backward = 0;
        this.turning += dt;
        const ramp = Math.min(1, Math.max(0, this.turning - 0.16) / 0.25);
        const rate = Math.min(1.6, (abs - cone) * 1.9) * ramp;
        this.yaw = wrapAngle(this.yaw + Math.sign(diff) * rate * dt);
      }
    }

    if (opts.steep && this.hold <= 0) this.pitch += (0.92 - this.pitch) * (1 - Math.exp(-3 * dt));
    else if (this.wasSteep && !opts.steep) this.pitch = 0.4;
    this.wasSteep = opts.steep;
    const wantDist = (opts.sledding ? 10.5 + opts.team * 0.9 : 10.8) * this.far * this.zoom;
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
    this.setFov(this.camera.fov + (this.base + kick * (BASE_FOV / this.base) - this.camera.fov) * (1 - Math.exp(-3.5 * dt)));
  }

  /** Steps back until the whole width fits, looking north. Used for the chimes. */
  private frame(dt: number, f: Framing): void {
    const ease = 1 - Math.exp(-3 * dt);
    this.setFov(this.camera.fov + (this.base - this.camera.fov) * ease);
    const across = Math.tan((this.base * Math.PI) / 360) * this.camera.aspect;
    const back = Math.max(13, f.width / 2 / across);
    this.want.set(f.x, f.y + back * 0.34, f.z + back);
    this.camera.position.lerp(this.want, ease);
    this.want.set(f.x, f.y, f.z);
    this.look.lerp(this.want, ease);
    this.camera.lookAt(this.look);
    this.yaw = wrapAngle(this.yaw - wrapAngle(this.yaw) * ease);
  }
}
