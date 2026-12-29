import * as THREE from 'three';
import { Kit } from '../art/kit';
import type { Halos } from '../render/effects';
import type { Collision } from './collision';
import { heightAt, rng } from './geography';
import { LOG, LOG_DARK, SNOW, makeSite, type HeartLantern, type Spot } from './landmarks';
import { makeDog } from '../art/creatures';
import { CIRCLE, chapter } from '../data/trek';
import { TREK, beside, iceDist, legIndex, legNow, lineX, lineYaw, pathSide, stormAt, windAt } from './trek';

export interface TrekMarks {
  group: THREE.Group;
  fires: Spot[];
  flames: Array<Spot & { size: number }>;
  plumes: Array<Spot & { wide: number }>;
  lantern: HeartLantern;
  /** Steam rising off open water. */
  steam: Spot[];
  /** The three things a host asks for: how each looks before you reach it, and after. */
  items: Array<Spot & { before: THREE.Object3D; after: THREE.Object3D | null }>;
  /** Houses that stand dark until the lantern is lit. */
  sleepers: Array<{ lights: THREE.Object3D; halos: number[]; plumes: Array<Spot & { wide: number }>; at: Spot }>;
}

/** Still, black, open water with a lip of rotten ice. */
function lead(x: number, z: number, r: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const edge = (a: number) => r * (1 + 0.13 * Math.sin(a * 2 + seed) + 0.09 * Math.sin(a * 5 + seed * 2) + 0.04 * Math.sin(a * 11 + seed));
  const shape = (k: number) => new THREE.Shape(Array.from({ length: 56 }, (_, i) => { const a = (i / 56) * Math.PI * 2; return new THREE.Vector2(Math.cos(a) * edge(a) * k, Math.sin(a) * edge(a) * k); }));
  const water = new THREE.Mesh(new THREE.ShapeGeometry(shape(0.97)).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x07141d, roughness: 0.08, metalness: 0.1, emissive: 0x0b1a28 }));
  water.position.y = 0.03;
  const wet = new THREE.Mesh(new THREE.ShapeGeometry(shape(1.22)).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d8794, roughness: 0.25, transparent: true, opacity: 0.55 }));
  wet.position.y = 0.015;
  const k = new Kit();
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + Math.sin(i * 3.1 + seed) * 0.08;
    const w = 0.3 + 0.28 * Math.abs(Math.sin(i * 1.7 + seed));
    k.box(w * 1.7, 0.09 + 0.07 * Math.abs(Math.sin(i * 2.3)), w, i % 3 ? 0xdcebf4 : 0xb9d6e4, Math.cos(a) * edge(a), 0.01, -Math.sin(a) * edge(a), { ry: a + 1.57 + Math.sin(i * 5) * 0.5, rz: Math.sin(i * 2.9) * 0.16, of: 'snow' });
  }
  g.add(water, wet, k.build(false));
  for (const m of [wet, water]) m.renderOrder = 3;
  g.position.set(x, -1.2, z);
  return g;
}

/** A chewed mitten, dropped in the snow. */
const mitten = (k: Kit): Kit => k.soft([[0, 0.05, -0.16, 0.07, 0.04], [0, 0.07, 0, 0.11, 0.06], [0.01, 0.07, 0.16, 0.09, 0.05], [0.01, 0.05, 0.24, 0.02, 0.02]], 0x4f86d9, { of: 'cloth', sides: 12 })
  .soft([[0.08, 0.06, 0, 0.035, 0.035], [0.17, 0.07, 0.07, 0.04, 0.035], [0.21, 0.06, 0.13, 0.012, 0.012]], 0x4f86d9, { of: 'cloth', sides: 8 }).cyl(0.1, 0.1, 0.07, 0xf3e6d2, 0, 0.06 - 0.035, -0.19, { rx: Math.PI / 2, of: 'cloth' }, 12);

export function buildTrekscape(col: Collision, halos: Halos): TrekMarks {
  const site = makeSite(col, halos);
  const { group, sign, finish, cabin, lampPost, bulbs, fireBarrel, heartLantern, wall } = site;
  const leg = legNow();
  const n = legIndex();
  const { gate, favour } = chapter();
  const r = rng(1925 + n); // The winter dog teams relayed medicine to Nome
  const g = heightAt;
  const at = beside;

  // --- where you set out ---------------------------------------------------------------------
  {
    const k = new Kit();
    const x = lineX(20);
    const y = g(x, -20);
    k.at(x, y, -20);
    for (const e of [-1, 1]) {
      k.cyl(0.2, 0.24, 5.2, LOG, e * 3.9, -0.3, 0, { of: 'wood' }, 12).ball(0.3, SNOW, e * 3.9, 4.95, 0, { sy: 0.55, of: 'snow' });
      k.bank(0.7, 0.7, 0.32, 0.7, e * 3.9, 0, 0);
      col.addPost({ x: x + e * 3.9, z: -20, r: 0.3, minY: y, maxY: y + 5 });
    }
    k.cyl(0.17, 0.17, 9, LOG, 0, 0, 0, { rz: Math.PI / 2, of: 'wood' }, 12);
    k.soft([[-4.4, 4.68, 0, 0.04, 0.03], [-3, 4.7, 0, 0.17, 0.12], [0, 4.72, 0, 0.19, 0.15], [3, 4.7, 0, 0.17, 0.11], [4.4, 4.68, 0, 0.04, 0.03]], SNOW, { of: 'snow', sides: 10 });
    k.box(5.4, 1.15, 0.12, LOG_DARK, 0, 3.12, 0, { of: 'wood' });
    for (const e of [-1, 1]) k.bar(e * 2.2, 4.25, 0, e * 2.2, 4.5, 0, 0.03, 0x3a3348, { of: 'metal' });
    sign(gate[0], gate[1], 5.1, 0.95, x, y + 3.7, -20 + 0.08, 0, ['#2c4a5e', '#5a4a6e', '#2f5a52', '#7a3a2c'][n]);
    finish(k);
    const lamps = new Kit();
    for (const [t, s] of [[4, -7], [4, 7]] as const) lampPost(lamps, at(t, s).x, -t);
    bulbs(lamps, at(4, -7).x, g(at(4, -7).x, -4) + 3.6, -4, x - 3.9, y + 4.6, -20);
    bulbs(lamps, at(4, 7).x, g(at(4, 7).x, -4) + 3.6, -4, x + 3.9, y + 4.6, -20);
    fireBarrel(lamps, at(9, -5.4).x, -9);
    // The cabin you spent the night in
    if (n) {
      const c = at(4, 18);
      cabin(lamps, c.x, c.z, 'w', 7, 5.5, [0, 0x7d5140, 0x6f5a48, 0x86604a][n], [0, 0x3f5f62, 0x5a3b46, 0x8a4a3c][n]);
    }
    finish(lamps);
  }

  // --- wind shelters: a barrel of fire behind a half wall of logs ------------------------------
  {
    const k = new Kit();
    for (const [t, s] of leg.shelters) {
      const { x, z } = at(t, s);
      fireBarrel(k, x, z);
      const e = Math.sign(s);
      const w = at(t + 0.5, s + e * 3.4);
      k.at(w.x, g(w.x, w.z), w.z);
      for (let i = 0; i < 6; i++) k.cyl(0.14, 0.15, 5.6 - (i % 2) * 0.3, i % 2 ? LOG : LOG_DARK, 0, 0.1 + i * 0.26 - 2.8, 0, { rx: Math.PI / 2, of: 'wood' }, 10);
      k.soft([[0, 1.62, -2.7, 0.12, 0.05], [0, 1.68, -1, 0.25, 0.15], [0, 1.67, 1.4, 0.24, 0.13], [0, 1.62, 2.7, 0.12, 0.05]], SNOW, { of: 'snow', sides: 10 });
      k.box(0.5, 0.1, 3, LOG, -e * 0.8, 0.48, 0, { of: 'wood' }).box(0.35, 0.5, 0.2, LOG_DARK, -e * 0.8, 0, -1.1, { of: 'wood' }).box(0.35, 0.5, 0.2, LOG_DARK, -e * 0.8, 0, 1.1, { of: 'wood' }).bank(0.5, 5.8, 0.6, 0.9);
      wall(w.x, w.z, 0.5, 5.8, 1.7);
    }
    finish(k);
  }

  // --- trail markers: a lath with a reflector, and stout tripods where the wind blows ----------
  {
    const k = new Kit();
    let i = 0;
    for (let t = 52; t < TREK.cabin - 40; i++) {
      const windy = windAt(t) > 0.02 || windAt(t + 30) > 0.02;
      const side = i % 2 ? 3.9 : -3.9;
      const { x, z } = at(t, side);
      const here = t;
      t += windy ? 21 : 34;
      if (iceDist(x, z) < 8 && !windy) continue;
      if (leg.raven && stormAt(here) > 0.5) continue; // Nothing up here but the raven
      const y = g(x, z);
      k.at(x, y, z, lineYaw(here) + Math.PI);
      if (windy) {
        for (let j = 0; j < 3; j++) k.bar(Math.cos(j * 2.09) * 0.75, -0.1, Math.sin(j * 2.09) * 0.75, Math.cos(j * 2.09) * -0.12, 2.6, Math.sin(j * 2.09) * -0.12, 0.055, LOG, { of: 'wood' });
        k.soft([[-0.2, 1.4, 0.3, 0.05, 0.05], [0.02, 1.9, 0.18, 0.13, 0.16], [0, 2.5, 0.02, 0.12, 0.2], [0, 2.75, 0, 0.03, 0.03]], SNOW, { of: 'snow', ref: 'z', sides: 10 });
        k.box(0.3, 0.3, 0.04, 0xffa53a, 0, 1.9, 0.36, { finish: 'glow' });
        halos.add(x, y + 2.05, z, 3.4, 0xffa53a);
      } else {
        k.box(0.1, 1.95, 0.04, 0xc9a26e, 0, -0.1, 0, { rz: (r() - 0.5) * 0.1, of: 'wood' }).box(0.26, 0.3, 0.05, 0xffa53a, 0, 1.42, 0.01, { finish: 'glow' }).ball(0.1, SNOW, 0, 1.86, 0, { sy: 0.6, of: 'snow' });
      }
    }
    // Boughs over the ice, beside the good line
    if (leg.boughs) for (let t = 540, last = 0; t < 1960; t += 2) {
      const line = at(t, pathSide(t));
      const gap = leg.rivers.length ? 10 : 30;
      if (iceDist(line.x, line.z) > 8 || t - last < gap || !(leg.rivers.length || leg.ice.some((v) => v[3]))) continue;
      if (leg.gusts && windAt(t) > 0) continue;
      last = t;
      const { x, z } = at(t, pathSide(t) + 2.8 * leg.boughs);
      k.at(x, g(x, z), z, r() * 6).cyl(0.03, 0.045, 1.5, 0x5a4638, 0, -0.1, 0, { of: 'wood', rz: (r() - 0.5) * 0.2 }, 6);
      for (let i2 = 0; i2 < 6; i2++) for (let j = 0; j < 5; j++) {
        const a = j * 1.257 + i2 * 0.6;
        const l = 0.52 * (1 - i2 / 7.5);
        k.soft([[0, 0.42 + i2 * 0.17, 0, 0.03, 0.03], [Math.cos(a) * l * 0.6, 0.37 + i2 * 0.17, Math.sin(a) * l * 0.6, 0.055, 0.035], [Math.cos(a) * l, 0.3 + i2 * 0.17, Math.sin(a) * l, 0.008, 0.008]], i2 % 2 ? 0x2f4a3a : 0x3a5a44, { of: 'fur', sides: 6, steps: 2, ref: 'y' });
      }
      k.box(0.05, 0.34, 0.012, 0xff7a3a, 0.02, 1.12, 0.05, { of: 'cloth' });
      if (n === 2) { // By night each carries a lamp
        k.ball(0.09, 0xffd08a, 0, 1.48, 0, { finish: 'glow' });
        halos.add(x, g(x, z) + 1.5, z, 2.6);
      }
      k.ball(0.22, SNOW, 0, -0.02, 0, { sy: 0.5, of: 'snow' });
    }
    finish(k);
  }

  // --- open water ------------------------------------------------------------------------------
  const steam: Spot[] = leg.leads.map(([t, s, rad], i) => {
    const { x, z } = at(t, s);
    group.add(lead(x, z, rad, i * 2.3 + 1));
    return { x, y: -0.3, z };
  });

  // --- walls of broken river ice ---------------------------------------------------------------
  {
    const k = new Kit();
    for (const t of leg.pressure) for (let s = -58; s < 58; s += 1.5) {
      const clear = Math.abs(s - pathSide(t));
      if (clear < 6.5) continue;
      const wob = Math.sin(s * 0.21 + t) * 1.6;
      const { x, z } = at(t + wob, s);
      const y = g(x, z);
      const tall = (0.7 + 0.9 * r()) * Math.min(1, 0.45 + (clear - 6.5) * 0.12);
      for (let j = 0; j < 3; j++) k.at(x + (r() - 0.5) * 1.2, y - 0.25, z + (r() - 0.5) * 1.5, r() * 6).box(1.1 + r() * 1.1, 0.24 + r() * 0.16, 0.9 + r() * 0.8, [0xb7d9e8, 0xd3e8f1, 0x9cc7da][j], 0, tall * (0.25 + j * 0.28), 0, { rx: (r() - 0.5) * 1.5, rz: (r() - 0.5) * 1.3, of: j === 1 ? 'snow' : 'paint', snow: j === 1 });
      col.addBox({ minX: x - 0.8, maxX: x + 0.8, minZ: z - 0.8, maxZ: z + 0.8, minY: y - 1, maxY: y + 1.5, seeThrough: true });
    }
    finish(k);
  }

  // --- blown-down trunks -------------------------------------------------------------------------
  {
    const k = new Kit();
    for (const [t, a, b] of leg.logs) {
      const p = at(t, 0);
      const y = Math.max(...[a, (a + b) / 2, b].map((s) => g(p.x + s, p.z)));
      const e = Math.sign(b + a); // Roots out in the woods, broken top over the trail
      const [tip, root] = e > 0 ? [a, b] : [b, a];
      const bend = (s: number) => g(p.x + s, p.z) - y;
      k.at(p.x, y, p.z).soft([[tip, 0.5 + bend(tip), 0, 0.1, 0.1], [tip + (root - tip) * 0.3, 0.46 + bend(tip + (root - tip) * 0.3), 0.05, 0.24, 0.24], [tip + (root - tip) * 0.7, 0.46 + bend(tip + (root - tip) * 0.7), -0.05, 0.33, 0.33], [root, 0.5 + bend(root), 0, 0.42, 0.42]], 0x6b5546, { of: 'wood', sides: 14 });
      k.soft([[tip + e * 0.6, 0.66 + bend(tip), 0, 0.04, 0.1], [tip + (root - tip) * 0.35, 0.72 + bend(tip + (root - tip) * 0.35), 0.05, 0.1, 0.2], [tip + (root - tip) * 0.7, 0.8 + bend(tip + (root - tip) * 0.7), -0.05, 0.1, 0.24], [root - e * 0.5, 0.86 + bend(root), 0, 0.04, 0.12]], SNOW, { of: 'snow', sides: 10 });
      for (let i = 0; i < 26; i++) {
        const u = 0.04 + (i / 26) * 0.62;
        const s = tip + (root - tip) * u;
        const spin = i * 2.4;
        const long = 0.5 + u * 1.7;
        const up = Math.abs(Math.sin(spin)) * long * 0.75;
        k.soft([[s, 0.5 + bend(s), 0, 0.05, 0.05], [s - e * long * 0.35, 0.5 + bend(s) + up * 0.6, Math.cos(spin) * long * 0.6, 0.13, 0.05], [s - e * long * 0.6, 0.45 + bend(s) + up, Math.cos(spin) * long, 0.015, 0.015]], i % 3 ? 0x2f4a3a : 0xdfe7ee, { of: 'fur', sides: 6, steps: 2, ref: 'y' });
      }
      for (let i = 0; i < 9; i++) k.bar(root, 0.5 + bend(root), 0, root + e * (0.3 + r() * 0.5), 0.5 + bend(root) + Math.cos(i * 0.7) * 1.25, Math.sin(i * 0.7) * 1.25, 0.07, 0x4a3a32, { of: 'wood' });
      for (let s = a; s < b; s += 1.5) col.addBox({ minX: p.x + s, maxX: p.x + Math.min(b, s + 1.5), minZ: p.z - 0.35, maxZ: p.z + 0.35, minY: y - 2, maxY: g(p.x + s, p.z) + 1.4, seeThrough: true });
    }
    finish(k);
  }

  // --- tors along the high ground ------------------------------------------------------------------
  if (leg.ridge[4] > 20) {
    const k = new Kit();
    const [r0, r1, r2] = leg.ridge;
    const spots = n === 0 ? [[1330, 19, 2.3, 5.5], [1345, 25, 1.6, 3.4], [1462, -17, 2.0, 4.2], [1560, 22, 2.6, 6.4], [1572, 28, 1.7, 3.6], [1655, -21, 2.4, 5.2], [1765, 16, 1.8, 3.8], [1880, -18, 2.6, 6.2], [1893, -23, 1.7, 3.5]]
      : Array.from({ length: 11 }, (_, i) => [r0 + 100 + ((r2 + 160 - r0 - 100) * (i + r() * 0.6)) / 11, (i % 2 ? 1 : -1) * (30 + r() * 14), 1.7 + r() * 1.4, 3.6 + r() * 3.6]);
    void r1;
    for (const [t, s, half, h] of spots) {
      const { x, z } = at(t, s);
      const y = g(x, z) - 0.9;
      // Granite tors: a broad foot, a turned block balanced on it, and one that has slid off
      const tone = Math.round(t) % 2 ? 0x98939a : 0x8b868c;
      const s1 = Math.sin(t) * 0.25;
      k.at(x, y, z, t).slab(half, h * 0.5, tone, 0, 0, 0, t, true);
      k.at(x, y, z, t + 0.55).slab(half * 0.74, h * 0.34, tone, half * s1, h * 0.49, half * 0.12, t + 2, true);
      k.at(x, y, z, t + 1.2).slab(half * 0.5, h * 0.2, tone, half * 0.1, h * 0.82, half * s1, t + 5, true);
      k.at(x, y, z, t + 2).slab(half * 0.45, h * 0.3, tone, half * 1.25, 0, half * 0.3, t + 7, true);
      k.at(x, g(x, z), z).bank(half * 2.1, half * 2.1, 0.55, 1.5);
      col.addBox({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, minY: y, maxY: y + h });
    }
    finish(k);
  }

  // --- what's at the far end -----------------------------------------------------------------------
  const T = TREK.cabin;
  const sleepers: TrekMarks['sleepers'] = [];
  const board = (title: string, sub: string) => {
    const k = new Kit();
    const m = at(T - (n === 3 ? 52 : 26), 7);
    k.at(m.x, g(m.x, m.z), m.z);
    for (const e of [-1, 1]) k.cyl(0.09, 0.1, 2.3, LOG, e * 1.35, -0.2, 0, { of: 'wood' }, 10).ball(0.13, SNOW, e * 1.35, 2.1, 0, { sy: 0.55, of: 'snow' }).bank(0.4, 0.4, 0.22, 0.5, e * 1.35, 0, 0);
    sign(title, sub, 2.6, 0.78, m.x, g(m.x, m.z) + 1.5, m.z + 0.12, 0, '#5b2d35');
    finish(k);
  };
  const straw = (k: Kit) => {
    for (let i = 0; i < 6; i++) {
      const p = at(T - 9 + i * 3.2, -7.5);
      k.at(p.x, g(p.x, p.z), p.z, r() * 6);
      for (let j = 0; j < 16; j++) k.bar((r() - 0.5) * 1.2, 0.05 + r() * 0.09, (r() - 0.5) * 1.2, (r() - 0.5) * 1.5, 0.05 + r() * 0.06, (r() - 0.5) * 1.5, 0.016, j % 2 ? 0xe0bd72 : 0xc99f55, { of: 'wood' });
      k.ball(0.62, 0xd3ad62, 0, 0, 0, { sy: 0.13, of: 'fur' });
    }
  };
  /** A log food store on tall legs, out of reach of bears. */
  const cache = (k: Kit, t: number, s: number) => {
    const p = at(t, s);
    const y = g(p.x, p.z);
    k.at(p.x, y, p.z, 0.3);
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) k.cyl(0.11, 0.15, 3.0, LOG_DARK, ex * 1.0, -0.2, ez * 0.9, { of: 'wood' }, 10).cyl(0.17, 0.17, 0.4, 0x9aa0ac, ex * 1.0, 1.9, ez * 0.9, { of: 'tin' }, 12);
    k.box(2.8, 0.16, 2.6, LOG_DARK, 0, 2.75, 0, { of: 'wood' });
    for (let i = 0; i < 5; i++) for (const e of [-1, 1]) k.cyl(0.14, 0.14, 2.5, LOG, 0, 3.05 + i * 0.26 - 1.25, e * 0.9, { rz: Math.PI / 2, of: 'wood' }, 8).cyl(0.14, 0.14, 2.3, LOG, e * 1.0, 3.18 + i * 0.26 - 1.15, 0, { rx: Math.PI / 2, of: 'wood' }, 8);
    k.gable(2.5, 0.9, 2.3, LOG, 0, 4.3, 0, { of: 'wood' }).gable(3.1, 1.05, 3.2, 0x5a3b46, 0, 4.26, 0, { of: 'wood' }).roofSnow(3.2, 1.05, 3.3, 0, 4.3, 0, 0.45, 3);
    k.box(0.7, 0.9, 0.08, 0x9c3f3b, 0, 3.15, 1.08, { of: 'wood' });
    for (const e of [-1, 1]) k.bar(e * 0.24, -0.1, 2.5, e * 0.24, 2.9, 1.35, 0.045, LOG, { of: 'wood' });
    for (let i = 0; i < 7; i++) k.bar(-0.24, 0.3 + i * 0.38, 2.36 - i * 0.145, 0.24, 0.3 + i * 0.38, 2.36 - i * 0.145, 0.03, LOG, { of: 'wood' });
    wall(p.x, p.z, 2.4, 2.2, 5.2);
  };
  let lantern: HeartLantern;
  if (n < 3) {
    const k = new Kit();
    const c = at(T, 21);
    cabin(k, c.x, c.z, 'w', 7, 5.5, [0x7d5140, 0x6f5a48, 0x86604a][n], [0x3f5f62, 0x5a3b46, 0x8a4a3c][n]);
    const y = g(c.x, c.z);
    const [title, sub] = ([['Halfway Cabin', 'Come in, latch it after'], ['Pass Cabin', 'Mind the dog'], ['Yukon Fish Camp', 'Salmon, news, dry socks']] as const)[n];
    board(title, sub);
    const posts = [at(T - 13, 6), at(T + 12, 7)];
    posts.forEach((p) => lampPost(k, p.x, p.z));
    bulbs(k, posts[0].x, g(posts[0].x, posts[0].z) + 3.6, posts[0].z, c.x - 3.2, y + 2.9, c.z + 3.6);
    bulbs(k, posts[1].x, g(posts[1].x, posts[1].z) + 3.6, posts[1].z, c.x - 3.2, y + 2.9, c.z - 3.6);
    const f = at(T + 5, 10);
    fireBarrel(k, f.x, f.z);
    straw(k);
    if (n === 1) cache(k, T + 19, 13);
    if (n === 2) {
      // Racks of drying salmon, and a boat turned over for the winter
      for (const [t, s] of [[T + 21, -3], [T + 21, 6], [T - 22, -17]] as const) {
        const p = at(t, s);
        k.at(p.x, g(p.x, p.z), p.z, 0.15);
        for (const ex of [-2.2, 2.2]) for (const ez of [-0.6, 0.6]) k.bar(ex, -0.2, ez, ex, 2.6, ez * 0.4, 0.07, LOG, { of: 'wood' });
        for (const [hy, hz] of [[1.5, 0.42], [1.5, -0.42], [2.35, 0]]) {
          k.cyl(0.05, 0.05, 4.9, LOG_DARK, 0, hy - 2.45, hz, { rz: Math.PI / 2, of: 'wood' }, 8);
          for (let i = 0; i < 15; i++) k.soft([[-2 + i * 0.285, hy + 0.05, hz, 0.02, 0.07], [-2 + i * 0.285, hy - 0.25, hz + 0.03, 0.025, 0.1], [-2 + i * 0.285, hy - 0.52, hz + 0.05, 0.02, 0.07], [-2 + i * 0.285, hy - 0.68, hz + 0.05, 0.008, 0.09]], i % 2 ? 0xd9623a : 0xb94a30, { of: 'skin', ref: 'x', sides: 8, steps: 2 });
        }
        k.soft([[-2.5, 2.5, 0, 0.04, 0.03], [-1, 2.52, 0, 0.13, 0.09], [1.2, 2.52, 0, 0.12, 0.09], [2.5, 2.5, 0, 0.04, 0.03]], SNOW, { of: 'snow', sides: 8 });
        wall(p.x, p.z, 4.8, 1.4, 2.6, undefined, true);
      }
      const b = at(T - 20, 24);
      k.at(b.x, g(b.x, b.z), b.z, 0.8).soft([[0, 0.2, -2.7, 0.08, 0.1], [0, 0.42, -1.8, 0.6, 0.42], [0, 0.48, 0, 0.82, 0.5], [0, 0.42, 1.8, 0.7, 0.44], [0, 0.4, 2.6, 0.6, 0.4]], 0x4f7d86, { of: 'paint', ref: 'x', sides: 20 }).soft([[0, 0.75, -1.8, 0.2, 0.06], [0, 0.95, -0.4, 0.55, 0.12], [0, 0.92, 1.4, 0.55, 0.12], [0, 0.8, 2.4, 0.2, 0.05]], SNOW, { of: 'snow', sides: 12 });
      wall(b.x, b.z, 3, 3.4, 1);
    }
    // An outhouse, with a moon in the door
    const o = at(T + (n === 1 ? -20 : 20), 26);
    k.at(o.x, g(o.x, o.z), o.z, -1.1).box(1.5, 2.4, 1.5, 0x8a6a4a, 0, -0.1, 0, { of: 'wood' }).box(0.8, 1.8, 0.08, 0x6e4530, 0, 0.1, 0.76, { of: 'wood' }).roll(0.09, 0.03, 0xffd08a, 0, 1.6, 0.81, { rx: Math.PI / 2, finish: 'glow' }, 0)
      .box(1.9, 0.12, 2.0, 0x5a3b46, 0, 2.28, 0, { rx: 0.14, of: 'wood' }).soft([[0, 2.44, -0.95, 0.5, 0.05], [0, 2.52, -0.4, 0.95, 0.17], [0, 2.46, 0.5, 0.95, 0.16], [0, 2.32, 0.98, 0.5, 0.05]], SNOW, { of: 'snow', sides: 12 }).bank(1.6, 1.6, 0.4, 0.7);
    wall(o.x, o.z, 1.6, 1.6, 2.6);
    // The trail goes on, but nobody leaves without saying so
    const b = at(T + 62, 0);
    k.at(b.x, g(b.x, b.z), b.z);
    for (const e of [-1, 1]) k.bar(e * 2.6, -0.2, 0.3, e * 1.9, 1.7, 0, 0.08, LOG, { of: 'wood' }).bar(e * 1.6, -0.2, -0.2, e * 2.2, 1.7, 0, 0.08, LOG, { of: 'wood' });
    k.cyl(0.1, 0.1, 5.4, LOG, 0, 1.35 - 2.7, 0, { rz: Math.PI / 2, of: 'wood' }, 10);
    finish(k);
    sign('Quill Creek', `See ${chapter().host.name} before you go`, 3.3, 0.8, b.x, g(b.x, b.z) + 0.95, b.z + 0.16, 0, '#7a3a2c');
    col.addBox({ minX: b.x - 3, maxX: b.x + 3, minZ: b.z - 0.3, maxZ: b.z + 0.3, minY: g(b.x, b.z) - 1, maxY: g(b.x, b.z) + 1.6, seeThrough: true });
    const l = at(T - 8, 12);
    lantern = heartLantern(l.x, l.z, 0.8);
  } else {
    // Quill Creek: seven houses round a lantern, and nobody up but Lark
    board('Quill Creek', 'Population 23, and dogs');
    const homes = [[T - 24, -14, 'e', 0x7d5140, 0x4f6f86], [T, -16, 'e', 0x8a6248, 0x7a3f3a], [T + 22, -13, 'e', 0x6f5a48, 0x4a5f4a], [T - 20, 27, 'w', 0x86604a, 0x7a5a34], [T + 1, 25, 'w', 0x75503c, 0x3f5f62], [T + 23, 22, 'w', 0x8a6a4a, 0x5a3b46], [T + 41, 4, 's', 0x7d5140, 0x8a4a3c]] as const;
    homes.forEach(([t, s, face, wood, roof], i) => {
      const k = new Kit();
      const panes = new Kit();
      const p = at(t, s);
      const own: number[] = [];
      const from = site.plumes.length;
      cabin(k, p.x, p.z, face, 5.6 + (i % 3) * 0.6, 4.8 + (i % 2) * 0.5, wood, roof, { panes, halos: own });
      finish(k);
      // A string of bulbs to the next house along
      const q = homes[i + 1];
      if (q && i !== 2) {
        const w = at(q[0], q[1]);
        const front = (e: { x: number; z: number }, f: string) => ({ x: e.x + (f === 'e' ? 3.6 : f === 'w' ? -3.6 : 0), z: e.z + (f === 's' ? 3.6 : 0) });
        const [a, b] = [front(p, face), front(w, q[2])];
        bulbs(panes, a.x, g(p.x, p.z) + 3.1, a.z, b.x, g(w.x, w.z) + 3.1, b.z);
      }
      const lights = panes.build(false);
      lights.visible = false;
      group.add(lights);
      sleepers.push({ lights, halos: own, plumes: site.plumes.splice(from), at: { x: p.x, y: g(p.x, p.z), z: p.z } });
    });
    const k = new Kit();
    cache(k, T + 38, -11);
    straw(k);
    const f = at(T - 9, 12);
    fireBarrel(k, f.x, f.z);
    finish(k);
    const l = at(T + 13, 7);
    lantern = heartLantern(l.x, l.z, 1.5);
  }

  // --- the favour ----------------------------------------------------------------------------------
  const items: TrekMarks['items'] = (favour?.spots ?? []).map(([t, s], i) => {
    const p = at(t, s);
    const y = g(p.x, p.z);
    let before: THREE.Object3D;
    let after: THREE.Object3D | null = null;
    if (n === 0) {
      const k = new Kit();
      for (let j = 0; j < 6; j++) k.cyl(0.09, 0.09, 0.62, j % 2 ? 0xd9b98a : 0xb98d5e, ((j % 3) - 1) * 0.19 + (j > 2 ? 0.06 : 0), 0.1 + (j > 2 ? 0.16 : 0) - 0.31, 0, { rx: Math.PI / 2, of: 'wood' }, 8);
      for (const e of [-0.16, 0.16]) k.roll(0.3, 0.022, 0xff7a3a, 0, 0.18, e, { rx: Math.PI / 2, sy: 0.6 }, 0);
      before = k.build();
    } else if (n === 1) {
      // Paw prints leading here from the last spot, with whatever she dropped at the end of them
      const from = i ? favour!.spots[i - 1] : [T - 10, -2];
      const k = new Kit();
      const a = at(from[0], from[1]);
      const long = Math.hypot(p.x - a.x, p.z - a.z);
      const turn = Math.atan2(p.x - a.x, p.z - a.z);
      for (let d = 1.4, j = 0; d < long - 0.6; d += 0.62, j++) {
        const u = d / long;
        const loop = Math.sin(u * Math.PI * 3) * 1.3 * Math.sin(u * Math.PI);
        const px = a.x + (p.x - a.x) * u + Math.cos(turn) * (loop + (j % 2 ? 0.15 : -0.15)) - p.x;
        const pz = a.z + (p.z - a.z) * u - Math.sin(turn) * (loop + (j % 2 ? 0.15 : -0.15)) - p.z;
        k.at(px, g(px + p.x, pz + p.z) - y + 0.012, pz, turn).ball(0.095, 0x4d6791, 0, 0, 0, { sy: 0.1 });
        for (let c = -1; c <= 1; c++) k.ball(0.04, 0x4d6791, c * 0.075, 0, 0.12 - Math.abs(c) * 0.025, { sy: 0.12 });
      }
      k.at(0, 0, 0, i * 2);
      if (i < 2) mitten(k);
      before = new THREE.Group().add(k.build(false));
      if (i === 2) {
        const dog = makeDog(CIRCLE.look);
        dog.root.rotation.y = 0.5;
        before.add(dog.root);
        dog.animate(0.016, 0, 0);
      }
    } else {
      const post = (lit: boolean) => {
        const k = new Kit().at(0.9, 0, 0);
        k.cyl(0.08, 0.1, 2.2, LOG, 0, -0.2, 0, { of: 'wood' }, 10).bar(0, 1.85, 0, -0.45, 1.95, 0, 0.04, LOG_DARK, { of: 'wood' }).cyl(0.11, 0.13, 0.05, 0x3a3348, -0.45, 1.45, 0, { of: 'metal' }, 12).cone(0.15, 0.13, 0x3a3348, -0.45, 1.78, 0, { of: 'metal' }, 12).ball(0.12, SNOW, 0, 2.02, 0, { sy: 0.5, of: 'snow' });
        k.cyl(0.09, 0.09, 0.28, lit ? 0xffcf80 : 0x55607a, -0.45, 1.5, 0, lit ? { finish: 'glow' } : { of: 'paint' }, 12).bank(0.3, 0.3, 0.2, 0.4);
        return k.build();
      };
      before = post(false);
      after = post(true);
      after.position.set(p.x, y, p.z);
      group.add(after);
    }
    before.position.set(p.x, y, p.z);
    group.add(before);
    return { x: p.x, y, z: p.z, before, after };
  });
  return { group, fires: site.fires, flames: site.flames, plumes: site.plumes, lantern, steam, items, sleepers };
}
