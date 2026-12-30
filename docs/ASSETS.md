# Assets and licenses

| File | Source | License / terms | Notes |
|---|---|---|---|
| `public/assets/models/Xbot.glb` (2.9 MB) | three.js examples (`examples/models/gltf/Xbot.glb`), retrieved from mrdoob/three.js `dev` branch | three.js repository is MIT; the character originates from Mixamo (Adobe). **Mixamo terms must be verified before commercial release.** | Rigged, skinned humanoid. Clips used: idle, walk, run, sneak_pose. No detailed face, hair or individual finger modelling. |

Asset policy: CC0 or CC-BY (with attribution) assets are preferred. Anything with unclear terms is listed here and must be replaced before a commercial release.

Known gaps: no jump, landing, vehicle enter/exit or interaction clips; these are approximated procedurally (see `src/game/Player.ts`).
