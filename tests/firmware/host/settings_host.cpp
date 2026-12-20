// Host-side check that the firmware's settings parser accepts what the browser writes.
// Usage: settings_host <file>  → prints "ok features=<n>" or "defaults".
#include <cstdio>
#include <vector>
#include <string>
#include "settings_core.h"

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  FILE* f = fopen(argv[1], "rb");
  if (!f) return 2;
  std::vector<uint8_t> buf;
  int c;
  while ((c = fgetc(f)) != EOF) buf.push_back((uint8_t)c);
  fclose(f);
  uint16_t len = 0;
  if (!parseSettingsHeader(buf.data(), buf.size(), &len)) {
    Settings s = defaults();
    printf("defaults sda=%d\n", s.pins.sda);
    return 0;
  }
  // Count the feature names the firmware knows (ArduinoJson does the real parse on the bot).
  std::string json((const char*)buf.data() + SETTINGS_HEADER, len);
  size_t a = json.find("\"features\":["), b = json.find(']', a);
  std::string arr = json.substr(a, b - a);
  int n = 0;
  for (int i = 0; i < F_COUNT; i++)
    if (arr.find(std::string("\"") + FEATURE_NAMES[i] + "\"") != std::string::npos) n++;
  printf("ok features=%d\n", n);
  return 0;
}
