# Convenience targets around the CMake build.
#   make          Native binary:        build/Release/spur
#   make js       WebAssembly module:   dist/          (needs Emscripten)
#   make test     Test the module:      needs Node.js 18+

JOBS        ?= $(shell nproc 2>/dev/null || sysctl -n hw.ncpu)
GMP_VERSION := 6.3.0
GMP_SHA256  := a3c2b80201b89e68616f4ad30bc66aee4927c3ce50e33929ca819d5c43538898
GMP_URL     ?= https://ftp.gnu.org/gnu/gmp/gmp-$(GMP_VERSION).tar.xz
DEPS        := $(CURDIR)/build/deps
GMP_TARBALL := $(DEPS)/gmp-$(GMP_VERSION).tar.xz
GMP_PREFIX  := $(DEPS)/gmp-wasm
GMP_LIB     := $(GMP_PREFIX)/lib/libgmpxx.a
JS_SOURCES  := $(wildcard js/*.mjs)

.PHONY: all native js test clean

all: native

native:
	cmake -S . -B build/Release -DCMAKE_BUILD_TYPE=Release
	cmake --build build/Release -j $(JOBS)

js: $(GMP_LIB)
	emcmake cmake -S . -B build/wasm -DCMAKE_BUILD_TYPE=Release \
		-DGMP_PREFIX="$(GMP_PREFIX)" -DCMAKE_RUNTIME_OUTPUT_DIRECTORY="$(CURDIR)/dist"
	cmake --build build/wasm -j $(JOBS)
	cp $(JS_SOURCES) dist/

test: js
	node --test test/*.test.mjs

$(GMP_TARBALL):
	mkdir -p $(DEPS)
	curl -fL -o $@.part $(GMP_URL)
	test "$$(cmake -E sha256sum $@.part | cut -d' ' -f1)" = "$(GMP_SHA256)"
	mv $@.part $@

# Portable C code only: GMP's assembly routines cannot target WebAssembly.
$(GMP_LIB): $(GMP_TARBALL)
	rm -rf $(DEPS)/gmp-$(GMP_VERSION) $(DEPS)/gmp-build
	tar -xf $(GMP_TARBALL) -C $(DEPS)
	mkdir -p $(DEPS)/gmp-build
	cd $(DEPS)/gmp-build && CC_FOR_BUILD=cc emconfigure ../gmp-$(GMP_VERSION)/configure \
		--host=none --disable-assembly --disable-shared --enable-cxx \
		--prefix="$(GMP_PREFIX)" CFLAGS=-O3 CXXFLAGS=-O3
	cd $(DEPS)/gmp-build && emmake $(MAKE) -j $(JOBS)
	cd $(DEPS)/gmp-build && emmake $(MAKE) install

clean:
	rm -rf build dist
