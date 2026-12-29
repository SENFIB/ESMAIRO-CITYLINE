export class Input {
  keys = new Set<string>();
  mouseDX = 0; mouseDY = 0;
  private el: HTMLElement;
  constructor(el: HTMLElement) {
    this.el = el;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    let dragging = false, lx = 0, ly = 0;
    el.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.mouseDX += e.clientX - lx; this.mouseDY += e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
    });
    el.addEventListener('pointerup', () => dragging = false);
  }
  down(code: string) { return this.keys.has(code); }
  consumeMouse() { const d = { x: this.mouseDX, y: this.mouseDY }; this.mouseDX = 0; this.mouseDY = 0; return d; }
  axis() {
    return {
      x: (this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0),
      z: (this.down('KeyS') ? 1 : 0) - (this.down('KeyW') ? 1 : 0),
    };
  }
}
