import * as THREE from 'three';
import { VehicleState, VehicleParams, DEFAULT_VEHICLE_PARAMS, stepVehicle, speedKmh } from './VehiclePhysics';
import { collideCircle } from './World';

export interface VehicleDef {
  id: string; name: string; className: string;
  color: number; params: VehicleParams;
}

export const VEHICLE_CATALOG: VehicleDef[] = [
  { id: 'cityline-s', name: 'Cityline S', className: 'Sport', color: 0xdc2626, params: { ...DEFAULT_VEHICLE_PARAMS, maxSpeed: 62, accel: 17 } },
  { id: 'cityline-gt', name: 'Cityline GT', className: 'Luxury Sedan', color: 0x111827, params: { ...DEFAULT_VEHICLE_PARAMS, maxSpeed: 58, accel: 13, grip: 0.9 } },
  { id: 'cityline-x', name: 'Cityline X', className: 'SUV', color: 0x1d4ed8, params: { ...DEFAULT_VEHICLE_PARAMS, maxSpeed: 48, accel: 11, grip: 0.8 } },
  { id: 'cityline-c', name: 'Cityline Classic', className: 'Classic', color: 0xb45309, params: { ...DEFAULT_VEHICLE_PARAMS, maxSpeed: 42, accel: 9, grip: 0.72 } },
];

export class Vehicle {
  group = new THREE.Group();
  state: VehicleState = { x: 6, z: 0, heading: Math.PI / 2, speed: 0, steer: 0 };
  def: VehicleDef;
  lightsOn = false;
  indicator: 'left' | 'right' | null = null;
  private headL!: THREE.SpotLight; private headR!: THREE.SpotLight;
  private brakeMat!: THREE.MeshStandardMaterial;
  private indLMat!: THREE.MeshStandardMaterial; private indRMat!: THREE.MeshStandardMaterial;
  private wheels: THREE.Mesh[] = [];
  private blinkT = 0;

  constructor(scene: THREE.Scene, def: VehicleDef) {
    this.def = def;
    const bodyMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.3, metalness: 0.5 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.6, 4.4), bodyMat);
    body.position.y = 0.65; body.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 2.2), glassMat);
    cabin.position.set(0, 1.2, -0.2); cabin.castShadow = true;
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const positions: [number, number][] = [[-0.95, 1.45], [0.95, 1.45], [-0.95, -1.45], [0.95, -1.45]];
    for (const [x, z] of positions) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.36, z); w.castShadow = true;
      this.wheels.push(w); this.group.add(w);
    }
    // Headlights
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0x000000, roughness: 0.2 });
    for (const x of [-0.6, 0.6]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.08), headMat);
      h.position.set(x, 0.72, 2.21); this.group.add(h);
    }
    this.headL = new THREE.SpotLight(0xfff2c0, 0, 55, 0.5, 0.5, 1.2);
    this.headR = new THREE.SpotLight(0xfff2c0, 0, 55, 0.5, 0.5, 1.2);
    this.headL.position.set(-0.6, 0.8, 2.2); this.headR.position.set(0.6, 0.8, 2.2);
    this.headL.target.position.set(-0.6, 0, 18); this.headR.target.position.set(0.6, 0, 18);
    this.group.add(this.headL, this.headL.target, this.headR, this.headR.target);
    // Brake lights
    this.brakeMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0x000000 });
    for (const x of [-0.6, 0.6]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.08), this.brakeMat);
      b.position.set(x, 0.72, -2.21); this.group.add(b);
    }
    // Indicators
    this.indLMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x000000 });
    this.indRMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x000000 });
    const il = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.08), this.indLMat);
    il.position.set(-0.95, 0.72, 2.21);
    const ir = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.08), this.indRMat);
    ir.position.set(0.95, 0.72, 2.21);
    this.group.add(il, ir);
    this.group.add(body, cabin);
    this.sync();
    scene.add(this.group);
  }

  setLights(on: boolean) {
    this.lightsOn = on;
    const i = on ? 180 : 0;
    this.headL.intensity = i; this.headR.intensity = i;
  }

  update(dt: number, throttle: number, brake: boolean, steer: number, colliders: THREE.Box3[]) {
    this.state = stepVehicle(this.state, this.def.params, { throttle, brake, steer }, dt);
    const p = new THREE.Vector3(this.state.x, 0, this.state.z);
    collideCircle(p, 1.6, colliders);
    this.state.x = p.x; this.state.z = p.z;
    // brake light
    const braking = brake && Math.abs(this.state.speed) > 0.5;
    this.brakeMat.emissive.setHex(braking ? 0xff2222 : 0x000000);
    // indicator blink
    this.blinkT += dt;
    const on = Math.floor(this.blinkT * 2) % 2 === 0;
    this.indLMat.emissive.setHex(this.indicator === 'left' && on ? 0xffaa00 : 0x000000);
    this.indRMat.emissive.setHex(this.indicator === 'right' && on ? 0xffaa00 : 0x000000);
    // wheel spin + front steer visual
    for (const w of this.wheels) w.rotation.x += (this.state.speed / 0.36) * dt;
    this.sync();
  }

  sync() {
    this.group.position.set(this.state.x, 0, this.state.z);
    this.group.rotation.y = this.state.heading;
  }

  get kmh() { return speedKmh(this.state.speed); }
}
