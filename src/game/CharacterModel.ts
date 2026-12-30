import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Loads a rigged, skinned humanoid with animation clips.
 * Model asset: public/assets/models/Xbot.glb (three.js examples, Mixamo-derived; see docs/ASSETS.md).
 * No primitive fallback: if the model cannot load, the error propagates to the startup diagnostics.
 */
export interface CharacterAsset {
  root: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  heightMeters: number;
}

export const CHARACTER_URL = 'assets/models/Xbot.glb';
const TARGET_HEIGHT = 1.78;

export async function loadCharacter(url = CHARACTER_URL): Promise<CharacterAsset> {
  const loader = new GLTFLoader();
  const gltf: GLTF = await new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, (err) => reject(new Error(`Character model failed to load (${url}): ${String(err)}`)));
  });
  const root = gltf.scene;
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  // Normalise to target height, feet on y=0.
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = TARGET_HEIGHT / Math.max(size.y, 0.001);
  root.scale.setScalar(scale);
  const box2 = new THREE.Box3().setFromObject(root);
  root.position.y -= box2.min.y;
  const wrapper = new THREE.Group();
  wrapper.add(root);

  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of gltf.animations) clips.set(c.name, c);
  return { root: wrapper, clips, heightMeters: TARGET_HEIGHT };
}
