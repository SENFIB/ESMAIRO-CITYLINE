# Architecture — ESMAIRO: CITYLINE

## Stack
- **Runtime:** Three.js (WebGL2), TypeScript, Vite
- **Tests:** Vitest (physics + asset manager unit tests)
- **CI:** GitHub Actions (test → build → artifact)
- **Windows path (Milestone 5):** Electron wrapper around the same build

## Modules (`src/game/`)
| Module | Responsibility |
|---|---|
| `Game.ts` | Orchestrator: loop, camera, HUD, input routing, enter/exit vehicle |
| `World.ts` | Procedural original city: roads, buildings (instanced), lights, trees, parked cars, colliders |
| `Player.ts` | Third-person character: WASD, run, jump, gravity, walk cycle, collision |
| `Vehicle.ts` + `VehiclePhysics.ts` | Drivable cars: arcade bicycle-model physics (pure/testable), headlights, brake lights, indicators, wheel spin |
| `Environment.ts` | Day/night cycle (sun, sky, lamp lights), rain particles, wet roads, fog |
| `NPCs.ts` | Pedestrians (wander) + traffic cars (lane follow) — full AI in Milestone 2 |
| `Input.ts` | Keyboard + mouse-drag camera |
| `Settings.ts` | Quality/time/rain/traffic persisted in localStorage |
| `AssetManager.ts` | Modular downloads: manifest, versioning, SHA-256 integrity, chunked + resumable (Range), incremental (only changed files) |

## Performance strategy
- InstancedMesh for buildings/sidewalks/lights/trees/parked cars (few draw calls)
- Quality tiers: pixel ratio + shadow map size (Low/Medium/High)
- Fixed timestep clamp (dt ≤ 0.05) to avoid physics explosions
- No per-frame allocations in hot loops (reused vectors where it matters)

## Asset delivery (Milestone 5 design, core implemented now)
- `public/assets/manifest.json` lists every asset: id, url, version, sha256, size, chunkSize
- `planDownloads()` returns only missing/changed assets → never re-download identical assets
- `downloadAsset()` fetches in chunks with `Range` headers → resume after interruption
- SHA-256 verified before use → integrity guaranteed
- Cache in IndexedDB/Cache Storage (to be wired in M5); regions + HD textures are separate manifest entries

## Original IP
All names, city layout, vehicle names (Cityline S/GT/X/Classic), and textures are original/procedural.
No GTA/Watch Dogs maps, characters, or assets are used.
