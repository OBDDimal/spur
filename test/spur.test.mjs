import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commonalities, count, sample, SpurError } from '../dist/spur.mjs';

const dimacs = (numVars, clauses) =>
  `p cnf ${numVars} ${clauses.length}\n${clauses.map((c) => `${c.join(' ')} 0`).join('\n')}\n`;

const satisfies = (bits, clauses) =>
  clauses.every((c) => c.some((lit) => bits[Math.abs(lit) - 1] === (lit > 0 ? '1' : '0')));

/** Every satisfying assignment, by exhaustive search. */
function models(numVars, clauses) {
  const found = [];
  for (let m = 0; m < 2 ** numVars; m++) {
    const bits = Array.from({ length: numVars }, (_, i) => String((m >> i) & 1)).join('');
    if (satisfies(bits, clauses)) found.push(bits);
  }
  return found;
}

function randomFormula(seed, numVars, numClauses) {
  let state = seed;
  const next = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 16) % n;
  };
  return Array.from({ length: numClauses }, () => {
    const vars = new Set();
    while (vars.size < 3) vars.add(1 + next(numVars));
    return [...vars].map((v) => (next(2) ? v : -v));
  });
}

test('counts and samples agree with exhaustive search', async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const clauses = randomFormula(seed, 14, 20 + 3 * seed);
    const expected = models(14, clauses).length;
    const cnf = dimacs(14, clauses);
    assert.equal((await count(cnf)).count, BigInt(expected), `formula ${seed}`);

    const result = await sample(cnf, 50, { seed });
    assert.equal(result.count, BigInt(expected), `formula ${seed}`);
    assert.equal(result.samples.length, expected ? 50 : 0, `formula ${seed}`);
    for (const bits of result.samples) assert.ok(satisfies(bits, clauses), `formula ${seed}`);
  }
});

test('samples are uniform', async () => {
  // Two independent blocks and a free variable, to exercise component splits and "*".
  const clauses = [[1, 2, 3], [-1, -2], [4, 5], [-4, 6]];
  const all = models(7, clauses);
  const draws = 1000 * all.length;
  const { samples } = await sample(dimacs(7, clauses), draws, { seed: 3 });
  const seen = new Map(all.map((m) => [m, 0]));
  for (const bits of samples) seen.set(bits, seen.get(bits) + 1);
  assert.equal(seen.size, all.length);
  const chiSquare = [...seen.values()].reduce((sum, n) => sum + (n - 1000) ** 2 / 1000, 0);
  // Far beyond any plausible value for a uniform sampler with this many degrees of freedom.
  const df = all.length - 1;
  assert.ok(chiSquare < df + 5 * Math.sqrt(2 * df), `chi-square ${chiSquare}, df ${df}`);
});

test('a seed makes results reproducible', async () => {
  const cnf = dimacs(30, randomFormula(5, 30, 60));
  const first = await sample(cnf, 100, { seed: 42 });
  assert.deepEqual(await sample(cnf, 100, { seed: 42 }), first);
  assert.notDeepEqual((await sample(cnf, 100, { seed: 43 })).samples, first.samples);
  assert.notDeepEqual((await sample(cnf, 100)).samples, (await sample(cnf, 100)).samples);
});

test('counts beyond 64 bits', async () => {
  const clauses = Array.from({ length: 40 }, (_, i) => [3 * i + 1, 3 * i + 2, 3 * i + 3]);
  assert.equal((await count(dimacs(120, clauses))).count, 7n ** 40n);
});

test('the smallest accepted cache size works', async () => {
  const cnf = dimacs(80, randomFormula(11, 80, 190));
  assert.deepEqual(await count(cnf, { cacheMB: 32 }), await count(cnf));
});

test('unsatisfiable formulas', async () => {
  for (const cnf of ['p cnf 1 2\n1 0\n-1 0\n', 'p cnf 2 2\n1 2 0\n0\n']) {
    assert.equal((await count(cnf)).count, 0n);
    assert.deepEqual(await sample(cnf, 4), { count: 0n, samples: [], cubes: [] });
  }
});

test('DIMACS layout variations', async () => {
  const cases = [
    ['p cnf 2 2\n1 0 2 0\n', 1n], // two clauses on one line
    ['p cnf 3 1\n1 2\n3 0\n', 7n], // one clause over two lines
    ['c comment\np cnf 2 1\nc\n1 2 0 c trailing\n', 3n],
    ['p cnf 3 2\n1 -1 0\n2 0\n%\n0\n', 4n], // tautology and SATLIB trailer
  ];
  for (const [cnf, expected] of cases) {
    assert.equal((await count(cnf)).count, expected, JSON.stringify(cnf));
  }
});

test('invalid input is reported', async () => {
  for (const cnf of ['hello\n', 'p cnf 2 1\n1 500000 0\n', 'p cnf 2 1\n1 x 0\n']) {
    await assert.rejects(count(cnf), SpurError, JSON.stringify(cnf));
  }
  await assert.rejects(sample('p cnf 1 0\n', 0), RangeError);
});

function expectedCardinalities(numVars, clauses) {
  const all = models(numVars, clauses);
  return Array.from({ length: numVars }, (_, i) => BigInt(all.filter((m) => m[i] === '1').length));
}

test('cardinalities agree with exhaustive search', async () => {
  for (let seed = 1; seed <= 150; seed++) {
    // Few clauses give free variables and independent parts, many give propagation and conflicts.
    const numVars = 6 + (seed % 9);
    const clauses = randomFormula(seed, numVars, 1 + (seed % (4 * numVars)))
      .map((clause, i) => clause.slice(0, i % 7 === 0 ? 1 + (seed % 2) : 2 + ((i + seed) % 2)));
    const result = await commonalities(dimacs(numVars, clauses));
    const expected = expectedCardinalities(numVars, clauses);
    assert.equal(result.count, BigInt(models(numVars, clauses).length), `formula ${seed}`);
    assert.deepEqual(result.cardinalities, expected, `formula ${seed}`);
  }
});

test('cardinalities agree with one conditional count per variable', async () => {
  const numVars = 40;
  const clauses = randomFormula(21, numVars, 90);
  const result = await commonalities(dimacs(numVars, clauses), { cacheMB: 32 });
  assert.equal(result.count, (await count(dimacs(numVars, clauses))).count);
  for (let v = 1; v <= numVars; v++) {
    const forced = await count(dimacs(numVars, [...clauses, [v]]));
    assert.equal(result.cardinalities[v - 1], forced.count, `variable ${v}`);
  }
});

test('commonalities of a small feature model', async () => {
  // 1 is the root, 2 is mandatory, 3 is optional, 4 and 5 are alternatives below 3, 6 is dead.
  const clauses = [[1], [-2, 1], [-1, 2], [-3, 1], [-4, 3], [-5, 3], [-3, 4, 5], [-4, -5], [-6]];
  const result = await commonalities(dimacs(6, clauses));
  assert.equal(result.count, 3n);
  assert.deepEqual(result.cardinalities, [3n, 3n, 2n, 1n, 1n, 0n]);
  assert.deepEqual(result.commonalities, [1, 1, 2 / 3, 1 / 3, 1 / 3, 0]);
});

test('cardinalities beyond 64 bits and without models', async () => {
  const clauses = Array.from({ length: 40 }, (_, i) => [3 * i + 1, 3 * i + 2, 3 * i + 3]);
  const big = await commonalities(dimacs(120, clauses));
  assert.equal(big.count, 7n ** 40n);
  assert.deepEqual(big.cardinalities, Array(120).fill(4n * 7n ** 39n));
  assert.equal(big.commonalities[0], 4 / 7);

  for (const cnf of ['p cnf 2 2\n1 0\n-1 0\n', 'p cnf 2 2\n1 2 0\n0\n']) {
    const none = await commonalities(cnf);
    assert.equal(none.count, 0n);
    assert.deepEqual(none.cardinalities, [0n, 0n]);
    assert.deepEqual(none.commonalities, [NaN, NaN]);
  }
});
