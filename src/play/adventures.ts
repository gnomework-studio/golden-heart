import * as THREE from 'three';
import { Kit } from '../art/kit';
import type { Bus } from '../core/bus';
import type { Save } from '../core/save';
import { FISH, SEEDS } from '../data/outdoors';
import type { Objective } from '../data/story';
import type { Particles } from '../render/effects';
import type { Interactable } from '../types';
import { FISH_HOLES, LAKE, PLACES, heightAt } from '../world/geography';
import { MAZE_PLAN, inMaze } from '../world/maze';
import { Fishing, type FishingEvent } from './fishing';
import type { Player } from './player';

/** The botanical garden and Chena Lake: things to do away from the main story. */
export class Adventures {
  readonly group = new THREE.Group();
  readonly interactables: Interactable[] = [];
  readonly fishing = new Fishing();
  private readonly packets: THREE.Group[] = [];
  private readonly flowers: THREE.Group;
  private readonly bobber = new Kit().ball(0.13, 0xe8413a, 0, 0.04, 0, { finish: 'glow' }).ball(0.12, 0xffffff, 0, -0.06, 0).build(false);
  private catchShow = 0;
  private fishMesh: THREE.Group | null = null;

  constructor(private readonly getSave: () => Save, private readonly bus: Bus, private readonly fx: Particles) {
    MAZE_PLAN.seeds.forEach(([x, z], i) => {
      const m = new Kit().box(0.42, 0.58, 0.08, 0xf6ead2, 0, -0.29).ball(0.13, [0x8fd06a, 0xf08ab0, 0x7f9cff, 0xffc83d, 0x8ec8ff][i], 0, 0.04, 0.06, { finish: 'glow' }).build();
      m.position.set(x, heightAt(x, z) + 0.9, z);
      this.packets.push(m);
      this.group.add(m);
    });
    this.flowers = this.plant();
    this.group.add(this.flowers, this.bobber);
    this.bobber.visible = false;
    FISH_HOLES.forEach(([x, z], i) => {
      const door: Interactable = {
        id: `hole:${i}`, label: 'Drop a line', x, y: heightAt(x, z), z, radius: 2.6,
        enabled: () => {
          const here = this.fishing.state !== 'idle' && this.fishing.hole === i;
          door.label = !here ? 'Drop a line' : this.fishing.state === 'bite' ? 'Pull!' : 'Wait for it…';
          return this.getSave().hasLantern;
        },
        run: () => {
          if (this.fishing.state !== 'idle' && this.fishing.hole === i) this.handle(this.fishing.pull(this.getSave().fish));
          else {
            this.fishing.drop(i);
            this.bus.emit('sfx', { name: 'splash' });
            this.bus.emit('toast', { text: 'Line’s down. Ignore the little nibbles and pull when it goes under' });
          }
        },
      };
      this.interactables.push(door);
    });
    this.sync();
  }

  /** What comes up in the greenhouse once the seeds are home: a bit of June. */
  private plant(): THREE.Group {
    const k = new Kit();
    const [gx, gz] = [-56, -58];
    const y = heightAt(gx, gz) + 0.55;
    for (let i = 0; i < 7; i++) {
      const x = gx - 3 + i;
      const kind = i % 3;
      if (kind === 0) { // A cabbage you could sit in
        for (let j = 0; j < 9; j++) k.ball(0.42, j % 2 ? 0x8fc45a : 0xa9d873, x + Math.cos(j * 0.7) * 0.36, y + 0.25, gz - 1.9 + Math.sin(j * 0.7) * 0.36, { sy: 0.75 });
        k.ball(0.42, 0xcdeb9a, x, y + 0.45, gz - 1.9);
      } else if (kind === 1) for (let j = 0; j < 3; j++) k.cyl(0.03, 0.03, 0.7, 0x4f8f4a, x + j * 0.25 - 0.25, y, gz - 1.9).ball(0.2, j % 2 ? 0xffd3e2 : 0xf07fae, x + j * 0.25 - 0.25, y + 0.8, gz - 1.9, { finish: 'glow' });
      else { k.cyl(0.05, 0.05, 1.9, 0x4f8f4a, x, y, gz - 1.9).cyl(0.4, 0.4, 0.06, 0xffc62e, x, y + 1.9, gz - 1.8, { rx: Math.PI / 2 }, 12).cyl(0.2, 0.2, 0.09, 0x5a3b28, x, y + 1.9, gz - 1.78, { rx: Math.PI / 2 }, 10); }
      k.cone(0.1, 1.1, i % 2 ? 0x6f7fe8 : 0x9a7fe8, x, y, gz + 2.0, { finish: 'glow' }, 6);
    }
    return k.build();
  }

  get seedsDone(): boolean { return this.getSave().seeds.length >= MAZE_PLAN.seeds.length; }

  sync(): void {
    const s = this.getSave();
    this.packets.forEach((m, i) => { m.visible = s.garden && !s.seeds.includes(i); });
    this.flowers.visible = this.seedsDone;
  }

  reset(): void { this.fishing.stop(); }

  startGarden(): void {
    this.getSave().garden = true;
    this.sync();
    this.bus.emit('toast', { text: 'Five packets, somewhere in the maze. The way in faces the greenhouse' });
    this.bus.emit('changed');
  }

  private handle(events: FishingEvent[]): void {
    const s = this.getSave();
    const [x, z] = FISH_HOLES[this.fishing.hole];
    const y = heightAt(x, z);
    for (const e of events) {
      if (e.kind === 'nibble') this.bus.emit('sfx', { name: 'ice' });
      if (e.kind === 'bite') {
        this.bus.emit('sfx', { name: 'splash' });
        this.bus.emit('sfx', { name: 'bell', note: 3 });
      }
      if (e.kind === 'missed') this.bus.emit('toast', { text: 'It got away. The bait’s still on' });
      if (e.kind === 'spooked') this.bus.emit('toast', { text: 'Too soon. Let the bobber go right under' });
      if (e.kind === 'caught') {
        const fresh = !s.fish.includes(e.fish.id);
        if (fresh) s.fish.push(e.fish.id);
        const record = e.inches > s.bigFish;
        if (record) s.bigFish = e.inches;
        const all = fresh && s.fish.length === FISH.length;
        this.showFish(e.fish.color, e.inches, x, y, z);
        this.fx.sparkle(x, y + 1, z, 0x9fe0ff, 22);
        this.bus.emit('sfx', { name: all ? 'success' : 'collect' });
        this.bus.emit('banner', all
          ? { title: 'One of everything', sub: `${e.fish.name}, ${e.inches} inches. Walt’s chowder is on, and you can carry more warmth now.` }
          : { title: e.fish.name, sub: `${e.inches} inches. ${e.fish.line} ${fresh ? `${s.fish.length} of ${FISH.length} kinds.` : record ? 'Your biggest yet.' : 'Back it goes.'}` });
        this.bus.emit('changed');
      }
    }
  }

  private showFish(color: number, inches: number, x: number, y: number, z: number): void {
    if (this.fishMesh) this.group.remove(this.fishMesh);
    this.fishMesh = new Kit().ball(0.3, color, 0, 0, 0, { sx: 0.45, sz: 1.7 }).ball(0.24, 0xf3efe6, 0, -0.07, 0.03, { sx: 0.42, sz: 1.7 }).cone(0.24, 0.32, color, 0, -0.16, -0.62, { rx: -Math.PI / 2, sx: 0.2 }, 4)
      .cone(0.16, 0.26, color, 0, 0.2, -0.05, { sx: 0.2 }, 4).ball(0.04, 0x1b1619, 0.1, 0.06, 0.36).ball(0.04, 0x1b1619, -0.1, 0.06, 0.36).build();
    this.fishMesh.scale.setScalar(0.6 + inches / 22);
    this.fishMesh.position.set(x, y, z);
    this.group.add(this.fishMesh);
    this.catchShow = 2.4;
  }

  update(dt: number, player: Player): void {
    const s = this.getSave();
    if (this.fishing.state !== 'idle') {
      const [x, z] = FISH_HOLES[this.fishing.hole];
      if (Math.hypot(player.pos.x - x, player.pos.z - z) > 3.4 || player.riding) this.fishing.stop();
      else this.handle(this.fishing.update(dt));
    }
    if (!s.garden || this.seedsDone) return;
    MAZE_PLAN.seeds.forEach(([x, z], i) => {
      if (s.seeds.includes(i) || Math.hypot(player.pos.x - x, player.pos.z - z) > 1.2) return;
      s.seeds.push(i);
      this.fx.sparkle(x, heightAt(x, z) + 1, z, 0xbff09a, 20);
      this.bus.emit('sfx', { name: this.seedsDone ? 'success' : 'bell', note: s.seeds.length });
      if (this.seedsDone) this.bus.emit('banner', { title: 'June in December', sub: 'All the seeds are home. Go and see the greenhouse. There’s a flower for your hat, too.' });
      else this.bus.emit('toast', { text: `${SEEDS[i]} seeds, ${s.seeds.length} of ${SEEDS.length}` });
      this.bus.emit('changed');
    });
  }

  render(dt: number, time: number): void {
    this.packets.forEach((m, i) => { m.rotation.y = time * 1.4 + i; });
    const st = this.fishing.state;
    this.bobber.visible = st !== 'idle';
    if (st !== 'idle') {
      const [x, z] = FISH_HOLES[this.fishing.hole];
      const dip = st === 'bite' ? -0.3 + Math.sin(time * 30) * 0.06 : st === 'nibble' ? Math.sin(time * 26) * 0.06 : Math.sin(time * 2) * 0.03;
      this.bobber.position.set(x, heightAt(x, z) + 0.14 + dip, z);
    }
    if (this.fishMesh) {
      this.catchShow -= dt;
      this.fishMesh.visible = this.catchShow > 0;
      this.fishMesh.rotation.y = time * 3;
      this.fishMesh.position.y += dt * Math.max(0, this.catchShow - 1.2) * 1.8;
    }
  }

  /** Takes over the goal marker only while you're there and part-way through. */
  objective(x: number, z: number): Objective | null {
    const s = this.getSave();
    const g = PLACES.garden;
    if (s.garden && !this.seedsDone && Math.hypot(x - g.x, z - g.z) < 34) {
      const text = `Find Opal’s seeds, ${s.seeds.length} of ${SEEDS.length}`;
      if (!inMaze(x, z)) return { text, place: 'garden', x: MAZE_PLAN.door[0], z: MAZE_PLAN.door[1] };
      const [tx, tz] = MAZE_PLAN.seeds.filter((_, i) => !s.seeds.includes(i)).reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
      return { text, place: 'garden', x: tx, z: tz };
    }
    if (s.hasLantern && s.met.includes('walt') && s.fish.length < FISH.length && Math.hypot(x - LAKE.x, z - LAKE.z) < 32) {
      const [tx, tz] = FISH_HOLES.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
      return { text: `Kinds of fish caught, ${s.fish.length} of ${FISH.length}`, place: 'lake', x: tx, z: tz };
    }
    return null;
  }

  get activity(): string | null {
    const st = this.fishing.state;
    return st === 'idle' ? null : st === 'bite' ? 'Pull!' : st === 'nibble' ? 'Just a nibble' : 'Waiting for a bite';
  }
}
