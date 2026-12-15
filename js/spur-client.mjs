/**
 * The functions of "spur.mjs", run in a Web Worker so that the page stays responsive.
 *
 * All additionally accept a "signal" option (an AbortSignal) to cancel a run.
 */
import { SpurError } from './spur-error.mjs';

export { SpurError };

export function count(cnf, { signal, ...options } = {}) {
  return call('count', [cnf, options], signal);
}

export function commonalities(cnf, { signal, ...options } = {}) {
  return call('commonalities', [cnf, options], signal);
}

export function sample(cnf, numSamples, { signal, ...options } = {}) {
  return call('sample', [cnf, numSamples, options], signal);
}

function call(method, args, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = new Worker(new URL('./spur-worker.mjs', import.meta.url), { type: 'module' });
    const settle = (callback, value) => {
      signal?.removeEventListener('abort', abort);
      worker.terminate();
      callback(value);
    };
    const abort = () => settle(reject, signal.reason);
    signal?.addEventListener('abort', abort);

    worker.onmessage = ({ data: { result, error } }) => {
      if (!error) return settle(resolve, result);
      const ErrorType = error.name === 'RangeError' ? RangeError : SpurError;
      settle(reject, new ErrorType(error.message, error.exitCode));
    };
    worker.onerror = (event) => settle(reject, new SpurError(event.message || 'Worker failed.'));
    worker.postMessage({ method, args });
  });
}
