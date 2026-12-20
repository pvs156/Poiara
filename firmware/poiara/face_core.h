#pragma once
// Face timing with no Arduino dependency, so the host tests can compile it.
#include <stdint.h>

static const uint32_t GLANCE_EVERY_MS = 7000, GLANCE_FOR_MS = 600;

/** How far the eyes look aside, in pixels: once every 7 s for 0.6 s, alternating sides. The OLED's eyes stay put. */
inline int glance_offset(uint32_t now_ms, int screen_w) {
  if (screen_w <= 128) return 0;
  if (now_ms % GLANCE_EVERY_MS < GLANCE_EVERY_MS - GLANCE_FOR_MS) return 0;
  int d = screen_w / 12;
  return (now_ms / GLANCE_EVERY_MS) % 2 ? -d : d;
}
