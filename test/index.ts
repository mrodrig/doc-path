'use strict';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { evaluatePath, setPath } from '../src/path';
import assert from 'assert';

let doc: Record<string, any> = {};

describe('doc-path Module', () => {
    describe('evaluatePath', () => {
        beforeEach(() => {
            doc = {};
        });

        it('should get a non-nested property that exists', (done) => {
            doc.testProperty = 'testValue';
            const returnVal = evaluatePath(doc, 'testProperty');
            assert.equal(returnVal, 'testValue');
            done();
        });

        it('should return null if the non-nested property does not exist', (done) => {
            const returnVal = evaluatePath(doc, 'testProperty');
            assert.equal(returnVal, null);
            done();
        });

        it('should get a non-nested property that exists', (done) => {
            doc.testProperty = {
                testProperty2: 'testValue'
            };
            const returnVal = evaluatePath(doc, 'testProperty.testProperty2');
            assert.equal(returnVal, 'testValue');
            done();
        });

        it('should return null if the nested property does not exist', (done) => {
            const returnVal = evaluatePath(doc, 'testProperty.testProperty2');
            assert.equal(returnVal, null);
            done();
        });

        it('should continue to read inherited properties', () => {
            const inherited = Object.create({value: 'inherited'});
            assert.equal(evaluatePath(inherited, 'value'), 'inherited');
        });

        it('should enforce and allow overriding the traversal depth limit', () => {
            const keyPath = new Array(1_001).fill('nested').join('.');
            assert.throws(() => evaluatePath({}, keyPath), RangeError);
            assert.throws(() => setPath({}, keyPath, 'value'), RangeError);

            assert.equal(evaluatePath({}, keyPath, {maxDepth: 1_001}), null);
            const target = {};
            setPath(target, keyPath, 'value', {maxDepth: 1_001});
            assert.equal(evaluatePath(target, keyPath, {maxDepth: 1_001}), 'value');
        });

        it('should stop recursive traversal of cyclic arrays at the configured depth', () => {
            const cyclic: any[] = [];
            cyclic.push(cyclic);
            assert.throws(() => evaluatePath(cyclic, 'value'), /Traversal depth exceeds/);
        });

        it('should work with multiple accesses', (done) => {
            doc = {
                testProperty: {
                    testProperty2: 'testVal'
                },
                testProperty3: 'testVal2'
            };
            let returnVal = evaluatePath(doc, 'testProperty.testProperty2');
            assert.equal(returnVal, 'testVal');
            returnVal = evaluatePath(doc, 'testProperty3');
            assert.equal(returnVal, 'testVal2');
            done();
        });

        it('should work with equal key value', (done) => {
            doc = {
                testProperty: {
                    testProperty2: 'testVal'
                },
                'testProperty.testProperty2': 'testVal2'
            };
            const returnVal = evaluatePath(doc, 'testProperty\\.testProperty2');
            assert.equal(returnVal, 'testVal2');
            done();
        });

        it('should work with a nested array of objects', (done) => {
            doc = {
                features: [
                    { feature: 'A/C' },
                    { feature: 'Radio' }
                ]
            };
            const returnVal = evaluatePath(doc, 'features.feature');
            assert.deepEqual(returnVal, ['A/C', 'Radio']);
            done();
        });

        it('should evaluate keys that only start with a digit in array elements', () => {
            const items = [
                { '1st': 'a', '2024-01': { sales: 5 } },
                { '1st': 'b', '2024-01': { sales: 6 } }
            ];

            assert.deepEqual(evaluatePath({ items }, 'items.2024-01.sales'), [5, 6]);
            assert.deepEqual(evaluatePath({ items }, 'items.1st'), ['a', 'b']);
            assert.deepEqual(evaluatePath(items, '1st'), ['a', 'b']);
        });

        it('should evaluate an escaped key that only starts with a digit in array elements', () => {
            const items = [{ '1.5': { label: 'medium' } }];

            assert.deepEqual(evaluatePath({ items }, 'items.1\\.5.label'), ['medium']);
        });

        it('should treat numeric keys outside the array-index range as property names', () => {
            const items = [{ '4294967295': 'max', '4294967296': 'over' }, { '4294967295': 'max2', '4294967296': 'over2' }];

            assert.deepEqual(evaluatePath({ items }, 'items.4294967295'), ['max', 'max2']);
            assert.deepEqual(evaluatePath({ items }, 'items.4294967296'), ['over', 'over2']);
            assert.deepEqual(evaluatePath({ items }, 'items.99999999999999999999'), [undefined, undefined]);
        });

        it('should traverse escaped paths through arrays', () => {
            doc = {
                items: [
                    { 'details.code': 'A' },
                    { 'details.code': 'B' }
                ]
            };

            assert.deepEqual(evaluatePath(doc, 'items.details\\.code'), ['A', 'B']);
        });

        it('should keep a backslash that does not escape a dot', () => {
            doc = {
                'a\\b': { c: 'value', 'd.e\\f': 'escaped' }
            };

            assert.equal(evaluatePath(doc, 'a\\b.c'), 'value');
            assert.equal(evaluatePath(doc, 'a\\b.d\\.e\\f'), 'escaped');
        });

        it('should work with multiple levels of nested arrays containing objects', (done) => {
            doc = {
                features: [
                    {
                        packages: [
                            {name: 'Base'},
                            {name: 'Premium'}
                        ]
                    },
                    {
                        packages: [
                            {name: 'Convenience'},
                            {name: 'Premium'},
                            5
                        ]
                    }
                ]
            };
            const returnVal = evaluatePath(doc, 'features.packages.name');
            assert.deepEqual(returnVal, [['Base', 'Premium'], ['Convenience', 'Premium', undefined]]);
            done();
        });

        it('should work with an array of objects', (done) => {
            doc = [
                { feature: 'A/C' },
                { feature: 'Radio' }
            ];
            const returnVal = evaluatePath(doc, 'feature');
            assert.deepEqual(returnVal, ['A/C', 'Radio']);
            done();
        });

        it('should work with nested dots in the path when escaped properly', (done) => {
            doc = {
                'a.a': 'a',
                'a.b': {
                    'c.d': '4',
                    c: '5',
                    'c.f': '6'
                },
                a: {
                    a: 1,
                    b: 2,
                    'b.c.d': 32
                }
            };
            // Normal paths:
            assert.equal(evaluatePath(doc, 'a.a'), 1);
            assert.equal(evaluatePath(doc, 'a.b'), 2);
            // Nested dot paths:
            assert.equal(evaluatePath(doc, 'a\\.a'), 'a');
            assert.equal(evaluatePath(doc, 'a\\.b.c\\.d'), '4');
            assert.equal(evaluatePath(doc, 'a\\.b.c'), '5');
            assert.equal(evaluatePath(doc, 'a\\.b.c\\.f'), '6');
            assert.equal(evaluatePath(doc, 'a.b\\.c\\.d'), 32);
            done();
        });

        it('should prefer the nested value when an escaped path and its raw path both exist', () => {
            doc = {
                'a.b': { c: 'nested' },
                'a\\.b.c': 'literal'
            };

            assert.equal(evaluatePath(doc, 'a\\.b.c'), 'nested');
        });

        it('should evaluate falsy values correctly', (done) => {
            doc = {
                'A.B': false,
                'B.C': true,
                'C.D': 1,
                'D.E': 0,
                'E.F': 'abc'
            };

            assert.equal(evaluatePath(doc, 'A.B'), false);
            assert.equal(evaluatePath(doc, 'B.C'), true);
            assert.equal(evaluatePath(doc, 'C.D'), 1);
            assert.equal(evaluatePath(doc, 'D.E'), 0);

            done();
        });

        it('should return undefined if the property does not exist on an object', (done) => {
            doc = {
                name: 'list',
                features: [
                    {
                        name: 'modules'
                    },
                    {
                        pros: 'efficiency'
                    },
                    {
                        cons: ['cost', 'time']
                    }
                ]
            };
            
            assert.equal(evaluatePath(doc, 'downloads'), undefined);

            done();
        });

        it('should handle primitive and undefined intermediate values', () => {
            assert.strictEqual(evaluatePath({ a: false }, 'a.b'), null);
            assert.strictEqual(evaluatePath({ a: 'value' }, 'a.b'), undefined);
            assert.strictEqual(evaluatePath({ a: undefined, 'a.b': 'literal' }, 'a.b'), null);
        });

        it('should evaluate the properties within an array properly', (done) => {
            doc = {
                list: [{
                    a: 1
                }, {
                    a: 2
                }]
            };
            
            assert.deepEqual(evaluatePath(doc, 'list.a'), [1, 2]);

            done();
        });

        it('should evaluate the property even when an array index is included in the path', (done) => {
            doc = {
                list: [{
                    a: 1
                }, {
                    a: 2
                }]
            };
            
            assert.equal(evaluatePath(doc, 'list.0.a'), 1);
            assert.equal(evaluatePath(doc, 'list.1.a'), 2);
            assert.equal(evaluatePath(doc, 'list.2.a'), undefined);


            done();
        });

        it('should evaluate the property even when an array index is the last key in the path', (done) => {
            doc = {
                list: [{
                    a: 1
                }, {
                    a: 2
                }]
            };
            
            assert.deepEqual(evaluatePath(doc, 'list.0'), { a: 1 });
            assert.deepEqual(evaluatePath(doc, 'list.2'), undefined);

            done();
        });
    });

    describe('setPath', () => {
        beforeEach(() => {
            doc = {};
        });

        it('should get a non-nested property that exists', (done) => {
            const returnVal = setPath(doc, 'testProperty', 'null');
            assert.equal(returnVal, doc);
            done();
        });

        it('should throw an error if no object was provided', (done) => {
            try {
                const doc = null;
                assert.equal(doc, null);
                setPath(doc, 'testProperty', 'null');
            } catch (err) {
                if (err instanceof Error) {
                    assert.equal(err.message, 'No object was provided.');
                    return done();
                }
                done(err);
            }
        });

        it('should get a non-nested property that exists', (done) => {
            const returnVal = setPath(doc, 'testProperty.testProperty2', 'testValue');
            assert.equal(returnVal, doc);
            done();
        });

        it('should throw an error if no object was provided with recursive key', (done) => {
            try {
                const doc = null;
                assert.equal(doc, null);
                setPath(doc, 'testProperty.test', 'null');
            } catch (err) {
                if (err instanceof Error) {
                    assert.equal(err.message, 'No object was provided.');
                    return done();
                }
                done(err);
            }
        });

        it('should throw an error if no key path was provided', (done) => {
            try {
                doc = {};
                const kp = null;
                assert.equal(kp, null);
                setPath(doc, kp as any, 'null');
                done(new Error('Should not have succeeded'));
            } catch (err) {
                assert.equal(err instanceof Error ? err.message : '', 'No keyPath was provided.');
                done();
            }
        });

        it('should work with multiple accesses', (done) => {
            let returnVal = setPath(doc, 'testProperty.testProperty2', 'testVal');
            assert.equal(returnVal, doc);
            returnVal = setPath(doc, 'testProperty.testProperty2', 'testVal2');
            assert.equal(returnVal, doc);
            done();
        });

        it('should set keys that only start with a digit on array elements', () => {
            const key = '550e8400-e29b-41d4-a716-446655440000';

            assert.deepEqual(setPath({ items: [{}, {}] }, 'items.1st', 'a'), { items: [{ '1st': 'a' }, { '1st': 'a' }] });
            assert.deepEqual(setPath({ items: [{}] }, `items.${key}.label`, 'a'), { items: [{ [key]: { label: 'a' } }] });
        });

        it('should create objects for keys that are not array indexes', () => {
            assert.equal(JSON.stringify(setPath({}, 'sales.2024-01', 5)), '{"sales":{"2024-01":5}}');
            for (const [path, key] of [['-1', '-1'], ['01', '01'], ['1e3', '1e3'], ['1\\.5', '1.5']]) {
                assert.deepEqual(setPath({}, `sales.${path}`, 5), { sales: { [key]: 5 } });
            }
            assert.deepEqual(setPath({}, 'sales.1', 5), { sales: Object.assign([], { 1: 5 }) });
        });

        it('should set numeric keys outside the array-index range on array elements', () => {
            for (const key of ['4294967295', '4294967296', '99999999999999999999']) {
                assert.deepEqual(setPath({ items: [{}, {}] }, `items.${key}`, 'value'), {
                    items: [{ [key]: 'value' }, { [key]: 'value' }]
                });
            }
        });

        it('should work an array of objects', (done) => {
            doc = {
                features: [
                    { feature: 'A/C' },
                    { feature: 'Radio' }
                ]
            };

            const returnVal = setPath(doc, 'features.feature', 'None');
            assert.deepEqual(returnVal, {
                features: [
                    { feature: 'None' },
                    { feature: 'None' }
                ]
            });
            done();
        });

        it('should work an array of objects', (done) => {
            doc = {
                features: [
                    {
                        packages: [
                            {name: 'Base'},
                            {name: 'Premium'}
                        ]
                    },
                    {
                        packages: [
                            {name: 'Convenience'},
                            {name: 'Premium'}
                        ]
                    }
                ]
            };

            const returnVal = setPath(doc, 'features.packages.name', 'None');
            assert.deepEqual(returnVal, {
                features: [
                    {
                        packages: [
                            {name: 'None'},
                            {name: 'None'}
                        ]
                    },
                    {
                        packages: [
                            {name: 'None'},
                            {name: 'None'}
                        ]
                    }
                ]
            });
            done();
        });

        it('should protect against prototype pollution via __proto__', (done) => {
            doc = {};
            assert.equal(doc.polluted, undefined);
            setPath(doc, '__proto__.polluted', 'prototype-polluted');
            assert.equal(doc.__proto__.polluted, undefined);
            assert.equal(doc.polluted, undefined);
            assert.equal(({} as Record<string, any>).polluted, undefined);
            assert.equal((Object as any).polluted, undefined);
            done();
        });

        it('should not traverse inherited properties when setting a path', () => {
            const hasOwnProperty = Object.prototype.hasOwnProperty;
            const callDescriptor = Object.getOwnPropertyDescriptor(hasOwnProperty, 'call');
            const mapCallDescriptor = Object.getOwnPropertyDescriptor(Array.prototype.map, 'call');

            try {
                const target = {};
                setPath(target, 'hasOwnProperty.call', 'x');

                assert.deepEqual(target, {hasOwnProperty: {call: 'x'}});
                assert.equal(Object.prototype.hasOwnProperty.call({a: 1}, 'a'), true);

                setPath([], 'map.call', 'x');
                assert.deepEqual(Array.prototype.map.call([1], (value) => value + 1), [2]);
            } finally {
                if (callDescriptor) {
                    Object.defineProperty(hasOwnProperty, 'call', callDescriptor);
                } else {
                    delete (hasOwnProperty as any).call;
                }
                if (mapCallDescriptor) {
                    Object.defineProperty(Array.prototype.map, 'call', mapCallDescriptor);
                } else {
                    delete (Array.prototype.map as any).call;
                }
            }
        });

        it('should reject sparse array paths beyond the configured limit', () => {
            const target: Record<string, any> = {};
            assert.throws(() => setPath(target, 'items.10000.value', 'x'), RangeError);
            assert.equal(target.items.length, 0);

            setPath(target, 'items.10000.value', 'x', {maxArrayLength: 10_001});
            assert.equal(target.items.length, 10_001);
            assert.equal(target.items[10_000].value, 'x');
        });

        it('should reject scalar intermediate values with a controlled error', () => {
            const target = {a: 1};
            assert.throws(() => setPath(target, 'a.b', 'x'), {
                name: 'TypeError',
                message: 'Cannot set a path through a non-container value or built-in prototype.'
            });
            assert.equal(target.a, 1);
        });

        it('should stop recursive setting through cyclic arrays at the configured depth', () => {
            const cyclic: any[] = [];
            cyclic.push(cyclic);
            assert.throws(() => setPath(cyclic, 'value.child', 'x'), /Traversal depth exceeds/);
        });

        it('should not traverse shared functions or prototype objects', () => {
            const hasOwnProperty = Object.prototype.hasOwnProperty;
            const target = {method: hasOwnProperty, shared: Object.prototype};

            assert.throws(() => setPath(target, 'method.call', 'x'), TypeError);
            assert.throws(() => setPath(target, 'shared.docPathAuditMarker', 'x'), TypeError);
            assert.equal(Object.prototype.hasOwnProperty.call({a: 1}, 'a'), true);
            assert.equal(({} as Record<string, unknown>).docPathAuditMarker, undefined);
        });

        it('should protect Object.prototype even if its constructor property is altered', () => {
            const constructorDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'constructor');
            let error: unknown;

            try {
                Object.defineProperty(Object.prototype, 'constructor', {...constructorDescriptor, value: null});
                setPath({shared: Object.prototype}, 'shared.docPathAuditMarker', 'x');
            } catch (caught) {
                error = caught;
            } finally {
                if (constructorDescriptor) {
                    Object.defineProperty(Object.prototype, 'constructor', constructorDescriptor);
                }
            }

            assert.ok(error instanceof TypeError);
            assert.equal(({} as Record<string, unknown>).docPathAuditMarker, undefined);
        });

        it('should not invoke inherited setters when creating path segments', () => {
            let setterCalled = false;
            Object.defineProperty(Object.prototype, 'docPathAuditSetter', {
                configurable: true,
                set() {
                    setterCalled = true;
                }
            });

            try {
                const target = {};
                setPath(target, 'docPathAuditSetter.child', 'x');
                assert.equal(setterCalled, false);
                assert.deepEqual(target, {docPathAuditSetter: {child: 'x'}});
            } finally {
                delete (Object.prototype as any).docPathAuditSetter;
            }
        });

        it('should reject custom-prototype targets', () => {
            const target = Object.create({inherited: true});
            assert.throws(() => setPath(target, 'value', 'x'), TypeError);
            assert.equal(target.value, undefined);
        });

        it('should protect against prototype pollution via constructor', (done) => {
            doc = {};
            setPath(doc, 'constructor', 'prototype-polluted');
            assert.equal(doc.constructor, Object);

            setPath(doc, 'constructor.prototype.test', 'prototype-polluted');
            assert.equal(doc.test, undefined);
            assert.equal(doc.__proto__.test, undefined);
            done();
        });

        it('should protect against prototype pollution via prototype', (done) => {
            setPath(Object, 'prototype.test', 'prototype-polluted');
            assert.equal(({} as Record<string, any>).__proto__.test, undefined);
            assert.equal((Object as any).prototype.test, undefined);

            setPath(Object, 'prototype', 'prototype-polluted');
            assert.notEqual(({} as Record<string, any>).__proto__, 'prototype-polluted');
            assert.notEqual(Object.prototype, 'prototype-polluted');

            done();
        });

        it('should protect against prototype pollution even if leading dot', (done) => {
            setPath(Object, '.prototype.test', 'prototype-polluted');
            assert.equal(({} as Record<string, any>).__proto__.test, undefined);
            assert.equal(({} as Record<string, any>).test, undefined);
            done();
        });

        it('should protect against prototype pollution against a nested document', (done) => {
            doc = {};
            assert.equal(doc.polluted, undefined);
            setPath(doc, 'a.__proto__.polluted', 'polluted!');
            assert.equal(doc.a, undefined);
            assert.equal(doc.polluted, undefined);
            assert.equal(({} as Record<string, any>).polluted, undefined);
            assert.equal((Object as any).polluted, undefined);
            done();
        });

        it('should still block reserved names anywhere in a path', () => {
            const createTargets = () => [{}, {a: {}, items: [{}, {b: 1}]}, [{}, {}], Object.create(null)];

            for (const name of ['__proto__', 'constructor', 'prototype']) {
                const paths = [
                    name, `${name}.x`, `${name}.x.y`, `${name}.0`, `${name}.`, `.${name}`, `..${name}.x`, `${name}.${name}`,
                    `a.${name}`, `a.${name}.x`, `a.${name}.`, `a.b.c.${name}.x`, `new.${name}.x`,
                    `0.${name}`, `0.${name}.x`, `items.${name}.x`, `items.0.${name}`, `items.0.${name}.x`, `items.1.b.${name}`,
                    `x\\.y.${name}`, `x\\.y.${name}.x`, `${name}.x\\.y`, `constructorId.${name}.x`
                ];

                for (const path of paths) {
                    createTargets().forEach((target, index) => {
                        assert.equal(setPath(target, path, 'polluted'), target, path);
                        assert.deepEqual(target, createTargets()[index], path);
                    });
                    assert.equal(({} as Record<string, unknown>).x, undefined, path);
                    assert.equal(([] as unknown as Record<string, unknown>).x, undefined, path);
                }
            }
        });

        it('should set keys that only start with a reserved name', () => {
            assert.deepEqual(setPath({}, 'constructorId', 1), {constructorId: 1});
            assert.deepEqual(setPath({}, 'team.constructorName', 'x'), {team: {constructorName: 'x'}});
            assert.deepEqual(setPath({}, 'prototypes.0.prototypeUrl', 'x'), {prototypes: [{prototypeUrl: 'x'}]});
            assert.deepEqual(setPath([{}, {}], 'constructorId', 1), [{constructorId: 1}, {constructorId: 1}]);
        });

        it('should keep a reserved name with an escaped dot as a plain key', () => {
            const target = setPath({}, '__proto__\\.polluted', 'x');

            assert.deepEqual(Object.keys(target), ['__proto__.polluted']);
            assert.equal(Object.getPrototypeOf(target), Object.prototype);
            assert.equal(({} as Record<string, unknown>).polluted, undefined);
        });

        it('should be able to set paths with nested dots correctly', (done) => {
            doc = {
                'a.a': 'a',
                'a.b': {
                    'c.d': '4',
                    c: '5',
                    'c.f': '6'
                },
                a: {
                    a: 1,
                    b: 2,
                    'b.c.d': 32
                }
            };
            // Normal paths:
            setPath(doc, 'a.a', 'b');
            assert.equal(doc.a.a, 'b');
            assert.notEqual(doc['a.a'], 'b');

            setPath(doc, 'a.b', 3);
            assert.equal(doc.a.b, 3);
            assert.notEqual(doc['a.b'], 3);

            // Nested dot paths:
            setPath(doc, 'a\\.a', 1);
            assert.equal(doc['a.a'], 1);
            assert.notEqual(doc.a.a, 1);

            setPath(doc, 'a\\.b.c\\.d', 4);
            assert.equal(doc['a.b']['c.d'], 4);

            setPath(doc, 'a\\.b.c', 5);
            assert.equal(doc['a.b'].c, 5);

            setPath(doc, 'a\\.b.c\\.f', 6);
            assert.equal(doc['a.b']['c.f'], 6);

            setPath(doc, 'a.b\\.c\\.d', 32);
            assert.equal(doc.a['b.c.d'], 32);

            done();
        });

        it('should keep a backslash that does not escape a dot', () => {
            assert.deepEqual(setPath({}, 'C:\\temp', 1), { 'C:\\temp': 1 });
            assert.deepEqual(setPath({}, 'a\\b.c\\.d', 1), { 'a\\b': { 'c.d': 1 } });
        });

        it('should handle multiple nested levels properly', (done) => {
            setPath(doc, 'data.category', 'Computers');
            setPath(doc, 'data.options.name', 'MacBook Pro 15');
            assert.equal(doc.data.category, 'Computers');
            assert.equal(doc.data.options.name, 'MacBook Pro 15');
            done();
        });

        it('should set a value properly when an array index is specified in the key path', (done) => {
            setPath(doc, 'list.0.a', '1');
            setPath(doc, 'list.1.a', '2');
            assert.deepEqual(doc, {list: [ {a: 1}, {a: 2} ]});
            done();
        });

        it('should set a value properly when an array index is specified in the key path', (done) => {
            setPath(doc, 'list.test.0.a', '1');
            setPath(doc, 'list.test.1', '2');
            assert.deepEqual(doc, {list: {test: [ {a: 1}, 2 ]}});
            done();
        });

        it('should set a value properly when an array index is specified in the key path - beyond first index', (done) => {
            setPath(doc, 'list.1.a', '2');
            const expected = { list: [] };
            (expected.list[1] as unknown) = {a: 2};
            assert.deepEqual(doc, expected);
            done();
        });

        it('should handle a trailing `.` character in the key path as part of the key rather than as a separate key level - single level', (done) => {
            setPath(doc, 'Account No.', '1');
            assert.deepEqual(doc, { 'Account No.': '1' });
            done();
        });

        it('should handle a trailing `.` character in the key path as part of the key rather than as a separate key level - multiple levels', (done) => {
            setPath(doc, 'user.Account No.', '1');
            assert.deepEqual(doc, { user: { 'Account No.': '1' } });
            done();
        });
    });
});
