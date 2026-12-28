/**
 * All sound is synthesised. The score is a slow chord cycle scheduled on the audio clock, with a
 * voice added for each relit lantern, so the music warms up along with the valley.
 */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const CHORDS = [
  { bass: 38, pad: [57, 62, 66], scale: [62, 66, 69, 74, 76, 78, 81] },
  { bass: 43, pad: [59, 62, 67], scale: [62, 67, 71, 74, 76, 79, 83] },
  { bass: 35, pad: [54, 59, 62], scale: [59, 62, 66, 69, 74, 78, 81] },
  { bass: 33, pad: [57, 61, 64], scale: [61, 64, 69, 73, 76, 78, 81] },
  { bass: 38, pad: [57, 62, 66], scale: [66, 69, 74, 78, 81, 83, 86] },
  { bass: 40, pad: [55, 59, 64], scale: [64, 67, 71, 74, 76, 79, 83] },
  { bass: 43, pad: [59, 62, 66], scale: [62, 66, 71, 74, 78, 79, 83] },
  { bass: 45, pad: [57, 62, 64], scale: [64, 69, 71, 74, 76, 81, 83] },
];
const CHIMES = [74, 78, 81, 86];
const BEAT = 0.46;

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private echo!: ConvolverNode;
  private wind!: GainNode;
  private hiss!: GainNode;
  private noise!: AudioBuffer;
  private nextBeat = 0;
  private beat = 0;
  private lastNote = 3;
  private bark = 0;
  layers = 0;
  /** 0 to 1: how hard it's blowing. */
  gale = 0;
  musicVolume = 0.7;
  sfxVolume = 0.8;

  /** Browsers only allow sound after a click or key press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.master = c.createGain();
    const limiter = c.createDynamicsCompressor();
    this.master.connect(limiter).connect(c.destination);
    this.echo = c.createConvolver();
    const tail = c.createBuffer(2, c.sampleRate * 2.8, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const t = tail.getChannelData(ch);
      for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 3.2;
    }
    this.echo.buffer = tail;
    const wet = c.createGain();
    wet.gain.value = 0.32;
    this.echo.connect(wet).connect(this.master);
    this.music = c.createGain();
    this.sfx = c.createGain();
    for (const g of [this.music, this.sfx]) {
      g.connect(this.master);
      g.connect(this.echo);
    }
    this.wind = this.loop(420, 0.8);
    this.hiss = this.loop(1900, 0.6);
    this.volumes();
    this.nextBeat = c.currentTime + 0.3;
  }

  volumes(): void {
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(this.musicVolume * 0.42, this.ctx.currentTime, 0.1);
    this.sfx.gain.setTargetAtTime(this.sfxVolume * 0.6, this.ctx.currentTime, 0.05);
  }

  suspend(): void { void this.ctx?.suspend(); }
  resume(): void { void this.ctx?.resume(); }

  private loop(freq: number, q: number): GainNode {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master);
    src.start();
    return g;
  }

  private tone(out: AudioNode, f: number, vol: number, at: number, dur: number, type: OscillatorType = 'sine', attack = 0.01, slideTo = 0): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  private puff(freq: number, q: number, vol: number, dur: number, delay = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 1.5, dur + 0.05);
  }

  /** Called every frame: keeps a little music queued ahead and follows the sled with wind. */
  update(dt: number, speed: number, sledding: boolean, height: number, dogs = sledding): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    this.wind.gain.setTargetAtTime(this.sfxVolume * (0.02 + this.gale * 0.2 + Math.max(0, height - 12) * 0.0022 + (sledding ? speed * 0.003 : 0)), c.currentTime, 0.3);
    this.hiss.gain.setTargetAtTime(sledding ? this.sfxVolume * Math.min(0.055, speed * 0.0032) : 0, c.currentTime, 0.08);
    if (dogs && speed > 9 && (this.bark -= dt) < 0) {
      this.bark = 5 + Math.random() * 9;
      this.play('bark', 0.9 + Math.random() * 0.4);
    }
    if (this.nextBeat < c.currentTime - 1) this.nextBeat = c.currentTime + 0.1; // Tab was asleep
    while (this.nextBeat < c.currentTime + 0.25) {
      this.playBeat(this.beat++, this.nextBeat);
      this.nextBeat += BEAT;
    }
  }

  private playBeat(n: number, t: number): void {
    const chord = CHORDS[Math.floor(n / 8) % CHORDS.length];
    const i = n % 8;
    const L = this.layers;
    if (i === 0) {
      this.tone(this.music, hz(chord.bass), 0.3, t, BEAT * 7.5, 'sine', 0.12);
      for (const p of chord.pad) this.tone(this.music, hz(p), 0.045 + L * 0.008, t, BEAT * 9, 'triangle', 1.1);
    }
    if (L >= 1 && i === 4) this.tone(this.music, hz(chord.bass + 12), 0.16, t, BEAT * 3.5, 'triangle', 0.03);
    // A wandering harp line: mostly steps, sometimes a rest, never the same eight bars twice.
    const rest = i === 7 || Math.random() < (i % 2 ? 0.5 - L * 0.07 : 0.14);
    if (!rest) {
      this.lastNote = Math.max(0, Math.min(6, this.lastNote + Math.floor(Math.random() * 5) - 2));
      const f = hz(chord.scale[this.lastNote]);
      this.tone(this.music, f, 0.15, t, 1.5, 'triangle', 0.008);
      this.tone(this.music, f * 2, 0.035, t, 0.7, 'sine', 0.005);
    }
    if (L >= 2 && (i === 2 || i === 6)) this.tone(this.music, hz(chord.scale[(this.lastNote + 2) % 7] + 12), 0.045, t + BEAT / 2, 1.8);
    if (L >= 3 && i % 2 === 0) this.tone(this.music, 5200 + (i % 4) * 300, 0.011, t, 0.09, 'triangle', 0.002);
    if (L >= 4 && i === 0) this.tone(this.music, hz(chord.pad[2] + 12), 0.05, t + 0.1, BEAT * 7, 'sine', 1.4);
  }

  voice(base: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const f = base * (0.88 + Math.random() * 0.38);
      this.tone(this.sfx, f, 0.13, t + i * 0.085, 0.1, 'triangle', 0.012, f * (0.85 + Math.random() * 0.35));
    }
  }

  play(name: string, pitch = 1, note = 0): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.sfx;
    switch (name) {
      case 'step': // Very cold snow squeaks more than it crunches
        this.puff(2300 * pitch, 2.4, 0.13, 0.06);
        this.puff(900 * pitch, 1.2, 0.1, 0.08, 0.015);
        break;
      case 'ice': this.tone(s, 1300 * pitch, 0.05, t, 0.05); break;
      case 'wood': this.puff(320 * pitch, 3, 0.3, 0.07); break;
      case 'jump': this.tone(s, 260, 0.12, t, 0.16, 'triangle', 0.01, 480); break;
      case 'land': this.puff(500, 0.8, 0.3, 0.16); break;
      case 'throw': this.puff(1100, 1.2, 0.16, 0.12); break;
      case 'splat': this.puff(700, 0.7, 0.26, 0.13); break;
      case 'thud': this.tone(s, 150, 0.3, t, 0.25, 'triangle', 0.005, 60); break;
      case 'chime':
        [1, 2.76, 5.4].forEach((m, i) => this.tone(s, hz(CHIMES[note]) * m, [0.3, 0.09, 0.03][i], t, [2.4, 1.3, 0.6][i], 'sine', 0.004));
        break;
      case 'bell': this.tone(s, hz(76 + [0, 2, 4, 7, 9, 12, 14][note % 7]), 0.2, t, 0.9, 'triangle', 0.004); this.tone(s, hz(95 + note), 0.05, t, 0.4); break;
      case 'collect': [74, 78, 81].forEach((m, i) => this.tone(s, hz(m), 0.16, t + i * 0.075, 0.5, 'triangle')); break;
      case 'success': [69, 74, 78, 81, 86].forEach((m, i) => this.tone(s, hz(m), 0.18, t + i * 0.1, 1.1, 'triangle')); break;
      case 'lantern':
        [50, 57, 62, 66, 69, 74, 78, 81].forEach((m, i) => this.tone(s, hz(m), 0.15, t + i * 0.11, 2.6, 'triangle', 0.02));
        this.play('howl');
        break;
      case 'finale':
        [38, 45, 50, 54, 57, 62, 66, 69, 74, 78, 81, 86].forEach((m, i) => this.tone(s, hz(m), 0.13, t + i * 0.22, 6, 'triangle', 0.3));
        break;
      case 'boom': this.tone(s, 90, 0.3, t, 0.7, 'sine', 0.005, 38); this.puff(1800, 0.5, 0.09, 0.9, 0.12); break;
      case 'bark': for (const d of [0, 0.17]) { this.tone(s, 430 * pitch, 0.1, t + d, 0.1, 'sawtooth', 0.008, 210 * pitch); this.puff(900 * pitch, 1.5, 0.1, 0.07, d); } break;
      case 'howl': this.tone(s, 340, 0.07, t + 0.5, 1.5, 'triangle', 0.35, 560); this.tone(s, 420, 0.05, t + 0.9, 1.6, 'triangle', 0.4, 640); break;
      case 'whistle': this.tone(s, 1500, 0.1, t, 0.14, 'sine', 0.02, 2200); this.tone(s, 1700, 0.11, t + 0.19, 0.3, 'sine', 0.03, 2500); break;
      case 'hike': this.play('bark', 1.1); this.puff(600, 0.8, 0.2, 0.3); break;
      case 'raven': for (const d of [0, 0.19]) { this.tone(s, 330, 0.07, t + d, 0.15, 'sawtooth', 0.02, 240); this.puff(1300, 3, 0.13, 0.13, d); } break;
      case 'crack': this.tone(s, 1900, 0.07, t, 0.35, 'sine', 0.002, 240); this.tone(s, 900, 0.05, t + 0.12, 0.5, 'sine', 0.002, 130); break; // River ice sings as it takes weight
      case 'splash': this.puff(1000, 0.6, 0.2, 0.3); break;
      case 'ui': this.tone(s, 700, 0.05, t, 0.05, 'triangle'); break;
    }
  }
}
