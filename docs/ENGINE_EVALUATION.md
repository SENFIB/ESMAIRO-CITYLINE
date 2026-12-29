# Engine Evaluation — ESMAIRO: CITYLINE

Date: 2026-12-29 | Environment: Debian 12, Node 22, 3.8 GB RAM, 2 CPU, no Unity/Unreal/Godot installed.

| Engine | Browser | Windows | Pros | Cons | Verdict |
|---|---|---|---|---|---|
| Unreal Engine 5 | Poor (Pixel Streaming only) | Excellent | Best graphics, Nanite/Lumen | Needs GPU workstation, huge builds, cannot build in this sandbox | Rejected for now |
| Unity | WebGL (limited) | Excellent | Mature, asset store | WebGL perf limits, licensing, heavy | Rejected |
| Godot 4 | Good (Web export) | Good | Light, open source | Smaller ecosystem for AAA city, GDScript/C# | Viable alternative |
| **Three.js + TypeScript + Vite** | **Excellent (native WebGL)** | Via Electron/Tauri later | Runs everywhere, fast iteration, modular, testable | Not "AAA engine" — graphics must be engineered manually | **Selected** |

**Decision:** Browser-first with Three.js. Honest limitation: this will never match GTA VI photorealism in a browser.
The architecture (modular systems, instancing, quality scaling) is designed so the same game logic can later be
ported to a heavier engine if budget/hardware allows. Windows version will wrap the same WebGL build with Electron
(or Tauri) — no rewrite needed.

**Hardware limits in this sandbox:** 3.8 GB RAM / 2 CPU — cannot run Unreal/Unity editors or bake AAA assets.
All assets in Milestone 1 are procedural (original, no copyrighted content).
