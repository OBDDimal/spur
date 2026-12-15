# Changelog

## Unreleased

### Added

* WebAssembly build of SPUR for client-side JavaScript: `make js` writes an ES module to `dist/`.
  It downloads GMP 6.3.0, verifies its checksum and compiles it for WebAssembly.  The cache is
  limited to about 256 MB unless the `cacheMB` option says otherwise.
* JavaScript functions `count()` and `sample()`.  `spur-client.mjs` runs them in a Web Worker with
  cancellation through an `AbortSignal`; `spur.mjs` runs them in the calling thread.
* Top-level `Makefile` with the targets `native` (default), `js`, `test` and `clean`.
* Tests for the JavaScript module (`make test`).
* Cardinality and commonality of every variable from a single run: the `-marginals` option, which
  writes to the terminal or to the `-out` file, and `commonalities()` in JavaScript.

### Changed

* The minimum CMake version is now 3.10.
* A maximum cache size (`-cs`) below 32 MB is raised to 32 MB.
* A `%` in a CNF file, as found at the end of SATLIB files, ends the formula.

### Fixed

* `-count-only` read from an empty list, which aborted debug builds that check container access.
* Compilation failed on recent GCC versions because `<cstdint>` was not included.
* Configuration failed on CMake 4.
* A small maximum cache size (about 20 MB or less) could cause a segmentation fault.
* An empty clause was ignored instead of making the formula unsatisfiable, giving a wrong count.
* All but the first of several clauses on one line were ignored, giving a wrong count.
* A literal larger than the declared variable count caused a segmentation fault.  It is now
  reported as an invalid CNF file, as is a clause that cannot be parsed.

### Removed

* `build.sh` and `setupdev.sh`.  Run `make` instead; the binary is still `build/Release/spur`.
  For a debug or profiling build, pass `-DCMAKE_BUILD_TYPE=Debug` or `Profiling` to CMake.
