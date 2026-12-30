import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Input } from './Input';
import { buildCity, CityLayout } from './World';
import { Player } from './Player';
import { Vehicle, CONCEPT_GT } from './Vehicle';
import { Environment } from './Environment';
import { Traffic } from './NPCs';
import { Pedestrians } from './Pedestrians';
import { CameraRig, CameraMode, chaseTargetYaw, easeYawToward } from './CameraRig';
import { loadCharacter } from './CharacterModel';
import { VehicleFlow } from './VehicleFlow';
import { SeatTargets } from './SeatPose';
import { loadSettings, saveSettings, GameSettings } from './Settings';
import { loadSave, writeSave, GameSave, PAINTS, RIMS, TUNINGS, PaintId, RimId, TuningId } from './Garage';

const APPROACH_RANGE = 3.5;   // m: how close on foot before F can start entering
const ARRIVE_DIST = 0.25;     // m: approach target reached
const SEAT_HIP_DROP = 0.55;   // m: pelvis is this far below the seat point (crouch-pose offset)
const SEAT_SWITCH = 0.8;      // fraction of the entry path after which the seated pose is used
const INTERIOR_FOV = 72;
const INSPECT_CLEARANCE = 0.8; // m: the inspect camera stays this far outside the car body
const CHASE_FOLLOW_RATE = 1.2; // 1/s: how quickly the chase camera swings behind the car when the mouse is idle

const bezier = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number, out: THREE.Vector3) => {
  const u = 1 - t;
  return out.set(
    u * u * a.x + 2 * u * t * b.x + t * t * c.x,
    0,
    u * u * a.z + 2 * u * t * b.z + t * t * c.z,
  );
};

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  input: Input;
  city: CityLayout;
  player: Player;
  vehicle: Vehicle | null = null;
  env: Environment;
  peds: Pedestrians | null = null;
  traffic: Traffic;
  rig = new CameraRig();
  settings: GameSettings;
  save: GameSave;
  flow = new VehicleFlow();
  paused = true;
  clock = new THREE.Clock();
  private minimap: HTMLCanvasElement;
  private toastTimer = 0;
  private hasPlayed = false;
  private garageOpen = false;
  /** Vehicle camera: chase (third person), cockpit (driver eye) or inspect (close orbit). Survives enter/exit. */
  camView: 'chase' | 'cockpit' | 'inspect' = 'chase';
  private interiorYaw = 0;
  private interiorPitch = 0;
  private approachFrom = new THREE.Vector3();
  private exitTarget = new THREE.Vector3();
  private pathCaptured = false;
  private fovCurrent = 58;
  private mouseActiveThisFrame = false;

  constructor(container: HTMLElement) {
    this.settings = loadSettings();
    this.save = loadSave();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Image-based lighting: metallic paint, chrome rims and glass need reflections; without an
    // environment map they render almost black. Generated once from a studio room (no external asset).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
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
    this.env = new Environment(this.scene, this.city.roadMaterial);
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
    window.addEventListener('pagehide', () => this.autosave());
    this.bindUI();
    this.applyQuality();
    this.setPaused(true);
  }

  /** Loads the character and the vehicle model, then restores the saved world. */
  async init() {
    this.setHint('در حال بارگذاری شخصیت و خودرو…');
    const [char, vehicle] = await Promise.all([loadCharacter(), Vehicle.create(this.scene, CONCEPT_GT)]);
    this.player.attach(char);
    this.peds = new Pedestrians(this.scene, char, this.city);
    this.peds.group.visible = this.settings.traffic;
    this.vehicle = vehicle;
    this.applySave();
    this.buildGaragePanel();
    this.setHint('برای شروع، روی صفحه کلیک کنید');
  }

  private applySave() {
    const v = this.vehicle!;
    const s = this.save;
    v.applyPaint(s.vehicle.paint);
    v.applyRims(s.vehicle.rims);
    v.setTuning(s.vehicle.tuning);
    v.state = { x: s.world.car.x, z: s.world.car.z, heading: s.world.car.heading, speed: 0, steer: 0, lat: 0 };
    v.stored = s.vehicle.stored;
    v.sync();
    this.player.pos.set(s.world.player.x, 0, s.world.player.z);
    this.player.group.position.copy(this.player.pos);
  }

  private buildSave(): GameSave {
    const v = this.vehicle!;
    const onFoot = this.flow.mode === 'foot';
    const p = onFoot ? this.player.pos : v.doorApproachWorld();
    return {
      version: 1,
      vehicle: { paint: v.paint as PaintId, rims: v.rims as RimId, tuning: v.tuning as TuningId, stored: v.stored },
      world: { player: { x: p.x, z: p.z }, car: { x: v.state.x, z: v.state.z, heading: v.state.heading } },
    };
  }

  /** Writes the save slot. Returns false if browser storage is unavailable. */
  autosave(): boolean {
    if (!this.vehicle) return false;
    this.save = this.buildSave();
    return writeSave(this.save);
  }

  private setHint(text: string) {
    const hint = document.getElementById('pause-hint');
    if (hint) hint.textContent = text;
  }

  private setPaused(p: boolean) {
    this.paused = p;
    const menu = document.getElementById('pause');
    if (menu) menu.style.display = p && !this.garageOpen ? 'flex' : 'none';
    if (!p) this.hasPlayed = true;
    if (p && this.hasPlayed) this.setHint('بازی مکث شد');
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
    const sens = document.getElementById('set-sens') as HTMLInputElement;
    const inv = document.getElementById('set-invert') as HTMLInputElement;
    q.value = this.settings.quality; t.value = String(this.settings.timeOfDay);
    r.checked = this.settings.rain; tr.checked = this.settings.traffic;
    sens.value = String(this.settings.mouseSensitivity); inv.checked = this.settings.invertMouseY;
    q.onchange = () => { this.settings.quality = q.value as GameSettings['quality']; saveSettings(this.settings); this.applyQuality(); };
    t.oninput = () => { this.settings.timeOfDay = Number(t.value); saveSettings(this.settings); this.env.setTime(this.settings.timeOfDay); };
    r.onchange = () => { this.settings.rain = r.checked; saveSettings(this.settings); this.env.setRain(r.checked, this.scene); };
    tr.onchange = () => { this.settings.traffic = tr.checked; saveSettings(this.settings); if (this.peds) this.peds.group.visible = tr.checked; this.traffic.group.visible = tr.checked; };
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
    (document.getElementById('pause-save') as HTMLButtonElement).onclick = () => this.toast(this.autosave() ? 'ذخیره شد' : 'ذخیره‌سازی در این مرورگر ممکن نیست');
    this.traffic.group.visible = this.settings.traffic;
  }

  private toast(msg: string) {
    const el = document.getElementById('toast')!;
    el.textContent = msg; el.style.display = 'block';
    this.toastTimer = 2.5;
  }

  // ---------- Garage panel ----------
  private buildGaragePanel() {
    const v = this.vehicle!;
    const mk = (label: string, onClick: () => void, cls = '') => {
      const b = document.createElement('button');
      b.textContent = label; b.className = 'opt ' + cls;
      b.onclick = () => { onClick(); this.refreshGarage(); };
      return b;
    };
    const paints = document.getElementById('g-paints')!;
    paints.replaceChildren(...(Object.keys(PAINTS) as PaintId[]).map((id) =>
      mk(PAINTS[id].name, () => { v.applyPaint(id); this.autosave(); }, 'paint-' + id)));
    const rims = document.getElementById('g-rims')!;
    rims.replaceChildren(...(Object.keys(RIMS) as RimId[]).map((id) =>
      mk(RIMS[id].name, () => { v.applyRims(id); this.autosave(); }, 'rim-' + id)));
    const tun = document.getElementById('g-tuning')!;
    tun.replaceChildren(...(Object.keys(TUNINGS) as TuningId[]).map((id) =>
      mk(TUNINGS[id].name + ' — ' + TUNINGS[id].description, () => { v.setTuning(id); this.autosave(); }, 'tune-' + id)));
    const act = document.getElementById('g-actions')!;
    act.replaceChildren(
      mk('ذخیره بازی', () => this.toast(this.autosave() ? 'ذخیره شد' : 'ذخیره‌سازی در این مرورگر ممکن نیست')),
      mk('ذخیره در گاراژ / خارج کردن از گاراژ', () => this.toggleStored(), 'store'),
    );
    document.getElementById('g-close')!.onclick = () => this.closeGarage();
    this.refreshGarage();
  }

  private toggleStored() {
    const v = this.vehicle!;
    if (this.flow.mode !== 'foot') { this.toast('ابتدا از خودرو پیاده شوید'); return; }
    if (v.stored) {
      // Spawn 6 m in front of the player.
      const h = this.player.heading;
      v.state.x = this.player.pos.x + Math.sin(h) * 6;
      v.state.z = this.player.pos.z + Math.cos(h) * 6;
      v.state.heading = h; v.state.speed = 0; v.state.lat = 0; v.state.steer = 0;
      v.stored = false;
      this.toast('خودرو از گاراژ خارج شد');
    } else {
      const d = Math.hypot(this.player.pos.x - v.state.x, this.player.pos.z - v.state.z);
      if (d > 12) { this.toast('برای ذخیره، نزدیک خودرو باشید'); return; }
      v.stored = true;
      this.toast('خودرو در گاراژ ذخیره شد');
    }
    v.sync();
    this.autosave();
  }

  private refreshGarage() {
    const v = this.vehicle;
    if (!v) return;
    document.querySelectorAll('#garage .opt').forEach((el) => el.classList.remove('active'));
    document.querySelector(`#garage .paint-${v.paint}`)?.classList.add('active');
    document.querySelector(`#garage .rim-${v.rims}`)?.classList.add('active');
    document.querySelector(`#garage .tune-${v.tuning}`)?.classList.add('active');
    const st = document.getElementById('g-status')!;
    st.textContent = `${v.def.name} · ${v.def.className} · ${v.stored ? 'در گاراژ' : 'در شهر'} · ${PAINTS[v.paint as PaintId].name} · ${RIMS[v.rims as RimId].name} · تیونینگ ${TUNINGS[v.tuning as TuningId].name}`;
    const store = document.querySelector('#g-actions .store');
    if (store) store.textContent = v.stored ? 'خارج کردن خودرو از گاراژ' : 'ذخیره خودرو در گاراژ';
  }

  private openGarage() {
    this.garageOpen = true;
    document.getElementById('garage')!.style.display = 'flex';
    document.getElementById('pause')!.style.display = 'none';
    this.refreshGarage();
    this.paused = true;
    document.exitPointerLock();
  }

  private closeGarage() {
    this.garageOpen = false;
    document.getElementById('garage')!.style.display = 'none';
    // Opening the garage released pointer lock, so return to the pause menu; the player resumes by clicking.
    this.paused = true;
    this.setHint('برای ادامه، روی «ادامه بازی» کلیک کنید');
    document.getElementById('pause')!.style.display = 'flex';
  }

  // ---------- Input actions ----------
  private handleActions() {
    const inp = this.input;
    const v = this.vehicle!;
    if (inp.wasPressed('KeyF')) {
      if (this.flow.mode === 'foot') this.tryEnter();
      else if (this.flow.mode === 'driving') this.tryExit();
    }
    if (inp.wasPressed('KeyG')) this.garageOpen ? this.closeGarage() : this.openGarage();
    if (inp.wasPressed('KeyV') && this.flow.isSeated()) {
      const order = ['chase', 'cockpit', 'inspect'] as const;
      this.camView = order[(order.indexOf(this.camView) + 1) % order.length];
      this.interiorYaw = 0; this.interiorPitch = 0;
      this.toast({ chase: 'نمای سوم‌شخص', cockpit: 'نمای داخلی', inspect: 'نمای بررسی نزدیک' }[this.camView]);
    }
    if (inp.wasPressed('KeyL')) v.setLights(!v.lightsOn);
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
    if (this.flow.mode === 'driving') {
      if (inp.wasPressed('KeyQ')) v.indicator = v.indicator === 'left' ? null : 'left';
      if (inp.wasPressed('KeyX')) v.indicator = v.indicator === 'right' ? null : 'right';
    }
  }

  private tryEnter() {
    const v = this.vehicle!;
    if (v.stored) { this.toast('این خودرو در گاراژ است. از پنل گاراژ (G) خارجش کنید'); return; }
    const door = v.doorApproachWorld();
    const d = Math.hypot(this.player.pos.x - door.x, this.player.pos.z - door.z);
    if (d > APPROACH_RANGE) { this.toast('به در راننده نزدیک‌تر شوید (F)'); return; }
    this.flow.requestEnter();
    this.pathCaptured = false;
    this.toast('به سمت در می‌روید…');
  }

  private tryExit() {
    const v = this.vehicle!;
    if (!this.flow.requestExit(v.state.speed)) { this.toast('برای پیاده شدن، خودرو را متوقف کنید'); return; }
    this.exitTarget.copy(v.doorApproachWorld());
    this.pathCaptured = false;
    this.toast('در حال پیاده شدن');
  }

  // ---------- Main loop ----------
  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.paused || !this.vehicle || !this.player.ready) {
      // G works while paused so the garage can always be closed from the keyboard.
      if (this.input.wasPressed('KeyG') && this.vehicle && this.player.ready) {
        this.garageOpen ? this.closeGarage() : this.openGarage();
      }
      this.input.consumeMouse();
      this.input.endFrame();
      return;
    }
    this.handleActions();
    const v = this.vehicle;
    const mouse = this.input.consumeMouse();
    this.mouseActiveThisFrame = mouse.x !== 0 || mouse.y !== 0;
    const inVehicleSeq = this.flow.isSeated();
    const cockpit = this.camView === 'cockpit' && inVehicleSeq;
    if (cockpit) {
      this.interiorYaw = THREE.MathUtils.clamp(this.interiorYaw - mouse.x * 0.0022 * this.settings.mouseSensitivity, -1.4, 1.4);
      this.interiorPitch = THREE.MathUtils.clamp(this.interiorPitch - mouse.y * 0.0022 * this.settings.mouseSensitivity, -0.5, 0.5);
    } else {
      this.rig.applyMouse(mouse.x, mouse.y);
    }
    const axis = this.input.axis();
    const colliders = this.city.colliders;

    // Approach arrival is evaluated before the timeline advances.
    const door = v.doorApproachWorld();
    const toDoor = new THREE.Vector3(door.x - this.player.pos.x, 0, door.z - this.player.pos.z);
    const dist = toDoor.length();
    this.flow.advance(dt, dist <= ARRIVE_DIST);
    v.setDoor(this.flow.doorTarget());

    let mode: CameraMode = 'walk';
    let focus = this.player.pos;

    switch (this.flow.mode) {
      case 'foot': {
        this.player.group.visible = true;
        this.pathCaptured = false;
        const run = this.input.down('ShiftLeft') || this.input.down('ShiftRight');
        const crouch = this.input.down('KeyC');
        this.player.update(dt, axis.x, axis.z, this.rig.yaw, run, this.input.down('Space'), colliders, crouch);
        mode = run && this.player.speed > 0 ? 'run' : 'walk';
        break;
      }
      case 'approach': {
        if (dist > ARRIVE_DIST) {
          this.player.autoWalk(toDoor.x / dist, toDoor.z / dist, dt, colliders);
        } else {
          this.player.place(door, Math.atan2(-toDoor.x, -toDoor.z) || this.player.heading, 'stand', dt);
        }
        break;
      }
      case 'openDoorIn': {
        if (!this.pathCaptured) { this.approachFrom.copy(this.player.pos); this.pathCaptured = true; }
        this.player.place(this.approachFrom, this.headingFromVehicleSide(), 'stand', dt);
        break;
      }
      case 'seatIn': {
        const u = this.flow.progress();
        const seat = v.seatWorld();
        const p0 = this.approachFrom;
        const p1 = v.doorOpeningWorld();
        const p2 = new THREE.Vector3(seat.x, 0, seat.z);
        const pos = bezier(p0, p1, p2, u, new THREE.Vector3());
        const tan = bezier(p0, p1, p2, Math.min(1, u + 0.01), new THREE.Vector3()).sub(pos);
        const heading = Math.atan2(tan.x, tan.z) || this.player.heading;
        if (u < SEAT_SWITCH) {
          this.player.place(pos, heading, 'walk', dt);
        } else {
          this.player.place(this.seatedPosition(), v.state.heading, 'seated', dt);
        }
        focus = pos;
        mode = 'walk';
        break;
      }
      case 'closeDoorIn':
      case 'driving':
      case 'openDoorOut': {
        if (this.flow.mode === 'driving') {
          const brake = this.input.down('Space') || (axis.z > 0 && v.state.speed > 0.5);
          v.update(dt, -axis.z, brake, axis.x, colliders);
        } else {
          v.update(dt, 0, true, 0, colliders);
        }
        this.player.place(this.seatedPosition(), v.state.heading, 'seated', dt);
        focus = new THREE.Vector3(v.state.x, 0, v.state.z);
        mode = 'drive';
        break;
      }
      case 'seatOut': {
        const u = this.flow.progress();
        const seat = v.seatWorld();
        const p0 = new THREE.Vector3(seat.x, 0, seat.z);
        const p1 = v.doorOpeningWorld();
        const p2 = this.exitTarget;
        const pos = bezier(p0, p1, p2, u, new THREE.Vector3());
        const tan = bezier(p0, p1, p2, Math.min(1, u + 0.01), new THREE.Vector3()).sub(pos);
        const heading = Math.atan2(tan.x, tan.z) || v.state.heading;
        if (u > 1 - SEAT_SWITCH) this.player.place(pos, heading, 'walk', dt);
        else this.player.place(this.seatedPosition(), v.state.heading, 'seated', dt);
        v.update(dt, 0, true, 0, colliders);
        focus = pos;
        mode = 'walk';
        break;
      }
      case 'closeDoorOut': {
        v.update(dt, 0, true, 0, colliders);
        this.player.place(this.exitTarget, this.headingFromVehicleSide(), 'stand', dt);
        focus = this.exitTarget;
        mode = 'walk';
        break;
      }
    }

    // Foot mode ends the sequence: remember the exit point.
    if (this.flow.mode === 'foot' && this.pathCaptured === false && this.exitTarget.lengthSq() > 0) {
      this.player.pos.copy(this.exitTarget);
      this.exitTarget.set(0, 0, 0);
      this.autosave();
    }

    // The body stays visible in every state; the seated pose is solved onto the car below.
    this.player.setVisible(this.player.ready);
    if (this.flow.isSeated() || this.flow.mode === 'seatIn' || this.flow.mode === 'seatOut') {
      const w = this.seatWeight();
      if (w > 0) this.player.applySeat(this.seatTargets(), w);
    }
    this.player.setHeadHidden(cockpit);

    if (this.settings.traffic) { this.peds?.update(dt, { x: this.player.pos.x, z: this.player.pos.z }, this.vehicleSnapshots()); this.traffic.update(dt); }
    this.env.update(dt, focus);

    if (cockpit) {
      this.updateInteriorCamera(v);
    } else {
      this.updateVehicleCamera(dt, focus, mode, colliders, inVehicleSeq);
    }

    this.input.endFrame();
    this.updateHud(focus);
  }

  /** Vehicle positions for pedestrian awareness (the player's car; traffic joins in milestone 3). */
  private vehicleSnapshots(): { x: number; z: number; heading: number; speed: number }[] {
    const v = this.vehicle;
    if (!v) return [];
    return [{ x: v.state.x, z: v.state.z, heading: v.state.heading, speed: v.state.speed }];
  }

  /**
   * Seated-pose blend for the current flow step: 0 = walking/standing, 1 = fully seated.
   * Entry blends in while the body is still close to the seat; exit blends out after the body leaves it.
   */
  private seatWeight(): number {
    const m = this.flow.mode;
    if (m === 'driving' || m === 'closeDoorIn' || m === 'openDoorOut') return 1;
    if (m === 'seatIn') return THREE.MathUtils.clamp((this.flow.progress() - (SEAT_SWITCH - 0.1)) / 0.2, 0, 1);
    if (m === 'seatOut') return 1 - THREE.MathUtils.clamp((this.flow.progress() - (1 - SEAT_SWITCH - 0.1)) / 0.2, 0, 1);
    return 0;
  }

  /** Car-frame point -> world, for the seated targets. */
  private carPoint(x: number, y: number, z: number): THREE.Vector3 {
    this.vehicle!.group.updateMatrixWorld(true);
    return this.vehicle!.group.localToWorld(new THREE.Vector3(x, y, z));
  }

  /** Pedal, steering-rim and pole targets for the seated pose, in world space. */
  private seatTargets(): SeatTargets {
    const v = this.vehicle!;
    return {
      hip: v.seatWorld(),
      rightFoot: this.carPoint(-0.075, 0.36, 1.3),   // accelerator
      leftFoot: this.carPoint(0.11, 0.36, 1.3),      // brake
      rightHand: this.carPoint(-0.19, 0.86, 0.7),    // steering rim, 3 o'clock side
      leftHand: this.carPoint(0.19, 0.86, 0.7),      // steering rim, 9 o'clock side
      rightKneePole: this.carPoint(-0.3, 0.7, 1.0),
      leftKneePole: this.carPoint(0.3, 0.7, 1.0),
      rightElbowPole: this.carPoint(-0.55, 0.55, 0.2),
      leftElbowPole: this.carPoint(0.55, 0.55, 0.2),
    };
  }

  /** Seat position for the player body (feet level so the crouch pose sits in the cabin). */
  private seatedPosition(): THREE.Vector3 {
    const s = this.vehicle!.seatWorld();
    return new THREE.Vector3(s.x, Math.max(0, s.y - SEAT_HIP_DROP), s.z);
  }

  private headingFromVehicleSide(): number {
    return this.vehicle ? this.vehicle.state.heading : this.player.heading;
  }

  /**
   * Third-person and inspect cameras. On foot this is the normal character camera.
   * In the car, chase keeps the car behind the camera and eases the yaw toward the car heading
   * when the mouse is idle; inspect orbits the car and treats its body as an obstacle.
   */
  private updateVehicleCamera(dt: number, focus: THREE.Vector3, mode: CameraMode, colliders: THREE.Box3[], seated: boolean) {
    if (!seated) { this.rig.update(dt, focus, mode, colliders, this.camera); return; }
    const v = this.vehicle!;
    if (this.camView === 'chase') {
      this.rig.yaw = easeYawToward(this.rig.yaw, chaseTargetYaw(v.state.heading), dt, CHASE_FOLLOW_RATE, this.mouseActiveThisFrame);
      this.rig.update(dt, new THREE.Vector3(v.state.x, 0, v.state.z), 'drive', colliders, this.camera);
    } else {
      // inspect: close orbit around the car; the car body is an obstacle for collision-aware positioning
      const focus = new THREE.Vector3(v.state.x, 0.6, v.state.z);
      this.rig.update(dt, focus, 'drive', colliders, this.camera);
      // The pivot is inside the body, so the rig cannot test the body directly: push the camera out of it.
      const body = new THREE.Box3().setFromObject(v.group).expandByScalar(INSPECT_CLEARANCE);
      if (body.containsPoint(this.camera.position)) {
        const p = this.camera.position;
        // Move to the nearest face of the (expanded) box along X or Z.
        const faces = [
          { axis: 'x' as const, dist: p.x - body.min.x, at: body.min.x },
          { axis: 'x' as const, dist: body.max.x - p.x, at: body.max.x },
          { axis: 'z' as const, dist: p.z - body.min.z, at: body.min.z },
          { axis: 'z' as const, dist: body.max.z - p.z, at: body.max.z },
        ];
        const f = faces.reduce((a, b) => (b.dist < a.dist ? b : a));
        if (f.axis === 'x') p.x = f.at; else p.z = f.at;
        this.camera.lookAt(focus);
      }
    }
  }

  private updateInteriorCamera(v: Vehicle) {
    const eye = v.eyeWorld();
    const h = v.state.heading + this.interiorYaw;
    const cp = Math.cos(this.interiorPitch), sp = Math.sin(this.interiorPitch);
    const dir = new THREE.Vector3(Math.sin(h) * cp, sp, Math.cos(h) * cp);
    this.camera.position.copy(eye);
    this.camera.lookAt(eye.clone().add(dir));
    if (Math.abs(this.fovCurrent - INTERIOR_FOV) > 0.01) {
      this.fovCurrent = INTERIOR_FOV;
      this.camera.fov = INTERIOR_FOV;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateHud(focus: THREE.Vector3) {
    const v = this.vehicle!;
    const inCar = this.flow.isSeated();
    const mEl = document.getElementById('st-mode')!;
    const sEl = document.getElementById('st-speed')!;
    const tEl = document.getElementById('st-time')!;
    const wEl = document.getElementById('st-weather')!;
    const pEl = document.getElementById('st-pos')!;
    const stateLabel: Record<string, string> = {
      foot: '', approach: ' · نزدیک در', openDoorIn: ' · باز کردن در', seatIn: ' · ورود',
      closeDoorIn: ' · بستن در', driving: '', openDoorOut: ' · باز کردن در', seatOut: ' · خروج', closeDoorOut: ' · بستن در',
    };
    mEl.textContent = inCar ? `🚗 ${v.def.name}${stateLabel[this.flow.mode] ?? ''}` : `🚶 پیاده${stateLabel[this.flow.mode] ?? ''}`;
    sEl.textContent = inCar ? `${v.kmh} km/h` : `${Math.round(this.player.speed * 3.6)} km/h`;
    const hh = Math.floor(this.env.timeOfDay), mm = Math.floor((this.env.timeOfDay % 1) * 60);
    tEl.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    (document.getElementById('phone-clock') as HTMLElement).textContent = tEl.textContent;
    wEl.textContent = this.settings.rain ? '🌧 باران' : '☀️ آفتابی';
    pEl.textContent = `X:${focus.x.toFixed(0)} Z:${focus.z.toFixed(0)}${this.rig.obstructed ? ' · دوربین مسدود' : ''}${v.stored ? ' · خودرو در گاراژ' : ''}`;
    if (this.toastTimer > 0) { this.toastTimer -= 1 / 60; if (this.toastTimer <= 0) document.getElementById('toast')!.style.display = 'none'; }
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
    if (this.vehicle) {
      g.fillStyle = '#f87171';
      g.beginPath(); g.arc(75 + this.vehicle.state.x * scale, 75 + this.vehicle.state.z * scale, 3, 0, Math.PI * 2); g.fill();
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
