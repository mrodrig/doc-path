/**
 * @license MIT
 * doc-path <https://github.com/mrodrig/doc-path>
 * Copyright (c) 2015-present, Michael Rodrigues.
 */
'use strict';

const DEFAULT_MAX_DEPTH = 1_000;
const DEFAULT_MAX_ARRAY_LENGTH = 10_000;

export interface EvaluatePathOptions {
    /** Maximum path segment count and recursive traversal depth. Defaults to 1,000. */
    maxDepth?: number;
}

export interface SetPathOptions extends EvaluatePathOptions {
    /** Maximum supported array length. Defaults to 10,000. */
    maxArrayLength?: number;
}

/**
 * Evaluates a path while preserving inherited-property reads for compatibility.
 * Property access can invoke getters on live JavaScript objects.
 */
export function evaluatePath(obj: unknown, kp: string, options: EvaluatePathOptions = {}): unknown {
    const maxDepth = resolveLimit(options.maxDepth, DEFAULT_MAX_DEPTH, 'maxDepth');
    assertPathDepth(kp, maxDepth);
    return _evaluatePath(obj, kp, maxDepth, 1);
}

function _evaluatePath(obj: unknown, kp: string, maxDepth: number, depth: number): unknown {
    assertDepth(depth, maxDepth);
    if (!obj) {
        return null;
    }

    if (typeof obj === 'object' && !Array.isArray(obj)) {
        const dotIndex = kp.indexOf('.');
        if (dotIndex === -1) {
            const value = (obj as Record<string, unknown>)[kp];
            if (value !== undefined || kp in obj) {
                return value;
            }
        }

        if (kp.indexOf('\\') === -1) {
            if (dotIndex === -1) {
                return undefined;
            }
            return evaluateUnescapedPath(obj as Record<string, unknown>, kp, dotIndex, maxDepth, depth);
        }
    }

    const {dotIndex, key, remaining} = state(kp);
    const kpVal = typeof obj === 'object' && kp in obj ? (obj as Record<string, unknown>)[kp] : undefined;
    const keyVal = typeof obj === 'object' && key in obj ? (obj as Record<string, unknown>)[key] : undefined;

    if (dotIndex >= 0 && typeof obj === 'object' && !(kp in obj)) {
        // If there's an array at the current key in the object, then iterate over those items evaluating the remaining path
        if (Array.isArray(keyVal)) {
            const { key: nextKey } = state(remaining);
            if (!isArrayIndex(nextKey)) {
                return keyVal.map((doc: unknown) => _evaluatePath(doc, remaining, maxDepth, depth + 1));
            }
        }
        // Otherwise, we can just recur
        return _evaluatePath(keyVal, remaining, maxDepth, depth + 1);
    } else if (Array.isArray(obj)) {
        if (kp === key && dotIndex === -1 && isArrayIndex(key)) {
            return keyVal;
        }

        // If this object is actually an array, then iterate over those items evaluating the path
        return obj.map((doc) => _evaluatePath(doc, kp, maxDepth, depth + 1));
    } else if (dotIndex >= 0 && kp !== key && typeof obj === 'object' && key in obj) {
        // If there's a field with a non-nested dot, then recur into that sub-value
        return _evaluatePath(keyVal, remaining, maxDepth, depth + 1);
    } else if (dotIndex === -1 && typeof obj === 'object' && key in obj && !(kp in obj)) {
        // If the field is here, but the key was escaped
        return keyVal;
    }

    // Otherwise, we can just return value directly
    return kpVal;
}

function evaluateUnescapedPath(
    obj: Record<string, unknown>,
    kp: string,
    dotIndex: number,
    maxDepth: number,
    depth: number
): unknown {
    while (true) {
        if (dotIndex === -1) {
            return obj[kp];
        }

        const key = kp.slice(0, dotIndex);
        const remaining = kp.slice(dotIndex + 1);

        const keyVal = obj[key];
        if (keyVal !== undefined) {
            if (Array.isArray(keyVal)) {
                if (!(kp in obj)) {
                    const nextDotIndex = remaining.indexOf('.');
                    const nextKey = remaining.slice(0, nextDotIndex >= 0 ? nextDotIndex : undefined);
                    if (!isArrayIndex(nextKey)) {
                        return keyVal.map((doc: unknown) => _evaluatePath(doc, remaining, maxDepth, depth + 1));
                    }
                }
                return _evaluatePath(keyVal, remaining, maxDepth, depth + 1);
            }

            if (keyVal !== null && typeof keyVal === 'object') {
                obj = keyVal as Record<string, unknown>;
                kp = remaining;
                dotIndex = kp.indexOf('.');
                continue;
            }
            return _evaluatePath(keyVal, remaining, maxDepth, depth + 1);
        }

        if (key in obj) {
            return _evaluatePath(keyVal, remaining, maxDepth, depth + 1);
        }

        if (kp in obj) {
            return obj[kp];
        }
        return null;
    }
}

/**
 * Sets a path on plain objects and standard arrays.
 * @throws {Error} if no object or path was provided
 * @throws {TypeError} if traversal reaches a non-container or protected property
 * @throws {RangeError} if the configured depth or array length limit is exceeded
 */
export function setPath<T>(obj: T, kp: string, v: unknown, options: SetPathOptions = {}): T {
    if (!obj) {
        throw new Error('No object was provided.');
    } else if (!kp) {
        throw new Error('No keyPath was provided.');
    }

    if (isBlockedPath(kp)) {
        return obj;
    }
    const maxDepth = resolveLimit(options.maxDepth, DEFAULT_MAX_DEPTH, 'maxDepth');
    const maxArrayLength = resolveLimit(options.maxArrayLength, DEFAULT_MAX_ARRAY_LENGTH, 'maxArrayLength');
    assertPathDepth(kp, maxDepth);
    return _sp(obj, kp, v, maxDepth, maxArrayLength, 1);
}

// Helper function that will set the value in the provided object/array.
function _sp<T>(
    obj: T,
    kp: string,
    v: unknown,
    maxDepth: number,
    maxArrayLength: number,
    depth: number
): T {
    assertDepth(depth, maxDepth);
    const {dotIndex, key, remaining} = state(kp);

    assertWritableContainer(obj);
    if (Array.isArray(obj) && obj.length > maxArrayLength) {
        throw new RangeError(`Array length exceeds the configured maximum of ${maxArrayLength}.`);
    }

    if (dotIndex >= 0) {
        const isOwn = Object.hasOwn(obj, key);

        // If there is a '.' in the key path, recur on the subdoc and ...
        if (typeof obj === 'object' && obj !== null && !isOwn && Array.isArray(obj) && isArrayIndex(key)) {

            // If there's no value at obj[key] then populate an empty object
            assertArrayLength(obj, key, maxArrayLength);
            setOwnValue(obj, key, {});
            
            // Continue iterating on the rest of the key path to set the appropriate value where intended and then return
            _sp(getOwnDataValue(obj, key), remaining, v, maxDepth, maxArrayLength, depth + 1);
            return obj;
        } else if (typeof obj === 'object' && obj !== null && !isOwn && Array.isArray(obj)) {
            // If this is an array and there are multiple levels of keys to iterate over, recur.
            obj.forEach((doc) => _sp(doc, kp, v, maxDepth, maxArrayLength, depth + 1));
            return obj;
        } else if (typeof obj === 'object' && obj !== null && !isOwn && !Array.isArray(obj)) {

            const { key: nextKey } = state(remaining);
            if (isArrayIndex(nextKey)) {
                // If the current key doesn't exist yet and the next key is an array index, populate an empty array
                setOwnValue(obj, key, []);
            } else if (remaining === '') {
                // If the remaining key is empty, then a `.` character appeared right at the end of the path and wasn't actually indicating a separate level
                setOwnValue(obj, kp, v);
                return obj;
            } else {
                // If the current key doesn't exist yet, populate it
                setOwnValue(obj, key, {});
            }
        }
        _sp(getOwnDataValue(obj, key), remaining, v, maxDepth, maxArrayLength, depth + 1);
    } else if (Array.isArray(obj)) {
        // If the object is an array and this key is an array index, then set the value directly and return
        if (kp === key && dotIndex === -1 && isArrayIndex(key)) {
            assertArrayLength(obj, key, maxArrayLength);
            setOwnValue(obj, key, v);
            return obj;
        }

        // If this "obj" is actually an array, then we can loop over each of the values and set the path
        obj.forEach((doc) => _sp(doc, remaining, v, maxDepth, maxArrayLength, depth + 1));
        return obj;
    } else {
        // Otherwise, we can set the path directly
        setOwnValue(obj as Record<string, unknown>, key, v);
    }

    return obj;
}

function resolveLimit(value: number | undefined, defaultValue: number, name: string): number {
    if (value === undefined) {
        return defaultValue;
    }
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new RangeError(`${name} must be a positive safe integer.`);
    }
    return value;
}

function assertDepth(depth: number, maxDepth: number): void {
    if (depth > maxDepth) {
        throw new RangeError(`Traversal depth exceeds the configured maximum of ${maxDepth}.`);
    }
}

function assertPathDepth(kp: string, maxDepth: number): void {
    let remaining = kp;
    let depth = 1;
    while (true) {
        const {dotIndex, remaining: next} = state(remaining);
        if (dotIndex < 0) {
            return;
        }
        depth++;
        assertDepth(depth, maxDepth);
        remaining = next;
    }
}

function isBlockedPath(kp: string): boolean {
    let remaining = kp;
    while (true) {
        const {dotIndex, key, remaining: next} = state(remaining);
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
            return true;
        }
        if (dotIndex < 0) {
            return false;
        }
        remaining = next;
    }
}

function assertWritableContainer(value: unknown): asserts value is Record<string, unknown> | unknown[] {
    if (value === null || typeof value !== 'object' || isPrototypeObject(value)) {
        throw new TypeError('Cannot set a path through a non-container value or built-in prototype.');
    }

    const prototype = Object.getPrototypeOf(value);
    if (Array.isArray(value)) {
        if (prototype !== Array.prototype) {
            throw new TypeError('Only standard arrays can be modified by setPath.');
        }
    } else if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError('Only plain objects can be modified by setPath.');
    }
}

function isPrototypeObject(value: object): boolean {
    if (value === Object.prototype || value === Array.prototype) {
        return true;
    }
    const constructor = Object.getOwnPropertyDescriptor(value, 'constructor')?.value;
    return typeof constructor === 'function' && constructor.prototype === value;
}

function getOwnDataValue(target: object, key: string): unknown {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (!descriptor || !('value' in descriptor)) {
        throw new TypeError('Cannot traverse accessor properties with setPath.');
    }
    return descriptor.value;
}

function setOwnValue(target: object, key: string, value: unknown): void {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor) {
        if (!('value' in descriptor) || !descriptor.writable) {
            throw new TypeError('Cannot set accessor or read-only properties with setPath.');
        }
        Object.defineProperty(target, key, {...descriptor, value});
    } else {
        Object.defineProperty(target, key, {
            value,
            writable: true,
            enumerable: true,
            configurable: true
        });
    }
}

// Digits with no leading zero, as in `0` or `12`, within the valid array-index range.
// A key such as `2024-01`, `1st`, `01` or `4294967295` is a property name.
function isArrayIndex(key: string): boolean {
    return /^(0|[1-9]\d*)$/.test(key) && Number(key) <= 0xFFFFFFFE;
}

function assertArrayLength(array: unknown[], key: string, maxArrayLength: number): void {
    if (array.length > maxArrayLength) {
        throw new RangeError(`Array length exceeds the configured maximum of ${maxArrayLength}.`);
    }

    if (isArrayIndex(key)) {
        const index = Number(key);
        if (Number.isSafeInteger(index) && index <= 0xFFFFFFFE && index + 1 > maxArrayLength) {
            throw new RangeError(`Array length exceeds the configured maximum of ${maxArrayLength}.`);
        }
    }
}

// Helper function that returns some information necessary to evaluate or set a path  based on the provided keyPath value
function state(kp: string): PathState {
    const firstDotIndex = kp.indexOf('.');
    const firstBackslashIndex = kp.indexOf('\\');
    const firstDotIsEscaped = firstDotIndex > 0 && kp[firstDotIndex - 1] === '\\';
    const keyContainsBackslash = firstBackslashIndex >= 0 &&
        (firstDotIndex === -1 || firstBackslashIndex < firstDotIndex);
    if (!firstDotIsEscaped && !keyContainsBackslash) {
        return {
            dotIndex: firstDotIndex,
            key: kp.slice(0, firstDotIndex >= 0 ? firstDotIndex : undefined),
            remaining: kp.slice(firstDotIndex + 1)
        };
    }

    const dotIndex = findFirstNonEscapedDotIndex(kp, firstDotIsEscaped ? firstDotIndex + 1 : 0);
    return {
        dotIndex,
        key: kp.slice(0, dotIndex >= 0 ? dotIndex : undefined).replace(/\\\./g, '.'),
        remaining: kp.slice(dotIndex + 1)
    };
}

function findFirstNonEscapedDotIndex(kp: string, startIndex: number) {
    for (let i = startIndex; i < kp.length; i++) {
        const previousChar = i > 0 ? kp[i - 1] : '',
            currentChar = kp[i];
        if (currentChar === '.' && previousChar !== '\\') return i;
    }
    return -1;
}

interface PathState {
    dotIndex: number;
    key: string;
    remaining: string;
}
