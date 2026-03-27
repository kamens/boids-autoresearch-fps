var createSimulation = require('./sim.js').createSimulation;

var COLS = 192;
var ROWS = 108;
var DENSITY = 0.55;
var SEED = 42;
var WARMUP = 50;
var FRAMES = 300;

var sim = createSimulation({ cols: COLS, rows: ROWS, boidDensity: DENSITY, seed: SEED });

// Warmup (let V8 JIT optimize)
for (var i = 0; i < WARMUP; i++) sim.step(-1, -1, false);

// Measure
var start = process.hrtime.bigint();
for (var i = 0; i < FRAMES; i++) sim.step(-1, -1, false);
var elapsed = Number(process.hrtime.bigint() - start) / 1e6; // ms

var msPerFrame = elapsed / FRAMES;
var fps = 1000 / msPerFrame;

console.log('METRIC fps=' + fps.toFixed(2));
console.log('METRIC ms_per_frame=' + msPerFrame.toFixed(3));
console.log('METRIC boid_count=' + sim.getCount());
console.log('METRIC heap_mb=' + (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2));
