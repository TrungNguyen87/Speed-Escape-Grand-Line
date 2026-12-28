/** Keyboard, mouse and touch, turned into one set of runner controls per simulation tick. */
import type { Controls } from './sim/runner';

export interface InputHandlers {
  confirm(): void;
  togglePause(): void;
  toggleMute(): void;
  cycleView(step: number): void;
  selectView(index: number): void;
  lookBack(on: boolean): void;
  orbit(dx: number): void;
  dolly(delta: number): void;
  playing(): boolean;
  /** Side view swaps the steering axis: up/down change lane. */
  sideView(): boolean;
}

const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const SLIDE = ['KeyX', 'ControlLeft', 'ControlRight'];
const DASH = ['ShiftLeft', 'ShiftRight', 'KeyE'];

export class InputController {
  private readonly held = new Set<string>();
  // Preserve two taps received between simulation ticks.
  private pendingJumps = 0;
  private jumpDelay = 0;
  private slideEdge = false;
  private dashEdge = false;
  /** A steering key pressed and released between two ticks still counts. */
  private nudge = 0;
  private drag = { id: -1, x: 0, y: 0, startX: 0, startY: 0, at: 0, swiped: false, sampled: false, steer: 0, moved: 0 };
  private orbiting = -1;
  private orbitX = 0;
  private touchHoldUntil = 0;

  constructor(
    private readonly surface: HTMLElement,
    private readonly h: InputHandlers
  ) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    surface.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    surface.addEventListener('wheel', this.onWheel, { passive: true });
    surface.addEventListener('contextmenu', this.onContextMenu);
  }

  private any(codes: string[]): boolean {
    return codes.some((c) => this.held.has(c));
  }

  /** Controls for one tick. Button presses are consumed. */
  sample(out: Controls): Controls {
    const side = this.h.sideView();
    let steer = this.drag.steer;
    if (Math.abs(steer) > 0.45) this.drag.sampled = true;
    if (this.any(LEFT) || (side && this.any(UP))) steer -= 1;
    if (this.any(RIGHT) || (side && this.any(DOWN))) steer += 1;
    if (steer === 0) steer = this.nudge;
    this.nudge = 0;
    out.steer = Math.max(-1, Math.min(1, steer));
    if (this.jumpDelay > 0) this.jumpDelay--;
    out.jump = this.pendingJumps > 0 && this.jumpDelay === 0;
    if (out.jump) {
      this.pendingJumps--;
      this.jumpDelay = 8; // allow the first jump to gain height
    }
    out.jumpHeld = this.held.has('Space') || (!side && this.any(UP)) || performance.now() < this.touchHoldUntil;
    out.slide = this.slideEdge;
    out.dash = this.dashEdge;
    this.slideEdge = this.dashEdge = false;
    return out;
  }

  jump(): void {
    this.pendingJumps = Math.min(2, this.pendingJumps + 1);
    this.touchHoldUntil = performance.now() + 300;
  }

  slide(): void {
    this.slideEdge = true;
  }

  dash(): void {
    this.dashEdge = true;
  }

  readonly clear = (): void => {
    this.held.clear();
    this.pendingJumps = 0;
    this.jumpDelay = 0;
    this.touchHoldUntil = 0;
    this.slideEdge = this.dashEdge = false;
    this.nudge = 0;
    this.drag.id = -1;
    this.drag.steer = 0;
    this.orbiting = -1;
    this.h.lookBack(false);
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey && !SLIDE.includes(e.code)) return; // leave browser shortcuts alone
    if (e.metaKey || e.altKey) return;
    const onControl = e.target instanceof HTMLElement && e.target.closest('button, input, select, textarea') !== null;
    const playing = this.h.playing();
    if (playing && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) this.h.togglePause();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyM') this.h.toggleMute();
    else if (e.code === 'KeyC') this.h.cycleView(1);
    else if (e.code === 'KeyV') this.h.cycleView(-1);
    else if (/^Digit[1-8]$/.test(e.code)) this.h.selectView(Number(e.code.slice(5)) - 1);
    else if (e.code === 'KeyQ') this.h.lookBack(true);

    if (!playing) {
      // a focused button already reacts to Enter and Space
      if ((e.code === 'Enter' || e.code === 'Space') && !onControl) this.h.confirm();
      return;
    }
    this.held.add(e.code);
    const side = this.h.sideView();
    if (LEFT.includes(e.code) || (side && UP.includes(e.code))) this.nudge = -1;
    if (RIGHT.includes(e.code) || (side && DOWN.includes(e.code))) this.nudge = 1;
    if (e.code === 'Space' || (!side && UP.includes(e.code))) this.pendingJumps = Math.min(2, this.pendingJumps + 1);
    else if ((!side && DOWN.includes(e.code)) || SLIDE.includes(e.code)) this.slideEdge = true;
    else if (DASH.includes(e.code)) this.dashEdge = true;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
    if (e.code === 'KeyQ') this.h.lookBack(false);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button === 2) {
      this.orbiting = e.pointerId;
      this.orbitX = e.clientX;
      return;
    }
    if (e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, at: performance.now(), swiped: false, sampled: false, steer: 0, moved: 0 };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId === this.orbiting) {
      this.h.orbit(e.clientX - this.orbitX);
      this.orbitX = e.clientX;
      return;
    }
    const d = this.drag;
    if (e.pointerId !== d.id || !this.h.playing()) return;
    const side = this.h.sideView();
    // the anchor follows past full deflection, so reversing responds at once
    const reach = 64;
    const along = side ? e.clientY - d.y : e.clientX - d.x;
    d.steer = Math.max(-1, Math.min(1, along / reach));
    if (along > reach) side ? (d.y = e.clientY - reach) : (d.x = e.clientX - reach);
    else if (along < -reach) side ? (d.y = e.clientY + reach) : (d.x = e.clientX + reach);
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.startX, e.clientY - d.startY));
    if (side || e.pointerType === 'mouse') return;
    const dy = e.clientY - d.startY;
    if (!d.swiped && Math.abs(dy) > 46 && Math.abs(dy) > Math.abs(e.clientX - d.startX) * 1.1) {
      d.swiped = true;
      if (dy < 0) this.jump();
      else this.slide();
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.orbiting) {
      this.orbiting = -1;
      return;
    }
    const d = this.drag;
    if (e.pointerId !== d.id) return;
    if (e.type === 'pointerup' && !d.sampled && !d.swiped && Math.abs(d.steer) > 0.45) this.nudge = d.steer;
    // a quick tap jumps
    if (e.type === 'pointerup' && e.pointerType !== 'mouse' && !d.swiped && d.moved < 12 && performance.now() - d.at < 240 && this.h.playing()) this.jump();
    d.id = -1;
    d.steer = 0;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    this.h.dolly(e.deltaY);
  };

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    this.surface.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.surface.removeEventListener('wheel', this.onWheel);
    this.surface.removeEventListener('contextmenu', this.onContextMenu);
  }
}
