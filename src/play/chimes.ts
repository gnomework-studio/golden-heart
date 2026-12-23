/** The ice-chime memory game, free of rendering so it can be tested. */
export type ChimeEvent = { kind: 'play'; note: number } | { kind: 'your-turn' } | { kind: 'right'; note: number } | { kind: 'wrong'; note: number } | { kind: 'round' } | { kind: 'won' };

export const TUNES: readonly number[][] = [[0, 1, 2], [2, 1, 3, 0], [0, 2, 1, 3, 2]];
const GAP = 0.62;

export class ChimeGame {
  state: 'idle' | 'listen' | 'repeat' | 'won' = 'idle';
  round = 0;
  private at = 0;
  private timer = 0;

  start(): void {
    this.state = 'listen';
    this.round = 0;
    this.at = 0;
    this.timer = 0.9;
  }

  stop(): void { this.state = 'idle'; }

  update(dt: number): ChimeEvent[] {
    if (this.state !== 'listen') return [];
    this.timer -= dt;
    if (this.timer > 0) return [];
    const tune = TUNES[this.round];
    if (this.at < tune.length) {
      this.timer = GAP;
      return [{ kind: 'play', note: tune[this.at++] }];
    }
    this.state = 'repeat';
    this.at = 0;
    return [{ kind: 'your-turn' }];
  }

  strike(note: number): ChimeEvent[] {
    if (this.state !== 'repeat') return [];
    const tune = TUNES[this.round];
    if (tune[this.at] !== note) {
      this.state = 'listen';
      this.at = 0;
      this.timer = 1.3;
      return [{ kind: 'wrong', note }];
    }
    this.at++;
    if (this.at < tune.length) return [{ kind: 'right', note }];
    this.round++;
    this.at = 0;
    if (this.round >= TUNES.length) {
      this.state = 'won';
      return [{ kind: 'right', note }, { kind: 'won' }];
    }
    this.state = 'listen';
    this.timer = 1.4;
    return [{ kind: 'right', note }, { kind: 'round' }];
  }

  get progress(): string {
    return this.state === 'listen' ? `Listen: tune ${this.round + 1} of ${TUNES.length}` : `Your turn: note ${this.at + 1} of ${TUNES[Math.min(this.round, TUNES.length - 1)].length}`;
  }
}
