# Drone Lab

An offline, zero-framework ink-and-wash 3D drone builder, aerodynamics explainer, 6DoF flight simulator, and WebXR Quest 3 viewer.

Every 2D/isometric SVG view and every 3D WebXR mesh comes from the same procedural geometry and palette definitions in `src/`, rendered in a crisp hand-drawn ink-and-wash style with no build-time bundler or CDN dependencies.

## Quick Start

**Offline (no server required):**
Open `drone-lab.html`, `drone-assembly.html`, or `drone-flight.html` directly in any modern browser. They are pre-built, self-contained HTML files.

**Local server (required for `vr/` ES modules & WebXR):**
```bash
python3 -m http.server 8000
# or: npm run serve
```
Then open:
- Hub: `http://localhost:8000/drone-lab.html`
- Assembly: `http://localhost:8000/drone-assembly.html`
- Flight Simulator: `http://localhost:8000/drone-flight.html`
- WebXR / 3D Viewer: `http://localhost:8000/vr/`

## Experiences

| Page | Description |
|---|---|
| `drone-lab.html` | **Hub** — Browse the drone roster, compare specs, and launch any drone into Assembly, Flight Sim, or VR. |
| `drone-assembly.html` | **Part-by-Part Assembly** — Interactive isometric step-by-step build view with exploded layers, callout labels, and component explanations. |
| `drone-flight.html` | **6DoF Flight Simulator** — Physics-driven flight sim with Acro, Angle, GPS, Sport, and Cine modes, battery sag, wind/drag, audio, debris crashes, and 7 environments (Open field, Obstacle course, Race gates, City blocks, Forest, Living room, Target range). |
| `vr/` | **WebXR / 3D Viewer** — Interactive Three.js (r170) ink-and-wash 3D viewer with Quest 3 VR support, desktop orbit/preview, and `vr/self-test.html`. |

## Drone Roster

### Ready (11)

| ID | Name | Style | AUW | Battery |
|---|---|---|---:|---|
| `freestyle` | 5-inch Freestyle | `xplate` | 650 g | 6S |
| `cinewhoop` | 3-inch Cinewhoop | `duct` | 370 g | 4S |
| `mini` | Camera Drone (Mini) | `shell` | 249 g | 2S |
| `octo` | Heavy-lift Octocopter | `round` | 22,000 g | 6S |
| `race` | 5-inch Racer | `xplate` | 520 g | 6S |
| `longrange` | 7-inch Long Range | `xplate` | 1,050 g | 6S |
| `whoop` | Racing Tiny Whoop | `duct` | 28 g | 1S |
| `attack` | Attack Quad | `strike` | 1,150 g | 4S |
| `hexa` | Mapping Hexacopter | `round` | 7,000 g | 6S |
| `bolt` | Anduril Bolt | `bolt` | 5,400 g | 6S |
| `ghost` | Anduril Ghost-X | `heli` | 25,000 g | 6S |

### Upcoming (2)

| ID | Name | Status |
|---|---|---|
| `wing` | FPV Flying Wing | Planned (no geometry yet) |
| `vtol` | Quadplane VTOL | Planned (no geometry yet) |

## Controls

### Flight Simulator (`drone-flight.html`)

**Keyboard (Mode 2):**
- `W` / `S` — Throttle up / down
- `A` / `D` — Yaw left / right
- `Arrow Up` / `Arrow Down` — Pitch forward / back
- `Arrow Left` / `Arrow Right` — Roll left / right
- `Enter` or `Space` — Arm / Disarm
- `M` — Cycle flight mode (GPS / Cine / Sport / Angle / Acro)
- `V` or `C` — Cycle camera view
- `P` — Pause / Resume
- `R` — Reset drone
- `Esc` — Close open panels

**USB Radio / Gamepad:**
Plug in a USB FPV radio or gamepad, open Settings in the simulator to map Throttle / Yaw / Pitch / Roll axes (with invert toggles) and the Arm switch or button.

### Assembly (`drone-assembly.html`)

- `N` / `Space` next part, `Backspace` remove part, `F` fly when built, drag/arrows to orbit.

### WebXR / 3D Viewer (`vr/`)

- **Desktop:** Drag to orbit, scroll to zoom, click parts to inspect, toolbar controls for drone/step/demo/labels/see-through, keyboard `A`/`D` (or arrows) step, `B` build all, `R` reset, `L` labels, `X` see-through.
- **Quest 3 / WebXR:** Point & trigger to inspect parts on a floating 3D card, grip/squeeze to toggle see-through, thumbstick up/down to step build, thumbstick left/right for ±30° snap-turn (no scaling — models render at true 1:1 physical scale).

## Project Layout

```text
drone-builder/
├── build.py                # Self-contained HTML builder (with --check mode)
├── package.json            # npm scripts (no runtime dependencies)
├── index.html              # Redirect / landing entry page
├── drone-lab.html          # Built offline Hub page
├── drone-assembly.html     # Built offline Assembly page
├── drone-flight.html       # Built offline Flight Simulator page
├── src/
│   ├── core.js             # Colorfigures isometric/SVG engine
│   ├── drones-data.js      # Drone roster, geometry specs, weights, facts, parts
│   ├── drone-draw.js       # Procedural drone model & SVG / VR payload generator
│   ├── drone-lab.html      # Hub source
│   ├── drone-assembly.html # Assembly source
│   ├── drone-flight.html   # Flight Simulator source
│   ├── assembly-extras.html# Version-controlled head/body extras for assembly build
│   └── LICENSE-colorfigures# MIT license & attribution for Colorfigures
├── vr/
│   ├── index.html          # WebXR / 3D viewer entry page
│   ├── vr-app.js           # Viewer UI & WebXR session orchestration
│   ├── vr-scene.js         # Drone scene construction from ddModel VR payloads
│   ├── vr-style.js         # Ink-and-wash 3D materials, fat lines, cel shading
│   ├── self-test.html      # In-browser VR visual/scene self-test
│   ├── CONTRACT.md         # VR payload contract
│   ├── RUNBOOK.md          # VR testing & deployment notes
│   └── vendor/             # Vendored Three.js r170 & LineSegments2 (MIT)
└── tools/
    ├── svg-snapshot.js     # SVG regression gate vs. svg-baseline.json
    ├── svg-baseline.json   # Recorded SVG payload hashes
    ├── vr-payload-smoke.js # Pure-Node VR payload & poly-budget smoke test
    └── test-suite.js       # Comprehensive syntax, data, VR & flight-sim test suite
```

## Build & Test

Rebuild the three self-contained root HTML files after editing anything in `src/`:
```bash
npm run build        # runs: python3 build.py
npm run build:check  # runs: python3 build.py --check
```

Run the full verification suite:
```bash
npm test
```
Or run individual checks:
```bash
npm run test:svg     # SVG regression gate (tools/svg-snapshot.js --check)
npm run test:vr      # VR payload smoke test (tools/vr-payload-smoke.js)
npm run test:suite   # Syntax, data integrity, VR style & flight sim tests
```

## Attribution & License

- Isometric drawing and ink-and-wash engine based on **Colorfigures** by April Zhu (MIT License) — see `src/LICENSE-colorfigures`.
- 3D WebXR rendering uses vendored **Three.js r170** (`three.module.js`, `LineSegments2.js`, `LineSegmentsGeometry.js`, `LineMaterial.js`, MIT License) — see `vr/vendor/README.md`.
