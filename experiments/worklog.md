# Autoresearch Worklog: Boids FPS Optimization

**Session started:** 2026-03-27
**Target:** Maximize FPS for ~11K boids (192x108 grid, density=0.55)
**Constraint:** Correctness checks must pass, API must be preserved

## Data Summary
- ~11,396 boids (192 * 108 * 0.55)
- Spatial hash with PERCEPTION=7 cell size
- Density field computed with SPLAT_RADIUS=4 (9x9 grid per boid)
- Main hotspots: neighbor search, density computation, Math.sqrt calls

## Experiment Log

(entries appended below)

## Key Insights

(updated as experiments reveal patterns)

## Next Ideas

(updated after each experiment)
