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
var SPLAT_RADIUS = 4;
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
var splatOffsets = [];
var splatFalloffs = [];
for (var dy = -SPLAT_RADIUS; dy <= SPLAT_RADIUS; dy++) {
    for (var dx = -SPLAT_RADIUS; dx <= SPLAT_RADIUS; dx++) {
        var dd = Math.sqrt(dx * dx + dy * dy);
        if (dd <= SPLAT_RADIUS) {
            var falloff = 1 - dd / SPLAT_RADIUS;
            splatOffsets.push(dx, dy);
            splatFalloffs.push(falloff * falloff);
        }
    }
}
var splatLen = splatFalloffs.length;

// ─── Spatial hash (flat arrays) ───────────────────────────
function SpatialHash(cellSize, maxBoids) {
    this.cs = cellSize;
    this.m = new Map();
    // Reusable result buffer
    this._buf = new Int32Array(maxBoids);
}
SpatialHash.prototype.clear = function() { this.m.clear(); };
SpatialHash.prototype.add = function(x, y, i) {
    var k = ((x / this.cs | 0) - (x < 0 ? 1 : 0) + 5000) * 10000
          + ((y / this.cs | 0) - (y < 0 ? 1 : 0) + 5000);
    var c = this.m.get(k);
    if (!c) { c = []; this.m.set(k, c); }
    c.push(i);
};
SpatialHash.prototype.near = function(x, y, r, buf) {
    var n = 0;
    var cr = Math.ceil(r / this.cs);
    var cx = Math.floor(x / this.cs);
    var cy = Math.floor(y / this.cs);
    for (var dy = -cr; dy <= cr; dy++) {
        for (var dx = -cr; dx <= cr; dx++) {
            var c = this.m.get((cx + dx + 5000) * 10000 + (cy + dy + 5000));
            if (c) {
                for (var j = 0; j < c.length; j++) buf[n++] = c[j];
            }
        }
    }
    return n;
};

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

    var hash = new SpatialHash(PERCEPTION, N);
    var nearBuf = new Int32Array(N);

    // Flat density grid
    var dCols = cols + SPLAT_RADIUS * 2 + 2;
    var dRows = rows + SPLAT_RADIUS * 2 + 2;
    var dOffX = Math.floor(hc) + SPLAT_RADIUS + 1;
    var dOffY = Math.floor(hr) + SPLAT_RADIUS + 1;
    var densityGrid = new Float32Array(dCols * dRows);
    var dirtyCells = new Int32Array(dCols * dRows);
    var dirtyCount = 0;

    function step(mouseX, mouseY, mouseAttract) {
        // Rebuild spatial hash
        hash.clear();
        for (var i = 0; i < N; i++) {
            hash.add(bx[i], by[i], i);
        }

        // Update boids
        for (var i = 0; i < N; i++) {
            var px = bx[i], py = by[i];
            var vxi = bvx[i], vyi = bvy[i];

            var sx = 0, sy = 0, sc = 0;
            var axx = 0, ayy = 0, ac = 0;
            var cxx = 0, cyy = 0, cc = 0;

            var nCount = hash.near(px, py, PERCEPTION, nearBuf);

            for (var j = 0; j < nCount; j++) {
                var ni = nearBuf[j];
                if (ni === i) continue;
                var dx = px - bx[ni];
                var dy = py - by[ni];
                var distSq = dx * dx + dy * dy;
                if (distSq <= 0 || distSq >= PERCEPTION_SQ) continue;

                axx += bvx[ni]; ayy += bvy[ni]; ac++;
                cxx += bx[ni];  cyy += by[ni];  cc++;
                if (distSq < SEP_DIST_SQ) {
                    var dist = Math.sqrt(distSq);
                    sx += dx / dist;
                    sy += dy / dist;
                    sc++;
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
                var idx = baseIdx + splatOffsets[s * 2] * dRows + splatOffsets[s * 2 + 1];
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
