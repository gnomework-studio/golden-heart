import * as THREE from 'three';
import { Kit } from './kit';
import type { AnimalId } from '../world/geography';

export interface Critter { root: THREE.Group; animate: (dt: number, time: number, speed: number) => void }

interface Build {
  coat: number; belly: number; dark: number;
  /** Body length, girth and leg height, in metres. */
  long: number; round: number; leg: number;
  ear: [radius: number, height: number, tip: number];
  snout: number;
}

const part = (k: Kit, x: number, y: number, z: number): THREE.Group => {
  const g = k.build();
  g.position.set(x, y, z);
  return g;
};

function fourLegged(b: Build, extra: (body: Kit, head: Kit) => void, hop: boolean): Critter {
  const root = new THREE.Group();
  const y = b.leg + b.round * 0.8;
  const body = new Kit()
    .ball(b.round, b.coat, 0, y, b.long * 0.28, { sz: 1.25 })
    .ball(b.round * 1.04, b.coat, 0, y, -b.long * 0.24, { sz: 1.3 })
    .ball(b.round * 0.8, b.belly, 0, y - b.round * 0.36, b.long * 0.1, { sz: 1.7 });
  const r = b.round * 0.74;
  const head = new Kit()
    .ball(r, b.coat)
    .cone(r * 0.62, b.snout * 1.6, b.belly, 0, -b.snout * 0.8 - r * 0.15, r * 0.55, { rx: Math.PI / 2 }, 6)
    .ball(r * 0.2, 0x1b1619, 0, -r * 0.12, r * 0.6 + b.snout * 0.9);
  for (const s of [-1, 1]) {
    head.ball(r * 0.15, 0x1b1619, s * r * 0.48, r * 0.3, r * 0.76);
    head.cone(b.ear[0], b.ear[1], b.coat, s * r * 0.52, r * 0.6, -r * 0.1, { rz: -s * 0.16 }, 5);
    head.cone(b.ear[0] * 0.5, b.ear[1] * 0.34, b.ear[2], s * r * 0.52 + s * b.ear[1] * 0.07, r * 0.6 + b.ear[1] * 0.7, -r * 0.1, { rz: -s * 0.16 }, 5);
  }
  extra(body, head);
  const neck = part(head, 0, y + b.round * 0.75, b.long * 0.28 + b.round * 1.15);
  const legs = ([[-1, 1], [1, 1], [-1, -1], [1, -1]] as const).map(([sx, sz]) =>
    part(new Kit().cyl(b.round * 0.26, b.round * 0.18, b.leg, b.dark, 0, -b.leg), sx * b.round * 0.52, b.leg, sz * b.long * 0.34));
  const trunk = new THREE.Group();
  trunk.add(body.build(), neck, ...legs);
  root.add(trunk);
  let phase = 0;
  return {
    root,
    animate(dt, time, speed) {
      phase += dt * (speed > 0.1 ? 3 + speed * (1.2 / Math.max(0.3, b.leg)) * 0.5 : 0);
      const go = Math.min(1, speed / 2);
      legs.forEach((l, i) => { l.rotation.x = Math.sin(phase + (hop ? (i < 2 ? 0 : Math.PI) : i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 * go; });
      trunk.position.y = Math.abs(Math.sin(phase * (hop ? 0.5 : 1))) * (hop ? 0.3 : 0.04) * go;
      neck.rotation.y = speed < 0.1 ? Math.sin(time * 0.6) * 0.5 : 0;
      neck.rotation.x = speed < 0.1 ? Math.max(0, Math.sin(time * 0.37)) * 0.35 : 0;
    },
  };
}

function owl(): Critter {
  const root = new THREE.Group();
  const gray = 0x857f88;
  // The dead tree it hunts from
  root.add(new Kit().cyl(0.2, 0.34, 2.7, 0x5b4a45, 0, -0.2).bar(0, 1.7, 0, 0.9, 2.3, 0.2, 0.08, 0x5b4a45).bar(0, 1.2, 0, -0.7, 1.7, -0.1, 0.06, 0x5b4a45).cyl(0.22, 0.24, 0.08, 0xf1f4fb, 0, 2.48).build());
  const bird = part(new Kit().ball(0.36, gray, 0, 0.42, 0, { sy: 1.35 }).ball(0.28, 0xb9b3b8, 0, 0.4, 0.13, { sy: 1.3 })
    .box(0.12, 0.62, 0.4, 0x6b6570, -0.32, 0.1, -0.04, { rz: 0.1 }).box(0.12, 0.62, 0.4, 0x6b6570, 0.32, 0.1, -0.04, { rz: -0.1 }), 0, 2.55, 0);
  const face = part(new Kit().ball(0.34, gray, 0, 0.1, 0, undefined, 2).cyl(0.17, 0.17, 0.05, 0xcfc9cc, -0.13, 0.1, 0.27, { rx: Math.PI / 2 }, 12).cyl(0.17, 0.17, 0.05, 0xcfc9cc, 0.13, 0.1, 0.27, { rx: Math.PI / 2 }, 12)
    .ball(0.055, 0xffd23c, -0.12, 0.14, 0.32).ball(0.055, 0xffd23c, 0.12, 0.14, 0.32).ball(0.028, 0x161216, -0.12, 0.14, 0.365).ball(0.028, 0x161216, 0.12, 0.14, 0.365)
    .cone(0.04, 0.13, 0xe0b84a, 0, -0.03, 0.33, { rx: Math.PI }, 4), 0, 0.93, 0);
  bird.add(face);
  root.add(bird);
  return { root, animate: (_dt, time) => { face.rotation.y = Math.sin(time * 0.45) * 1.5; } };
}

function covey(): Critter {
  const root = new THREE.Group();
  const birds = ([[0, 0, 0.3], [1.1, 0.5, -0.8], [-0.9, 0.8, 1.6], [0.4, -1.1, 2.6]] as const).map(([x, z, ry]) => {
    const g = part(new Kit().ball(0.21, 0xfafcff, 0, 0.25, 0, { sz: 1.35 }).ball(0.12, 0xfafcff, 0, 0.47, 0.2).box(0.14, 0.05, 0.2, 0x2a2630, 0, 0.26, -0.33)
      .cone(0.03, 0.08, 0x2a2630, 0, 0.42, 0.33, { rx: Math.PI / 2 }, 4).ball(0.02, 0x1b1619, -0.07, 0.5, 0.29).ball(0.02, 0x1b1619, 0.07, 0.5, 0.29).box(0.07, 0.02, 0.03, 0xd2453a, 0, 0.57, 0.23), x, 0, z);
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
  const one = () => fourLegged({ coat: 0x8a7464, belly: 0xd9cdc0, dark: 0x51423b, long: 1.35, round: 0.42, leg: 0.85, ear: [0.07, 0.2, 0x51423b], snout: 0.34 }, (body, head) => {
    body.ball(0.4, 0xe6ddd2, 0, 1.3, 0.72, { sy: 1.1 }).ball(0.12, 0xf4efe8, 0, 1.3, -0.86);
    for (const s of [-1, 1]) {
      head.bar(s * 0.1, 0.25, -0.05, s * 0.42, 0.72, -0.3, 0.032, 0xc9b295).bar(s * 0.42, 0.72, -0.3, s * 0.4, 1.12, 0.02, 0.028, 0xc9b295)
        .bar(s * 0.42, 0.72, -0.3, s * 0.62, 0.95, -0.42, 0.024, 0xc9b295).bar(s * 0.16, 0.36, -0.1, s * 0.12, 0.5, 0.3, 0.026, 0xc9b295);
    }
  }, false);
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
    case 'hare':
      return fourLegged({ coat: 0xf2f4fa, belly: 0xffffff, dark: 0xe4e8f2, long: 0.42, round: 0.2, leg: 0.12, ear: [0.05, 0.32, 0x2f2a33], snout: 0.05 }, (b) => b.ball(0.08, 0xffffff, 0, 0.32, -0.36), true);
    case 'fox':
      return fourLegged({ coat: 0xd4682f, belly: 0xf6ede2, dark: 0x33272a, long: 0.8, round: 0.2, leg: 0.34, ear: [0.07, 0.18, 0x33272a], snout: 0.18 },
        (b) => b.bar(0, 0.5, -0.4, 0, 0.42, -0.85, 0.11, 0xd4682f).ball(0.15, 0xd4682f, 0, 0.42, -0.8, { sz: 1.6 }).ball(0.11, 0xf6ede2, 0, 0.42, -1.05), false);
    case 'lynx':
      return fourLegged({ coat: 0xb3a596, belly: 0xe8e0d6, dark: 0x9c8e80, long: 0.8, round: 0.27, leg: 0.5, ear: [0.07, 0.26, 0x1f1a1f], snout: 0.05 }, (b, h) => {
        b.ball(0.1, 0xb3a596, 0, 0.78, -0.55).ball(0.07, 0x1f1a1f, 0, 0.78, -0.63);
        for (const s of [-1, 1]) h.cone(0.07, 0.2, 0xe8e0d6, s * 0.17, -0.27, 0.05, { rx: Math.PI }, 4);
      }, false);
    case 'caribou': return caribou();
    case 'ptarmigan': return covey();
    case 'owl': return owl();
  }
}
