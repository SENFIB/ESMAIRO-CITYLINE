# ESMAIRO: CITYLINE — Development checkpoint

Purpose: a persistent record so work can resume without repeating finished tasks.
Update this file at every milestone. Never mark an item done without a test or a browser check.

## Repository state

- Main commit: `1529069` (PR #4 merged; Xbot humanoid and base game).
- Development branch: `arena/a8efb44b-esmairo-cityline` (HEAD `1529069`, no new commits yet).
- Uncommitted working-tree changes (preserved, not reset): vehicle system, camera fixes, seated IK, garage, save/load, new tests.
- Push to `main` is blocked by the session lock. Do not bypass it.

## Verified (automated)

- Unit tests: 52 passing (`npm test`).
  - Camera: ground clearance, pitch range, car centre stays in frame across headings, wall collision without jitter, frame-rate-independent yaw follow.
  - Vehicle flow: enter/exit timeline, refusal while moving, door target.
  - Vehicle physics: reverse, grip/slide, tuning, braking.
  - Two-bone IK: reach, pole direction, clamping, weight 0.
- Typecheck: clean.
- Web production build: succeeds.

## Verified (browser, SwiftShader headless, quality Low — not GPU performance)

- Enter (F), seat-in, drive, steer, brake, reverse, exit, back to foot: state machine completes; no page errors.
- Third-person chase: car fully visible while stationary, straight, turning, reversing.
- Cockpit view (V): steering wheel, dashboard, seats, hands on the wheel rim.
- Close inspection view (V): exterior of the car, camera outside the body.
- Screenshots exist in `/home/user/pwtest/` (not in the repo). Pending review: `s-3-moving`, `s-4-turn`, `s-5-after-exit`, `s-6-walk`.

## Update (latest session)

- Git LFS: NOT available. `apt` has no `git-lfs` package; the release binary host (objects.githubusercontent.com) and the Go proxy are blocked in this sandbox. Decision: `CarConcept.glb` is NOT committed to Git. `scripts/fetch-assets.mjs` downloads it from upstream (KhronosGroup/glTF-Sample-Assets @ 6927e3f) and verifies SHA-256 `c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b` and size 11778688 before any build/test. Wired into `npm test`, `build`, `dev`, desktop scripts and both CI jobs. The download branch is NOT exercised in this sandbox (raw.githubusercontent.com is blocked here); the verify branch is exercised.
- Seated pose measured in browser (car space, m): hips (0, 0.52, 0.45) = seat target; feet (0.11, 0.36, 1.30) and (-0.08, 0.36, 1.29) = pedal targets; hands (±0.19, 0.86, 0.70) = rim targets; knees at z 0.87. The IK reaches its targets. It has NOT been checked against the model's own pedal meshes.
- Exterior inspect view (V twice, `s-7-inspect-seated.png`): the glass is nearly opaque, so the driver is only a faint shape. Glass material still needs work.
- Screenshots `s-3` (moving chase, whole car visible) and `s-5` (after exit, character standing and visible) reviewed: OK.
- The CarConcept model shows a Khronos logo on its body. It is part of the asset; keep attribution and check the logo terms before release.

## Update (glass / environment)

- Root cause of the near-black car: the scene had no environment map, so metallic paint (metalness 1), chrome rims and mirrors reflected almost nothing. Fix: `scene.environment` generated once with PMREM from three's `RoomEnvironment` (no external asset). Browser check `g-1-chase-seated.png`: red glossy paint, silver rims, full car visible.
- Glass: material named `Glass` now has neutral light tint (0xc8d6e0), roughness 0.05, opacity 0.3, double-sided. Cockpit view remains readable.
- Seated bones re-measured after a complete entry (`driving` reached): hips (0,0.52,0.45), feet (0.11,0.36,1.30)/(-0.08,0.36,1.29), hands (±0.19,0.86,0.70). Earlier measurements were taken mid-entry and are invalid.
- Still open: the driver is not visible through the glass from the exterior chase view (only a faint shape). Needs camera angle or interior-light work, not hiding.

## Update (debug cleanup)

- `window.__game` / `window.__THREE__` are now compiled out of normal builds. They exist only when built with `VITE_TEST_HOOKS=1` (verified: normal build has 0 references, test build has 1). `src/vite-env.d.ts` provides the `import.meta.env` typing.
- Browser harness scripts in `/home/user/pwtest/` (outside the repo) need a `VITE_TEST_HOOKS=1` build to run.
- Not yet done: enter/exit regression tests, exterior driver visibility, city, NPCs, traffic.

## Update (city milestone 1)

- New `src/game/CityPlan.ts`: 5x5 district map (downtown, commercial, residential, industrial, park, parking), deterministic per-block building plans, `districtAtWorld`.
- `World.ts` rewritten to use the plans: district-coloured block surfaces, towers with setback crowns, storefront bands, pitched residential roofs, warehouses with stacks, park trees, parking stall markings, building and tree colliders.
- Fixed a real defect: roads were drawn through block centres. Roads now lie on block-cell boundaries (`roadLine`). Streetlights and parked cars follow the same grid. The garage car spawn moved from (-4.5,-20) (inside a block) to (-30,-10) (on the road).
- Tests: `tests/city-plan.test.ts` (district coverage, block containment, height character, road alignment, spawn on road). Total 61 passing.
- Browser: `city-downtown.png`, `city-residential.png`, `city-commercial` checked; no console errors.
- Not yet: NPCs, traffic, enterable interiors, roads with lane markings, highways, landmarks.

## Update (pedestrian NPCs, partial)

- `src/game/PedestrianSim.ts` (pure): sidewalk graph built from the road grid (lanes 8 m from road centres), edges rejected if they cross buildings, crosswalk edges flagged where they cross a road line. Agents wander, idle, face the player within 3 m, yield to a moving vehicle ahead within 6 m, separate from each other, spawn in a 25-60 m ring by district density, despawn beyond 110 m, cap 60.
- `src/game/Pedestrians.ts`: wraps the sim; pool of 14 cloned Xbot visuals assigned to the nearest agents within 70 m (walk/idle blend).
- `NPCs.ts` now only holds the placeholder `Traffic` (milestone 3).
- Tests: `tests/pedestrian-sim.test.ts` (10). Total 71 passing. Typecheck clean. Normal build clean.
- Browser: no console errors, 3 agents spawned in ~3 s at SwiftShader frame rate; NO pedestrian is visible in `ped-2.png`. NPC visuals are NOT visually verified. Next: check spawn rate at real frame times, put the camera near a populated sidewalk, verify the walk/idle clips on the visuals.
- Not yet: traffic, NPC appearance variety beyond tint, daily routines beyond random pauses.

## Update (pedestrian graph density, still partial)

- Sidewalk graph was too sparse (100 nodes, 12 in the 25-60 m spawn ring): spawns succeeded 8 of 400 attempts. Fixed by subdividing every walkable edge to about 5 m (`SUBDIV_STEP`), with per-sub-segment crosswalk flags (`subdivide()`).
- Tests: 11 pedestrian tests, 72 total passing. Typecheck and normal build clean.
- Browser (SwiftShader, about 2 fps): downtown and sidewalk spots reached 8 agents with visible Xbot visuals; residential reached only 3 in the wait window. Screenshots show pedestrians only as tiny distant figures. Close-up visual verification of NPC walk/idle clips is still NOT done.
- Test-hook harness scripts in `/home/user/pwtest/` (ped-check2/3.mjs, ped-debug.mjs) require a `VITE_TEST_HOOKS=1` build.
- Next: close-up camera on a populated sidewalk, verify walk/idle blend and foot contact; check residential spawn rate; measure NPC cost at real frame rate on Web and Windows.

## Update (pedestrian validation, residential population)

- Root cause of low residential population: `trySpawn` picked a uniform random node from the whole city, so only about 5% of attempts landed in the 25-60 m spawn ring. Fixed: candidates are sampled in the ring and snapped to the nearest node through a spatial grid (`nearestNode`).
- Graph support check (node test, no browser): residential has 324 graph nodes, ring-fill in isolation reaches about 54 agents. The graph supports the population; the earlier 3-agent result was spawn timing at about 2 fps in SwiftShader.
- Live count (resumed game, residential-ring player at (-120,-120), 8 samples over 64 s): 1, 2, 4, 4, 4, 7, 7, 9 agents. No errors.
- Close-range check (`ped-close-1.png`): one walking NPC at 3.5 m, state walk, walk weight 1. The player's own body fills the foreground because the camera sits too close to the player, so the walk cycle and foot contact are NOT verified. Needs a camera framing fix and a frame-rate-independent check.
- Performance: NOT measured on Web or Windows. The SwiftShader frame rate (about 2 fps) is not a valid benchmark.
- CI: check `3aedc07` and `1e4dfea` runs (see git log).

## Known issues (open)

1. Seated legs and hips are not visually confirmed. The seat-to-pedal distance is near the leg reach (~0.87 m).
2. Driver is hard to see from the exterior chase camera because the glass is dark. Needs a material or camera fix, not hiding.
3. No dedicated entry/exit or door animation clips. Entry uses a path plus a blend, documented as procedural.
4. Git LFS unavailable here (see Update). Model is fetched at build time, not stored in Git.
5. Windows build and CI have not been run against the latest working tree.
6. Debug hooks `window.__game` and `window.__THREE__` live in `src/main.ts` and must be removed or gated before release.
7. npm audit reports 6 vulnerabilities (3 critical); not triaged.
8. Vehicle variety, city expansion, NPCs, traffic, smartphone, missions, audio, weather, downloads and UI are not started.

## Licensing

- `Xbot.glb`: three.js examples (Mixamo-derived). Terms still to be verified against Mixamo's terms before release.
- `CarConcept.glb`: Khronos glTF-Sample-Assets, CC-BY 4.0, Darmstadt Graphics Group GmbH 2024. Attribution text in `docs/LICENSE-CarConcept.md`. Must be added to `docs/ASSETS.md`.
- Rejected: `ferrari.glb` (manufacturer model, unclear license).

## Next tasks (in order)

1. Review screenshots `s-3` to `s-6`. Fix leg/hip placement and exterior visibility of the driver. Repeat the browser run.
2. Install Git LFS if the environment allows it. Add `.gitattributes` for `*.glb`, migrate `CarConcept.glb`, verify the LFS object, and verify that CI checks it out.
3. Update `docs/ASSETS.md` with source, license and attribution for every model.
4. Run `npm test`, `npm run typecheck`, the Web build and the Windows build. Launch the Windows build and load the vehicle and character.
5. Review the full diff, remove debug hooks, and commit the vehicle milestone to `arena/a8efb44b-esmairo-cityline`. Push only to that branch.
6. Then continue the roadmap: city expansion, pedestrians, traffic, smartphone, missions, audio, downloads, UI.

## How to run

- `npm install`
- `npm run dev` for development, or `npm run build && npm run preview -- --host 0.0.0.0 --port 4173`.
- Controls: click the canvas to capture the mouse. W A S D drive or move, Shift run, Space jump or brake, C crouch, F enter or exit, V cycle camera (chase, cockpit, inspect), G garage, L lights, Q/X indicators, Esc pause.
