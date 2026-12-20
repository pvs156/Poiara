#pragma once
// Plain C++ (no Arduino): the settings image header, shared with the host test in tests/firmware/host.
// Layout must match src/firmware/settings.ts: "PSET" · version 1 · JSON length (u16 LE) · CRC32 (u32 LE) · JSON · 0xFF.
#include <stdint.h>
#include <stddef.h>
#include <string.h>

static const size_t SETTINGS_SIZE = 4096;
static const size_t SETTINGS_HEADER = 11;

enum Feature : uint8_t { F_CLOCK, F_REMINDERS, F_FACE, F_ALARM_SOUND, F_DISMISS_BUTTON, F_NOD, F_COUNT };
static const char* const FEATURE_NAMES[F_COUNT] = {"clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"};

struct Pins { int sda, scl, buzzer, button, servo; };
struct NodCfg { int min, max, every; };

struct Settings {
  bool features[F_COUNT];
  Pins pins;
  char tz[64];
  char name[25];
  NodCfg nod;
  int blink;
  /** True when the partition was empty or broken and these are the safe defaults. */
  bool unset;
  bool has(Feature f) const { return features[f]; }
};

static uint32_t settings_crc32(const uint8_t* p, size_t n) {
  uint32_t c = 0xFFFFFFFFu;
  for (size_t i = 0; i < n; i++) {
    c ^= p[i];
    for (int k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
  }
  return c ^ 0xFFFFFFFFu;
}

/** Checks magic, version and CRC; on success writes the JSON length to *len. */
static bool parseSettingsHeader(const uint8_t* b, size_t n, uint16_t* len) {
  if (n < SETTINGS_HEADER || memcmp(b, "PSET", 4) != 0 || b[4] != 1) return false;
  uint16_t l = (uint16_t)(b[5] | (b[6] << 8));
  if (l == 0 || l > SETTINGS_SIZE - SETTINGS_HEADER || SETTINGS_HEADER + l > n) return false;
  uint32_t want = (uint32_t)b[7] | ((uint32_t)b[8] << 8) | ((uint32_t)b[9] << 16) | ((uint32_t)b[10] << 24);
  if (settings_crc32(b + SETTINGS_HEADER, l) != want) return false;
  *len = l;
  return true;
}

/** Display only, standard pins: what a bot with no (or broken) settings runs. */
static Settings defaults() {
  Settings s;
  memset(&s, 0, sizeof(s));
  s.pins = {8, 9, -1, -1, -1};
  strcpy(s.tz, "UTC0");
  strcpy(s.name, "Poiara");
  s.nod = {70, 110, 0};
  s.blink = 5;
  s.unset = false;
  return s;
}
