export type GameAction =
  | 'attack'
  | 'heavy-down'
  | 'heavy-up'
  | 'jump'
  | 'dodge'
  | 'block-down'
  | 'block-up'
  | 'weapon'
  | 'interact'
  | 'lockon'
  | 'pause'
  | 'lock-lost'
  | 'ability-infinity'
  | 'ability-blue'
  | 'ability-red'
  | 'ability-purple'
  | 'ability-domain'
  | 'ability-fold'
  | 'ability-lock'
  | 'ability-rct';

const ABILITY_KEYS: Record<string, GameAction> = {
  Digit1: 'ability-infinity',
  Digit2: 'ability-blue',
  Digit3: 'ability-red',
  Digit4: 'ability-purple',
  Digit5: 'ability-domain',
  Digit6: 'ability-fold',
  Digit7: 'ability-lock',
  Digit8: 'ability-rct',
  Numpad1: 'ability-infinity',
  Numpad2: 'ability-blue',
  Numpad3: 'ability-red',
  Numpad4: 'ability-purple',
  Numpad5: 'ability-domain',
  Numpad6: 'ability-fold',
  Numpad7: 'ability-lock',
  Numpad8: 'ability-rct',
};

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

/** Keyboard, mouse (pointer lock) and touch controls in one place. */
export class Input {
  readonly isTouch =
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    new URLSearchParams(window.location.search).has('mobile');
  pointerLocked = false;
  heavyHeld = false;
  blockHeld = false;

  private enabled = false;
  private canvas: HTMLCanvasElement | null = null;
  private keys = new Set<string>();
  private listeners = new Set<(a: GameAction) => void>();
  private lookX = 0;
  private lookY = 0;
  private stick = { x: 0, y: 0 };
  private stickPointer: number | null = null;
  private lookPointer: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private wasLocked = false;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.stick.x = 0;
      this.stick.y = 0;
      this.blockHeld = false;
      this.heavyHeld = false;
    });
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('mousemove', (e) => {
      if (this.pointerLocked && this.enabled) this.addMouseLook(e.movementX, e.movementY);
    });
    this.bindMobile();
  }

  onAction(fn: (a: GameAction) => void): void {
    this.listeners.add(fn);
  }

  private emit(a: GameAction): void {
    for (const fn of this.listeners) fn(a);
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (!v) {
      this.keys.clear();
      this.blockHeld = false;
      this.heavyHeld = false;
      this.stick.x = 0;
      this.stick.y = 0;
    }
  }

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.addEventListener('click', () => {
      if (!this.enabled || this.isTouch) return;
      this.requestLock();
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) this.emit('attack');
      if (e.button === 2) {
        this.heavyHeld = true;
        this.emit('heavy-down');
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.enabled) {
        this.heavyHeld = false;
        this.emit('heavy-up');
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', this.onTouchLookStart);
    canvas.addEventListener('pointermove', this.onTouchLookMove);
    canvas.addEventListener('pointerup', this.onTouchLookEnd);
    canvas.addEventListener('pointercancel', this.onTouchLookEnd);
  }

  requestLock(): void {
    if (!this.canvas || document.pointerLockElement === this.canvas) return;
    const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (result && typeof result.catch === 'function') result.catch(() => undefined);
  }

  private onLockChange = (): void => {
    const locked = !!this.canvas && document.pointerLockElement === this.canvas;
    const lost = this.wasLocked && !locked;
    this.pointerLocked = locked;
    this.wasLocked = locked;
    if (lost && this.enabled) this.emit('lock-lost');
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (MOVE_KEYS.has(e.code) || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);

    switch (e.code) {
      case 'Space': this.emit('jump'); break;
      case 'KeyQ': this.emit('dodge'); break;
      case 'KeyF':
        this.blockHeld = true;
        this.emit('block-down');
        break;
      case 'KeyX': this.emit('weapon'); break;
      case 'KeyE': this.emit('interact'); break;
      case 'KeyT': this.emit('lockon'); break;
      case 'Escape': this.emit('pause'); break;
      default:
        if (ABILITY_KEYS[e.code]) this.emit(ABILITY_KEYS[e.code]);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'KeyF' && this.blockHeld) {
      this.blockHeld = false;
      this.emit('block-up');
    }
  };

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  isSprinting(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  getMove(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    x += this.stick.x;
    z += this.stick.y;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  consumeLook(): { x: number; y: number } {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  private bindMobile(): void {
    const stickEl = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    if (stickEl && knob) {
      const move = (e: PointerEvent): void => {
        const r = stickEl.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        let dx = e.clientX - cx;
        let dy = e.clientY - cy;
        const max = r.width * 0.34;
        const len = Math.hypot(dx, dy);
        if (len > max) {
          dx = (dx / len) * max;
          dy = (dy / len) * max;
        }
        knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        this.stick.x = dx / max;
        this.stick.y = -dy / max;
      };
      stickEl.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.stickPointer = e.pointerId;
        stickEl.setPointerCapture(e.pointerId);
        move(e);
      });
      stickEl.addEventListener('pointermove', (e) => {
        if (this.stickPointer === e.pointerId) move(e);
      });
      const end = (e: PointerEvent): void => {
        if (this.stickPointer !== e.pointerId) return;
        this.stickPointer = null;
        this.stick.x = 0;
        this.stick.y = 0;
        knob.style.transform = 'translate(0px, 0px)';
      };
      stickEl.addEventListener('pointerup', end);
      stickEl.addEventListener('pointercancel', end);
    }

    document.querySelectorAll<HTMLElement>('.mbtn').forEach((btn) => {
      const name = btn.dataset.btn ?? '';
      const down = (e: PointerEvent): void => {
        if (!this.enabled) return;
        e.preventDefault();
        btn.classList.add('pressed');
        this.virtualDown(name);
      };
      const up = (e: PointerEvent): void => {
        e.preventDefault();
        btn.classList.remove('pressed');
        this.virtualUp(name);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', (e) => {
        if (e.buttons) up(e);
      });
    });

    // Abilities are cast from the HUD tiles (see UI.bindAbilityBar).

    const pause = document.getElementById('mobile-pause');
    pause?.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.emit('pause');
    });
  }

  private virtualDown(name: string): void {
    switch (name) {
      case 'attack': this.emit('attack'); break;
      case 'heavy':
        this.heavyHeld = true;
        this.emit('heavy-down');
        break;
      case 'jump': this.emit('jump'); break;
      case 'dodge': this.emit('dodge'); break;
      case 'block':
        this.blockHeld = true;
        this.emit('block-down');
        break;
      case 'weapon': this.emit('weapon'); break;
    }
  }

  private virtualUp(name: string): void {
    if (name === 'heavy' && this.heavyHeld) {
      this.heavyHeld = false;
      this.emit('heavy-up');
    }
    if (name === 'block' && this.blockHeld) {
      this.blockHeld = false;
      this.emit('block-up');
    }
  }

  private onTouchLookStart = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerType !== 'touch') return;
    this.lookPointer = e.pointerId;
    this.lastLookX = e.clientX;
    this.lastLookY = e.clientY;
  };

  private onTouchLookMove = (e: PointerEvent): void => {
    if (this.lookPointer !== e.pointerId) return;
    this.lookX += (e.clientX - this.lastLookX) * 1.4;
    this.lookY += (e.clientY - this.lastLookY) * 1.4;
    this.lastLookX = e.clientX;
    this.lastLookY = e.clientY;
  };

  private onTouchLookEnd = (e: PointerEvent): void => {
    if (this.lookPointer === e.pointerId) this.lookPointer = null;
  };

  /** Mouse movement is collected here; pointer-lock deltas arrive on document. */
  addMouseLook(dx: number, dy: number): void {
    if (!this.enabled) return;
    this.lookX += dx;
    this.lookY += dy;
  }
}
