// Host-side check of the face's glance timing.
// Usage: face_host <screen_w> <now_ms>...  → prints glance_offset for each time, space-separated.
#include <cstdio>
#include <cstdlib>
#include "face_core.h"

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  int w = atoi(argv[1]);
  for (int i = 2; i < argc; i++) printf("%s%d", i > 2 ? " " : "", glance_offset((uint32_t)strtoul(argv[i], nullptr, 10), w));
  printf("\n");
  return 0;
}
