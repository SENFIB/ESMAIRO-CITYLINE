import * as THREE from 'three';
import { Input } from './Input';
import { buildCity, CityLayout } from './World';
import { Player } from './Player';
import { Vehicle, VEHICLE_CATALOG } from './Vehicle';
import { Environment } from './Environment';
import { Pedestrians, Traffic } from './NPCs';
import { loadSettings, saveSettings, GameSettings } from './Settings';

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  input: Input;
  city: CityLayout;
  player: Player;
  vehicle: Vehicle;
  env: Environment;
  peds: Pedestrians;
  traffic: Traffic;
  settings: GameSettings;
  inVehicle = false;
  camYaw = Math.PI;
  camPitch = 0.32;
  camDist = 9;
  clock = new THREE.Clock();
  private minimap: HTMLCanvasElement;
  private toastTimer = 0;

  constructor(container: HTMLElement) {
    this.settings = loadSettings();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(62, container.clientWidth / container.clientHeight, 0.1, 1200);
    this.scene.background = new THREE.Color(0x87b5e5);
    this.scene.fog = new THREE.Fog(0xcfe4ff, 80, 520);

    this.input = new Input(this.renderer.domElement);
    this.city = buildCity(this.scene);
    this.player = new Player(this.scene);
    this.vehicle = new Vehicle(this.scene, VEHICLE_CATALOG[0]);
    this.env = new Environment(this.scene, this.city.roadMaterial);
    this.peds = new Pedestrians(this.scene);
    this.traffic = new Traffic(this.scene);
    this.env.setTime(this.settings.timeOfDay);
    this.env.setRain(this.settings.rain, this.scene);
    this.minimap = document.getElementById('minimap') as HTMLCanvasElement;

    window.addEventListener('resize', () => {
      this.camera.aspect = container.clientWidth / container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    });
    this.bindUI();
    this.applyQuality();
  }

  private pixelRatio() {
    if (this.settings.quality === 'low') return 1;
    if (this.settings.quality === 'high') return Math.min(window.devicePixelRatio, 2);
    return Math.min(window.devicePixelRatio, 1.5);
  }

  private applyQuality() {
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = this.settings.quality !== 'low';
    this.sunShadowSize();
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.material.needsUpdate = true; });
  }
  private sunShadowSize() {
    const s = this.settings.quality === 'high' ? 2048 : this.settings.quality === 'medium' ? 1024 : 512;
    this.env.sun.shadow.mapSize.set(s, s);
    if (this.env.sun.shadow.map) { this.env.sun.shadow.map.dispose(); this.env.sun.shadow.map = null; }
  }

  private bindUI() {
    const q = document.getElementById('set-quality') as HTMLSelectElement;
    const t = document.getElementById('set-time') as HTMLInputElement;
    const r = document.getElementById('set-rain') as HTMLInputElement;
    const tr = document.getElementById('set-traffic') as HTMLInputElement;
    q.value = this.settings.quality; t.value = String(this.settings.timeOfDay);
    r.checked = this.settings.rain; tr.checked = this.settings.traffic;
    q.onchange = () => { this.settings.quality = q.value as GameSettings['quality']; saveSettings(this.settings); this.applyQuality(); };
    t.oninput = () => { this.settings.timeOfDay = Number(t.value); saveSettings(this.settings); this.env.setTime(this.settings.timeOfDay); };
    r.onchange = () => { this.settings.rain = r.checked; saveSettings(this.settings); this.env.setRain(r.checked, this.scene); };
    tr.onchange = () => { this.settings.traffic = tr.checked; saveSettings(this.settings); this.peds.group.visible = tr.checked; this.traffic.group.visible = tr.checked; };
    (document.getElementById('phone-close') as HTMLButtonElement).onclick = () => document.getElementById('phone')!.classList.remove('open');
    this.peds.group.visible = this.settings.traffic;
    this.traffic.group.visible = this.settings.traffic;
  }

  private toast(msg: string) {
    const el = document.getElementById('toast')!;
    el.textContent = msg; el.style.display = 'block';
    this.toastTimer = 2.5;
  }

  private handleKeys() {
    const k = this.input.keys;
    // edge-triggered via keydown set + manual tracking
    if (this.input.down('KeyE') && !this._eHeld) {
      this._eHeld = true;
      if (!this.inVehicle) {
        const d = this.player.pos.distanceTo(new THREE.Vector3(this.vehicle.state.x, 0, this.vehicle.state.z));
        if (d < 4.5) { this.inVehicle = true; this.toast('سوار شدید — رانندگی با WASD'); }
        else this.toast('به ماشین نزدیک‌تر شو (E)');
      } else {
        this.inVehicle = false;
        this.player.pos.set(this.vehicle.state.x + 2.2, 0, this.vehicle.state.z);
        this.vehicle.state.speed = 0;
        this.toast('پیاده شدی');
      }
    }
    if (!this.input.down('KeyE')) this._eHeld = false;
    if (this.input.down('KeyL') && !this._lHeld) { this._lHeld = true; this.vehicle.setLights(!this.vehicle.lightsOn); }
    if (!this.input.down('KeyL')) this._lHeld = false;
    if (this.input.down('KeyR') && !this._rHeld) {
      this._rHeld = true;
      this.settings.rain = !this.settings.rain;
      (document.getElementById('set-rain') as HTMLInputElement).checked = this.settings.rain;
      saveSettings(this.settings); this.env.setRain(this.settings.rain, this.scene);
    }
    if (!this.input.down('KeyR')) this._rHeld = false;
    if (this.input.down('KeyT') && !this._tHeld) {
      this._tHeld = true;
      this.settings.timeOfDay = (this.settings.timeOfDay + 3) % 24;
      (document.getElementById('set-time') as HTMLInputElement).value = String(this.settings.timeOfDay);
      saveSettings(this.settings); this.env.setTime(this.settings.timeOfDay);
    }
    if (!this.input.down('KeyT')) this._tHeld = false;
    if (this.input.down('Tab') && !this._tabHeld) {
      this._tabHeld = true;
      document.getElementById('phone')!.classList.toggle('open');
    }
    if (!this.input.down('Tab')) this._tabHeld = false;
    if (this.input.down('KeyQ') && this.inVehicle) this.vehicle.indicator = this.vehicle.indicator === 'left' ? null : 'left';
    if (this.input.down('KeyE') && this.inVehicle) { /* handled above */ }
    // indicators: Q left, E is enter/exit so use Q/E conflict resolved: Q toggles left, hold Alt? Keep simple: Q=left, C=right
    if (this.input.down('KeyC') && this.inVehicle && !this._cHeld) { this._cHeld = true; this.vehicle.indicator = this.vehicle.indicator === 'right' ? null : 'right'; }
    if (!this.input.down('KeyC')) this._cHeld = false;
    void k;
  }
  private _eHeld = false; private _lHeld = false; private _rHeld = false; private _tHeld = false; private _tabHeld = false; private _cHeld = false;

  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.handleKeys();
    const mouse = this.input.consumeMouse();
    this.camYaw -= mouse.x * 0.004;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + mouse.y * 0.003, -0.1, 1.1);

    const axis = this.input.axis();
    if (this.inVehicle) {
      const throttle = -axis.z; // W = forward
      const steer = axis.x;
      const brake = this.input.down('Space');
      this.vehicle.update(dt, throttle, brake, steer, this.city.colliders);
      this.player.pos.set(this.vehicle.state.x, 0, this.vehicle.state.z);
      this.player.group.visible = false;
      this.camDist += (14 - this.camDist) * dt * 2;
    } else {
      this.player.group.visible = true;
      this.player.update(dt, axis.x, axis.z, this.camYaw, this.input.down('ShiftLeft') || this.input.down('ShiftRight'), this.input.down('Space'), this.city.colliders);
      this.camDist += (9 - this.camDist) * dt * 2;
    }

    if (this.settings.traffic) { this.peds.update(dt); this.traffic.update(dt); }
    const focus = this.inVehicle ? new THREE.Vector3(this.vehicle.state.x, 0, this.vehicle.state.z) : this.player.pos;
    this.env.update(dt, focus);

    // Camera follow
    const target = focus.clone(); target.y = this.inVehicle ? 1.6 : 1.6;
    const cx = target.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
    const cz = target.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
    const cy = target.y + Math.sin(this.camPitch) * this.camDist + 1.2;
    this.camera.position.set(cx, Math.max(cy, 1.2), cz);
    this.camera.lookAt(target);

    // HUD
    const mode = document.getElementById('st-mode')!;
    const speed = document.getElementById('st-speed')!;
    const time = document.getElementById('st-time')!;
    const weather = document.getElementById('st-weather')!;
    const pos = document.getElementById('st-pos')!;
    mode.textContent = this.inVehicle ? `🚗 ${this.vehicle.def.name}` : '🚶 پیاده';
    speed.textContent = this.inVehicle ? `${this.vehicle.kmh} km/h` : `${Math.round(this.player.speed * 3.6)} km/h`;
    const hh = Math.floor(this.env.timeOfDay), mm = Math.floor((this.env.timeOfDay % 1) * 60);
    time.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    (document.getElementById('phone-clock') as HTMLElement).textContent = time.textContent;
    weather.textContent = this.settings.rain ? '🌧 باران' : '☀️ آفتابی';
    pos.textContent = `X:${focus.x.toFixed(0)} Z:${focus.z.toFixed(0)}`;
    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) document.getElementById('toast')!.style.display = 'none'; }
    this.drawMinimap(focus);
  }

  private drawMinimap(focus: THREE.Vector3) {
    const g = this.minimap.getContext('2d')!;
    const S = 150, scale = S / 360;
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#334155'; g.lineWidth = 4;
    for (let i = -5; i <= 5; i++) {
      const p = 75 + i * 60 * scale;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
    }
    // player
    g.fillStyle = '#38bdf8';
    g.beginPath(); g.arc(75 + focus.x * scale, 75 + focus.z * scale, 4, 0, Math.PI * 2); g.fill();
    // vehicle
    g.fillStyle = '#f87171';
    g.beginPath(); g.arc(75 + this.vehicle.state.x * scale, 75 + this.vehicle.state.z * scale, 3, 0, Math.PI * 2); g.fill();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
