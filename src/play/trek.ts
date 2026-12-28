import * as THREE from 'three';
import { makeGnome, type Gnome } from '../art/creatures';
import { Kit } from '../art/kit';
import { makeCritter } from '../art/wildlife';
import type { Bus } from '../core/bus';
import type { Save } from '../core/save';
import type { Objective } from '../data/story';
import { DOG_CARE, FERN, WOOD, fernTalk } from '../data/trek';
import { Halos, makeFlames, type Particles } from '../render/effects';
import { Forest, TRAIL } from '../render/forest';
import { lampMap, makeTrekTerrain } from '../render/landscape';
import { wrapAngle } from '../render/camera';
import type { InputFrame, Interactable } from '../types';
import type { Collision } from '../world/collision';
import { heightAt, rng } from '../world/geography';
import { BOUGHS, TREK, beside, inLead, lateral, lineYaw, plantTrek, stormAt } from '../world/trek';
import { buildTrekscape, type TrekMarks } from '../world/trekscape';
import type { Player } from './player';

/** The flame never drops below this share of full, whatever the weather does. */
export const EMBER = 0.18;
/** How many of the caribou groups stand on each side, and where: [metres before or after, how far out]. */
const HERD: ReadonlyArray<readonly [number, number]> = [[0, -38], [5, -46], [-4, -55], [2, -66]];
const WALK = 4.2;
const LEAD = 80;

interface Built { marks: TrekMarks; halos: Halos; forest: Forest; glow: Array<{ t: number; map: THREE.DataTexture; at: THREE.Vector2 }>; fern: Gnome; herd: Array<ReturnType<typeof makeCritter>>; wood: THREE.Group[] }

/**
 * Chapter two, leg one: Fairbanks to the halfway cabin. Nothing here can be failed. The wind and the
 * water only shrink the flame you're carrying, and every fire builds it back up.
 */
export class Trek {
  readonly group = new THREE.Group();
  readonly interactables: Interactable[] = [];
  /** The flame riding on the sled. */
  readonly load = new THREE.Group();
  /** Seconds the dogs still feel looked after. */
  rested = 0;
  built: Built | null = null;
  private readonly flame = new THREE.Group();
  private cares = 0;
  private told = new Set<string>();
  private wade = 0;
  /** Seconds spent off in the woods. The dogs give it a moment, then take you back. */
  private lost = 0;
  private helped = false;
  private crack = 0;
  /** Seconds since the caribou began to cross, or -1 while they wait. */
  private crossingFor = -1;

  constructor(private readonly getSave: () => Save, private readonly bus: Bus, private readonly fx: Particles, private readonly col: Collision, private readonly talk: (lines: ReturnType<typeof fernTalk>) => void) {
    this.group.visible = false;
    const k = new Kit();
    k.of('metal').cyl(0.2, 0.22, 0.07, 0xc79a4b, 0, 0, 0, undefined, 16).cyl(0.17, 0.2, 0.05, 0xc79a4b, 0, 0.46, 0, undefined, 16).cone(0.19, 0.14, 0xc79a4b, 0, 0.51, 0, undefined, 16).roll(0.07, 0.014, 0xc79a4b, 0, 0.69, 0, { rx: Math.PI / 2 }, 0);
    for (let i = 0; i < 5; i++) k.bar(Math.cos(i * 1.257) * 0.18, 0.06, Math.sin(i * 1.257) * 0.18, Math.cos(i * 1.257) * 0.165, 0.47, Math.sin(i * 1.257) * 0.165, 0.012, 0xc79a4b, { of: 'metal' });
    this.flame.add(new Kit().soft([[0, 0, 0, 0.05, 0.05], [0, 0.08, 0, 0.095, 0.095], [0.01, 0.18, 0, 0.06, 0.06], [0, 0.31, 0, 0.004, 0.004]], 0xffb04a, { finish: 'glow', ref: 'z', sides: 10, steps: 4 }).ball(0.045, 0xfff0c0, 0, 0.08, 0.05, { finish: 'glow' }).build(false));
    this.flame.position.y = 0.08;
    this.load.add(k.build(), this.flame);
    this.load.position.set(0, 0.5, 0.55);
    this.load.scale.setScalar(1.25);
    this.interactables.push({
      id: 'talk:fern', label: 'Talk to Fern', x: FERN.x, y: heightAt(FERN.x, FERN.z), z: FERN.z, radius: 3.4, enabled: () => this.on, run: () => this.talk(fernTalk(this.getSave())),
    });
  }

  get on(): boolean { return this.getSave().trek.on; }

  /** Laid out the first time you set off, so the valley never pays for it. */
  build(scale: number): Built {
    if (this.built) return this.built;
    const halos = new Halos();
    const marks = buildTrekscape(this.col, halos);
    const trees = plantTrek(rng(1925));
    for (const t of trees) this.col.addPost({ x: t.x, z: t.z, r: 0.38 * t.scale, minY: t.y - 1, maxY: t.y + 5 });
    this.col.addPost({ x: FERN.x, z: FERN.z, r: 0.45, minY: heightAt(FERN.x, FERN.z), maxY: heightAt(FERN.x, FERN.z) + 1.8 });
    const forest = new Forest(trees, TRAIL);
    const glow = [10, TREK.ridge, TREK.cabin].map((t) => {
      const at = beside(t, 0);
      return { t, at: new THREE.Vector2(at.x, at.z), map: lampMap(halos.lamps.map((l) => ({ ...l, x: l.x - at.x, z: l.z - at.z })).filter((l) => Math.max(Math.abs(l.x), Math.abs(l.z)) < 270)) };
    });
    const fern = makeGnome(FERN.look);
    fern.root.position.set(FERN.x, heightAt(FERN.x, FERN.z), FERN.z);
    const herd = HERD.map(() => makeCritter('caribou'));
    const wood = WOOD.map(([t, s]) => {
      const k = new Kit();
      for (let i = 0; i < 6; i++) k.cyl(0.09, 0.09, 0.62, i % 2 ? 0xd9b98a : 0xb98d5e, ((i % 3) - 1) * 0.19 + (i > 2 ? 0.06 : 0), 0.1 + (i > 2 ? 0.16 : 0) - 0.31, 0, { rx: Math.PI / 2, of: 'wood' }, 8);
      for (const e of [-0.16, 0.16]) k.roll(0.3, 0.022, 0xff7a3a, 0, 0.18, e, { rx: Math.PI / 2, sy: 0.6 }, 0);
      const m = k.build();
      const p = beside(t, s);
      m.position.set(p.x, heightAt(p.x, p.z), p.z);
      m.rotation.y = t;
      return m;
    });
    const points = halos.build();
    halos.mesh!.material.uniforms.uScale.value = scale;
    this.group.add(marks.group, makeTrekTerrain(this.col, trees), forest.group, points, makeFlames(marks.flames), fern.root, ...herd.map((h) => h.root), ...wood);
    this.built = { marks, halos, forest, glow, fern, herd, wood };
    this.sync();
    return this.built;
  }

  /** Puts everything back the way it was before setting out. */
  restart(): void {
    const s = this.getSave();
    s.trek = { ...s.trek, on: true, met: s.trek.stage > 0, wood: s.trek.stage > 0 ? WOOD.map((_, i) => i) : [] };
    this.crossingFor = -1;
    this.told.clear();
    this.wade = this.lost = 0;
    this.sync();
  }

  sync(): void {
    const s = this.getSave().trek;
    if (!this.built) return;
    this.built.wood.forEach((m, i) => { m.visible = !s.wood.includes(i); });
    this.built.marks.lantern.set(s.stage > 0);
  }

  /** The sky follows the journey: blue dawn, a low gold noon, dusk by the time you're off the ridge. */
  act(t: number): number {
    if (this.getSave().trek.stage > 0 && t > TREK.cabin - 160) return 5;
    return t < 130 ? 3 : t < 430 ? 2 : t < 1850 ? 1 : t < 2130 ? 2 : 3;
  }

  private once(id: string, title: string, sub: string): void {
    if (this.told.has(id)) return;
    this.told.add(id);
    this.bus.emit('banner', { title, sub });
  }

  /** The nearest caribou still on the trail ahead, in metres, or Infinity. */
  private blockedAhead(p: Player): number {
    if (this.crossingFor < 0) return Infinity;
    let near = Infinity;
    HERD.forEach(([dt, from]) => {
      const side = from + this.crossingFor * WALK;
      const ahead = TREK.herd + dt + p.pos.z;
      if (side > -9 && side < 8 && ahead > -3) near = Math.min(near, ahead);
    });
    return near;
  }

  /** The dogs know the job. They stop for caribou, and in a whiteout they find the trail themselves. */
  steer(p: Player, input: InputFrame): InputFrame {
    if (!p.sledding) return input;
    if (this.blockedAhead(p) < 24) return { ...input, moveX: 0, moveZ: 0, jump: false, brake: true };
    const t = -p.pos.z;
    const storm = stormAt(t);
    const side = lateral(p.pos.x, p.pos.z);
    const pushing = Math.hypot(input.moveX, input.moveZ) > 0.15;
    const between = t > 40 && t < TREK.cabin - 50 && Math.abs(t - TREK.river) > 32;
    const astray = between && pushing && (Math.abs(side) > 26 || (p.speed < 1.5 && Math.abs(side) > 6));
    // Once they've taken over they see it through, back to within sight of the markers
    if (astray) this.lost += 1 / 60;
    else if (this.lost < 2.5 || Math.abs(side) < 5 || !between) this.lost = 0;
    // Easy on the ice, so there's time to pick a line
    if (Math.abs(t - TREK.river) < 44 && p.speed > 11) input = { ...input, moveX: input.moveX * 0.8, moveZ: input.moveZ * 0.55 };
    if (!pushing || input.brake || (storm < 0.25 && this.lost < 2.5)) return input;
    // Heading that brings the team back to the middle of the trail a little way ahead
    const back = Math.sin(p.yaw) * Math.sin(lineYaw(t)) + Math.cos(p.yaw) * Math.cos(lineYaw(t)) < -0.3;
    if (back) return input;
    const want = lineYaw(t + 6) + Math.atan2(side, 13);
    const off = Math.max(-1.3, Math.min(1.3, wrapAngle(want - p.yaw) * 2.4));
    const trust = this.lost >= 2.5 ? 1 : Math.max(0, 1 - Math.max(0, Math.abs(input.moveX) - 0.45) * 2.5) * storm;
    const pace = 1 - 0.42 * storm;
    return { ...input, moveX: input.moveX + (-Math.sin(off) - input.moveX) * trust, moveZ: (input.moveZ + (-Math.cos(off) - input.moveZ) * trust) * pace };
  }

  update(dt: number, p: Player): void {
    const s = this.getSave();
    const t = -p.pos.z;
    const storm = stormAt(t);
    this.rested = Math.max(0, this.rested - dt);
    p.pep = this.rested > 0 ? 1.08 : 1;
    p.chillScale = -1.5 + storm * 12; // It grows back by itself wherever the air is still
    p.warmth = Math.max(p.maxWarmth * EMBER, p.warmth);

    if (t > 60 && t < 240) this.once('flats', 'Goldstream Flats', 'Follow the orange markers. Fire builds the flame up, and wind wears it down, but it never goes out.');

    // Caribou set off when you're close enough to enjoy it
    if (this.crossingFor < 0 && t > TREK.herd - 215 && t < TREK.herd - 20) this.crossingFor = 0;
    if (this.crossingFor >= 0) this.crossingFor += dt;
    // Said early, so the words are gone by the time there's something to look at
    if (t > TREK.herd - 190 && t < TREK.herd - 20) this.once('herd', 'Caribou!', 'The Fortymile herd has been using this crossing longer than we have. Let them by.');

    // The river
    const near = Math.abs(t - TREK.river);
    if (near < 170 && t < TREK.river - 20) this.once('river', 'The Tolovana', 'The black patches are open water. Keep just left of the spruce boughs and you’ll be fine.');
    if (near < 27 && p.grounded && p.speed > 3 && (this.crack -= dt) < 0) {
      this.crack = 0.9 + Math.random() * 1.6;
      this.bus.emit('sfx', { name: 'crack' });
    }
    this.wade = Math.max(0, this.wade - dt);
    if (inLead(p.pos.x, p.pos.z) && p.grounded) {
      const slow = Math.exp(-(p.speed > 4.5 ? 5 : 0) * dt);
      p.vel.x *= slow;
      p.vel.z *= slow;
      if (this.wade <= 0) {
        p.warmth = Math.max(p.maxWarmth * EMBER, p.warmth - 22);
        this.bus.emit('sfx', { name: 'splash' });
        this.bus.emit('toast', { text: 'Overflow! Only ankle deep, but the flame hates it. Look for the boughs' });
        this.fx.puff(p.pos.x, p.pos.y + 0.3, p.pos.z, 0x9fc4d6, 22);
      }
      this.wade = 1.4;
    }

    if (storm > 0.05 && t < TREK.ridge) this.once('storm', 'Windy Ridge', 'You can’t see the trail, but Tok can feel it. Push forward and let the dogs lead.');
    if (t > TREK.storm[1] + 10 && t < TREK.storm[1] + 120) this.once('lee', 'Out of the wind', 'All downhill from here. There’s a light in the trees.');
    if (storm > 0.1) for (let i = 0; i < 2; i++) if (Math.random() < storm) this.fx.drift(p.pos.x, p.pos.y, p.pos.z - 6, 15);
    const helping = this.lost >= 2.5;
    if (helping && !this.helped) this.bus.emit('toast', { text: 'Tok has had enough of that and turns for the trail' });
    this.helped = helping;

    // Fern's woodpile
    if (s.trek.met && s.trek.wood.length < WOOD.length) WOOD.forEach(([wt, ws], i) => {
      const w = beside(wt, ws);
      if (s.trek.wood.includes(i) || Math.hypot(p.pos.x - w.x, p.pos.z - w.z) > 1.9) return;
      s.trek.wood.push(i);
      this.fx.sparkle(w.x, heightAt(w.x, w.z) + 0.6, w.z, 0xffc46a, 18);
      this.bus.emit('sfx', { name: 'collect' });
      this.bus.emit('toast', { text: s.trek.wood.length < WOOD.length ? `Firewood, ${s.trek.wood.length} of ${WOOD.length}` : 'That’s all of it. Take it to Fern' });
      this.bus.emit('changed');
    });
  }

  light(p: Player): void {
    const s = this.getSave();
    s.trek.stage = 1;
    p.warmth = p.maxWarmth;
    const l = this.built!.marks.lantern;
    this.fx.sparkle(l.x, l.y, l.z, 0xffc45c, 70, 1.6);
    this.bus.emit('sfx', { name: 'lantern' });
    this.bus.emit('banner', { title: 'Two lights in the dark', sub: 'You’ve carried the flame to the halfway cabin. The road to Quill Creek goes on from here, in the next part.' });
    this.bus.emit('changed');
  }

  care(x: number, y: number, z: number): void {
    const line = DOG_CARE[this.cares++ % DOG_CARE.length];
    this.rested = Math.max(this.rested, 120);
    this.fx.sparkle(x, y + 1, z, 0xffa0b4, 12, 0.6);
    this.bus.emit('sfx', { name: 'bark', pitch: 1.15 });
    this.bus.emit('toast', { text: line });
  }

  /** Where to go next. The marker leads round the bends; the map asks for the real spot. */
  objective(p: { x: number; z: number }, lead = true): Objective {
    const s = this.getSave().trek;
    const t = -p.z;
    const to = (text: string, at: number): Objective => ({ text, place: 'plaza', far: Math.max(0, at - t), ...beside(lead ? Math.min(at, t + LEAD) : at, 0) });
    if (t < TREK.herd - 30) return to('Follow the trail north', TREK.herd);
    if (t < TREK.river - 45) return to('Carry the flame to the Tolovana', TREK.river - 36);
    if (t < TREK.river + 28) {
      // Bough to bough, so the marker never points across open water
      const next = BOUGHS.find(([at]) => at > t + 9) ?? [TREK.river + 34, 0];
      return { ...to('Follow the spruce boughs across', TREK.river + 34), ...(lead ? beside(next[0], next[1]) : {}) };
    }
    if (t < TREK.storm[1]) return to('Over Windy Ridge', TREK.storm[1] + 12);
    if (s.stage > 0) return { text: 'Rest here, or ask Fern the way home', place: 'plaza', x: FERN.x, z: FERN.z };
    if (s.met && s.wood.length < WOOD.length) {
      const left = WOOD.filter((_, i) => !s.wood.includes(i)).map(([wt, ws]) => beside(wt, ws)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      return { text: `Bring in Fern’s firewood, ${s.wood.length} of ${WOOD.length}`, place: 'plaza', ...left[0] };
    }
    if (!s.met && t < TREK.cabin - 45) return to('Down to the halfway cabin', TREK.cabin - 3);
    return { text: s.met ? 'Take the wood to Fern' : 'Down to the halfway cabin', place: 'plaza', x: FERN.x, z: FERN.z };
  }

  activity(p: Player): string | null {
    if (p.sledding && this.blockedAhead(p) < 30) return 'Letting them by';
    return p.sledding && stormAt(-p.pos.z) > 0.4 ? 'Tok has the trail' : null;
  }

  render(dt: number, time: number, x: number, z: number, flame: number): void {
    const b = this.built;
    if (!b) return;
    const s = 0.45 + flame * 0.8;
    this.flame.scale.set(s, s * (1 + Math.sin(time * 13) * 0.07 + Math.sin(time * 7.3) * 0.05), s);
    b.herd.forEach((h, i) => {
      const [at, from] = HERD[i];
      const going = this.crossingFor >= 0;
      const side = Math.min(TREK.roam + 60, from + Math.max(0, this.crossingFor) * WALK);
      const p = beside(TREK.herd + at, side);
      h.root.visible = Math.abs(TREK.herd + z) < 260 && side < TREK.roam + 55;
      if (!h.root.visible) return;
      h.root.position.set(p.x, heightAt(p.x, p.z), p.z);
      h.root.rotation.y = Math.PI / 2;
      h.animate(dt, time + i, going ? WALK * 0.55 : 0);
    });
    const d = Math.hypot(x - FERN.x, z - FERN.z);
    b.fern.root.visible = d < 170;
    b.fern.root.rotation.y += wrapAngle((d < 12 ? Math.atan2(x - FERN.x, z - FERN.z) : FERN.yaw) - b.fern.root.rotation.y) * Math.min(1, dt * 4);
    if (d < 60) b.fern.animate(dt, time, 0, 'walk');
    for (const w of b.marks.steam) if (Math.hypot(w.x - x, w.z - z) < 90 && Math.random() < dt * 1.6) this.fx.plume(w.x, w.y, w.z, 2.6);
  }
}
