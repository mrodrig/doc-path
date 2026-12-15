'use strict';

const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { evaluatePath } = require('../lib/path');

const iterations = Number(process.env.BENCH_ITERATIONS || 250000);
const samples = Number(process.env.BENCH_SAMPLES || 5);
const warmupIterations = Math.min(iterations, 25000);

if (!Number.isInteger(iterations) || iterations < 1 || !Number.isInteger(samples) || samples < 1) {
    throw new Error('BENCH_ITERATIONS and BENCH_SAMPLES must be positive integers.');
}

const record = {
    name: 'Bid request',
    data: {
        place: 'US',
        bid: 1.25,
        url: 'https://example.test/?source=benchmark'
    },
    msg: {
        total: 45
    },
    features: [
        { feature: 'A/C' },
        { feature: 'Radio' }
    ],
    list: [
        { a: 10 },
        { a: 20 }
    ],
    'data.place': 'escaped'
};

const scenarios = [
    { name: 'flat property', path: 'name', expected: 'Bid request' },
    { name: 'nested property', path: 'data.place', expected: 'US' },
    { name: 'escaped dot', path: 'data\\.place', expected: 'escaped' },
    { name: 'array of objects', path: 'features.feature', expected: ['A/C', 'Radio'] },
    { name: 'array index', path: 'list.1.a', expected: 20 }
];

let sink = 0;

function runIterations(scenario, count) {
    for (let i = 0; i < count; i++) {
        const result = evaluatePath(record, scenario.path);
        sink += Array.isArray(result) ? result.length : result === undefined ? 0 : 1;
    }
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middleIndex = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[middleIndex - 1] + sorted[middleIndex]) / 2
        : sorted[middleIndex];
}

console.log(`Node ${process.version} | ${process.platform}/${process.arch}`);
console.log(`${iterations.toLocaleString()} iterations per sample, ${samples} samples`);

for (const scenario of scenarios) {
    assert.deepStrictEqual(evaluatePath(record, scenario.path), scenario.expected, scenario.name);

    runIterations(scenario, warmupIterations);
    const durations = [];
    for (let sample = 0; sample < samples; sample++) {
        const start = performance.now();
        runIterations(scenario, iterations);
        durations.push(performance.now() - start);
    }

    const durationMs = median(durations);
    const operationsPerSecond = iterations / (durationMs / 1000);
    console.log(
        `${scenario.name.padEnd(20)} ${operationsPerSecond.toFixed(0).padStart(12)} ops/s` +
        ` (median ${durationMs.toFixed(2)} ms)`
    );
}

if (sink === 0) {
    throw new Error('Benchmark did not consume any results.');
}
