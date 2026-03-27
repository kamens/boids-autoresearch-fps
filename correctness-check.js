var createSimulation = require('./sim.js').createSimulation;

var COLS = 192;
var ROWS = 108;
var DENSITY = 0.55;
var SEED = 42;
var STEPS = 300;

var sim = createSimulation({ cols: COLS, rows: ROWS, boidDensity: DENSITY, seed: SEED });

for (var i = 0; i < STEPS; i++) sim.step(-1, -1, false);

var count = sim.getCount();
var hc = COLS / 2;
var hr = ROWS / 2;
var failed = false;

// Check 1: All boids within bounds
var outOfBounds = 0;
for (var i = 0; i < count; i++) {
    if (Math.abs(sim.getX(i)) > hc || Math.abs(sim.getY(i)) > hr) outOfBounds++;
}
if (outOfBounds > 0) {
    console.log('FAIL: bounds (' + outOfBounds + ' boids out of bounds)');
    failed = true;
} else {
    console.log('PASS: bounds');
}

// Check 2: Speed within [MIN_SPEED, MAX_SPEED] on average
var totalSpeed = 0;
for (var i = 0; i < count; i++) {
    var vx = sim.getVx(i), vy = sim.getVy(i);
    totalSpeed += Math.sqrt(vx * vx + vy * vy);
}
var avgSpeed = totalSpeed / count;
if (avgSpeed < sim.config.MIN_SPEED || avgSpeed > sim.config.MAX_SPEED) {
    console.log('FAIL: speed (avg=' + avgSpeed.toFixed(4) + ', expected ' +
        sim.config.MIN_SPEED + '-' + sim.config.MAX_SPEED + ')');
    failed = true;
} else {
    console.log('PASS: speed (avg=' + avgSpeed.toFixed(4) + ')');
}

// Check 3: >95% of boids are moving
var moving = 0;
for (var i = 0; i < count; i++) {
    var vx = sim.getVx(i), vy = sim.getVy(i);
    if (Math.sqrt(vx * vx + vy * vy) > 0.01) moving++;
}
var movingPct = moving / count;
if (movingPct < 0.95) {
    console.log('FAIL: movement (' + (movingPct * 100).toFixed(1) + '% moving, need >95%)');
    failed = true;
} else {
    console.log('PASS: movement (' + (movingPct * 100).toFixed(1) + '% moving)');
}

// Check 4: Velocity alignment (nearby boids should point similar directions)
// Sample random pairs within PERCEPTION radius and measure dot-product correlation.
// Flocking → positive correlation. Random motion → ~0.
var PERCEPTION = 7;
var SAMPLE_PAIRS = 20000;
var alignSum = 0;
var alignCount = 0;
var rng = 0;
for (var p = 0; p < SAMPLE_PAIRS; p++) {
    // Simple deterministic index selection
    rng = (rng + 7919) % count;
    var i = rng;
    rng = (rng + 6271) % count;
    var j = rng;
    if (i === j) continue;
    var dx = sim.getX(i) - sim.getX(j);
    var dy = sim.getY(i) - sim.getY(j);
    if (dx * dx + dy * dy > PERCEPTION * PERCEPTION) continue;
    // Normalize velocities and dot product
    var vxi = sim.getVx(i), vyi = sim.getVy(i);
    var vxj = sim.getVx(j), vyj = sim.getVy(j);
    var mi = Math.sqrt(vxi * vxi + vyi * vyi);
    var mj = Math.sqrt(vxj * vxj + vyj * vyj);
    if (mi < 0.001 || mj < 0.001) continue;
    alignSum += (vxi * vxj + vyi * vyj) / (mi * mj);
    alignCount++;
}
if (alignCount < 50) {
    console.log('FAIL: alignment (only ' + alignCount + ' neighbor pairs found, need 50+)');
    failed = true;
} else {
    var avgAlign = alignSum / alignCount;
    // Random motion gives ~0, flocking should give >0.3
    if (avgAlign < 0.2) {
        console.log('FAIL: alignment (avg=' + avgAlign.toFixed(3) + ', need >0.2 — boids not flocking)');
        failed = true;
    } else {
        console.log('PASS: alignment (avg=' + avgAlign.toFixed(3) + ')');
    }
}

if (failed) {
    process.exit(1);
} else {
    console.log('All checks passed.');
}
