import * as THREE from 'three';
import { Kit, contact, materials, type Paint, type Ring } from './kit';

const pivot = (kit: Kit, x: number, y: number, z: number): THREE.Group => {
  const g = kit.build();
  g.position.set(x, y, z);
  return g;
};

// ------------------------------------------------------------------------------------- gnomes

export interface GnomeLook {
  parka: number;
  hat: number;
  beard?: number;
  trim?: number;
}
export type Pose = 'walk' | 'air' | 'glide' | 'ride' | 'ski' | 'shiver';

export interface Gnome {
  root: THREE.Group;
  lantern: THREE.Group;
  squash: (y: number) => void;
  throwArm: () => void;
  animate: (dt: number, time: number, speed: number, pose: Pose) => void;
}

const dusk = (hex: number, k: number): number => {
  const f = (sh: number) => Math.min(255, Math.round(((hex >> sh) & 255) * k)) << sh;
  return f(16) | f(8) | f(0);
};

/** A knee-high Interior local: trimmed parka with a fur ruff, white bunny boots, a hat that's seen some winters. */
export function makeGnome(look: GnomeLook): Gnome {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const patch = contact(1.25, 1.2);
  root.add(body, patch);
  const fur = look.trim ?? 0xe9ddc9;
  const { parka, hat: wool } = look;
  const deep = dusk(parka, 0.72);

  // Around the hem: a band of rickrack, the way kuspuks and parkas are finished in Alaska.
  const cloth = (): number => parka;
  const torso = new Kit()
    .soft([[0, 0.24, 0, 0.40, 0.38], [0, 0.31, 0, 0.445, 0.42], [0, 0.42, 0, 0.42, 0.39], [0, 0.56, 0, 0.36, 0.33], [0, 0.72, 0, 0.305, 0.275], [0, 0.86, -0.01, 0.24, 0.215], [0, 0.95, -0.02, 0.15, 0.14]], cloth, { of: 'cloth', ref: 'z', sides: 28, steps: 4 })
    .soft([[0, 0.335, 0, 0.449, 0.42], [0, 0.36, 0, 0.446, 0.416], [0, 0.385, 0, 0.44, 0.41], [0, 0.415, 0, 0.432, 0.402]], wool, { of: 'cloth', ref: 'z', sides: 28, steps: 1 })
    .roll(0.405, 0.062, fur, 0, 0.255, 0, { sy: 1.05 })
    // Zip and pockets
    .soft([[0, 0.34, 0.425, 0.022, 0.012], [0, 0.56, 0.34, 0.022, 0.012], [0, 0.84, 0.225, 0.02, 0.012]], deep, { of: 'cloth', sides: 6, ref: 'y' })
    .box(0.13, 0.02, 0.03, deep, -0.2, 0.53, 0.285, { of: 'cloth', ry: -0.6 }).box(0.13, 0.02, 0.03, deep, 0.2, 0.53, 0.285, { of: 'cloth', ry: 0.6 })
    // Hood, thrown back
    .ball(0.265, parka, 0, 1.0, -0.075, { sz: 0.92, sy: 0.98, of: 'cloth' }, 2)
    .roll(0.225, 0.07, fur, 0, 1.0, 0.085, { rx: Math.PI / 2 - 0.12, sx: 1.04 }, 0.7)
    // Face
    .ball(0.225, 0xf0c3a0, 0, 1.02, 0.035, { of: 'skin', sz: 0.95 }, 2)
    .ball(0.062, 0xe08a72, 0, 1.0, 0.262, { of: 'skin' })
    .ball(0.03, 0x1c1518, -0.085, 1.075, 0.222).ball(0.03, 0x1c1518, 0.085, 1.075, 0.222)
    .ball(0.01, 0xffffff, -0.077, 1.086, 0.248, { finish: 'glow' }).ball(0.01, 0xffffff, 0.093, 1.086, 0.248, { finish: 'glow' })
    .ball(0.055, 0xeb9a84, -0.145, 0.995, 0.17, { of: 'skin', sz: 0.5 }).ball(0.055, 0xeb9a84, 0.145, 0.995, 0.17, { of: 'skin', sz: 0.5 });
  for (let i = 0; i < 36; i++) {
    const at = (j: number) => { const a = (j / 36) * Math.PI * 2; return [Math.cos(a) * 0.445, j % 2 ? 0.352 : 0.398, Math.sin(a) * 0.415] as const; };
    torso.bar(...at(i), ...at(i + 1), 0.0095, 0xf6ecd6, { of: 'cloth' });
  }
  for (const e of [-1, 1]) torso.box(0.075, 0.016, 0.02, look.beard ?? 0x6b4a36, e * 0.088, 1.118, 0.222, { rz: e * -0.15, of: 'fur' });
  if (look.beard !== undefined) {
    torso.soft([[0, 1.0, 0.19, 0.16, 0.06], [0, 0.9, 0.245, 0.185, 0.085], [0, 0.78, 0.29, 0.14, 0.075], [0, 0.66, 0.325, 0.075, 0.05], [0, 0.57, 0.33, 0.012, 0.012]], look.beard, { ref: 'z', fuzz: 0.12, sides: 16 });
    for (const e of [-1, 1]) torso.soft([[0, 0.965, 0.262, 0.03, 0.03], [e * 0.075, 0.95, 0.262, 0.036, 0.034], [e * 0.15, 0.965, 0.225, 0.012, 0.012]], dusk(look.beard, 1.06), { ref: 'y', sides: 8 });
  } else torso.soft([[-0.05, 0.945, 0.232, 0.004, 0.004], [0, 0.93, 0.245, 0.009, 0.009], [0.05, 0.945, 0.232, 0.004, 0.004]], 0xa85a48, { of: 'skin', sides: 6 });
  body.add(torso.build());

  // Bunny boots: the fat white rubber ones, good to sixty below.
  const leg = () => new Kit()
    .soft([[0, 0.05, 0, 0.115, 0.11], [0, -0.06, 0, 0.1, 0.1]], 0x4a4250, { of: 'cloth', ref: 'z', sides: 12 })
    .soft([[0, -0.03, 0, 0.115, 0.115], [0, -0.12, 0.0, 0.122, 0.125], [0, -0.2, 0.025, 0.125, 0.15], [0, -0.265, 0.045, 0.13, 0.185]], 0xeceef2, { of: 'paint', ref: 'z', sides: 14 })
    .soft([[0, -0.262, 0.045, 0.134, 0.19], [0, -0.297, 0.045, 0.128, 0.182]], 0x8f8a94, { of: 'paint', ref: 'z', sides: 14, steps: 1 });
  const legL = pivot(leg(), -0.15, 0.3, 0);
  const legR = pivot(leg(), 0.15, 0.3, 0);

  const arm = (e: number) => new Kit()
    .soft([[0, 0.06, 0, 0.085, 0.085], [0, -0.04, 0, 0.112, 0.112], [0, -0.18, 0, 0.1, 0.1], [0, -0.3, 0, 0.098, 0.098]], parka, { of: 'cloth', ref: 'z' })
    .roll(0.09, 0.034, fur, 0, -0.305, 0)
    .soft([[0, -0.31, 0, 0.075, 0.07], [0, -0.38, 0.005, 0.1, 0.085], [0, -0.46, 0.01, 0.085, 0.07], [0, -0.5, 0.01, 0.03, 0.03]], 0x8c5a38, { of: 'cloth', ref: 'z' })
    .soft([[e * -0.05, -0.36, 0.03, 0.035, 0.035], [e * -0.1, -0.42, 0.05, 0.034, 0.034], [e * -0.11, -0.45, 0.055, 0.008, 0.008]], 0x8c5a38, { of: 'cloth', ref: 'z', sides: 8 });
  const armL = pivot(arm(-1), -0.25, 0.8, 0);
  const armR = pivot(arm(1), 0.25, 0.8, 0);
  armL.rotation.z = -0.42;
  armR.rotation.z = 0.42;

  const band = (t: number) => (t > 0.16 && t < 0.235 ? fur : t > 0.285 && t < 0.325 ? fur : wool);
  const hat = pivot(
    new Kit()
      .soft([[0, -0.03, 0, 0.255, 0.25], [0, 0.07, 0, 0.268, 0.262], [0, 0.2, -0.005, 0.218, 0.214], [0, 0.34, -0.03, 0.142, 0.14], [0, 0.45, -0.09, 0.085, 0.085], [0, 0.5, -0.18, 0.052, 0.052], [0, 0.47, -0.26, 0.03, 0.03]], band, { of: 'knit', ref: 'z', sides: 26, steps: 9 })
      .roll(0.25, 0.066, fur, 0, 0.0, 0, { sy: 1.15 }, 0.6)
      .ball(0.085, fur, 0, 0.44, -0.29, { of: 'fur' }),
    0, 1.17, -0.03,
  );
  const scarf = dusk(wool, 1.12);
  body.add(new Kit().roll(0.17, 0.068, scarf, 0, 0.905, 0.005, { of: 'knit', sz: 0.95 }, 0.15).build());
  const tail = pivot(
    new Kit().soft([[0.05, 0.01, 0, 0.07, 0.03], [0.055, 0.0, -0.16, 0.08, 0.022], [0.06, -0.005, -0.34, 0.085, 0.02], [0.06, 0, -0.5, 0.088, 0.018]], (t) => ((t * 7) % 2 > 1 ? scarf : fur), { of: 'knit', sides: 10, steps: 12 })
      .soft([[-0.05, -0.02, 0, 0.066, 0.03], [-0.07, -0.03, -0.14, 0.076, 0.022], [-0.08, -0.03, -0.36, 0.08, 0.018]], (t) => ((t * 5) % 2 > 1 ? scarf : fur), { of: 'knit', sides: 10, steps: 12 }),
    0, 0.89, -0.17,
  );

  const lantern = new Kit()
    .cyl(0.085, 0.1, 0.045, 0x4a3326, 0, -0.76, 0, { of: 'metal' })
    .cyl(0.058, 0.066, 0.15, 0xffc46b, 0, -0.715, 0, { finish: 'glow' })
    .cone(0.105, 0.075, 0x4a3326, 0, -0.565, 0, { of: 'metal' })
    .cyl(0.028, 0.034, 0.03, 0x4a3326, 0, -0.5, 0, { of: 'metal' });
  for (let i = 0; i < 4; i++) lantern.bar(Math.cos(i * 1.571) * 0.085, -0.72, Math.sin(i * 1.571) * 0.085, Math.cos(i * 1.571) * 0.085, -0.56, Math.sin(i * 1.571) * 0.085, 0.008, 0x4a3326, { of: 'metal' });
  const lamp = lantern.build(false);
  lamp.visible = false;
  lamp.position.y = 0.02;
  armL.add(lamp);
  body.add(legL, legR, armL, armR, hat, tail);

  let squash = 1;
  let swing = 0;
  let phase = 0;
  return {
    root,
    lantern: lamp,
    squash: (y) => { squash = y; },
    throwArm: () => { swing = 1; },
    animate(dt, time, speed, pose) {
      patch.visible = pose !== 'air' && pose !== 'glide';
      squash += (1 - squash) * Math.min(1, dt * 10);
      swing = Math.max(0, swing - dt * 3.6);
      const w = 1 / Math.sqrt(squash);
      body.scale.set(w, squash, w);
      phase += dt * (4 + speed * 1.55);
      const ease = Math.min(1, dt * 12);
      const moving = pose === 'walk' && speed > 0.4;
      const s = Math.sin(phase) * (moving ? 0.75 : 0);
      const to = (o: THREE.Object3D, x: number) => { o.rotation.x += (x - o.rotation.x) * ease; };
      to(legL, pose === 'glide' ? 0.6 : pose === 'air' ? -0.5 : s);
      to(legR, pose === 'glide' ? 0.35 : pose === 'air' ? 0.35 : -s);
      const push = pose === 'ski' ? -0.75 + Math.sin(time * 5) * Math.min(0.55, speed * 0.07) : 0;
      if (pose === 'ski') {
        to(armL, push);
        to(armR, push);
      } else {
      to(armL, pose === 'ride' ? -1.25 : pose === 'glide' ? -2.6 : -s * 0.6 - (lamp.visible ? 0.45 : 0));
      to(armR, swing > 0 ? -2.7 + (1 - swing) * 2.4 : pose === 'ride' ? -1.25 : pose === 'glide' ? -2.6 : s * 0.6);
      }
      body.rotation.x += ((pose === 'glide' ? 0.5 : pose === 'ride' ? 0.13 : pose === 'ski' ? 0.24 : moving ? 0.1 : 0) - body.rotation.x) * ease;
      body.position.y = moving ? Math.abs(Math.sin(phase)) * 0.09 : 0;
      body.position.x = pose === 'shiver' ? Math.sin(time * 46) * 0.014 : 0;
      hat.rotation.x = (moving ? Math.sin(phase * 2) * 0.07 : Math.sin(time * 1.7) * 0.03) - Math.min(0.3, speed * 0.014);
      tail.rotation.x = -0.85 + Math.min(0.85, speed * 0.075) + Math.sin(time * (3 + speed)) * 0.09;
      lamp.rotation.x = -armL.rotation.x * 0.0;
    },
  };
}

// ---------------------------------------------------------------------------------------- dogs

export interface DogLook { coat: number; mask: number; harness: number }
export interface Dog {
  root: THREE.Group;
  animate: (dt: number, time: number, speed: number) => void;
}

// ---- anything on four legs

interface Limb { upper: THREE.Group; lower: THREE.Group; front: boolean; side: number }
interface LegShape {
  /** Hip or shoulder height, then lengths down to the knee and from knee to ground. */
  top: number; upper: number; lower: number; x: number; z: number;
  thigh: number; shin: number; paw: number;
}

const mixHex = (a: number, b: number, k: number): number => new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, k))).getHex();
const paintAt = (p: Paint, t: number, up: number, side: number): number => (typeof p === 'number' ? p : p(t, up, side));

/** Two-part legs: front ones fold at the wrist, back ones at the hock, as they do on the real animal. */
function limb(l: LegShape, front: boolean, side: number, coat: Paint, low: Paint, boot?: number): Limb {
  const u = l.upper;
  const d = l.lower;
  const kz = front ? -0.05 * u : 0.24 * u;
  // Legs bend fore and aft, so the rings are strung on the sideways axis to keep them from twisting
  const turned = (r: readonly Ring[]): Ring[] => r.map(([x, y, z, w, h]) => [x, y, z, h, w]);
  const across = (p: Paint): Paint => (typeof p === 'number' ? p : (t, a, b) => p(t, b, a));
  const upper = pivot(new Kit().soft(turned(
    front ? [[side * -0.02, u * 0.24, 0, l.thigh * 0.62, l.thigh * 1.0], [0, -u * 0.12, 0, l.thigh * 0.72, l.thigh * 1.0], [0, -u * 0.6, kz * 0.6, l.shin * 1.35, l.shin * 1.6], [0, -u, kz, l.shin * 1.02, l.shin * 1.1]]
      : [[side * -0.03, u * 0.3, -0.02, l.thigh * 0.7, l.thigh * 1.3], [0, -u * 0.18, 0.03 * u, l.thigh * 0.88, l.thigh * 1.35], [0, -u * 0.62, kz * 0.75, l.thigh * 0.55, l.thigh * 0.8], [0, -u, kz, l.shin * 1.15, l.shin * 1.35]]),
    across(coat), { sides: 12, ref: 'x', steps: 4 }), side * l.x, l.top, l.z);
  const hock = front ? 0 : -0.62 * u;
  // The coat carries on over the joint and changes colour further down
  const shank: Paint = (t, a, b) => mixHex(paintAt(coat, 1, a, b), paintAt(low, t, a, b), (t - 0.12) / 0.3);
  const lowerKit = new Kit().soft(turned(
    front ? [[0, 0.02, 0, l.shin, l.shin * 1.1], [0, -d * 0.45, 0.004, l.shin * 0.82, l.shin * 0.9], [0, -d * 0.86, 0.0, l.shin * 0.84, l.shin * 0.95], [0, -d * 0.95, 0.02, l.paw * 0.8, l.paw]]
      : [[0, 0.02, 0, l.shin * 1.1, l.shin * 1.3], [0, -d * 0.26, hock * 0.7, l.shin * 0.82, l.shin * 0.95], [0, -d * 0.4, hock, l.shin * 0.86, l.shin * 1.1], [0, -d * 0.84, hock * 0.86, l.shin * 0.8, l.shin * 0.85], [0, -d * 0.95, hock * 0.82 + 0.02, l.paw * 0.8, l.paw]]),
    across(shank), { sides: 10, ref: 'x', steps: 5 }).ball(l.shin * 1.12, paintAt(coat, 1, 0, 0), 0, 0, 0, { of: 'fur' });
  const pz = front ? 0.025 : hock * 0.82 + 0.03;
  if (boot === undefined) lowerKit.ball(l.paw, typeof low === 'number' ? low : low(1, 0, 0), 0, -d + l.paw * 0.55, pz, { sy: 0.62, sz: 1.35, of: 'fur' });
  else lowerKit.soft([[0, -d * 0.7, pz - 0.02, l.shin * 1.2, l.shin * 1.25], [0, -d * 0.84, pz - 0.01, l.paw * 0.95, l.paw * 1.0], [0, -d + 0.02, pz + 0.01, l.paw * 1.08, l.paw * 1.4]], boot, { of: 'cloth', sides: 9, ref: 'z' }).box(l.paw * 2.0, 0.018, l.paw * 2.0, 0x2a2630, 0, -d * 0.74, pz - 0.015, { of: 'cloth' });
  const lower = pivot(lowerKit, 0, -u, kz);
  upper.add(lower);
  return { upper, lower, front, side };
}

/** Swing the legs: a diagonal trot that gathers into a gallop. */
function stride(limbs: readonly Limb[], phase: number, swing: number, gallop: number): void {
  limbs.forEach((l, i) => {
    const trot = i === 0 || i === 3 ? 0 : Math.PI;
    const run = l.front ? i * 0.55 : Math.PI * 0.95 + (i - 2) * 0.45;
    const p = phase + trot * (1 - gallop) + run * gallop;
    const s = Math.sin(p);
    // Knees fold while the foot is travelling forward and straighten to take the weight.
    const lift = Math.max(0, Math.cos(p));
    l.upper.rotation.x = -s * swing + (l.front ? 0 : 0.03) * swing;
    l.lower.rotation.x = l.front ? lift * swing * 1.55 : -lift * swing * 0.9 + Math.max(0, -s) * swing * 0.5;
  });
}

export interface DogLook { coat: number; mask: number; harness: number }
export interface Dog {
  root: THREE.Group;
  animate: (dt: number, time: number, speed: number) => void;
}

/** Alaskan husky: lean, deep-chested, dark saddle over a pale belly, in harness and booties. */
export function makeDog(look: DogLook): Dog {
  const root = new THREE.Group();
  const trunk = new THREE.Group();
  const { coat, mask, harness } = look;
  const blend = (k: number) => new THREE.Color(coat).lerp(new THREE.Color(mask), k).getHex();
  const mid = blend(0.45);
  const body: Paint = (t, up, side) => {
    const edge = -0.12 + Math.sin(t * 23 + Math.sign(side) * 1.3) * 0.1 + (t > 0.72 ? 0.25 : 0);
    return mixHex(mask, coat, (up - edge + 0.12) / 0.42);
  };
  trunk.add(
    new Kit()
      .soft([[0, 0.74, -0.6, 0.07, 0.08], [0, 0.715, -0.5, 0.15, 0.165], [0, 0.695, -0.3, 0.155, 0.17], [0, 0.69, -0.08, 0.15, 0.175], [0, 0.665, 0.16, 0.18, 0.225], [0, 0.665, 0.36, 0.18, 0.23], [0, 0.755, 0.47, 0.185, 0.21], [0, 0.86, 0.54, 0.178, 0.178], [0, 0.95, 0.575, 0.145, 0.14], [0, 1.0, 0.59, 0.1, 0.1]], body, { sides: 24, steps: 5, fuzz: 0.05 })
      // X-back harness and tug
      .soft([[0, 0.665, 0.265, 0.19, 0.236], [0, 0.665, 0.315, 0.192, 0.238]], harness, { of: 'cloth', sides: 20, steps: 1 })
      .bar(-0.155, 0.8, 0.28, 0, 0.885, 0.0, 0.021, harness, { of: 'cloth' }).bar(0.155, 0.8, 0.28, 0, 0.885, 0.0, 0.021, harness, { of: 'cloth' })
      .bar(0, 0.885, 0.0, -0.11, 0.835, -0.42, 0.02, harness, { of: 'cloth' }).bar(0, 0.885, 0.0, 0.11, 0.835, -0.42, 0.02, harness, { of: 'cloth' })
      .bar(-0.11, 0.835, -0.42, 0, 0.8, -0.66, 0.018, harness, { of: 'cloth' }).bar(0.11, 0.835, -0.42, 0, 0.8, -0.66, 0.018, harness, { of: 'cloth' })
      .build(),
  );
  // Dark cap, pale cheeks and brows
  const skull: Paint = (t, up, side) => {
    if (t > 0.62) return up > 0.72 ? mid : mask;
    if (up > 0.25 && Math.abs(side) < 0.2 && t > 0.42) return coat;
    if (t > 0.4 && up > 0.1 && Math.abs(side) > 0.3 && Math.abs(side) < 0.75) return mask;
    return up > -0.05 ? coat : mask;
  };
  const headKit = new Kit()
    .soft([[0, 0.0, -0.15, 0.1, 0.1], [0, 0.035, -0.05, 0.15, 0.135], [0, 0.05, 0.045, 0.148, 0.125], [0, 0.015, 0.12, 0.112, 0.1], [0, -0.018, 0.17, 0.07, 0.068], [0, -0.028, 0.235, 0.056, 0.053], [0, -0.028, 0.275, 0.04, 0.036]], skull, { sides: 20, steps: 4 })
    .ball(0.029, 0x17131a, 0, -0.002, 0.284, { sx: 1.15, sy: 0.85, of: 'skin' })
    .soft([[0, -0.066, 0.14, 0.036, 0.016], [0, -0.078, 0.21, 0.036, 0.014], [0, -0.074, 0.25, 0.012, 0.008]], 0x2a1f24, { of: 'skin', sides: 8 })
    .soft([[0, -0.076, 0.16, 0.02, 0.006], [0.006, -0.086, 0.235, 0.022, 0.006], [0.01, -0.104, 0.256, 0.015, 0.005]], 0xd9707a, { of: 'skin', sides: 8 });
  for (const e of [-1, 1]) {
    headKit.ball(0.026, 0x17131a, e * 0.086, 0.07, 0.118, { of: 'skin' }).ball(0.018, coat === 0x23202b || e < 0 ? 0x8fd0ee : 0x8a5a2c, e * 0.0915, 0.072, 0.129, { of: 'skin' }).ball(0.01, 0x0c0a0c, e * 0.0945, 0.073, 0.1405, { of: 'skin' }).ball(0.004, 0xffffff, e * 0.0945, 0.08, 0.148, { finish: 'glow' });
    headKit.soft([[e * 0.082, 0.12, -0.03, 0.06, 0.034], [e * 0.098, 0.19, -0.035, 0.042, 0.024], [e * 0.105, 0.265, -0.03, 0.005, 0.005]], coat, { ref: 'z', sides: 10 });
    headKit.soft([[e * 0.084, 0.135, -0.004, 0.036, 0.012], [e * 0.098, 0.19, -0.013, 0.026, 0.008], [e * 0.104, 0.24, -0.016, 0.004, 0.004]], 0xd9b3a6, { ref: 'z', sides: 8 });
  }
  const head = pivot(headKit, 0, 1.0, 0.625);
  const tail = pivot(
    new Kit().soft([[0, -0.04, 0.08, 0.05, 0.05], [0, 0.03, -0.05, 0.058, 0.06], [0, 0.14, -0.13, 0.072, 0.074], [0, 0.27, -0.16, 0.082, 0.082], [0, 0.4, -0.13, 0.078, 0.078], [0, 0.5, -0.05, 0.055, 0.055], [0, 0.545, 0.04, 0.01, 0.01]], (t) => mixHex(coat, mask, (t - 0.6) / 0.28), { fuzz: 0.12, sides: 14, steps: 5, ref: 'x' }),
    0, 0.77, -0.56,
  );
  const shape = { top: 0.6, upper: 0.26, lower: 0.34, x: 0.115, thigh: 0.082, shin: 0.041, paw: 0.05 };
  const low: Paint = (t) => (t < 0.35 ? mid : mask);
  const legs = [[-1, 0.33, 1], [1, 0.33, 1], [-1, -0.42, 0], [1, -0.42, 0]].map(([side, z, f]) => limb({ ...shape, z: z - (f ? 0 : 0.02), top: f ? 0.6 : 0.62, lower: f ? 0.34 : 0.36, thigh: f ? 0.088 : 0.1 }, f === 1, side, (_t, _u, s2) => (s2 * side > -0.3 ? mid : mask), low, harness));
  trunk.add(head, tail, ...legs.map((l) => l.upper));
  root.add(trunk, contact(0.8, 1.7));

  let phase = Math.random() * 6;
  let going = 0;
  const self = Math.random() * 10;
  return {
    root,
    animate(dt, time, speed) {
      going += (Math.min(1, speed / 1.2) - going) * Math.min(1, dt * 6);
      const run = Math.max(0, Math.min(1, (speed - 5) / 5));
      phase += dt * (speed > 0.15 ? 5.5 + speed * 0.95 : 0);
      stride(legs, phase, going * (0.42 + run * 0.42), run);
      const bob = Math.sin(phase * (run > 0.5 ? 1 : 2));
      trunk.position.y = going * (0.018 + run * 0.05) * (0.5 + 0.5 * bob);
      trunk.rotation.x = Math.sin(phase + 0.7) * 0.085 * run;
      trunk.rotation.z = Math.sin(phase) * 0.02 * going * (1 - run);
      // Standing about: look round, pant, shift weight
      const idle = 1 - going;
      const glance = Math.sin(time * 0.5 + self) + 0.6 * Math.sin(time * 0.83 + self * 2);
      head.rotation.y = idle * Math.max(-0.7, Math.min(0.7, glance * 0.6));
      head.rotation.x = 0.06 + run * 0.2 - Math.sin(phase + 0.7) * 0.1 * run + idle * Math.sin(time * 9 + self) * 0.014;
      head.rotation.z = idle * Math.sin(time * 0.31 + self) * 0.12;
      tail.rotation.z = Math.sin(time * (idle > 0.5 ? 8 : 4) + self) * (idle * 0.32 * (0.6 + 0.4 * Math.sin(time * 0.7 + self)) + 0.08);
      tail.rotation.x = -run * 0.95 + Math.sin(phase * 2) * 0.05 * going;
    },
  };
}

/** Skis and poles, worn by whoever they're added to. */
export function makeSkis(): THREE.Group {
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.box(0.13, 0.04, 1.9, 0xe0a13c, s * 0.17, 0.0, 0.1).box(0.13, 0.04, 0.3, 0xe0a13c, s * 0.17, 0.08, 1.12, { rx: -0.55 });
    k.bar(s * 0.52, 0.78, 0.36, s * 0.6, 0.02, -0.25, 0.02, 0x3a3348).cyl(0.07, 0.07, 0.02, 0xd5382f, s * 0.6, 0.08, -0.22);
  }
  return k.build();
}

/** A basket sled: steam-bent runners, slatted bed, canvas bag lashed down. */
export function makeSled(): THREE.Group {
  const wood = 0xa8703f;
  const cord = 0xe9dfc8;
  const k = new Kit();
  for (const e of [-1, 1]) {
    const x = e * 0.36;
    k.soft([[x, 0.045, -1.28, 0.034, 0.02], [x, 0.03, -0.6, 0.036, 0.022], [x, 0.03, 0.7, 0.036, 0.022], [x * 0.98, 0.09, 1.08, 0.032, 0.02], [x * 0.9, 0.26, 1.34, 0.028, 0.019], [x * 0.78, 0.44, 1.42, 0.024, 0.018]], wood, { of: 'wood', sides: 8, steps: 4 });
    k.box(0.05, 0.012, 1.95, 0xe6e9ef, x, 0.0, -0.2, { of: 'metal' });
    for (const z of [-0.72, -0.05, 0.62]) {
      k.bar(x, 0.05, z, x * 0.94, 0.36, z - 0.03, 0.021, wood);
      k.cyl(0.03, 0.03, 0.045, cord, x * 0.95, 0.315, z - 0.03, { of: 'cloth' });
    }
    // Stanchion up to the handlebar, and the side rail sweeping forward from it
    k.soft([[x, 0.05, -0.98, 0.022, 0.022], [x * 0.96, 0.5, -0.94, 0.022, 0.022], [x * 0.9, 0.9, -1.0, 0.02, 0.02], [x * 0.72, 1.1, -1.05, 0.02, 0.02]], wood, { of: 'wood', sides: 8, ref: 'z' });
    k.soft([[x * 0.94, 0.72, -0.93, 0.017, 0.017], [x * 0.97, 0.63, -0.3, 0.017, 0.017], [x * 0.96, 0.5, 0.45, 0.017, 0.017], [x * 0.88, 0.41, 1.1, 0.017, 0.017]], wood, { of: 'wood', sides: 8 });
    k.box(0.075, 0.03, 0.44, 0x2f2a33, x, 0.075, -1.08, { of: 'cloth' });
  }
  k.soft([[-0.26, 1.1, -1.05, 0.021, 0.021], [0, 1.14, -1.06, 0.022, 0.022], [0.26, 1.1, -1.05, 0.021, 0.021]], wood, { of: 'wood', sides: 8 });
  for (const e of [-1, 1]) k.cyl(0.03, 0.03, 0.17, 0x3a3038, e * 0.17, 1.045, -1.055, { rz: Math.PI / 2, of: 'cloth' });
  // Brush bow
  k.soft([[-0.3, 0.42, 1.38, 0.02, 0.02], [-0.18, 0.46, 1.55, 0.022, 0.022], [0, 0.47, 1.61, 0.022, 0.022], [0.18, 0.46, 1.55, 0.022, 0.022], [0.3, 0.42, 1.38, 0.02, 0.02]], wood, { of: 'wood', sides: 8, steps: 4 });
  for (let i = 0; i < 6; i++) k.box(0.075, 0.022, 1.92, wood, -0.275 + i * 0.11, 0.36, 0.16);
  // Drag brake
  k.box(0.34, 0.02, 0.3, 0x3a3440, 0, 0.12, -0.92, { of: 'metal', rx: -0.18 });
  const bag = 0x7e3340;
  k.soft([[0, 0.5, -0.66, 0.2, 0.09], [0, 0.545, -0.56, 0.3, 0.165], [0, 0.56, -0.1, 0.315, 0.185], [0, 0.55, 0.5, 0.31, 0.17], [0, 0.52, 0.86, 0.25, 0.13], [0, 0.48, 1.0, 0.1, 0.06]], bag, { of: 'cloth', sides: 20, steps: 4 });
  k.soft([[-0.24, 0.79, -0.25, 0.08, 0.075], [-0.2, 0.8, -0.25, 0.115, 0.11], [0.2, 0.8, -0.25, 0.115, 0.11], [0.24, 0.79, -0.25, 0.08, 0.075]], 0x3f6b63, { of: 'cloth', sides: 14 });
  for (const e of [-0.12, 0.12]) k.cyl(0.119, 0.119, 0.03, cord, e, 0.785, -0.25, { rz: Math.PI / 2, of: 'cloth' });
  for (const z of [-0.42, 0.12, 0.62]) k.soft([[-0.325, 0.4, z, 0.014, 0.014], [-0.24, 0.69, z + 0.02, 0.014, 0.014], [0, 0.755 - Math.abs(z) * 0.03, z, 0.014, 0.014], [0.24, 0.69, z - 0.02, 0.014, 0.014], [0.325, 0.4, z, 0.014, 0.014]], cord, { of: 'cloth', sides: 6 });
  return k.build();
}

// --------------------------------------------------------------------------------- wild things

/** Bulls drop their antlers by midwinter, so a December moose is all legs, shoulder and nose. */
export function makeMoose(): { root: THREE.Group; animate: (dt: number, speed: number) => void } {
  const hide = 0x4a3226;
  const dark = 0x33221b;
  const pale = 0x9a8271;
  const root = new THREE.Group();
  const coat: Paint = (_t, up) => (up > 0.55 ? 0x5e4333 : up < -0.5 ? dark : hide);
  root.add(new Kit()
    .soft([[0, 2.42, -1.42, 0.2, 0.24], [0, 2.36, -1.2, 0.42, 0.5], [0, 2.34, -0.7, 0.52, 0.62], [0, 2.32, -0.1, 0.58, 0.74], [0, 2.52, 0.42, 0.54, 0.92], [0, 2.68, 0.8, 0.42, 0.74], [0, 2.72, 1.15, 0.3, 0.44], [0, 2.86, 1.5, 0.22, 0.32]], coat, { sides: 22, steps: 4, fuzz: 0.03 })
    .soft([[0, 2.98, 0.0, 0.1, 0.1], [0, 3.16, 0.42, 0.16, 0.2], [0, 3.1, 0.85, 0.12, 0.14], [0, 3.08, 1.25, 0.07, 0.07]], 0x6b5040, { fuzz: 0.2, sides: 12 })
    .soft([[0, 2.44, -1.42, 0.05, 0.05], [0, 2.26, -1.52, 0.05, 0.04]], dark, { sides: 8, ref: 'z' }).build());
  const head = pivot(new Kit()
    .soft([[0, 0.1, -0.2, 0.2, 0.24], [0, 0.12, 0.05, 0.23, 0.25], [0, 0.02, 0.32, 0.165, 0.2], [0, -0.1, 0.56, 0.135, 0.175], [0, -0.22, 0.8, 0.185, 0.225], [0, -0.38, 1.0, 0.215, 0.24], [0, -0.55, 1.1, 0.16, 0.15], [0, -0.64, 1.12, 0.04, 0.04]], (t, up) => (t > 0.72 ? pale : up > 0.2 ? 0x5e4333 : hide), { sides: 18, steps: 4 })
    .soft([[0, -0.1, 0.08, 0.05, 0.08], [0, -0.42, 0.1, 0.07, 0.09], [0, -0.7, 0.14, 0.02, 0.02]], dark, { ref: 'z', fuzz: 0.25, sides: 10 })
    .ball(0.034, 0x0f0a09, -0.19, 0.1, 0.24, { of: 'skin' }).ball(0.034, 0x0f0a09, 0.19, 0.1, 0.24, { of: 'skin' })
    .ball(0.035, dark, -0.1, -0.36, 1.19, { of: 'skin' }).ball(0.035, dark, 0.1, -0.36, 1.19, { of: 'skin' })
    .soft([[-0.17, 0.26, -0.06, 0.07, 0.05], [-0.38, 0.42, -0.1, 0.1, 0.045], [-0.6, 0.5, -0.12, 0.015, 0.015]], hide, { ref: 'z', sides: 10 })
    .soft([[0.17, 0.26, -0.06, 0.07, 0.05], [0.38, 0.42, -0.1, 0.1, 0.045], [0.6, 0.5, -0.12, 0.015, 0.015]], hide, { ref: 'z', sides: 10 }), 0, 2.96, 1.55);
  root.add(head);
  const low: Paint = (t) => (t < 0.16 ? hide : t > 0.93 ? 0x1c1412 : pale);
  const legs = [[-1, 0.62, 1], [1, 0.62, 1], [-1, -1.05, 0], [1, -1.05, 0]].map(([side, z, f]) => limb({ top: 2.0, upper: 0.94, lower: 1.06, x: 0.29, z, thigh: f ? 0.22 : 0.27, shin: 0.085, paw: 0.1 }, f === 1, side, hide, low));
  legs.forEach((l) => root.add(l.upper));
  root.add(contact(2.2, 4.2));
  let phase = 0;
  let going = 0;
  let clock = Math.random() * 20;
  return {
    root,
    animate(dt, speed) {
      clock += dt;
      going += (Math.min(1, speed) - going) * Math.min(1, dt * 3);
      phase += dt * speed * 2.1;
      stride(legs, phase, going * 0.36, 0);
      head.rotation.x = 0.12 + Math.sin(phase * 2) * 0.03 * going + (1 - going) * Math.max(0, Math.sin(clock * 0.35)) * 0.5;
      head.rotation.y = (1 - going) * Math.sin(clock * 0.23) * 0.35;
    },
  };
}

export function makeRaven(): { root: THREE.Group; bell: THREE.Object3D; animate: (time: number, flying: boolean) => void } {
  const black = 0x12131f;
  const sheen = 0x27325c;
  const root = new THREE.Group();
  root.add(new Kit()
    .soft([[0, 0.24, -0.34, 0.06, 0.05], [0, 0.27, -0.2, 0.13, 0.12], [0, 0.31, 0.0, 0.17, 0.17], [0, 0.36, 0.16, 0.15, 0.16], [0, 0.46, 0.26, 0.1, 0.11], [0, 0.53, 0.32, 0.105, 0.1], [0, 0.53, 0.4, 0.075, 0.07], [0, 0.515, 0.45, 0.04, 0.04]], (_t, up) => (up > 0.4 ? sheen : black), { sides: 16, steps: 4, fuzz: 0.04 })
    .soft([[0, 0.515, 0.43, 0.035, 0.036], [0, 0.505, 0.54, 0.024, 0.028], [0, 0.475, 0.63, 0.005, 0.006]], 0x121017, { of: 'skin', sides: 10 })
    .soft([[0, 0.25, -0.28, 0.06, 0.03], [0, 0.225, -0.48, 0.1, 0.018], [0, 0.205, -0.64, 0.06, 0.01]], black, { sides: 10 })
    .soft([[0, 0.42, 0.34, 0.05, 0.02], [0, 0.36, 0.33, 0.06, 0.03], [0, 0.3, 0.28, 0.02, 0.02]], black, { ref: 'z', fuzz: 0.4, sides: 10 })
    .ball(0.017, 0x0a080c, -0.082, 0.55, 0.375, { of: 'skin' }).ball(0.017, 0x0a080c, 0.082, 0.55, 0.375, { of: 'skin' }).ball(0.006, 0xffffff, -0.093, 0.556, 0.382, { finish: 'glow' }).ball(0.006, 0xffffff, 0.093, 0.556, 0.382, { finish: 'glow' })
    .bar(-0.06, 0.2, 0.02, -0.07, 0.0, 0.05, 0.013, 0x121017).bar(0.06, 0.2, 0.02, 0.07, 0.0, 0.05, 0.013, 0x121017)
    .build());
  const wing = (e: number) => {
    const k = new Kit().soft([[0, 0, 0.02, 0.03, 0.18], [e * 0.3, 0.02, 0.03, 0.022, 0.19], [e * 0.55, 0.01, -0.02, 0.014, 0.15]], black, { ref: 'z', sides: 12 });
    // Fingered primaries
    for (let i = 0; i < 6; i++) k.soft([[e * 0.5, 0.005, 0.1 - i * 0.045, 0.012, 0.028], [e * (0.92 - i * 0.045), 0.02, 0.07 - i * 0.085, 0.008, 0.03], [e * (1.05 - i * 0.07), 0.03, 0.02 - i * 0.1, 0.003, 0.006]], i % 2 ? sheen : black, { ref: 'z', sides: 6 });
    const g = pivot(k, e * 0.11, 0.4, 0.04);
    root.add(g);
    return g;
  };
  // Folded, the feathers lie shut along the back
  const rest = new Kit();
  for (const e of [-1, 1]) {
    rest.soft([[e * 0.12, 0.42, 0.16, 0.03, 0.06], [e * 0.185, 0.36, 0.02, 0.035, 0.12], [e * 0.15, 0.3, -0.2, 0.028, 0.085], [e * 0.07, 0.255, -0.44, 0.012, 0.03]], black, { sides: 12, steps: 4 });
    for (let i = 0; i < 4; i++) rest.soft([[e * 0.19, 0.39 - i * 0.04, -0.02, 0.02, 0.018], [e * (0.165 - i * 0.004), 0.33 - i * 0.022, -0.24, 0.018, 0.018], [e * 0.06, 0.262 - i * 0.008, -0.54 + i * 0.05, 0.005, 0.005]], i % 2 ? black : sheen, { sides: 6 });
  }
  const folded = rest.build();
  root.add(folded);
  const l = wing(-1);
  const r = wing(1);
  const bell = new Kit().soft([[0, 0.11, 0, 0.03, 0.03], [0, 0.07, 0, 0.07, 0.07], [0, -0.04, 0, 0.085, 0.085], [0, -0.1, 0, 0.13, 0.13]], 0xffcf5c, { finish: 'glow', ref: 'z', sides: 16 }).ball(0.035, 0xffe6a0, 0, -0.12, 0, { finish: 'glow' }).build(false);
  bell.position.set(0, 0.4, 0.62);
  root.add(bell);
  return {
    root, bell,
    animate(time, flying) {
      const beat = Math.sin(time * 13);
      folded.visible = !flying;
      l.visible = r.visible = flying;
      l.rotation.z = -beat * 0.75;
      r.rotation.z = beat * 0.75;
      root.rotation.x = flying ? 0 : Math.max(0, Math.sin(time * 2.1)) * 0.25;
    },
  };
}

export const snowballMesh = (): THREE.Mesh => {
  const m = new THREE.Mesh(new Kit().ball(0.16, 0xffffff, 0, 0, 0, { of: 'snow' }).geometry(), materials.solid);
  m.castShadow = true;
  return m;
};

export { limb, mixHex, stride, type Limb, type LegShape };
