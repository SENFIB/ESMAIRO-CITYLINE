import * as THREE from 'three';
import { collideCircle } from './World';

export class Player {
  group = new THREE.Group();
  pos = new THREE.Vector3(0, 0, 8);
  velY = 0;
  grounded = true;
  heading = Math.PI;
  speed = 0;

  constructor(scene: THREE.Scene) {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.8 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.32), bodyMat);
    torso.position.y = 1.15; torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), skinMat);
    head.position.y = 1.72; head.castShadow = true;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.8, 0.22), pantsMat);
    legL.position.set(-0.14, 0.4, 0); legL.castShadow = true;
    const legR = legL.clone(); legR.position.x = 0.14;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.16), bodyMat);
    armL.position.set(-0.36, 1.15, 0);
    const armR = armL.clone(); armR.position.x = 0.36;
    this.group.add(torso, head, legL, legR, armL, armR);
    this.group.userData = { legL, legR, armL, armR };
    scene.add(this.group);
  }

  update(dt: number, moveX: number, moveZ: number, camYaw: number, run: boolean, jump: boolean, colliders: THREE.Box3[], crouch = false) {
    const speed = crouch ? 2 : run ? 9 : 4.2;
    const targetScaleY = crouch ? 0.68 : 1;
    this.group.scale.y += (targetScaleY - this.group.scale.y) * Math.min(1, dt * 12);
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    const wx = moveX * cos - moveZ * sin;
    const wz = moveX * sin + moveZ * cos;
    const len = Math.hypot(wx, wz);
    if (len > 0.01) {
      const nx = wx / len, nz = wz / len;
      this.pos.x += nx * speed * dt;
      this.pos.z += nz * speed * dt;
      this.heading = Math.atan2(nx, nz);
      this.speed = speed;
      // simple walk cycle
      const t = performance.now() * 0.012;
      const { legL, legR, armL, armR } = this.group.userData;
      legL.rotation.x = Math.sin(t) * 0.6; legR.rotation.x = -Math.sin(t) * 0.6;
      armL.rotation.x = -Math.sin(t) * 0.5; armR.rotation.x = Math.sin(t) * 0.5;
    } else {
      this.speed = 0;
      const { legL, legR, armL, armR } = this.group.userData;
      legL.rotation.x *= 0.8; legR.rotation.x *= 0.8; armL.rotation.x *= 0.8; armR.rotation.x *= 0.8;
    }
    // gravity / jump
    if (jump && this.grounded && !crouch) { this.velY = 7.5; this.grounded = false; }
    this.velY -= 22 * dt;
    this.pos.y += this.velY * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.velY = 0; this.grounded = true; }
    collideCircle(this.pos, 0.6, colliders);
    const bound = 170;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -bound, bound);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -bound, bound);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.heading;
  }
}
