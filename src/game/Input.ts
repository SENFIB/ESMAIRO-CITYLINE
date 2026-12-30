/**
 * Keyboard + mouse input.
 * Mouse look uses the Pointer Lock API: after one click on the game canvas the cursor is captured
 * and raw mouse movement rotates the camera directly, with NO mouse button held.
 * ESC releases the capture (the browser does this itself) and the game opens its pause menu.
 */
export class Input {
  readonly keys = new Set<string>();
  private pressedThisFrame = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  locked = false;
  onLockChange: ((locked: boolean) => void) | null = null;
  private canvas: HTMLElement;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (!e.repeat && !this.keys.has(e.code)) this.pressedThisFrame.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('click', () => this.requestLock());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.keys.clear(); this.mouseDX = 0; this.mouseDY = 0; }
      this.onLockChange?.(this.locked);
    });
    document.addEventListener('pointerlockerror', () => this.onLockChange?.(false));
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
  }

  requestLock() {
    if (this.locked) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => this.onLockChange?.(false));
    } catch {
      this.onLockChange?.(false);
    }
  }

  down(code: string) { return this.keys.has(code); }
  /** True once per physical key press (not on auto-repeat). */
  wasPressed(code: string) { return this.pressedThisFrame.has(code); }
  /** Call once per frame after consuming input. */
  endFrame() { this.pressedThisFrame.clear(); }

  consumeMouse() {
    const d = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = 0; this.mouseDY = 0;
    return d;
  }

  axis() {
    return {
      x: (this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0),
      z: (this.down('KeyS') ? 1 : 0) - (this.down('KeyW') ? 1 : 0),
    };
  }
}
