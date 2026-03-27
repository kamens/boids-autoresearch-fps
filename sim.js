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

// ─── Spatial hash ───────────────────────────────────────
function SpatialHash(cellSize) {
    this.cs = cellSize;
    this.m = new Map();
}
SpatialHash.prototype.clear = function() { this.m.clear(); };
SpatialHash.prototype._k = function(x, y) {
    return (Math.floor(x / this.cs) + 5000) * 10000
         + (Math.floor(y / this.cs) + 5000);
};
SpatialHash.prototype.add = function(x, y, i) {
    var k = this._k(x, y);
    var c = this.m.get(k);
    if (!c) { c = []; this.m.set(k, c); }
    c.push(i);
};
SpatialHash.prototype.near = function(x, y, r) {
    var out = [];
    var cr = Math.ceil(r / this.cs);
    var cx = Math.floor(x / this.cs);
    var cy = Math.floor(y / this.cs);
    for (var dy = -cr; dy <= cr; dy++) {
        for (var dx = -cr; dx <= cr; dx++) {
            var c = this.m.get((cx + dx + 5000) * 10000 + (cy + dy + 5000));
            if (c) for (var i = 0; i < c.length; i++) out.push(c[i]);
        }
    }
    return out;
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
    var boids = [];
    for (var i = 0; i < N; i++) {
        var bx = (rng() - 0.5) * cols * 0.8;
        var by = (rng() - 0.5) * rows * 0.8;
        var a = rng() * Math.PI * 2;
        boids.push({
            x: bx, y: by,
            vx: Math.cos(a) * MAX_SPEED * 0.6,
            vy: Math.sin(a) * MAX_SPEED * 0.6
        });
    }

    var hash = new SpatialHash(PERCEPTION);
    var density = new Map();

    function step(mouseX, mouseY, mouseAttract) {
        // Rebuild spatial hash
        hash.clear();
        for (var i = 0; i < N; i++) {
            hash.add(boids[i].x, boids[i].y, i);
        }

        // Update boids
        for (var i = 0; i < N; i++) {
            var b = boids[i];

            var sx = 0, sy = 0, sc = 0;
            var ax = 0, ay = 0, ac = 0;
            var cx = 0, cy = 0, cc = 0;

            var neighbors = hash.near(b.x, b.y, PERCEPTION);

            for (var j = 0; j < neighbors.length; j++) {
                var ni = neighbors[j];
                if (ni === i) continue;
                var o = boids[ni];
                var dx = b.x - o.x;
                var dy = b.y - o.y;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= 0 || dist >= PERCEPTION) continue;

                ax += o.vx; ay += o.vy; ac++;
                cx += o.x;  cy += o.y;  cc++;
                if (dist < SEP_DIST) {
                    sx += dx / dist;
                    sy += dy / dist;
                    sc++;
                }
            }

            var fx = 0, fy = 0;

            if (sc > 0) {
                var m = Math.sqrt(sx * sx + sy * sy) || 1;
                fx += (sx / m * MAX_SPEED - b.vx) * SEP_W;
                fy += (sy / m * MAX_SPEED - b.vy) * SEP_W;
            }
            if (ac > 0) {
                ax /= ac; ay /= ac;
                var m = Math.sqrt(ax * ax + ay * ay) || 1;
                fx += (ax / m * MAX_SPEED - b.vx) * ALI_W;
                fy += (ay / m * MAX_SPEED - b.vy) * ALI_W;
            }
            if (cc > 0) {
                var dx = cx / cc - b.x;
                var dy = cy / cc - b.y;
                var m = Math.sqrt(dx * dx + dy * dy) || 1;
                fx += (dx / m * MAX_SPEED - b.vx) * COH_W;
                fy += (dy / m * MAX_SPEED - b.vy) * COH_W;
            }

            // Clamp flocking force
            var fmag = Math.sqrt(fx * fx + fy * fy);
            if (fmag > MAX_FORCE) {
                fx = fx / fmag * MAX_FORCE;
                fy = fy / fmag * MAX_FORCE;
            }
            b.vx += fx;
            b.vy += fy;

            // Edge avoidance
            var el = b.x + hc, er = hc - b.x;
            var et = b.y + hr, eb = hr - b.y;
            if (el < EDGE_MARGIN) b.vx += (1 - el / EDGE_MARGIN) * EDGE_FORCE;
            if (er < EDGE_MARGIN) b.vx -= (1 - er / EDGE_MARGIN) * EDGE_FORCE;
            if (et < EDGE_MARGIN) b.vy += (1 - et / EDGE_MARGIN) * EDGE_FORCE;
            if (eb < EDGE_MARGIN) b.vy -= (1 - eb / EDGE_MARGIN) * EDGE_FORCE;

            // Mouse interaction
            if (mouseX !== -1) {
                var dx = mouseX - b.x, dy = mouseY - b.y;
                var d = Math.sqrt(dx * dx + dy * dy);
                if (d > 0 && d < MOUSE_R) {
                    var s = (1 - d / MOUSE_R) * MOUSE_W;
                    var dirX = dx / d, dirY = dy / d;
                    if (mouseAttract) { b.vx += dirX * s; b.vy += dirY * s; }
                    else               { b.vx -= dirX * s; b.vy -= dirY * s; }
                }
            }

            // Clamp speed
            var speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
            if (speed > MAX_SPEED) {
                b.vx = b.vx / speed * MAX_SPEED;
                b.vy = b.vy / speed * MAX_SPEED;
            } else if (speed < MIN_SPEED && speed > 0) {
                b.vx = b.vx / speed * MIN_SPEED;
                b.vy = b.vy / speed * MIN_SPEED;
            }

            // Integrate
            b.x += b.vx;
            b.y += b.vy;

            // Hard clamp
            if (b.x < -hc + 1) b.x = -hc + 1;
            if (b.x > hc - 1) b.x = hc - 1;
            if (b.y < -hr + 1) b.y = -hr + 1;
            if (b.y > hr - 1) b.y = hr - 1;
        }

        // Compute density field
        density = new Map();
        for (var i = 0; i < N; i++) {
            var gx = Math.round(boids[i].x);
            var gy = Math.round(boids[i].y);
            for (var dy = -SPLAT_RADIUS; dy <= SPLAT_RADIUS; dy++) {
                for (var dx = -SPLAT_RADIUS; dx <= SPLAT_RADIUS; dx++) {
                    var dd = Math.sqrt(dx * dx + dy * dy);
                    if (dd > SPLAT_RADIUS) continue;
                    var falloff = 1 - dd / SPLAT_RADIUS;
                    var k = (gx + dx + 5000) * 10000 + (gy + dy + 5000);
                    density.set(k, (density.get(k) || 0) + falloff * falloff);
                }
            }
        }
    }

    // ─── Stable API (render code uses these) ────────────
    function getCount() { return N; }
    function getX(i) { return boids[i].x; }
    function getY(i) { return boids[i].y; }
    function getVx(i) { return boids[i].vx; }
    function getVy(i) { return boids[i].vy; }

    function getDensityAt(gx, gy) {
        return density.get((gx + 5000) * 10000 + (gy + 5000)) || 0;
    }

    function forEachDensity(fn) {
        for (var entry of density) {
            var k = entry[0], d = entry[1];
            var x = Math.floor(k / 10000) - 5000;
            var y = (k % 10000) - 5000;
            if (x >= -hc && x < hc && y >= -hr && y < hr) {
                fn(x, y, d);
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
