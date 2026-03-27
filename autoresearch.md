# Autoresearch: Boids Simulation FPS Optimization

## Objective

Maximize frames per second for the boids flocking simulation
at BOID_DENSITY=0.55 (~11K boids) while preserving visual fidelity.

## Metrics

- **Primary**: fps (higher is better)
- **Secondary**: ms_per_frame, heap_mb, boid_count

## How to Run

```
./autoresearch.sh
```

## Files in Scope (agent MAY edit)

- `sim.js` -- simulation logic (spatial hash, boid update, density computation)

## Stable API Contract (agent MUST preserve these method signatures)

The following methods are called by `index.html` and `benchmark.js`.
Internal implementation can change freely, but these signatures are frozen:

- `createSimulation({ cols, rows, boidDensity, seed })` -- factory
- `sim.step(mouseX, mouseY, mouseAttract)` -- advance one frame
- `sim.getCount()` -- number of boids
- `sim.getX(i)`, `sim.getY(i)`, `sim.getVx(i)`, `sim.getVy(i)` -- boid data
- `sim.getDensityAt(gx, gy)` -- density value at grid cell
- `sim.forEachDensity(fn)` -- iterate non-zero density cells, fn(x, y, value)
- `sim.config.MAX_SPEED`, `sim.config.MIN_SPEED`, `sim.config.DENSITY_NORM`

## Off Limits (agent MUST NOT edit)

- `benchmark.js`, `correctness-check.js`, `autoresearch.sh`
- `index.html` (rendering layer)
- Flocking behavior parameters: PERCEPTION, SEP_W, ALI_W, COH_W, MAX_SPEED, MIN_SPEED
- BOID_DENSITY (must stay configurable, benchmark uses 2.2)
- EDGE_MARGIN, EDGE_FORCE (bounds safety)
- The module export pattern at the bottom of sim.js

## Constraints

- All correctness checks must pass (bounds, speed, movement)
- sim.js must work in both Node.js (require) and browser (script tag)
- No external dependencies
- Seeded PRNG must remain functional (same seed = same behavior)

## Optimization Ideas

1. Replace density Map with flat Float32Array grid
2. Replace SpatialHash Map with flat typed array grid
3. Structure-of-Arrays for boid data (parallel Float64Arrays instead of objects)
4. Eliminate Math.sqrt in neighbor distance checks (compare squared distances)
5. Pre-compute splat kernel offsets (avoid recomputing circle each frame)
6. Reuse arrays in SpatialHash.near() instead of allocating per call
7. Bitwise Math.floor (|0) in hot paths
8. Manhattan distance pre-filter before Euclidean check in neighbor search
9. Inline SpatialHash._k() to avoid function call overhead
10. Reduce SPLAT_RADIUS from 4 to 3 (fewer cells per boid, ~40% less density work)

## What's Been Tried

(updated by the agent as experiments run)
