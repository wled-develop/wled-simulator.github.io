// Force-included before every source of the test firmware: effects read random numbers from a fixed
// sequence instead of the hardware register. The WLED sources stay untouched.
#pragma once
#ifdef __cplusplus
#include <stdint.h>
#include "soc/wdev_reg.h"
extern "C" const volatile uint32_t *parity_rand();
#undef WDEV_RND_REG
#undef REG_READ // the original evaluates its argument several times and would skip random numbers
#define REG_READ(_r) (*(volatile uint32_t *)(_r))
#define WDEV_RND_REG ((uint32_t)parity_rand())
#endif
