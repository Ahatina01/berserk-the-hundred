export type GameAction =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'sprint'
  | 'dodge'
  | 'heavy'
  | 'spin'
  | 'rage'
  | 'target'
  | 'pause'
  | 'attack'
  | 'block';

const KEY_MAP: Record<string, GameAction> = {
  KeyW: 'forward',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'forward',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  Space: 'dodge',
  KeyE: 'heavy',
  KeyQ: 'spin',
  KeyR: 'rage',
  Tab: 'target',
  Escape: 'pause',
};

const MOUSE_MAP: Record<number, GameAction> = {
  0: 'attack',
  2: 'block',
};

export class InputManager {
  private readonly held = new Set<GameAction>();
  private readonly pressed = new Set<GameAction>();
  private mouseDX = 0;
  private mouseDY = 0;
  private pointerLocked = false;
  private readonly canvas: HTMLCanvasElement;
  onLockChange: ((locked: boolean) => void) | null = null;
  onEscape: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
  }

  get isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestLock(): void {
    if (document.pointerLockElement !== this.canvas) {
      const promise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (promise && typeof promise.catch === 'function') promise.catch(() => undefined);
    }
  }

  exitLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const action = KEY_MAP[event.code];
    if (!action) return;
    if (event.code === 'Tab' || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    this.held.add(action);
    this.pressed.add(action);
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    const action = KEY_MAP[event.code];
    if (action) this.held.delete(action);
  };

  private onBlur = (): void => {
    this.held.clear();
  };

  private onMouseMove = (event: MouseEvent): void => {
    if (!this.pointerLocked) return;
    this.mouseDX += event.movementX;
    this.mouseDY += event.movementY;
  };

  private onMouseDown = (event: MouseEvent): void => {
    if (!this.pointerLocked) return;
    const action = MOUSE_MAP[event.button];
    if (!action) return;
    event.preventDefault();
    this.held.add(action);
    this.pressed.add(action);
  };

  private onMouseUp = (event: MouseEvent): void => {
    const action = MOUSE_MAP[event.button];
    if (action) this.held.delete(action);
  };

  private onContextMenu = (event: Event): void => {
    if (this.pointerLocked) event.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.held.clear();
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.onLockChange?.(this.pointerLocked);
  };

  private onPointerLockError = (): void => {
    // Some browsers block relocking immediately after Esc. The game remains
    // paused; the next explicit click can try again.
    this.pointerLocked = false;
  };

  down(action: GameAction): boolean {
    return this.held.has(action);
  }

  consume(action: GameAction): boolean {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const result = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return result;
  }

  clearTransient(): void {
    this.pressed.clear();
    this.held.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
  }
}
