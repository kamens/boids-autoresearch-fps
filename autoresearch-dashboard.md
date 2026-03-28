# Autoresearch Dashboard: boids-fps

**Runs:** 10 | **Kept:** 8 | **Discarded:** 2 | **Crashed:** 0
**Baseline:** fps: 10.14fps (#1)
**Best:** fps: 49.53fps (#8, +388.6%)

| # | commit | fps | ms_per_frame | heap_mb | status | description |
|---|--------|-----|-------------|---------|--------|-------------|
| 1 | cb56929 | 10.14 | 98.588ms | 20.34MB | keep | baseline |
| 2 | cce227c | 17.97 (+77.2%) | 55.639ms (-43.6%) | 30.77MB | keep | SoA layout + squared distance + precomputed splat kernel |
| 3 | 0df7c34 | 23.25 (+129.3%) | 43.019ms (-56.4%) | 24.47MB | keep | Replace density Map with flat Float32Array + dirty list |
| 4 | a1cd123 | 28.41 (+180.2%) | 35.198ms (-64.3%) | 3.92MB | keep | Replace Map-based spatial hash with counting-sort flat grid |
| 5 | 91c69ea | 28.50 (+181.1%) | 35.092ms (-64.4%) | 3.44MB | keep | Precompute splat index deltas + fast integer division |
| 6 | 60c92f3 | 42.09 (+315.1%) | 23.760ms (-75.9%) | 3.58MB | keep | Cache-friendly sorted arrays for neighbor reads |
| 7 | 0dada76 | 49.17 (+385.0%) | 20.337ms (-79.4%) | 3.49MB | keep | Eliminate Math.sqrt in separation force |
| 8 | d49e472 | 49.53 (+388.6%) | 20.189ms (-79.5%) | 3.50MB | keep | Reduce SPLAT_RADIUS from 4 to 3 |
| 9 | d49e472 | 36.10 (+256.0%) | 27.703ms (-71.9%) | 4.08MB | discard | Manhattan pre-filter — branches worse than multiply |
| 10 | d49e472 | 45.63 (+350.1%) | 21.916ms (-77.8%) | 3.52MB | discard | Float32Array — slower due to f64 conversion overhead |
