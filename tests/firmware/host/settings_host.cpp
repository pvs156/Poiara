// Host-side check that the firmware's settings code reads what the browser writes, and writes it back unchanged.
// Usage: settings_host <in> [<out>]  → prints "ok <start-up line>" or "unset <start-up line>".
// With <out>, re-encodes through settingsToJson (the path save_settings() takes on the bot) into <out>.
#include <cstdio>
#include <vector>
#include "settings_core.h"

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  FILE* f = fopen(argv[1], "rb");
  if (!f) return 2;
  std::vector<uint8_t> buf;
  int c;
  while ((c = fgetc(f)) != EOF) buf.push_back((uint8_t)c);
  fclose(f);
  char line[300];
  uint16_t len = 0;
  Settings s;
  if (!parseSettingsHeader(buf.data(), buf.size(), &len) || !settingsFromJson((const char*)buf.data() + SETTINGS_HEADER, len, &s)) {
    startupLine(nullptr, "dev", line, sizeof(line));
    printf("unset %s\n", line);
    return 0;
  }
  startupLine(&s, "dev", line, sizeof(line));
  printf("ok %s\n", line);
  if (argc > 2) {
    static uint8_t img[SETTINGS_SIZE];
    if (!settingsImage(s, img)) return 3;
    FILE* o = fopen(argv[2], "wb");
    if (!o) return 2;
    fwrite(img, 1, SETTINGS_SIZE, o);
    fclose(o);
  }
  return 0;
}
