/** Raised when SPUR rejects its input, times out or runs out of memory. */
export class SpurError extends Error {
  constructor(message, exitCode) {
    super(message);
    this.name = 'SpurError';
    this.exitCode = exitCode;
  }
}
