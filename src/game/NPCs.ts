import * as THREE from 'three';

/** Lightweight pedestrians + traffic for Milestone 1 depth (full AI in Milestone 2). */
export class Pedestrians {
  group = new THREE.Group();
  private agents: { mesh: THREE.Group; x: number; z: number; heading: number; speed: number }[] = [];
  constructor(scene: THREE.Scene, count = 14) {
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const colors = [0x2563eb, 0x16a34a, 0xf59e0b, 0xec4899, 0x8b5cf6, 0x14b8a6];
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.1, 0.28), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.8 }));
      body.position.y = 0.95; body.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2c9a0 }));
      head.position.y = 1.68;
      g.add(body, head);
      const x = (Math.random() - 0.5) * 200, z = (Math.random() - 0.5) * 200;
      g.position.set(x, 0, z);
      this.group.add(g);
      this.agents.push({ mesh: g, x, z, heading: Math.random() * Math.PI * 2, speed: 1.2 + Math.random() * 0.8 });
    }
    scene.add(this.group);
  }
  update(dt: number) {
    for (const a of this.agents) {
      a.x += Math.sin(a.heading) * a.speed * dt;
      a.z += Math.cos(a.heading) * a.speed * dt;
      if (Math.random() < dt * 0.15) a.heading += (Math.random() - 0.5) * 1.2;
      a.mesh.position.set(a.x, 0, a.z);
      a.mesh.rotation.y = a.heading;
      a.mesh.position.y = Math.abs(Math.sin(performance.now() * 0.008 + a.x)) * 0.05;
    }
  }
}

export class Traffic {
  group = new THREE.Group();
  private cars: { mesh: THREE.Group; x: number; z: number; heading: number; speed: number; lane: number }[] = [];
  constructor(scene: THREE.Scene, count = 8) {
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const colors = [0x64748b, 0x7f1d1d, 0x1e3a5f, 0x374151, 0x065f46];
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 4.0), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.4, metalness: 0.3 }));
      body.position.y = 0.6; body.castShadow = true;
      g.add(body);
      const lane = (Math.floor(Math.random() * 9) - 4) * 60;
      const horiz = Math.random() > 0.5;
      const x = horiz ? (Math.random() - 0.5) * 260 : lane + 3.2;
      const z = horiz ? lane + 3.2 : (Math.random() - 0.5) * 260;
      g.position.set(x, 0, z);
      g.rotation.y = horiz ? Math.PI / 2 : 0;
      this.group.add(g);
      this.cars.push({ mesh: g, x, z, heading: horiz ? Math.PI / 2 : 0, speed: 7 + Math.random() * 5, lane });
    }
    scene.add(this.group);
  }
  update(dt: number) {
    for (const c of this.cars) {
      c.x += Math.sin(c.heading) * c.speed * dt;
      c.z += Math.cos(c.heading) * c.speed * dt;
      if (Math.abs(c.x) > 170 || Math.abs(c.z) > 170) {
        c.x = (Math.random() - 0.5) * 200; c.z = (Math.random() - 0.5) * 200;
      }
      c.mesh.position.set(c.x, 0, c.z);
    }
  }
}
