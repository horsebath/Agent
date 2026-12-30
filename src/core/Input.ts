export class Input {
  private keys: Map<string, boolean> = new Map();
  private keysPressed: Set<string> = new Set(); // Edge-triggered: true only on the frame the key went down
  private mouseButtons: Map<number, boolean> = new Map();
  private mouseButtonsPressed: Set<number> = new Set(); // Edge-triggered mouse
  private mouseDelta = { x: 0, y: 0 };
  private mousePos = { x: 0, y: 0 };
  private wheelDelta = 0;
  private locked = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.keys.get(e.code)) {
        this.keysPressed.add(e.code);
      }
      this.keys.set(e.code, true);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.set(e.code, false);
    });
    window.addEventListener('mousedown', (e) => {
      if (!this.mouseButtons.get(e.button)) {
        this.mouseButtonsPressed.add(e.button);
      }
      this.mouseButtons.set(e.button, true);
    });
    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.set(e.button, false);
    });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouseDelta.x += e.movementX;
        this.mouseDelta.y += e.movementY;
      }
      this.mousePos.x = e.clientX;
      this.mousePos.y = e.clientY;
    });
    window.addEventListener('wheel', (e) => {
      this.wheelDelta += e.deltaY;
    }, { passive: true });

    this.canvas.addEventListener('click', () => {
      if (!this.locked) {
        this.canvas.requestPointerLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
    });
  }

  isDown(code: string): boolean {
    return this.keys.get(code) ?? false;
  }

  /** True only on the frame the key was first pressed */
  wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  isMouseDown(button: number): boolean {
    return this.mouseButtons.get(button) ?? false;
  }

  /** True only on the frame the mouse button was first pressed */
  wasMousePressed(button: number): boolean {
    return this.mouseButtonsPressed.has(button);
  }

  /** Call at end of each frame to clear edge-triggered states */
  endFrame(): void {
    this.keysPressed.clear();
    this.mouseButtonsPressed.clear();
  }

  consumeMouseDelta(): { x: number; y: number } {
    const d = { ...this.mouseDelta };
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    return d;
  }

  consumeWheel(): number {
    const d = this.wheelDelta;
    this.wheelDelta = 0;
    return d;
  }

  getMousePosition(): { x: number; y: number } {
    return { ...this.mousePos };
  }

  get isLocked(): boolean {
    return this.locked;
  }

  get moveAxis(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y += 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y -= 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }
}
