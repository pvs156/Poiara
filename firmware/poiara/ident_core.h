#pragma once
// Which robot this is, and what the browser may read and change over USB. Plain C++ and ArduinoJson only (no
// Arduino.h), so the host test compiles it: tests/v1/i/host/ident_host.cpp.
#include <stdlib.h>
#include "settings_core.h"
#include "link_core.h"

static const size_t IDENT_HOST_SIZE = 16;  // "poiara-e4f5"
static const size_t IDENT_AP_SIZE = 24;    // "Poiara-Setup-E4F5"

/** The last 4 hex digits of the MAC, upper case. `mac` is ESP.getEfuseMac(): the first byte of the MAC is the lowest. */
static inline void identSuffix(uint64_t mac, char out[5]) {
  snprintf(out, 5, "%02X%02X", (unsigned)((mac >> 32) & 0xFF), (unsigned)((mac >> 40) & 0xFF));
}

/** The robot's own name on the network, without ".local". Lower case, as host names are written. */
static inline void identHost(const char* suffix, char* out, size_t cap) {
  size_t n = (size_t)snprintf(out, cap, "poiara-%s", suffix);
  for (size_t i = 0; i < n && i < cap; i++)
    if (out[i] >= 'A' && out[i] <= 'Z') out[i] += 'a' - 'A';
}

/** The Wi-Fi network it opens while it is being set up. */
static inline void identSetupNetwork(const char* suffix, char* out, size_t cap) { snprintf(out, cap, "Poiara-Setup-%s", suffix); }

/** settings.get: every setting the robot runs with, except its device key. */
static inline void identGet(const Settings& s, LinkReply& r) {
  char* buf = (char*)malloc(SETTINGS_SIZE);
  size_t len = buf ? settingsToJson(s, buf, SETTINGS_SIZE) : 0;
  JsonDocument doc;
  bool ok = len && !deserializeJson(doc, (const char*)buf, len);
  if (buf) {
    memset(buf, 0, SETTINGS_SIZE);  // the key was in it
    free(buf);
  }
  if (!ok) {
    linkFail(r, "failed", "the settings could not be read");
    return;
  }
  doc.remove("device");
  r.out.set(doc.as<JsonObjectConst>());
}

/** True when `v` is text of min..max bytes with no control characters. */
static inline bool identText(JsonVariantConst v, size_t min, size_t max) {
  if (!v.is<const char*>()) return false;
  const char* s = v.as<const char*>();
  size_t n = strlen(s);
  for (size_t i = 0; i < n; i++)
    if ((unsigned char)s[i] < 0x20) return false;
  return n >= min && n <= max;
}

static inline bool identInt(JsonVariantConst v, int min, int max) { return v.is<int>() && v.as<int>() >= min && v.as<int>() <= max; }

/**
 * settings.set: changes the name, the time zone (a POSIX string), blink and nod, any of them, and saves. All of it or
 * nothing: any other key, or a value the robot can't use, refuses the whole request. Nod is clamped to the angles the
 * body was checked for. The features, the pins and the device key are never touched. Replies with the four values it
 * now holds. `save` writes S to flash; if it fails, the robot goes back to what it had.
 */
static inline void identSet(Settings& s, JsonVariantConst args, LinkReply& r, bool (*save)()) {
  if (s.unset) {
    linkFail(r, "not-set-up", "install from Poiara first");
    return;
  }
  int count = 0;
  bool nameOk = true, tzOk = true, blinkOk = true, nodOk = true;
  for (JsonPairConst kv : args.as<JsonObjectConst>()) {
    const char* k = kv.key().c_str();
    JsonVariantConst v = kv.value();
    count++;
    if (strcmp(k, "name") == 0) nameOk = identText(v, 1, sizeof(s.name) - 1);
    else if (strcmp(k, "tz") == 0) tzOk = identText(v, 3, sizeof(s.tz) - 1);
    else if (strcmp(k, "blink") == 0) blinkOk = identInt(v, 1, 60);
    else if (strcmp(k, "nod") == 0) nodOk = v.size() == 3 && v["min"].is<int>() && v["max"].is<int>() && identInt(v["every"], 0, 3600);
    else {
      linkFail(r, "not-allowed", "only name, tz, blink and nod can be set");
      return;
    }
  }
  const char* bad = !count ? "nothing to change" : !nameOk ? "name must be 1 to 24 bytes of text" : !tzOk ? "tz must be 3 to 63 bytes of text" : !blinkOk ? "blink must be 1 to 60 seconds" : !nodOk ? "nod needs min, max and every (0 to 3600 seconds)" : nullptr;
  if (bad) {
    linkFail(r, "bad-value", bad);
    return;
  }
  char name[sizeof(s.name)], tz[sizeof(s.tz)];
  copyStr(name, s.name, sizeof(name));
  copyStr(tz, s.tz, sizeof(tz));
  const int blink = s.blink;
  const NodCfg nod = s.nod;
  if (!args["name"].isNull()) copyStr(s.name, args["name"].as<const char*>(), sizeof(s.name));
  if (!args["tz"].isNull()) copyStr(s.tz, args["tz"].as<const char*>(), sizeof(s.tz));
  if (!args["blink"].isNull()) s.blink = args["blink"].as<int>();
  if (!args["nod"].isNull()) {
    s.nod = {args["nod"]["min"].as<int>(), args["nod"]["max"].as<int>(), args["nod"]["every"].as<int>()};
    clamp_nod(s.nod);
  }
  if (!save()) {
    copyStr(s.name, name, sizeof(s.name));
    copyStr(s.tz, tz, sizeof(s.tz));
    s.blink = blink;
    s.nod = nod;
    linkFail(r, "save-failed", "the settings could not be saved");
    return;
  }
  // Copies: the reply is written out after this returns.
  r.out["name"].set((char*)s.name);
  r.out["tz"].set((char*)s.tz);
  r.out["blink"] = s.blink;
  r.out["nod"]["min"] = s.nod.min;
  r.out["nod"]["max"] = s.nod.max;
  r.out["nod"]["every"] = s.nod.every;
}
