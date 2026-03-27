#!/usr/bin/env bash
set -euo pipefail

# Fast syntax check
node --check sim.js || { echo "METRIC fps=0"; exit 1; }

# Correctness gate
node correctness-check.js || { echo "METRIC fps=0"; exit 1; }

# Performance benchmark
node benchmark.js
