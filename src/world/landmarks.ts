import * as THREE from 'three';
import { Kit, signFace, type PartOptions } from '../art/kit';
import type { Halos } from '../render/effects';
import { makeSpring } from '../render/water';
import type { LanternId } from '../types';
import type { Collision } from './collision';
import { MAZE, MAZE_PLAN } from './maze';
import { LEDGES, TOR } from './tor';
import { BRIDGE, FISH_HOLES, HOMES, LADDERS, MAIL_GATES, PIPE_RUNS, PIPE_TOP, PLACES, heightAt, rng, riverZ } from './geography';

export interface HeartLantern { x: number; y: number; z: number; set: (lit: boolean) => void }
export interface Chime { x: number; y: number; z: number; color: number; ring: () => void; update: (dt: number) => void }
export interface Spot { x: number; y: number; z: number }

export interface Landmarks {
  group: THREE.Group;
  lanterns: Record<LanternId, HeartLantern>;
  beacon: HeartLantern;
  perches: Spot[];
  chimes: Chime[];
  gates: Array<{ x: number; z: number; mesh: THREE.Group }>;
  fires: Spot[];
  /** Where flames are drawn. `fires` is anywhere warm. */
  flames: Array<Spot & { size: number }>;
  plumes: Array<Spot & { wide: number }>;
  pool: { x: number; z: number; r: number; y: number };
}

export const LOG = 0x8a5a3c;
export const LOG_DARK = 0x6e4530;
const WINDOW = 0xffc26e;
export const SNOW = 0xf1f4fb;
type Facing = 'n' | 's' | 'e' | 'w';
const TURN: Record<Facing, number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

const dim = (hex: number, k: number): number => new THREE.Color(hex).multiplyScalar(k ** 2.2).getHex();

/** The clock that stopped at 2:41, when the solstice sun goes down. */
function clockFace(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const q = c.getContext('2d')!;
  const glow = q.createRadialGradient(128, 128, 10, 128, 128, 128);
  glow.addColorStop(0, '#fff3d6');
  glow.addColorStop(1, '#f2c884');
  q.fillStyle = glow;
  q.fillRect(0, 0, 256, 256);
  q.fillStyle = q.strokeStyle = '#35262b';
  q.textAlign = 'center';
  q.textBaseline = 'middle';
  q.font = '700 27px Georgia, serif';
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
    q.save();
    q.translate(128, 128);
    q.rotate((i * Math.PI) / 6);
    q.fillText(n, 0, -95);
    q.restore();
  });
  const hand = (turn: number, long: number, w: number) => {
    q.save();
    q.translate(128, 128);
    q.rotate(turn * Math.PI * 2);
    q.beginPath();
    q.moveTo(-w, 16);
    q.lineTo(-w * 1.5, -long * 0.5);
    q.lineTo(0, -long);
    q.lineTo(w * 1.5, -long * 0.5);
    q.lineTo(w, 16);
    q.fill();
    q.restore();
  };
  hand((2 + 41 / 60) / 12, 58, 5);
  hand(41 / 60, 90, 3.4);
  q.beginPath();
  q.arc(128, 128, 9, 0, 7);
  q.fill();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.Mesh(new THREE.CircleGeometry(0.74, 36), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.15, 1.15, 1.15) }));
}

/** The pieces every settlement is made from, added to one group with their colliders, lamps and smoke. */
export function makeSite(col: Collision, halos: Halos) {
  const group = new THREE.Group();
  const fires: Spot[] = [];
  const flames: Landmarks['flames'] = [];
  const plumes: Landmarks['plumes'] = [];
  const g = heightAt;
  const finish = (k: Kit) => group.add(k.build());
  const wall = (x: number, z: number, w: number, d: number, h: number, base = g(x, z), seeThrough = false) =>
    col.addBox({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: base - 2, maxY: base + h, seeThrough });
  const sign = (title: string, sub: string, w: number, h: number, x: number, y: number, z: number, ry: number, bg?: string, ink?: string) => {
    const m = signFace(title, sub, w, h, bg, ink);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
  };

  // --- reusable pieces ---------------------------------------------------------------------

  const cabin = (k: Kit, x: number, z: number, face: Facing, w = 6, d = 5, wallColor = LOG, roof = 0x5a3b46, asleep?: { panes: Kit; halos: number[] }) => {
    const y = g(x, z);
    k.at(x, y, z, TURN[face]);
    const r = rng(Math.abs(Math.round(x * 31 + z * 17)) + 1);
    const bark = (n: number) => dim(wallColor, 0.86 + n * 0.24);
    // Pale chinking shows between the logs
    k.box(w + 0.2, 3.0, d + 0.2, 0xb8a894, 0, -0.1, 0, { of: 'paint' });
    const R0 = 0.245;
    for (let i = 0; i < 7; i++) {
      const cy = 0.06 + i * 0.45;
      for (const e of [-1, 1]) {
        // Courses overlap at the corners, each end cut a little differently
        const la = w + (i ? 0.95 : 0.35) + r() * 0.25;
        if (cy < 2.85) k.cyl(R0, R0 * 0.95, la, bark(r()), (r() - 0.5) * 0.12, cy - la / 2, e * d / 2, { rz: Math.PI / 2, of: 'wood' }, 10);
        const lb = d + (i ? 0.95 : 0.35) + r() * 0.25;
        if (cy + 0.225 < 2.95) k.cyl(R0, R0 * 0.95, lb, bark(r()), e * w / 2, cy + 0.225 - lb / 2, (r() - 0.5) * 0.12, { rx: Math.PI / 2, of: 'wood' }, 10);
      }
    }
    k.gable(w + 0.25, 1.75, d + 0.3, dim(wallColor, 0.92), 0, 2.9, 0, { of: 'wood' });
    k.gable(w + 1.1, 2.05, d + 1.7, roof, 0, 2.74, 0, { of: 'wood' });
    // Rafter ends and bargeboards
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.bar(e * (w / 2 + 0.56), 2.78, f * (d / 2 + 0.86), e * (w / 2 + 0.56), 4.84, 0, 0.075, dim(roof, 1.25), { of: 'wood' });
    for (const f of [-1, 1]) k.cyl(0.13, 0.13, w + 1.3, bark(0.3), 0, 2.84 - (w + 1.3) / 2, f * (d / 2 + 0.55), { rz: Math.PI / 2, of: 'wood' }, 8);
    k.roofSnow(w + 1.3, 2.05, d + 1.85, 0, 2.8, 0, 0.62, r() * 9);
    k.bank(w + 0.35, d + 0.35, 0.42, 0.85);
    // Door: planks, strap hinges, a wreath
    const dx = -w * 0.18;
    const dz = d / 2 + 0.24;
    k.box(1.36, 2.2, 0.12, dim(wallColor, 0.62), dx, 0.14, dz, { of: 'wood' });
    for (let i = 0; i < 5; i++) k.box(0.2, 1.98, 0.08, dim(0x9c3f3b, 0.9 + r() * 0.2), dx - 0.42 + i * 0.21, 0.2, dz + 0.07, { of: 'wood' });
    for (const hy of [0.55, 1.75]) k.box(0.7, 0.07, 0.03, 0x2c2730, dx - 0.17, hy, dz + 0.13, { of: 'metal' });
    k.ball(0.05, 0xe8c16a, dx + 0.4, 1.15, dz + 0.17, { of: 'metal' });
    k.roll(0.21, 0.065, 0x35513f, dx, 1.62, dz + 0.17, { rx: Math.PI / 2 }, 0.9).ball(0.05, 0xc93a34, dx, 1.42, dz + 0.24);
    for (let i = 0; i < 5; i++) k.box(1.9, 0.1, 0.24, dim(0x8b6a54, 0.9 + r() * 0.2), dx, 0.06, d / 2 + 0.45 + i * 0.255, { snow: i > 2, of: 'wood' });
    const windows: Array<[number, number, number]> = [[w * 0.26, d / 2 + 0.24, 0], [-w * 0.26, -d / 2 - 0.24, Math.PI], [w * 0.26, -d / 2 - 0.24, Math.PI], [w / 2 + 0.24, 0, Math.PI / 2], [-w / 2 - 0.24, 0, -Math.PI / 2]];
    const c = Math.cos(TURN[face]);
    const s = Math.sin(TURN[face]);
    const trim = 0xe9dcc8;
    for (const [wx, wz, ry] of windows) {
      const nx = Math.sin(ry);
      const nz = Math.cos(ry);
      const put = (bw: number, bh: number, bd: number, color: number, u: number, py: number, out: number, o: PartOptions = {}) => k.box(bw, bh, bd, color, wx + nz * u + nx * out, py, wz - nx * u + nz * out, { ry, of: 'wood', ...o });
      put(1.2, 1.0, 0.06, 0x3a2a28, 0, 1.2, 0);
      (asleep ? asleep.panes.at(x, y, z, TURN[face]) : k).pane(1.12, 0.92, wx + nx * 0.045, 1.7, wz + nz * 0.045, ry);
      put(1.42, 0.13, 0.14, trim, 0, 2.17, 0.04);
      for (const e of [-0.65, 0.65]) put(0.13, 1.02, 0.12, trim, e, 1.18, 0.04);
      put(0.055, 0.92, 0.05, trim, 0, 1.24, 0.07);
      put(1.12, 0.05, 0.05, trim, 0, 1.68, 0.07);
      put(1.5, 0.1, 0.24, trim, 0, 1.12, 0.08);
      k.soft([[wx - nz * 0.7 + nx * 0.1, 1.25, wz + nx * 0.7 + nz * 0.1, 0.03, 0.02], [wx - nz * 0.35 + nx * 0.1, 1.27, wz + nx * 0.35 + nz * 0.1, 0.12, 0.09], [wx + nz * 0.3 + nx * 0.1, 1.26, wz - nx * 0.3 + nz * 0.1, 0.13, 0.075], [wx + nz * 0.72 + nx * 0.1, 1.25, wz - nx * 0.72 + nz * 0.1, 0.03, 0.02]], SNOW, { of: 'snow', sides: 8 });
      const halo = halos.add(x + wx * c + wz * s, y + 1.7, z - wx * s + wz * c, 2.7);
      asleep?.halos.push(halo);
    }
    // River-stone chimney
    const cx = w * 0.28;
    const cz = -d * 0.12;
    k.box(0.72, 2.0, 0.72, 0x6b6470, cx, 3.5, cz, { of: 'rock' });
    for (let i = 0; i < 22; i++) {
      const a = (i % 4) * (Math.PI / 2);
      k.stone(0.17 + r() * 0.09, [0x8a8390, 0x746b74, 0x9b9088][i % 3], cx + Math.sin(a) * 0.35 + Math.cos(a) * (r() - 0.5) * 0.5, 4.0 + (Math.floor(i / 4) / 5) * 1.4 + r() * 0.1, cz + Math.cos(a) * 0.35 + Math.sin(a) * (r() - 0.5) * 0.5, i + x, { snow: false }, 1);
    }
    k.box(0.98, 0.16, 0.98, 0x77707f, cx, 5.45, cz, { of: 'rock' }).cyl(0.17, 0.17, 0.35, 0x3a3440, cx, 5.55, cz, { of: 'metal' }).roll(0.33, 0.15, SNOW, cx, 5.64, cz, { of: 'snow' }, 0.3);
    plumes.push({ x: x + cx * c + cz * s, y: y + 5.95, z: z - cx * s + cz * c, wide: 0.3 });
    // Split wood stacked under the eaves
    const stack = Math.floor(w * 1.1);
    for (let row = 0; row < 4; row++) for (let i = 0; i < stack; i++) {
      if (row === 3 && r() < 0.4) continue;
      k.cyl(0.105 + r() * 0.02, 0.105 + r() * 0.02, 0.44, i % 3 ? 0xd9b98a : 0xb98d5e, -w * 0.42 + i * 0.235 + (row % 2) * 0.11, -0.08 + row * 0.2, -d / 2 - 0.64 + r() * 0.06, { rx: Math.PI / 2, of: 'wood' }, 6);
    }
    k.soft([[-w * 0.46, 0.93, -d / 2 - 0.62, 0.1, 0.05], [-w * 0.3, 0.99, -d / 2 - 0.62, 0.25, 0.12], [-w * 0.42 + stack * 0.16, 0.98, -d / 2 - 0.62, 0.25, 0.12], [-w * 0.42 + stack * 0.235, 0.9, -d / 2 - 0.62, 0.1, 0.05]], SNOW, { of: 'snow', sides: 10 });
    // Icicles along the eaves, in ragged clusters
    for (const f of [-1, 1]) for (let i = 0; i < w * 4; i++) {
      if (Math.sin(i * 0.8 + x) < -0.1) continue;
      const long = 0.12 + r() ** 2 * 0.75;
      k.cone(0.02 + long * 0.045, long, 0xd6eefa, -w / 2 - 0.45 + i * 0.26 + r() * 0.1, 2.82 - long, f * (d / 2 + 0.88), { rx: Math.PI, finish: 'ice' }, 5);
    }
    const flip = face === 'e' || face === 'w';
    wall(x, z, (flip ? d : w) + 0.5, (flip ? w : d) + 0.5, 4.6);
  };

  const lampPost = (k: Kit, x: number, z: number, cane = false) => {
    const y = g(x, z);
    k.at(x, y, z);
    if (cane) {
      // North Pole's street lights really are striped like candy canes.
      k.soft([[0, -0.1, 0, 0.13, 0.13], [0, 2.0, 0, 0.13, 0.13], [0, 3.9, 0, 0.13, 0.13], [0.12, 4.45, 0, 0.13, 0.13], [0.55, 4.75, 0, 0.13, 0.13], [0.98, 4.5, 0, 0.13, 0.13], [1.1, 4.1, 0, 0.12, 0.12]], (t, up, side) => (((t * 11 + Math.atan2(up, side) / (Math.PI * 2)) % 1 + 1) % 1 < 0.5 ? 0xd5382f : 0xf7f3f0), { of: 'paint', ref: 'z', sides: 14, steps: 22 });
      k.ball(0.2, 0xffd9a0, 1.1, 3.85, 0, { finish: 'glow' });
      halos.add(x + 1.1, y + 3.85, z, 4.6);
    } else {
      k.cyl(0.13, 0.22, 0.45, 0x3a3348, 0, 0, 0, { of: 'metal' }).cyl(0.055, 0.075, 3.25, 0x3a3348, 0, 0.3, 0, { of: 'metal' }).cyl(0.11, 0.11, 0.07, 0x3a3348, 0, 0.62, 0, { of: 'metal' }).cyl(0.17, 0.07, 0.12, 0x3a3348, 0, 3.42, 0, { of: 'metal' }).ball(0.42, SNOW, 0, 0.0, 0, { sy: 0.4 });
      k.cyl(0.17, 0.12, 0.42, 0xffd08a, 0, 3.55, 0, { finish: 'glow' }).cone(0.31, 0.22, 0x3a3348, 0, 3.97, 0, { of: 'metal' }).ball(0.24, SNOW, 0, 4.12, 0, { sy: 0.5 });
      for (let i = 0; i < 6; i++) k.bar(Math.cos(i * 1.047) * 0.13, 3.54, Math.sin(i * 1.047) * 0.13, Math.cos(i * 1.047) * 0.19, 3.98, Math.sin(i * 1.047) * 0.19, 0.014, 0x3a3348, { of: 'metal' });
      halos.add(x, y + 3.75, z, 5);
    }
    col.addPost({ x, z, r: 0.2, minY: y, maxY: y + 4 });
  };

  const bulbs = (k: Kit, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    const colors = [0xff7a62, 0xffcf6a, 0x7fe0c0, 0x86b8ff];
    k.at(0, 0, 0);
    const n = Math.max(4, Math.round(Math.hypot(bx - ax, bz - az) / 0.95));
    const on = (t: number) => [ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * 0.9, az + (bz - az) * t] as const;
    k.soft(Array.from({ length: 9 }, (_, i) => [...on(i / 8), 0.013, 0.013] as const), 0x2c2a33, { of: 'paint', sides: 4, steps: 2 });
    for (let i = 1; i < n; i++) {
      const [px, py, pz] = on(i / n);
      k.cyl(0.026, 0.026, 0.07, 0x2c2a33, px, py - 0.06, pz, { of: 'paint' }, 6);
      k.soft([[px, py - 0.05, pz, 0.024, 0.024], [px, py - 0.1, pz, 0.05, 0.05], [px, py - 0.155, pz, 0.045, 0.045], [px, py - 0.2, pz, 0.006, 0.006]], colors[i % 4], { finish: 'glow', ref: 'z', sides: 8, steps: 2 });
    }
  };

  const fireBarrel = (k: Kit, x: number, z: number) => {
    const y = g(x, z);
    k.at(x, y, z).cyl(0.4, 0.4, 0.95, 0x6b4a42, 0, 0, 0, { of: 'tin' }, 24);
    for (const ry of [0.02, 0.32, 0.62, 0.9]) k.cyl(0.42, 0.42, 0.04, 0x5a3a32, 0, ry, 0, { of: 'tin' }, 24);
    k.cyl(0.37, 0.37, 0.03, 0xff7a2a, 0, 0.93, 0, { finish: 'glow' }, 18);
    for (let i = 0; i < 9; i++) k.box(0.05, 0.1, 0.03, 0xff8a34, Math.sin(i * 0.698) * 0.4, 0.14, Math.cos(i * 0.698) * 0.4, { ry: i * 0.698, finish: 'glow' });
    for (let i = 0; i < 4; i++) k.bar(Math.cos(i * 1.9) * 0.3, 0.85, Math.sin(i * 1.9) * 0.3, Math.cos(i * 1.9 + 2.7) * 0.22, 1.2, Math.sin(i * 1.9 + 2.7) * 0.22, 0.055, 0x3a2a26, { of: 'wood' });
    flames.push({ x, y: y + 0.88, z, size: 1.25 });
    halos.add(x, y + 1.3, z, 6.5, 0xff9a4a);
    col.addPost({ x, z, r: 0.42, minY: y, maxY: y + 1 });
    fires.push({ x, y: y + 1.3, z });
  };

  const heartShape = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.55);
    s.bezierCurveTo(-0.95, 0.1, -0.62, 0.85, 0, 0.36);
    s.bezierCurveTo(0.62, 0.85, 0.95, 0.1, 0, -0.55);
    return s;
  })();

  const heartLantern = (x: number, z: number, scale = 1): HeartLantern => {
    const y = g(x, z);
    const k = new Kit().at(x, y, z, 0, scale);
    k.cyl(0.85, 1.0, 0.45, 0x7b7487, 0, 0, 0, { of: 'rock', snow: true }, 20).cyl(0.55, 0.72, 0.5, 0x6d6677, 0, 0.45, 0, { of: 'rock', snow: true }, 20);
    for (let i = 0; i < 13; i++) k.stone(0.27 + (i % 3) * 0.05, i % 2 ? 0x857d8c : 0x6d6673, Math.cos(i * 0.483) * 0.92, 0.14 + (i % 2) * 0.08, Math.sin(i * 0.483) * 0.92, i + x, {}, 2);
    k.cyl(0.16, 0.2, 0.9, LOG_DARK, 0, 0.95);
    k.of('metal').cyl(0.62, 0.42, 0.14, 0xc79a4b, 0, 1.8, 0, undefined, 6).cone(0.78, 0.5, 0xc79a4b, 0, 3.2, 0, undefined, 6).cyl(0.66, 0.66, 0.08, 0xc79a4b, 0, 3.17, 0, undefined, 6).cyl(0.05, 0.08, 0.3, 0xc79a4b, 0, 3.62, 0).ball(0.1, 0xc79a4b, 0, 3.94, 0).of().ball(0.56, SNOW, 0, 3.4, 0, { sy: 0.62 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.bar(Math.cos(a) * 0.55, 1.9, Math.sin(a) * 0.55, Math.cos(a) * 0.62, 3.22, Math.sin(a) * 0.62, 0.035, 0xc79a4b, { of: 'metal' });
    }
    finish(k);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8fa4c4, roughness: 0.22, emissive: 0x0a1428 });
    const heart = new THREE.Mesh(new THREE.ExtrudeGeometry(heartShape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.13, bevelSegments: 5, curveSegments: 18 }).translate(0, 0, -0.1), mat);
    heart.position.set(x, y + 2.5 * scale, z);
    heart.scale.setScalar(0.72 * scale);
    group.add(heart);
    const halo = halos.add(x, y + 2.5 * scale, z, 0, 0xffa34d);
    col.addPost({ x, z, r: 1.0 * scale, minY: y, maxY: y + 3.4 * scale });
    heart.onBeforeRender = () => { heart.rotation.y = performance.now() * 0.0007; };
    return {
      x, y: y + 2.5 * scale, z,
      set(lit) {
        mat.color.set(lit ? 0xff9a3c : 0x8fa4c4);
        mat.emissive.set(lit ? 0xff7d1e : 0x0a1428);
        mat.emissiveIntensity = lit ? 2.1 : 1;
        halos.set(halo, lit ? 11 * scale : 0);
      },
    };
  };

  return { group, fires, flames, plumes, finish, wall, sign, cabin, lampPost, bulbs, fireBarrel, heartLantern };
}

export function buildLandmarks(col: Collision, halos: Halos): Landmarks {
  const { group, fires, flames, plumes, finish, wall, sign, cabin, lampPost, bulbs, fireBarrel, heartLantern } = makeSite(col, halos);
  const g = heightAt;

  // --- Golden Heart Plaza ------------------------------------------------------------------
  {
    const k = new Kit();
    const { x, z, h: y } = PLACES.plaza;
    k.at(x, y, z - 6);
    k.cyl(2.7, 2.8, 0.5, 0x8d8598, 0, 0, 0, { snow: true, of: 'rock' }, 8).cyl(1.7, 1.8, 0.5, 0x7b7487, 0, 0.5, 0, { snow: true, of: 'rock' }, 8);
    for (const cx of [-0.86, 0.86]) for (const cz of [-0.86, 0.86]) for (let i = 0; i < 9; i++) k.box(0.36, 0.42, 0.36, i % 2 ? 0xcdbfb0 : 0xb9a999, cx, 1.05 + i * 0.57, cz, { of: 'rock', ry: 0 });
    for (let i = 0; i < 4; i++) k.prism([[-0.42, 0], [0.42, 0], [0.42, 1.2], [0.25, 1.55], [0, 1.68], [-0.25, 1.55], [-0.42, 1.2]], 0.06, 0x3a2a30, Math.sin(i * 1.571) * 0.86, 3.4, Math.cos(i * 1.571) * 0.86, { ry: i * 1.571 + 1.571 }).pane(0.6, 1.1, Math.sin(i * 1.571) * 0.9, 4.02, Math.cos(i * 1.571) * 0.9, i * 1.571);
    k.box(1.7, 5.2, 1.7, 0xa9654f, 0, 1).box(2.1, 0.3, 2.1, 0xd9cbbd, 0, 6.2, 0, { snow: true });
    k.box(1.95, 1.9, 1.95, 0xb87059, 0, 6.5).box(2.4, 0.25, 2.4, 0xd9cbbd, 0, 8.4, 0, { snow: true }).cone(1.75, 1.9, 0x3f6b63, 0, 8.65, 0, { ry: Math.PI / 4, flat: true, snow: true }, 4).cone(1.52, 1.55, SNOW, 0, 9.1, 0, { ry: Math.PI / 4 }, 24).cyl(0.04, 0.06, 0.9, 0xe8c16a, 0, 10.4, 0, { of: 'metal' }).ball(0.13, 0xe8c16a, 0, 10.75, 0, { of: 'metal' });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const o = { ry: a };
      const face = clockFace();
      face.position.set(x + Math.sin(a) * 1.0, y + 7.45, z - 6 + Math.cos(a) * 1.0);
      face.rotation.y = a;
      group.add(face);
      k.roll(0.76, 0.06, 0xc79a4b, Math.sin(a) * 1.0, 7.45, Math.cos(a) * 1.0, { rx: Math.PI / 2, of: 'metal', ry: 0, ...(i % 2 ? { rx: 0, rz: Math.PI / 2 } : {}) }, 0);
      void o;
    }
    halos.add(x, y + 7.45, z - 6, 9);
    col.addPost({ x, z: z - 6, r: 2.1, minY: y, maxY: y + 9 });
    sign('Golden Heart Plaza', 'Fairbanks, Alaska', 3.6, 1.2, x, y + 2.1, z - 6 + 2.0, 0);
    k.at(x, y, z - 6).box(3.8, 1.4, 0.12, LOG_DARK, 0, 1.4, 1.92).box(0.16, 1.5, 0.16, LOG_DARK, -1.6, 0, 1.9).box(0.16, 1.5, 0.16, LOG_DARK, 1.6, 0, 1.9);

    const posts: Array<[number, number]> = [[-10, 40], [-12, 54], [10, 57], [-4, 67], [9, 39]];
    posts.forEach(([px, pz]) => lampPost(k, px, pz));
    posts.forEach(([px, pz], i) => {
      const [qx, qz] = posts[(i + 1) % posts.length];
      if (i !== 3) bulbs(k, px, g(px, pz) + 3.6, pz, qx, g(qx, qz) + 3.6, qz);
    });
    cabin(k, -19, 60, 'e', 7, 5.5, 0x7d5140, 0x3f5f62);
    cabin(k, 20, 61, 'w', 6.5, 5, 0x9b5a45, 0x5a3b46);
    cabin(k, 4, 74, 'n', 8, 5.5, 0x8a6a4a, 0x47506e);
    sign('Chena Mercantile', 'Mukluks · Mail · Mustache wax', 3.4, 0.9, -15.95, y + 3.0, 60, Math.PI / 2, '#5b2d35');
    sign('Two Rivers Cocoa', '', 3, 0.75, 17.1, y + 3.0, 61, -Math.PI / 2, '#2c4a5e');
    fireBarrel(k, -6, 53);

    // A pickup on an extension cord. At -40 an engine only starts if it has slept plugged in.
    k.at(-17, y, 45, 0.5);
    k.box(1.9, 0.65, 4.4, 0x44779a, 0, 0.55, 0, { snow: true }).box(1.75, 0.75, 1.6, 0x44779a, 0, 1.2, 0.35, { snow: true }).box(1.5, 0.5, 1.64, 0x223047, 0, 1.3, 0.35);
    for (const [wx, wz] of [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]]) k.box(0.28, 0.72, 0.72, 0x25222c, wx, 0, wz); // Yes: square tires.
    k.box(0.5, 0.18, 0.06, 0xfff0c8, -0.6, 0.85, 2.21).box(0.5, 0.18, 0.06, 0xfff0c8, 0.6, 0.85, 2.21);
    k.bar(0, 0.7, 2.2, 0.6, 0.05, 3.2, 0.035, 0xe88534).bar(0.6, 0.05, 3.2, 1.6, 0.05, 3.6, 0.035, 0xe88534).box(0.14, 1.1, 0.14, 0x6b5a50, 1.6, 0, 3.6).box(0.3, 0.3, 0.2, 0xd8d2cc, 1.6, 0.9, 3.6);
    col.addPost({ x: -17, z: 45, r: 1.9, minY: y, maxY: y + 1.8 });

    // The antler arch by the river, at the head of the footbridge.
    k.at(BRIDGE.x, g(BRIDGE.x, 45), 45.5);
    const antlers = rng(7);
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI;
      const ax = -Math.cos(a) * 3.9;
      const ay = Math.sin(a) * 4.6;
      for (let j = 0; j < 6; j++) {
        const ta = a + (antlers() - 0.5) * 2.6;
        const len = 0.65 + antlers() * 0.75;
        const oz = (antlers() - 0.5) * 0.5;
        const zz = (antlers() - 0.5) * 1.3;
        const bend = (antlers() - 0.5) * 1.4;
        const at = (t: number, b = 0): readonly [number, number, number] => [ax - Math.cos(ta + (bend + b) * t) * len * t, ay + Math.sin(ta + (bend + b) * t) * len * t, oz + zz * t];
        const tone = [0xd9c8ae, 0xb59c7f, 0xc9b596][j % 3];
        k.soft([[...at(-0.3), 0.055, 0.055], [...at(0.2), 0.058, 0.058], [...at(0.6), 0.045, 0.045], [...at(1), 0.008, 0.008]], tone, { of: 'wood', sides: 6, steps: 2 });
        k.soft([[...at(0.35), 0.036, 0.036], [...at(0.62, 1.2), 0.028, 0.028], [...at(0.85, 1.6), 0.005, 0.005]], tone, { of: 'wood', sides: 5, steps: 2 });
      }
    }
    for (const s of [-3.9, 3.9]) col.addPost({ x: BRIDGE.x + s, z: 45.5, r: 0.6, minY: y, maxY: y + 4 });

    // Footbridge over the Chena
    const len = BRIDGE.maxZ - BRIDGE.minZ;
    const mid = (BRIDGE.maxZ + BRIDGE.minZ) / 2;
    k.at(BRIDGE.x, BRIDGE.top, mid);
    for (const s of [-1, 0, 1]) k.box(0.28, 0.32, len, 0x4a3a38, s * (BRIDGE.halfWidth - 0.3), -0.42, 0, { of: 'wood' });
    const planks = rng(41);
    for (let i = 0; i < len / 0.36; i++) k.box(BRIDGE.halfWidth * 2 + planks() * 0.14, 0.11, 0.33, dim(0x8b6a54, 0.8 + planks() * 0.35), 0, -0.115, -len / 2 + 0.18 + i * 0.36, { of: 'wood', ry: (planks() - 0.5) * 0.012 });
    // Packed snow down the middle, with the boards showing through at the sides
    k.soft(Array.from({ length: 40 }, (_, i) => [(planks() - 0.5) * 0.12, -0.02, -len / 2 - 0.3 + (i * (len + 0.6)) / 39, 1.28 + planks() * 0.2, 0.03] as const), SNOW, { of: 'snow', sides: 16, steps: 4 });
    // Snow swept to the edges by boots and paws
    for (const s of [-1, 1]) k.soft(Array.from({ length: 13 }, (_, i) => [s * (BRIDGE.halfWidth - 0.32 - planks() * 0.12), -0.01, -len / 2 + (i * len) / 12, 0.26 + planks() * 0.16, 0.09 + planks() * 0.05] as const), SNOW, { of: 'snow', sides: 10 });
    for (const s of [-1, 1]) {
      const rx = s * (BRIDGE.halfWidth - 0.05);
      k.box(0.1, 0.1, len, 0x3f6b63, rx, 1.0, 0, { of: 'metal' }).box(0.08, 0.08, len, 0x3f6b63, rx, 0.5, 0, { of: 'metal' }).cyl(0.075, 0.075, len, SNOW, rx, 1.12 - len / 2, 0, { rx: Math.PI / 2 }, 8);
      for (let i = 0; i <= 14; i++) {
        const pz = -len / 2 + (i * len) / 14;
        k.box(0.13, 1.1, 0.13, 0x3f6b63, rx, 0, pz);
        if (i % 2) k.ball(0.1, 0xffd08a, rx, 1.28, pz, { finish: 'glow' }, 2);
        else k.ball(0.12, SNOW, rx, 1.13, pz, { sy: 0.7 });
        if (i % 4 === 1) halos.add(BRIDGE.x + rx, BRIDGE.top + 1.25, mid + pz, 2.6);
      }
      col.addBox({ minX: BRIDGE.x + rx - 0.1, maxX: BRIDGE.x + rx + 0.1, minZ: BRIDGE.minZ, maxZ: BRIDGE.maxZ, minY: BRIDGE.top - 0.4, maxY: BRIDGE.top + 1.1, seeThrough: true });
    }
    col.addBox({ minX: BRIDGE.x - 3, maxX: BRIDGE.x + 3, minZ: BRIDGE.minZ, maxZ: BRIDGE.maxZ, minY: BRIDGE.top - 0.42, maxY: BRIDGE.top, seeThrough: true });
    for (const pz of [riverZ(16) - 9, riverZ(16) + 9]) {
      // Cast concrete, a little wider at the foot, with drift and broken ice heaped round it
      k.at(BRIDGE.x, 0, pz).box(4.4, 3.4, 0.9, 0x9a979c, 0, -1.6, 0).box(4.7, 0.34, 1.16, 0x918e94, 0, 1.46, 0).box(4.8, 1.2, 1.3, 0x8b888e, 0, heightAt(BRIDGE.x, pz) - 0.85, 0);
      k.bank(4.8, 1.3, 0.42, 0.95, 0, heightAt(BRIDGE.x, pz) + 0.02, 0);
      wall(BRIDGE.x, pz, 4.4, 0.9, 3, -1.2, true);
    }
    finish(k);
  }

  // --- Creamer's Field ---------------------------------------------------------------------
  const perches: Spot[] = [];
  {
    const k = new Kit();
    const { x, z, h: y } = PLACES.creamers;
    const bx = x - 6;
    const bz = z - 14;
    k.at(bx, y, bz);
    k.box(18, 5, 10, 0xece6df, 0, 0, 0, { of: 'wood' }).box(18.3, 0.35, 10.3, 0x3d6a5c, 0, 4.85).box(18.2, 0.5, 10.2, 0x6d6677, 0, 0, 0, { of: 'rock' });
    // Board and batten
    for (let i = 0; i <= 36; i++) for (const e of [-1, 1]) k.box(0.07, 4.4, 0.05, 0xdcd5cd, -9 + i * 0.5, 0.5, e * 5.02, { of: 'wood' });
    for (let i = 0; i <= 20; i++) for (const e of [-1, 1]) k.box(0.05, 4.4, 0.07, 0xdcd5cd, e * 9.02, 0.5, -5 + i * 0.5, { of: 'wood' });
    // Gambrel roof: steep skirts, shallow cap, and a season of snow holding on
    const gambrel = (out: number, lift: number) => [[-5 - out, 5 + lift * 0.3], [-3.35 - out * 0.7, 7.75 + lift], [0, 9.55 + lift * 1.15], [3.35 + out * 0.7, 7.75 + lift], [5 + out, 5 + lift * 0.3]] as const;
    k.prism(gambrel(0, 0), 18, 0xece6df, 0, 0, 0, { of: 'wood' });
    k.prism([...gambrel(0.55, 0.12), [4.9, 4.95], [3.2, 7.65], [0, 9.4], [-3.2, 7.65], [-4.9, 4.95]], 19, 0x3d6a5c, 0, 0, 0, { of: 'wood' });
    const cap = new THREE.CatmullRomCurve3([[-5.45, 5.35], [-5.4, 5.75], [-4.4, 7.5], [-3.6, 8.3], [-1.8, 9.35], [0, 10.0], [1.8, 9.35], [3.6, 8.3], [4.4, 7.5], [5.4, 5.75], [5.45, 5.35]].map(([a, b]) => new THREE.Vector3(a, b, 0)), false, 'centripetal').getPoints(40).map((p) => [p.x, p.y] as const);
    k.prism([...cap, [3.6, 7.8], [0, 9.6], [-3.6, 7.8]], 18.8, SNOW, 0, 0, 0, {}, 0.22);
    k.bank(18.2, 10.2, 0.75, 1.5);
    // Hayloft door under the peak at each end
    for (const e of [-1, 1]) k.box(0.1, 1.7, 1.7, 0x3d6a5c, e * 9.05, 6.2, 0, { of: 'wood' }).box(0.12, 1.45, 1.45, 0xd8d2cc, e * 9.06, 6.32, 0, { of: 'wood' });
    k.box(3.4, 3.7, 0.15, 0x3d6a5c, 0, 0, 5.05).box(3.0, 3.3, 0.2, 0xd8d2cc, 0, 0.1, 5.05).bar(-1.4, 0.2, 5.2, 1.4, 3.3, 5.2, 0.09, 0x3d6a5c).bar(1.4, 0.2, 5.2, -1.4, 3.3, 5.2, 0.09, 0x3d6a5c);
    for (const wx of [-7, -4.4, 4.4, 7]) {
      k.box(1.5, 1.4, 0.12, 0x3d6a5c, wx, 1.9, 5.05).pane(1.2, 1.1, wx, 2.6, 5.125).box(0.06, 1.1, 0.05, 0x3d6a5c, wx, 2.05, 5.13).box(1.2, 0.06, 0.05, 0x3d6a5c, wx, 2.58, 5.13).box(1.66, 0.12, 0.3, SNOW, wx, 1.86, 5.12);
      halos.add(bx + wx, y + 2.6, bz + 5.4, 4);
    }
    for (const cx of [-5, 0, 5]) {
      k.box(1.0, 1.4, 1.0, 0xece6df, cx, 9.4, 0, { of: 'wood' }).cone(0.95, 0.8, 0x3d6a5c, cx, 10.8, 0, { ry: Math.PI / 4, flat: true }, 4).ball(0.62, SNOW, cx, 11.05, 0, { sy: 0.6 });
      for (let i = 0; i < 4; i++) for (const e of [-1, 1]) k.box(0.7, 0.06, 0.05, 0x9c948f, cx, 9.98 + i * 0.17, e * 0.51, { rx: 0.4 });
    }
    wall(bx, bz, 18.4, 10.4, 9);
    k.at(x + 9, y, z - 16).cyl(2.1, 2.1, 9, 0xd9d2cc, 0, 0, 0, { of: 'rock' }, 32).ball(2.13, 0x3d6a5c, 0, 9, 0, { sy: 0.6, of: 'metal' }, 2).ball(2.0, SNOW, 0, 9.28, 0, { sy: 0.6 }, 2);
    for (let i = 1; i < 11; i++) k.cyl(2.13, 2.13, 0.05, 0x77707f, 0, i * 0.82, 0, { of: 'metal' }, 32);
    k.bank(4.2, 4.2, 0.6, 1.1);
    col.addPost({ x: x + 9, z: z - 16, r: 2.1, minY: y, maxY: y + 10 });
    sign('Creamer’s Dairy', 'Migratory waterfowl welcome', 4.4, 0.95, bx, y + 4.32, bz + 5.17, 0, '#f0eae2', '#2d5b4b');

    const field = rng(33);
    for (let i = 0; i < 9; i++) {
      const hx = x - 24 + field() * 48;
      const hz = z + 2 + field() * 24;
      if (Math.hypot(hx - x, hz - (z + 16)) < 8) continue;
      const hy = g(hx, hz);
      k.at(hx, hy, hz, field() * 3).cyl(0.95, 0.95, 1.5, 0xc9a564, 0, 0.15, 0, { rz: Math.PI / 2, of: 'fur' }, 26);
      for (let q = 1; q < 6; q++) k.roll(0.95 * (q / 6), 0.045, q % 2 ? 0xa8874c : 0xd9b877, 0.75, 0.9, 0, { rz: Math.PI / 2 }, 0.8).roll(0.95 * (q / 6), 0.045, q % 2 ? 0xa8874c : 0xd9b877, -0.75, 0.9, 0, { rz: Math.PI / 2 }, 0.8);
      k.soft([[-0.8, 1.72, 0, 0.3, 0.08], [-0.55, 1.8, 0, 0.62, 0.2], [0.5, 1.8, 0, 0.6, 0.2], [0.8, 1.72, 0, 0.3, 0.08]], SNOW, { of: 'snow' }).bank(1.6, 1.7, 0.4, 0.6);
      col.addPost({ x: hx, z: hz, r: 1.05, minY: hy, maxY: hy + 1.9 });
      perches.push({ x: hx, y: hy + 2.0, z: hz });
    }
    for (let i = 0; i < 26; i++) {
      const fx = x - 32 + i * 2.5;
      const fz = z + 31 - Math.abs(i - 13) * 0.6;
      if (Math.abs(fx - x) < 5) continue;
      const fy = g(fx, fz);
      k.at(fx, fy, fz).cyl(0.11, 0.13, 1.5, LOG_DARK, 0, -0.1, 0, { of: 'wood' }, 9).ball(0.15, SNOW, 0, 1.42, 0, { sy: 0.6 });
      if (i < 25 && Math.abs(fx + 2.5 - x) >= 5) {
        const nz = z + 31 - Math.abs(i - 12) * 0.6;
        k.at(0, 0, 0).bar(fx, fy + 1.1, fz, fx + 2.5, g(fx + 2.5, nz) + 1.1, nz, 0.07, LOG).bar(fx, fy + 0.6, fz, fx + 2.5, g(fx + 2.5, nz) + 0.6, nz, 0.07, LOG);
      }
      if (i % 5 === 1) perches.push({ x: fx, y: fy + 1.45, z: fz });
    }
    perches.push({ x: bx - 4, y: y + 9.0, z: bz + 2.6 }, { x: bx + 6, y: y + 9.0, z: bz + 2.6 });

    // Plywood cranes stand in until the real ones fly back in April.
    for (const [cx, cz, r] of [[x + 14, z + 4, 0.4], [x + 17, z + 7, -0.5], [x - 20, z + 12, 1.2]]) {
      k.at(cx, g(cx, cz), cz, r);
      k.bar(-0.1, 0, 0, -0.1, 1.2, 0, 0.035, 0x4a3f4a).bar(0.15, 0, 0, 0.15, 1.2, 0, 0.035, 0x4a3f4a).box(1.2, 0.6, 0.1, 0xa8a2ad, 0, 1.15).bar(0.5, 1.6, 0, 0.85, 2.5, 0, 0.06, 0xa8a2ad).box(0.34, 0.2, 0.1, 0xc4473a, 0.95, 2.45).bar(1.05, 2.53, 0, 1.6, 2.45, 0, 0.03, 0x3a3340);
    }
    fireBarrel(k, x + 7, z + 13);
    finish(k);
  }

  // --- Ice Park ----------------------------------------------------------------------------
  const chimes: Chime[] = [];
  {
    const k = new Kit();
    const { x, z, h: y } = PLACES.icepark;
    const ice = { finish: 'ice' } as const;
    const blue = 0xbfeaf8;
    // Gate of stacked river ice
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) k.at(x + 24, y, z + 2).box(1.3, 0.97, 1.3, i % 2 ? 0xa5dcf2 : blue, 0, i * 1.0, s * 3.4, { ...ice, ry: Math.sin(i * 2.1 + s) * 0.04 }).box(1.34, 0.03, 1.34, 0xeef8ff, 0, i + 0.97, s * 3.4);
      col.addPost({ x: x + 24, z: z + 2 + s * 3.4, r: 0.8, minY: y, maxY: y + 5 });
      halos.add(x + 24, y + 1, z + 2 + s * 3.4, 6, 0x4fc4ff);
    }
    k.box(1.3, 1.1, 8.4, blue, 0, 5, 0, ice);
    // Leaping grayling
    k.at(x - 14, y, z - 14, 0.6).box(4, 0.8, 2.4, 0xa5dcf2, 0, 0, 0, ice);
    k.soft(Array.from({ length: 9 }, (_, i) => {
      const a = 0.35 + (i / 8) * 2.2;
      const wd = 0.22 + Math.sin(((i + 0.4) / 8.6) * Math.PI) ** 0.8 * 0.78;
      return [-Math.cos(a) * 2.6, 0.8 + Math.sin(a) * 3, 0, wd * 0.5, wd] as const;
    }), blue, { finish: 'ice', sides: 18, steps: 4, ref: 'z' });
    // The sail of a dorsal fin that makes a grayling a grayling
    for (let i = 0; i < 9; i++) k.soft([[-0.9 + i * 0.2, 3.9, 0, 0.09, 0.05], [-1.0 + i * 0.24, 4.7 + Math.sin(i * 0.4) * 0.35, 0, 0.07, 0.03], [-1.05 + i * 0.27, 5.2 + Math.sin(i * 0.4) * 0.55, 0, 0.01, 0.01]], i % 2 ? 0xd8f4fb : 0xa5dcf2, { finish: 'ice', sides: 6, steps: 2 });
    k.cone(1.0, 1.4, blue, 2.4, 1.7, 0, { ...ice, rz: 0.4, sz: 0.25 }, 4).cone(0.8, 1.5, 0xd8f4fb, 0, 4.4, 0, { ...ice, rz: -0.3, sz: 0.2 }, 4);
    col.addPost({ x: x - 14, z: z - 14, r: 2, minY: y, maxY: y + 4 });
    halos.add(x - 14, y + 1.4, z - 14, 9, 0xff7fb0);
    // Sternwheeler, after the boats that still work the Chena each summer
    k.at(x - 17, y, z + 8, -0.5).box(8, 1.2, 2.8, blue, 0, 0, 0, ice).box(6.4, 1.1, 2.4, 0xd8f4fb, -0.3, 1.2, 0, ice).box(4.4, 0.95, 2.0, blue, -0.4, 2.3, 0, ice).box(1.3, 0.9, 1.3, 0xd8f4fb, 0.8, 3.25, 0, ice).cyl(0.2, 0.2, 2.3, blue, 1.9, 2.3, 0.6, ice).cyl(0.2, 0.2, 2.3, blue, 1.9, 2.3, -0.6, ice).cyl(0.3, 0.3, 2.5, 0xa5dcf2, -4.7, 0.15, 0, { ...ice, rx: Math.PI / 2 }, 14);
    for (let i = 0; i < 10; i++) k.box(0.12, 1.4, 2.3, i % 2 ? 0xa5dcf2 : 0xd8f4fb, -4.7 - Math.sin(i * 0.628) * 0.75, 1.4 + Math.cos(i * 0.628) * 0.75 - 0.7, 0, { ...ice, rz: i * 0.628 });
    for (let i = 0; i < 9; i++) for (const e of [-1, 1]) k.box(0.09, 0.6, 0.09, 0xeef8ff, -3.4 + i * 0.78, 1.2, e * 1.3, ice).box(0.42, 0.5, 0.04, 0xeef8ff, -3.0 + i * 0.62, 1.5, e * 1.21, ice);
    col.addPost({ x: x - 17, z: z + 8, r: 3, minY: y, maxY: y + 4 });
    halos.add(x - 17, y + 1.5, z + 8, 11, 0x66e0b8);
    // Spire garden
    const r = rng(12);
    for (let i = 0; i < 11; i++) {
      const a = -2.5 + i * 0.2;
      const px = x + Math.cos(a) * 19;
      const pz = z + Math.sin(a) * 19;
      const h = 2 + r() * 3.4;
      k.at(px, y, pz).cone(0.62, h, i % 2 ? blue : 0xc9b8f0, 0, 0, 0, { ...ice, ry: r() * 3, flat: true }, 5);
      for (let q = 0; q < 4; q++) k.cone(0.3, h * (0.35 + r() * 0.3), i % 2 ? 0xd8f4fb : blue, Math.cos(q * 1.7) * 0.45, 0, Math.sin(q * 1.7) * 0.45, { ...ice, ry: r() * 3, rx: Math.sin(q * 1.7) * 0.2, rz: -Math.cos(q * 1.7) * 0.2, flat: true }, 5);
      col.addPost({ x: px, z: pz, r: 0.6, minY: y, maxY: y + h });
      if (i % 2) halos.add(px, y + 0.8, pz, 4, 0x8c8cff);
    }
    cabin(k, x + 6, z + 20, 'n', 6, 5, 0x7d5140, 0x47506e);
    fireBarrel(k, x + 13, z + 11);
    finish(k);
    sign('Ice Park', 'Please do not lick the art', 3.6, 1.1, x + 23.2, y + 6.8, z + 2, Math.PI / 2, '#2c4a5e');

    const tones = [0xff7a8a, 0xffd166, 0x5fe0b0, 0x78a8ff];
    tones.forEach((color, i) => {
      const cx = x - 4 + i * 3.2;
      const cz = z - 10 + Math.abs(i - 1.5) * 1.3;
      const cy = g(cx, cz);
      const h = 4.3 - i * 0.6;
      const mat = new THREE.MeshStandardMaterial({ color: 0xd8f2fb, roughness: 0.1, transparent: true, opacity: 0.82, emissive: color, emissiveIntensity: 0.3 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, h, 6).translate(0, h / 2, 0), mat);
      body.position.set(cx, cy, cz);
      group.add(body);
      const halo = halos.add(cx, cy + h * 0.55, cz, 3.2, color);
      col.addPost({ x: cx, z: cz, r: 0.62, minY: cy, maxY: cy + h });
      let glow = 0;
      chimes.push({
        x: cx, y: cy + 1.4, z: cz, color,
        ring: () => { glow = 1.25; },
        update: (dt) => {
          if (glow <= 0 && mat.emissiveIntensity === 0.3) return;
          glow = Math.max(0, glow - dt * 1.7);
          mat.emissiveIntensity = 0.3 + glow * 2.6;
          halos.set(halo, 3.2 + glow * 7);
          body.scale.set(1 + glow * 0.07, 1, 1 + glow * 0.07);
        },
      });
    });
  }

  // --- Fox: gold dredge and pipeline -------------------------------------------------------
  {
    const k = new Kit();
    const { h: y } = PLACES.dredge;
    const dx = 98;
    const dz = -181;
    const tin = 0x9a93a3;
    const rust = 0x9b5d49;
    k.at(dx, y, dz);
    k.box(30, 2.6, 11, 0x5d4a4a, 0, -0.4, 0, { snow: true }).box(23, 5.2, 9, tin, -1, 2.2, 0, { of: 'tin' }).box(23.2, 0.3, 9.2, rust, -1, 4.6, 0, { of: 'tin' }).bank(30.2, 11.2, 0.8, 1.6);
    k.gable(23.8, 1.9, 9.9, rust, -1, 7.35, 0, { of: 'tin' }).roofSnow(23.9, 1.9, 10, -1, 7.4, 0, 0.5, 2).box(13, 3.2, 6.4, tin, -3, 8.2, 0, { of: 'tin' }).gable(13.8, 1.7, 7.3, rust, -3, 11.35, 0, { of: 'tin' }).roofSnow(13.9, 1.7, 7.4, -3, 11.4, 0, 0.45, 4).box(4, 2.5, 4, rust, 1, 12, 0, { of: 'tin' }).gable(4.6, 1.2, 4.8, rust, 1, 14.45, 0, { of: 'tin' }).roofSnow(4.7, 1.2, 4.9, 1, 14.5, 0, 0.35, 6);
    for (let i = 0; i < 7; i++) {
      k.box(1.7, 1.5, 0.1, 0x4a3a3a, -10.4 + i * 3.1, 2.9, 4.5).pane(1.5, 1.3, -10.4 + i * 3.1, 3.65, 4.56);
      for (const q of [-0.375, 0, 0.375]) k.box(0.05, 1.3, 0.05, 0x4a3a3a, -10.4 + i * 3.1 + q, 3.0, 4.57);
      k.box(1.5, 0.05, 0.05, 0x4a3a3a, -10.4 + i * 3.1, 3.63, 4.57);
      if (i < 4) k.box(1.4, 1.2, 0.1, 0x4a3a3a, -7.4 + i * 2.8, 9.1, 3.2).pane(1.2, 1.0, -7.4 + i * 2.8, 9.7, 3.26).box(0.05, 1.0, 0.05, 0x4a3a3a, -7.4 + i * 2.8, 9.2, 3.27);
      if (i % 2 === 0) halos.add(dx - 10.4 + i * 3.1, y + 3.7, dz + 4.9, 5);
    }
    // Bow gantry and the endless chain of buckets
    k.bar(12, 2.4, 3.6, 16.5, 13, 0, 0.32, rust).bar(12, 2.4, -3.6, 16.5, 13, 0, 0.32, rust).bar(16.5, 13, 0, 3, 14, 0, 0.12, 0x4a3f4a);
    k.bar(9, 6, 0, 26, 0.6, 0, 0.75, 0x5d4a4a).bar(16.5, 13, 0, 23, 1.6, 0, 0.09, 0x4a3f4a);
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      k.soft([[9.5 + t * 16.5 - 0.1, 6.75 - t * 5.4, 0, 0.4, 0.3], [9.5 + t * 16.5, 7.1 - t * 5.4, 0, 0.62, 0.45], [9.5 + t * 16.5 + 0.14, 7.5 - t * 5.4, 0, 0.72, 0.56]], i % 2 ? rust : 0x7d5a4c, { of: 'tin', ref: 'z', sides: 12, snow: true }).ball(0.5, SNOW, 9.5 + t * 16.5 + 0.12, 7.44 - t * 5.4, 0, { sy: 0.3, sz: 1.25 });
    }
    // Stacker boom at the stern
    k.bar(-14, 5, 0, -29, 10, 0, 0.6, tin).bar(-12, 12, 0, -29, 10.5, 0, 0.09, 0x4a3f4a);
    wall(dx, dz, 30.5, 11.4, 12);
    wall(dx + 20, dz, 10, 2, 4);
    // Tailings: rounded cobble heaps the dredge left behind
    const r = rng(5);
    for (let i = 0; i < 7; i++) {
      const tx = 50 + i * 5.2;
      const tz = -186 + r() * 8;
      const s = 2 + r() * 1.6;
      k.at(tx, g(tx, tz), tz).stone(s, 0x8a8390, 0, -s * 0.25, 0, i + 3, { sy: 0.8 });
      for (let q = 0; q < 16; q++) { const qa = r() * 6.28; const qd = s * (0.75 + r() * 0.5); k.stone(0.16 + r() * 0.3, [0x9089a0, 0x7b7480, 0xa39a96][q % 3], Math.cos(qa) * qd, s * 0.12 + r() * 0.2, Math.sin(qa) * qd, q + i, {}, 1); }
      col.addPost({ x: tx, z: tz, r: s * 0.75, minY: 0, maxY: g(tx, tz) + s * 0.6 });
    }

    // Trans-Alaska Pipeline. It zigzags so the steel can shrink in the cold without snapping.
    const mid = PIPE_TOP - 0.75;
    const steel = 0xc8ccd6;
    const pipe = (ax: number, az: number, bx: number, bz: number) => {
      k.at(0, 0, 0);
      const len = Math.hypot(bx - ax, bz - az);
      const along = Math.abs(bx - ax) > Math.abs(bz - az);
      k.cyl(0.75, 0.75, len, steel, (ax + bx) / 2, mid - len / 2, (az + bz) / 2, along ? { rz: Math.PI / 2, of: 'metal' } : { rx: Math.PI / 2, of: 'metal' }, 28);
      k.box(along ? len : 0.62, 0.06, along ? 0.62 : len, SNOW, (ax + bx) / 2, PIPE_TOP - 0.05, (az + bz) / 2);
      for (let d = 1; d < len; d += 3) k.cyl(0.79, 0.79, 0.12, 0x9aa0b0, ax + ((bx - ax) * d) / len, mid - 0.06, az + ((bz - az) * d) / len, along ? { rz: Math.PI / 2, of: 'metal' } : { rx: Math.PI / 2, of: 'metal' }, 28);
      col.addBox({ minX: Math.min(ax, bx) - (along ? 0 : 0.7), maxX: Math.max(ax, bx) + (along ? 0 : 0.7), minZ: Math.min(az, bz) - 0.7, maxZ: Math.max(az, bz) + 0.7, minY: mid - 0.7, maxY: PIPE_TOP, seeThrough: true });
    };
    PIPE_RUNS.forEach(([x0, x1, z], i) => {
      pipe(x0, z, x1, z);
      const next = PIPE_RUNS[i + 1];
      if (next && next[0] === x1) pipe(x1, z, x1, next[2]);
      const legs = Math.max(2, Math.round((x1 - x0) / 7));
      for (let j = 0; j < legs; j++) {
        const px = x0 + 1.6 + ((x1 - x0 - 3.2) * j) / (legs - 1);
        k.at(px, 0, z).box(0.3, 0.3, 3.2, 0x8d93a5, 0, mid - 1.1);
        for (const s of [-1.45, 1.45]) {
          k.cyl(0.17, 0.17, PIPE_TOP + 0.3 - y, 0x8d93a5, 0, y, s);
          for (let f = 0; f < 4; f++) k.box(0.5, 0.05, 0.5, 0xb9bfcd, 0, PIPE_TOP + 0.3 + f * 0.17, s); // Heat pipes keep the permafrost frozen
          col.addPost({ x: px, z: z + s, r: 0.17, minY: y, maxY: PIPE_TOP + 0.3 });
        }
      }
    });
    // Broken ends where a maintenance section is out
    for (const [ex, ez] of [[90.4, -156], [93.6, -156], [119, -150], [123, -150]]) k.at(ex, mid, ez).box(0.14, 1.9, 1.9, 0xe88534, 0, -0.95);
    for (const [lx, lz] of LADDERS) {
      k.at(lx, 0, lz + 1);
      for (const s of [-0.32, 0.32]) k.box(0.09, PIPE_TOP + 0.5 - y, 0.09, 0xe88534, s, y, 0);
      for (let r = y + 0.35; r < PIPE_TOP; r += 0.42) k.box(0.64, 0.07, 0.07, 0xffb45c, 0, r, 0);
    }
    // Service stairs
    for (let i = 0; i < 8; i++) {
      const sx = 43.6 + i * 1.05;
      const top = y + (i + 1) * 0.435;
      k.at(sx, 0, -150).box(1.1, 0.12, 2, 0xb0763f, 0, top - 0.12, 0, { snow: true }).box(0.1, top - y, 0.1, LOG_DARK, 0, y - 0.1, 0.9).box(0.1, top - y, 0.1, LOG_DARK, 0, y - 0.1, -0.9);
      col.addBox({ minX: sx - 0.55, maxX: sx + 0.55, minZ: -151, maxZ: -149, minY: y - 1, maxY: top, seeThrough: true });
    }
    cabin(k, 78, -133, 'e', 6, 5, 0x8a5a3c, 0x5a3b46);
    fireBarrel(k, 92, -138);
    finish(k);
    sign('Gold Dredge', 'Fox, Alaska', 4.6, 1.5, dx - 3, y + 6.6, dz + 4.75, 0, '#7b4636');
  }

  // --- North Pole --------------------------------------------------------------------------
  const gates: Landmarks['gates'] = [];
  {
    const k = new Kit();
    const { x, z, h: y } = PLACES.northpole;
    // Forty-two feet of fiberglass greets drivers in the real town. Here it's one of us.
    k.at(x + 6, y, z + 14, Math.PI + 0.45);
    k.cyl(3.6, 3.8, 0.8, 0x8d8598, 0, 0, 0, { snow: true, of: 'rock' }, 28).bank(7.4, 7.4, 0.5, 1.2);
    for (const s of [-1, 1]) k.box(1.5, 1.0, 2.3, 0x2f2833, s * 1.1, 0.8, 0.5, { snow: true });
    const coat = 0xc93a34;
    const down = 0xf7f3f0;
    k.soft([[0, 1.4, 0, 2.9, 2.8], [0, 1.9, 0, 3.0, 2.9], [0, 3.2, 0, 2.6, 2.5], [0, 4.6, 0, 2.05, 1.95], [0, 6.0, 0, 1.5, 1.4], [0, 6.9, 0, 0.9, 0.9]], coat, { of: 'paint', ref: 'z', sides: 32, steps: 4, snow: true });
    k.roll(2.85, 0.45, down, 0, 1.65, 0, { of: 'snow' }, 0.3).cyl(2.42, 2.55, 0.5, 0x2f2833, 0, 3.35, 0, undefined, 32).box(0.95, 0.75, 0.2, 0xe8c16a, 0, 3.24, 2.42, { of: 'metal' });
    k.ball(1.6, 0xf2c9a8, 0, 7.4, 0, { of: 'skin' }, 2).ball(0.42, 0xe58f78, 0, 7.35, 1.6, { of: 'skin' }).ball(0.17, 0x221a1c, -0.6, 7.85, 1.4).ball(0.17, 0x221a1c, 0.6, 7.85, 1.4);
    k.soft([[0, 7.3, 1.0, 1.25, 0.5], [0, 6.5, 1.5, 1.45, 0.65], [0, 5.5, 1.95, 1.1, 0.55], [0, 4.6, 2.25, 0.5, 0.3], [0, 4.1, 2.35, 0.05, 0.05]], down, { of: 'knit', ref: 'z', fuzz: 0.08, sides: 24 });
    for (const e of [-1, 1]) k.soft([[0, 7.0, 1.72, 0.2, 0.2], [e * 0.55, 6.88, 1.72, 0.25, 0.24], [e * 1.1, 7.0, 1.4, 0.05, 0.05]], down, { of: 'snow', sides: 10 });
    k.roll(1.6, 0.42, down, 0, 8.4, -0.1, { of: 'snow' }, 0.3).soft([[0, 8.3, -0.1, 1.6, 1.6], [0, 9.6, -0.2, 1.25, 1.25], [0, 11.0, -0.5, 0.75, 0.75], [0, 12.0, -1.1, 0.4, 0.4], [0, 12.2, -1.9, 0.2, 0.2]], coat, { of: 'paint', ref: 'z', sides: 28, steps: 4, snow: true }).ball(0.5, down, 0, 12.1, -2.1, { of: 'snow' });
    k.soft([[-1.3, 5.7, 0, 0.7, 0.7], [-2.5, 6.2, 0.4, 0.62, 0.62], [-3.5, 7.7, 1, 0.55, 0.55]], coat, { of: 'paint', sides: 18, ref: 'z' }).ball(0.7, 0x3d6a5c, -3.65, 8.4, 1.05, { of: 'cloth' }).soft([[1.3, 5.7, 0, 0.7, 0.7], [2.3, 5.0, 0.6, 0.62, 0.62], [2.9, 3.8, 1.2, 0.55, 0.55]], coat, { of: 'paint', sides: 18, ref: 'z' }).ball(0.7, 0x3d6a5c, 3.0, 3.3, 1.3, { of: 'cloth' });
    col.addPost({ x: x + 6, z: z + 14, r: 3.8, minY: y, maxY: y + 12 });
    halos.add(x + 6, y + 13, z + 14, 9, 0xff8a6a);

    cabin(k, x - 18, z + 3, 'e', 8, 6, 0xb8473d, 0x3d6a5c);
    cabin(k, x + 20, z - 4, 'w', 6, 5, 0x4a7a6b, 0x7e3a3a);
    cabin(k, x + 23, z + 9, 'w', 6, 5, 0xc79a4b, 0x47506e);
    sign('North Pole Post Office', 'All letters answered', 3.8, 1.05, x - 14.7, y + 3.05, z + 3, Math.PI / 2, '#7e2f2c');
    for (const [px, pz] of [[-11, -14], [-3, -20], [10, -17], [-10, 12], [14, 3], [-4, 21]]) lampPost(k, x + px, z + pz, true);
    bulbs(k, x - 11, y + 4.4, z - 14, x - 3, y + 4.4, z - 20);
    bulbs(k, x - 3, y + 4.4, z - 20, x + 10, y + 4.4, z - 17);
    // Sacks of letters waiting on the porch
    for (const [sx, sz, s] of [[-12.5, -2, 0.7], [-12.8, -3.3, 0.55], [-11.6, -2.8, 0.5]]) k.at(x + sx, y, z + sz).ball(s, 0xb79a6e, 0, s * 0.8, 0).cone(s * 0.4, s * 0.7, 0xb79a6e, 0, s * 1.4);
    fireBarrel(k, x + 2, z - 4);
    finish(k);

    for (const [gx, gz] of MAIL_GATES) {
      const i = gates.length;
      const [px, pz] = i ? MAIL_GATES[i - 1] : [x, z - 8];
      const cane = new Kit();
      for (const s of [-1, 1]) {
        cane.soft([[s * 3.6, -0.4, 0, 0.2, 0.2], [s * 3.6, 1.6, 0, 0.2, 0.2], [s * 3.6, 3.3, 0, 0.2, 0.2], [s * 3.4, 4.05, 0, 0.2, 0.2], [s * 2.75, 4.45, 0, 0.2, 0.2], [s * 2.05, 4.2, 0, 0.2, 0.2], [s * 1.75, 3.8, 0, 0.18, 0.18]], (t, up, side) => (((t * 9 + Math.atan2(up, side) / (Math.PI * 2)) % 1 + 1) % 1 < 0.5 ? 0xd5382f : 0xf7f3f0), { of: 'paint', ref: 'z', sides: 14, steps: 20 });
      }
      cane.ball(0.24, 0xffd98a, -1.7, 3.7, 0, { finish: 'glow' }).ball(0.24, 0xffd98a, 1.7, 3.7, 0, { finish: 'glow' });
      const mesh = cane.build();
      mesh.position.set(gx, g(gx, gz), gz);
      mesh.rotation.y = Math.atan2(gx - px, gz - pz);
      mesh.visible = false;
      group.add(mesh);
      gates.push({ x: gx, z: gz, mesh });
    }
  }

  // --- Chena Hot Springs -------------------------------------------------------------------
  const spring = PLACES.hotsprings;
  const pool = { x: spring.x + 3, z: spring.z - 3, r: 8.5, y: spring.h + 0.38 };
  {
    const k = new Kit();
    const r = rng(99);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      if (Math.abs(a - 2.5) < 0.42) continue; // The way in, on the lodge side
      const bx = pool.x + Math.cos(a) * (pool.r + 0.9);
      const bz = pool.z + Math.sin(a) * (pool.r + 0.9);
      const s = 0.85 + r() * 0.75;
      k.at(bx, spring.h, bz).stone(s * 1.08, [0x7f7689, 0x8d8580, 0x6d6673][i % 3], 0, s * 0.3, 0, i + 1, { sy: 0.85 }).stone(s * 0.42, 0x8a8288, Math.cos(a) * -s * 0.95, 0.12, Math.sin(a) * -s * 0.95, i + 40, {}, 2);
      col.addPost({ x: bx, z: bz, r: s * 0.85, minY: spring.h - 1, maxY: spring.h + s });
    }
    cabin(k, spring.x - 13, spring.z + 12, 'e', 9, 6, 0x8a5a3c, 0x3f5f62);
    lampPost(k, spring.x - 6, spring.z + 7);
    lampPost(k, spring.x + 10, spring.z + 9);
    finish(k);
    sign('Chena Hot Springs', 'Hair freezes for free', 4, 1.1, spring.x - 9.7, spring.h + 3.1, spring.z + 12, Math.PI / 2, '#2c5a60');
    const water = makeSpring(pool.r + 0.6);
    water.position.set(pool.x, pool.y, pool.z);
    group.add(water);
    for (let i = 0; i < 5; i++) plumes.push({ x: pool.x + Math.cos(i * 1.26) * 4.5, y: pool.y + 0.4, z: pool.z + Math.sin(i * 1.26) * 4.5, wide: 4 });
    halos.add(pool.x, pool.y + 0.4, pool.z, 8, 0x4fd0c8);
    fires.push({ x: pool.x, y: pool.y, z: pool.z });
  }

  // --- Murphy Dome -------------------------------------------------------------------------
  {
    const k = new Kit();
    const { x, z, h: y } = PLACES.dome;
    // The Cold War radar station on the summit, known to all as the golf ball
    k.at(x - 7, y, z - 8).cyl(3.4, 3.6, 3, 0x9a93a3, 0, 0, 0, { of: 'tin' }, 32).add(new THREE.IcosahedronGeometry(4.2, 3), 0xe9e7ef, 0, 5.6, 0, { flat: true, snow: true }).bank(7.2, 7.2, 0.9, 1.6).box(1.2, 2, 0.2, 0x5d4a4a, 0, 0, 3.65).box(0.6, 0.5, 0.2, WINDOW, 1.6, 1.6, 3.3, { ry: 0.45, finish: 'glow' });
    col.addPost({ x: x - 7, z: z - 8, r: 3.9, minY: y, maxY: y + 9 });
    k.at(x + 6, y, z - 6).box(2.6, 0.14, 0.7, LOG, 0, 0.55, 0, { snow: true }).box(0.2, 0.55, 0.5, LOG_DARK, -1, 0).box(0.2, 0.55, 0.5, LOG_DARK, 1, 0);
    fireBarrel(k, x + 6, z + 2);
    finish(k);
    sign('Murphy Dome', 'Warmer than town · Look up', 3.4, 1.1, x + 9, y + 1.7, z + 7, 0.9, '#47506e');
    group.add(new Kit().at(x + 9, y, z + 7, 0.9).box(0.16, 1.4, 0.16, LOG_DARK, -1.3, 0, -0.1).box(0.16, 1.4, 0.16, LOG_DARK, 1.3, 0, -0.1).box(3.6, 1.25, 0.1, LOG_DARK, 0, 1.07, -0.08).build());
  }

  // --- small things along the trails ---------------------------------------------------------
  {
    const k = new Kit();
    for (const [hx, hz, f, c] of HOMES) cabin(k, hx, hz, f, 5.4, 4.6, c, 0x5a3b46);
    // Tripod on the river ice. In spring the whole state bets on the minute one like it falls in.
    const tx = -34;
    const tz = riverZ(tx);
    k.at(tx, g(tx, tz), tz);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) {
      const a = (i / 3) * Math.PI * 2;
      const f = (t: number) => [Math.cos(a) * 2.2 * (1 - t), t * 5.6, Math.sin(a) * 2.2 * (1 - t)] as const;
      k.bar(...f(j / 8), ...f((j + 1) / 8), 0.11, j % 2 ? 0xf0edf4 : 0x2f2833, { of: 'wood' });
    }
    k.cone(0.4, 0.5, 0xd5382f, 0, 5.6);
    finish(k);
  }

  // --- Birch Hill ----------------------------------------------------------------------------
  {
    const k = new Kit();
    const { h: y } = PLACES.birchhill;
    cabin(k, 83, -40, 'n', 8, 5, 0xa8703f, 0x3f5f62);
    // Skis stood up in the snow outside, the way they always are
    for (let i = 0; i < 5; i++) for (const s of [0, 0.16]) k.at(79.5 + i * 0.6 + s, y, -44.6, 0.1).box(0.11, 1.9, 0.04, [0xd5382f, 0xe0a13c, 0x2f7fd0, 0x5fc7a0, 0xf0edf4][i], 0, -0.1, 0, { rx: -0.08 });
    fireBarrel(k, 93, -40);
    lampPost(k, 88, -45);
    // The upper loops are lit in winter
    for (const [lx, lz] of [[107, -84], [130, -96], [148, -74], [155, -40], [131, -28]]) lampPost(k, lx, lz);
    finish(k);
    sign('Birch Hill', 'Ski trails', 3, 1, 84.6, y + 3.1, -43.3, Math.PI, '#2c4a5e');
  }

  // --- Georgeson Botanical Garden ------------------------------------------------------------
  {
    const k = new Kit();
    const { h: y } = PLACES.garden;
    k.at(0, y, 0);
    for (const w of MAZE_PLAN.walls) {
      k.box(w.w, MAZE.wall, w.d, 0xdfe7f5, w.x, -0.1, w.z, { of: 'snow' });
      k.soft(w.w > w.d ? [[w.x - w.w / 2 - 0.05, MAZE.wall - 0.08, w.z, w.d * 0.4, 0.1], [w.x - w.w / 2 + 0.25, MAZE.wall - 0.05, w.z, w.d / 2 + 0.1, 0.17], [w.x, MAZE.wall - 0.04, w.z, w.d / 2 + 0.07, 0.15], [w.x + w.w / 2 - 0.25, MAZE.wall - 0.05, w.z, w.d / 2 + 0.1, 0.17], [w.x + w.w / 2 + 0.05, MAZE.wall - 0.08, w.z, w.d * 0.4, 0.1]] : [[w.x, MAZE.wall - 0.08, w.z - w.d / 2 - 0.05, w.w * 0.4, 0.1], [w.x, MAZE.wall - 0.05, w.z - w.d / 2 + 0.25, w.w / 2 + 0.1, 0.17], [w.x, MAZE.wall - 0.04, w.z, w.w / 2 + 0.07, 0.15], [w.x, MAZE.wall - 0.05, w.z + w.d / 2 - 0.25, w.w / 2 + 0.1, 0.17], [w.x, MAZE.wall - 0.08, w.z + w.d / 2 + 0.05, w.w * 0.4, 0.1]], 0xffffff, { of: 'snow', sides: 10, steps: 2 });
      col.addBox({ minX: w.x - w.w / 2, maxX: w.x + w.w / 2, minZ: w.z - w.d / 2, maxZ: w.z + w.d / 2, minY: y - 1, maxY: y + MAZE.wall, seeThrough: true });
    }
    for (const s of [-1, 1]) {
      k.box(0.8, 2.9, 0.8, 0xc9dcf2, MAZE_PLAN.door[0] - MAZE.cell / 2, -0.1, MAZE_PLAN.door[1] + s * 1.9).ball(0.28, 0xffc46a, MAZE_PLAN.door[0] - MAZE.cell / 2, 3.1, MAZE_PLAN.door[1] + s * 1.9, { finish: 'glow' });
      halos.add(MAZE_PLAN.door[0] - MAZE.cell / 2, y + 3.1, MAZE_PLAN.door[1] + s * 1.9, 4);
    }
    // Greenhouse, door on the north side
    const [gx, gz] = [-56, -58];
    k.at(gx, y, gz);
    k.box(8.6, 0.5, 0.3, 0x8d8598, 0, 0, 3).box(0.3, 0.5, 6, 0x8d8598, -4.2).box(0.3, 0.5, 6, 0x8d8598, 4.2).box(7, 0.5, 0.9, 0x6e4530, 0, 0, 2.1).box(5.2, 0.5, 0.9, 0x6e4530, -1.4, 0, -1.9);
    for (const sx of [-4.2, -1.4, 1.4, 4.2]) for (const sz of [-3, 3]) k.box(0.14, 2.6, 0.14, 0xf0edf4, sx, 0, sz);
    for (const sx of [-4.2, -1.4, 1.4, 4.2]) k.bar(sx, 2.6, -3, sx, 4, 0, 0.06, 0xf0edf4).bar(sx, 2.6, 3, sx, 4, 0, 0.06, 0xf0edf4);
    k.bar(-4.2, 4, 0, 4.2, 4, 0, 0.07, 0xf0edf4).bar(-4.2, 2.6, -3, 4.2, 2.6, -3, 0.06, 0xf0edf4).bar(-4.2, 2.6, 3, 4.2, 2.6, 3, 0.06, 0xf0edf4);
    k.box(8.4, 2.1, 0.05, 0xd6f2ea, 0, 0.5, 3, { finish: 'ice' }).box(0.05, 2.1, 6, 0xd6f2ea, -4.2, 0.5, 0, { finish: 'ice' }).box(0.05, 2.1, 6, 0xd6f2ea, 4.2, 0.5, 0, { finish: 'ice' }).box(5.6, 2.1, 0.05, 0xd6f2ea, -1.4, 0.5, -3, { finish: 'ice' });
    for (const sx of [-2.8, 0, 2.8]) k.ball(0.17, 0xffd9a0, sx, 2.9, 0, { finish: 'glow' });
    halos.add(gx, y + 2.4, gz, 14, 0xffd08a);
    fires.push({ x: gx, y: y + 1.5, z: gz });
    wall(gx, gz + 3, 8.6, 0.3, 2.6, y, true);
    wall(gx - 4.2, gz, 0.3, 6, 2.6, y, true);
    wall(gx + 4.2, gz, 0.3, 6, 2.6, y, true);
    wall(gx - 1.4, gz - 3, 5.6, 0.3, 2.6, y, true);
    wall(gx, gz + 2.1, 7, 0.9, 0.6, y, true);
    wall(gx - 1.4, gz - 1.9, 5.2, 0.9, 0.6, y, true);
    finish(k);
    sign('Botanical Garden', 'See you in June', 3, 1, gx - 1.4, y + 2.1, gz - 3.12, Math.PI, '#2d5b4b');
  }

  // --- Chena Lake ----------------------------------------------------------------------------
  {
    const k = new Kit();
    FISH_HOLES.forEach(([x, z], i) => {
      const y = g(x, z);
      k.at(x, y, z).cyl(0.55, 0.55, 0.05, 0x17324e, 0, 0.01, 0, undefined, 14);
      for (let j = 0; j < 12; j++) k.ball(0.13 + (j % 3) * 0.03, SNOW, Math.cos(j * 0.52) * 0.68, 0.05, Math.sin(j * 0.52) * 0.68);
      k.box(0.5, 0.42, 0.5, [0xd5382f, 0x2f7fd0, 0xe0a13c][i], 1.3, 0, 0.7); // Upturned bucket, best seat on the lake
      halos.add(x, y + 0.6, z, 3.5, 0x6fd0ff);
    });
    // Ice houses, painted so you can find yours in a blizzard
    for (const [hx, hz, c, ry] of [[64, 211, 0xc9473c, 0.5], [90, 215, 0x3f8f86, -0.5], [98, 205, 0xe0a13c, -1.2]] as const) {
      const y = g(hx, hz);
      k.at(hx, y, hz, ry).box(2.8, 2.3, 2.6, c, 0, 0.1, 0, { of: 'wood' }).gable(3.2, 0.8, 3.0, 0x4a4250, 0, 2.38, 0, { of: 'tin' }).roofSnow(3.3, 0.8, 3.1, 0, 2.42, 0, 0.3, hx).bank(2.9, 2.7, 0.3, 0.6).box(0.9, 1.7, 0.1, 0x5a3b46, 0, 0.15, 1.33, { ry: 0 }).box(0.72, 0.62, 0.06, 0xf0e2cf, 0.95, 1.14, 1.3).pane(0.6, 0.5, 0.95, 1.45, 1.34).cyl(0.12, 0.12, 1.1, 0x4a4250, -0.8, 2.6, -0.4, { of: 'metal' });
      plumes.push({ x: hx, y: y + 3.8, z: hz, wide: 0.25 });
      halos.add(hx, y + 1.4, hz, 5);
      col.addPost({ x: hx, z: hz, r: 1.8, minY: y, maxY: y + 3 });
    }
    fireBarrel(k, 72, 196);
    finish(k);
  }

  // --- Angel Rocks ---------------------------------------------------------------------------
  {
    const k = new Kit();
    const base = TOR.base - 1.5;
    const rock = (x: number, z: number, half: number, top: number, tone: number, turn: number) => {
      // One mass, bedded and cracked by frost, not a stack
      k.at(x, base, z).slab(half * 1.08, top - base, tone, 0, 0, 0, x * 1.7 + turn, true);
      col.addBox({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, minY: base, maxY: top, seeThrough: true });
    };
    rock(TOR.x, TOR.z, TOR.half, TOR.top, 0x8f8a8e, 0.3);
    LEDGES.forEach((l, i) => rock(l.x, l.z, l.half, l.top, i % 2 ? 0x98939a : 0x89848a, i * 0.8));
    for (const [rx, rz, s] of [[193, -183, 2.2], [219, -168, 2.6], [221, -190, 1.9]] as const) {
      const y = g(rx, rz);
      k.at(rx, y, rz, rx).slab(s * 0.75, s * 1.5, 0x857b84, 0, -0.5, 0, rx, true).slab(s * 0.66, s * 1.1, 0x7b727a, 0.12, s * 1.5 - 0.5, 0, rx + 3, true).stone(s * 0.95, 0x9a8f92, 0.2, s * 2.55, 0, rx, { sy: 0.6 });
      col.addPost({ x: rx, z: rz, r: s, minY: y - 1, maxY: y + s * 3 });
    }
    fireBarrel(k, 195, -174);
    finish(k);
    sign('Angel Rocks', 'Up is easier than it looks', 3.2, 1, 193, g(193, -163) + 1.7, -163, -0.9, '#5a4a52');
    group.add(new Kit().at(193, g(193, -163), -163, -0.9).box(0.16, 1.4, 0.16, LOG_DARK, -1.3, 0, -0.1).box(0.16, 1.4, 0.16, LOG_DARK, 1.3, 0, -0.1).box(3.4, 1.15, 0.1, LOG_DARK, 0, 1.12, -0.08).build());
  }

  return {
    group,
    lanterns: {
      creamers: heartLantern(-20, -84),
      icepark: heartLantern(-112, 56),
      dredge: heartLantern(102, -140),
      northpole: heartLantern(158, 141),
    },
    beacon: heartLantern(PLACES.dome.x + 1, PLACES.dome.z - 1, 1.5),
    perches, chimes, gates, fires, flames, plumes, pool,
  };
}

/** Sparkling collectibles: a gold nugget, or a thermos of cocoa. */
export function makePickup(kind: 'nugget' | 'cocoa'): THREE.Group {
  const k = new Kit();
  if (kind === 'nugget') k.ball(0.3, 0xffc53d, 0, 0, 0, { sy: 0.75, finish: 'glow' }, 0).ball(0.17, 0xffdf85, 0.2, 0.12, 0.05, { finish: 'glow' }, 0);
  else k.cyl(0.2, 0.2, 0.62, 0xc9473c, 0, -0.35, 0, { of: 'metal' }, 20).cyl(0.205, 0.205, 0.1, 0xf7f3f0, 0, -0.12, 0, undefined, 10).cyl(0.15, 0.17, 0.2, 0xd8dbe4, 0, 0.27, 0, undefined, 10);
  return k.build();
}
