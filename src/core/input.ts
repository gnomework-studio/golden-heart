import type { InputFrame } from '../types';

export type MenuKey = 'map' | 'pause';

/** Keyboard, mouse, touch and gamepad folded into one frame of intent. */
export class Input {
  private readonly keys = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly pads: boolean[] = [];
  stickX = 0;
  stickZ = 0;
  touchJump = false;
  touchBrake = false;
  orbitYaw = 0;
  orbitPitch = 0;
  /** Multiplies the camera distance, from a pinch or the mouse wheel. */
  zoom = 1;
  /** A tap on the world. Return true if it hit something, so it isn't also a throw. */
  onTap: (x: number, y: number) => boolean = () => false;
  onMenu: (key: MenuKey) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      // Leave browser shortcuts and focused controls (sliders, buttons) alone.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || (tag === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter'))) return;
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (e.code === 'KeyM') this.onMenu('map');
      if (e.code === 'Escape' || e.code === 'KeyP') this.onMenu('pause');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });

    let drag: { id: number; x: number; y: number; moved: number } | null = null;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const fingers = new Map<number, { x: number; y: number }>();
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); };
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom *= Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.002); }, { passive: false });
    canvas.addEventListener('pointerdown', (e) => {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (drag) { drag.moved = 99; return; }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      const finger = fingers.get(e.pointerId);
      if (finger && fingers.size === 2) {
        const before = spread();
        finger.x = e.clientX;
        finger.y = e.clientY;
        this.zoom *= before / spread();
        if (drag?.id === e.pointerId) { drag.x = e.clientX; drag.y = e.clientY; }
        return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
      const k = e.pointerType === 'touch' ? 0.0065 : 0.0048;
      this.orbitYaw -= dx * k;
      this.orbitPitch += dy * k * 0.7;
    });
    const end = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (drag?.id !== e.pointerId) return;
      // A click that didn't turn into a drag is a throw.
      if (e.type === 'pointerup' && drag.moved < 12 && !this.onTap(e.clientX, e.clientY) && e.pointerType === 'mouse' && drag.moved < 6) this.pressed.add('Throw');
      drag = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  press(action: 'Jump' | 'Act' | 'Sled' | 'Throw' | 'Ski'): void { this.pressed.add(action); }

  /** Forget queued presses, so the key that closed a menu doesn't also do something in the world. */
  flush(): void { this.pressed.clear(); }

  release(): void {
    this.keys.clear();
    this.pressed.clear();
    this.stickX = this.stickZ = 0;
    this.touchJump = this.touchBrake = false;
  }

  private take(...codes: string[]): boolean {
    let hit = false;
    for (const c of codes) hit = this.pressed.delete(c) || hit;
    return hit;
  }

  /** Called once per rendered frame, before the physics steps. */
  pollPad(): void {
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (!pad) return;
    const dead = (v: number) => (Math.abs(v) > 0.18 ? v : 0);
    this.stickX = dead(pad.axes[0]);
    this.stickZ = dead(pad.axes[1]);
    this.orbitYaw -= dead(pad.axes[2] ?? 0) * 0.04;
    this.orbitPitch += dead(pad.axes[3] ?? 0) * 0.025;
    const on = pad.buttons.map((b) => b.pressed);
    const edge = (i: number) => on[i] && !this.pads[i];
    if (edge(0)) this.press('Jump');
    if (edge(2)) this.press('Act');
    if (edge(1)) this.press('Sled');
    if (edge(3)) this.press('Ski');
    if (edge(7)) this.press('Throw');
    if (edge(8)) this.onMenu('map');
    if (edge(9)) this.onMenu('pause');
    this.touchJump = on[0];
    this.touchBrake = on[6];
    on.forEach((v, i) => { this.pads[i] = v; });
  }

  frame(): InputFrame {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    let x = this.stickX + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    let z = this.stickZ + k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
    const m = Math.hypot(x, z);
    if (m > 1) { x /= m; z /= m; }
    this.orbitYaw += (k('KeyQ') - k('KeyC')) * 0.03;
    return {
      moveX: x, moveZ: z,
      jumpHeld: this.keys.has('Space') || this.touchJump,
      jump: this.take('Space', 'Jump'),
      act: this.take('KeyE', 'Enter', 'Act'),
      sled: this.take('ShiftLeft', 'ShiftRight', 'Sled'),
      ski: this.take('KeyR', 'Ski'),
      throwBall: this.take('KeyF', 'Throw'),
      brake: this.keys.has('KeyX') || this.touchBrake,
    };
  }
}
