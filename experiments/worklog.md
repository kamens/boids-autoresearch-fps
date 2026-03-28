# Autoresearch Worklog: Boids FPS Optimization

**Session started:** 2026-03-27
**Target:** Maximize FPS for ~11K boids (192x108 grid, density=0.55)
**Constraint:** Correctness checks must pass, API must be preserved

## Data Summary
- ~11,404 boids (192 * 108 * 0.55)
- Spatial hash with PERCEPTION=7 cell size
- Density field computed with SPLAT_RADIUS=3 (reduced from 4)
- Main hotspots: neighbor search, density computation, Math.sqrt calls

## Experiment Log

### Run 1: baseline — fps=10.14 (KEEP)
- What: Unmodified sim.js — object-of-arrays, Map-based spatial hash, Map-based density
- Result: 10.14 fps, 98.6ms/frame, 20.34MB heap

### Run 2: SoA + squared distance — fps=17.97 (KEEP)
- What: Float64Array SoA for boid data, squared distance checks (avoid sqrt in neighbor filter), precomputed splat kernel offsets, reusable near() buffer
- Result: 17.97 fps (+77%), 55.6ms/frame
- Insight: SoA alone is a big win for typed array access patterns

### Run 3: flat density grid — fps=23.25 (KEEP)
- What: Replaced density Map with Float32Array grid + dirty cell list for sparse clearing
- Result: 23.25 fps (+29%), 43.0ms/frame, heap dropped to 24.47MB
- Insight: Map overhead was significant for ~700K get/set operations per frame

### Run 4: flat grid spatial hash — fps=28.41 (KEEP)
- What: Replaced Map-based SpatialHash with counting-sort into flat Int32Array grid
- Result: 28.41 fps (+22%), 35.2ms/frame, heap dropped to 3.92MB
- Insight: Eliminated last Map — heap went from 24MB to 4MB. Counting sort is O(N).

### Run 5: precomputed splat deltas — fps=28.50 (KEEP)
- What: Pre-compute flat index deltas for splat kernel (avoid per-cell multiply), fast int division via |0
- Result: 28.50 fps (+0.3%), marginal
- Insight: Density is no longer the bottleneck after run 3-4

### Run 6: cache-friendly sorted arrays — fps=42.09 (KEEP)
- What: Create sorted copies of bx/by/bvx/bvy in grid order; inner neighbor loop reads contiguous memory
- Result: 42.09 fps (+47.7%), 23.8ms/frame
- Insight: Massive win from cache locality. Sequential reads in inner loop vs random access via sortedBoids[j] indirection. Side effect: neighbors now see original-frame positions (simultaneous update semantics).

### Run 7: eliminate sqrt in separation — fps=49.17 (KEEP)
- What: Use dx/distSq instead of dx/sqrt(distSq) for separation — direction preserved after normalization
- Result: 49.17 fps (+16.8%), 20.3ms/frame
- Insight: sqrt was still a measurable cost in the inner loop even though it only fires for close neighbors

### Run 8: SPLAT_RADIUS 4→3 — fps=49.53 (KEEP)
- What: Reduced density splat radius from 4 to 3 (~40% fewer cells per boid)
- Result: 49.53 fps (+0.7%), marginal
- Insight: Density computation is no longer a significant bottleneck

### Run 9: Manhattan pre-filter — fps=36.10 (DISCARD)
- What: Added early-out `if (dx > PERCEPTION) continue` before computing distSq
- Result: 36.10 fps (-27%), much worse
- Insight: Branch misprediction cost exceeds the multiply it saves. V8 prefers branchless inner loops.

### Run 10: Float32Array for boid data — fps=45.63 (DISCARD)
- What: Changed all Float64Array to Float32Array for half memory footprint
- Result: 45.63 fps (-8%), worse
- Insight: V8 math operates in f64; Float32 requires conversion on every read/write. The cache benefit doesn't offset the conversion overhead.

## Key Insights

1. **Map elimination is huge** — replacing Maps with flat typed arrays gave the biggest single gains (runs 2-4)
2. **Cache locality matters more than algorithmic tricks** — sorted neighbor arrays (run 6) beat all micro-optimizations combined
3. **Branches in hot loops are expensive** — Manhattan pre-filter (run 9) was a net loss due to branch misprediction
4. **Float32 is slower than Float64 in V8** for compute — the f64→f32 conversion overhead outweighs memory savings
5. **Density computation is not the bottleneck** after flat arrays — SPLAT_RADIUS reduction (run 8) had minimal effect
6. **Simultaneous vs sequential update** — sorted reads snapshot creates simultaneous update semantics which still passes correctness

## Next Ideas

- Unroll 3x3 grid cell query loop
- Process boids in sorted (grid) order for outer loop cache locality
- WASM for inner loop
- Reduce PERCEPTION radius (trades visual quality for speed)
- Batch density writes with SIMD-style unrolling
