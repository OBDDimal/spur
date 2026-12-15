/**
 * marginals.h
 *
 * Purpose: Per-variable model counts, computed alongside the model count when "-marginals" is
 * given.
 *
 * This software may be modified and distributed under the terms of the MIT license.  See the
 * LICENSE file for details.
 */

#ifndef MARGINALS_H_
#define MARGINALS_H_

#include <gmpxx.h>

#include <memory>
#include <utility>
#include <vector>

#include "primitive_types.h"

/**
 * Model counts of a solved subformula.  Immutable once built, so the cache and the decision
 * stack can share it.
 *
 * The per-variable counts are large numbers that repeat for many variables, so each is stored
 * once and referred to by index.
 */
struct Marginals {
  /** Number of models of the subformula. */
  mpz_class count;
  /** Counts that the entries of true_counts refer to. */
  std::vector<mpz_class> values;
  /**
   * For each variable, the index in values of the number of models in which it is true.
   * Variables that are never true are omitted.
   */
  std::vector<std::pair<uint32_t, uint32_t>> true_counts;

  uint64_t SizeInBytes() const {
    uint64_t bytes = sizeof(Marginals) + count.get_mpz_t()->_mp_alloc * sizeof(mp_limb_t)
        + values.capacity() * sizeof(mpz_class)
        + true_counts.capacity() * sizeof(true_counts[0]);
    for (const auto &value : values)
      bytes += value.get_mpz_t()->_mp_alloc * sizeof(mp_limb_t);
    return bytes;
  }
};

/** Counts of one completed branch, in the same indexed form. */
struct BranchCounts {
  /** Entry 0 is zero. */
  std::vector<mpz_class> values;
  /** Index in values for each variable of the component, in the component's order. */
  std::vector<uint32_t> ids;
};

typedef std::shared_ptr<const Marginals> MarginalsPtr;

/**
 * Maps the pair of branch counts of a variable to the index of their sum.  Its memory is reused,
 * as one is needed for every solved subformula, and most are small.
 */
class SumIndex {
 public:
  /** Forgets all pairs, and makes room for at most max_pairs of them. */
  void reset(size_t max_pairs) {
    size_t size = 4;
    while (size < 2 * max_pairs)
      size *= 2;
    if (size > slots_.size())
      slots_.resize(size);
    mask_ = size - 1;
    generation_++;
  }
  /**
   * @param key Pair of branch counts.
   * @param added Set to true if the key is new.
   * @return Reference to the index stored for the key, to be assigned if it is new.
   */
  uint32_t &find(uint64_t key, bool &added) {
    size_t i = ((key * 0x9E3779B97F4A7C15ULL) >> 32) & mask_;
    while (slots_[i].generation == generation_ && slots_[i].key != key)
      i = (i + 1) & mask_;
    added = slots_[i].generation != generation_;
    slots_[i].generation = generation_;
    slots_[i].key = key;
    return slots_[i].index;
  }

 private:
  struct Slot {
    uint64_t key = 0;
    uint64_t generation = 0;
    uint32_t index = 0;
  };
  std::vector<Slot> slots_;
  size_t mask_ = 0;
  uint64_t generation_ = 0;
};

#endif  // MARGINALS_H_
