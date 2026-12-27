import { Halos } from '../src/render/effects';
import type { InputFrame } from '../src/types';
import { Collision } from '../src/world/collision';
import { plantForest } from '../src/world/geography';
import { buildLandmarks } from '../src/world/landmarks';

// Signs are painted on a canvas. Nothing here looks at them, so a stand-in is enough.
const ctx: object = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => ctx), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) } });

export function buildWorld() {
  const col = new Collision();
  const marks = buildLandmarks(col, new Halos());
  const trees = plantForest();
  for (const t of trees) col.addPost({ x: t.x, z: t.z, r: 0.38 * t.scale, minY: t.y - 1, maxY: t.y + 5 });
  return { col, marks, trees };
}

export const input = (p: Partial<InputFrame> = {}): InputFrame => ({ moveX: 0, moveZ: 0, jumpHeld: false, jump: false, act: false, sled: false, ski: false, throwBall: false, brake: false, ...p });
