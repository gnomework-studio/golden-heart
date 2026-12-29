import * as THREE from 'three';
import type { Bus } from '../core/bus';
import { LANTERNS, type Save } from '../core/save';
import { DOGS, objectiveFor, type Objective } from '../data/story';
import { makeRaven } from '../art/creatures';
import type { Interactable, LanternId } from '../types';
import { NOTES, runInfo, verdict } from '../data/extras';
import { COCOA, HAUNTS, LADDERS, NUGGETS, PIPE_TOP, PLACE_LIST, heightAt, type AnimalId } from '../world/geography';
import { makePickup, type Landmarks, type Spot } from '../world/landmarks';
import type { Particles } from '../render/effects';
import { ChimeGame, type ChimeEvent } from './chimes';
import { onPipe } from './pipe';
import type { Player } from './player';
import type { Target } from './snowballs';

/** Pippa's cut-off, in seconds. */
export const MAIL_LIMIT = 90;

interface Raven {
  rig: ReturnType<typeof makeRaven>;
  perch: number;
  from: THREE.Vector3;
  t: number;
  state: 'sit' | 'fly';
  target: Target;
}

/** Everything in the valley that can be finished. Holds the save and reports through the bus. */
export class Quests {
  readonly group = new THREE.Group();
  readonly interactables: Interactable[] = [];
  readonly targets: Target[] = [];
  readonly chimeGame = new ChimeGame();
  mail: { gate: number; time: number; running: boolean } | null = null;
  private readonly ravens: Raven[] = [];
  private readonly nuggets: THREE.Group[] = [];
  private readonly thermoses: Array<{ id: string; mesh: THREE.Group; spot: Spot }> = [];

  constructor(public save: Save, private readonly marks: Landmarks, private readonly fx: Particles, private readonly bus: Bus) {
    for (let i = 0; i < 3; i++) {
      const rig = makeRaven();
      this.group.add(rig.root);
      const target: Target = { x: 0, y: 0, z: 0, r: 0.95, hit: () => this.hitRaven(i) };
      const raven: Raven = { rig, perch: i * 3 + 1, from: new THREE.Vector3(), t: 0, state: 'sit', target };
      this.ravens.push(raven);
      this.targets.push(target);
    }
    marks.chimes.forEach((c, i) => {
      this.targets.push({ x: c.x, y: c.y, z: c.z, r: 1.15, hit: () => this.strike(i) });
      this.interactables.push({
        id: `chime:${i}`, label: 'Ring the chime', x: c.x, y: c.y, z: c.z, radius: 2.1,
        enabled: () => this.save.started.includes('icepark') && this.chimeGame.state !== 'listen', run: () => this.strike(i),
      });
    });
    for (const id of LANTERNS) {
      const l = marks.lanterns[id];
      this.interactables.push({
        id: `lantern:${id}`, label: 'Light the Heart Lantern', x: l.x, y: l.y - 1.5, z: l.z, radius: 3.4,
        enabled: () => this.save.ready.includes(id) && !this.save.lit.includes(id), run: () => this.light(id),
      });
    }
    NUGGETS.forEach(([x, z]) => {
      const m = makePickup('nugget');
      m.position.set(x, PIPE_TOP + 0.75, z);
      this.nuggets.push(m);
      this.group.add(m);
    });
    for (const c of COCOA) {
      const mesh = makePickup('cocoa');
      const spot = { x: c.x, y: (c.y ?? heightAt(c.x, c.z)) + 0.75, z: c.z };
      mesh.position.set(spot.x, spot.y, spot.z);
      this.thermoses.push({ id: c.id, mesh, spot });
      this.group.add(mesh);
    }
    this.sync();
  }

  get act(): number { return this.save.finale ? 5 : this.save.lit.length; }
  objective(x: number, z: number, y = 0): Objective {
    const gate = this.mail && this.marks.gates[this.mail.gate];
    if (this.mail && gate) return { text: `Gate ${this.mail.gate + 1} of ${this.marks.gates.length}`, place: 'northpole', x: gate.x, z: gate.z };
    const goal = objectiveFor(this.save, x, z);
    const { ready, started, bells, nuggets } = this.save;
    const nearest = (spots: Array<{ x: number; z: number; y?: number }>) =>
      ({ ...goal, ...spots.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)) });
    if (this.save.finale && this.save.trek.stage >= 4) {
      // The story's done, so lead on to whatever is still out there.
      const places = PLACE_LIST.filter((p) => !this.save.places.includes(p.id));
      if (places.length) {
        const next = nearest(places.map((p) => ({ x: p.x, z: p.z })));
        return { ...next, text: `Visit ${places.find((p) => p.x === next.x && p.z === next.z)!.name}` };
      }
      const left = [
        ...COCOA.filter((c) => !this.save.cocoa.includes(c.id)),
        ...(Object.keys(HAUNTS) as AnimalId[]).filter((id) => !this.save.notes.includes(id)).map((id) => HAUNTS[id]),
        ...(this.save.notes.includes('moose') ? [] : [{ x: -88, z: -118 }]),
      ];
      if (!left.length) return { ...goal, text: 'You’ve found everything. The night is yours' };
      return { ...nearest(left.map(({ x: lx, z: lz }) => ({ x: lx, z: lz }))), text: `Explore. Cocoa ${this.save.cocoa.length} of ${COCOA.length}, field notes ${this.save.notes.length} of ${NOTES.length}` };
    }
    // Point at the thing itself, not just the neighbourhood.
    if (goal.place === 'dredge' && started.includes('dredge') && !ready.includes('dredge')) {
      const left = NUGGETS.filter((_, i) => !nuggets.includes(i));
      if (onPipe(x, y, z) && left.length) return nearest(left.map(([nx, nz]) => ({ x: nx, z: nz, y: PIPE_TOP })));
      return nearest([{ x: 43, z: -150 }, ...LADDERS.map(([lx, lz]) => ({ x: lx, z: lz + 1 }))]);
    }
    if (goal.place === 'creamers' && started.includes('creamers') && !ready.includes('creamers')) {
      const left = this.ravens.filter((_, i) => !bells.includes(i)).map((r) => ({ x: r.target.x, z: r.target.z, y: r.target.y - 2.4 }));
      if (left.length) return nearest(left);
    }
    return goal;
  }

  /** Makes the world agree with the save, after loading or any change. */
  sync(): void {
    for (const id of LANTERNS) this.marks.lanterns[id].set(this.save.lit.includes(id));
    this.marks.beacon.set(this.save.finale);
    this.ravens.forEach((r, i) => { r.rig.bell.visible = !this.save.bells.includes(i); });
    this.nuggets.forEach((m, i) => { m.visible = this.save.started.includes('dredge') && !this.save.nuggets.includes(i); });
    this.thermoses.forEach((t) => { t.mesh.visible = !this.save.cocoa.includes(t.id); });
  }

  private changed(): void {
    this.sync();
    this.bus.emit('changed');
  }

  start(id: LanternId): void {
    if (!this.save.started.includes(id)) this.save.started.push(id);
    if (id === 'icepark') {
      this.chimeGame.start();
      this.mail = null;
    }
    if (id === 'northpole') this.armMail();
    this.changed();
  }

  finish(id: LanternId, sub: string): void {
    if (this.save.ready.includes(id)) return;
    this.save.ready.push(id);
    this.bus.emit('banner', { title: 'The lantern is waking', sub });
    this.bus.emit('sfx', { name: 'success' });
    this.changed();
  }

  light(id: LanternId): void {
    if (this.save.lit.includes(id) || !this.save.ready.includes(id)) return;
    this.save.lit.push(id);
    const l = this.marks.lanterns[id];
    this.fx.sparkle(l.x, l.y, l.z, 0xffb35c, 60, 1.6);
    this.bus.emit('sfx', { name: 'lantern' });
    const dog = DOGS.find((d) => d.from === id)!;
    this.bus.emit('banner', { title: `${dog.name} joins the team`, sub: dog.line });
    this.changed();
  }

  // --- ravens ---------------------------------------------------------------------------------

  private hitRaven(i: number): void {
    const r = this.ravens[i];
    this.bus.emit('sfx', { name: 'raven' });
    if (this.save.started.includes('creamers') && !this.save.bells.includes(i)) {
      this.save.bells.push(i);
      this.fx.sparkle(r.target.x, r.target.y, r.target.z, 0xffd060, 26);
      this.bus.emit('sfx', { name: 'bell', note: this.save.bells.length });
      this.bus.emit('toast', { text: `Harness bell recovered, ${this.save.bells.length} of 3` });
      this.changed();
      if (this.save.bells.length === 3) this.finish('creamers', 'All three bells are back. Light it by the barn.');
    }
    this.scatter(r);
  }

  private scatter(r: Raven): void {
    if (r.state === 'fly') return;
    r.from.copy(r.rig.root.position);
    const taken = this.ravens.map((o) => o.perch);
    const options = this.marks.perches.map((p, i) => ({ i, d: Math.hypot(p.x - r.from.x, p.z - r.from.z) })).filter((o) => !taken.includes(o.i) && o.d > 11);
    r.perch = options[Math.floor(Math.random() * options.length)].i;
    r.t = 0;
    r.state = 'fly';
  }

  private updateRavens(dt: number, time: number, player: Player): void {
    this.ravens.forEach((r, i) => {
      const to = this.marks.perches[r.perch];
      const o = r.rig.root;
      if (r.state === 'fly') {
        const span = Math.hypot(to.x - r.from.x, to.z - r.from.z);
        r.t = Math.min(1, r.t + (dt * 11) / Math.max(8, span));
        const s = r.t * r.t * (3 - 2 * r.t);
        o.position.set(r.from.x + (to.x - r.from.x) * s, r.from.y + (to.y - r.from.y) * s + Math.sin(s * Math.PI) * 5.5, r.from.z + (to.z - r.from.z) * s);
        o.rotation.y = Math.atan2(to.x - r.from.x, to.z - r.from.z);
        if (r.t >= 1) r.state = 'sit';
      } else {
        o.position.set(to.x, to.y, to.z);
        const dx = player.pos.x - to.x;
        const dz = player.pos.z - to.z;
        o.rotation.y = Math.atan2(dx, dz);
        if (Math.hypot(dx, dz) < 5.5 && !this.save.bells.includes(i)) {
          this.bus.emit('sfx', { name: 'raven' });
          this.scatter(r);
        }
      }
      r.rig.animate(time + i, r.state === 'fly');
      Object.assign(r.target, { x: o.position.x, y: o.position.y + 0.35, z: o.position.z });
    });
  }

  // --- chimes ---------------------------------------------------------------------------------

  strike(i: number): void {
    if (this.chimeGame.state === 'repeat') this.handleChimes(this.chimeGame.strike(i));
    else if (this.chimeGame.state !== 'listen') this.ring(i);
  }

  private ring(note: number): void {
    const c = this.marks.chimes[note];
    c.ring();
    this.bus.emit('sfx', { name: 'chime', note });
    this.fx.sparkle(c.x, c.y + 1.4, c.z, c.color, 9, 0.7);
  }

  private handleChimes(events: ChimeEvent[]): void {
    for (const e of events) {
      if (e.kind === 'play' || e.kind === 'right') this.ring(e.note);
      if (e.kind === 'wrong') {
        this.bus.emit('sfx', { name: 'thud' });
        this.bus.emit('toast', { text: 'Not quite. Listen once more' });
      }
      if (e.kind === 'round') this.bus.emit('toast', { text: 'Lovely. Here comes a longer one' });
      if (e.kind === 'won') this.finish('icepark', 'The chimes answered. Light it by the ice gate.');
    }
  }

  // --- mail run -------------------------------------------------------------------------------

  armMail(): void {
    this.mail = { gate: 0, time: 0, running: false };
    this.chimeGame.stop();
    this.showGates();
    this.bus.emit('toast', { text: 'Take the sled east. The clock starts at the first gate' });
  }

  cancelMail(): void {
    this.mail = null;
    this.showGates();
  }

  private showGates(): void {
    this.marks.gates.forEach((g, i) => { g.mesh.visible = this.mail !== null && i >= this.mail.gate && i < this.mail.gate + 3; });
  }

  private updateMail(dt: number, player: Player): void {
    const m = this.mail;
    if (!m) return;
    if (m.running) m.time += dt;
    const gate = this.marks.gates[m.gate];
    if (player.sledding && Math.hypot(player.pos.x - gate.x, player.pos.z - gate.z) < 5) {
      m.running = true;
      m.gate++;
      this.fx.sparkle(gate.x, player.pos.y + 1.5, gate.z, 0xff8a7a, 18);
      this.bus.emit('sfx', { name: 'bell', note: m.gate % 5 });
      if (m.gate >= this.marks.gates.length) {
        const time = m.time;
        const best = this.save.mailBest === null || time < this.save.mailBest;
        if (best) this.save.mailBest = time;
        this.cancelMail();
        this.bus.emit('sfx', { name: 'success' });
        if (this.save.ready.includes('northpole')) this.bus.emit('banner', { title: `${time.toFixed(1)} seconds`, sub: verdict(runInfo('mail'), time, best) });
        else this.finish('northpole', `Mail delivered in ${time.toFixed(1)} seconds. Light it by the post office.`);
        this.changed();
        return;
      }
      this.showGates();
    } else if (m.time > MAIL_LIMIT) {
      this.cancelMail();
      this.bus.emit('toast', { text: 'The ink froze! Ask Pippa for another go' });
      this.bus.emit('sfx', { name: 'thud' });
    }
  }

  // --------------------------------------------------------------------------------------------

  update(dt: number, time: number, player: Player): void {
    this.updateRavens(dt, time, player);
    this.handleChimes(this.chimeGame.update(dt));
    for (const c of this.marks.chimes) c.update(dt);
    this.updateMail(dt, player);
    const near = (x: number, y: number, z: number, r: number) => Math.hypot(player.pos.x - x, player.pos.y + 0.6 - y, player.pos.z - z) < r;

    // Wandering off ends the tune politely.
    const c0 = this.marks.chimes[1];
    if ((this.chimeGame.state === 'listen' || this.chimeGame.state === 'repeat') && Math.hypot(player.pos.x - c0.x, player.pos.z - c0.z) > 45) this.chimeGame.stop();

    this.nuggets.forEach((m, i) => {
      if (!m.visible) return;
      m.rotation.y = time * 1.6 + i;
      if (!near(m.position.x, m.position.y, m.position.z, 1.35)) return;
      this.save.nuggets.push(i);
      this.fx.sparkle(m.position.x, m.position.y, m.position.z, 0xffcf4a, 22);
      this.bus.emit('sfx', { name: 'bell', note: this.save.nuggets.length });
      this.bus.emit('toast', { text: `Gold nugget, ${this.save.nuggets.length} of ${NUGGETS.length}` });
      this.changed();
      if (this.save.nuggets.length === NUGGETS.length) this.finish('dredge', 'Every nugget found. Light it by the dredge road.');
    });

    for (const t of this.thermoses) {
      if (!t.mesh.visible) continue;
      t.mesh.rotation.y = time * 1.3;
      t.mesh.position.y = t.spot.y + Math.sin(time * 2 + t.spot.x) * 0.1;
      if (!near(t.spot.x, t.spot.y, t.spot.z, 1.7)) continue;
      this.save.cocoa.push(t.id);
      this.fx.sparkle(t.spot.x, t.spot.y, t.spot.z, 0xffa27a, 20);
      this.bus.emit('sfx', { name: 'collect' });
      this.bus.emit('toast', { text: `Hot cocoa, ${this.save.cocoa.length} of ${COCOA.length}. You hold more warmth now` });
      this.changed();
    }
  }

  /** For the status line during a timed or musical task. */
  get activity(): string | null {
    if (this.mail) return this.mail.running ? `${this.mail.time.toFixed(1)} s` : 'Ride through the first gate to start';
    if (this.chimeGame.state === 'listen' || this.chimeGame.state === 'repeat') return this.chimeGame.progress;
    return null;
  }
}
