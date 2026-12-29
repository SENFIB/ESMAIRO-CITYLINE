import * as THREE from 'three';

/** Day/night cycle, weather, lighting. Honest scope: stylized-realistic, not photoreal AAA. */
export class Environment {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  ambient: THREE.AmbientLight;
  rain: THREE.Points;
  rainVel: Float32Array;
  lampLight: THREE.PointLight;
  timeOfDay = 12;
  raining = false;
  private roadMaterial: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, roadMaterial: THREE.MeshStandardMaterial) {
    this.roadMaterial = roadMaterial;
    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3a4a3a, 0.7);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.25);
    scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -160; this.sun.shadow.camera.right = 160;
    this.sun.shadow.camera.top = 160; this.sun.shadow.camera.bottom = -160;
    this.sun.shadow.camera.far = 600;
    this.sun.shadow.bias = -0.0004;
    scene.add(this.sun); scene.add(this.sun.target);
    this.lampLight = new THREE.PointLight(0xffc46b, 0, 40, 1.6);
    scene.add(this.lampLight);

    // Rain particles
    const N = 2500;
    const pos = new Float32Array(N * 3);
    this.rainVel = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 220;
      pos[i * 3 + 1] = Math.random() * 60;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 220;
      this.rainVel[i] = 28 + Math.random() * 18;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x9ecbff, size: 0.35, transparent: true, opacity: 0.7 });
    this.rain = new THREE.Points(geo, mat);
    this.rain.visible = false;
    scene.add(this.rain);
  }

  setTime(h: number) {
    this.timeOfDay = ((h % 24) + 24) % 24;
    const t = this.timeOfDay;
    const ang = ((t - 6) / 12) * Math.PI; // sunrise 6, sunset 18
    const elev = Math.sin(ang);
    const azim = Math.cos(ang);
    this.sun.position.set(azim * 220, Math.max(elev, -0.2) * 220 + 20, 90);
    this.sun.target.position.set(0, 0, 0);
    const day = THREE.MathUtils.clamp(elev, 0, 1);
    const dusk = THREE.MathUtils.clamp(1 - Math.abs(elev) * 3, 0, 1);
    this.sun.intensity = 0.15 + day * 2.2;
    this.sun.color.setHSL(0.11, 0.5 * dusk + 0.05, 0.55 + day * 0.35);
    this.hemi.intensity = 0.12 + day * 0.65;
    this.ambient.intensity = 0.08 + day * 0.22;
    this.lampLight.intensity = day < 0.25 ? 60 : 0;
    // Sky via scene background handled by caller through fog color
    return { day, dusk };
  }

  setRain(on: boolean, scene: THREE.Scene) {
    this.raining = on;
    this.rain.visible = on;
    this.roadMaterial.roughness = on ? 0.25 : 0.9; // wet roads
    this.roadMaterial.metalness = on ? 0.35 : 0.05;
    scene.fog = on ? new THREE.Fog(0x5b6b7d, 30, 220) : new THREE.Fog(0xcfe4ff, 80, 520);
  }

  update(dt: number, focus: THREE.Vector3) {
    this.lampLight.position.set(focus.x, 7, focus.z);
    if (this.raining) {
      const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.rainVel.length; i++) {
        let y = pos.getY(i) - this.rainVel[i] * dt;
        if (y < 0) { y = 55; pos.setX(i, focus.x + (Math.random() - 0.5) * 200); pos.setZ(i, focus.z + (Math.random() - 0.5) * 200); }
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
  }
}
