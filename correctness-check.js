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

if (failed) {
    process.exit(1);
} else {
    console.log('All checks passed.');
}
