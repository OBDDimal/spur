/**
 * JavaScript interface to the SPUR WebAssembly build.
 *
 * These functions block the calling thread while solving.  In a web page, import the same
 * functions from "spur-client.mjs" instead, which runs them in a Web Worker.
 */
import createSpurCore from './spur-core.mjs';
import { SpurError } from './spur-error.mjs';

export { SpurError };

const CNF_PATH = '/formula.cnf';
const OUTPUT_PATH = '/output.txt';
const EXIT_TIMEOUT = 128;
const INT32_MAX = 0x7fffffff;

/**
 * Counts the satisfying assignments of a formula.
 *
 * @param {string | Uint8Array} cnf Formula in DIMACS format.
 * @param {{seed?: number, timeoutSeconds?: number, cacheMB?: number}} [options]
 * @returns {Promise<{count: bigint}>}
 */
export async function count(cnf, options = {}) {
  const { stdout } = await run(cnf, ['-count-only', ...commonArgs(options)]);
  const header = stdout.findIndex((line) => line.startsWith('# solutions'));
  if (header < 0) throw new SpurError('SPUR did not report a model count.');
  return { count: BigInt(stdout[header + 1].trim()) };
}

/**
 * Counts, for every variable, the satisfying assignments in which it is true.  In feature model
 * terms: the cardinality and commonality of every feature, from a single run of the solver.
 *
 * @param {string | Uint8Array} cnf Formula in DIMACS format.
 * @param {{seed?: number, timeoutSeconds?: number, cacheMB?: number}} [options]
 * @returns {Promise<{count: bigint, cardinalities: bigint[], commonalities: number[]}>}
 *     Index i belongs to variable i+1.  A commonality is the cardinality divided by the count,
 *     and NaN if the formula is unsatisfiable.
 */
export async function commonalities(cnf, options = {}) {
  // Through a file: collecting this much text from "print" takes many times its size in memory.
  const args = ['-marginals', '-q', '-out', OUTPUT_PATH, ...commonArgs(options)];
  const { core } = await run(cnf, args);
  const lines = readOutput(core).split('\n');
  const start = lines.indexOf('#START_MARGINALS');
  const end = lines.indexOf('#END_MARGINALS');
  if (start < 0 || end < 0) throw new SpurError('Unable to parse the output of SPUR.');

  const [total, ...rows] = lines.slice(start + 1, end).map((line) => BigInt(line.split(',')[1]));
  const totalDigits = total.toString().length;
  return {
    count: total,
    cardinalities: rows,
    commonalities: rows.map((n) => ratio(n, total, totalDigits)),
  };
}

/** Divides two BigInts of any size, where 0 <= part <= total. */
function ratio(part, total, totalDigits) {
  if (total === 0n) return NaN;
  if (part === 0n) return 0;
  // Scale so that the integer quotient keeps at least 20 digits, however small the ratio.
  const digits = totalDigits - part.toString().length + 20;
  return Number(`${(part * 10n ** BigInt(digits)) / total}e-${digits}`);
}

/**
 * Draws satisfying assignments uniformly at random, with replacement.
 *
 * @param {string | Uint8Array} cnf Formula in DIMACS format.
 * @param {number} numSamples Number of assignments to draw.
 * @param {{seed?: number, timeoutSeconds?: number, cacheMB?: number}} [options] A seed makes
 *     the result reproducible.
 * @returns {Promise<{count: bigint, samples: string[],
 *     cubes: {multiplicity: number, assignment: string}[]}>}
 *     "samples" holds one string of "0" and "1" per draw, where character i is variable i+1;
 *     it is empty if the formula is unsatisfiable.  "cubes" is SPUR's compact form, in which
 *     "*" marks a variable that each of the "multiplicity" draws sets independently.
 */
export async function sample(cnf, numSamples, options = {}) {
  checkInteger('numSamples', numSamples, 1, INT32_MAX);
  const args = ['-s', String(numSamples), '-q', '-out', OUTPUT_PATH, ...commonArgs(options)];
  const { core } = await run(cnf, args);
  const { total, cubes } = parseSamples(readOutput(core));
  return { count: total, samples: expand(cubes, randomSource(options.seed)), cubes };
}

function checkInteger(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}.`);
  }
}

function commonArgs({ seed, timeoutSeconds, cacheMB }) {
  const args = [];
  const add = (flag, name, value, min, max) => {
    if (value === undefined) return;
    checkInteger(name, value, min, max);
    args.push(flag, String(value));
  };
  add('-seed', 'seed', seed, 0, INT32_MAX);
  add('-t', 'timeoutSeconds', timeoutSeconds, 1, INT32_MAX);
  add('-cs', 'cacheMB', cacheMB, 32, 4096);
  return args;
}

/** Runs the SPUR command line in a fresh WebAssembly instance, as SPUR keeps global state. */
async function run(cnf, args) {
  const stdout = [];
  const stderr = [];
  const core = await createSpurCore({
    print: (line) => stdout.push(line),
    printErr: (line) => stderr.push(line),
  });
  core.FS.writeFile(CNF_PATH, cnf);

  // Under Node.js, Emscripten's exit() also sets the exit code of the host process.
  const hostExitCode = globalThis.process?.exitCode;
  let exitCode;
  try {
    exitCode = core.callMain(['-cnf', CNF_PATH, ...args]);
  } catch (error) {
    throw new SpurError(`SPUR crashed, possibly out of memory: ${error?.message ?? error}`);
  } finally {
    if (globalThis.process) globalThis.process.exitCode = hostExitCode;
  }

  if (exitCode === EXIT_TIMEOUT) throw new SpurError('SPUR exceeded its time limit.', exitCode);
  if (exitCode !== 0) {
    const message = stderr.join('\n').replace(/\x1b\[[0-9;]*m/g, '').trim();
    throw new SpurError(message || `SPUR exited with code ${exitCode}.`, exitCode);
  }
  return { core, stdout };
}

function readOutput(core) {
  return core.FS.readFile(OUTPUT_PATH, { encoding: 'utf8' });
}

function parseSamples(output) {
  const lines = output.split('\n');
  const total = lines.find((line) => line.startsWith('tot_num_models,'));
  const start = lines.indexOf('#START_SAMPLES');
  const end = lines.indexOf('#END_SAMPLES');
  if (total === undefined || start < 0 || end < 0) {
    throw new SpurError('Unable to parse the output of SPUR.');
  }
  const cubes = lines.slice(start + 1, end)
    .filter((line) => line !== 'UNSAT')
    .map((line) => {
      const [multiplicity, assignment] = line.split(',');
      return { multiplicity: Number(multiplicity), assignment };
    });
  return { total: BigInt(total.split(',')[1]), cubes };
}

/** Returns a function producing uniform 32-bit integers. */
function randomSource(seed) {
  if (seed === undefined) {
    const buffer = new Uint32Array(1024);
    let next = buffer.length;
    return () => {
      if (next === buffer.length) {
        crypto.getRandomValues(buffer);
        next = 0;
      }
      return buffer[next++];
    };
  }
  // SplitMix32
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  };
}

/** Turns cubes into individual assignments in random order. */
function expand(cubes, random) {
  const samples = [];
  for (const { multiplicity, assignment } of cubes) {
    for (let i = 0; i < multiplicity; i++) {
      samples.push(assignment.replace(/\*/g, () => (random() >>> 31 ? '1' : '0')));
    }
  }
  // SPUR groups equal cubes together, so shuffle to make every prefix a uniform sample.
  for (let i = samples.length - 1; i > 0; i--) {
    const limit = 0x100000000 - (0x100000000 % (i + 1));
    let r = random();
    while (r >= limit) r = random();
    const j = r % (i + 1);
    [samples[i], samples[j]] = [samples[j], samples[i]];
  }
  return samples;
}
