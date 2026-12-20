// node scripts/check-limit.mjs
import assert from 'node:assert/strict';
import { MAX_PER_PERSON, MAX_TOTAL, spend } from '../api/_limit.ts';

let u;
for (let i = 0; i < MAX_PER_PERSON; i++) u = spend(u, 'a', 'lunes');
assert.equal(u.people.a, MAX_PER_PERSON);
assert.equal(spend(u, 'a', 'lunes'), 'person');
assert.equal(spend(u, 'b', 'lunes').total, MAX_PER_PERSON + 1);
for (let i = u.total; i < MAX_TOTAL; i++) u = spend(u, `p${i}`, 'lunes');
assert.equal(spend(u, 'nuevo', 'lunes'), 'total');
assert.deepEqual(spend(u, 'a', 'martes'), { day: 'martes', total: 1, people: { a: 1 } });
console.log('límite ok');
