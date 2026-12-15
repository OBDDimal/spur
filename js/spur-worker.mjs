/** Web Worker that performs a single solver call for "spur-client.mjs". */
import * as spur from './spur.mjs';

self.onmessage = async ({ data: { method, args } }) => {
  try {
    self.postMessage({ result: await spur[method](...args) });
  } catch (error) {
    const { name, message, exitCode } = error;
    self.postMessage({ error: { name, message, exitCode } });
  }
};
