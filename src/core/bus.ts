export interface Events {
  sfx: { name: string; pitch?: number; note?: number };
  toast: { text: string };
  /** A larger card for the moments that matter. */
  banner: { title: string; sub: string };
  changed: undefined;
  shake: number;
}
type Handler<T> = (payload: T) => void;

export class Bus {
  private map = new Map<keyof Events, Handler<never>[]>();
  on<K extends keyof Events>(event: K, fn: Handler<Events[K]>): void {
    this.map.set(event, [...(this.map.get(event) ?? []), fn as Handler<never>]);
  }
  emit<K extends keyof Events>(event: K, ...payload: Events[K] extends undefined ? [] : [Events[K]]): void {
    for (const fn of this.map.get(event) ?? []) (fn as Handler<Events[K]>)(payload[0] as Events[K]);
  }
}
