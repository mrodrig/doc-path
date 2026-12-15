/**
 * @license MIT
 * doc-path <https://github.com/mrodrig/doc-path>
 * Copyright (c) 2015-present, Michael Rodrigues.
 */
'use strict';

/**
 * Main function that evaluates the path in a particular object
 * @throws {Error} possible error if call stack size is exceeded
 */
export function evaluatePath(obj: unknown, kp: string): unknown {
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
            return evaluateUnescapedPath(obj as Record<string, unknown>, kp, dotIndex);
        }
    }

    const {dotIndex, key, remaining} = state(kp);
    const kpVal = typeof obj === 'object' && kp in obj ? (obj as Record<string, unknown>)[kp] : undefined;
    const keyVal = typeof obj === 'object' && key in obj ? (obj as Record<string, unknown>)[key] : undefined;

    if (dotIndex >= 0 && typeof obj === 'object' && !(kp in obj)) {
        // If there's an array at the current key in the object, then iterate over those items evaluating the remaining path
        if (Array.isArray(keyVal)) {
            const { key: nextKey } = state(remaining);
            if (isNaN(parseInt(nextKey))) {
                return keyVal.map((doc: unknown) => evaluatePath(doc, remaining));
            }
        }
        // Otherwise, we can just recur
        return evaluatePath(keyVal, remaining);
    } else if (Array.isArray(obj)) {
        const keyAsInt = parseInt(key);
        if (kp === key && dotIndex === -1 && !isNaN(keyAsInt)) {
            return keyVal;
        }

        // If this object is actually an array, then iterate over those items evaluating the path
        return obj.map((doc) => evaluatePath(doc, kp));
    } else if (dotIndex >= 0 && kp !== key && typeof obj === 'object' && key in obj) {
        // If there's a field with a non-nested dot, then recur into that sub-value
        return evaluatePath(keyVal, remaining);
    } else if (dotIndex === -1 && typeof obj === 'object' && key in obj && !(kp in obj)) {
        // If the field is here, but the key was escaped
        return keyVal;
    }

    // Otherwise, we can just return value directly
    return kpVal;
}

function evaluateUnescapedPath(obj: Record<string, unknown>, kp: string, dotIndex: number): unknown {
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
                    if (isNaN(parseInt(nextKey))) {
                        return keyVal.map((doc: unknown) => evaluatePath(doc, remaining));
                    }
                }
                return evaluatePath(keyVal, remaining);
            }

            if (keyVal !== null && typeof keyVal === 'object') {
                obj = keyVal as Record<string, unknown>;
                kp = remaining;
                dotIndex = kp.indexOf('.');
                continue;
            }
            return evaluatePath(keyVal, remaining);
        }

        if (key in obj) {
            return evaluatePath(keyVal, remaining);
        }

        if (kp in obj) {
            return obj[kp];
        }
        return null;
    }
}

export function compilePath(kp: string): (obj: unknown) => unknown {
    const keys: string[] = [];
    const paths: string[] = [];
    let remaining = kp;

    while (true) {
        paths.push(remaining);
        const pathState = state(remaining);
        keys.push(pathState.key);
        if (pathState.dotIndex < 0) {
            break;
        }
        remaining = pathState.remaining;
    }

    return (obj: unknown) => evaluateCompiledPath(obj, keys, paths, 0);
}

function evaluateCompiledPath(obj: unknown, keys: string[], paths: string[], index: number): unknown {
    if (!obj) {
        return null;
    }

    const kp = paths[index];
    const key = keys[index];
    const hasRemainingPath = index < keys.length - 1;
    const kpVal = typeof obj === 'object' && kp in obj ? (obj as Record<string, unknown>)[kp] : undefined;
    const keyVal = typeof obj === 'object' && key in obj ? (obj as Record<string, unknown>)[key] : undefined;

    if (hasRemainingPath && typeof obj === 'object' && !(kp in obj)) {
        if (Array.isArray(keyVal) && isNaN(parseInt(keys[index + 1]))) {
            return keyVal.map((doc: unknown) => evaluateCompiledPath(doc, keys, paths, index + 1));
        }
        return evaluateCompiledPath(keyVal, keys, paths, index + 1);
    } else if (Array.isArray(obj)) {
        const keyAsInt = parseInt(key);
        if (!hasRemainingPath && kp === key && !isNaN(keyAsInt)) {
            return keyVal;
        }
        return obj.map((doc) => evaluateCompiledPath(doc, keys, paths, index));
    } else if (hasRemainingPath && kp !== key && typeof obj === 'object' && key in obj) {
        return evaluateCompiledPath(keyVal, keys, paths, index + 1);
    } else if (!hasRemainingPath && typeof obj === 'object' && key in obj && !(kp in obj)) {
        return keyVal;
    }

    return kpVal;
}

/**
 * Main function that performs validation before passing off to _sp
 * @throws {Error} possible error if call stack size is exceeded
 */
export function setPath<T>(obj: T, kp: string, v: unknown): T {
    if (!obj) {
        throw new Error('No object was provided.');
    } else if (!kp) {
        throw new Error('No keyPath was provided.');
    }

    return _sp(obj, kp, v);
}

// Helper function that will set the value in the provided object/array.
function _sp<T>(obj: T, kp: string, v: unknown): T {
    const {dotIndex, key, remaining} = state(kp);

    // If this is clearly a prototype pollution attempt, then refuse to modify the path
    if (kp.startsWith('__proto__') || kp.startsWith('constructor') || kp.startsWith('prototype')) {
        return obj;
    }

    if (dotIndex >= 0) {
        const keyAsInt = parseInt(key);

        // If there is a '.' in the key path, recur on the subdoc and ...
        if (typeof obj === 'object' && obj !== null && !(key in obj) && Array.isArray(obj) && !isNaN(keyAsInt)) {

            // If there's no value at obj[key] then populate an empty object
            (obj as Record<string, unknown>)[key] = (obj as Record<string, unknown>)[key] ?? {};
            
            // Continue iterating on the rest of the key path to set the appropriate value where intended and then return
            _sp((obj as Record<string, unknown>)[key], remaining, v);
            return obj;
        } else if (typeof obj === 'object' && obj !== null && !(key in obj) && Array.isArray(obj)) {
            // If this is an array and there are multiple levels of keys to iterate over, recur.
            obj.forEach((doc) => _sp(doc, kp, v));
            return obj;
        } else if (typeof obj === 'object' && obj !== null && !(key in obj) && !Array.isArray(obj)) {

            const { key: nextKey } = state(remaining);
            const nextKeyAsInt = parseInt(nextKey);

            if (!isNaN(nextKeyAsInt)) {
                // If the current key doesn't exist yet and the next key is a number (likely array index), populate an empty array
                (obj as Record<string, unknown>)[key] = [];
            } else if (remaining === '') {
                // If the remaining key is empty, then a `.` character appeared right at the end of the path and wasn't actually indicating a separate level
                (obj as Record<string, unknown>)[kp] = v;
                return obj;
            } else {
                // If the current key doesn't exist yet, populate it
                (obj as Record<string, unknown>)[key] = {};
            }
        }
        _sp((obj as Record<string, unknown>)[key], remaining, v);
    } else if (Array.isArray(obj)) {
        const keyAsInt = parseInt(key);

        // If the object is an array and this key is an int (likely array index), then set the value directly and return
        if (kp === key && dotIndex === -1 && !isNaN(keyAsInt)) {
            (obj as Record<string, unknown>)[key] = v;
            return obj;
        }

        // If this "obj" is actually an array, then we can loop over each of the values and set the path
        obj.forEach((doc) => _sp(doc, remaining, v));
        return obj;
    } else {
        // Otherwise, we can set the path directly
        (obj as Record<string, unknown>)[key] = v;
    }

    return obj;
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
        key: kp.slice(0, dotIndex >= 0 ? dotIndex : undefined).replace(/\\./g, '.'),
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
