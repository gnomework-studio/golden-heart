import * as THREE from 'three';
import { makeDog, makeGnome, makeMoose, makeRaven, type Dog, type Gnome } from '../art/creatures';
import { Kit } from '../art/kit';
import { makeCritter } from '../art/wildlife';
import type { Bus } from '../core/bus';
import type { Save } from '../core/save';
import type { Objective, Talk } from '../data/story';
import { CHAPTERS, CIRCLE, DOG_CARE, hostTalk } from '../data/trek';
import { Halos, makeFlames, type Particles } from '../render/effects';
import { Forest, TRAIL } from '../render/forest';
import { lampMap, makeTrekTerrain } from '../render/landscape';
import { wrapAngle } from '../render/camera';
import type { InputFrame, Interactable } from '../types';
import type { Collision } from '../world/collision';
import { heightAt, rng } from '../world/geography';
import { LEGS, TREK, TREK_EDGE, beside, iceDist, inLead, lateral, legIndex, legNow, lineX, lineYaw, pathSide, plantTrek, setLeg, stormAt, windAt } from '../world/trek';
import { buildTrekscape, type TrekMarks } from '../world/trekscape';
import type { Player } from './player';

/** The flame never drops below this share of full, whatever the weather does. */
export const EMBER = 0.18;
/** Every host stands in the same spot by their fire. */
export const HOST = beside(TREK.cabin - 3, 8);
/** The caribou groups: [metres before or after, how far out]. */
const HERD: ReadonlyArray<readonly [number, number]> = [[0, -38], [5, -46], [-4, -55], [2, -66]];
const WALK = 4.2;
/** How far ahead the marker leads. */
const LEAD = 80;
/** Seconds of being thoroughly lost, or stuck, before the dogs quietly sort it out. */
const PATIENCE = 2.5;
/** Seconds each house takes to notice, once the last lantern is lit. */
const WAKE = 1.15;

interface Built {
  leg: number;
  marks: TrekMarks; halos: Halos; forest: Forest; terrain: THREE.Object3D;
  glow: Array<{ t: number; map: THREE.DataTexture; at: THREE.Vector2 }>;
  /** The far end with its windows lit, for the village. */
  awake: THREE.DataTexture | null;
  host: Gnome;
  herd: Array<ReturnType<typeof makeCritter>>;
  moose: ReturnType<typeof makeMoose> | null;
  wolves: Dog[];
  raven: ReturnType<typeof makeRaven> | null;
  guest: Dog | null;
}

/**
 * Chapter two: four legs from Fairbanks to Quill Creek. Nothing here can be failed. The wind and the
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
  /** Seconds since the last lantern was lit and Quill Creek began to wake, or -1. */
  waking = -1;
  /** Which way Tok is pulling: -1 left, 1 right, 0 when you're on the trail. */
  tok = 0;
  private readonly flame = new THREE.Group();
  private cares = 0;
  private told = new Set<string>();
  private wade = 0;
  /** Seconds spent off in the woods. The dogs give it a moment, then take you back. */
  private lost = 0;
  private helped = false;
  private stuck = 0;
  private stuckAt = 0;
  private crack = 0;
  private woof = 0;
  private howl = 6;
  private clock = 0;
  /** Seconds since the caribou began to cross, or -1 while they wait. */
  private crossingFor = -1;
  /** Seconds the moose has been looking at you, or -1 before she's noticed. */
  private mulling = -1;
  private mooseSide = 0;

  constructor(private readonly getSave: () => Save, private readonly bus: Bus, private readonly fx: Particles, private readonly col: Collision, private readonly talk: (lines: Talk) => void) {
    this.group.visible = false;
    const k = new Kit();
    k.of('metal').cyl(0.2, 0.22, 0.07, 0xc79a4b, 0, 0, 0, undefined, 16).cyl(0.17, 0.2, 0.05, 0xc79a4b, 0, 0.46, 0, undefined, 16).cone(0.19, 0.14, 0xc79a4b, 0, 0.51, 0, undefined, 16).roll(0.07, 0.014, 0xc79a4b, 0, 0.69, 0, { rx: Math.PI / 2 }, 0);
    for (let i = 0; i < 5; i++) k.bar(Math.cos(i * 1.257) * 0.18, 0.06, Math.sin(i * 1.257) * 0.18, Math.cos(i * 1.257) * 0.165, 0.47, Math.sin(i * 1.257) * 0.165, 0.012, 0xc79a4b, { of: 'metal' });
    this.flame.add(new Kit().soft([[0, 0, 0, 0.05, 0.05], [0, 0.08, 0, 0.095, 0.095], [0.01, 0.18, 0, 0.06, 0.06], [0, 0.31, 0, 0.004, 0.004]], 0xffb04a, { finish: 'glow', ref: 'z', sides: 10, steps: 4 }).ball(0.045, 0xfff0c0, 0, 0.08, 0.05, { finish: 'glow' }).build(false));
    this.flame.position.y = 0.08;
    this.load.add(k.build(), this.flame);
    this.load.position.set(0, 0.5, 0.55);
    this.load.scale.setScalar(1.25);
    const host: Interactable = {
      id: 'talk:host', label: '', x: HOST.x, y: 8, z: HOST.z, radius: 3.4, enabled: () => this.on && this.waking < 0, run: () => this.talk(hostTalk(this.getSave())),
    };
    Object.defineProperty(host, 'label', { get: () => `Talk to ${this.chapter.host.name}` });
    this.interactables.push(host);
  }

  get on(): boolean { return this.getSave().trek.on; }
  get chapter() { return CHAPTERS[this.getSave().trek.leg]; }

  private clear(): void {
    const b = this.built;
    if (!b) return;
    b.forest.dispose();
    this.group.remove(b.forest.group);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      // Painted boards are one of a kind
      const face = (m.material as THREE.MeshBasicMaterial | undefined)?.map;
      if (face instanceof THREE.CanvasTexture) face.dispose();
    });
    this.group.clear();
    b.terrain.traverse((m) => ((m as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    b.halos.mesh!.material.dispose();
    for (const g of b.glow) g.map.dispose();
    b.awake?.dispose();
    this.col.clearEast(TREK_EDGE);
    this.built = null;
  }

  /** Lays out the leg you're on. Only one is ever kept, so four cost no more memory than one. */
  build(scale: number): Built {
    const n = this.getSave().trek.leg;
    if (this.built?.leg === n) return this.built;
    this.clear();
    setLeg(n);
    const leg = legNow();
    const halos = new Halos();
    const marks = buildTrekscape(this.col, halos);
    const trees = plantTrek(rng(1925 + n));
    for (const t of trees) this.col.addPost({ x: t.x, z: t.z, r: 0.38 * t.scale, minY: t.y - 1, maxY: t.y + 5 });
    const y = heightAt(HOST.x, HOST.z);
    this.col.addPost({ x: HOST.x, z: HOST.z, r: 0.45, minY: y, maxY: y + 1.8 });
    const forest = new Forest(trees, TRAIL);
    const asleep = new Set(marks.sleepers.flatMap((h) => h.halos));
    const lamps = halos.lamps;
    const lampsRound = (t: number, all = false) => {
      const at = beside(t, 0);
      return { t, at: new THREE.Vector2(at.x, at.z), map: lampMap(lamps.filter((_, i) => all || !asleep.has(i)).map((l) => ({ ...l, x: l.x - at.x, z: l.z - at.z })).filter((l) => Math.max(Math.abs(l.x), Math.abs(l.z)) < 270)) };
    };
    const glow = [10, 460, 910, 1360, 1810, TREK.cabin].map((t) => lampsRound(t));
    const host = makeGnome(this.chapter.host.look);
    host.root.position.set(HOST.x, y, HOST.z);
    const herd = leg.caribou === null ? [] : HERD.map(() => makeCritter('caribou'));
    const moose = leg.moose === null ? null : makeMoose();
    const wolves = leg.wolves ? [0x8b8a92, 0x5d5a64, 0xb9b2ab].map((coat) => makeDog({ coat, mask: 0xd9d4cf, harness: coat })) : [];
    for (const w of wolves) w.root.scale.setScalar(1.25);
    const raven = leg.raven ? makeRaven() : null;
    raven?.root.scale.setScalar(2.1);
    const guest = n === 1 ? makeDog(CIRCLE.look) : null;
    if (guest) {
      const g = beside(TREK.cabin - 1, 6.4);
      guest.root.position.set(g.x, heightAt(g.x, g.z), g.z);
      guest.root.rotation.y = 0.4;
    }
    const points = halos.build();
    halos.mesh!.material.uniforms.uScale.value = scale;
    const terrain = makeTrekTerrain(this.col, trees);
    this.group.add(marks.group, terrain, forest.group, points, makeFlames(marks.flames), host.root, ...herd.map((h) => h.root), ...wolves.map((w) => w.root));
    for (const extra of [moose, raven, guest]) if (extra) this.group.add(extra.root);
    this.built = { leg: n, marks, halos, forest, terrain, glow, awake: marks.sleepers.length ? lampsRound(TREK.cabin, true).map : null, host, herd, moose, wolves, raven, guest };
    this.sync();
    return this.built;
  }

  /** Puts a leg back the way it was before setting out on it. */
  restart(leg: number): void {
    const s = this.getSave();
    const done = s.trek.stage > leg;
    s.trek = { ...s.trek, on: true, leg, met: done, wood: done ? (CHAPTERS[leg].favour?.spots ?? []).map((_, i) => i) : [] };
    this.crossingFor = this.mulling = this.waking = -1;
    this.mooseSide = 0;
    this.told.clear();
    this.wade = this.lost = this.tok = this.stuck = 0;
  }

  sync(): void {
    const s = this.getSave().trek;
    const b = this.built;
    if (!b || b.leg !== s.leg) return;
    const ordered = this.chapter.favour?.ordered;
    b.marks.items.forEach((m, i) => {
      const got = s.wood.includes(i);
      m.before.visible = !got && (!ordered || (s.met && i === s.wood.length));
      if (m.after) m.after.visible = got;
    });
    const lit = s.stage > s.leg;
    b.marks.lantern.set(lit);
    if (b.guest) b.guest.root.visible = !lit && s.wood.length === 3;
    b.marks.sleepers.forEach((_, i) => this.wake(i, lit && (this.waking < 0 || this.waking > 1.5 + i * WAKE)));
  }

  private wake(i: number, on: boolean): void {
    const b = this.built!;
    const h = b.marks.sleepers[i];
    h.lights.visible = on;
    for (const k of h.halos) b.halos.set(k, on ? 2.7 : 0);
    const smoking = b.marks.plumes.includes(h.plumes[0]);
    if (on && !smoking) b.marks.plumes.push(...h.plumes);
    if (!on && smoking) for (const pl of h.plumes) b.marks.plumes.splice(b.marks.plumes.indexOf(pl), 1);
  }

  /** Lamplight on the snow round about, and where that picture is centred. */
  lightAt(t: number): { map: THREE.Texture; at: THREE.Vector2 } {
    const b = this.built!;
    const g = b.glow.reduce((a, c) => (Math.abs(c.t - t) < Math.abs(a.t - t) ? c : a));
    const last = g === b.glow[b.glow.length - 1];
    const up = b.awake && this.getSave().trek.stage > b.leg && (this.waking < 0 || this.waking > 1.5 + 3 * WAKE);
    return last && up ? { map: b.awake!, at: g.at } : g;
  }

  /** The sky follows the journey, and clears when you light a lantern. */
  act(t: number): number {
    if (this.getSave().trek.stage > legIndex() && t > TREK.cabin - 160) return 5;
    return this.chapter.sky.find(([to]) => t < to)![1];
  }

  private moosePlace(): { x: number; z: number; t: number } {
    const t = legNow().moose! + Math.max(0, -this.mooseSide) * 0.25;
    return { t, ...beside(t, this.mooseSide) };
  }

  /** The nearest animal still on the trail ahead, in metres, or Infinity. */
  private blockedAhead(p: Player): number {
    const { caribou, moose } = legNow();
    let near = Infinity;
    if (caribou !== null && this.crossingFor >= 0) HERD.forEach(([dt, from]) => {
      const side = from + this.crossingFor * WALK;
      const ahead = caribou + dt + p.pos.z;
      if (side > -9 && side < 8 && ahead > -3) near = Math.min(near, ahead);
    });
    if (moose !== null && this.mooseSide > -9) {
      const ahead = moose + p.pos.z;
      if (ahead > -3) near = Math.min(near, ahead);
    }
    return near;
  }

  /** You drive. The dogs only step in for animals on the trail, and when you've been lost or stuck a while. */
  steer(p: Player, input: InputFrame): InputFrame {
    if (!p.sledding) return input;
    if (this.blockedAhead(p) < 24) return { ...input, moveX: 0, moveZ: 0, jump: false, brake: true };
    const t = -p.pos.z;
    const storm = stormAt(t);
    const off = lateral(p.pos.x, p.pos.z) - pathSide(t);
    const pushing = Math.hypot(input.moveX, input.moveZ) > 0.15;
    const ice = iceDist(p.pos.x, p.pos.z);
    const open = t > 40 && t < TREK.cabin - 50 && !legNow().rivers.some((r) => Math.abs(t - r) < 32);
    const wide = storm > 0.4 ? 17 : ice < 0 ? 40 : 26;
    // Stuck means getting nowhere, however hard the sled rattles about
    if (Math.abs(t - this.stuckAt) > 4 || !pushing) { this.stuckAt = t; this.stuck = 0; } else this.stuck += 1 / 60;
    const astray = open && pushing && (Math.abs(off) > wide || (this.stuck > 1 && Math.abs(off) > 1));
    // Once they've taken over they see it through, back to within sight of the markers
    if (astray) this.lost += 1 / 60;
    else if (this.lost < PATIENCE || Math.abs(off) < 4 || !open) this.lost = 0;
    // Easy at a river crossing, so there's time to pick a line, and in a whiteout, so there's time to see
    if (legNow().rivers.some((r) => Math.abs(t - r) < 44) && p.speed > 11) input = { ...input, moveX: input.moveX * 0.8, moveZ: input.moveZ * 0.55 };
    if (storm > 0 && p.speed > 10.5) input = { ...input, moveX: input.moveX * (1 - 0.15 * storm), moveZ: input.moveZ * (1 - 0.5 * storm) };
    if (!pushing || input.brake || this.lost < PATIENCE) return input;
    if (this.lost > PATIENCE + 7) {
      // Properly wedged, so everybody out and lift
      const on = beside(t, pathSide(t));
      this.fx.puff(p.pos.x, p.pos.y + 0.5, p.pos.z, 0xf4f6ff, 26);
      p.place(on.x, on.z, lineYaw(t));
      this.lost = 0;
      return input;
    }
    // Heading that brings the team back to the good line a little way ahead
    const want = lineYaw(t + 6) + Math.atan2(off, 13);
    const turn = Math.max(-1.3, Math.min(1.3, wrapAngle(want - p.yaw) * 2.4));
    return { ...input, moveX: -Math.sin(turn), moveZ: -Math.cos(turn) };
  }

  update(dt: number, p: Player): void {
    const s = this.getSave();
    const leg = legNow();
    const t = -p.pos.z;
    const storm = stormAt(t);
    const wind = windAt(t);
    this.clock += dt;
    this.rested = Math.max(0, this.rested - dt);
    p.pep = this.rested > 0 ? 1.08 : 1;
    p.chillScale = -1.5 + wind * (storm > 0 ? 12 : 8); // It grows back by itself wherever the air is still
    p.warmth = Math.max(p.maxWarmth * EMBER, p.warmth);

    for (const w of this.chapter.says) if (t > w.from && t < w.to && !this.told.has(w.title)) {
      this.told.add(w.title);
      this.bus.emit('banner', { title: w.title, sub: w.sub });
    }

    // Caribou set off when you're close enough to enjoy it
    if (leg.caribou !== null && this.crossingFor < 0 && t > leg.caribou - 215 && t < leg.caribou - 20) this.crossingFor = 0;
    if (this.crossingFor >= 0) this.crossingFor += dt;

    // The moose takes her time
    if (leg.moose !== null) {
      if (this.mulling < 0 && Math.abs(leg.moose - t) < 30) {
        this.mulling = 0;
        this.bus.emit('sfx', { name: 'bark', pitch: 0.9 });
      }
      if (this.mulling >= 0) this.mulling += dt;
      if (this.mulling > 3.2 && this.mooseSide > -58) this.mooseSide -= 2.6 * dt;
    }

    // Wolves sing. Nobody else does while they're at it
    if (leg.wolves && t > leg.wolves[0] - 60 && t < leg.wolves[1] && (this.howl -= dt) < 0) {
      this.howl = 11 + Math.random() * 6;
      this.bus.emit('sfx', { name: 'howl' });
    }
    if (leg.raven && storm > 0.2 && (this.howl -= dt) < 0) {
      this.howl = 5 + Math.random() * 3;
      this.bus.emit('sfx', { name: 'raven' });
    }

    // The ice
    if (iceDist(p.pos.x, p.pos.z) < -1 && p.grounded && p.speed > 3 && (this.crack -= dt) < 0) {
      this.crack = (leg.ice.length ? 2.5 : 0.9) + Math.random() * 1.8;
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

    // Wind comes in gusts from one side, so there's something to lean against
    if (wind > 0.05) {
      const gust = wind * Math.max(0, Math.sin(this.clock * 0.95) * 0.75 + Math.sin(this.clock * 0.41 + 1) * 0.45);
      if (p.sledding && p.grounded) p.vel.x += gust * (p.surface === 'ice' ? 5.2 : 13) * dt;
      const flakes = storm > 0 ? 2 : 1;
      for (let i = 0; i < flakes; i++) if (Math.random() < wind * (0.35 + gust)) this.fx.drift(p.pos.x, p.pos.y, p.pos.z - 6, 11 + gust * 12);
    }

    // Tok can feel the trail through the snow. She pulls the way you need to turn, and says so if you stray
    const off = lateral(p.pos.x, p.pos.z) - pathSide(t);
    const turn = wrapAngle(lineYaw(t + 9) + Math.atan2(off, 15) - p.yaw);
    this.tok = storm > 0.35 && p.sledding && Math.abs(turn) > 0.13 ? -Math.sign(turn) * Math.min(1, Math.abs(turn) / 0.7) : 0;
    this.woof = Math.max(0, this.woof - dt);
    if (Math.abs(off) > 6 && this.woof <= 0) {
      this.woof = 2.6;
      this.bus.emit('sfx', { name: 'bark', pitch: 1.05 });
    }
    const helping = this.lost >= PATIENCE;
    if (helping && !this.helped) this.bus.emit('toast', { text: 'Tok has had enough of that and turns for the trail' });
    this.helped = helping;

    const favour = this.chapter.favour;
    if (favour && s.trek.met && s.trek.wood.length < favour.spots.length) favour.spots.forEach(([wt, ws], i) => {
      const w = beside(wt, ws);
      if (s.trek.wood.includes(i) || (favour.ordered && i !== s.trek.wood.length) || Math.hypot(p.pos.x - w.x, p.pos.z - w.z) > 1.9) return;
      s.trek.wood.push(i);
      this.fx.sparkle(w.x, heightAt(w.x, w.z) + 0.6, w.z, 0xffc46a, 18);
      const all = s.trek.wood.length === favour.spots.length;
      this.bus.emit('sfx', { name: favour.ordered && all ? 'bark' : 'collect', pitch: favour.ordered && all ? 1.4 : 1 });
      this.bus.emit('toast', { text: all ? favour.done : favour.found[s.trek.wood.length - 1] });
      this.bus.emit('changed');
    });

    if (this.waking >= 0) {
      const before = this.waking;
      this.waking += dt;
      const homes = this.built?.marks.sleepers ?? [];
      homes.forEach((h, i) => {
        const at = 1.5 + i * WAKE;
        if (before > at || this.waking <= at) return;
        this.wake(i, true);
        this.fx.sparkle(h.at.x, h.at.y + 3, h.at.z, 0xffc46a, 30, 1.3);
        this.bus.emit('sfx', { name: 'bell', note: i });
      });
    }
  }

  light(p: Player): void {
    const s = this.getSave();
    const last = s.trek.leg === LEGS.length - 1;
    if (last) this.waking = 0;
    s.trek.stage = Math.max(s.trek.stage, s.trek.leg + 1);
    p.warmth = p.maxWarmth;
    const l = this.built!.marks.lantern;
    this.fx.sparkle(l.x, l.y, l.z, 0xffc45c, 70, 1.6);
    this.bus.emit('sfx', { name: last ? 'finale' : 'lantern' });
    const [title, sub] = this.chapter.lit;
    this.bus.emit('banner', { title, sub });
    this.bus.emit('changed');
  }

  /** While Quill Creek wakes up, the camera draws back to take it all in. */
  view(): { eye: THREE.Vector3; look: THREE.Vector3; done: boolean } | null {
    if (this.waking < 0 || !this.built) return null;
    const l = this.built.marks.lantern;
    // Starts close on the lantern, then draws back over the rooftops as the windows come on
    const u = Math.min(1, this.waking / 14);
    const k = u * u * (3 - 2 * u);
    const a = 0.5 - k * 0.55;
    const r = 11 + k * 51;
    return { eye: new THREE.Vector3(l.x + Math.sin(a) * r, 8 + 3.2 + k * 15, l.z + Math.cos(a) * r), look: new THREE.Vector3(l.x - k * 3, 8 + 3.4 + k * 1.5, l.z - k * 6), done: this.waking > 15 };
  }

  care(x: number, y: number, z: number): void {
    const circle = this.getSave().trek.stage >= 2 ? ['Circle goes round nine times, sits on your foot and sighs'] : [];
    const lines = [...DOG_CARE.slice(0, 3), ...circle, ...DOG_CARE.slice(3)];
    const line = lines[this.cares++ % lines.length];
    this.rested = Math.max(this.rested, 120);
    this.fx.sparkle(x, y + 1, z, 0xffa0b4, 12, 0.6);
    this.bus.emit('sfx', { name: 'bark', pitch: 1.15 });
    this.bus.emit('toast', { text: line });
  }

  /** Where to go next. The marker leads round the bends; the map asks for the real spot. */
  objective(p: { x: number; z: number }, lead = true): Objective {
    const s = this.getSave().trek;
    const t = -p.z;
    const { goals, favour, host } = this.chapter;
    const toHost = (text: string): Objective => ({ text, place: 'plaza', ...HOST });
    if (s.stage > s.leg && t > TREK.cabin - 45) return toHost(s.leg < LEGS.length - 1 ? `Rest here, or ask ${host.name} the way on` : 'Enjoy the lights, or ask Lark the way home');
    if (!s.met || s.stage > s.leg) {
      const next = goals.find(([to]) => t < to);
      if (next) {
        const [to, text] = next;
        const far = Math.max(0, (to === TREK.cabin - 45 ? TREK.cabin : to) - t);
        if (!lead) return { text, place: 'plaza', far, ...beside(to, 0) };
        // Bough to bough on the ice, so the marker never points across open water
        const here = beside(t, pathSide(t));
        const close = Math.abs(pathSide(t + 12)) > 0.6 || iceDist(here.x, here.z) < 0;
        const ahead = Math.min(TREK.cabin, t + (close && legNow().path.length ? (legNow().ice.some((v) => v[3]) ? 30 : 11) : LEAD));
        return { text, place: 'plaza', far, ...beside(ahead, pathSide(ahead)) };
      }
    }
    if (favour && s.met && s.wood.length < favour.spots.length) {
      const left = favour.spots.filter((_, i) => !s.wood.includes(i)).map(([wt, ws]) => beside(wt, ws));
      if (!favour.ordered) left.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      return { text: `${favour.goal}, ${s.wood.length} of ${favour.spots.length}`, place: 'plaza', ...left[0] };
    }
    return toHost(s.met && favour ? `Tell ${host.name}` : `Talk to ${host.name}`);
  }

  /** No marker in a whiteout. That's what the lights, the dogs and the raven are for. */
  hidesMarker(t: number): boolean { return stormAt(t) > 0.35; }

  activity(p: Player): string | null {
    if (p.sledding && this.blockedAhead(p) < 30) return legNow().moose !== null ? 'Waiting for the moose' : 'Letting them by';
    if (!p.sledding || stormAt(-p.pos.z) < 0.35) return null;
    if (this.lost >= PATIENCE) return 'Tok has the reins';
    return this.tok < 0 ? '← Tok pulls left' : this.tok > 0 ? 'Tok pulls right →' : 'On the trail';
  }

  render(dt: number, time: number, x: number, z: number, flame: number): void {
    const b = this.built;
    if (!b) return;
    const leg = legNow();
    const s = 0.45 + flame * 0.8;
    this.flame.scale.set(s, s * (1 + Math.sin(time * 13) * 0.07 + Math.sin(time * 7.3) * 0.05), s);
    b.herd.forEach((h, i) => {
      const [at, from] = HERD[i];
      const side = Math.min(TREK.roam + 60, from + Math.max(0, this.crossingFor) * WALK);
      const p = beside(leg.caribou! + at, side);
      h.root.visible = Math.abs(leg.caribou! + z) < 260 && side < TREK.roam + 55;
      if (!h.root.visible) return;
      h.root.position.set(p.x, heightAt(p.x, p.z), p.z);
      h.root.rotation.y = Math.PI / 2;
      h.animate(dt, time + i, this.crossingFor >= 0 ? WALK * 0.55 : 0);
    });
    if (b.moose) {
      const m = this.moosePlace();
      const off = this.mulling > 3.2 && this.mooseSide > -58;
      b.moose.root.visible = Math.hypot(m.x - x, m.z - z) < 230;
      b.moose.root.position.set(m.x, heightAt(m.x, m.z) - 0.1, m.z);
      const face = off ? -Math.PI / 2 : this.mulling >= 0 && this.mulling < 3.2 ? Math.atan2(x - m.x, z - m.z) : -1.9;
      b.moose.root.rotation.y += wrapAngle(face - b.moose.root.rotation.y) * Math.min(1, dt * 2);
      b.moose.animate(dt, off ? 2.4 : 0);
    }
    b.wolves.forEach((w, i) => {
      const [from, to] = leg.wolves!;
      const t = -z;
      // Well ahead, loping across from one bank to the other
      const run = Math.max(from - 20, Math.min(to, t + 52 - i * 7));
      const side = 42 * Math.cos((Math.max(0, run - from) / (to - from)) * Math.PI) + i * 2.4;
      const p = beside(run + Math.sin(time * 0.3 + i * 2) * 3, side);
      w.root.visible = t > from - 170 && t < to + 170;
      const moving = run > from - 20 && run < to;
      const over = leg.pressure.reduce((h, r) => Math.max(h, 1 - ((run - r) / 5) ** 2), 0);
      const leap = leg.leads.reduce((h, [lt, ls, r]) => Math.max(h, 1 - (Math.hypot(p.x - lineX(lt) - ls, p.z + lt) / (r + 2)) ** 2), over);
      w.root.position.set(p.x, heightAt(p.x, p.z) + leap * 1.7, p.z);
      w.root.rotation.y += wrapAngle((moving ? lineYaw(run) : Math.atan2(x - p.x, z - p.z)) - w.root.rotation.y) * Math.min(1, dt * 3);
      if (w.root.visible) w.animate(dt, time + i * 1.3, moving ? 9 : 0);
    });
    if (b.raven) {
      const t = -z;
      const [from, to] = leg.storm!;
      const flying = t > from - 120 && t < to + 30;
      const ahead = Math.max(from - 95, Math.min(to + 45, t + 15 + Math.sin(time * 0.8) * 2));
      const p = beside(ahead, flying ? pathSide(ahead) + Math.sin(time * 0.6) * 1.1 : t > to ? 4 : 3.9);
      const y = heightAt(p.x, p.z) + (flying ? 2.9 + Math.sin(time * 1.7) * 0.25 : t > to ? 0 : 2.6);
      const r = b.raven.root;
      r.visible = t > from - 260 && t < to + 190;
      const k = Math.min(1, dt * 3.5);
      if (r.position.distanceTo(new THREE.Vector3(p.x, y, p.z)) > 60) r.position.set(p.x, y, p.z);
      else r.position.lerp(new THREE.Vector3(p.x, y, p.z), k);
      r.rotation.y = lineYaw(ahead);
      b.raven.animate(time, flying || r.position.y > y + 0.3);
    }
    const d = Math.hypot(x - HOST.x, z - HOST.z);
    b.host.root.visible = d < 170;
    b.host.root.rotation.y += wrapAngle((d < 12 ? Math.atan2(x - HOST.x, z - HOST.z) : this.chapter.host.yaw) - b.host.root.rotation.y) * Math.min(1, dt * 4);
    if (d < 60) {
      b.host.animate(dt, time, 0, 'walk');
      if (b.guest?.root.visible) b.guest.animate(dt, time, 0);
    }
    for (const w of b.marks.steam) if (Math.hypot(w.x - x, w.z - z) < 90 && Math.random() < dt * 1.6) this.fx.plume(w.x, w.y, w.z, 2.6);
  }
}
