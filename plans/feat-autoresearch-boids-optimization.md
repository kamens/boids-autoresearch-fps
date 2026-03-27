# Integrate Autoresearch for Autonomous Boids FPS Optimization

## Overview

Use [autoresearch-claude-code](https://github.com/drivelineresearch/autoresearch-claude-code) to autonomously optimize the boids simulation's FPS at high boid counts (~40K boids, `BOID_DENSITY=2.2`) while preserving visual fidelity. The primary goal is **learning how autoresearch works** by using it on a real, computationally intensive problem.

**What is autoresearch?** An autonomous experiment loop for AI coding agents. It edits code, runs a benchmark, and keeps improvements (git commit) or discards regressions (git revert) -- looping forever until interrupted. It originated as [pi-autoresearch](https://github.com/davebcn87/pi-autoresearch) for the `pi` agent, and the Claude Code port replaces the MCP server with pure SKILL.md instructions that Claude follows using its built-in tools.

## Problem Statement

The boids simulation runs at 60fps with ~400 boids but drops significantly at `BOID_DENSITY=2.2` (~40K boids). The bottlenecks at this scale:

| Bottleneck | Operations/frame | Why it's slow |
|---|---|---|
| Density field computation | ~3.2M `Map.set`/`get` + `Math.sqrt` | Map hashing overhead, per-boid radius-4 splat |
| Density field rendering | ~2.2M textmode.js draw calls | 7 API calls per cell (push/translate/colors/point/pop) |
| Neighbor search | ~900K distance calculations | `Map`-based spatial hash, array allocation per query |
| Boid+trail rendering | ~90K textmode.js draw calls | Two full passes, redundant heading/color computation |
| Object-per-boid layout | 40K class instances | Poor cache locality vs struct-of-arrays |

These are all optimizable without changing the visual output -- the flocking behavior, colors, density field, and trail effects can remain identical.

## Proposed Solution

### How It Will Work

```
 You (human)                    Autoresearch (Claude agent)
 ============                   ============================
 1. Set up project files
 2. Install plugin
 3. Run /autoresearch
 4. Watch it work          ---> 4a. Edit sim.js
                                4b. Run autoresearch.sh
                                    - correctness-check.js (pass/fail gate)
                                    - benchmark.js (measure fps)
                                4c. If fps improved: git commit (keep)
                                    If fps same/worse: git revert (discard)
                                4d. Update autoresearch.jsonl + dashboard
                                4e. Go to 4a (loop forever)
 5. Ctrl+C when satisfied
 6. Open index.html, verify visually
 7. Read experiment log to understand what worked
```

### Key Design Decisions

**Benchmark strategy: Node.js simulation-only (not headless browser)**
- Extract simulation logic into `sim.js`, benchmark `sim.step()` in Node.js
- This is fast (~seconds per benchmark run vs ~30s for Puppeteer), enabling hundreds of experiments
- Valid because the bottleneck is CPU-bound simulation math, not WebGL rendering
- Browser FPS is spot-checked manually as a periodic validation step

**Correctness strategy: Statistical invariants (not pixel-perfect matching)**
- Exact position matching is too strict (floating-point reordering from valid optimizations changes results)
- Statistical checks: boids in bounds, speeds in range, flocking behavior present, density field non-empty
- Seeded PRNG for deterministic runs within a single benchmark execution

**Scope restriction: `sim.js` only**
- The autoresearch agent can only edit `sim.js` (simulation logic)
- `benchmark.js`, `correctness-check.js`, `autoresearch.sh` are off-limits (prevents gaming the benchmark)
- `index.html` rendering code is off-limits (preserves visual output)

---

## Technical Approach

### Phase 1: Refactor for Benchmarkability

Separate the monolithic `index.html` into benchmarkable modules.

#### 1.1 Create `sim.js` -- Pure simulation module

Extract from `index.html` into a UMD module that works in both Node.js and browser:

```
sim.js contains:
  - Seeded PRNG (mulberry32, replacing Math.random)
  - SpatialHash class
  - Boid class (or typed array storage)
  - All simulation constants (PERCEPTION, MAX_SPEED, SEP_DIST, etc.)
  - Color helpers (hslToRgb, densityColor, densityFg -- pure math)
  - createSimulation(config) factory returning:
    - boids array/typed arrays
    - step(mouseX, mouseY, mouseAttract) -- mutates boids, returns density
    - config (read-only constants)
```

**The sim/render boundary:** Density field computation goes in `sim.js` (it is pure math and a major bottleneck). The rendering loop (textmode.js push/translate/point/pop calls) stays in `index.html`.

**UMD wrapper pattern:**
```javascript
(function(root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.BoidSim = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  // ... simulation code ...
  return { createSimulation };
});
```

**Files:** `sim.js` (new), `index.html` (modified to import sim.js)

#### 1.2 Create `benchmark.js` -- Node.js performance harness

```javascript
// Runs sim.step() for N frames, reports median ms/frame across multiple runs
// Outputs: METRIC fps=<number>
// Fixed config: cols=192, rows=108, boidDensity=2.2, seed=42
// Warmup: 100 frames (V8 JIT compilation)
// Measurement: 500 frames, 3 runs, take median
// Mouse: disabled (pass -1, -1)
```

**Files:** `benchmark.js` (new)

#### 1.3 Create `correctness-check.js` -- Behavioral validation

Invariants to check (after 500 simulation steps with seed 42):

| Check | Condition | Why |
|---|---|---|
| Bounds | All boids within `[-cols/2, cols/2]` x `[-rows/2, rows/2]` | Edge avoidance works |
| Speed range | Mean speed in `[MIN_SPEED, MAX_SPEED]` | Velocity clamping works |
| Movement | >95% of boids have speed > 0.01 | Boids aren't frozen |
| Flocking | >50% of boids have 3+ neighbors within PERCEPTION | Separation/alignment/cohesion produce clustering |
| Density field | Density map has >100 non-zero entries | Density computation runs |
| Determinism | Two runs with same seed produce identical final positions | No hidden randomness |

Outputs `PASS` or `FAIL` lines. Exits with code 1 on any failure.

**Files:** `correctness-check.js` (new)

#### 1.4 Create `autoresearch.sh` -- Benchmark script

```bash
#!/usr/bin/env bash
set -euo pipefail

# Fast syntax check (~instant)
node --check sim.js || { echo "METRIC fps=0"; exit 1; }

# Correctness gate (~2-3 seconds)
node correctness-check.js || { echo "METRIC fps=0"; exit 1; }

# Performance benchmark (~5-10 seconds)
node benchmark.js
```

Total time per iteration: ~10-15 seconds. Over 50 experiments, that is ~8-12 minutes.

**Files:** `autoresearch.sh` (new, chmod +x)

#### 1.5 Verify refactored simulation matches original

- Open `index.html` in browser, confirm visual output is identical
- Run `node benchmark.js` to establish baseline fps
- Run `node correctness-check.js` to confirm all checks pass
- Commit this refactored state as a clean baseline

**Commit:** "Refactor: extract simulation logic into sim.js for benchmarking"

---

### Phase 2: Install and Configure Autoresearch

#### 2.1 Clone autoresearch-claude-code

```bash
git clone https://github.com/drivelineresearch/autoresearch-claude-code.git \
  ~/autoresearch-claude-code
```

#### 2.2 Install as Claude Code plugin

Option A (recommended -- plugin directory):
```bash
claude --plugin-dir ~/autoresearch-claude-code
```

Option B (persistent -- add to settings.json):
```json
{
  "plugins": ["~/autoresearch-claude-code"]
}
```

#### 2.3 Create `autoresearch.md` -- Session document

This is the "brain" of the session. A fresh agent with no context can resume from this file alone.

```markdown
# Autoresearch: Boids Simulation FPS Optimization

## Objective
Maximize frames per second for the boids flocking simulation
at BOID_DENSITY=2.2 (~40K boids) while preserving visual fidelity.

## Metrics
- **Primary**: fps (higher is better)
- **Secondary**: ms_per_frame, heap_mb

## How to Run
./autoresearch.sh

## Files in Scope (agent MAY edit)
- sim.js -- simulation logic

## Off Limits (agent MUST NOT edit)
- benchmark.js, correctness-check.js, autoresearch.sh
- index.html (rendering layer)
- Flocking parameters: PERCEPTION, SEP_W, ALI_W, COH_W, MAX_SPEED
- BOID_DENSITY (must stay at 2.2)
- Color palette functions
- Visual character choices (shade blocks, trail dots, arrow character)

## Constraints
- All correctness checks must pass
- sim.js must work in both Node.js and browser
- No external dependencies

## Optimization Ideas (starting backlog)
1. Replace Map-based density field with flat Float32Array
2. Replace Map-based SpatialHash with flat typed array grid
3. Structure-of-Arrays (SoA) for boid data instead of class instances
4. Eliminate Math.sqrt in neighbor distance checks (compare squared distances)
5. Pre-compute splat kernel offsets (avoid recomputing circle each frame)
6. Reduce per-query array allocations in SpatialHash.near()
7. Bitwise Math.floor replacement (|0)
8. Manhattan distance pre-filter before Euclidean check
9. Cache density lookups across rendering passes
10. Merge separation/alignment/cohesion into single tighter loop

## What's Been Tried
(updated by the agent as experiments run)
```

---

### Phase 3: Run Autoresearch

#### 3.1 Create an autoresearch branch

```bash
git checkout -b autoresearch/fps-optimization-2026-03-27
```

#### 3.2 Start the loop

```
/autoresearch optimize boids simulation FPS
```

The agent will:
1. Read `autoresearch.md` to understand the objective and constraints
2. Run `./autoresearch.sh` to establish baseline
3. Pick an optimization idea, edit `sim.js`
4. Run `./autoresearch.sh` -- if fps improved, commit; if not, revert
5. Update `autoresearch.jsonl` and `autoresearch-dashboard.md`
6. Repeat

#### 3.3 Monitor progress

While it runs, you can:
- Read `autoresearch-dashboard.md` for a summary table of all experiments
- Read `experiments/worklog.md` for narrative descriptions of what was tried
- Read `autoresearch.jsonl` for raw data (each line is a JSON result)
- Watch git log for kept commits

#### 3.4 Steer if needed

Type a message during the loop to redirect the agent:
- "Try Web Workers next"
- "Focus on the density field, it's the biggest bottleneck"
- "Don't change the SpatialHash API surface"

The agent finishes its current experiment, then incorporates your feedback.

#### 3.5 Pause / Resume

- **Pause:** `/autoresearch off` (creates `.autoresearch-off` sentinel)
- **Resume:** `/autoresearch` (deletes sentinel, reads state from autoresearch.md + jsonl)

---

### Phase 4: Validate and Learn

#### 4.1 Visual validation

After autoresearch completes or is paused:
1. Open `index.html` in browser
2. Verify flocking behavior looks correct
3. Check that the FPS counter shows improvement
4. Confirm density field, trails, and colors look right

#### 4.2 Review what happened

```bash
# See all kept optimizations
git log --oneline autoresearch/fps-optimization-2026-03-27

# See the experiment history
cat autoresearch-dashboard.md

# See the narrative log
cat experiments/worklog.md

# See raw metrics
cat autoresearch.jsonl | jq .
```

#### 4.3 Understand the optimizations

For each kept commit, read the diff to understand what optimization was applied and why it helped. This is where the learning happens.

#### 4.4 Merge back

```bash
git checkout main
git merge autoresearch/fps-optimization-2026-03-27
```

---

## Acceptance Criteria

### Functional
- [ ] `sim.js` extracted and working in both Node.js and browser
- [ ] `benchmark.js` produces stable, repeatable fps measurements
- [ ] `correctness-check.js` validates all flocking invariants
- [ ] `autoresearch.sh` runs end-to-end and outputs valid METRIC lines
- [ ] autoresearch-claude-code plugin installed and `/autoresearch` command available
- [ ] At least 10 autoresearch experiments completed
- [ ] At least one optimization kept (fps improved)
- [ ] Visual output in browser remains recognizably similar to original

### Learning Goals
- [ ] User understands the autoresearch loop (edit -> benchmark -> keep/discard)
- [ ] User can read `autoresearch.jsonl` and `experiments/worklog.md` to understand what was tried
- [ ] User can explain which optimizations worked and why
- [ ] User can pause, resume, and steer the autoresearch loop

---

## Risk Analysis

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Node.js perf doesn't correlate with browser FPS | Medium | High | Periodic manual browser check; both use V8 for CPU-bound code |
| Correctness checks too loose (visual degradation) | Medium | Medium | Start strict, relax only if too many valid optimizations are rejected |
| Correctness checks too strict (no optimizations pass) | Medium | Low | Relaxable at any time; exact positions not required, only statistical invariants |
| Agent edits benchmark/correctness files | Low | High | Off-limits in autoresearch.md; use /freeze to restrict edits to sim.js |
| Agent gets stuck in local optimum | Medium | Low | Steer with user messages; restart with different seed ideas |
| Context window fills during long runs | Medium | Medium | autoresearch.md + jsonl provide full state for resume after context reset |

---

## File Summary

After all phases, the project will contain:

```
boids/
  index.html                  -- rendering layer (textmode.js, unchanged visual output)
  sim.js                      -- simulation logic (extracted, optimized by autoresearch)
  benchmark.js                -- Node.js performance harness
  correctness-check.js        -- behavioral validation
  autoresearch.sh             -- benchmark script for autoresearch
  autoresearch.md             -- session document (objective, constraints, history)
  autoresearch.jsonl           -- experiment log (auto-generated)
  autoresearch-dashboard.md   -- summary table (auto-generated)
  experiments/
    worklog.md                -- narrative experiment log (auto-generated)
  plans/
    this file
```

## References

- [autoresearch-claude-code](https://github.com/drivelineresearch/autoresearch-claude-code) -- Claude Code port
- [pi-autoresearch](https://github.com/davebcn87/pi-autoresearch) -- Original pi extension
- [textmode.js docs](https://code.textmode.art/docs/introduction) -- Rendering library
- [textmode.js GitHub](https://github.com/humanbydefinition/textmode.js)
