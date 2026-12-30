import * as THREE from 'three';
import { VehicleState, VehicleParams, stepVehicle, speedKmh, DEFAULT_VEHICLE_PARAMS } from './VehiclePhysics';
import { collideCircle } from './World';
import { VehicleRig, loadVehicleModel, DOOR_OPEN_ANGLE } from './VehicleModel';
import { PaintId, RimId, TuningId, PAINTS, RIMS, TUNINGS } from './Garage';

export interface VehicleDef {
  id: string;
  name: string;
  className: string;
  params: VehicleParams;
}

/** Original concept car (CC-BY 4.0 model). Other classes need their own licensed models first. */
export const CONCEPT_GT: VehicleDef = {
  id: 'cityline-concept-gt',
  name: 'Cityline Concept GT',
  className: 'Performance GT (concept)',
  params: { ...DEFAULT_VEHICLE_PARAMS, maxSpeed: 60, accel: 14, grip: 0.88, wheelBase: 2.7, maxSteerAngle: 0.5 },
};
export const VEHICLE_CATALOG: VehicleDef[] = [CONCEPT_GT];

/** Applies a tuning preset to the base parameters. */
export function tunedParams(base: VehicleParams, tuning: TuningId): VehicleParams {
  const t = TUNINGS[tuning];
  return {
    ...base,
    maxSpeed: base.maxSpeed * t.maxSpeedScale,
    accel: base.accel * t.accelScale,
    grip: Math.min(1, base.grip * t.gripScale),
    maxSteerAngle: base.maxSteerAngle * t.steerScale,
  };
}

const SUSPENSION_K = 120;
const SUSPENSION_D = 18;
const PITCH_PER_ACCEL = 0.0035;
const ROLL_PER_LATACCEL = 0.0025;
const PITCH_LIMIT = 0.05;
const ROLL_LIMIT = 0.06;
const BODY_CLEARANCE = 0.95;
const SAMPLE_OFFSETS = [-1.9, 0, 1.9];

export class Vehicle {
  readonly group = new THREE.Group();   // world placement: position + heading
  readonly chassis = new THREE.Group(); // pitch / roll (suspension) around axle height
  readonly def: VehicleDef;
  readonly rig: VehicleRig;
  tuning: TuningId = 'sport';
  paint: PaintId = 'carmine';
  rims: RimId = 'chrome';
  state: VehicleState = { x: 6, z: 0, heading: Math.PI / 2, speed: 0, steer: 0, lat: 0 };
  stored = false;
  lightsOn = false;
  indicator: 'left' | 'right' | null = null;
  /** Door opening amount in [0,1]; driven by the flow controller. */
  door = 0;
  /** Last impact magnitude (m) against the world, for HUD and tests. */
  lastImpact = 0;
  impacts = 0;
  yawRate = 0;

  private readonly headL: THREE.SpotLight;
  private readonly headR: THREE.SpotLight;
  private pitch = 0; private pitchV = 0;
  private roll = 0; private rollV = 0;
  private blinkT = 0;

  constructor(scene: THREE.Scene, def: VehicleDef, rig: VehicleRig) {
    this.def = def;
    this.rig = rig;
    // Chassis origin sits at axle height; the model's ground-level origin is offset down.
    this.chassis.position.y = rig.wheelRadius;
    rig.root.position.y -= rig.wheelRadius;
    this.chassis.add(rig.root);
    this.group.add(this.chassis);
    scene.add(this.group);

    this.headL = new THREE.SpotLight(0xfff1c4, 0, 70, 0.42, 0.5, 1.4);
    this.headR = new THREE.SpotLight(0xfff1c4, 0, 70, 0.42, 0.5, 1.4);
    const [pl, pr] = rig.headlightPoints;
    this.headL.position.copy(pl); this.headR.position.copy(pr);
    const tL = new THREE.Object3D(); tL.position.set(pl.x, pl.y - 0.5, pl.z + 30);
    const tR = new THREE.Object3D(); tR.position.set(pr.x, pr.y - 0.5, pr.z + 30);
    // Spot lights are only in the scene while on: each light adds per-pixel cost to every lit material.
    rig.root.add(tL, tR);
    this.headL.target = tL; this.headR.target = tR;

    this.applyPaint('carmine');
    this.applyRims('chrome');
    this.setLights(false);
    this.sync();
  }

  /** Creates a fully rigged vehicle from the CC-BY model. */
  static async create(scene: THREE.Scene, def: VehicleDef = CONCEPT_GT): Promise<Vehicle> {
    const rig = await loadVehicleModel();
    return new Vehicle(scene, def, rig);
  }

  applyPaint(id: PaintId) {
    this.paint = id;
    for (const m of this.rig.materials.paint) m.color.setHex(PAINTS[id].color);
  }

  applyRims(id: RimId) {
    this.rims = id;
    const r = RIMS[id];
    for (const m of this.rig.materials.rims) {
      m.color.setHex(r.color); m.metalness = r.metalness; m.roughness = r.roughness;
    }
  }

  setTuning(id: TuningId) { this.tuning = id; }

  get params(): VehicleParams { return tunedParams(this.def.params, this.tuning); }

  setLights(on: boolean) {
    this.lightsOn = on;
    if (on) { this.rig.root.add(this.headL, this.headR); } else { this.rig.root.remove(this.headL, this.headR); }
    this.headL.intensity = 140;
    this.headR.intensity = 140;
    for (const m of this.rig.materials.headlight) m.emissiveIntensity = on ? 2.5 : 0;
    if (on) for (const m of this.rig.materials.headlight) m.emissive.setHex(0xfff1c4);
  }

  /** Sets the driver door opening amount (0 closed .. 1 open). */
  setDoor(t: number) {
    this.door = THREE.MathUtils.clamp(t, 0, 1);
    if (this.rig.doorPivot) {
      // Forward = +Z; outward swing is -driverSide * angle (see VehicleModel).
      this.rig.doorPivot.rotation.y = -this.rig.driverSide * DOOR_OPEN_ANGLE * this.door;
    }
  }

  /** Tries to fit the car into the world: pushes it out of buildings and reports impacts. */
  private resolveWorldCollisions(colliders: THREE.Box3[]) {
    const h = this.state.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    let worst = 0;
    for (const off of SAMPLE_OFFSETS) {
      const p = new THREE.Vector3(this.state.x + fx * off, 0, this.state.z + fz * off);
      const before = p.clone();
      collideCircle(p, BODY_CLEARANCE, colliders);
      const dx = p.x - before.x, dz = p.z - before.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) {
        this.state.x += dx; this.state.z += dz;
        worst = Math.max(worst, d);
      }
    }
    if (worst > 0) {
      this.state.speed *= 0.5;
      this.state.lat = (this.state.lat ?? 0) * 0.3;
      this.lastImpact = worst;
      this.impacts++;
    }
  }

  /** One simulation step. Inputs: throttle -1..1 (reverse negative), brake, steer -1..1. */
  update(dt: number, throttle: number, brake: boolean, steer: number, colliders: THREE.Box3[]) {
    if (this.stored) return;
    const prevSpeed = this.state.speed;
    const prevHeading = this.state.heading;
    this.state = stepVehicle(this.state, this.params, { throttle, brake, steer }, dt);
    this.resolveWorldCollisions(colliders);

    const h = Math.max(dt, 1e-4);
    const longAccel = (this.state.speed - prevSpeed) / h;
    this.yawRate = Math.atan2(Math.sin(this.state.heading - prevHeading), Math.cos(this.state.heading - prevHeading)) / h;
    const latAccel = this.state.speed * this.yawRate;

    // Damped springs for body pitch (dive on braking) and roll (lean into corners).
    const targetPitch = THREE.MathUtils.clamp(-longAccel * PITCH_PER_ACCEL, -PITCH_LIMIT, PITCH_LIMIT);
    const targetRoll = THREE.MathUtils.clamp(-latAccel * ROLL_PER_LATACCEL, -ROLL_LIMIT, ROLL_LIMIT);
    this.pitchV += ((targetPitch - this.pitch) * SUSPENSION_K - this.pitchV * SUSPENSION_D) * dt;
    this.pitch += this.pitchV * dt;
    this.rollV += ((targetRoll - this.roll) * SUSPENSION_K - this.rollV * SUSPENSION_D) * dt;
    this.roll += this.rollV * dt;
    this.chassis.rotation.set(this.pitch, 0, this.roll);

    // Wheels: spin with road speed, front wheels steer.
    const spinStep = (this.state.speed / Math.max(this.rig.wheelRadius, 0.1)) * dt;
    for (const s of this.rig.spinGroups) s.rotation[this.rig.spinAxis] += spinStep;
    for (const p of this.rig.steerPivots) p.rotation.y = this.state.steer;

    // Lights: brake lamps on braking or reversing; indicators blink.
    const braking = (brake && Math.abs(this.state.speed) > 0.5) || throttle < 0 && this.state.speed <= 0.5;
    for (const m of [...this.rig.materials.brakeLeft, ...this.rig.materials.brakeRight]) {
      m.emissive.setHex(0xff2020);
      m.emissiveIntensity = braking ? 3 : 0.15;
    }
    this.blinkT += dt;
    const on = Math.floor(this.blinkT * 2.4) % 2 === 0;
    const left = this.indicator === 'left' && on;
    const right = this.indicator === 'right' && on;
    for (const m of this.rig.materials.signalLeft) { m.emissive.setHex(0xffa000); m.emissiveIntensity = left ? 3 : 0; }
    for (const m of this.rig.materials.signalRight) { m.emissive.setHex(0xffa000); m.emissiveIntensity = right ? 3 : 0; }

    this.sync();
  }

  /** Places the group in the world from the physics state. */
  sync() {
    this.group.position.set(this.state.x, 0, this.state.z);
    this.group.rotation.y = this.state.heading;
    this.group.visible = !this.stored;
  }

  /** Driver eye point in world space (for the interior camera). */
  eyeWorld(): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.rig.root.localToWorld(this.rig.eyePoint.clone());
  }

  /** Driver seat (pelvis) point in world space. */
  seatWorld(): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.rig.root.localToWorld(this.rig.seatPoint.clone());
  }

  /** Ground point beside the driver door, in world space. */
  doorApproachWorld(): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    const p = this.rig.root.localToWorld(this.rig.doorApproach.clone());
    p.y = 0; // walking surface
    return p;
  }

  /** Point inside the door opening (hip height), in world space. */
  doorOpeningWorld(): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.rig.root.localToWorld(this.rig.doorOpening.clone());
  }

  get kmh() { return speedKmh(this.state.speed); }
}
