cmake_minimum_required (VERSION 3.10)
project (SPUR)

# MakeFile Option Explanation
# -Wall                     Enable all compiler warnings
# -O3                       Maximum compiler optimization
# -DNDEBUG                  Disable assert checking
# -g                        Produce debugging information
# -fno-omit-frame-pointer   Preserve the frame pointer for use with perf
set(CMAKE_CXX_FLAGS_DEBUG "${CMAKE_CXX_FLAGS_DEBUG} -std=c++11 -Wall")

set(CMAKE_CXX_FLAGS_RELEASE "${CMAKE_CXX_FLAGS_RELEASE} -std=c++11 -O3 -DNDEBUG -Wall")

set(CMAKE_CXX_FLAGS_PROFILING "${CMAKE_CXX_FLAGS_PROFILING} -std=c++11 -O3 -g
    -DNDEBUG -Wall -fno-omit-frame-pointer")

IF(UNIX)
  IF(APPLE)
    include_directories(/opt/local/include)
    include_directories(/opt/homebrew/include)
  ELSE(APPLE)


  ENDIF(APPLE)
ELSE(UNIX)

ENDIF(UNIX)

# GNU Multiprecision library
IF(EMSCRIPTEN)
  # A native GMP cannot be linked into WebAssembly.  "make js" builds one and passes its location.
  if(NOT GMP_PREFIX)
    message(FATAL_ERROR "Set -DGMP_PREFIX to a WebAssembly build of GMP, or run \"make js\".")
  endif()
  include_directories(${GMP_PREFIX}/include)
  set(GMP_LIB ${GMP_PREFIX}/lib/libgmp.a)
  set(GMPXX_LIB ${GMP_PREFIX}/lib/libgmpxx.a)
  # Warning raised by GMP's own header under recent Clang.
  add_compile_options(-Wno-deprecated-literal-operator)
ELSE(EMSCRIPTEN)
  find_library(GMP_LIB gmp)
  find_library(GMPXX_LIB gmpxx)
ENDIF(EMSCRIPTEN)

add_subdirectory(src)

add_executable (spur src/main.cpp)
# The GMP C++ bindings must precede the C library for static linking.
target_link_libraries (spur libSpur ${GMPXX_LIB} ${GMP_LIB})

IF(EMSCRIPTEN)
  # ES module that is instantiated once per solver run.  See js/spur.mjs.
  set_target_properties(spur PROPERTIES
    OUTPUT_NAME spur-core
    SUFFIX .mjs
    LINK_FLAGS "-sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker,node \
-sINVOKE_RUN=0 -sEXIT_RUNTIME=1 -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,callMain \
-sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=32MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=5MB")
ENDIF(EMSCRIPTEN)
