import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../world/geography';

/**
 * Trees, painted and built from scratch. One sheet holds every bough, twig and strip of bark, so a
 * whole tree is a single draw. Colours are stored multiplied by coverage, which keeps the edges of
 * frosted twigs from picking up dark rims when they shrink into the distance.
 */
const SHEET = 1024;
type Rect = readonly [x: number, y: number, w: number, h: number];
const BOUGH: readonly Rect[] = [[0, 0, 512, 256], [512, 0, 512, 256]];
const TWIG: readonly Rect[] = [[0, 256, 512, 512], [512, 256, 384, 512]];
const BIRCH_BARK: Rect = [900, 256, 56, 768];
const SPRUCE_BARK: Rect = [964, 256, 56, 768];
const SHRUB: Rect = [0, 768, 512, 256];
const GRASS: Rect = [512, 768, 384, 256];

export function paintFoliage(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SHEET;
  const g = c.getContext('2d')!;
  const r = rng(64);
  const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  const within = ([x, y, w, h]: Rect, f: () => void) => {
    g.save();
    g.beginPath();
    g.rect(x + 1, y + 1, w - 2, h - 2);
    g.clip();
    g.translate(x, y);
    f();
    g.restore();
  };
  g.lineCap = 'round';

  // Spruce boughs seen from the side: a limb with twigs hanging off it, bushy with needles, dark
  // underneath and carrying a broken ridge of snow along the top.
  const DEEP = [13, 24, 22];
  const GREEN = [38, 66, 50];
  const TIP = [92, 122, 102];
  const needles = (x0: number, y0: number, x1: number, y1: number, long: number, bright: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const a = Math.atan2(y1 - y0, x1 - x0);
    const n = Math.round(len / 1.5);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const s = i % 2 ? 1 : -1;
      const na = a + s * (0.45 + r() * 0.75);
      const nl = long * (0.65 + r() * 0.6) * (1 - t * 0.3);
      const px = x0 + (x1 - x0) * t + (r() - 0.5) * 2;
      const py = y0 + (y1 - y0) * t + (r() - 0.5) * 2;
      const lit = Math.max(0, Math.min(1, bright * (0.35 + r() * 0.8)));
      line(px, py, px + Math.cos(na) * nl, py + Math.sin(na) * nl, 1.1 + r() * 0.9, lit > 0.5 ? mix(GREEN, TIP, (lit - 0.5) * 1.7) : mix(DEEP, GREEN, lit * 2));
    }
  };
  BOUGH.forEach((rect, v) => within(rect, () => {
    const [, , w, h] = rect;
    const top = (x: number) => 78 + Math.sin(x * 0.021 + v * 2) * 9 + Math.sin(x * 0.06 + v) * 4;
    for (let x = 0; x < w - 20; x += 14) line(x, top(x), x + 14, top(x + 14), 6 * (1 - x / w) + 1.5, '#2b211d');
    for (const layer of [0, 1, 2]) {
      for (let x = 6 + layer * 5; x < w - 12; x += 11 + r() * 7) {
        const t = x / w;
        const body = Math.sin(Math.min(1, t * 1.5 + 0.22) * Math.PI * 0.5) * (1 - t ** 3.2 * 0.8);
        const drop = (h - 96) * body * (0.5 + r() * 0.5) * (1 - layer * 0.24);
        const a = 1.12 - t * 0.75 + (r() - 0.5) * 0.5;
        const y = top(x);
        needles(x, y, x + Math.cos(a) * drop, y + Math.sin(a) * drop, 13, 0.16 + layer * 0.26 + t * 0.18);
        if (r() < 0.75) needles(x, y, x + 16 + r() * 22, y - (12 + r() * 26) * body, 11, 0.35 + layer * 0.24);
      }
    }
    needles(w * 0.5, top(w * 0.5), w - 14, top(w) + 6, 15, 0.8);
    // Snow in uneven pads: some boughs loaded, some shaken bare
    let x = 26 + r() * 20;
    while (x < w - 46) {
      const pad = 34 + r() * 78;
      const deep = (9 + r() * 9) * (1 - (x / w) * 0.45);
      for (const under of [true, false]) {
        g.fillStyle = under ? 'rgba(150,170,204,0.95)' : '#f3f6fc';
        for (let k = 0; k < pad; k += 3) {
          const e = Math.sin((k / pad) * Math.PI) ** 0.6;
          const px = x + k;
          const py = top(px) - 7 + (under ? 4.5 : 0);
          g.beginPath();
          g.ellipse(px, py - deep * e * 0.35, 6 + r() * 2.5, deep * e * (0.75 + r() * 0.3) + 1, 0, 0, 7);
          g.fill();
        }
      }
      // Clumps caught lower down among the twigs
      for (let k = 0; k < 7; k++) {
        const px = x + r() * pad;
        const py = top(px) + 14 + r() * 62 * (1 - x / w);
        const s = 3 + r() * 6.5;
        g.fillStyle = 'rgba(158,178,208,0.9)';
        g.beginPath();
        g.ellipse(px, py + 1.8, s, s * 0.55, 0.3, 0, 7);
        g.fill();
        g.fillStyle = '#e6ecf6';
        g.beginPath();
        g.ellipse(px, py, s * 0.9, s * 0.42, 0.3, 0, 7);
        g.fill();
      }
      x += pad + 6 + r() * 46;
    }
  }));

  // Birch and willow twigs, furred with hoarfrost.
  const BARK = [88, 66, 66];
  const RIME = [236, 236, 246];
  const sprig = (x: number, y: number, a: number, len: number, w: number, depth: number, spread: number, frost: number) => {
    const seg = 5;
    let px = x;
    let py = y;
    let ang = a;
    for (let i = 0; i < seg; i++) {
      ang += (r() - 0.5) * 0.26;
      const nx = px + Math.cos(ang) * (len / seg);
      const ny = py + Math.sin(ang) * (len / seg);
      const ww = Math.max(1, w * (1 - (i / seg) * 0.45));
      line(px, py, nx, ny, ww + 0.5, mix(BARK, RIME, depth > 2 ? 0.06 : 0.22));
      line(px - 0.4, py - ww * 0.42, nx - 0.4, ny - ww * 0.42, Math.max(0.9, ww * 0.62), mix(BARK, RIME, frost + r() * 0.2));
      if (depth <= 2) for (let k = 0; k < 4; k++) {
        const t = r();
        const fa = ang + (r() - 0.5) * 3;
        const fl = 1.6 + r() * 2.6;
        const fx = px + (nx - px) * t;
        const fy = py + (ny - py) * t;
        line(fx, fy, fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl, 0.8, 'rgba(240,241,250,0.8)');
      }
      if (depth > 0 && i > 0) {
        const s = (i + depth) % 2 ? 1 : -1;
        sprig(nx, ny, ang + s * (spread + r() * 0.3), len * (0.6 - i * 0.05) * (0.8 + r() * 0.3), w * 0.62, depth - 1, spread, frost);
      }
      px = nx;
      py = ny;
    }
  };
  TWIG.forEach((rect, v) => within(rect, () => {
    const [, , w, h] = rect;
    sprig(w / 2, h - 2, -Math.PI / 2, h * 0.86, 5.5, 3, 0.46 + v * 0.08, 0.66);
    sprig(w / 2, h - 2, -Math.PI / 2 - 0.42, h * 0.62, 4, 3, 0.42, 0.7);
    sprig(w / 2, h - 2, -Math.PI / 2 + 0.44, h * 0.6, 4, 3, 0.42, 0.7);
  }));
  within(SHRUB, () => {
    for (let i = 0; i < 17; i++) {
      const t = i / 16 - 0.5;
      sprig(256 + t * 120, 254, -Math.PI / 2 + t * 1.5 + (r() - 0.5) * 0.2, 150 + r() * 70, 3, 2, 0.34, 0.5);
    }
  });
  within(GRASS, () => {
    for (let i = 0; i < 70; i++) {
      const x = 192 + (r() - 0.5) * 210;
      const a = -Math.PI / 2 + (x - 192) * 0.004 + (r() - 0.5) * 0.4;
      const len = 70 + r() * 130;
      const mx = x + Math.cos(a) * len * 0.6;
      const my = 256 + Math.sin(a) * len * 0.6;
      const bend = (r() - 0.5) * 60;
      g.strokeStyle = mix([150, 118, 82], [226, 210, 186], r());
      g.lineWidth = 1.5 + r() * 1.2;
      g.beginPath();
      g.moveTo(x, 256);
      g.quadraticCurveTo(mx, my, mx + bend, my - len * 0.34);
      g.stroke();
      if (r() < 0.5) for (let k = 0; k < 6; k++) line(mx + bend + (r() - 0.5) * 8, my - len * 0.34 + r() * 16, mx + bend + (r() - 0.5) * 10, my - len * 0.34 + r() * 18, 2.4, '#efe9e2');
    }
  });

  within(BIRCH_BARK, () => {
    const [, , w, h] = BIRCH_BARK;
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#cbbfba');
    base.addColorStop(0.3, '#e6dfd8');
    base.addColorStop(0.9, '#ece7e0');
    base.addColorStop(1, '#a99c94');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '214,176,150' : '250,248,244'},${0.12 + r() * 0.22})`;
      g.fillRect(-4, r() * h, w + 8, 4 + r() * 20);
    }
    for (let i = 0; i < 230; i++) {
      const x = r() * w;
      const y = r() * h;
      const l = 3 + r() * 14 * (r() < 0.3 ? 2 : 1);
      line(x, y, x + l, y + (r() - 0.5) * 1.2, 0.8 + r() * 1.5, `rgba(58,46,46,${0.45 + r() * 0.45})`);
    }
    for (let i = 0; i < 17; i++) { // Dark brows where branches used to be
      const x = r() * w;
      const y = 40 + r() * (h - 90);
      g.fillStyle = 'rgba(34,26,28,0.9)';
      g.beginPath();
      g.moveTo(x - 13, y + 9);
      g.quadraticCurveTo(x, y - 9, x + 13, y + 9);
      g.quadraticCurveTo(x, y + 2, x - 13, y + 9);
      g.fill();
      g.beginPath();
      g.ellipse(x, y + 4, 4, 3, 0, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 90; i++) line(r() * w, h - r() ** 2 * 110, r() * w * 0.2 + r() * w * 0.8, h - r() ** 2 * 80, 1.4 + r() * 2.4, 'rgba(44,36,36,0.55)');
  });
  within(SPRUCE_BARK, () => {
    const [, , w, h] = SPRUCE_BARK;
    g.fillStyle = '#4b403c';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '30,24,24' : '122,108,100'},${0.25 + r() * 0.3})`;
      g.fillRect(r() * w, r() * h, 3 + r() * 6, 4 + r() * 8);
    }
  });
  return c;
}

// --------------------------------------------------------------------------------- building trees

const uv = (rect: Rect, u: number, v: number): [number, number] => [(rect[0] + 1.5 + u * (rect[2] - 3)) / SHEET, 1 - (rect[1] + 1.5 + v * (rect[3] - 3)) / SHEET];

class Mesh3 {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uvs: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  vert(p: THREE.Vector3, n: THREE.Vector3, t: [number, number], shade: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uvs.push(...t);
    this.col.push(shade, shade, shade);
    return this.pos.length / 3 - 1;
  }

  /** A strip of leafage along a curve. */
  card(points: readonly THREE.Vector3[], side: THREE.Vector3, width: number, rect: Rect, upright: boolean, normal: (p: THREE.Vector3) => THREE.Vector3, shade: (t: number) => number, flip = false, root = 1): void {
    const rows = points.map((p, i) => {
      const t = i / (points.length - 1);
      return [-0.5, 0.5].map((s) => {
        const q = p.clone().addScaledVector(side, s * width * (root + (1 - root) * Math.sqrt(t)));
        const across = flip ? 0.5 - s : s + 0.5;
        return this.vert(q, normal(q), upright ? uv(rect, across, 1 - t) : uv(rect, t, across), shade(t));
      });
    });
    for (let i = 1; i < rows.length; i++) this.idx.push(rows[i - 1][0], rows[i - 1][1], rows[i][0], rows[i - 1][1], rows[i][1], rows[i][0]);
  }

  tube(points: readonly THREE.Vector3[], radius: (t: number) => number, sides: number, rect: Rect, vFrom: number, vTo: number, shade: (t: number) => number): void {
    const up = new THREE.Vector3(0.13, 0.05, 1).normalize();
    const rows = points.map((p, i) => {
      const t = i / (points.length - 1);
      const dir = points[Math.min(points.length - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
      const a = dir.clone().cross(up).normalize();
      const b = dir.clone().cross(a);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const an = (k / sides) * Math.PI * 2;
        const n = a.clone().multiplyScalar(Math.cos(an)).addScaledVector(b, Math.sin(an));
        return this.vert(p.clone().addScaledVector(n, radius(t)), n, uv(rect, k / sides, vFrom + (vTo - vFrom) * t), shade(t));
      });
    });
    for (let i = 1; i < rows.length; i++) for (let k = 0; k < sides; k++) this.idx.push(rows[i - 1][k], rows[i][k], rows[i - 1][k + 1], rows[i - 1][k + 1], rows[i][k], rows[i][k + 1]);
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * Black spruce: a dark, ragged spire no wider than a doorway, with a dense club at the top where
 * squirrels cut the cones. White spruce is the same recipe, fuller.
 */
function spruce(seed: number, tall: number, wide: number, club: number): THREE.BufferGeometry {
  const m = new Mesh3();
  const r = rng(seed);
  const spine = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(Math.sin(i * 1.3 + seed) * 0.05 * i * 0.4, (tall * i) / 5 - 0.3, Math.cos(i * 1.7 + seed) * 0.04 * i * 0.4));
  const at = (y: number) => {
    const t = Math.max(0, Math.min(4.999, ((y + 0.3) / tall) * 5));
    return spine[Math.floor(t)].clone().lerp(spine[Math.floor(t) + 1], t % 1);
  };
  m.tube(spine, (t) => 0.15 * (1 - t) + 0.018, 6, SPRUCE_BARK, 1, 0, () => 0.75);
  const reach = (h: number) => {
    const taper = (1 - h) ** 0.82;
    const bulge = club * Math.exp(-(((h - 0.86) / 0.09) ** 2));
    // Some years grew well and some didn't, so the outline steps in and out on its way up
    const ragged = 1 + 0.2 * Math.sin(h * 31 + seed) + 0.13 * Math.sin(h * 57 + seed * 2.3);
    return wide * (0.1 + 0.9 * taper * Math.min(1, 0.7 + h * 2.2)) * ragged + bulge;
  };
  let y = tall * 0.05;
  let turn = 0;
  const up = new THREE.Vector3(0, 1, 0);
  while (y < tall - 0.5) {
    const h = y / tall;
    const n = h > 0.82 ? 5 : 7;
    const c = at(y);
    const round = (p: THREE.Vector3) => new THREE.Vector3(p.x - c.x, 0.3, p.z - c.z).normalize().add(new THREE.Vector3(0, 0.42, 0)).normalize();
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.7;
      const len = reach(h) * (0.6 + r() * 0.55) * (r() < 0.1 ? 0.45 : r() < 0.13 ? 1.4 : 1);
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const droop = -0.95 + h * 1.25 + (r() - 0.5) * 0.24;
      const root = at(y + (r() - 0.5) * 0.24);
      const pts = [0, 0.5, 1].map((t) => root.clone().addScaledVector(out, len * t).add(new THREE.Vector3(0, len * (droop * t + 0.4 * t * t * (h < 0.75 ? 1 : 0.35)), 0)));
      const tall1 = Math.max(0.42, Math.min(0.98, len * 0.72)) * (0.85 + r() * 0.3);
      const roll = (r() - 0.5) * 1.3;
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.sin(roll)).addScaledVector(up, Math.cos(roll));
      const lowered = pts.map((p) => p.clone().addScaledVector(side, -tall1 * 0.2));
      m.card(lowered, side, tall1, BOUGH[(i + Math.floor(y * 7)) % 2], false, round, (t) => 0.36 + 0.64 * Math.min(1, t * 1.25), true);
      // A second spray fanned out flat, so the tree has depth from any side
      if (i % 2) {
        const flat = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.94).addScaledVector(up, 0.34 * (r() < 0.5 ? 1 : -1));
        m.card(pts.map((p, k) => p.clone().addScaledVector(flat, (k - 1) * 0.05)), flat, tall1 * 0.95, BOUGH[i % 4 === 1 ? 0 : 1], false, round, (t) => 0.4 + 0.5 * Math.min(1, t * 1.25), flat.y > 0);
      }
    }
    // Short, shaded inner boughs hang down over the trunk and hide it
    for (let i = 0; i < 4; i++) {
      const a = turn + 0.5 + (i / 4) * Math.PI * 2 + r() * 0.5;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const len = Math.max(0.28, reach(h) * 0.62);
      const root = at(y + 0.1);
      const pts = [0, 0.5, 1].map((t) => root.clone().addScaledVector(out, len * (0.12 + t * 0.75)).add(new THREE.Vector3(0, -len * t * 0.9, 0)));
      const side = new THREE.Vector3(-Math.sin(a), 0.25, Math.cos(a)).normalize();
      m.card(pts, side, Math.max(0.42, len * 0.95), BOUGH[i % 2], false, round, (t) => 0.2 + 0.32 * t, r() < 0.5);
    }
    turn += 0.9;
    y += 0.19 + 0.15 * (1 - h) + r() * 0.07;
  }
  // Leader, and a dark heart so you can't see straight through
  for (const a of [0.3, 1.9]) {
    const top = at(tall - 0.75);
    const s = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    m.card([top, top.clone().add(new THREE.Vector3(0.02, 0.45, 0)), top.clone().add(new THREE.Vector3(0.03, 0.95, 0.02))], s, 0.3, BOUGH[0], false, () => new THREE.Vector3(s.z, 0.6, -s.x).normalize(), () => 0.95);
  }
  for (let i = 0; i < 9; i++) {
    const h = 0.12 + i * 0.085;
    const a = i * 2.2;
    const s = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const p = at(h * tall);
    const w = reach(h) * 0.95;
    m.card([p.clone().addScaledVector(s, -w), p.clone(), p.clone().addScaledVector(s, w)], new THREE.Vector3(0, 1, 0), 0.75, BOUGH[i % 2], false, (q) => new THREE.Vector3(q.x - p.x, 0.5, q.z - p.z).normalize(), () => 0.3, true);
  }
  return m.done();
}

/** Paper birch: chalk-white leaning stems that keep dividing until they're mist. */
function birch(seed: number, stems: number, tall: number): THREE.BufferGeometry {
  const m = new Mesh3();
  const r = rng(seed);
  for (let s = 0; s < stems; s++) {
    const lean = s * 2.4 + seed;
    const off = s ? 0.24 : 0;
    const out = new THREE.Vector3(Math.cos(lean), 0, Math.sin(lean));
    const h = tall * (s ? 0.74 + r() * 0.12 : 1);
    const trunk = Array.from({ length: 8 }, (_, i) => {
      const t = i / 7;
      return new THREE.Vector3(Math.sin(t * 4 + seed + s) * 0.13 * t, h * t - 0.3, Math.cos(t * 3.4 + seed * 2 + s) * 0.13 * t).addScaledVector(out, off + t * t * (s ? 1.15 : 0.3));
    });
    const at = (t: number) => {
      const f = Math.min(6.999, t * 7);
      return trunk[Math.floor(f)].clone().lerp(trunk[Math.floor(f) + 1], f % 1);
    };
    const girth = (s ? 0.1 : 0.135) * (tall / 7.5);
    m.tube(trunk, (t) => girth * (1 - t * 0.86) * (1 + 0.45 * Math.exp(-t * 26)), 7, BIRCH_BARK, 1, 0.1, () => 1);
    const limbs = Math.round(13 * (s ? 0.62 : 1));
    for (let i = 0; i < limbs; i++) {
      const t = 0.3 + (i / limbs) * 0.62;
      const a = i * 2.4 + s + r() * 0.5;
      const len = (1.9 - t * 1.25) * (0.8 + r() * 0.4) * (tall / 7.5);
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const root = at(t);
      const pts = [0, 0.33, 0.66, 1].map((k) => root.clone().addScaledVector(dir, len * k * (1 - k * 0.22)).add(new THREE.Vector3((r() - 0.5) * 0.07 * k, len * (0.62 * k + 0.4 * k * k), (r() - 0.5) * 0.07 * k)));
      m.tube(pts, (k) => 0.034 * (1 - k * 0.72) * (1.25 - t * 0.5), 4, BIRCH_BARK, 0.24, 0.0, () => 0.8);
      const cards: Array<[number, number, number]> = [[0.3, 0.95, 0.8], [0.62, 0.85, -0.75], [0.86, 0.95, 0.15]];
      for (const [k, size, swing] of cards) {
        const p = pts[Math.min(2, Math.floor(k * 3))].clone().lerp(pts[Math.min(3, Math.floor(k * 3) + 1)], (k * 3) % 1);
        const ca = a + swing + (r() - 0.5) * 0.5;
        const grow = new THREE.Vector3(Math.cos(ca) * 0.62, 0.8 + r() * 0.3, Math.sin(ca) * 0.62).normalize();
        const l = (1.0 + r() * 0.45) * size * (1.15 - t * 0.35) * (tall / 7.5);
        const side = new THREE.Vector3(-Math.sin(ca), (r() - 0.5) * 0.6, Math.cos(ca)).normalize();
        const tip = p.clone().addScaledVector(grow, l);
        m.card([p, tip], side, l * 0.92, TWIG[(i + Math.round(k * 9)) % 2], true, (q) => new THREE.Vector3(q.x * 0.5, 0.75, q.z * 0.5).normalize(), () => 0.86 + r() * 0.14, r() < 0.5);
      }
    }
    const top = at(0.92);
    for (const a of [0.4, 1.97]) m.card([top, top.clone().add(new THREE.Vector3(0, 1.15, 0))], new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 1.05, TWIG[s % 2], true, () => new THREE.Vector3(0, 1, 0), () => 0.95);
  }
  return m.done();
}

export interface Species { kind: 'spruce' | 'birch'; geometry: THREE.BufferGeometry; tall: number; wide: number }

export const makeSpecies = (): Species[] => [
  { kind: 'spruce', geometry: spruce(3, 6.6, 1.2, 0.2), tall: 7.4, wide: 3.7 },
  { kind: 'spruce', geometry: spruce(11, 7.6, 1.05, 0.26), tall: 8.4, wide: 4.2 },
  { kind: 'spruce', geometry: spruce(29, 7.0, 1.75, 0.0), tall: 7.8, wide: 4.6 },
  { kind: 'birch', geometry: birch(5, 1, 7.4), tall: 8.8, wide: 4.4 },
  { kind: 'birch', geometry: birch(17, 3, 7.0), tall: 9.2, wide: 4.6 },
];

/** A willow clump, or a tuft of last summer's grass: five leaning sprays growing out of one spot. */
export function makeTuft(kind: 'shrub' | 'grass'): THREE.BufferGeometry {
  const shrub = kind === 'shrub';
  const [w, h] = shrub ? [1.9, 1.35] : [0.8, 0.62];
  const parts = [0, 1.26, 2.5, 3.77, 5.03].map((a, i) => {
    const m = new Mesh3();
    const s = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const tall = h * (i % 2 ? 0.86 : 1.05);
    // Rooted well under the snow, so no cut edge ever shows
    const deep = shrub ? 0.2 : 0.13;
    const pts = [0, 0.12, 0.3, 0.6, 1].map((t) => out.clone().multiplyScalar((t * t * 0.42 - 0.03) * tall).add(new THREE.Vector3(0, tall * t - deep, 0)));
    m.card(pts, s, w, shrub ? SHRUB : GRASS, true, () => new THREE.Vector3(out.x * 0.35, 1, out.z * 0.35).normalize(), (t) => 0.7 + t * 0.3, i % 2 === 0, 0.22);
    return m.done();
  });
  return mergeGeometries(parts);
}
