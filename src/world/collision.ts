import { heightAt, inBounds } from './geography';

export interface Box {
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
  /** Skip when keeping the camera out of walls (bridges, pipes, low clutter). */
  seeThrough?: boolean;
}
export interface Post { x: number; z: number; r: number; minY: number; maxY: number }

export interface Contact {
  x: number;
  z: number;
  support: number;
  onDeck: boolean;
  nx: number;
  nz: number;
}

const CELL = 12;
const key = (cx: number, cz: number) => cx * 4096 + cz;
/** How high a ledge the player walks up without jumping. */
const STEP = 0.55;

/** Static colliders in a coarse grid, so a query only looks at its own neighbourhood. */
export class Collision {
  private boxes = new Map<number, Box[]>();
  private posts = new Map<number, Post[]>();

  addBox(b: Box): void {
    for (let cx = Math.floor((b.minX - 1) / CELL); cx <= Math.floor((b.maxX + 1) / CELL); cx++) {
      for (let cz = Math.floor((b.minZ - 1) / CELL); cz <= Math.floor((b.maxZ + 1) / CELL); cz++) {
        const k = key(cx, cz);
        (this.boxes.get(k) ?? this.boxes.set(k, []).get(k)!).push(b);
      }
    }
  }

  /** Every collider as a box, for working out where things touch the ground. */
  each(f: (b: Box) => void): void {
    for (const list of this.boxes.values()) list.forEach(f);
    const done = new Set<Post>();
    for (const list of this.posts.values()) for (const p of list) {
      if (done.has(p)) continue;
      done.add(p);
      const r = p.r * 0.8;
      f({ minX: p.x - r, maxX: p.x + r, minZ: p.z - r, maxZ: p.z + r, minY: p.minY, maxY: p.maxY });
    }
  }

  /** Forgets everything east of a line, so another stretch of country can be laid out there. */
  clearEast(x: number): void {
    for (const map of [this.boxes, this.posts]) for (const k of [...map.keys()]) if (Math.round(k / 4096) * CELL > x) map.delete(k);
  }

  addPost(p: Post): void {
    for (let cx = Math.floor((p.x - p.r - 1) / CELL); cx <= Math.floor((p.x + p.r + 1) / CELL); cx++) {
      for (let cz = Math.floor((p.z - p.r - 1) / CELL); cz <= Math.floor((p.z + p.r + 1) / CELL); cz++) {
        const k = key(cx, cz);
        (this.posts.get(k) ?? this.posts.set(k, []).get(k)!).push(p);
      }
    }
  }

  resolve(px: number, py: number, pz: number, radius: number, height: number): Contact {
    let { x, z } = inBounds(px, pz);
    let nx = 0;
    let nz = 0;
    let deck = -Infinity;
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL));

    for (const p of this.posts.get(k) ?? []) {
      if (py + height < p.minY || py > p.maxY) continue;
      const dx = x - p.x;
      const dz = z - p.z;
      const min = p.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.001;
      nx = dx / d;
      nz = dz / d;
      x = p.x + nx * min;
      z = p.z + nz * min;
    }

    for (const b of this.boxes.get(k) ?? []) {
      const cx = Math.max(b.minX, Math.min(x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (py >= b.maxY - STEP) {
        deck = Math.max(deck, b.maxY);
        continue;
      }
      if (py + height <= b.minY) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        nx = dx / d;
        nz = dz / d;
        x = cx + nx * radius;
        z = cz + nz * radius;
      } else {
        const w = x - b.minX;
        const e = b.maxX - x;
        const n = z - b.minZ;
        const s = b.maxZ - z;
        const m = Math.min(w, e, n, s);
        nx = m === w ? -1 : m === e ? 1 : 0;
        nz = nx ? 0 : m === n ? -1 : 1;
        if (nx) x = nx < 0 ? b.minX - radius : b.maxX + radius;
        else z = nz < 0 ? b.minZ - radius : b.maxZ + radius;
      }
    }

    const ground = heightAt(x, z);
    return { x, z, nx, nz, support: Math.max(ground, deck), onDeck: deck > ground };
  }

  /** True when a camera at this point would be inside a building. */
  blocksView(x: number, y: number, z: number, pad = 1.5): boolean {
    for (const b of this.boxes.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (b.seeThrough) continue;
      if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad && y < b.maxY + Math.min(pad, 0.7) && y > b.minY) return true;
    }
    return false;
  }
}
