import { FISH, type Fish, type FishId } from '../data/outdoors';

export type FishingEvent = { kind: 'nibble' | 'bite' | 'missed' | 'spooked' } | { kind: 'caught'; fish: Fish; inches: number };

/** One line down one hole. Nibbles are bait-stealers; only a real bite is worth a pull. */
export class Fishing {
  state: 'idle' | 'wait' | 'nibble' | 'bite' = 'idle';
  hole = 0;
  private timer = 0;
  private nibbles = 0;
  /** How long a bite lasts. Generous, because this is supposed to be restful. */
  static readonly BITE = 1.4;

  constructor(private readonly random: () => number = Math.random) {}

  drop(hole: number): void {
    this.hole = hole;
    this.nibbles = Math.floor(this.random() * 3);
    this.wait();
  }

  stop(): void { this.state = 'idle'; }

  private wait(): void {
    this.state = 'wait';
    this.timer = 1.6 + this.random() * 2.6;
  }

  update(dt: number): FishingEvent[] {
    if (this.state === 'idle' || (this.timer -= dt) > 0) return [];
    if (this.state === 'nibble') { this.wait(); return []; }
    if (this.state === 'bite') {
      this.nibbles = Math.floor(this.random() * 2);
      this.wait();
      return [{ kind: 'missed' }];
    }
    if (this.nibbles > 0) {
      this.nibbles--;
      this.state = 'nibble';
      this.timer = 0.5;
      return [{ kind: 'nibble' }];
    }
    this.state = 'bite';
    this.timer = Fishing.BITE;
    return [{ kind: 'bite' }];
  }

  /** Kinds you haven't landed yet are three times as likely, so the set fills up. */
  pull(had: readonly string[]): FishingEvent[] {
    if (this.state === 'idle') return [];
    if (this.state !== 'bite') {
      this.nibbles = 1;
      this.wait();
      this.timer += 1;
      return [{ kind: 'spooked' }];
    }
    this.state = 'idle';
    const pool = FISH.flatMap((f) => (had.includes(f.id) ? [f] : [f, f, f]));
    const fish = pool[Math.floor(this.random() * pool.length)];
    return [{ kind: 'caught', fish, inches: Math.round(fish.inches[0] + (fish.inches[1] - fish.inches[0]) * this.random() ** 1.6) }];
  }
}
export const isFish = (x: unknown): x is FishId => FISH.some((f) => f.id === x);
