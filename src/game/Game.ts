import * as THREE from 'three';
import { Input } from './Input';
import { buildCity, CityLayout } from './World';
import { Player } from './Player';
import { Vehicle, VEHICLE_CATALOG } from './Vehicle';
import { Environment } from './Environment';
import { Pedestrians, Traffic } from './NPCs';
import { CameraRig, CameraMode } from './CameraRig';
import { loadCharacter } from './CharacterModel';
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
  rig = new CameraRig();
  settings: GameSettings;
  inVehicle = false;
  /** True while the cursor is not captured (pause menu / before first click). */
  paused = true;
  clock = new THREE.Clock();
  private minimap: HTMLCanvasElement;
  private toastTimer = 0;
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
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

    this.camera = new THREE.PerspectiveCamera(58, container.clientWidth / container.clientHeight, 0.1, 1200);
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

    this.rig.settings = { sensitivity: this.settings.mouseSensitivity, invertY: this.settings.invertMouseY };
    this.input.onLockChange = (locked) => this.setPaused(!locked);

    window.addEventListener('resize', () => {
      this.camera.aspect = container.clientWidth / container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    });
    this.bindUI();
    this.applyQuality();
    this.setPaused(true);
  }

  private setPaused(p: boolean) {
    this.paused = p;
    const menu = document.getElementById('pause');
    if (menu) menu.style.display = p ? 'flex' : 'none';
    const hint = document.getElementById('pause-hint');
    if (hint) hint.textContent = this.hasPlayed ? 'بازی مکث شد' : 'برای شروع، روی صفحه کلیک کنید';
    if (!p) this.hasPlayed = true;
  }
  private hasPlayed = false;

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
    const sens = document.getElementById('set-sens') as HTMLInputElement;
    const inv = document.getElementById('set-invert') as HTMLInputElement;
    q.value = this.settings.quality; t.value = String(this.settings.timeOfDay);
    r.checked = this.settings.rain; tr.checked = this.settings.traffic;
    sens.value = String(this.settings.mouseSensitivity); inv.checked = this.settings.invertMouseY;
    q.onchange = () => { this.settings.quality = q.value as GameSettings['quality']; saveSettings(this.settings); this.applyQuality(); };
    t.oninput = () => { this.settings.timeOfDay = Number(t.value); saveSettings(this.settings); this.env.setTime(this.settings.timeOfDay); };
    r.onchange = () => { this.settings.rain = r.checked; saveSettings(this.settings); this.env.setRain(r.checked, this.scene); };
    tr.onchange = () => { this.settings.traffic = tr.checked; saveSettings(this.settings); this.peds.group.visible = tr.checked; this.traffic.group.visible = tr.checked; };
    sens.oninput = () => {
      this.settings.mouseSensitivity = Number(sens.value);
      this.rig.settings.sensitivity = this.settings.mouseSensitivity;
      saveSettings(this.settings);
    };
    inv.onchange = () => {
      this.settings.invertMouseY = inv.checked;
      this.rig.settings.invertY = inv.checked;
      saveSettings(this.settings);
    };
    (document.getElementById('phone-close') as HTMLButtonElement).onclick = () => document.getElementById('phone')!.classList.remove('open');
    (document.getElementById('pause-resume') as HTMLButtonElement).onclick = () => this.input.requestLock();
    this.peds.group.visible = this.settings.traffic;
    this.traffic.group.visible = this.settings.traffic;
  }

  private toast(msg: string) {
    const el = document.getElementById('toast')!;
    el.textContent = msg; el.style.display = 'block';
    this.toastTimer = 2.5;
  }

  private handleActions() {
    const inp = this.input;
    if (inp.wasPressed('KeyF')) {
      if (!this.inVehicle) {
        const d = Math.hypot(this.player.pos.x - this.vehicle.state.x, this.player.pos.z - this.vehicle.state.z);
        if (d < 4.5) { this.inVehicle = true; this.toast('سوار شدید — W/S گاز و ترمز، A/D فرمان'); }
        else this.toast('به ماشین نزدیک‌تر شوید (F)');
      } else {
        this.inVehicle = false;
        this.player.pos.set(this.vehicle.state.x + 2.2, 0, this.vehicle.state.z);
        this.vehicle.state.speed = 0;
        this.toast('پیاده شدید');
      }
    }
    if (inp.wasPressed('KeyL')) this.vehicle.setLights(!this.vehicle.lightsOn);
    if (inp.wasPressed('KeyR')) {
      this.settings.rain = !this.settings.rain;
      (document.getElementById('set-rain') as HTMLInputElement).checked = this.settings.rain;
      saveSettings(this.settings); this.env.setRain(this.settings.rain, this.scene);
    }
    if (inp.wasPressed('KeyT')) {
      this.settings.timeOfDay = (this.settings.timeOfDay + 3) % 24;
      (document.getElementById('set-time') as HTMLInputElement).value = String(this.settings.timeOfDay);
      saveSettings(this.settings); this.env.setTime(this.settings.timeOfDay);
    }
    if (inp.wasPressed('Tab')) document.getElementById('phone')!.classList.toggle('open');
    if (this.inVehicle) {
      if (inp.wasPressed('KeyQ')) this.vehicle.indicator = this.vehicle.indicator === 'left' ? null : 'left';
      if (inp.wasPressed('KeyX')) this.vehicle.indicator = this.vehicle.indicator === 'right' ? null : 'right';
    }
  }

  /** Loads external assets (humanoid model). Throws with a readable message on failure. */
  async init() {
    const hint = document.getElementById('pause-hint');
    if (hint) hint.textContent = 'در حال بارگذاری شخصیت…';
    const asset = await loadCharacter();
    this.player.attach(asset);
    this.player.group.position.copy(this.player.pos);
    if (hint) hint.textContent = 'برای شروع، روی صفحه کلیک کنید';
  }

  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.paused) {
      this.input.consumeMouse();
      this.input.endFrame();
      return;
    }
    this.handleActions();
    const mouse = this.input.consumeMouse();
    this.rig.applyMouse(mouse.x, mouse.y);

    const axis = this.input.axis();
    let mode: CameraMode;
    if (this.inVehicle) {
      const throttle = -axis.z; // W = forward, S = reverse/brake
      const brake = this.input.down('Space') || (axis.z > 0 && this.vehicle.state.speed > 0.5);
      this.vehicle.update(dt, throttle, brake, axis.x, this.city.colliders);
      this.player.pos.set(this.vehicle.state.x, 0, this.vehicle.state.z);
      this.player.group.visible = false;
      mode = 'drive';
    } else {
      this.player.group.visible = this.player.ready;
      const run = this.input.down('ShiftLeft') || this.input.down('ShiftRight');
      const crouch = this.input.down('KeyC');
      this.player.update(dt, axis.x, axis.z, this.rig.yaw, run, this.input.down('Space'), this.city.colliders, crouch);
      mode = run && this.player.speed > 0 ? 'run' : 'walk';
    }
    this.input.endFrame();

    if (this.settings.traffic) { this.peds.update(dt); this.traffic.update(dt); }
    const focus = this.inVehicle ? new THREE.Vector3(this.vehicle.state.x, 0, this.vehicle.state.z) : this.player.pos;
    this.env.update(dt, focus);

    this.rig.update(dt, focus, mode, this.city.colliders, this.camera);

    // HUD
    const mEl = document.getElementById('st-mode')!;
    const sEl = document.getElementById('st-speed')!;
    const tEl = document.getElementById('st-time')!;
    const wEl = document.getElementById('st-weather')!;
    const pEl = document.getElementById('st-pos')!;
    mEl.textContent = this.inVehicle ? `🚗 ${this.vehicle.def.name}` : '🚶 پیاده';
    sEl.textContent = this.inVehicle ? `${this.vehicle.kmh} km/h` : `${Math.round(this.player.speed * 3.6)} km/h`;
    const hh = Math.floor(this.env.timeOfDay), mm = Math.floor((this.env.timeOfDay % 1) * 60);
    tEl.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    (document.getElementById('phone-clock') as HTMLElement).textContent = tEl.textContent;
    wEl.textContent = this.settings.rain ? '🌧 باران' : '☀️ آفتابی';
    pEl.textContent = `X:${focus.x.toFixed(0)} Z:${focus.z.toFixed(0)}${this.rig.obstructed ? ' · دوربین مسدود' : ''}`;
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
    g.fillStyle = '#38bdf8';
    g.beginPath(); g.arc(75 + focus.x * scale, 75 + focus.z * scale, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f87171';
    g.beginPath(); g.arc(75 + this.vehicle.state.x * scale, 75 + this.vehicle.state.z * scale, 3, 0, Math.PI * 2); g.fill();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
