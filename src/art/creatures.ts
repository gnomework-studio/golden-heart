import * as THREE from 'three';
import { Kit, materials } from './kit';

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

/** A knee-high Interior local: parka with a fur ruff, white bunny boots, pointy wool hat. */
export function makeGnome(look: GnomeLook): Gnome {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = look.trim ?? 0xe9ddc9;

  const torso = new Kit()
    .cone(0.44, 0.86, look.parka, 0, 0.26, 0, undefined, 12)
    .cyl(0.43, 0.46, 0.11, fur, 0, 0.24, 0, undefined, 12)
    .box(0.05, 0.34, 0.03, fur, 0, 0.36, 0.34, { rx: -0.42 })
    .ball(0.255, 0xf2c9a8, 0, 1.03, 0, undefined, 2)
    .ball(0.29, look.parka, 0, 1.0, -0.09, { sz: 0.9 }, 2)
    .ball(0.07, 0xe58f78, 0, 1.0, 0.26)
    .ball(0.034, 0x221a1c, -0.095, 1.07, 0.225)
    .ball(0.034, 0x221a1c, 0.095, 1.07, 0.225)
    .ball(0.05, 0xf0a08c, -0.16, 0.985, 0.19, { sz: 0.5 })
    .ball(0.05, 0xf0a08c, 0.16, 0.985, 0.19, { sz: 0.5 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    torso.ball(0.085, fur, Math.cos(a) * 0.27, 0.99 + Math.sin(a) * 0.25, -0.02 - Math.abs(Math.sin(a)) * 0.02);
  }
  if (look.beard !== undefined) torso.cone(0.19, 0.36, look.beard, 0, 0.62, 0.2, { rx: Math.PI - 0.12 }, 8);
  body.add(torso.build());

  const leg = () => new Kit().cyl(0.09, 0.11, 0.18, 0x4a4250, 0, -0.16).box(0.2, 0.15, 0.32, 0xeceff2, 0, -0.28, 0.05);
  const legL = pivot(leg(), -0.15, 0.3, 0);
  const legR = pivot(leg(), 0.15, 0.3, 0);

  const arm = () => new Kit().cyl(0.075, 0.1, 0.34, look.parka, 0, -0.34).ball(0.105, 0xb5473a, 0, -0.38, 0);
  const armL = pivot(arm(), -0.27, 0.84, 0);
  const armR = pivot(arm(), 0.27, 0.84, 0);
  armL.rotation.z = -0.42;
  armR.rotation.z = 0.42;

  const hat = pivot(
    new Kit()
      .cyl(0.27, 0.3, 0.12, fur, 0, 0, 0, undefined, 12)
      .cone(0.27, 0.52, look.hat, 0, 0.09, 0, undefined, 10)
      .ball(0.095, fur, 0, 0.62, -0.02),
    0, 1.17, -0.03,
  );
  const tail = pivot(new Kit().box(0.15, 0.05, 0.5, look.hat, 0, 0, -0.25), 0, 0.84, -0.2);

  const lantern = new Kit()
    .cyl(0.08, 0.1, 0.05, 0x3b2c2a, 0, -0.62)
    .cyl(0.07, 0.07, 0.15, 0xffc46b, 0, -0.57, 0, { finish: 'glow' })
    .cone(0.11, 0.09, 0x3b2c2a, 0, -0.42)
    .build(false);
  lantern.visible = false;
  armL.add(lantern);
  body.add(legL, legR, armL, armR, hat, tail);

  let squash = 1;
  let swing = 0;
  let phase = 0;
  return {
    root,
    lantern,
    squash: (y) => { squash = y; },
    throwArm: () => { swing = 1; },
    animate(dt, time, speed, pose) {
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
      to(armL, pose === 'ride' ? -1.25 : pose === 'glide' ? -2.6 : -s * 0.6 - (lantern.visible ? 0.45 : 0));
      to(armR, swing > 0 ? -2.7 + (1 - swing) * 2.4 : pose === 'ride' ? -1.25 : pose === 'glide' ? -2.6 : s * 0.6);
      }
      body.rotation.x += ((pose === 'glide' ? 0.5 : pose === 'ride' ? 0.13 : pose === 'ski' ? 0.24 : moving ? 0.1 : 0) - body.rotation.x) * ease;
      body.position.y = moving ? Math.abs(Math.sin(phase)) * 0.09 : 0;
      body.position.x = pose === 'shiver' ? Math.sin(time * 46) * 0.014 : 0;
      hat.rotation.x = (moving ? Math.sin(phase * 2) * 0.07 : Math.sin(time * 1.7) * 0.03) - Math.min(0.3, speed * 0.014);
      tail.rotation.x = -0.85 + Math.min(0.85, speed * 0.075) + Math.sin(time * (3 + speed)) * 0.09;
      lantern.rotation.x = -armL.rotation.x;
    },
  };
}

// ---------------------------------------------------------------------------------------- dogs

export interface DogLook { coat: number; mask: number; harness: number }
export interface Dog {
  root: THREE.Group;
  animate: (dt: number, time: number, speed: number) => void;
}

/** Alaskan husky in harness and booties. */
export function makeDog(look: DogLook): Dog {
  const root = new THREE.Group();
  const trunk = new THREE.Group();
  const { coat, mask, harness } = look;
  trunk.add(
    new Kit()
      .ball(0.27, coat, 0, 0.66, 0.24, { sz: 1.15 })
      .ball(0.235, coat, 0, 0.67, -0.08, { sz: 1.35 })
      .ball(0.22, coat, 0, 0.67, -0.4, { sz: 1.1 })
      .ball(0.2, mask, 0, 0.56, 0.3, { sz: 1.1 })
      .cyl(0.275, 0.275, 0.07, harness, 0, 0.63, 0.12, { rx: Math.PI / 2 - 0.25 }, 12)
      .bar(-0.23, 0.72, 0.1, -0.05, 0.86, -0.6, 0.025, harness)
      .bar(0.23, 0.72, 0.1, 0.05, 0.86, -0.6, 0.025, harness)
      .build(),
  );
  const head = pivot(
    new Kit()
      .ball(0.2, coat, 0, 0.1, 0.06)
      .ball(0.155, mask, 0, 0.05, 0.13)
      .box(0.14, 0.12, 0.22, mask, 0, -0.04, 0.26)
      .ball(0.045, 0x1d1719, 0, 0.06, 0.38)
      .ball(0.027, 0x74c5ea, -0.085, 0.14, 0.235)
      .ball(0.027, 0x74c5ea, 0.085, 0.14, 0.235)
      .cone(0.075, 0.18, coat, -0.12, 0.22, 0.02, undefined, 4)
      .cone(0.075, 0.18, coat, 0.12, 0.22, 0.02, undefined, 4),
    0, 0.84, 0.44,
  );
  const tail = pivot(
    new Kit().bar(0, 0, 0, 0, 0.24, -0.16, 0.075, coat).bar(0, 0.24, -0.16, 0, 0.37, 0.02, 0.085, coat).ball(0.09, mask, 0, 0.36, 0.05),
    0, 0.76, -0.58,
  );
  const legs = [[-0.13, 0.28], [0.13, 0.28], [-0.13, -0.42], [0.13, -0.42]].map(([x, z]) =>
    pivot(new Kit().cyl(0.065, 0.05, 0.44, coat, 0, -0.44).cyl(0.062, 0.068, 0.14, harness, 0, -0.53), x, 0.53, z),
  );
  trunk.add(head, tail, ...legs);
  root.add(trunk);

  let phase = Math.random() * 6;
  return {
    root,
    animate(dt, time, speed) {
      phase += dt * (3 + speed * 1.15);
      const run = Math.min(1, speed / 7);
      const swing = speed > 0.3 ? 0.35 + run * 0.6 : 0;
      legs.forEach((leg, i) => {
        // Trot at low speed; front and back pairs gather into a lope as the team opens up.
        const trot = i === 0 || i === 3 ? 0 : Math.PI;
        const lope = i < 2 ? i * 0.5 : Math.PI + (i - 2) * 0.5;
        leg.rotation.x = Math.sin(phase + trot * (1 - run) + lope * run) * swing;
      });
      trunk.position.y = Math.abs(Math.sin(phase)) * 0.09 * run;
      trunk.rotation.x = Math.sin(phase + 0.6) * 0.07 * run;
      head.rotation.y = speed < 0.5 ? Math.sin(time * 0.7 + phase) * 0.4 : 0;
      head.rotation.x = -0.05 + run * 0.12;
      tail.rotation.z = Math.sin(time * (speed < 0.5 ? 9 : 5) + phase) * (speed < 0.5 ? 0.4 : 0.12);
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

export function makeSled(): THREE.Group {
  const wood = 0xa8703f;
  const k = new Kit();
  for (const x of [-0.36, 0.36]) {
    k.box(0.07, 0.06, 2.3, 0xc9ced6, x, 0, -0.1);
    k.bar(x, 0.03, 1.05, x * 0.8, 0.42, 1.45, 0.035, wood);
    for (const z of [-0.7, 0, 0.7]) k.bar(x, 0.05, z, x, 0.36, z, 0.03, wood);
    k.bar(x, 0.36, -0.7, x * 0.9, 1.14, -0.98, 0.032, wood);
    k.bar(x, 0.36, 0.9, x, 0.68, -0.8, 0.026, wood);
  }
  k.box(0.8, 0.05, 1.7, wood, 0, 0.35, 0.12)
    .bar(-0.33, 1.14, -0.98, 0.33, 1.14, -0.98, 0.036, wood)
    .bar(-0.29, 0.42, 1.45, 0.29, 0.42, 1.45, 0.035, wood)
    .box(0.62, 0.32, 0.95, 0x8d3b46, 0, 0.4, 0.2)
    .box(0.66, 0.05, 0.12, 0xe8c16a, 0, 0.72, 0.38)
    .box(0.66, 0.05, 0.12, 0xe8c16a, 0, 0.72, -0.02);
  return k.build();
}

// --------------------------------------------------------------------------------- wild things

/** Bulls drop their antlers by midwinter, so a December moose is all legs and nose. */
export function makeMoose(): { root: THREE.Group; animate: (dt: number, speed: number) => void } {
  const hide = 0x55392c;
  const pale = 0x8d7462;
  const root = new THREE.Group();
  root.add(
    new Kit()
      .ball(0.86, hide, 0, 2.5, 0.35, { sy: 1.05, sz: 1.2 })
      .ball(0.76, hide, 0, 2.35, -0.75, { sz: 1.2 })
      .ball(0.5, 0x463025, 0, 3.12, 0.5)
      .bar(0, 2.8, 1.0, 0, 3.05, 1.75, 0.33, hide)
      .box(0.46, 0.48, 1.0, hide, 0, 2.85, 2.15, { rx: 0.42 })
      .ball(0.29, pale, 0, 2.76, 2.6)
      .bar(0, 2.6, 1.5, 0, 2.2, 1.55, 0.09, 0x3a2720)
      .cone(0.13, 0.42, hide, -0.32, 3.3, 1.7, { rz: 0.8 }, 5)
      .cone(0.13, 0.42, hide, 0.32, 3.3, 1.7, { rz: -0.8 }, 5)
      .ball(0.05, 0x120c0b, -0.24, 3.12, 2.1)
      .ball(0.05, 0x120c0b, 0.24, 3.12, 2.1)
      .build(),
  );
  const legs = [[-0.42, 0.85], [0.42, 0.85], [-0.4, -1.15], [0.4, -1.15]].map(([x, z]) => {
    const g = pivot(new Kit().cyl(0.2, 0.11, 1.0, hide, 0, -0.95).cyl(0.1, 0.09, 1.05, pale, 0, -1.95), x, 2.0, z);
    root.add(g);
    return g;
  });
  let phase = 0;
  return {
    root,
    animate(dt, speed) {
      phase += dt * speed * 1.9;
      legs.forEach((l, i) => { l.rotation.x = Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.42 * Math.min(1, speed); });
    },
  };
}

export function makeRaven(): { root: THREE.Group; bell: THREE.Object3D; animate: (time: number, flying: boolean) => void } {
  const black = 0x26222f;
  const root = new THREE.Group();
  root.add(
    new Kit()
      .ball(0.24, black, 0, 0.3, 0, { sz: 1.5 })
      .ball(0.16, black, 0, 0.52, 0.28)
      .cone(0.07, 0.24, 0x15131a, 0, 0.38, 0.48, { rx: Math.PI / 2 }, 5)
      .box(0.2, 0.04, 0.36, black, 0, 0.24, -0.46)
      .ball(0.025, 0xdedbe8, -0.1, 0.57, 0.38)
      .ball(0.025, 0xdedbe8, 0.1, 0.57, 0.38)
      .build(),
  );
  const wing = (s: number) => {
    const g = pivot(new Kit().box(0.75, 0.04, 0.42, black, s * 0.38, 0, 0).box(0.35, 0.03, 0.28, black, s * 0.85, 0, -0.06), s * 0.12, 0.38, 0);
    root.add(g);
    return g;
  };
  const l = wing(-1);
  const r = wing(1);
  const bell = new Kit().ball(0.15, 0xffcf5c, 0, 0, 0, { finish: 'glow' }).build(false);
  bell.position.set(0, 0.42, 0.68);
  root.add(bell);
  return {
    root, bell,
    animate(time, flying) {
      const a = flying ? Math.sin(time * 17) * 0.8 : 1.35;
      l.rotation.z = flying ? a : a;
      r.rotation.z = flying ? -a : -a;
      root.rotation.x = flying ? 0 : Math.max(0, Math.sin(time * 2.1)) * 0.25;
    },
  };
}

export const snowballMesh = (): THREE.Mesh => {
  const m = new THREE.Mesh(new Kit().ball(0.16, 0xffffff).geometry(), materials.solid);
  m.castShadow = true;
  return m;
};
