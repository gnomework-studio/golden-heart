import * as THREE from 'three';
import { limb, mixHex, stride, type LegShape, type Limb } from './creatures';
import { Kit, contact, type Paint, type Ring } from './kit';
import type { AnimalId } from '../world/geography';

export interface Critter { root: THREE.Group; animate: (dt: number, time: number, speed: number) => void }

const part = (k: Kit, x: number, y: number, z: number): THREE.Group => {
  const g = k.build();
  g.position.set(x, y, z);
  return g;
};

interface Build {
  spine: Ring[]; coat: Paint;
  head: Kit; neck: [number, number, number];
  tail?: { kit: Kit; at: [number, number, number] };
  front: LegShape; back: LegShape; leg: Paint; low: Paint;
  hop?: boolean; pace?: number;
}

function fourLegged(b: Build): Critter {
  const root = new THREE.Group();
  const trunk = new THREE.Group();
  root.add(trunk, contact(b.front.x * 6, (b.front.z - b.back.z) * 2.6));
  const neck = part(b.head, ...b.neck);
  const legs: Limb[] = [-1, 1, -1, 1].map((side, i) => limb(i < 2 ? b.front : b.back, i < 2, side, b.leg, b.low));
  trunk.add(new Kit().soft(b.spine, b.coat, { sides: 22, steps: 5, fuzz: 0.035 }).build(), neck, ...legs.map((l) => l.upper));
  const tail = b.tail && part(b.tail.kit, ...b.tail.at);
  if (tail) trunk.add(tail);
  let phase = Math.random() * 6;
  let going = 0;
  const self = Math.random() * 10;
  return {
    root,
    animate(dt, time, speed) {
      going += (Math.min(1, speed / 1.5) - going) * Math.min(1, dt * 6);
      const run = b.hop ? 1 : Math.max(0, Math.min(1, (speed - 3) / 3));
      phase += dt * (speed > 0.1 ? (4 + speed * 1.1) * (b.pace ?? 1) : 0);
      stride(legs, phase, going * (0.4 + run * 0.35), run);
      const lift = b.hop ? Math.max(0, Math.sin(phase)) * 0.26 : Math.abs(Math.sin(phase)) * (0.02 + run * 0.05);
      trunk.position.y = lift * going;
      trunk.rotation.x = Math.sin(phase + 0.8) * (b.hop ? 0.22 : 0.07 * run) * going;
      const idle = 1 - going;
      neck.rotation.y = idle * Math.max(-0.7, Math.min(0.7, Math.sin(time * 0.6 + self) * 0.8));
      neck.rotation.x = idle * Math.max(0, Math.sin(time * 0.37 + self)) * 0.4;
      if (tail) tail.rotation.y = Math.sin(time * 1.3 + self) * 0.25 * idle + Math.sin(phase) * 0.12 * going;
    },
  };
}

const eyes = (k: Kit, x: number, y: number, z: number, r: number, iris = 0x140f10): Kit => {
  for (const e of [-1, 1]) {
    k.ball(r, iris, e * x, y, z, { of: 'skin' });
    if (iris !== 0x140f10) k.ball(r * 0.5, 0x0c0a0c, e * (x + r * 0.45), y, z + r * 0.62);
    k.ball(r * 0.24, 0xffffff, e * (x + r * 0.5), y + r * 0.45, z + r * 0.7, { finish: 'glow' });
  }
  return k;
};

function owl(): Critter {
  const root = new THREE.Group();
  const gray = 0x8a848c;
  const pale = 0xc9c4c8;
  // The dead tree it hunts from
  const snag = new Kit().soft([[0, -0.3, 0, 0.36, 0.36], [0.03, 0.6, 0, 0.25, 0.25], [0, 1.6, 0.03, 0.2, 0.2], [0.02, 2.48, 0, 0.17, 0.17]], 0x5b4a45, { of: 'wood', ref: 'z', sides: 10, fuzz: 0.12, snow: true });
  for (const [y, a, l] of [[1.7, 0.2, 1.0], [1.15, 3.0, 0.8], [2.0, 4.4, 0.55]]) snag.soft([[0, y, 0, 0.08, 0.08], [Math.cos(a) * l * 0.5, y + l * 0.22, Math.sin(a) * l * 0.5, 0.055, 0.055], [Math.cos(a) * l, y + l * 0.62, Math.sin(a) * l, 0.02, 0.02]], 0x5b4a45, { of: 'wood', sides: 7 });
  root.add(snag.build());
  const barred: Paint = (t, _u, side) => (Math.sin(t * 34 + side * 3) > 0.2 ? gray : pale);
  const bird = part(new Kit()
    .soft([[0, -0.02, 0, 0.12, 0.12], [0, 0.12, 0, 0.27, 0.25], [0, 0.36, 0, 0.33, 0.3], [0, 0.6, 0, 0.31, 0.28], [0, 0.8, 0, 0.28, 0.25], [0, 0.95, 0, 0.18, 0.16]], barred, { ref: 'z', sides: 28, steps: 8, fuzz: 0.03 })
    .ball(0.075, pale, -0.1, 0.02, 0.17, { of: 'fur', sy: 0.7, sz: 1.2 }).ball(0.075, pale, 0.1, 0.02, 0.17, { of: 'fur', sy: 0.7, sz: 1.2 })
    .soft([[-0.27, 0.66, -0.02, 0.05, 0.13], [-0.34, 0.4, -0.05, 0.06, 0.18], [-0.27, 0.08, -0.12, 0.03, 0.09]], barred, { ref: 'z', sides: 10 }).soft([[0.27, 0.66, -0.02, 0.05, 0.13], [0.34, 0.4, -0.05, 0.06, 0.18], [0.27, 0.08, -0.12, 0.03, 0.09]], barred, { ref: 'z', sides: 10 })
    .soft([[0, 0.08, -0.16, 0.13, 0.04], [0, -0.3, -0.24, 0.1, 0.025]], barred, { ref: 'z', sides: 10 }), 0, 2.52, 0);
  const faceKit = new Kit().soft([[0, -0.18, 0, 0.2, 0.18], [0, 0.0, 0, 0.33, 0.27], [0, 0.18, 0, 0.32, 0.26], [0, 0.34, -0.02, 0.16, 0.14]], (_t, _u, side) => (Math.abs(side) > 0.8 ? 0x6c6670 : gray), { ref: 'z', sides: 28, steps: 6, fuzz: 0.02 });
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) faceKit.cyl(0.165 - i * 0.037, 0.165 - i * 0.037, 0.012, i % 2 ? 0x77717a : 0xd6d1d4, e * 0.125, 0.08, 0.232 + i * 0.01, { rx: Math.PI / 2, ry: e * 0.22, of: 'fur' }, 20);
  eyes(faceKit, 0.108, 0.1, 0.268, 0.036, 0xffd23c).soft([[0, 0.06, 0.28, 0.022, 0.02], [0, 0.0, 0.31, 0.02, 0.018], [0, -0.05, 0.3, 0.004, 0.004]], 0xe0b84a, { ref: 'z', sides: 8, of: 'skin' })
    .soft([[-0.09, -0.06, 0.25, 0.02, 0.012], [0, -0.09, 0.285, 0.03, 0.012], [0.09, -0.06, 0.25, 0.02, 0.012]], 0xf6f3f2, { sides: 6 });
  const face = part(faceKit, 0, 0.92, 0);
  bird.add(face);
  root.add(bird);
  return { root, animate: (_dt, time) => { face.rotation.y = Math.max(-1.5, Math.min(1.5, Math.sin(time * 0.45) * 2.2)); } };
}

function covey(): Critter {
  const root = new THREE.Group();
  const birds = ([[0, 0, 0.3], [1.1, 0.5, -0.8], [-0.9, 0.8, 1.6], [0.4, -1.1, 2.6]] as const).map(([x, z, ry]) => {
    const g = part(new Kit().soft([[0, 0.27, -0.3, 0.05, 0.03], [0, 0.25, -0.18, 0.14, 0.12], [0, 0.23, 0.02, 0.19, 0.18], [0, 0.28, 0.17, 0.14, 0.15], [0, 0.4, 0.24, 0.075, 0.085], [0, 0.47, 0.28, 0.08, 0.075], [0, 0.465, 0.36, 0.03, 0.03]], 0xf8fafe, { sides: 16, fuzz: 0.05 })
      .soft([[0, 0.265, -0.28, 0.07, 0.025], [0, 0.27, -0.45, 0.08, 0.012]], 0x2a2630, { sides: 8 }).soft([[0, 0.47, 0.35, 0.02, 0.018], [0, 0.455, 0.4, 0.004, 0.004]], 0x2a2630, { of: 'skin', sides: 7 })
      .ball(0.014, 0x1b1619, -0.066, 0.485, 0.32).ball(0.014, 0x1b1619, 0.066, 0.485, 0.32).ball(0.05, 0xf8fafe, -0.07, 0.04, 0.03, { sz: 1.5, sy: 0.7, of: 'fur' }).ball(0.05, 0xf8fafe, 0.07, 0.04, 0.03, { sz: 1.5, sy: 0.7, of: 'fur' })
      .soft([[-0.05, 0.525, 0.3, 0.012, 0.01], [-0.055, 0.54, 0.27, 0.012, 0.01]], 0xd2453a, { sides: 6 }), x, 0, z);
    g.rotation.y = ry;
    root.add(g);
    return g;
  });
  return {
    root,
    animate(_dt, time, speed) {
      birds.forEach((b, i) => {
        b.position.y = speed > 3 ? 0.5 + Math.abs(Math.sin(time * 9 + i)) * 0.7 : 0;
        b.rotation.x = speed > 0.1 ? 0 : Math.max(0, Math.sin(time * 3 + i * 2)) * 0.45;
      });
    },
  };
}

function caribou(): Critter {
  const one = () => {
    const horn = 0xc4ab8c;
    const head = new Kit()
      .soft([[0, 0.02, -0.08, 0.1, 0.12], [0, 0.03, 0.06, 0.115, 0.125], [0, -0.03, 0.22, 0.085, 0.1], [0, -0.1, 0.38, 0.07, 0.078], [0, -0.13, 0.46, 0.06, 0.06], [0, -0.14, 0.5, 0.02, 0.02]], (t, up) => (t > 0.78 ? 0xe9e1d8 : up > 0 ? 0x6e5949 : 0x8a7464), { sides: 16 });
    eyes(head, 0.1, 0.06, 0.13, 0.018);
    for (const e of [-1, 1]) {
      head.soft([[e * 0.09, 0.1, -0.05, 0.03, 0.02], [e * 0.2, 0.15, -0.08, 0.035, 0.018], [e * 0.27, 0.17, -0.09, 0.005, 0.005]], 0x8a7464, { ref: 'z', sides: 8 });
      head.soft([[e * 0.06, 0.12, -0.02, 0.024, 0.024], [e * 0.2, 0.34, -0.22, 0.022, 0.022], [e * 0.42, 0.72, -0.36, 0.02, 0.02], [e * 0.5, 1.05, -0.14, 0.026, 0.02], [e * 0.4, 1.28, 0.14, 0.006, 0.006]], horn, { of: 'wood', sides: 8, steps: 4 });
      for (const [ax, ay, az, bx, by, bz] of [[0.08, 0.18, -0.06, 0.05, 0.3, 0.3], [0.16, 0.3, -0.18, 0.2, 0.5, 0.12], [0.44, 0.78, -0.34, 0.5, 0.95, -0.55], [0.49, 1.0, -0.18, 0.62, 1.25, -0.2], [0.46, 1.15, 0.0, 0.52, 1.42, 0.02]]) head.soft([[e * ax, ay, az, 0.017, 0.017], [(e * (ax + bx)) / 2, (ay + by) / 2 - 0.02, (az + bz) / 2, 0.015, 0.015], [e * bx, by, bz, 0.004, 0.004]], horn, { of: 'wood', sides: 6 });
    }
    return fourLegged({
      spine: [[0, 1.22, -0.78, 0.08, 0.1], [0, 1.2, -0.66, 0.24, 0.26], [0, 1.17, -0.3, 0.28, 0.32], [0, 1.15, 0.1, 0.29, 0.35], [0, 1.2, 0.46, 0.25, 0.34], [0, 1.3, 0.72, 0.17, 0.26], [0, 1.44, 0.95, 0.12, 0.17], [0, 1.52, 1.06, 0.09, 0.1]],
      // Winter bulls wear a white cape and mane
      coat: (t, up) => (t > 0.66 ? (up > 0.75 ? 0xc9bdb0 : 0xeee7de) : t < 0.05 ? 0xf4efe8 : up < -0.35 ? 0xbfb1a3 : up < 0.0 ? 0x5d4a3e : 0x7f6a5a),
      head, neck: [0, 1.53, 1.07],
      tail: { kit: new Kit().soft([[0, 0, 0, 0.05, 0.05], [0, -0.1, -0.05, 0.05, 0.04], [0, -0.18, -0.05, 0.01, 0.01]], 0xf4efe8, { ref: 'z', sides: 8 }), at: [0, 1.28, -0.78] },
      front: { top: 1.02, upper: 0.44, lower: 0.58, x: 0.16, z: 0.46, thigh: 0.14, shin: 0.052, paw: 0.066 }, back: { top: 1.04, upper: 0.44, lower: 0.6, x: 0.16, z: -0.56, thigh: 0.18, shin: 0.054, paw: 0.066 },
      leg: 0x5d4a3e, low: (t) => (t > 0.9 ? 0x2a211e : t > 0.75 ? 0xe0d8ce : 0x4d3d34), pace: 0.7,
    });
  };
  const herd = ([[0, 0, 0, 1], [2.8, -1.4, 0.7, 0.92], [-2.4, -2.2, -0.5, 0.8]] as const).map(([x, z, ry, s]) => {
    const c = one();
    c.root.position.set(x, 0, z);
    c.root.rotation.y = ry;
    c.root.scale.setScalar(s);
    return c;
  });
  const root = new THREE.Group();
  root.add(...herd.map((c) => c.root));
  return { root, animate: (dt, time, speed) => herd.forEach((c, i) => c.animate(dt, time + i * 3, speed)) };
}

export function makeCritter(id: AnimalId): Critter {
  switch (id) {
    case 'hare': {
      const white = 0xf4f6fb;
      const head = new Kit().soft([[0, 0, -0.06, 0.06, 0.065], [0, 0.015, 0.01, 0.078, 0.08], [0, 0, 0.08, 0.056, 0.06], [0, -0.012, 0.13, 0.03, 0.032], [0, -0.012, 0.145, 0.008, 0.008]], white, { sides: 14, fuzz: 0.05 }).ball(0.009, 0xd9a6a0, 0, -0.004, 0.148, { of: 'skin' });
      for (const e of [-1, 1]) head.soft([[e * 0.035, 0.06, -0.03, 0.022, 0.018], [e * 0.07, 0.15, -0.08, 0.036, 0.014], [e * 0.1, 0.235, -0.12, 0.024, 0.01], [e * 0.108, 0.262, -0.13, 0.003, 0.003]], (t) => (t > 0.82 ? 0x2f2a33 : white), { ref: 'z', sides: 9, steps: 4 });
      eyes(head, 0.066, 0.03, 0.055, 0.014);
      return fourLegged({
        spine: [[0, 0.14, -0.26, 0.05, 0.05], [0, 0.18, -0.2, 0.135, 0.15], [0, 0.22, -0.07, 0.15, 0.17], [0, 0.23, 0.07, 0.118, 0.135], [0, 0.29, 0.16, 0.085, 0.095], [0, 0.34, 0.19, 0.06, 0.06]], coat: white, head, neck: [0, 0.38, 0.22],
        tail: { kit: new Kit().ball(0.055, 0xffffff, 0, 0, 0, { of: 'fur' }), at: [0, 0.17, -0.3] },
        front: { top: 0.2, upper: 0.09, lower: 0.12, x: 0.055, z: 0.13, thigh: 0.034, shin: 0.02, paw: 0.026 }, back: { top: 0.15, upper: 0.07, lower: 0.09, x: 0.1, z: -0.1, thigh: 0.075, shin: 0.04, paw: 0.045 }, leg: white, low: white, hop: true,
      });
    }
    case 'fox': {
      const red = 0xb8562a;
      const cream = 0xf4eadd;
      const sock = 0x2c2224;
      const head = new Kit().soft([[0, 0, -0.08, 0.06, 0.06], [0, 0.02, 0.0, 0.095, 0.085], [0, 0.0, 0.08, 0.062, 0.058], [0, -0.02, 0.17, 0.03, 0.03], [0, -0.022, 0.23, 0.018, 0.018]], (t, up, side) => (up < -0.1 || (t > 0.45 && Math.abs(side) > 0.72) ? cream : red), { sides: 16, fuzz: 0.04 }).ball(0.016, 0x17131a, 0, -0.016, 0.24, { of: 'skin' });
      for (const e of [-1, 1]) head.soft([[e * 0.058, 0.07, -0.02, 0.042, 0.02], [e * 0.07, 0.13, -0.025, 0.026, 0.014], [e * 0.076, 0.19, -0.02, 0.003, 0.003]], (t) => (t > 0.5 ? sock : red), { ref: 'z', sides: 9 });
      eyes(head, 0.05, 0.028, 0.092, 0.013, 0xd99a2c);
      return fourLegged({
        spine: [[0, 0.43, -0.36, 0.06, 0.07], [0, 0.41, -0.28, 0.125, 0.135], [0, 0.4, -0.05, 0.128, 0.148], [0, 0.4, 0.17, 0.135, 0.16], [0, 0.47, 0.3, 0.115, 0.13], [0, 0.55, 0.37, 0.08, 0.085]], coat: (t, up) => (up < -0.55 || (t > 0.7 && up < -0.1) ? cream : red), head, neck: [0, 0.58, 0.43],
        tail: { kit: new Kit().soft([[0, 0, 0.04, 0.04, 0.04], [0, -0.05, -0.1, 0.08, 0.08], [0, -0.17, -0.25, 0.115, 0.11], [0, -0.27, -0.42, 0.09, 0.09], [0, -0.3, -0.56, 0.008, 0.008]], (t) => (t > 0.76 ? cream : red), { fuzz: 0.16, steps: 4 }), at: [0, 0.45, -0.36] },
        front: { top: 0.33, upper: 0.15, lower: 0.18, x: 0.07, z: 0.2, thigh: 0.055, shin: 0.025, paw: 0.031 }, back: { top: 0.35, upper: 0.15, lower: 0.2, x: 0.07, z: -0.22, thigh: 0.072, shin: 0.025, paw: 0.031 }, leg: (t) => (t > 0.75 ? sock : red), low: sock,
      });
    }
    case 'lynx': {
      const grey = 0xb2a698;
      const pale = 0xeae3da;
      const ink = 0x1f1a1f;
      const spotty: Paint = (t, up, side) => (up < -0.45 ? pale : Math.sin(t * 41 + side * 7) * Math.sin(up * 9 + t * 13) > 0.72 ? 0x8a7d70 : grey);
      const head = new Kit().soft([[0, 0, -0.09, 0.08, 0.085], [0, 0.02, 0.0, 0.125, 0.115], [0, 0.0, 0.09, 0.09, 0.085], [0, -0.025, 0.14, 0.055, 0.05], [0, -0.03, 0.17, 0.02, 0.02]], (t, up) => (t > 0.62 || up < -0.3 ? pale : grey), { sides: 18 }).ball(0.018, 0xb06a62, 0, -0.008, 0.172, { of: 'skin' });
      for (const e of [-1, 1]) {
        head.soft([[e * 0.075, 0.085, -0.02, 0.045, 0.02], [e * 0.09, 0.15, -0.025, 0.026, 0.013], [e * 0.098, 0.21, -0.02, 0.007, 0.006], [e * 0.1, 0.28, -0.02, 0.003, 0.003]], (t) => (t > 0.55 ? ink : grey), { ref: 'z', sides: 9 });
        head.soft([[e * 0.08, 0.05, 0.0, 0.035, 0.06], [e * 0.098, -0.01, 0.015, 0.034, 0.065], [e * 0.09, -0.07, 0.035, 0.022, 0.042], [e * 0.078, -0.115, 0.045, 0.004, 0.006]], (t) => mixHex(mixHex(grey, pale, (t - 0.15) / 0.4), ink, (t - 0.8) / 0.15), { ref: 'z', fuzz: 0.12, sides: 12, steps: 4 });
      }
      eyes(head, 0.058, 0.035, 0.108, 0.017, 0xc9a84a);
      return fourLegged({
        spine: [[0, 0.68, -0.42, 0.06, 0.07], [0, 0.66, -0.34, 0.13, 0.15], [0, 0.63, -0.08, 0.13, 0.15], [0, 0.61, 0.2, 0.135, 0.16], [0, 0.66, 0.36, 0.105, 0.125], [0, 0.72, 0.45, 0.08, 0.085]], coat: spotty, head, neck: [0, 0.76, 0.48],
        tail: { kit: new Kit().soft([[0, 0, 0.02, 0.04, 0.04], [0, 0.01, -0.07, 0.045, 0.045], [0, 0.0, -0.13, 0.03, 0.03]], (t) => (t > 0.6 ? ink : grey), { sides: 9 }), at: [0, 0.7, -0.43] },
        front: { top: 0.54, upper: 0.24, lower: 0.3, x: 0.08, z: 0.27, thigh: 0.066, shin: 0.042, paw: 0.06 }, back: { top: 0.57, upper: 0.25, lower: 0.32, x: 0.085, z: -0.28, thigh: 0.088, shin: 0.044, paw: 0.064 }, leg: grey, low: pale,
      });
    }
    case 'caribou': return caribou();
    case 'ptarmigan': return covey();
    case 'owl': return owl();
  }
}
