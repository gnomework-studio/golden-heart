import * as THREE from 'three';
import { Kit, signFace } from '../art/kit';
import type { Bus } from '../core/bus';
import { GHOST_KEY, storage, type Save } from '../core/save';
import { allGold, runInfo, verdict } from '../data/extras';
import type { Objective } from '../data/story';
import type { Particles } from '../render/effects';
import type { Interactable } from '../types';
import { TRIAL_SPOTS, heightAt, type TrialId, type TrialSpot } from '../world/geography';
import type { Player } from './player';

const RATE = 0.1;
type Path = Array<[number, number, number]>;

interface Going { spot: TrialSpot; gate: number; time: number; running: boolean; path: Path; ghost: Path | null; gates: THREE.Group[] }

/** Pennants on spruce poles for the sled, a small hoop for the pipe. */
function makeGate(foot: boolean): THREE.Group {
  const k = new Kit();
  if (foot) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      k.ball(0.1, i % 2 ? 0xffd24a : 0xffffff, Math.cos(a) * 1.15, 1.15 + Math.sin(a) * 1.15, 0, { finish: 'glow' });
    }
  } else {
    for (const s of [-1, 1]) {
      k.cyl(0.07, 0.09, 3.6, 0x8a5a3c, s * 3.4, -0.4);
      for (let i = 0; i < 3; i++) k.cone(0.34 - i * 0.05, 0.8, i % 2 ? 0xf7f3f0 : 0x2f7fd0, s * (3.4 - 0.4), 2.35 - i * 0.6, 0, { rz: (s * Math.PI) / 2, sz: 0.2 }, 4);
      k.ball(0.2, 0x9fe0ff, s * 3.4, 3.3, 0, { finish: 'glow' });
    }
  }
  return k.build(!foot);
}

function readGhosts(): Partial<Record<TrialId, Path>> {
  const raw = storage.read(GHOST_KEY);
  if (!raw || typeof raw !== 'object') return {};
  const ok = (p: unknown): p is Path => Array.isArray(p) && p.length > 1 && p.length < 2000 && p.every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));
  return Object.fromEntries(Object.entries(raw).filter(([id, p]) => TRIAL_SPOTS.some((t) => t.id === id) && ok(p)));
}

/** Timed runs from posts around the valley, each against a light that follows your best. */
export class Trials {
  readonly group = new THREE.Group();
  readonly interactables: Interactable[] = [];
  going: Going | null = null;
  private ghosts = readGhosts();
  private readonly posts: Array<{ id: TrialId; mesh: THREE.Group }> = [];
  private readonly wisp = new Kit().ball(0.26, 0x8dffcf, 0, 0, 0, { finish: 'glow' }).ball(0.12, 0xffffff, 0, 0.3, 0, { finish: 'glow' }).build(false);
  private readonly made = new Map<TrialId, THREE.Group[]>();

  constructor(private readonly getSave: () => Save, private readonly bus: Bus, private readonly fx: Particles, private readonly onStart: () => void) {
    this.wisp.visible = false;
    this.group.add(this.wisp);
    for (const t of TRIAL_SPOTS) {
      const run = runInfo(t.id);
      const [x, z] = t.post;
      const y = heightAt(x, z);
      const mesh = new Kit().box(0.18, 2.3, 0.18, 0x6e4530, 0, -0.2, 0, { snow: true }).cyl(0.42, 0.42, 0.14, 0xf7f3f0, 0, 2.35, 0.05, { rx: Math.PI / 2 }, 16)
        .box(0.05, 0.3, 0.05, 0x2a2140, 0, 2.42, 0.15).box(0.2, 0.05, 0.05, 0x2a2140, 0.08, 2.4, 0.15).ball(0.16, 0xffc46a, 0, 2.98, 0, { finish: 'glow' }).build();
      const sign = signFace(run.name, run.sled ? 'By sled' : 'On foot', 2.2, 0.7, '#2c4a7a');
      sign.position.set(0, 1.45, 0.12);
      mesh.add(sign);
      mesh.position.set(x, y, z);
      mesh.rotation.y = t.face;
      this.group.add(mesh);
      this.posts.push({ id: t.id, mesh });
      this.interactables.push({
        id: `trial:${t.id}`, label: `Start the ${run.name.toLowerCase()}`, x, y, z, radius: 4,
        enabled: () => this.open(t.id), run: () => this.start(t.id),
      });
    }
    this.sync();
  }

  open(id: TrialId): boolean { return this.getSave().lit.includes(runInfo(id).needs); }

  sync(): void { for (const p of this.posts) p.mesh.visible = this.open(p.id); }

  /** The pipeline dash is run without the help that keeps you on the pipe. */
  get noRails(): boolean { return this.going?.spot.id === 'pipe'; }

  start(id: TrialId): void {
    this.stop();
    this.onStart();
    const spot = TRIAL_SPOTS.find((t) => t.id === id)!;
    const run = runInfo(id);
    if (!this.made.has(id)) {
      this.made.set(id, spot.gates.map(([x, z], i) => {
        const g = makeGate(!run.sled);
        const [px, pz] = i ? spot.gates[i - 1] : spot.post;
        g.position.set(x, spot.y ?? heightAt(x, z), z);
        // Hoops on the pipe always face along it.
        g.rotation.y = run.sled ? Math.atan2(x - px, z - pz) : Math.PI / 2;
        this.group.add(g);
        return g;
      }));
    }
    this.going = { spot, gate: 0, time: 0, running: false, path: [], ghost: this.ghosts[id] ?? null, gates: this.made.get(id)! };
    this.show();
    this.bus.emit('banner', { title: run.name, sub: `${run.how}. The clock starts at the first gate. Gold is ${run.gold} seconds.` });
  }

  stop(): void {
    if (!this.going) return;
    for (const g of this.going.gates) g.visible = false;
    this.going = null;
    this.wisp.visible = false;
  }

  forget(): void {
    this.stop();
    this.ghosts = {};
    storage.write(GHOST_KEY, {});
  }

  private show(): void {
    const g = this.going!;
    g.gates.forEach((m, i) => { m.visible = i >= g.gate && i < g.gate + 3; });
  }

  update(dt: number, player: Player): void {
    const g = this.going;
    if (!g) return;
    const run = runInfo(g.spot.id);
    if (g.running) {
      g.time += dt;
      if (g.path.length <= g.time / RATE) g.path.push([player.pos.x, player.pos.y, player.pos.z].map((v) => Math.round(v * 100) / 100) as [number, number, number]);
    }
    const [x, z] = g.spot.gates[g.gate];
    const d = Math.hypot(player.pos.x - x, player.pos.z - z);
    const level = g.spot.y === undefined || Math.abs(player.pos.y - g.spot.y) < 2.6;
    if (player.sledding === run.sled && level && d < (run.sled ? 5 : 1.7)) {
      g.running = true;
      g.gate++;
      this.fx.sparkle(x, player.pos.y + 1.3, z, 0x8fd4ff, 16);
      this.bus.emit('sfx', { name: 'bell', note: g.gate % 6 });
      if (g.gate >= g.spot.gates.length) this.finish(g);
      else this.show();
    } else if (g.time > run.limit || (g.running ? d > 90 : d > 130)) {
      this.stop();
      this.bus.emit('toast', { text: `${run.name} over. The post will reset the clock` });
      this.bus.emit('sfx', { name: 'thud' });
    }
  }

  private finish(g: Going): void {
    const id = g.spot.id;
    const run = runInfo(id);
    const save = this.getSave();
    const had = allGold(save);
    const old = save.best[id];
    const improved = old === undefined || g.time < old;
    if (improved) {
      save.best[id] = g.time;
      this.ghosts[id] = g.path;
      storage.write(GHOST_KEY, this.ghosts);
    }
    this.stop();
    this.bus.emit('sfx', { name: 'success' });
    const sweep = !had && allGold(save);
    this.bus.emit('banner', { title: `${g.time.toFixed(1)} seconds`, sub: sweep ? 'Gold on every run. Your sled leaves a trail of gold dust now.' : verdict(run, g.time, improved && old !== undefined) });
    this.bus.emit('changed');
  }

  get objective(): Objective | null {
    const g = this.going;
    if (!g) return null;
    const [x, z] = g.spot.gates[g.gate];
    return { text: `${runInfo(g.spot.id).name}: gate ${g.gate + 1} of ${g.spot.gates.length}`, place: 'plaza', x, z, y: g.spot.y };
  }

  get activity(): string | null {
    const g = this.going;
    if (!g) return null;
    if (g.running) return `${g.time.toFixed(1)} s`;
    return runInfo(g.spot.id).sled ? 'Sled to the first gate' : 'Climb the stairs';
  }

  render(time: number): void {
    const g = this.going;
    const path = g?.running ? g.ghost : null;
    const at = g ? g.time / RATE : 0;
    this.wisp.visible = !!path && at < path.length - 1;
    if (!path || !this.wisp.visible) return;
    const i = Math.floor(at);
    const [a, b, f] = [path[i], path[i + 1], at - i];
    this.wisp.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + 1.2 + Math.sin(time * 5) * 0.12, a[2] + (b[2] - a[2]) * f);
  }
}
