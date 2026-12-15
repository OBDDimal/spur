# SPUR - Satisfying Perfectly Uniform Random Sampler

[![docs](https://readthedocs.org/projects/spur/badge/?version=latest)](http://spur.readthedocs.io/en/latest/?badge=latest)
[![docs](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/ZaydH/spur/blob/master/LICENSE)

**SPUR** - Published at the [SAT 2018 Conference](http://sat2018.azurewebsites.net/)  
**Winner of Best Student Paper**

**Title**: Fast Sampling of Perfectly Uniform Satisfying Assignments  
**Authors**: [Dimitris Achlioptas](https://users.soe.ucsc.edu/~optas/), [Zayd Hammoudeh](https://users.soe.ucsc.edu/~zayd/), and Panos Theodoropoulos

SPUR is a fast uniform SAT assignment sampler.  It was presented at SAT-2018.

# Building and Running the Binary

Run `make` in the root of this repository to build SPUR from source.  It requires CMake, Make and GMP, including its C++ bindings.

After building the binary files, SPUR can be run by calling from the command line:

`build/Release/spur -s <#Samples> -cnf <FormulaFile>`

where `<#Samples>` is the number of samples to collect (>=1) and `<FormulaFile>` is a path to Boolean CNF formula in DIMACS file format.

The full set of command line options are:
* `-cnf [cnf_file]` Path to the CNF file
* `-s [s]` 	 Number of models "s" to sample uniformly at random
* `-tp`    	 Forces two-pass sampling. (Only applicable when s=1)
* `-out [out_file]`  Path to write the specified samples, or the marginals
* `-no-sample-write` Disable writing the final samples to a file.
* `-count-only`	 Perform only model counting.  Disable sampling.
* `-marginals`	 Count models, and for each variable the models in which it is true.  Disables sampling.
* `-q`     	 Quiet mode
* `-v`     	 Verbose and trace mode
* `-d`     	 Debug mode
* `-t [s]` 	 Set time bound to s seconds
* `-cs [n]`	 Set max cache size to n MB (at least 32)

# JavaScript / WebAssembly

SPUR can also run entirely client-side.  `make js` builds an ES module into `dist/`; serve all of its files from the same directory.  The first build downloads GMP and compiles it for WebAssembly.

It requires [Emscripten](https://emscripten.org/), CMake, Make, M4 and curl.  `make test` additionally requires Node.js 18 or newer.

In a web page, use `spur-client.mjs`, which solves in a Web Worker:

```js
import { commonalities, count, sample } from './spur-client.mjs';

const cnf = 'p cnf 3 2\n1 2 0\n-1 3 0\n';
(await count(cnf)).count;                    // 4n (a BigInt)
(await sample(cnf, 5, { seed: 1 })).samples; // five strings such as "101"; character i is variable i+1

const result = await commonalities(cnf);
result.cardinalities;                        // [2n, 3n, 3n]: models in which variable i+1 is true
result.commonalities;                        // [0.5, 0.75, 0.75]: cardinality divided by count
```

`commonalities()` gets all variables from one run of the solver.  It takes longer and needs more memory than `count()`: about 1.6 times as long on a random 100-variable formula, and 4 times on a generated 1000-feature model.  The counts of subproblems that are still being solved are not covered by `cacheMB`.

On the command line, `-marginals` prints the same numbers, one `variable,cardinality` line per variable between `#START_MARGINALS` and `#END_MARGINALS`.  Add `-out [file]` to write them to a file.

All three functions accept these options:

* `seed` Makes results reproducible.
* `timeoutSeconds` Time limit for the solver.
* `cacheMB` Cache size from 32 to 4096.  The default is about 256.  A larger cache can be faster on hard formulas.
* `signal` An `AbortSignal` that cancels the run.

Solver failures raise `SpurError`.  Under Node.js, or inside a Web Worker of your own, import the same functions from `spur.mjs` (without `signal`).

# Dependencies

* **Operating System**: This software is only tested on Ubuntu Linux and Mac OS High Sierra. Additional operating systems, but functionality is not guaranteed nor implied.
* **C++ Version**: C++11
* **Libraries**:
  - [GNU Multiple Precision Library](https://gmplib.org/)

# Output Format

As explained in our paper, the generated witnesses are represented as tuples.  The first item in the tuple is an integer between 1 and the number of samples (inclusive); this number represents the number of witnesses entailed by this tuple.

The second item in the tuple is a variable assignment.  Variables are ordered from 1 to *N*, where *N* is the total number of variables.  Each variable is assigned to either "0", "1", or "\*".  Observe that the "\*" corresponds to an unconstrained variable that can be either "0" or "1".

**Example**: The tuple "3,10\*0\*" means that three witnesses are entailed by the assignment where variable one is 0b1, variables two and four are 0b0, while variables three and five can take either value.

# Python Libraries Available

Python libraries for running the SPUR binary are available upon request.  Email zayd.hammoudeh@gmail.com to request access.  Please include in the email request your name, email address, and institution.

# Special Thanks

The SPUR sampler is built on top of [sharpSAT](https://github.com/marcthurley/sharpSAT), which was developed by Marc Thurley.

