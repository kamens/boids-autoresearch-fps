# boids autoresearch fps experiment

Toy experiment for optimizing boids simulation performance with autoresearch loop in Claude Code.

## boids

Textmode flocking simulation — 8K+ boids rendered as colored ASCII art in the browser using [textmode.js](https://textmode.art).

**[Open `index.html` to run it.](index.html)** Click to toggle attract/repel.

![boids](https://img.shields.io/badge/boids-~8300-teal) ![fps](https://img.shields.io/badge/fps-50+-green)

## What is this?

A boids flocking simulation (separation, alignment, cohesion) with a density heatmap rendered as Unicode block characters. Each boid is a colored arrow that follows its neighbors.

The simulation was optimized from **10 FPS to 50+ FPS** through an autonomous experiment loop ([Claude Code autoresearch](https://claude.com/claude-code)) that ran 10 experiments, keeping what improved performance and discarding what didn't.

## Key optimizations

| Change | FPS | Improvement |
|--------|-----|-------------|
| Baseline (objects + Maps) | 10.1 | — |
| Structure-of-Arrays (Float64Array) | 18.0 | +77% |
| Flat density grid (Float32Array) | 23.3 | +29% |
| Counting-sort spatial hash | 28.4 | +22% |
| Cache-friendly sorted neighbor arrays | 42.1 | +48% |
| Eliminate sqrt in separation force | 49.2 | +17% |

Dead ends: Manhattan distance pre-filter (branches slower than multiplies), Float32Array for positions (V8 f64→f32 conversion overhead).

## Files

- `index.html` — renderer (textmode.js canvas, color mapping, FPS counter)
- `sim.js` — simulation engine (flocking + density field)
- `benchmark.js` — headless performance benchmark (`node benchmark.js`)
- `correctness-check.js` — validates bounds, speed, movement, and flocking alignment
