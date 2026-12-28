import * as THREE from 'three';
import type { InputFrame, Surface } from '../types';
import type { Collision } from '../world/collision';
import { heightAt, surfaceAt, temperatureAt } from '../world/geography';
import { keepOnPipe, onPipe, steerJump } from './pipe';
import { wrapAngle } from '../render/camera';

export const RADIUS = 0.42;
export const HEIGHT = 1.3;
const GRAVITY = 22;

export interface StepEvents { jumped: boolean; landed: number; bumped: number; boosted: boolean; step: boolean; track: boolean }

/**
 * On the sled the stick steers from the runners, not from the camera. The camera trails behind in a
 * turn, so steering by it swings the sled back whenever you straighten up.
 */
export const sledView = (p: Player, _cam?: number): number => p.yaw + Math.PI;

export class Player {
  readonly pos = new THREE.Vector3();
  /** Position one step ago, so rendering can glide between physics steps. */
  readonly prev = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = Math.PI;
  prevYaw = Math.PI;
  grounded = true;
  sledding = false;
  skiing = false;
  gliding = false;
  surface: Surface = 'trail';
  warmth = 100;
  maxWarmth = 100;
  boost = 0;
  /** Steering input smoothed for the dogs, who lean into a turn before the sled does. */
  steer = 0;
  /** Off for the pipeline dash, where the edges are real. */
  rails = true;
  /** How fast the cold gets in. Blowing snow is worse, a sheltered trail is better. */
  chillScale = 1;
  /** Well-loved dogs run a little faster. */
  pep = 1;
  private coyote = 0;
  private stride = 0;
  private track = 0;

  /** On runners of one kind or the other: steers by heading instead of by camera. */
  get riding(): boolean { return this.sledding || this.skiing; }
  get speed(): number { return Math.hypot(this.vel.x, this.vel.z); }
  get cold(): boolean { return this.warmth <= 0; }

  place(x: number, z: number, yaw: number): void {
    this.pos.set(x, heightAt(x, z), z);
    this.prev.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.yaw = this.prevYaw = yaw;
    this.grounded = true;
  }

  static topSpeed(team: number, surface: Surface): number {
    const ground = surface === 'trail' || surface === 'wood' ? 1.12 : surface === 'ice' ? 1.08 : 0.84;
    return (11 + team * 1.6) * ground;
  }

  /** `frozen` drops the input but never the physics, so dialogue can't leave you hanging in the air. */
  step(dt: number, input: InputFrame, camYaw: number, frozen: boolean, col: Collision, team: number, warming: boolean): StepEvents {
    const ev: StepEvents = { jumped: false, landed: 0, bumped: 0, boosted: false, step: false, track: false };
    this.prev.copy(this.pos);
    this.prevYaw = this.yaw;
    const mx = frozen ? 0 : input.moveX;
    const mz = frozen ? 0 : input.moveZ;
    const wx = mx * Math.cos(camYaw) + mz * Math.sin(camYaw);
    const wz = -mx * Math.sin(camYaw) + mz * Math.cos(camYaw);
    const wish = Math.min(1, Math.hypot(wx, wz));
    const jump = !frozen && input.jump;

    // Warmth: leaks away in the cold, comes back by a fire.
    const chill = Math.max(0.25, -temperatureAt(this.pos.x, this.pos.z) / 40) * 0.42;
    this.warmth = Math.max(0, Math.min(this.maxWarmth, this.warmth + (warming ? 26 : frozen ? 0 : -chill * this.chillScale) * dt));
    this.coyote = this.grounded ? 0.13 : Math.max(0, this.coyote - dt);
    this.boost = Math.max(0, this.boost - dt);
    this.surface = surfaceAt(this.pos.x, this.pos.z);
    const wasGrounded = this.grounded;
    this.gliding = false;

    if (this.riding) this.driveSled(dt, wx, wz, wish, jump, !frozen && input.brake, team, ev);
    else {
      const top = (this.surface === 'trail' ? 7.4 : 6.6) * (this.cold ? 0.65 : 1) * (!frozen && input.brake ? 0.5 : 1);
      const grip = this.grounded ? (this.surface === 'ice' ? 3.2 : 18) : 6;
      const k = 1 - Math.exp(-grip * dt);
      this.vel.x += (wx * top - this.vel.x) * k;
      this.vel.z += (wz * top - this.vel.z) * k;
      if (wish > 0.08) this.yaw += wrapAngle(Math.atan2(wx, wz) - this.yaw) * Math.min(1, dt * 12);
      if (jump && this.coyote > 0) {
        this.vel.y = 8.4;
        this.coyote = 0;
        this.grounded = false;
        ev.jumped = true;
      } else if (!this.grounded && !frozen && input.jumpHeld && this.vel.y < 0 && !this.cold) {
        this.gliding = true;
        this.warmth = Math.max(0, this.warmth - 5 * dt);
        this.vel.x += wx * 9 * dt;
        this.vel.z += wz * 9 * dt;
      }
    }

    if (!this.grounded) this.vel.y = this.gliding ? Math.max(this.vel.y - 7 * dt, -2.3) : this.vel.y - GRAVITY * dt;

    const want = { x: this.pos.x + this.vel.x * dt, y: this.pos.y + this.vel.y * dt, z: this.pos.z + this.vel.z * dt };
    if (this.rails && !this.riding && onPipe(this.pos.x, this.pos.y, this.pos.z)) {
      if (this.grounded) keepOnPipe(want, this.vel);
      else steerJump(this.pos, this.vel, wx, wz, dt);
    }
    const hit = col.resolve(want.x, want.y, want.z, RADIUS, HEIGHT);
    if (hit.nx || hit.nz) {
      const into = this.vel.x * hit.nx + this.vel.z * hit.nz;
      if (into < 0) {
        this.vel.x -= into * hit.nx * (this.riding ? 1.35 : 1);
        this.vel.z -= into * hit.nz * (this.riding ? 1.35 : 1);
        if (this.riding && into < -5) {
          this.vel.multiplyScalar(0.55);
          ev.bumped = -into;
        }
      }
    }
    this.pos.set(hit.x, want.y, hit.z);

    // Follow the ground down gentle slopes, but let a fast sled fly off a real crest.
    const snap = wasGrounded && this.vel.y <= 0 ? (this.sledding ? 0.16 : this.skiing ? 0.22 : 0.4) : 0.02;
    if (this.pos.y <= hit.support + snap && this.vel.y <= 0.01) {
      if (!wasGrounded) ev.landed = -this.vel.y;
      this.pos.y = hit.support;
      this.vel.y = 0;
      this.grounded = true;
      if (hit.onDeck) this.surface = 'wood';
    } else {
      this.grounded = false;
      if (this.pos.y < hit.support) this.pos.y = hit.support;
    }

    const moved = Math.hypot(this.pos.x - this.prev.x, this.pos.z - this.prev.z);
    if (this.grounded && moved > 0.002) {
      this.stride += moved;
      this.track += moved;
      if (!this.riding && this.stride > 1.55) { this.stride = 0; ev.step = true; }
      if (this.track > (this.riding ? 0.85 : 0.72)) { this.track = 0; ev.track = this.surface === 'snow' || this.surface === 'trail'; }
    }
    return ev;
  }

  private driveSled(dt: number, wx: number, wz: number, wish: number, jump: boolean, brake: boolean, team: number, ev: StepEvents): void {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    let forward = this.vel.x * fx + this.vel.z * fz;
    let side = this.vel.x * fz - this.vel.z * fx;
    const turn = wish > 0.1 ? wrapAngle(Math.atan2(wx, wz) - this.yaw) : 0;
    const reversing = Math.abs(turn) > 2.35 && forward > 1.5;
    // Small pushes make small corrections. Only a stick held right over gives full lock.
    const push = Math.min(1, Math.max(0, Math.abs(turn) - 0.05) / 1.2) ** 1.2 * Math.min(1, wish / 0.6);
    // Straight back could mean either way round, so keep to the side already chosen.
    const side0 = Math.abs(turn) > 2.7 ? Math.sign(this.steer) || 1 : Math.sign(turn);
    const steer = reversing ? 0 : side0 * push;
    this.steer += (steer - this.steer) * Math.min(1, dt * (Math.abs(steer) < Math.abs(this.steer) ? 11 : 6));

    if (this.grounded) {
      const ski = this.skiing;
      let top = (ski ? (this.surface === 'trail' ? 10.8 : 9) : Player.topSpeed(team, this.surface) * this.pep) * (this.cold ? 0.75 : 1);
      if (ski && jump) {
        this.vel.y = 7.4;
        this.grounded = false;
        this.coyote = 0;
        ev.jumped = true;
      } else if (jump && this.warmth > 6 && this.boost <= 0) {
        this.boost = 1.6;
        this.warmth -= 6;
        ev.boosted = true;
      }
      if (this.boost > 0) top *= 1.35;
      if (brake || reversing) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 17 * dt);
      else if (wish > 0.1) forward += (top * wish - forward) * (1 - Math.exp(-(this.boost > 0 ? 2.4 : ski ? (forward > top * wish ? 0.3 : 1.8) : 0.95) * dt));
      else forward *= Math.exp(-(ski ? 0.5 : 0.75) * dt);
      // A hard turn scrubs off speed, which keeps corners tight.
      forward -= Math.max(0, forward - (ski ? 9 : 7)) * this.steer ** 2 * (ski ? 1.8 : 2.6) * dt;
      // Hills
      const slope = (heightAt(this.pos.x + fx * 0.6, this.pos.z + fz * 0.6) - heightAt(this.pos.x - fx * 0.6, this.pos.z - fz * 0.6)) / 1.2;
      if (this.surface !== 'wood') forward -= slope * (ski ? 12 : 8.5) * dt * (slope > 0 ? 0.55 : 1);
      if (ski) forward = Math.min(forward, 21);
      // Runners bite on snow and skate on ice.
      side *= Math.exp(-(this.surface === 'ice' ? 1.5 : 7) * dt);
      const rate = (2.75 - Math.min(1.2, Math.abs(forward) * 0.05)) * Math.min(1, 0.35 + Math.abs(forward) / 5);
      this.yaw += this.steer * rate * dt;
    }
    // Skis can still turn a little in the air, for landing straight.
    else if (this.skiing) this.yaw += this.steer * 0.8 * dt;
    this.vel.x = fx * forward + fz * side;
    this.vel.z = fz * forward - fx * side;
  }
}
