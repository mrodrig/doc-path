'use strict';

const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { compilePath, evaluatePath } = require('../lib/path');

const iterations = Number(process.env.BENCH_ITERATIONS || 250000);
const samples = Number(process.env.BENCH_SAMPLES || 5);
const memoryPathCount = Number(process.env.BENCH_MEMORY_PATHS || 10000);
const warmupIterations = Math.min(iterations, 25000);

if (
    !Number.isInteger(iterations) || iterations < 1 ||
    !Number.isInteger(samples) || samples < 1 ||
    !Number.isInteger(memoryPathCount) || memoryPathCount < 1
) {
    throw new Error('Benchmark settings must be positive integers.');
}

const record = {
    name: 'Bid request',
    data: {
        place: 'US',
        bid: 1.25,
        url: 'https://example.test/?source=benchmark'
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
].map((scenario) => ({
    ...scenario,
    getter: compilePath(scenario.path)
}));

let sink = 0;

function consume(value) {
    sink += Array.isArray(value) ? value.length : value === undefined ? 0 : 1;
}

function runEvaluatePath(scenario, count) {
    for (let i = 0; i < count; i++) {
        consume(evaluatePath(record, scenario.path));
    }
}

function runCompiledPath(scenario, count) {
    for (let i = 0; i < count; i++) {
        consume(scenario.getter(record));
    }
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
}

function measure(run, scenario) {
    run(scenario, warmupIterations);
    const durations = [];
    for (let sample = 0; sample < samples; sample++) {
        const start = performance.now();
        run(scenario, iterations);
        durations.push(performance.now() - start);
    }
    const durationMs = median(durations);
    return {
        opsPerSecond: iterations / (durationMs / 1000),
        durationMs
    };
}

console.log(`Node ${process.version} | ${process.platform}/${process.arch}`);
console.log(`${iterations.toLocaleString()} iterations per sample, ${samples} samples`);

for (const scenario of scenarios) {
    assert.deepStrictEqual(evaluatePath(record, scenario.path), scenario.expected, scenario.name);
    assert.deepStrictEqual(scenario.getter(record), scenario.expected, `${scenario.name} compiled`);

    const standard = measure(runEvaluatePath, scenario);
    const compiled = measure(runCompiledPath, scenario);
    console.log(
        `${scenario.name.padEnd(20)} ${standard.opsPerSecond.toFixed(0).padStart(12)} ` +
        `evaluatePath | ${compiled.opsPerSecond.toFixed(0).padStart(12)} compiled | ` +
        `${(compiled.opsPerSecond / standard.opsPerSecond).toFixed(2)}x`
    );
}

if (typeof global.gc !== 'function') {
    throw new Error('Run this benchmark with --expose-gc to measure retained heap usage.');
}

const paths = Array.from({ length: memoryPathCount }, (_, index) => `rows.${index}.value`);
global.gc();
const heapBefore = process.memoryUsage().heapUsed;
const compileStart = performance.now();
const getters = paths.map(compilePath);
const compileDurationMs = performance.now() - compileStart;
global.gc();
const heapAfter = process.memoryUsage().heapUsed;
console.log(
    `${memoryPathCount.toLocaleString()} retained compiled paths: ` +
    `${Math.round((heapAfter - heapBefore) / memoryPathCount)} bytes/path, ` +
    `${(compileDurationMs / memoryPathCount * 1000).toFixed(2)} µs to compile each`
);

if (sink === 0 || getters.length !== memoryPathCount) {
    throw new Error('Benchmark did not consume its results.');
}
