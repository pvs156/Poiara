// Host-side check of the servo clamp. Usage: nod_host consts | parse <json> | clamp <min> <max> <every>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "settings_core.h"

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  if (!strcmp(argv[1], "consts")) {
    printf("%d %d\n", SERVO_SAFE_MIN, SERVO_SAFE_MAX);
    return 0;
  }
  if (!strcmp(argv[1], "parse") && argc > 2) {
    Settings s;
    if (!settingsFromJson(argv[2], strlen(argv[2]), &s)) return 3;
    printf("%d %d %d\n", s.nod.min, s.nod.max, s.nod.every);
    return 0;
  }
  if (!strcmp(argv[1], "clamp") && argc > 4) {
    NodCfg n = {atoi(argv[2]), atoi(argv[3]), atoi(argv[4])};
    clamp_nod(n);
    printf("%d %d %d\n", n.min, n.max, n.every);
    return 0;
  }
  return 2;
}
