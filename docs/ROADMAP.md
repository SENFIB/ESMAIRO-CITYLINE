# Roadmap — ESMAIRO: CITYLINE

## Milestone 1 — Playable 3D prototype ✅ (this build)
- [x] Small detailed procedural city (roads, buildings, lights, trees, parked cars)
- [x] Controllable character (WASD, run, jump, third-person camera)
- [x] Drivable vehicle (enter/exit E, arcade physics, headlights/brake/indicators)
- [x] Camera system (orbit + vehicle chase)
- [x] Day/night cycle + rain/wet roads + fog
- [x] Pedestrians + basic traffic, minimap, HUD, graphics settings
- [x] Tests + CI build + artifact
- [ ] Phone shell only (full phone in M3)

## Milestone 2 — Graphics, physics, AI
- Vehicle classes (sport/supercar/sedan/SUV/classic) with distinct handling + interiors
- Traffic AI: lane following, collision avoidance, traffic lights
- Pedestrian AI: sidewalks, crossings, flee/talk interactions
- Better materials: PBR, reflections (env map), wet-road reflections, shadows tuning
- Weather: fog density, storms, puddles

## Milestone 3 — Smartphone
- Camera (screenshot to gallery), photo gallery, fictional social network (posts, likes, comments)
- Messages, calls, GPS/navigation, map, vehicle management, notifications, settings
- All functional — no fake UI

## Milestone 4 — World expansion
- Larger city districts, interiors (shops, garages, restaurants), activities, missions
- Garages + vehicle customization (color, wheels, performance)

## Milestone 5 — Distribution & polish
- Modular downloads: regions + HD textures separately, cache, versioning, integrity, resume, incremental updates
- Windows build (Electron), optimization pass, final packaging

## Honest limitations (Milestone 1)
- Graphics are stylized-realistic, NOT photoreal AAA. No scanned assets, no interiors yet.
- Vehicle interiors are simple cabin meshes. Physics is arcade, not full simulation.
- City is one district (~340 m). Expansion comes in M4.
