import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { makeDog, makeGnome, makeMoose, makeSkis, type Dog, type Gnome, type Pose } from '../art/creatures';
import { Kit } from '../art/kit';
import { Audio } from '../audio/audio';
import { DOGS, LANTERN_SPOT, PEOPLE, talkTo, teamFor, type StoryAction, type Objective } from '../data/story';
import { Player, sledView } from '../play/player';
import { Quests } from '../play/quests';
import { Snowballs } from '../play/snowballs';
import { DogTeam } from '../play/team';
import { Atmosphere } from '../render/atmosphere';
import { CameraRig, wrapAngle, type Framing } from '../render/camera';
import { Halos, Particles, Tracks, makeDiamondDust, makeFlames } from '../render/effects';
import { env } from '../render/env';
import { Forest } from '../render/forest';
import { lampMap, makeTerrain } from '../render/landscape';
import type { InputFrame, Interactable } from '../types';
import { UI, type Screen } from '../ui/ui';
import { Collision } from '../world/collision';
import { BRIDGE, LADDERS, PIPE_TOP, PLACE_LIST, PLACES, heightAt, nearestPlace, plantForest, temperatureAt } from '../world/geography';
import { buildLandmarks, type Landmarks } from '../world/landmarks';
import { Bus } from './bus';
import { Input } from './input';
import { SAVE_KEY, SETTINGS_KEY, freshSave, reviveSave, storage } from './save';
import { FISH } from '../data/outdoors';
import { Trials } from '../play/trials';
import { Wildlife } from '../play/wildlife';
import { goldRush, allNotes } from '../data/extras';
import { Adventures } from '../play/adventures';
import { inMaze } from '../world/maze';
import { onPipe } from '../play/pipe';
import { HOST, Trek } from '../play/trek';
import { CHAPTERS } from '../data/trek';
import { beside, stormAt, trekPlace, windAt } from '../world/trek';
import { loadSettings, type Settings } from './settings';

const STEP = 1 / 60;
const IDLE: InputFrame = { moveX: 0, moveZ: 0, jumpHeld: false, jump: false, act: false, sled: false, ski: false, throwBall: false, brake: false };
const FIREWORKS = [0xffc45c, 0xff7a7a, 0x7fe8c0, 0x9cb8ff, 0xf5a0e0];

export class Game {
  readonly player = new Player();
  readonly quests: Quests;
  readonly trials: Trials;
  readonly wildlife: Wildlife;
  readonly adventures: Adventures;
  readonly trek: Trek;
  /** Everything that's only ever seen in the Fairbanks valley. */
  private readonly valley = new THREE.Group();
  private readonly valleyGlow: THREE.Texture;
  private pointScale = 1;
  private readonly skis = makeSkis();
  private readonly hatFlower = new Kit().ball(0.09, 0xf07fae, 0.17, 1.36, 0.16, { finish: 'glow' }).ball(0.05, 0xffe9a8, 0.19, 1.37, 0.22, { finish: 'glow' }).build(false);
  readonly ui: UI;
  readonly input: Input;
  readonly rig = new CameraRig();
  readonly team = new DogTeam();
  private readonly bus = new Bus();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly scene = new THREE.Scene();
  private readonly col = new Collision();
  private readonly marks: Landmarks;
  private readonly sky: Atmosphere;
  private readonly forest: Forest;
  private readonly fx = new Particles();
  private readonly dust = makeDiamondDust();
  private readonly halos = new Halos();
  private readonly tracks = new Tracks();
  private readonly balls: Snowballs;
  private readonly audio = new Audio();
  private readonly hero: Gnome;
  private readonly frostHair: THREE.Group;
  private readonly people: Array<{ gnome: Gnome; x: number; y: number; z: number; yaw: number; home: number }> = [];
  private readonly strays: Array<{ dog: Dog; from: string }> = [];
  private readonly moose: Array<{ rig: ReturnType<typeof makeMoose>; door: Interactable; x: number; z: number; yaw: number; speed: number; cx: number; cz: number; wait: number }> = [];
  private readonly doors: Interactable[] = [];
  private readonly lanternLight = new THREE.PointLight(0xffb45e, 0, 15, 1.6);
  private readonly fireLight = new THREE.PointLight(0xff9444, 0, 17, 1.7);
  private settings: Settings = loadSettings();
  private accumulator = 0;
  private last = 0;
  private time = 0;
  private saveTimer = 0;
  private plumeTimer = 0;
  private breathTimer = 2;
  private cinema = -1;
  private hush = 0;
  private goldDust = false;
  private near: Interactable | null = null;
  private readonly at = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private slow = { frames: 0, time: 0, scale: 1 };

  /** Say hello to the dogs. Kept to the long trail, where there's time for it. */
  private readonly kennel: Interactable = {
    id: 'dogs', label: 'Look after the dogs', x: 0, y: 0, z: 0, radius: 4.2, enabled: () => this.trek.on && !this.player.sledding && !this.team.coming,
    run: () => this.trek.care(this.kennel.x, this.kennel.y, this.kennel.z),
  };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.55, 0.96);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.sky = new Atmosphere(this.scene);
    this.marks = buildLandmarks(this.col, this.halos);
    this.valley.add(makeFlames(this.marks.flames));
    this.scene.add(this.valley);
    const trees = plantForest();
    for (const t of trees) this.col.addPost({ x: t.x, z: t.z, r: 0.38 * t.scale, minY: t.y - 1, maxY: t.y + 5 });
    this.balls = new Snowballs(this.fx, () => this.audio.play('splat'));
    this.forest = new Forest(trees);
    env.uGlowMap.value = this.valleyGlow = lampMap(this.halos.lamps);
    this.valley.add(makeTerrain(this.col, trees), this.forest.group, this.marks.group, this.halos.build());
    this.scene.add(this.fx.points, this.dust, this.tracks.mesh, this.balls.group, this.team.group, this.lanternLight, this.fireLight);

    const stored = storage.read(SAVE_KEY);
    this.quests = new Quests(reviveSave(stored), this.marks, this.fx, this.bus);
    this.valley.add(this.quests.group);
    const save = () => this.quests.save;
    this.trials = new Trials(save, this.bus, this.fx, () => { this.quests.cancelMail(); this.quests.chimeGame.stop(); });
    this.wildlife = new Wildlife(save, this.bus, this.fx);
    this.adventures = new Adventures(save, this.bus, this.fx);
    this.valley.add(this.trials.group, this.wildlife.group, this.adventures.group);
    this.trek = new Trek(save, this.bus, this.fx, this.col, (talk) => { const { host } = this.trek.chapter; this.audio.voice(host.voice); this.ui.openTalk(host, talk); });
    this.scene.add(this.trek.group);

    this.hero = makeGnome({ parka: 0xc4453d, hat: 0x2f7f86, trim: 0xf3e6d2 });
    this.frostHair = this.buildFrostHair();
    this.hero.root.add(this.frostHair, this.skis, this.hatFlower);
    this.scene.add(this.hero.root);

    for (const p of PEOPLE) {
      const gnome = makeGnome(p.look);
      const y = heightAt(p.x, p.z);
      gnome.root.position.set(p.x, y, p.z);
      gnome.root.rotation.y = p.yaw;
      this.valley.add(gnome.root);
      this.people.push({ gnome, x: p.x, y, z: p.z, yaw: p.yaw, home: p.yaw });
      this.col.addPost({ x: p.x, z: p.z, r: 0.45, minY: y, maxY: y + 1.8 });
      this.doors.push({
        id: `talk:${p.id}`, label: `Talk to ${p.name}`, x: p.x, y, z: p.z, radius: 3.2, enabled: () => true,
        run: () => {
          const s = this.quests.save;
          if (!s.met.includes(p.id)) s.met.push(p.id);
          this.audio.voice(p.voice);
          this.ui.openTalk(p, talkTo(p.id, s));
        },
      });
    }
    this.doors.push(
      {
        id: 'beacon', label: 'Light the beacon', x: this.marks.beacon.x, y: PLACES.dome.h, z: this.marks.beacon.z, radius: 4.2,
        enabled: () => this.quests.save.lit.length === 4 && !this.quests.save.finale, run: () => this.startFinale(),
      },
      {
        id: 'truck', label: 'Look at the truck', x: -17, y: PLACES.plaza.h, z: 45, radius: 4, enabled: () => this.quests.save.hasLantern,
        run: () => this.ui.toast('Plugged in for the night. The tires have frozen square, so the first mile will be bumpy'),
      },
      ...LADDERS.map(([x, z], i): Interactable => ({
        id: `ladder:${i}`, label: 'Climb the ladder', x, y: heightAt(x, z + 1), z: z + 1, radius: 2.6, enabled: () => true,
        run: () => {
          this.player.place(x, z, Math.PI / 2);
          this.player.pos.y = this.player.prev.y = PIPE_TOP;
          this.audio.play('jump');
        },
      })),
      ...this.quests.interactables,
      ...this.trials.interactables,
      ...this.adventures.interactables,
      ...this.wildlife.animals.map((a) => a.door),
      ...this.trek.interactables,
      this.kennel,
    );

    for (const d of DOGS) {
      if (!d.from) continue;
      const dog = makeDog(d.look);
      const [x, z] = LANTERN_SPOT[d.from];
      dog.root.position.set(x + 2.3, heightAt(x + 2.3, z + 1.2), z + 1.2);
      dog.root.rotation.y = 0.6;
      this.valley.add(dog.root);
      this.strays.push({ dog, from: d.from });
    }
    for (const [cx, cz] of [[-88, -118], [58, 92], [150, -100]]) {
      const rig = makeMoose();
      this.valley.add(rig.root);
      const door = this.wildlife.sketchDoor('moose', cx + 9, cz + 9, 10);
      this.doors.push(door);
      this.moose.push({ rig, door, x: cx + 9, z: cz + 9, yaw: 0, speed: 0, cx, cz, wait: 2 });
    }

    this.input = new Input(canvas);
    this.input.onTap = (x, y) => this.tapChime(x, y);
    this.ui = new UI(uiRoot, this.input, {
      begin: (fresh) => this.begin(fresh),
      settings: (patch) => { this.settings = { ...this.settings, ...patch }; storage.write(SETTINGS_KEY, this.settings); this.applySettings(); },
      action: (a) => this.act(a),
      screen: (s) => this.onScreen(s),
    }, this.settings);
    this.ui.renderTitle(stored ? this.quests.save : null);

    this.bus.on('sfx', (e) => this.audio.play(e.name, e.pitch, e.note));
    this.bus.on('toast', (e) => this.ui.toast(e.text));
    this.bus.on('banner', (e) => this.ui.banner(e.title, e.sub));
    this.bus.on('shake', (n) => this.rig.shake(n));
    this.bus.on('changed', () => { this.syncFromSave(); this.persist(); });

    addEventListener('resize', () => this.resize());
    addEventListener('pagehide', () => this.persist());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.persist();
        this.audio.suspend();
      } else this.audio.resume();
    });
    this.applySettings();
    this.spawn(false);
    this.sky.setAct(this.quests.act, true);
  }

  // --- setup and state ------------------------------------------------------------------------

  private buildFrostHair(): THREE.Group {
    const k = new Kit();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      k.cone(0.045, 0.34 + (i % 3) * 0.07, 0xeef8ff, Math.cos(a) * 0.27, 1.12, Math.sin(a) * 0.24 - 0.03, { rz: -Math.cos(a) * 0.7, rx: Math.sin(a) * 0.7 }, 5);
    }
    return k.build(false);
  }

  private spawn(home: boolean): void {
    const s = this.quests.save;
    // A save made mid-jump or inside a wall shouldn't trap anyone.
    const spot = this.col.resolve(s.x, heightAt(s.x, s.z), s.z, 0.5, 1.3);
    this.player.place(spot.x, spot.z, Math.PI);
    this.player.sledding = this.player.skiing = false;
    if (s.trek.on) this.team.park(spot.x + 2.4, spot.z, Math.PI);
    else if (home) this.team.park(PLACES.plaza.x - 9, PLACES.plaza.z + 13, Math.PI - 0.5);
    else this.team.park(spot.x + 3, spot.z + 1, Math.PI);
    this.syncFromSave();
    this.player.warmth = this.player.maxWarmth;
    this.rig.snapBehind(this.player.pos, this.player.yaw, this.blocked);
  }

  private begin(fresh: boolean): void {
    this.audio.unlock();
    this.audio.play('ui');
    if (fresh) {
      this.quests.save = freshSave();
      this.quests.cancelMail();
      this.trials.forget();
      this.adventures.reset();
      this.quests.chimeGame.stop();
      this.quests.sync();
      this.country();
      this.spawn(true);
      this.sky.setAct(0, true);
      this.sky.boost = 0;
      this.persist();
    }
    const s = this.quests.save;
    if (s.trek.on) return this.travel('Waking the dogs…', () => this.spawn(false), () => this.ui.banner('Welcome back', this.goal.text));
    this.ui.show('play');
    this.ui.banner(s.hasLantern ? 'Welcome back' : 'December 21', s.hasLantern ? this.quests.objective(this.player.pos.x, this.player.pos.z).text : 'Three hours and forty-one minutes of daylight. Use them well.');
    const unseen = PLACE_LIST.filter((p) => ['birchhill', 'garden', 'lake', 'angel'].includes(p.id) && !s.places.includes(p.id));
    if (s.hasLantern && unseen.length) this.ui.toast(`On the map to explore: ${unseen.map((p) => p.name).join(', ')}`);
  }

  /** Shows either the valley or the long trail, laying the trail out the first time. */
  private country(): void {
    const on = this.trek.on;
    if (on) this.trek.build(this.pointScale);
    this.valley.visible = !on;
    this.trek.group.visible = on;
    this.ui.away = on;
    this.team.carry(this.trek.load, on);
    env.uGlowMap.value = this.valleyGlow;
    env.uGlowAt.value.set(0, 0);
    if (!on) {
      this.player.chillScale = this.player.pep = 1;
      this.sky.storm = this.audio.gale = this.team.lean = 0;
    }
  }

  /** Changes country behind a curtain, so nobody sees the scenery being built. */
  private travel(text: string, move: () => void, arrive: () => void): void {
    this.trials.stop();
    this.quests.cancelMail();
    this.quests.chimeGame.stop();
    this.ui.show('cinema');
    this.ui.toast('');
    this.ui.veil(text);
    window.setTimeout(() => {
      this.country();
      move();
      this.sky.setAct(this.trek.on ? this.trek.act(-this.player.pos.z) : this.quests.act, true);
      this.frame(1 / 60);
      this.persist();
      this.slow.frames = this.slow.time = 0;
      this.ui.veil(null);
      this.ui.show('play');
      arrive();
    }, 150);
  }

  private setOut(leg: number): void {
    const s = this.quests.save;
    this.trek.restart(leg);
    this.syncFromSave();
    [s.x, s.z] = [beside(3, 0).x - 2.6, -3];
    const c = CHAPTERS[leg];
    this.travel(c.veil, () => { this.spawn(false); this.trek.sync(); }, () => this.ui.banner(c.setOut, c.hello));
  }

  private goHome(): void {
    const s = this.quests.save;
    s.trek.on = false;
    this.trek.waking = -1;
    [s.x, s.z] = [PLACES.plaza.x + 1, PLACES.plaza.z + 14];
    this.travel('Riding home…', () => this.spawn(true), () => this.ui.banner('Home again', s.trek.stage >= CHAPTERS.length ? 'Ask Birdie when you want to run the trail again.' : 'The flame will keep. Birdie can take you back up the trail any time.'));
  }

  private get goal(): Objective {
    const p = this.player.pos;
    if (this.trek.on) return this.trek.objective(p);
    return this.trials.objective ?? (this.quests.mail ? null : this.adventures.objective(p.x, p.z)) ?? this.quests.objective(p.x, p.z, p.y);
  }

  private readonly blocked = (x: number, y: number, z: number) => this.col.blocksView(x, y, z);

  private syncFromSave(): void {
    const s = this.quests.save;
    this.hero.lantern.visible = s.hasLantern;
    this.frostHair.visible = s.soaked;
    this.trials.sync();
    this.adventures.sync();
    this.hatFlower.visible = this.adventures.seedsDone;
    this.lanternLight.color.setHex(allNotes(s) ? 0x6dffc0 : 0xffb45e);
    this.goldDust = goldRush(s);
    this.player.maxWarmth = 100 + s.cocoa.length * 10 + (s.soaked ? 20 : 0) + (s.fish.length === FISH.length ? 10 : 0);
    this.team.hitch(teamFor(s));
    for (const d of this.strays) d.dog.root.visible = !s.lit.includes(d.from as never);
    this.trek.sync();
    if (!s.trek.on) this.sky.setAct(this.quests.act);
    this.audio.layers = s.lit.length;
  }

  private persist(): void {
    const s = this.quests.save;
    s.x = this.player.pos.x;
    s.z = this.player.pos.z;
    if (this.ui.screen !== 'title') storage.write(SAVE_KEY, s);
  }

  private act(a: StoryAction): void {
    const s = this.quests.save;
    if (a === 'trek-go') return this.setOut(s.trek.stage >= CHAPTERS.length ? 0 : s.trek.stage);
    if (a === 'trek-on') return this.setOut(Math.min(s.trek.leg + 1, CHAPTERS.length - 1));
    if (a === 'trek-home') return this.goHome();
    if (a === 'trek-light') {
      this.trek.light(this.player);
      if (this.trek.waking >= 0) this.ui.show('cinema');
      return;
    }
    if (a === 'trek-ask') {
      s.trek.met = true;
      this.bus.emit('changed');
      return this.ui.toast(this.trek.chapter.favour!.hint);
    }
    if (a === 'give-lantern') {
      s.hasLantern = true;
      this.syncFromSave();
      this.persist();
      this.audio.play('success');
      this.ui.banner('Tok is ready to run', 'Press Shift to ride. Creamer’s Field is over the bridge and north.');
    } else this.trials.stop();
    if (a === 'give-lantern') return;
    if (a === 'take-skis') {
      s.skis = true;
      this.syncFromSave();
      this.persist();
      this.audio.play('success');
      this.ui.banner('Skis on loan', 'Press R to step in and out of them. The loop starts right here, up the back of the hill.');
      return;
    }
    if (a === 'start-garden') return this.adventures.startGarden();
    if (a === 'run-mail') this.quests.start('northpole');
    else this.quests.start(a.replace('start-', '') as 'creamers' | 'icepark' | 'dredge');
  }

  private onScreen(s: Screen): void {
    if (s === 'map') {
      const p = this.player;
      this.ui.renderMap(this.quests.save, p.pos.x, p.pos.z, p.yaw, this.team.size && !p.sledding ? { x: this.team.pos.x, z: this.team.pos.z } : null, this.trek.on ? this.trek.objective(p.pos, false) : this.goal);
    }
    if (s === 'pause') this.persist();
  }

  private applySettings(): void {
    this.audio.musicVolume = this.settings.music;
    this.audio.sfxVolume = this.settings.sfx;
    this.audio.volumes();
    this.sky.setQuality(this.settings.quality);
    this.bloom.enabled = this.settings.quality !== 'low';
    this.slow.scale = 1;
    this.resize();
  }

  private resize(): void {
    const w = Math.max(1, innerWidth);
    const h = Math.max(1, innerHeight);
    const cap = { low: 1, medium: 1.5, high: 2 }[this.settings.quality];
    const ratio = Math.min(devicePixelRatio || 1, cap) * this.slow.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.sky.resize(w * ratio, h * ratio);
    this.rig.setAspect(w / h);
    const scale = (h * ratio) / (2 * Math.tan((this.rig.fov * Math.PI) / 360));
    this.pointScale = scale;
    for (const m of [this.fx.points.material, this.dust.material, this.halos.mesh!.material, ...(this.trek.built ? [this.trek.built.halos.mesh!.material] : [])]) m.uniforms.uScale.value = scale;
  }

  // --- loop -----------------------------------------------------------------------------------

  start(): void {
    this.forest.update(this.renderer, this.rig.camera.position);
    this.renderer.compile(this.scene, this.rig.camera);
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.frame(dt);
      this.adapt(dt);
    });
  }

  /** If the machine can't keep up, quietly render fewer pixels. */
  private adapt(dt: number): void {
    if (document.hidden || this.slow.scale <= 0.5) return;
    this.slow.frames++;
    this.slow.time += dt;
    if (this.slow.time < 3) return;
    if (this.slow.frames / this.slow.time < 42) {
      this.slow.scale *= 0.8;
      this.resize();
    }
    this.slow.frames = this.slow.time = 0;
  }

  /** Advance and draw one frame. Public so tests can drive the game without a clock. */
  frame(dt: number, draw = true): void {
    this.time += dt;
    const screen = this.ui.screen;
    const running = screen === 'play' || screen === 'talk' || screen === 'cinema' || screen === 'ending';
    this.input.pollPad();
    if (running) {
      this.accumulator = Math.min(0.1, this.accumulator + dt);
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.step(this.input.frame());
      }
    }
    this.present(dt, running ? this.accumulator / STEP : 1);
    if (!draw) return;
    const eye = this.rig.camera.position;
    if (this.trek.on && this.ui.screen !== 'title') this.trek.built?.forest.update(this.renderer, eye);
    else this.forest.update(this.renderer, eye);
    this.sky.prepare(this.renderer, this.rig.camera);
    if (this.settings.quality === 'low') this.renderer.render(this.scene, this.rig.camera);
    else this.composer.render();
  }

  private step(frame: InputFrame): void {
    const p = this.player;
    const s = this.quests.save;
    const free = this.ui.screen === 'play';
    if (this.ui.screen === 'talk' && (frame.act || frame.jump)) this.ui.advance();
    const away = this.trek.on;
    const input = !free ? IDLE : away ? this.trek.steer(p, frame) : frame;
    const marks = away && this.trek.built ? this.trek.built.marks : this.marks;

    const pool = this.marks.pool;
    const bathing = Math.hypot(p.pos.x - pool.x, p.pos.z - pool.z) < pool.r && p.pos.y < pool.y + 0.3;
    const warm = bathing || marks.fires.some((f) => Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 5.5)
      || s.lit.some((id) => Math.hypot(this.marks.lanterns[id].x - p.pos.x, this.marks.lanterns[id].z - p.pos.z) < 6)
      || (s.trek.on && s.trek.stage > s.trek.leg && Math.hypot(HOST.x - p.pos.x, HOST.z - p.pos.z) < 12);
    p.rails = !this.trials.noRails;
    const ev = p.step(STEP, input, p.riding ? sledView(p) : this.rig.yaw, !free, this.col, this.team.size, warm);

    if (ev.jumped) { this.hero.squash(1.25); this.audio.play('jump'); }
    if (ev.landed > 3) {
      this.hero.squash(0.72);
      this.audio.play('land');
      this.fx.puff(p.pos.x, p.pos.y + 0.1, p.pos.z);
      if (p.sledding && ev.landed > 6) this.bus.emit('shake', 0.3);
    }
    if (ev.boosted) this.audio.play('hike');
    if (ev.bumped) {
      this.audio.play('thud');
      this.bus.emit('shake', Math.min(0.7, ev.bumped * 0.05));
      this.fx.puff(p.pos.x, p.pos.y + 0.6, p.pos.z, 0xf4f6ff, 16);
    }
    if (ev.step) this.audio.play(p.surface === 'ice' ? 'ice' : p.surface === 'wood' ? 'wood' : 'step', 0.9 + Math.random() * 0.2);
    if (ev.track) this.leaveTracks();
    if (p.riding && p.grounded && p.speed > 7) this.fx.snowSpray(p.pos.x - Math.sin(p.yaw), p.pos.y, p.pos.z - Math.cos(p.yaw), p.yaw, Math.min(2.6, p.speed * 0.07 + Math.abs(p.steer) * 1.4));

    if (this.goldDust && p.sledding && p.speed > 7 && Math.random() < 0.12) this.fx.sparkle(p.pos.x - Math.sin(p.yaw), p.pos.y + 0.3, p.pos.z - Math.cos(p.yaw), 0xffcf4a, 2, 0.4);
    this.updateSled(input);
    this.updateSkis(input, bathing);
    if (free && input.throwBall && !p.sledding && this.balls.cooldown <= 0) {
      p.yaw = this.balls.throw(p.pos, p.yaw, this.quests.targets);
      this.hero.throwArm();
      this.audio.play('throw');
    }
    this.balls.update(STEP, this.quests.targets, this.col);
    if (away) {
      if ((free || this.trek.waking >= 0) && this.trek.built) this.trek.update(STEP, p);
      this.team.lean += (-this.trek.tok - this.team.lean) * Math.min(1, STEP * 4);
      const t = this.team;
      Object.assign(this.kennel, { x: t.pos.x + Math.sin(t.yaw) * 3.4, y: t.pos.y, z: t.pos.z + Math.cos(t.yaw) * 3.4 });
      this.sky.setAct(this.trek.act(-p.pos.z));
    } else {
      this.quests.update(STEP, this.time, p);
      this.trials.update(STEP, p);
      this.wildlife.update(STEP, p, this.col);
      this.adventures.update(STEP, p);
      this.updateMoose();
    }

    if (bathing && !s.soaked) {
      s.soaked = true;
      this.audio.play('splash');
      this.ui.banner('Frozen hair, warm bones', 'You can carry more warmth now.');
      this.bus.emit('changed');
    }
    const here = nearestPlace(p.pos.x, p.pos.z, 0);
    if (here && free && !s.places.includes(here.id)) {
      s.places.push(here.id);
      if (here.id !== 'plaza') this.ui.banner(here.name, here.blurb);
    }

    this.near = null;
    if (free) {
      let best = Infinity;
      for (const d of this.doors) {
        const dist = Math.hypot(d.x - p.pos.x, d.z - p.pos.z);
        if (dist < d.radius && dist < best && Math.abs(d.y - p.pos.y) < 3 && d.enabled()) {
          best = dist;
          this.near = d;
        }
      }
      if (this.near && input.act) {
        if (p.sledding) this.dismount();
        this.near.run();
      }
      s.seconds += STEP;
      if ((this.saveTimer += STEP) > 10) {
        this.saveTimer = 0;
        this.persist();
      }
    }
    if (this.cinema >= 0) this.updateCinema(STEP);
  }

  private leaveTracks(): void {
    const p = this.player;
    const cx = Math.cos(p.yaw);
    const sz = -Math.sin(p.yaw);
    for (const o of p.sledding ? [-0.36, 0.36] : p.skiing ? [-0.17, 0.17] : [((this.saveTimer * 97) & 1) ? 0.15 : -0.15]) {
      this.tracks.stamp(p.pos.x + cx * o, p.pos.z + sz * o, p.yaw, p.sledding ? 0.12 : p.skiing ? 0.09 : 0.25, p.riding ? 1.35 : 0.4);
    }
  }

  private dismount(): void {
    const p = this.player;
    p.sledding = false;
    this.team.park(p.pos.x, p.pos.z, p.yaw);
    p.vel.multiplyScalar(0.2);
  }

  private updateSled(input: InputFrame): void {
    const p = this.player;
    const offBridge = Math.abs(p.pos.x - BRIDGE.x) > BRIDGE.halfWidth + 1 || p.pos.z < BRIDGE.minZ - 2 || p.pos.z > BRIDGE.maxZ + 2;
    if (p.sledding && p.surface === 'wood' && offBridge) this.dismount(); // No dogs on the pipeline
    if (input.sled && this.team.size) {
      if (p.sledding) this.dismount();
      else if (p.surface === 'wood' && offBridge) this.ui.toast('The dogs would rather stay on the ground');
      else if (Math.hypot(this.team.pos.x - p.pos.x, this.team.pos.z - p.pos.z) < 5) this.mount();
      else {
        this.team.coming = true;
        this.audio.play('whistle');
      }
    } else if (input.sled) this.ui.toast('No sled yet. Birdie has one by the clock tower');
    if (this.team.coming && !p.sledding && this.team.comeTo(STEP, p.pos) && p.grounded && p.surface !== 'wood') this.mount();
  }

  private updateSkis(input: InputFrame, bathing: boolean): void {
    const p = this.player;
    const offBridge = Math.abs(p.pos.x - BRIDGE.x) > BRIDGE.halfWidth + 1 || p.pos.z < BRIDGE.minZ - 2 || p.pos.z > BRIDGE.maxZ + 2;
    const nowhere = bathing || (p.surface === 'wood' && offBridge) || inMaze(p.pos.x, p.pos.z);
    if (p.skiing && nowhere) p.skiing = false; // Not on steps, rocks or pipes, and not in the pool
    if (!input.ski) return;
    if (!this.quests.save.skis) this.ui.toast('No skis yet. Juniper lends them out at Birch Hill');
    else if (nowhere) this.ui.toast('Not much room for skis here');
    else {
      if (p.sledding) this.dismount();
      p.skiing = !p.skiing;
      p.steer = 0;
      this.audio.play('step');
    }
  }

  private mount(): void {
    const p = this.player;
    p.sledding = true;
    p.skiing = false;
    this.team.coming = false;
    p.boost = 0;
    this.audio.play('bark');
  }

  private updateMoose(): void {
    const p = this.player;
    this.hush = Math.max(0, this.hush - STEP);
    for (const m of this.moose) {
      const d = Math.hypot(p.pos.x - m.x, p.pos.z - m.z);
      m.wait -= STEP;
      const stare = d < 13;
      if (m.wait < 0) {
        m.wait = 4 + Math.random() * 6;
        m.speed = m.speed > 0 ? 0 : 1.1;
        m.yaw = Math.hypot(m.x - m.cx, m.z - m.cz) > 16 ? Math.atan2(m.cx - m.x, m.cz - m.z) : m.yaw + (Math.random() - 0.5) * 2.4;
      }
      const v = stare ? 0 : m.speed;
      if (stare) m.yaw += wrapAngle(Math.atan2(p.pos.x - m.x, p.pos.z - m.z) - m.yaw) * STEP * 1.5;
      const spot = this.col.resolve(m.x + Math.sin(m.yaw) * v * STEP, heightAt(m.x, m.z), m.z + Math.cos(m.yaw) * v * STEP, 1, 3);
      m.x = spot.x;
      m.z = spot.z;
      Object.assign(m.door, { x: m.x, y: heightAt(m.x, m.z), z: m.z });
      m.rig.animate(STEP, v);
      if (d < 2.3) {
        // Nobody argues right of way with a moose.
        const nx = (p.pos.x - m.x) / (d || 1);
        const nz = (p.pos.z - m.z) / (d || 1);
        p.vel.x = nx * 9;
        p.vel.z = nz * 9;
        p.pos.x += nx * 0.2;
        p.pos.z += nz * 0.2;
        if (this.hush <= 0) {
          this.hush = 4;
          this.audio.play('thud');
          this.bus.emit('shake', 0.5);
          this.ui.toast('Moose have right of way. Always');
        }
      }
    }
  }

  // --- finale ---------------------------------------------------------------------------------

  private startFinale(): void {
    this.quests.save.finale = true;
    this.quests.sync();
    this.persist();
    this.cinema = 0;
    this.ui.show('cinema');
    this.syncFromSave();
    this.audio.play('finale');
    const b = this.marks.beacon;
    this.fx.sparkle(b.x, b.y, b.z, 0xffc45c, 90, 2);
  }

  private updateCinema(dt: number): void {
    const before = this.cinema;
    this.cinema += dt;
    this.sky.boost = Math.min(0.5, this.cinema * 0.07);
    if (this.cinema > 4 && Math.floor(before / 0.8) !== Math.floor(this.cinema / 0.8)) {
      // The city really does send up fireworks for the solstice.
      const c = FIREWORKS[Math.floor(Math.random() * FIREWORKS.length)];
      this.fx.burst(PLACES.dome.x + 30 + Math.random() * 40, PLACES.dome.h + 20 + Math.random() * 16, PLACES.dome.z + 20 + Math.random() * 45, c);
      this.audio.play('boom');
    }
    if (this.cinema > 17) {
      this.cinema = -1;
      this.rig.snapBehind(this.player.pos, this.player.yaw, this.blocked);
      this.ui.renderEnding(this.quests.save);
      this.ui.show('ending');
    }
  }

  // --- presentation ---------------------------------------------------------------------------

  private present(dt: number, alpha: number): void {
    const p = this.player;
    const screen = this.ui.screen;
    const s = this.quests.save;
    const pos = this.at.lerpVectors(p.prev, p.pos, alpha);
    const yaw = p.prevYaw + wrapAngle(p.yaw - p.prevYaw) * alpha;
    const calm = this.settings.calm;
    const marks = this.trek.on && this.trek.built ? this.trek.built.marks : this.marks;

    if (this.cinema >= 0) {
      const t = this.cinema / 17;
      const a = 2.5 + t * 1.9;
      const b = this.marks.beacon;
      const r = 15 - t * 4;
      this.rig.pose(new THREE.Vector3(b.x + Math.sin(a) * r, b.y + 0.4 + t * 2, b.z + Math.cos(a) * r), new THREE.Vector3(b.x, b.y + 2 + Math.min(1, t * 1.6) * 6.5, b.z), 58);
    } else if (this.trek.on && this.trek.view()) {
      const v = this.trek.view()!;
      this.rig.pose(v.eye, v.look, 58);
      if (v.done) {
        this.trek.waking = -1;
        this.rig.snapBehind(this.player.pos, this.player.yaw, this.blocked);
        this.ui.renderArrival(s);
        this.ui.show('ending');
      }
    } else if (screen === 'title') {
      const a = calm ? 0.55 : 0.55 + Math.sin(this.time * 0.05) * 0.5;
      const c = PLACES.plaza;
      this.rig.pose(new THREE.Vector3(c.x + Math.sin(a) * 25, c.h + 6.2, c.z + Math.cos(a) * 25), new THREE.Vector3(c.x - 5, c.h + 5, c.z - 4), 52);
    } else {
      if (screen === 'play') this.rig.orbit(this.input.orbitYaw, this.input.orbitPitch);
      this.rig.update(dt, pos, yaw, p.speed, { sledding: p.riding, team: p.skiing ? 0 : this.team.size, calm, steep: inMaze(pos.x, pos.z), blocked: this.blocked, frame: this.chimeView(),
        pipe: !p.sledding && onPipe(pos.x, pos.y, pos.z) });
    }
    this.rig.zoomBy(this.input.zoom);
    this.input.zoom = 1;
    this.input.orbitYaw = this.input.orbitPitch = 0;

    // The musher stands on the runners at the back of the sled.
    const back = p.sledding ? 0.95 : 0;
    this.hero.root.position.set(pos.x - Math.sin(yaw) * back, pos.y + (p.sledding ? 0.1 : 0), pos.z - Math.cos(yaw) * back);
    this.hero.root.rotation.set(0, yaw, p.sledding ? p.steer * -0.16 : p.skiing ? p.steer * -0.28 : 0);
    const pose: Pose = p.sledding ? 'ride' : p.skiing ? 'ski' : p.gliding ? 'glide' : !p.grounded ? 'air' : p.cold && p.speed < 0.5 ? 'shiver' : 'walk';
    this.hero.animate(dt, this.time, p.speed, pose);
    this.skis.visible = p.skiing;
    if (this.team.size) {
      if (p.sledding) this.team.render(dt, this.time, pos.x, pos.y, pos.z, yaw, p.speed, p.steer);
      else this.team.render(dt, this.time, this.team.pos.x, this.team.pos.y, this.team.pos.z, this.team.yaw, this.team.pace, 0);
    }
    this.people.forEach((g, i) => {
      const d = Math.hypot(pos.x - g.x, pos.z - g.z);
      g.yaw += wrapAngle((d < 9 ? Math.atan2(pos.x - g.x, pos.z - g.z) : g.home) - g.yaw) * Math.min(1, dt * 4);
      g.gnome.root.visible = d < 170 || screen === 'title';
      g.gnome.root.rotation.y = g.yaw;
      if (d < 60) g.gnome.animate(dt, this.time + i * 1.7, 0, 'walk');
    });
    const away = this.trek.on && !!this.trek.built && screen !== 'title';
    if (away) {
      const t = -pos.z;
      this.trek.render(dt, this.time, pos.x, pos.z, p.warmth / p.maxWarmth);
      this.sky.storm = stormAt(t);
      this.audio.gale = windAt(t);
      const glow = this.trek.lightAt(t);
      env.uGlowMap.value = glow.map;
      env.uGlowAt.value.copy(glow.at);
    }
    for (const d of this.strays) if (d.dog.root.visible) d.dog.animate(dt, this.time, 0);
    this.trials.render(this.time);
    this.adventures.render(dt, this.time);
    this.wildlife.render(dt, this.time, pos.x, pos.z);
    for (const m of this.moose) {
      m.rig.root.position.set(m.x, heightAt(m.x, m.z) - 0.1, m.z);
      m.rig.root.rotation.y = m.yaw;
    }

    if ((this.plumeTimer -= dt) < 0) {
      this.plumeTimer = 0.16;
      for (const pl of marks.plumes) if (Math.hypot(pl.x - pos.x, pl.z - pos.z) < 95 && Math.random() < 0.55) this.fx.plume(pl.x, pl.y, pl.z, pl.wide);
    }
    if ((this.breathTimer -= dt * (1 + p.speed * 0.12)) < 0) {
      this.breathTimer = 2.2;
      this.fx.breath(this.hero.root.position.x + Math.sin(yaw) * 0.35, pos.y + 1.1, this.hero.root.position.z + Math.cos(yaw) * 0.35, yaw);
    }
    this.fx.update(dt);

    const lamps = this.sky.lampLevel;
    this.lanternLight.position.set(this.hero.root.position.x + Math.cos(yaw) * -0.4, pos.y + 1.1, this.hero.root.position.z + Math.sin(yaw) * 0.4);
    this.lanternLight.intensity = s.hasLantern ? lamps * 5.5 * (0.95 + Math.sin(this.time * 8) * 0.05) : 0;
    let fire = marks.fires[0];
    let fireD = Infinity;
    for (const f of marks.fires) {
      const d = Math.hypot(f.x - pos.x, f.z - pos.z);
      if (d < fireD) { fireD = d; fire = f; }
    }
    this.fireLight.position.set(fire.x, fire.y + 0.5, fire.z);
    this.fireLight.intensity = lamps * 17 * (0.85 + Math.sin(this.time * 11) * 0.08 + Math.sin(this.time * 17) * 0.07);

    const eye = this.rig.camera.position;
    this.sky.update(dt, this.time, screen === 'title' ? new THREE.Vector3(PLACES.plaza.x, PLACES.plaza.h, PLACES.plaza.z) : pos, eye);
    this.dust.material.uniforms.uTime.value = calm ? 0 : this.time;
    this.dust.material.uniforms.uEye.value.copy(eye);
    const halo = (away ? this.trek.built!.halos : this.halos).mesh!.material.uniforms;
    halo.uLevel.value = lamps;
    halo.uFog.value = (this.scene.fog as THREE.FogExp2).density;
    this.audio.update(dt, p.speed, p.riding, pos.y, p.sledding);

    const goal = this.goal;
    this.ui.hud(dt, {
      flame: away, place: away ? trekPlace(-p.pos.z) : nearestPlace(p.pos.x, p.pos.z)?.name ?? (p.surface === 'ice' ? 'Chena River' : 'Tanana Valley'),
      temp: away ? Math.round(-31 - 13 * stormAt(-p.pos.z) - Math.max(0, p.pos.y) * 0.1) : temperatureAt(p.pos.x, p.pos.z), act: this.sky.actName, goal, dist: goal.far ?? Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z), busy: away ? this.trek.activity(p) : this.trials.activity ?? this.adventures.activity ?? this.quests.activity,
      camYaw: this.rig.yaw, goalYaw: Math.atan2(goal.x - p.pos.x, goal.z - p.pos.z), warmth: p.warmth, maxWarmth: p.maxWarmth, speed: p.speed, sledding: p.riding, skis: s.skis,
      lit: s.lit.length, prompt: this.near?.label ?? null, mark: this.goalMark(goal, goal.far ?? Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z)),
    });
  }

  /** While the chimes play, stand back far enough to see all four. */
  private chimeView(): Framing | null {
    const c = this.marks.chimes;
    const p = this.player.pos;
    const x = (c[0].x + c[3].x) / 2;
    const on = this.quests.chimeGame.state === 'listen' || this.quests.chimeGame.state === 'repeat';
    return on && Math.hypot(p.x - x, p.z - c[0].z) < 26 ? { x, y: c[0].y + 0.6, z: c[1].z, width: 13.5 } : null;
  }

  private tapChime(x: number, y: number): boolean {
    if (this.ui.screen !== 'play' || !this.chimeView() || this.quests.chimeGame.state !== 'repeat') return false;
    let best = Math.max(44, innerWidth * 0.11);
    let hit = -1;
    this.marks.chimes.forEach((c, i) => {
      this.spot.set(c.x, c.y, c.z).project(this.rig.camera);
      const dx = (this.spot.x * 0.5 + 0.5) * innerWidth - x;
      const dy = (0.5 - this.spot.y * 0.5) * innerHeight - y;
      const d = Math.max(Math.abs(dx), Math.abs(dy) * 0.45); // They're tall
      if (d < best) { best = d; hit = i; }
    });
    if (hit >= 0) this.quests.strike(hit);
    return hit >= 0;
  }

  /** Where the goal sits on screen, in 0..1. Pinned to the side it's on when out of view. */
  private goalMark(goal: { x: number; z: number; y?: number }, dist: number): { x: number; y: number; side: number } | null {
    if ((this.trek.on && this.trek.hidesMarker(-this.player.pos.z)) || dist < 7 || this.ui.screen !== 'play' || this.chimeView()) return null;
    const cam = this.rig.camera;
    cam.updateMatrixWorld();
    this.spot.set(goal.x, (goal.y ?? heightAt(goal.x, goal.z)) + 3.4, goal.z).applyMatrix4(cam.matrixWorldInverse);
    const behind = this.spot.z > -0.5;
    const right = this.spot.x > 0 ? 1 : -1;
    this.spot.applyMatrix4(cam.projectionMatrix);
    // Held sideways, the hearts and the stick fill the left edge, so the marker stays inside them.
    const wide = cam.aspect > 1;
    if (behind || this.spot.x > 0.84 || this.spot.x < (wide ? -0.44 : -0.84)) return { x: 0.5 + right * (wide && right < 0 ? 0.22 : 0.42), y: wide ? 0.5 : 0.56, side: right };
    return { x: 0.5 + this.spot.x / 2, y: Math.max(0.32, Math.min(0.6, 0.5 - this.spot.y / 2)), side: 0 };
  }

  get stats(): { calls: number; triangles: number; textures: number; geometries: number } {
    this.renderer.render(this.scene, this.rig.camera);
    const i = this.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries };
  }

}
