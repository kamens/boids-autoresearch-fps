(function() {
'use strict';

// ─── Seeded PRNG (mulberry32) ───────────────────────────
function mulberry32(a) {
    return function() {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// ─── Simulation constants ───────────────────────────────
var PERCEPTION   = 7;
var SEP_DIST     = 2.5;
var MAX_SPEED    = 0.25;
var MIN_SPEED    = 0.06;
var MAX_FORCE    = 0.045;
var EDGE_MARGIN  = 12;
var EDGE_FORCE   = 0.7;
var SPLAT_RADIUS = 3;
var DENSITY_NORM = 3.0;
var SEP_W   = 1.8;
var ALI_W   = 1.0;
var COH_W   = 1.0;
var MOUSE_R = 18;
var MOUSE_W = 0.08;

var PERCEPTION_SQ = PERCEPTION * PERCEPTION;
var SEP_DIST_SQ   = SEP_DIST * SEP_DIST;
var MOUSE_R_SQ    = MOUSE_R * MOUSE_R;

// ─── Pre-compute splat kernel ─────────────────────────────
// Offsets stored as (dx, dy) pairs; deltas computed per-sim since they depend on dRows
var _splatDx = [];
var _splatDy = [];
var _splatFalloffs = [];
for (var dy = -SPLAT_RADIUS; dy <= SPLAT_RADIUS; dy++) {
    for (var dx = -SPLAT_RADIUS; dx <= SPLAT_RADIUS; dx++) {
        var dd = Math.sqrt(dx * dx + dy * dy);
        if (dd <= SPLAT_RADIUS) {
            _splatDx.push(dx);
            _splatDy.push(dy);
            _splatFalloffs.push((1 - dd / SPLAT_RADIUS) * (1 - dd / SPLAT_RADIUS));
        }
    }
}
var splatLen = _splatFalloffs.length;

// ─── Flat grid spatial hash ───────────────────────────────
// Uses counting sort: count per cell → prefix sum → scatter boids into flat array.
// near() reads contiguous slices — no Map, no allocation.

// ─── Factory ────────────────────────────────────────────
function createSimulation(config) {
    var cols = config.cols;
    var rows = config.rows;
    var boidDensity = config.boidDensity;
    var hc = cols / 2;
    var hr = rows / 2;
    var seed = config.seed != null ? config.seed : (Math.random() * 0xFFFFFFFF | 0);
    var rng = mulberry32(seed);

    var N = Math.floor(cols * rows * boidDensity);

    // Structure of Arrays
    var bx = new Float64Array(N);
    var by = new Float64Array(N);
    var bvx = new Float64Array(N);
    var bvy = new Float64Array(N);

    for (var i = 0; i < N; i++) {
        bx[i] = (rng() - 0.5) * cols * 0.8;
        by[i] = (rng() - 0.5) * rows * 0.8;
        var a = rng() * Math.PI * 2;
        bvx[i] = Math.cos(a) * MAX_SPEED * 0.6;
        bvy[i] = Math.sin(a) * MAX_SPEED * 0.6;
    }

    // Flat grid spatial hash
    var gCols = Math.ceil(cols / PERCEPTION) + 2;
    var gRows = Math.ceil(rows / PERCEPTION) + 2;
    var gOffX = Math.ceil(hc / PERCEPTION) + 1;
    var gOffY = Math.ceil(hr / PERCEPTION) + 1;
    var gTotal = gCols * gRows;
    var cellCount = new Int32Array(gTotal + 1); // +1 for prefix sum
    var cellStart = new Int32Array(gTotal + 1);
    var sortedBoids = new Int32Array(N);
    var boidCell = new Int32Array(N);
    // Sorted copies for cache-friendly neighbor reads
    var sbx = new Float64Array(N);
    var sby = new Float64Array(N);
    var sbvx = new Float64Array(N);
    var sbvy = new Float64Array(N);

    // Flat density grid
    var dCols = cols + SPLAT_RADIUS * 2 + 2;
    var dRows = rows + SPLAT_RADIUS * 2 + 2;
    var dOffX = Math.floor(hc) + SPLAT_RADIUS + 1;
    var dOffY = Math.floor(hr) + SPLAT_RADIUS + 1;
    var densityGrid = new Float32Array(dCols * dRows);
    var dirtyCells = new Int32Array(dCols * dRows);
    var dirtyCount = 0;

    // Pre-compute splat index deltas for this grid stride
    var splatDeltas = new Int32Array(splatLen);
    var splatFalloffs = new Float32Array(splatLen);
    for (var s = 0; s < splatLen; s++) {
        splatDeltas[s] = _splatDx[s] * dRows + _splatDy[s];
        splatFalloffs[s] = _splatFalloffs[s];
    }

    function step(mouseX, mouseY, mouseAttract) {
        // Rebuild spatial hash via counting sort
        // 1. Count boids per cell
        for (var g = 0; g < gTotal; g++) cellCount[g] = 0;
        var invPerc = 1 / PERCEPTION;
        for (var i = 0; i < N; i++) {
            var cx = ((bx[i] * invPerc | 0) - (bx[i] < 0 ? 1 : 0) + gOffX);
            var cy = ((by[i] * invPerc | 0) - (by[i] < 0 ? 1 : 0) + gOffY);
            var ci = cx * gRows + cy;
            boidCell[i] = ci;
            cellCount[ci]++;
        }
        // 2. Prefix sum
        cellStart[0] = 0;
        for (var g = 0; g < gTotal; g++) {
            cellStart[g + 1] = cellStart[g] + cellCount[g];
        }
        // 3. Scatter
        for (var g = 0; g < gTotal; g++) cellCount[g] = 0;
        for (var i = 0; i < N; i++) {
            var ci = boidCell[i];
            sortedBoids[cellStart[ci] + cellCount[ci]] = i;
            cellCount[ci]++;
        }

        // Fill sorted copies for cache-friendly neighbor reads
        for (var si = 0; si < N; si++) {
            var oi = sortedBoids[si];
            sbx[si] = bx[oi];
            sby[si] = by[oi];
            sbvx[si] = bvx[oi];
            sbvy[si] = bvy[oi];
        }

        // Update boids
        for (var i = 0; i < N; i++) {
            var px = bx[i], py = by[i];
            var vxi = bvx[i], vyi = bvy[i];

            var sx = 0, sy = 0, sc = 0;
            var axx = 0, ayy = 0, ac = 0;
            var cxx = 0, cyy = 0, cc = 0;

            // Query neighbors from grid
            var qcx = (px * invPerc | 0) - (px < 0 ? 1 : 0) + gOffX;
            var qcy = (py * invPerc | 0) - (py < 0 ? 1 : 0) + gOffY;
            for (var gdy = -1; gdy <= 1; gdy++) {
                for (var gdx = -1; gdx <= 1; gdx++) {
                    var gi = (qcx + gdx) * gRows + (qcy + gdy);
                    var start = cellStart[gi];
                    var end = cellStart[gi] + cellCount[gi];
                    for (var j = start; j < end; j++) {
                        if (sortedBoids[j] === i) continue;
                        var dx = px - sbx[j];
                        var dy = py - sby[j];
                        var distSq = dx * dx + dy * dy;
                        if (distSq <= 0 || distSq >= PERCEPTION_SQ) continue;

                        axx += sbvx[j]; ayy += sbvy[j]; ac++;
                        cxx += sbx[j];  cyy += sby[j];  cc++;
                        if (distSq < SEP_DIST_SQ) {
                            // Use 1/distSq weighting — direction preserved after normalization
                            sx += dx / distSq;
                            sy += dy / distSq;
                            sc++;
                        }
                    }
                }
            }

            var fx = 0, fy = 0;

            if (sc > 0) {
                var m = Math.sqrt(sx * sx + sy * sy) || 1;
                fx += (sx / m * MAX_SPEED - vxi) * SEP_W;
                fy += (sy / m * MAX_SPEED - vyi) * SEP_W;
            }
            if (ac > 0) {
                axx /= ac; ayy /= ac;
                var m = Math.sqrt(axx * axx + ayy * ayy) || 1;
                fx += (axx / m * MAX_SPEED - vxi) * ALI_W;
                fy += (ayy / m * MAX_SPEED - vyi) * ALI_W;
            }
            if (cc > 0) {
                var dx = cxx / cc - px;
                var dy = cyy / cc - py;
                var m = Math.sqrt(dx * dx + dy * dy) || 1;
                fx += (dx / m * MAX_SPEED - vxi) * COH_W;
                fy += (dy / m * MAX_SPEED - vyi) * COH_W;
            }

            // Clamp flocking force
            var fmag = fx * fx + fy * fy;
            if (fmag > MAX_FORCE * MAX_FORCE) {
                var fmagSqrt = Math.sqrt(fmag);
                fx = fx / fmagSqrt * MAX_FORCE;
                fy = fy / fmagSqrt * MAX_FORCE;
            }
            vxi += fx;
            vyi += fy;

            // Edge avoidance
            var el = px + hc, er = hc - px;
            var et = py + hr, eb = hr - py;
            if (el < EDGE_MARGIN) vxi += (1 - el / EDGE_MARGIN) * EDGE_FORCE;
            if (er < EDGE_MARGIN) vxi -= (1 - er / EDGE_MARGIN) * EDGE_FORCE;
            if (et < EDGE_MARGIN) vyi += (1 - et / EDGE_MARGIN) * EDGE_FORCE;
            if (eb < EDGE_MARGIN) vyi -= (1 - eb / EDGE_MARGIN) * EDGE_FORCE;

            // Mouse interaction
            if (mouseX !== -1) {
                var dx = mouseX - px, dy = mouseY - py;
                var dSq = dx * dx + dy * dy;
                if (dSq > 0 && dSq < MOUSE_R_SQ) {
                    var d = Math.sqrt(dSq);
                    var s = (1 - d / MOUSE_R) * MOUSE_W;
                    var dirX = dx / d, dirY = dy / d;
                    if (mouseAttract) { vxi += dirX * s; vyi += dirY * s; }
                    else               { vxi -= dirX * s; vyi -= dirY * s; }
                }
            }

            // Clamp speed
            var speedSq = vxi * vxi + vyi * vyi;
            if (speedSq > MAX_SPEED * MAX_SPEED) {
                var speed = Math.sqrt(speedSq);
                vxi = vxi / speed * MAX_SPEED;
                vyi = vyi / speed * MAX_SPEED;
            } else if (speedSq < MIN_SPEED * MIN_SPEED && speedSq > 0) {
                var speed = Math.sqrt(speedSq);
                vxi = vxi / speed * MIN_SPEED;
                vyi = vyi / speed * MIN_SPEED;
            }

            // Write back velocity
            bvx[i] = vxi;
            bvy[i] = vyi;

            // Integrate
            px += vxi;
            py += vyi;

            // Hard clamp
            if (px < -hc + 1) px = -hc + 1;
            if (px > hc - 1) px = hc - 1;
            if (py < -hr + 1) py = -hr + 1;
            if (py > hr - 1) py = hr - 1;

            bx[i] = px;
            by[i] = py;
        }

        // Clear density from previous frame (only dirty cells)
        for (var d = 0; d < dirtyCount; d++) {
            densityGrid[dirtyCells[d]] = 0;
        }
        dirtyCount = 0;

        // Compute density field
        for (var i = 0; i < N; i++) {
            var gx = Math.round(bx[i]);
            var gy = Math.round(by[i]);
            var baseIdx = (gx + dOffX) * dRows + (gy + dOffY);
            for (var s = 0; s < splatLen; s++) {
                var idx = baseIdx + splatDeltas[s];
                if (densityGrid[idx] === 0) {
                    dirtyCells[dirtyCount++] = idx;
                }
                densityGrid[idx] += splatFalloffs[s];
            }
        }
    }

    // ─── Stable API (render code uses these) ────────────
    function getCount() { return N; }
    function getX(i) { return bx[i]; }
    function getY(i) { return by[i]; }
    function getVx(i) { return bvx[i]; }
    function getVy(i) { return bvy[i]; }

    function getDensityAt(gx, gy) {
        var idx = (gx + dOffX) * dRows + (gy + dOffY);
        if (idx < 0 || idx >= densityGrid.length) return 0;
        return densityGrid[idx];
    }

    function forEachDensity(fn) {
        for (var d = 0; d < dirtyCount; d++) {
            var idx = dirtyCells[d];
            var val = densityGrid[idx];
            if (val <= 0) continue;
            var x = (idx / dRows | 0) - dOffX;
            var y = idx % dRows - dOffY;
            if (x >= -hc && x < hc && y >= -hr && y < hr) {
                fn(x, y, val);
            }
        }
    }

    return {
        getCount: getCount,
        getX: getX, getY: getY,
        getVx: getVx, getVy: getVy,
        step: step,
        getDensityAt: getDensityAt,
        forEachDensity: forEachDensity,
        config: {
            MAX_SPEED: MAX_SPEED,
            MIN_SPEED: MIN_SPEED,
            DENSITY_NORM: DENSITY_NORM,
            SPLAT_RADIUS: SPLAT_RADIUS
        }
    };
}

// ─── Export ──────────────────────────────────────────────
if (typeof module !== 'undefined') module.exports = { createSimulation: createSimulation };
else globalThis.BoidSim = { createSimulation: createSimulation };

})();
