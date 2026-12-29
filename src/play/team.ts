import * as THREE from 'three';
import { makeDog, makeSled, type Dog } from '../art/creatures';
import type { DogInfo } from '../data/story';
import { heightAt, walkHeight } from '../world/geography';
import { wrapAngle } from '../render/camera';
import { Kit } from '../art/kit';

/** The sled and everyone pulling it, whether under way, parked, or running to a whistle. */
export class DogTeam {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  yaw = Math.PI;
  coming = false;
  /** Which way the string is straining, on top of any steering. Strongest at the front. */
  lean = 0;
  private readonly sled = makeSled();
  private dogs: Dog[] = [];
  private lines: THREE.Group[] = [];
  private bend: number[] = [];
  private speed = 0;

  constructor() {
    this.group.add(this.sled);
    this.group.visible = false;
  }

  get size(): number { return this.dogs.length; }

  /** Lash something to the sled, or take it off again. */
  carry(load: THREE.Object3D, on: boolean): void {
    if (on) this.sled.add(load);
    else this.sled.remove(load);
  }

  hitch(infos: readonly DogInfo[]): void {
    this.group.visible = infos.length > 0;
    if (infos.length === this.dogs.length) return;
    for (const o of [...this.dogs.map((d) => d.root), ...this.lines]) this.group.remove(o);
    this.dogs = infos.map((i) => makeDog(i.look));
    this.lines = this.rows().map(() => new Kit().bar(0, 0, 0, 0, 0, 1, 0.025, 0x3a3348).build(false));
    this.bend = this.rows().map(() => this.yaw);
    this.group.add(...this.dogs.map((d) => d.root), ...this.lines);
  }

  /** Dog indices per row from the sled forward: pairs in harness, Tok alone out in front. */
  private rows(): number[][] {
    const out: number[][] = [];
    for (let i = 1; i < this.dogs.length; i += 2) out.push(i + 1 < this.dogs.length ? [i, i + 1] : [i]);
    if (this.dogs.length) out.push([0]);
    return out;
  }

  park(x: number, z: number, yaw: number): void {
    this.pos.set(x, heightAt(x, z), z);
    this.yaw = yaw;
    this.bend = this.bend.map(() => yaw);
  }

  /** Whistled for: run straight to the caller. Returns true on arrival. */
  comeTo(dt: number, target: THREE.Vector3): boolean {
    let dx = target.x - this.pos.x;
    let dz = target.z - this.pos.z;
    let d = Math.hypot(dx, dz);
    if (d > 70) {
      this.pos.x = target.x - (dx / d) * 45;
      this.pos.z = target.z - (dz / d) * 45;
      dx = target.x - this.pos.x;
      dz = target.z - this.pos.z;
      d = 45;
    }
    if (d < 3.4) {
      this.coming = false;
      this.speed = 0;
      return true;
    }
    this.speed = Math.min(20, 6 + d);
    this.yaw += wrapAngle(Math.atan2(dx, dz) - this.yaw) * Math.min(1, dt * 7);
    this.pos.x += (dx / d) * this.speed * dt;
    this.pos.z += (dz / d) * this.speed * dt;
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    return false;
  }

  /** Called each rendered frame with the interpolated sled pose. */
  render(dt: number, time: number, x: number, y: number, z: number, yaw: number, speed: number, steer: number): void {
    const e = 0.8;
    const ground = (px: number, pz: number) => walkHeight(px, pz, y);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    this.sled.position.set(x, y, z);
    this.sled.rotation.order = 'YXZ';
    this.sled.rotation.y = yaw;
    const pitch = -Math.atan2(ground(x + fx * e, z + fz * e) - ground(x - fx * e, z - fz * e), 2 * e);
    const roll = Math.atan2(ground(x + fz * e, z - fx * e) - ground(x - fz * e, z + fx * e), 2 * e) - steer * Math.min(0.2, speed * 0.012);
    this.sled.rotation.x += (pitch - this.sled.rotation.x) * Math.min(1, dt * 10);
    this.sled.rotation.z += (roll - this.sled.rotation.z) * Math.min(1, dt * 10);

    let px = x + fx * 1.4;
    let pz = z + fz * 1.4;
    let py = y + 0.35;
    this.rows().forEach((row, r) => {
      // Each row turns a little further than the one behind it, so the string bends through corners.
      const want = yaw + (steer * 0.24 + this.lean * 0.13) * (r + 1);
      this.bend[r] += wrapAngle(want - this.bend[r]) * Math.min(1, dt * 7);
      const a = this.bend[r];
      const nx = px + Math.sin(a) * 1.85;
      const nz = pz + Math.cos(a) * 1.85;
      const ny = ground(nx, nz);
      row.forEach((index, i) => {
        const off = row.length > 1 ? (i ? 0.48 : -0.48) : 0;
        const dog = this.dogs[index];
        const dx = nx + Math.cos(a) * off;
        const dz = nz - Math.sin(a) * off;
        dog.root.position.set(dx, ground(dx, dz), dz);
        dog.root.rotation.y = a;
        dog.animate(dt, time + index, speed);
      });
      const line = this.lines[r];
      line.position.set(px, py, pz);
      line.lookAt(nx, ny + 0.6, nz);
      line.scale.z = Math.hypot(nx - px, ny + 0.6 - py, nz - pz);
      px = nx;
      pz = nz;
      py = ny + 0.6;
    });
  }

  get pace(): number { return this.coming ? this.speed : 0; }
}
