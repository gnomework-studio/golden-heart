import * as THREE from 'three';
import { Kit } from '../art/kit';
import type { Halos } from '../render/effects';
import type { Collision } from './collision';
import { heightAt, rng } from './geography';
import { LOG, LOG_DARK, SNOW, makeSite, type HeartLantern, type Spot } from './landmarks';
import { BOUGHS, LEADS, TREK, beside, lineX, lineYaw, stormAt } from './trek';

export interface TrekMarks {
  group: THREE.Group;
  fires: Spot[];
  flames: Array<Spot & { size: number }>;
  plumes: Array<Spot & { wide: number }>;
  lantern: HeartLantern;
  /** Steam rising off open water. */
  steam: Spot[];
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

export function buildTrekscape(col: Collision, halos: Halos): TrekMarks {
  const site = makeSite(col, halos);
  const { group, sign, finish, cabin, lampPost, bulbs, fireBarrel, heartLantern, wall } = site;
  const r = rng(1925); // The winter dog teams relayed medicine to Nome
  const g = heightAt;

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
    k.cyl(0.17, 0.17, 9, LOG, 0, 4.5 - 4.5, 0, { rz: Math.PI / 2, of: 'wood' }, 12);
    k.soft([[-4.4, 4.68, 0, 0.04, 0.03], [-3, 4.7, 0, 0.17, 0.12], [0, 4.72, 0, 0.19, 0.15], [3, 4.7, 0, 0.17, 0.11], [4.4, 4.68, 0, 0.04, 0.03]], SNOW, { of: 'snow', sides: 10 });
    k.box(5.4, 1.15, 0.12, LOG_DARK, 0, 3.12, 0, { of: 'wood' });
    for (const e of [-1, 1]) k.bar(e * 2.2, 4.25, 0, e * 2.2, 4.5, 0, 0.03, 0x3a3348, { of: 'metal' });
    sign('White Mountains Trail', 'Halfway Cabin, a good day north', 5.1, 0.95, x, y + 3.7, -20 + 0.08, 0, '#2c4a5e');
    finish(k);
    const lamps = new Kit();
    for (const [t, s] of [[4, -7], [4, 7]] as const) lampPost(lamps, beside(t, s).x, -t);
    bulbs(lamps, beside(4, -7).x, g(beside(4, -7).x, -4) + 3.6, -4, x - 3.9, y + 4.6, -20);
    bulbs(lamps, beside(4, 7).x, g(beside(4, 7).x, -4) + 3.6, -4, x + 3.9, y + 4.6, -20);
    fireBarrel(lamps, beside(9, -5.4).x, -9);
    finish(lamps);
  }

  // --- wind shelters: a barrel of fire behind a half wall of logs, before the ridge and after it --
  {
    const k = new Kit();
    for (const [t, s] of [[1186, 8], [1868, -8.5]] as const) {
      const { x, z } = beside(t, s);
      fireBarrel(k, x, z);
      const e = Math.sign(s);
      const w = beside(t + 0.5, s + e * 3.4);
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
    for (let t = 52; t < TREK.cabin - 40; t += stormAt(t) > 0.02 || stormAt(t + 30) > 0.02 ? 24 : 34) {
      if (Math.abs(t - TREK.river) < 45) continue;
      const windy = stormAt(t) > 0.02;
      const s = Math.round(t / (windy ? 24 : 34)) % 2 ? 3.9 : -3.9;
      const { x, z } = beside(t, s);
      const y = g(x, z);
      k.at(x, y, z, lineYaw(t) + Math.PI);
      if (windy) {
        for (let i = 0; i < 3; i++) k.bar(Math.cos(i * 2.09) * 0.75, -0.1, Math.sin(i * 2.09) * 0.75, Math.cos(i * 2.09) * -0.12, 2.6, Math.sin(i * 2.09) * -0.12, 0.055, LOG, { of: 'wood' });
        k.soft([[-0.2, 1.4, 0.3, 0.05, 0.05], [0.02, 1.9, 0.18, 0.13, 0.16], [0, 2.5, 0.02, 0.12, 0.2], [0, 2.75, 0, 0.03, 0.03]], SNOW, { of: 'snow', ref: 'z', sides: 10 });
        k.box(0.3, 0.3, 0.04, 0xffa53a, 0, 1.9, 0.36, { finish: 'glow' });
        halos.add(x, y + 2.05, z, 2.4, 0xffa53a);
      } else {
        k.box(0.1, 1.95, 0.04, 0xc9a26e, 0, -0.1, 0, { rz: (r() - 0.5) * 0.1, of: 'wood' }).box(0.26, 0.3, 0.05, 0xffa53a, 0, 1.42, 0.01, { finish: 'glow' }).ball(0.1, SNOW, 0, 1.86, 0, { sy: 0.6, of: 'snow' });
      }
    }
    // Safe way over the river
    for (const [t, s] of BOUGHS) {
      const { x, z } = beside(t, s + 2.6);
      k.at(x, -1.2, z, r() * 6).cyl(0.03, 0.045, 1.5, 0x5a4638, 0, -0.1, 0, { of: 'wood', rz: (r() - 0.5) * 0.2 }, 6);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
        const a = j * 1.257 + i * 0.6;
        const l = 0.52 * (1 - i / 7.5);
        k.soft([[0, 0.42 + i * 0.17, 0, 0.03, 0.03], [Math.cos(a) * l * 0.6, 0.37 + i * 0.17, Math.sin(a) * l * 0.6, 0.055, 0.035], [Math.cos(a) * l, 0.3 + i * 0.17, Math.sin(a) * l, 0.008, 0.008]], i % 2 ? 0x2f4a3a : 0x3a5a44, { of: 'fur', sides: 6, steps: 2, ref: 'y' });
      }
      k.box(0.05, 0.34, 0.012, 0xff7a3a, 0.02, 1.12, 0.05, { of: 'cloth' });
      k.ball(0.22, SNOW, 0, -0.02, 0, { sy: 0.5, of: 'snow' });
    }
    finish(k);
  }

  // --- the river -----------------------------------------------------------------------------
  const steam: Spot[] = LEADS.map(([t, s, rad], i) => {
    const { x, z } = beside(t, s);
    group.add(lead(x, z, rad, i * 2.3 + 1));
    return { x, y: -0.3, z };
  });

  // --- tors along the ridge --------------------------------------------------------------------
  {
    const k = new Kit();
    for (const [t, s, half, h] of [[1330, 19, 2.3, 5.5], [1345, 25, 1.6, 3.4], [1462, -17, 2.0, 4.2], [1560, 22, 2.6, 6.4], [1572, 28, 1.7, 3.6], [1655, -21, 2.4, 5.2], [1765, 16, 1.8, 3.8], [1880, -18, 2.6, 6.2], [1893, -23, 1.7, 3.5]] as const) {
      const { x, z } = beside(t, s);
      const y = g(x, z) - 0.9;
      // Granite tors: a broad foot, a turned block balanced on it, and one that has slid off
      const tone = t % 2 ? 0x98939a : 0x8b868c;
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

  // --- the halfway cabin -----------------------------------------------------------------------
  let lantern: HeartLantern;
  {
    const at = (t: number, s: number) => beside(t, s);
    const k = new Kit();
    const c = at(TREK.cabin, 21);
    cabin(k, c.x, c.z, 'w', 7, 5.5, 0x7d5140, 0x3f5f62);
    const y = g(c.x, c.z);
    const m = at(TREK.cabin - 26, 7);
    k.at(m.x, g(m.x, m.z), m.z);
    for (const e of [-1, 1]) k.cyl(0.09, 0.1, 2.3, LOG, e * 1.35, -0.2, 0, { of: 'wood' }, 10).ball(0.13, SNOW, e * 1.35, 2.1, 0, { sy: 0.55, of: 'snow' }).bank(0.4, 0.4, 0.22, 0.5, e * 1.35, 0, 0);
    sign('Halfway Cabin', 'Come in, latch it after', 2.6, 0.78, m.x, g(m.x, m.z) + 1.5, m.z + 0.12, 0, '#5b2d35');
    const posts = [at(TREK.cabin - 13, 6), at(TREK.cabin + 12, 7)];
    posts.forEach((p) => lampPost(k, p.x, p.z));
    bulbs(k, posts[0].x, g(posts[0].x, posts[0].z) + 3.6, posts[0].z, c.x - 3.2, y + 2.9, c.z + 3.6);
    bulbs(k, posts[1].x, g(posts[1].x, posts[1].z) + 3.6, posts[1].z, c.x - 3.2, y + 2.9, c.z - 3.6);
    const f = at(TREK.cabin + 5, 10);
    fireBarrel(k, f.x, f.z);
    // Straw beds for a team, and a chain to clip them to
    for (let i = 0; i < 6; i++) {
      const p = at(TREK.cabin - 9 + i * 3.2, -7.5);
      k.at(p.x, g(p.x, p.z), p.z, r() * 6);
      for (let j = 0; j < 16; j++) k.bar((r() - 0.5) * 1.2, 0.05 + r() * 0.09, (r() - 0.5) * 1.2, (r() - 0.5) * 1.5, 0.05 + r() * 0.06, (r() - 0.5) * 1.5, 0.016, j % 2 ? 0xe0bd72 : 0xc99f55, { of: 'wood' });
      k.ball(0.62, 0xd3ad62, 0, 0, 0, { sy: 0.13, of: 'fur' });
    }
    // An outhouse, with a moon in the door
    const o = at(TREK.cabin + 20, 26);
    k.at(o.x, g(o.x, o.z), o.z, -1.1).box(1.5, 2.4, 1.5, 0x8a6a4a, 0, -0.1, 0, { of: 'wood' }).box(0.8, 1.8, 0.08, 0x6e4530, 0, 0.1, 0.76, { of: 'wood' }).roll(0.09, 0.03, 0xffd08a, 0, 1.6, 0.81, { rx: Math.PI / 2, finish: 'glow' }, 0)
      .box(1.9, 0.12, 2.0, 0x5a3b46, 0, 2.28, 0, { rx: 0.14, of: 'wood' }).soft([[0, 2.44, -0.95, 0.5, 0.05], [0, 2.52, -0.4, 0.95, 0.17], [0, 2.46, 0.5, 0.95, 0.16], [0, 2.32, 0.98, 0.5, 0.05]], SNOW, { of: 'snow', sides: 12 }).bank(1.6, 1.6, 0.4, 0.7);
    wall(o.x, o.z, 1.6, 1.6, 2.6);
    // The trail goes on, but not tonight
    const b = at(TREK.cabin + 62, 0);
    k.at(b.x, g(b.x, b.z), b.z);
    for (const e of [-1, 1]) k.bar(e * 2.6, -0.2, 0.3, e * 1.9, 1.7, 0, 0.08, LOG, { of: 'wood' }).bar(e * 1.6, -0.2, -0.2, e * 2.2, 1.7, 0, 0.08, LOG, { of: 'wood' });
    k.cyl(0.1, 0.1, 5.4, LOG, 0, 1.35 - 2.7, 0, { rz: Math.PI / 2, of: 'wood' }, 10);
    finish(k);
    sign('Pass drifted shut', 'Quill Creek, when the wind lets up', 3.3, 0.8, b.x, g(b.x, b.z) + 0.95, b.z + 0.16, 0, '#7a3a2c');
    col.addBox({ minX: b.x - 3, maxX: b.x + 3, minZ: b.z - 0.3, maxZ: b.z + 0.3, minY: g(b.x, b.z) - 1, maxY: g(b.x, b.z) + 1.6, seeThrough: true });
    const l = at(TREK.cabin - 8, 12);
    lantern = heartLantern(l.x, l.z, 0.8);
  }
  return { group, fires: site.fires, flames: site.flames, plumes: site.plumes, lantern, steam };
}
