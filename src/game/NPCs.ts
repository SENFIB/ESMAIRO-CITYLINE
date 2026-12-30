import * as THREE from 'three';

/** Traffic placeholder (milestone 3). Pedestrians live in Pedestrians.ts. */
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
