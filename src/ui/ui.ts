import type { Input } from '../core/input';
import { LANTERNS, type Save } from '../core/save';
import type { Settings } from '../core/settings';
import { teamFor, type Objective, type Person, type StoryAction, type Talk } from '../data/story';
import { NOTES, RUNS, bestOf, isOpen, medalFor } from '../data/extras';
import { FISH, SEEDS } from '../data/outdoors';
import { COCOA, NUGGETS, PLACES, PLACE_LIST } from '../world/geography';
import { wrapAngle } from '../render/camera';
import { drawMap } from './map';
import { controls, forDevice } from './words';

export type Screen = 'title' | 'play' | 'talk' | 'map' | 'pause' | 'ending' | 'cinema';

export interface UIHooks {
  begin: (fresh: boolean) => void;
  settings: (patch: Partial<Settings>) => void;
  action: (a: StoryAction) => void;
  screen: (s: Screen) => void;
}

const heart = '<svg viewBox="0 0 24 24"><path d="M12 21C4 15 2 11 2 8a5 5 0 0 1 10-1.6A5 5 0 0 1 22 8c0 3-2 7-10 13Z"/></svg>';
const KEYS = [['W A S D', 'move'], ['Space', 'jump, glide, sprint'], ['Shift', 'sled'], ['F', 'snowball'], ['M', 'map']];

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class UI {
  screen: Screen = 'title';
  private readonly root: HTMLElement;
  private talkState: { talk: Talk; line: number } | null = null;
  /** Out on the long trail, so the pause menu offers a way home. */
  away = false;
  private bannerTimer = 0;
  private toastTimer = 0;
  private keysTimer = 40;
  private readonly cache = new Map<string, string>();
  private readonly pins: Array<{ node: HTMLElement; yaw: number }> = [];
  private readonly touch = matchMedia('(pointer: coarse)').matches;

  constructor(root: HTMLElement, private readonly input: Input, private readonly hooks: UIHooks, private settings: Settings) {
    this.root = root;
    root.classList.toggle('touch', this.touch);
    root.innerHTML = `
      <div class="frost" id="frost"></div>
      <div class="hud off" id="hud">
        <div class="where"><h2 id="place"></h2><p id="temp"></p></div>
        <div class="goal"><div class="compass" id="compass"></div><b id="goal"></b><span id="far"></span><div><span class="busy" id="busy" hidden></span></div></div>
        <div class="tools"><button id="b-map">Map</button><button id="b-pause">Pause</button></div>
        <div class="vitals"><div><span id="gauge">Warmth</span><span id="ride"></span></div><div class="meter" id="meter"><i></i></div><div class="lamps" id="lamps" role="img">${heart.repeat(4)}</div></div>
        <div class="keys" id="keys">${KEYS.map(([k, v]) => `<span>${v}<kbd>${k}</kbd></span>`).join('')}</div>
        <div class="mark" id="mark" hidden aria-hidden="true"><i></i><span></span></div>
        <button class="prompt" id="prompt" hidden><kbd>E</kbd><span></span></button>
        <div class="pad" id="pad" hidden>
          <div class="stick" id="stick"><i></i></div>
          <button class="act" id="t-jump" style="right:22px;bottom:30px;width:82px;height:82px">Jump</button>
          <button class="act" id="t-sled" style="right:114px;bottom:26px">Sled</button>
          <button class="act" id="t-ski" style="right:104px;bottom:100px" hidden>Skis</button>
          <button class="act" id="t-throw" style="right:28px;bottom:126px">Throw</button>
        </div>
      </div>
      <div class="toasts" id="toasts" aria-live="polite"></div>
      <div class="banner" id="banner" hidden><h2></h2><p></p></div>
      <div class="talk" id="talk" hidden role="dialog" aria-label="Conversation"><h2></h2><small></small><p></p><footer></footer></div>
      <div class="title" id="title"><div>
        <h1>Golden<br>Heart</h1>
        <p>Fairbanks, Alaska. Forty below on the longest night of the year, and somebody has to turn the lights back on.</p>
        <div class="row" id="title-row"></div>
      </div></div>
      <div class="sheet" id="pause" hidden></div>
      <div class="sheet" id="map" hidden><div class="card map">
        <canvas id="paper" role="img" aria-label="Trail map of the valley"></canvas>
        <div><h2>Trail map</h2><p id="m-goal"></p><h3>Your team</h3><div class="team" id="m-team"></div><h3>Found so far</h3><p id="m-found"></p><h3>Trail times</h3><ul class="runs" id="m-runs"></ul><h3>Field notes</h3><ul class="notes" id="m-notes"></ul><div class="row"><button class="solid" id="m-close">Back to the trail</button></div></div>
      </div></div>
      <div class="sheet" id="ending" hidden></div>
      <div class="veil" id="veil" hidden><p></p></div>`;

    const compass = el(root, '#compass');
    // Yaw 0 faces +z, which is south.
    for (const [label, yaw] of [['N', Math.PI], ['E', Math.PI / 2], ['S', 0], ['W', -Math.PI / 2]] as const) {
      const node = document.createElement('i');
      node.textContent = label;
      compass.append(node);
      this.pins.push({ node, yaw });
    }
    const pin = document.createElement('i');
    pin.className = 'pin';
    compass.append(pin);
    this.pins.push({ node: pin, yaw: 0 });

    const click = (id: string, fn: () => void) => el(root, id).addEventListener('click', fn);
    click('#b-map', () => this.menu('map'));
    click('#b-pause', () => this.menu('pause'));
    click('#m-close', () => this.show('play'));
    click('#prompt', () => input.press('Act'));
    click('#talk', () => this.advance());
    input.onMenu = (k) => this.menu(k);
    this.setupTouch();
  }

  private setupTouch(): void {
    if (!this.touch) return;
    el(this.root, '#pad').hidden = false;
    const stick = el(this.root, '#stick');
    const nub = stick.firstElementChild as HTMLElement;
    let id = -1;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const r = stick.getBoundingClientRect();
      let x = (e.clientX - r.left - r.width / 2) / 50;
      let z = (e.clientY - r.top - r.height / 2) / 50;
      const m = Math.hypot(x, z);
      if (m > 1) { x /= m; z /= m; }
      this.input.stickX = x;
      this.input.stickZ = z;
      nub.style.translate = `${x * 42}px ${z * 42}px`;
    };
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e); });
    stick.addEventListener('pointermove', move);
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      this.input.stickX = this.input.stickZ = 0;
      nub.style.translate = '';
    };
    stick.addEventListener('pointerup', up);
    stick.addEventListener('pointercancel', up);
    const jump = el(this.root, '#t-jump');
    jump.addEventListener('pointerdown', () => { this.input.press('Jump'); this.input.touchJump = true; });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) jump.addEventListener(t, () => { this.input.touchJump = false; });
    el(this.root, '#t-sled').addEventListener('pointerdown', () => this.input.press('Sled'));
    el(this.root, '#t-ski').addEventListener('pointerdown', () => this.input.press('Ski'));
    el(this.root, '#t-throw').addEventListener('pointerdown', () => this.input.press('Throw'));
  }

  private menu(key: 'map' | 'pause'): void {
    if (this.screen === 'play') this.show(key);
    else if (this.screen === 'map' || this.screen === 'pause') this.show('play');
  }

  show(screen: Screen): void {
    this.screen = screen;
    for (const id of ['title', 'pause', 'map', 'ending', 'talk']) el(this.root, `#${id}`).hidden = screen !== id;
    el(this.root, '#hud').classList.toggle('off', screen !== 'play' && screen !== 'talk');
    if (screen !== 'play') el(this.root, '#prompt').hidden = true;
    if (screen === 'pause') this.renderPause();
    this.input.flush();
    this.hooks.screen(screen);
    if (screen === 'play') (document.activeElement as HTMLElement | null)?.blur();
    else el(this.root, `#${screen} button`)?.focus({ preventScroll: true });
  }

  renderTitle(save: Save | null): void {
    const row = el(this.root, '#title-row');
    row.replaceChildren();
    const add = (label: string, cls: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = label;
      b.addEventListener('click', fn);
      row.append(b);
    };
    if (save) {
      add(save.trek.on ? 'Back to the trail' : `Continue, ${save.lit.length} of 4 lit`, 'solid', () => this.hooks.begin(false));
      this.confirmButton(row, 'Start over', 'Erase this save?', () => this.hooks.begin(true));
    } else add('Step outside', 'solid', () => this.hooks.begin(true));
  }

  /** Two taps to destroy a save. Never one. */
  private confirmButton(row: HTMLElement, label: string, ask: string, fn: () => void): void {
    const b = document.createElement('button');
    b.className = 'plain';
    b.textContent = label;
    let armed = false;
    b.addEventListener('click', () => {
      if (armed) return fn();
      armed = true;
      b.textContent = ask;
      window.setTimeout(() => { armed = false; b.textContent = label; }, 3500);
    });
    row.append(b);
  }

  private renderPause(): void {
    const s = this.settings;
    const box = el(this.root, '#pause');
    box.innerHTML = `<div class="card"><h2>Warming up</h2>
      <label>Music<input type="range" id="s-music" min="0" max="1" step="0.05" value="${s.music}"></label>
      <label>Sounds<input type="range" id="s-sfx" min="0" max="1" step="0.05" value="${s.sfx}"></label>
      <div class="line">Picture quality<div class="seg">${(['low', 'medium', 'high'] as const).map((q) => `<button data-q="${q}" aria-pressed="${s.quality === q}">${q[0].toUpperCase()}${q.slice(1)}</button>`).join('')}</div></div>
      <label>Less camera motion<input type="checkbox" id="s-calm" ${s.calm ? 'checked' : ''}></label>
      <h2 style="font-size:23px;margin:18px 0 8px">Controls</h2>
      <ul>${controls(this.touch).map(([k, v]) => `<li><b>${k}</b> ${v}</li>`).join('')}</ul>
      <div class="row"><button class="solid" id="p-back">Back to the trail</button></div></div>`;
    if (this.away) this.confirmButton(el(box, '.row'), 'Go home to Fairbanks', 'Leave the trail?', () => { this.show('play'); this.hooks.action('trek-home'); });
    el(box, '#p-back').addEventListener('click', () => this.show('play'));
    this.confirmButton(el(box, '.row'), 'Start over', 'Erase this save?', () => this.hooks.begin(true));
    const patch = (p: Partial<Settings>) => { this.settings = { ...this.settings, ...p }; this.hooks.settings(p); };
    el<HTMLInputElement>(box, '#s-music').addEventListener('input', (e) => patch({ music: +(e.target as HTMLInputElement).value }));
    el<HTMLInputElement>(box, '#s-sfx').addEventListener('input', (e) => patch({ sfx: +(e.target as HTMLInputElement).value }));
    el<HTMLInputElement>(box, '#s-calm').addEventListener('change', (e) => patch({ calm: (e.target as HTMLInputElement).checked }));
    box.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) => b.addEventListener('click', () => {
      patch({ quality: b.dataset.q as Settings['quality'] });
      box.querySelectorAll('[data-q]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    }));
  }

  renderMap(save: Save, x: number, z: number, yaw: number, team: { x: number; z: number } | null, goal: Objective): void {
    drawMap(el<HTMLCanvasElement>(this.root, '#paper'), save, x, z, yaw, team, goal);
    el(this.root, '#m-goal').textContent = `${goal.text}. It’s circled in red.`;
    const dogs = teamFor(save);
    el(this.root, '#m-team').innerHTML = dogs.length ? dogs.map((d) => `<p><b>${d.name}</b>${d.line}</p>`).join('') : '<p>No dogs yet. Talk to Birdie.</p>';
    el(this.root, '#m-found').textContent = `${save.lit.length} of 4 lanterns, ${save.cocoa.length} of ${COCOA.length} cocoa, ${save.nuggets.length} of ${NUGGETS.length} nuggets, ${save.places.length} of ${PLACE_LIST.length} places, ${save.seeds.length} of ${SEEDS.length} seed packets, ${save.fish.length} of ${FISH.length} kinds of fish${save.bigFish ? ` (biggest ${save.bigFish} inches)` : ''}.`;
    el(this.root, '#m-runs').innerHTML = RUNS.map((r) => {
      const best = bestOf(save, r.id);
      const medal = medalFor(r, best);
      const open = isOpen(save, r);
      return `<li class="${medal ?? ''}"><b>${r.name}</b>${medal ? `<i>${medal}, ${best!.toFixed(1)} s</i>` : ''}<span>${!open ? r.needs ? `Light the ${PLACES[r.needs].name} lantern first.` : r.by === 'ski' ? 'Borrow skis from Juniper at Birch Hill first.' : 'Talk to Birdie first.' : medal === 'gold' ? '' : `${r.where} Gold is ${r.gold} s.`}</span></li>`;
    }).join('');
    el(this.root, '#m-notes').innerHTML = NOTES.map((n) => {
      const got = save.notes.includes(n.id);
      return `<li class="${got ? 'got' : ''}"><b>${got ? n.name : 'Not found yet'}</b><span>${got ? n.fact : n.hint}</span></li>`;
    }).join('');
  }

  renderEnding(save: Save): void {
    const box = el(this.root, '#ending');
    box.innerHTML = `<div class="card"><h2>The sky came back</h2>
      <p>Four lanterns, one beacon and a team of good dogs. The days get longer from here.</p>
      <p>Birdie’s looking north from the clock tower, though. Go and see her when you’re ready for a longer trail.</p>
      <dl><dt>Time on the trail</dt><dd>${time(save.seconds)}</dd><dt>Best mail run</dt><dd>${save.mailBest ? `${save.mailBest.toFixed(1)} s` : 'None'}</dd><dt>Cocoa found</dt><dd>${save.cocoa.length} of ${COCOA.length}</dd><dt>Field notes</dt><dd>${save.notes.length} of ${NOTES.length}</dd><dt>Hair frozen at the hot springs</dt><dd>${save.soaked ? 'Yes' : 'Not yet'}</dd></dl>
      <div class="row"><button class="solid" id="e-back">Stay out under the lights</button></div></div>`;
    el(box, '#e-back').addEventListener('click', () => this.show('play'));
  }

  /** The end of chapter two. */
  renderArrival(save: Save): void {
    const box = el(this.root, '#ending');
    box.innerHTML = `<div class="card"><h2>Every light, all the way home</h2>
      <p>One small flame, six good dogs, and five lights in a row where there used to be one. Nobody in Quill Creek is going to bed.</p>
      <p>Tok wants to know if there’s salmon. There is.</p>
      <dl><dt>Time on the trail</dt><dd>${time(save.seconds)}</dd><dt>Cabins along the way</dt><dd>3</dd><dt>Mittens recovered</dt><dd>2</dd><dt>Times the flame went out</dt><dd>None</dd></dl>
      <div class="row"><button class="solid" id="e-back">Stay for cocoa</button></div></div>`;
    el(box, '#e-back').addEventListener('click', () => this.show('play'));
  }

  // --- conversation ---------------------------------------------------------------------------

  openTalk(who: Pick<Person, 'name' | 'role'>, talk: Talk): void {
    this.bannerTimer = 0;
    el(this.root, '#banner').hidden = true;
    this.talkState = { talk, line: 0 };
    const box = el(this.root, '#talk');
    el(box, 'h2').textContent = who.name;
    el(box, 'small').textContent = who.role;
    this.show('talk');
    this.renderLine();
  }

  private renderLine(): void {
    const { talk, line } = this.talkState!;
    const box = el(this.root, '#talk');
    el(box, 'p').textContent = forDevice(talk.lines[line], this.touch);
    const foot = el(box, 'footer');
    foot.replaceChildren();
    const add = (label: string, cls: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = label;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      foot.append(b);
      return b;
    };
    const last = line === talk.lines.length - 1;
    if (last && talk.choice) {
      add('Not yet', 'plain', () => this.closeTalk());
      add(talk.choice.label, 'solid', () => this.accept()).focus();
    } else add(last ? 'Goodbye' : 'Next', last ? 'plain' : 'solid', () => this.advance()).focus();
  }

  /** E, Enter, Space or a click anywhere on the panel. */
  advance(): void {
    if (!this.talkState) return;
    const { talk, line } = this.talkState;
    if (line < talk.lines.length - 1) {
      this.talkState.line++;
      this.renderLine();
    } else if (talk.choice) this.accept();
    else this.closeTalk();
  }

  private accept(): void {
    const choice = this.talkState?.talk.choice;
    this.closeTalk();
    if (choice) this.hooks.action(choice.action);
  }

  private closeTalk(): void {
    this.talkState = null;
    this.show('play');
  }

  /** Covers the screen while the next stretch of country is laid out. */
  veil(text: string | null): void {
    const v = el(this.root, '#veil');
    v.hidden = text === null;
    if (text) el(v, 'p').textContent = text;
  }

  // --- feedback -------------------------------------------------------------------------------

  toast(text: string): void {
    const p = document.createElement('p');
    p.textContent = forDevice(text, this.touch);
    el(this.root, '#toasts').replaceChildren(...(text ? [p] : []));
    this.toastTimer = 3.2;
  }

  banner(title: string, sub: string): void {
    const b = el(this.root, '#banner');
    b.hidden = true;
    void b.offsetWidth; // Restart the entrance
    el(b, 'h2').textContent = title;
    el(b, 'p').textContent = forDevice(sub, this.touch);
    b.hidden = false;
    this.bannerTimer = 4.8;
  }

  /** Touch the DOM only when the text actually changed. */
  private text(id: string, value: string): void {
    if (this.cache.get(id) === value) return;
    this.cache.set(id, value);
    el(this.root, id).textContent = value;
  }

  hud(dt: number, d: {
    /** Carrying the flame, which takes the place of your own warmth. */
    flame: boolean; place: string; temp: number; act: string; goal: Objective; dist: number; busy: string | null; camYaw: number; goalYaw: number;
    warmth: number; maxWarmth: number; speed: number; sledding: boolean; skis: boolean; lit: number; prompt: string | null;
    mark: { x: number; y: number; side: number } | null;
  }): void {
    const mark = el(this.root, '#mark');
    mark.hidden = !d.mark || this.bannerTimer > 0;
    if (d.mark) {
      mark.style.left = `${(d.mark.x * 100).toFixed(2)}%`;
      mark.style.top = `${(d.mark.y * 100).toFixed(2)}%`;
      mark.dataset.side = String(d.mark.side);
      el(mark, 'span').textContent = `${Math.round(d.dist)} m`;
    }
    if (this.bannerTimer > 0 && (this.bannerTimer -= dt) <= 0) el(this.root, '#banner').hidden = true;
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) el(this.root, '#toasts').replaceChildren();
    if (this.keysTimer > 0 && this.screen === 'play' && (this.keysTimer -= dt) <= 0) el(this.root, '#keys').style.opacity = '0';
    this.text('#gauge', d.flame ? 'Flame' : 'Warmth');
    this.text('#place', d.place);
    this.text('#temp', `${d.temp < 0 ? '−' : ''}${Math.abs(d.temp)}°F, ${d.act.toLowerCase()}`);
    this.text('#goal', d.goal.text);
    this.text('#far', d.dist > 9 ? `${Math.round(d.dist / 5) * 5} m` : 'Right here');
    this.text('#ride', d.sledding ? `${Math.round(d.speed * 1.35)} mph` : '');
    el(this.root, '#t-ski').hidden = !d.skis;
    const busy = el(this.root, '#busy');
    busy.hidden = !d.busy;
    if (d.busy) this.text('#busy', d.busy);

    const meter = el(this.root, '#meter');
    const pct = d.warmth / d.maxWarmth;
    meter.style.width = `${Math.min(100, d.maxWarmth / 2.1)}%`;
    (meter.firstElementChild as HTMLElement).style.width = `${pct * 100}%`;
    meter.classList.toggle('low', pct < 0.25);
    el(this.root, '#frost').style.opacity = String(this.screen === 'title' ? 0 : Math.max(0, 0.75 - pct * 3));

    this.pins[4].yaw = d.goalYaw;
    const half = el(this.root, '#compass').clientWidth / 2;
    for (const p of this.pins) {
      const off = -wrapAngle(p.yaw - (d.camYaw + Math.PI)) / 1.35;
      const goal = p === this.pins[4];
      p.node.style.opacity = Math.abs(off) > 1 && !goal ? '0' : '1';
      p.node.style.marginLeft = `${Math.max(-0.86, Math.min(0.86, off)) * half - (goal ? 6 : 5)}px`;
    }
    if (this.cache.get('lit') !== String(d.lit)) {
      this.cache.set('lit', String(d.lit));
      const lamps = el(this.root, '#lamps');
      lamps.setAttribute('aria-label', `${d.lit} of ${LANTERNS.length} lanterns lit`);
      lamps.querySelectorAll('svg').forEach((s, i) => s.classList.toggle('lit', i < d.lit));
    }
    const prompt = el(this.root, '#prompt');
    prompt.hidden = !d.prompt || this.screen !== 'play';
    if (d.prompt) this.text('#prompt span', d.prompt);
  }
}
