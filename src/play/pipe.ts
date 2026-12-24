import { PIPE_RUNS, PIPE_TOP } from '../world/geography';

const HALF = 0.55;
/** Toes may hang over a broken end, which makes for a comfortable take-off. */
const TOE = 0.25;
const RECTS = PIPE_RUNS.flatMap(([x0, x1, z], i) => {
  const next = PIPE_RUNS[i + 1];
  const run = { x0: x0 - TOE, x1: x1 + TOE, z0: z - HALF, z1: z + HALF };
  if (!next || next[0] !== x1) return [run];
  return [run, { x0: x1 - HALF, x1: x1 + HALF, z0: Math.min(z, next[2]) - HALF, z1: Math.max(z, next[2]) + HALF }];
});
const START = PIPE_RUNS[0][0] + 0.6;
/** Past the last nugget the edges open up, so stepping down is easy. */
const END = PIPE_RUNS[PIPE_RUNS.length - 1][1] - 2.8;

/** The closest spot on top of the pipe, never across a gap from where you stand. */
function nearest(x: number, z: number): { x: number; z: number; d: number } {
  let best = { x, z, d: Infinity };
  for (const r of RECTS) {
    const cx = Math.max(r.x0, Math.min(r.x1, x));
    const cz = Math.max(r.z0, Math.min(r.z1, z));
    const d = Math.hypot(cx - x, cz - z);
    if (d < best.d) best = { x: cx, z: cz, d };
  }
  return best;
}

export const onPipe = (x: number, y: number, z: number): boolean => y > PIPE_TOP - 0.7 && y < PIPE_TOP + 4 && x > START - 1 && x < END + 3.5 && nearest(x, z).d < 3.2;

/** Walking stops at the edge. Only a jump leaves the pipe, except at the stairs and the far end. */
export function keepOnPipe(want: { x: number; z: number }, vel: { x: number; z: number }): void {
  if (want.x < START || want.x > END) return;
  const spot = nearest(want.x, want.z);
  if (spot.d < 1e-6) return;
  if (Math.abs(spot.x - want.x) > 1e-6) vel.x = 0;
  if (Math.abs(spot.z - want.z) > 1e-6) vel.z = 0;
  want.x = spot.x;
  want.z = spot.z;
}

/** A jump along the pipe drifts back over its centre line. A jump to the side is left alone. */
export function steerJump(pos: { x: number; z: number }, vel: { x: number; z: number }, wx: number, wz: number, dt: number): void {
  if (Math.abs(wz) > Math.abs(wx) * 1.2) return;
  const run = PIPE_RUNS.reduce((a, b) => (Math.abs(pos.x - (b[0] + b[1]) / 2) - (b[1] - b[0]) / 2 < Math.abs(pos.x - (a[0] + a[1]) / 2) - (a[1] - a[0]) / 2 ? b : a));
  if (Math.abs(run[2] - pos.z) > 1.6) return;
  vel.z += ((run[2] - pos.z) * 5 - vel.z) * (1 - Math.exp(-12 * dt));
}
