# ARES Rover Lab

**▶ [Play the simulation](https://azizulabedinazmi.dev/ares-rover-lab)** (also at [ares-rover-lab.vercel.app](https://ares-rover-lab.vercel.app)) · Built by **[Azizul Abedin Azmi](https://azizulabedinazmi.dev)**

A Mars rover simulator that runs in the browser. You pick a waypoint, the rover plans a route with slope-aware A*, and it drives the route on procedural terrain. Drop a rock in its path and it replans from wherever it is at that moment.

![Rock dropped on the active route, live A* replan, rover takes the detour](media/replan.gif)

*The rehearsal sequence, recorded from the production build at 2× speed. A rock lands 15 m ahead on the cyan route. A* replans from the rover's current position in about 1 ms, and the rover follows the detour.*

## What it does

| View | What you can do | What happens under the hood |
| :-- | :-- | :-- |
| Surface | Orbit, Chase, Cinema and Top cameras. Click the ground to set a waypoint or drop a rock. | Seeded heightfield with craters, mounds, wind ripples and terraced canyon walls. |
| Route | Watch the cyan route and its chevrons. Turn on **Compare** to see the other planner's route dashed. | 8-connected A* on a 160 × 160 cost grid (1.6 m cells) with an octile heuristic, then cost-checked path smoothing. |
| Rover Cam | Switch between **Detect**, **Segment** and **Depth**. | A second render pass from the mast camera, composited into the panel. |
| Terrain map | Click to set waypoints or drop rocks. Hover to read slope. | Hillshade with 2 m contours, hazard slopes in red, driven trace and sensor cone. |
| Mission control | Start, pause, reset. Choose Auto or Manual. Export the trace. | Position, heading, pitch and roll, speed, battery, power draw, progress and ETA. |

### Changes from the original build guide

- **Two planners you can compare.** Slope-weighted A* charges for slope, climbing and closeness to rocks. Distance-only A* charges only for distance. Both respect the same 24° slope limit and rock clearance. The comparison panel shows length, climb, maximum slope, estimated energy and nodes expanded for each.
- **Rocker-bogie suspension from contact points.** Each of the six wheels is placed on the ground. Body pitch and roll, and the rocker and bogie arm angles, are derived from those heights rather than animated.
- **Segmentation from the planner's own data.** The Segment view colours the ground from the A* cost grid: traversable, caution slope, hazard slope, rock clearance and rock. What you see is what the planner sees.
- **Detection boxes with occlusion.** Each rock's bounding box is projected into the navcam and checked against the heightfield along the line of sight, so rocks hidden behind a ridge get no box.
- **Energy model.** Battery drain depends on speed, climbing and turning, minus solar input. The same model produces the planner's energy estimate.
- **Mission trace export.** Download timestamped position, elevation, heading, speed, battery and status at 2 Hz, as CSV or JSON.
- **One-click Rehearse.** A 72-second walkthrough with a 3-second countdown. It calls the same functions as the buttons, so nothing is pre-recorded. Stop it with the button or Esc.
- **New site.** Generates a fresh procedural site. The seed goes in the URL (`?site=4217`) so a run can be shared and repeated.

> **Honest labelling.** Terrain, battery and sensors are simulated. The perception views are computed from scene geometry and the planner's cost map. No machine-learning model runs, and the Rover Cam says so on screen.

### The full run

![Full 72-second Rehearse run at 4× speed](media/demo.gif)

*The full 72-second Rehearse run at 4× speed. It plans, compares both planners, drives, cycles the three perception views, replans around a dropped rock and reaches the waypoint: 97 m driven, 1 replan, 89.7% battery left.*

## How it works

```
src/
  sim/        framework-free simulation (no React, no three.js)
    terrain.ts   seeded height(x, z) and slope(x, z): one source of truth for mesh, wheels and planner
    planner.ts   cost grid, A*, path smoothing, route stats
    rover.ts     wheel contact and rocker-bogie pose
    engine.ts    mission state machine, pure-pursuit controller, replanning, battery, trace
  scene/      React Three Fiber: terrain, rocks, rover, route ribbons, dust, cameras, navcam pass
  state/      zustand store, user actions, Rehearse script
  ui/         mission control panels
```

**When a rock appears.** The rock is stamped into the cost grid. Cells inside its radius plus the rover's half-width plus a margin are blocked, and a softer band around that adds cost. The engine checks whether the rock lies within clearance of the remaining route. If it does, A* runs again from the rover's current cell to the same waypoint, and the controller keeps following the new path. A waypoint inside a hazard, outside the site or with no safe route is reported in the log and on the map.

**Cost of a move.** In slope mode, entering a cell costs `step × (1 + 2.6·(slope/24°)² + 0.8·rockProximity) + 1.8·climb`. All multipliers are at least 1, so the octile heuristic stays admissible. Smoothing takes a straight shortcut only when its integrated cost is no worse than the A* sub-path it replaces.

**Driving.** A pure-pursuit controller follows the route. Lookahead grows with speed. The rover slows uphill and on tight curves, turns in place when badly misaligned, and stops for slopes above the limit or a rock directly ahead, including in manual mode.

## Controls

| Key | Action |
| :-- | :-- |
| Click ground or map | Set waypoint, or drop a rock with the Rock tool |
| Space | Start, pause or resume |
| W A S D / arrows | Manual drive (arrows switch to Manual) |
| R | Toggle the Waypoint and Rock tools |
| C | Compare planners |
| V | Cycle Detect, Segment and Depth |
| 1 – 4 | Orbit, Chase, Cinema, Top |
| Esc | Stop rehearsal |

On phones, the Cam, Map and Log panels open from tabs, and manual mode shows a touch drive pad.

## Run it

Requires Node.js 22.12 or newer and a WebGL 2 browser with hardware acceleration.

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # 9 planner and mission tests (Vitest)
npm run build      # type-check, then a minified production build in dist/
npm run preview
```

The tests cover:

- a straight route on open ground
- a detour that keeps clearance
- a blocked waypoint and an unreachable waypoint
- the slope planner avoiding a ridge that distance-only crosses
- never crossing the hard slope limit
- a full drive to a waypoint
- a mid-drive rock that forces a replan the rover never touches
- refusing a rock dropped on the rover

## Deploy

The production build is static. On Vercel, import the private repository and use the Vite preset, `npm run build` as the build command and `dist` as the output directory. The build ships minified bundles without source maps.

## Author

Designed and built by **Azizul Abedin Azmi**: [azizulabedinazmi.dev](https://azizulabedinazmi.dev) · [GitHub](https://github.com/azizulabedinazmi)

## License

Copyright © 2026 Azizul Abedin Azmi. All rights reserved. See [LICENSE](LICENSE). The public demo is for viewing and interacting only; no licence to the code is granted.
