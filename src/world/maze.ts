import { rng } from './geography';

/** Opal's snow maze at the botanical garden. Square cells, one way through to everywhere. */
export const MAZE = { x: -76, z: -66, n: 7, cell: 3.4, wall: 2.2 };

export interface Wall { x: number; z: number; w: number; d: number }
export interface MazePlan { walls: Wall[]; seeds: Array<readonly [number, number]>; door: readonly [number, number]; path: (from: number, to: number) => Array<readonly [number, number]> }

const { n } = MAZE;
export const cellAt = (i: number): readonly [number, number] => [MAZE.x + ((i % n) - (n - 1) / 2) * MAZE.cell, MAZE.z + (Math.floor(i / n) - (n - 1) / 2) * MAZE.cell];
/** The way in, on the greenhouse side. */
export const DOOR = Math.floor(n / 2) * n + n - 1;

function build(): MazePlan {
  const rand = rng(1933);
  const links: number[][] = Array.from({ length: n * n }, () => []);
  const seen = new Set([DOOR]);
  const stack = [DOOR];
  const around = (i: number) => [i % n > 0 ? i - 1 : -1, i % n < n - 1 ? i + 1 : -1, i - n, i + n].filter((j) => j >= 0 && j < n * n);
  while (stack.length) {
    const i = stack[stack.length - 1];
    const next = around(i).filter((j) => !seen.has(j));
    if (!next.length) { stack.pop(); continue; }
    const j = next[Math.floor(rand() * next.length)];
    seen.add(j);
    links[i].push(j);
    links[j].push(i);
    stack.push(j);
  }

  const path = (from: number, to: number) => {
    const came = new Map([[from, -1]]);
    const queue = [from];
    for (const i of queue) for (const j of links[i]) if (!came.has(j)) { came.set(j, i); queue.push(j); }
    const out: number[] = [];
    for (let i = to; i >= 0; i = came.get(i)!) out.unshift(i);
    return out.map(cellAt);
  };

  const c = MAZE.cell;
  const t = 0.7;
  const walls: Wall[] = [];
  for (let i = 0; i < n * n; i++) {
    const [x, z] = cellAt(i);
    if (i % n === 0) walls.push({ x: x - c / 2, z, w: t, d: c + t });
    if (i < n) walls.push({ x, z: z - c / 2, w: c + t, d: t });
    if (!links[i].includes(i + 1) || i % n === n - 1) if (i !== DOOR) walls.push({ x: x + c / 2, z, w: t, d: c + t });
    if (!links[i].includes(i + n)) walls.push({ x, z: z + c / 2, w: c + t, d: t });
  }
  // A packet in each of the five dead ends furthest from the door.
  const ends = links.map((l, i) => ({ i, l: l.length })).filter((o) => o.l === 1 && o.i !== DOOR)
    .map((o) => ({ ...o, d: path(DOOR, o.i).length })).sort((a, b) => b.d - a.d).slice(0, 5);
  const [dx, dz] = cellAt(DOOR);
  return { walls, seeds: ends.map((e) => cellAt(e.i)), door: [dx + c, dz], path };
}

export const MAZE_PLAN = build();
export const inMaze = (x: number, z: number): boolean => Math.max(Math.abs(x - MAZE.x), Math.abs(z - MAZE.z)) < (n * MAZE.cell) / 2 + 0.6;
export const cellOf = (x: number, z: number): number => {
  const at = (v: number) => Math.max(0, Math.min(n - 1, Math.round(v / MAZE.cell + (n - 1) / 2)));
  return at(z - MAZE.z) * n + at(x - MAZE.x);
};
