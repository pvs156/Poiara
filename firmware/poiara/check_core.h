#pragma once
// The bot's own checks: what `check.run` replies, and the button press counter.
// Plain C++ and ArduinoJson only (no Arduino.h), so the host test compiles it: tests/v1/h/host/check_host.cpp.
// The browser side is src/commission/device.ts; keep the two in step.
#include <stdint.h>
#include <ArduinoJson.h>

/** What the bot knows about itself at the moment it is asked. `ip` and `time` are empty when there is none. */
struct CheckFacts {
  bool wifi;
  char ip[16];
  bool clockSynced;
  char time[20];  // "2026-12-21 14:05:09", in the bot's own time zone
  uint32_t buttonPresses;
  uint32_t uptimeMs;
};

/** Short presses of the button since the bot started. */
struct CheckCounter {
  uint32_t presses;
};
static inline void checkReset(CheckCounter& c) { c.presses = 0; }
static inline void checkNotePress(CheckCounter& c) { c.presses++; }

/** Fills in the reply. Every field is always there. The two texts are copied: the reply is sent after the facts are gone. */
static inline void checkReply(CheckFacts& f, JsonObject out) {
  out["wifi"] = f.wifi;
  out["ip"] = static_cast<char*>(f.ip);
  out["clockSynced"] = f.clockSynced;
  out["time"] = static_cast<char*>(f.time);
  out["buttonPresses"] = f.buttonPresses;
  out["uptimeMs"] = f.uptimeMs;
}
