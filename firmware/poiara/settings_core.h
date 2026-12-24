#pragma once
// Plain C++ (ArduinoJson only, no Arduino.h): the settings image, shared with the host test in tests/firmware/host.
// Layout must match src/firmware/settings.ts: "PSET" · version 1 · JSON length (u16 LE) · CRC32 (u32 LE) · JSON · 0xFF.
// Every field after `blink` is optional; a missing one means "not fitted", so older images still work.
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <new>
#include <ArduinoJson.h>
#include "behavior_core.h"

static const size_t SETTINGS_SIZE = 4096;
static const size_t SETTINGS_HEADER = 11;

// Order matches FEATURE_IDS in src/model/ids.ts.
enum Feature : uint8_t { F_CLOCK, F_REMINDERS, F_FACE, F_ALARM_SOUND, F_DISMISS_BUTTON, F_NOD, F_SPEECH, F_VOICE, F_COUNT };
static const char* const FEATURE_NAMES[F_COUNT] = {"clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod", "speech", "voice"};

enum Display : uint8_t { D_NONE, D_OLED, D_IPS, D_IPS24, D_ILI24 };

/** The colour screens: the same six pins, another driver chip, size or both. */
static inline bool displayIsTft(Display d) { return d == D_IPS || d == D_IPS24 || d == D_ILI24; }

/**
 * How the picture was corrected on the bot's own page, one bit each. Modules sold under one name come with their panel
 * glued on either way round, or with red and blue wired the other way.
 */
enum ScreenLook : uint8_t { LOOK_TURNED = 1, LOOK_MIRRORED = 2, LOOK_SWAPPED = 4, LOOK_NEGATIVE = 8, LOOK_ALL = 15 };

struct Pins { int sda, scl, buzzer, button, servo; };
struct TftPins { int sck, mosi, cs, dc, rst, bl; };
struct AmpPins { int bclk, lrc, din; };
/** lr: held low, for a microphone whose L/R select goes to a pin instead of GND. */
struct MicPins { int sck, ws, sd, lr; };
struct NodCfg { int min, max, every; };

// The servo angles the nod geometry was checked for: 90 +/- 20. Keep in step with SERVO_SAFE in src/firmware/settings.ts.
#define SERVO_SAFE_MIN 70
#define SERVO_SAFE_MAX 110

/** Clamps each end into SERVO_SAFE_MIN..MAX, then swaps if min ended up above max. `every` is left alone. */
static void clamp_nod(NodCfg& n) {
  int a = n.min < SERVO_SAFE_MIN ? SERVO_SAFE_MIN : (n.min > SERVO_SAFE_MAX ? SERVO_SAFE_MAX : n.min);
  int b = n.max < SERVO_SAFE_MIN ? SERVO_SAFE_MIN : (n.max > SERVO_SAFE_MAX ? SERVO_SAFE_MAX : n.max);
  n.min = a < b ? a : b;
  n.max = a < b ? b : a;
}

struct Settings {
  bool features[F_COUNT];
  Pins pins;
  char tz[64];
  char name[25];
  NodCfg nod;
  int blink;
  char body[16];
  Display display;
  /** ScreenLook bits. 0 is how the screen's maker says it should be driven. */
  uint8_t look;
  TftPins tft;
  AmpPins amp;
  MicPins mic;
  /** The site's origin, for voice and speech. */
  char server[96];
  /** The bot's device key. Never print it. */
  char device[48];
  /** True when the partition was empty or broken and these are the safe defaults. */
  bool unset;
  /**
   * The behavior rules and quiet hours, or nullptr when the image has none. On the heap: they are about 6 KB, more
   * than the stack has room for. A copy of these settings shares them. They are read once per start and never freed.
   */
  BehRules* beh;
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

/** Copies as much as fits. A text that is too long is cut between two letters: half a letter is not valid UTF-8. */
static void copyStr(char* dst, const char* src, size_t cap) {
  if (!cap) return;
  size_t n = src ? strlen(src) : 0;
  if (n >= cap)
    for (n = cap - 1; n && ((uint8_t)src[n] & 0xC0) == 0x80;) n--;
  if (n) memcpy(dst, src, n);
  dst[n] = 0;
}

/** Display only, standard pins: what a bot with no (or broken) settings runs. */
static void setDefaults(Settings& s) {
  memset(&s, 0, sizeof(s));
  s.pins = {8, 9, -1, -1, -1};
  copyStr(s.tz, "UTC0", sizeof(s.tz));
  copyStr(s.name, "Poiara", sizeof(s.name));
  s.nod = {70, 110, 0};
  s.blink = 5;
  s.display = D_OLED;
  s.tft = {-1, -1, -1, -1, -1, -1};
  s.amp = {-1, -1, -1};
  s.mic = {-1, -1, -1, -1};
  s.unset = false;
}

// ---- The behavior rules, as src/behavior/image.ts writes them ----
//   "beh": { "q": [from, to], "r": [ { "i": id, "w": s|a|e|b|r, "t": from, "u": to, "n": every, "d": day bits, "x": [actions] } ] }
//   an action is "m" and its text, or h (happy), c (chime), a (alarm), n (nod)
static const char BEH_WHENS[] = "saebr";  // in BehWhen's order
static const char BEH_DOS[] = "mhcan";    // in BehDo's order

/** A minute of the day from JSON, or -1. */
static int behMinute(JsonVariantConst v) {
  int m = v | -1;
  return m >= 0 && m < BEH_DAY ? m : -1;
}

/** One rule; false when it makes no sense on this firmware, and it is then left out alone. */
static bool behRuleFromJson(JsonObjectConst o, BehRule& r) {
  const char* id = o["i"] | "";
  const char* w = o["w"] | "";
  const char* when = w[0] && !w[1] ? strchr(BEH_WHENS, w[0]) : nullptr;
  if (!id[0] || !when) return false;
  memset(&r, 0, sizeof(r));
  copyStr(r.id, id, sizeof(r.id));
  r.when = (uint8_t)(when - BEH_WHENS);
  if (r.when == BEH_AT || r.when == BEH_EVERY) {
    int from = behMinute(o["t"]), to = r.when == BEH_EVERY ? behMinute(o["u"]) : 0, every = r.when == BEH_EVERY ? (o["n"] | 0) : 0;
    if (from < 0 || to < 0 || (r.when == BEH_EVERY && (every < 1 || every > BEH_DAY))) return false;
    r.from = from, r.to = to, r.every = every;
    r.days = (uint8_t)((o["d"] | 0) & 0x7F);
  }
  for (JsonVariantConst v : o["x"].as<JsonArrayConst>()) {
    const char* x = v | "";
    const char* kind = x[0] ? strchr(BEH_DOS, x[0]) : nullptr;
    if (!kind || r.actionCount >= BEH_MAX_ACTIONS) continue;
    BehAction& a = r.actions[r.actionCount++];
    a.kind = (uint8_t)(kind - BEH_DOS);
    if (a.kind == BEH_MESSAGE) copyStr(a.text, x + 1, sizeof(a.text));
  }
  return r.actionCount > 0;
}

/** The rules in these settings, on the heap, or nullptr when there are none (or no memory for them). */
static BehRules* behFromJson(JsonObjectConst o) {
  JsonArrayConst q = o["q"].as<JsonArrayConst>(), list = o["r"].as<JsonArrayConst>();
  if (q.isNull() && list.isNull()) return nullptr;
  BehRules* b = new (std::nothrow) BehRules();
  if (!b) return nullptr;
  memset(b, 0, sizeof(*b));
  int from = behMinute(q[0]), to = behMinute(q[1]);
  if (from >= 0 && to >= 0) b->hasQuiet = true, b->quietFrom = from, b->quietTo = to;
  for (JsonVariantConst v : list)
    if (b->count < BEH_MAX_RULES && behRuleFromJson(v.as<JsonObjectConst>(), b->rules[b->count])) b->count++;
  if (b->hasQuiet || b->count) return b;
  delete b;
  return nullptr;
}

/** Writes the rules back exactly as they came, so saving the bot's own Settings page does not erase them. */
static void behToJson(const BehRules& b, JsonObject o) {
  if (b.hasQuiet) {
    JsonArray q = o["q"].to<JsonArray>();
    q.add(b.quietFrom), q.add(b.quietTo);
  }
  JsonArray list = o["r"].to<JsonArray>();
  for (int i = 0; i < b.count; i++) {
    const BehRule& r = b.rules[i];
    JsonObject out = list.add<JsonObject>();
    char w[2] = {BEH_WHENS[r.when], 0};  // not const: ArduinoJson keeps a const array by address, not by value
    out["i"] = r.id;
    out["w"] = w;
    if (r.when == BEH_AT || r.when == BEH_EVERY) out["t"] = r.from;
    if (r.when == BEH_EVERY) out["u"] = r.to, out["n"] = r.every;
    if (r.when == BEH_AT || r.when == BEH_EVERY) out["d"] = r.days;
    JsonArray x = out["x"].to<JsonArray>();
    for (int a = 0; a < r.actionCount; a++) {
      char text[BEH_TEXT + 1] = {BEH_DOS[r.actions[a].kind], 0};
      if (r.actions[a].kind == BEH_MESSAGE) copyStr(text + 1, r.actions[a].text, sizeof(text) - 1);
      x.add(text);
    }
  }
}

/** Reads the settings JSON into *out (starting from defaults with nothing fitted). False if it isn't JSON. */
static bool settingsFromJson(const char* json, size_t len, Settings* out) {
  JsonDocument doc;
  if (deserializeJson(doc, json, len)) return false;
  // Straight into *out: nothing can fail from here on, and a second Settings would not be worth its stack.
  Settings& s = *out;
  setDefaults(s);
  for (JsonVariantConst f : doc["features"].as<JsonArrayConst>()) {
    const char* name = f.as<const char*>();
    for (int i = 0; i < F_COUNT; i++)
      if (name && strcmp(name, FEATURE_NAMES[i]) == 0) s.features[i] = true;
  }
  JsonVariantConst p = doc["pins"];
  s.pins.sda = p["sda"] | -1;
  s.pins.scl = p["scl"] | -1;
  s.pins.buzzer = p["buzzer"] | -1;
  s.pins.button = p["button"] | -1;
  s.pins.servo = p["servo"] | -1;
  if (p["tft"].is<JsonObjectConst>()) s.tft = {p["tft"]["sck"] | -1, p["tft"]["mosi"] | -1, p["tft"]["cs"] | -1, p["tft"]["dc"] | -1, p["tft"]["rst"] | -1, p["tft"]["bl"] | -1};
  if (p["amp"].is<JsonObjectConst>()) s.amp = {p["amp"]["bclk"] | -1, p["amp"]["lrc"] | -1, p["amp"]["din"] | -1};
  if (p["mic"].is<JsonObjectConst>()) s.mic = {p["mic"]["sck"] | -1, p["mic"]["ws"] | -1, p["mic"]["sd"] | -1, p["mic"]["lr"] | -1};
  copyStr(s.tz, doc["tz"] | "UTC0", sizeof(s.tz));
  copyStr(s.name, doc["name"] | "Poiara", sizeof(s.name));
  s.nod.min = doc["nod"]["min"] | 70;
  s.nod.max = doc["nod"]["max"] | 110;
  s.nod.every = doc["nod"]["every"] | 0;
  clamp_nod(s.nod);
  s.blink = doc["blink"] | 5;
  copyStr(s.body, doc["body"] | "", sizeof(s.body));
  const char* d = doc["display"] | "";
  s.look = (uint8_t)((doc["look"] | 0) & LOOK_ALL);
  if (strcmp(d, "ips-2.4") == 0) s.display = D_IPS24;
  else if (strcmp(d, "ips-2.4-ili9341") == 0) s.display = D_ILI24;
  else if (strcmp(d, "ips-1.69") == 0) s.display = D_IPS;
  else if (strcmp(d, "oled-1.3") == 0) s.display = D_OLED;
  else if (!*d && s.pins.sda >= 0) s.display = D_OLED;  // older images: I²C pins mean the OLED
  else s.display = D_NONE;
  s.beh = behFromJson(doc["beh"].as<JsonObjectConst>());
  copyStr(s.server, doc["server"] | "", sizeof(s.server));
  copyStr(s.device, doc["device"] | "", sizeof(s.device));
  s.unset = false;
  return true;
}

/** Writes the settings as JSON, with exactly the fields that are fitted. Returns the length, or 0 if it doesn't fit. */
static size_t settingsToJson(const Settings& s, char* out, size_t cap) {
  JsonDocument doc;
  JsonArray f = doc["features"].to<JsonArray>();
  for (int i = 0; i < F_COUNT; i++)
    if (s.features[i]) f.add(FEATURE_NAMES[i]);
  JsonObject p = doc["pins"].to<JsonObject>();
  p["sda"] = s.pins.sda;
  p["scl"] = s.pins.scl;
  p["buzzer"] = s.pins.buzzer;
  p["button"] = s.pins.button;
  p["servo"] = s.pins.servo;
  if (s.tft.sck >= 0) {
    JsonObject t = p["tft"].to<JsonObject>();
    t["sck"] = s.tft.sck, t["mosi"] = s.tft.mosi, t["cs"] = s.tft.cs, t["dc"] = s.tft.dc, t["rst"] = s.tft.rst, t["bl"] = s.tft.bl;
  }
  if (s.amp.bclk >= 0) {
    JsonObject a = p["amp"].to<JsonObject>();
    a["bclk"] = s.amp.bclk, a["lrc"] = s.amp.lrc, a["din"] = s.amp.din;
  }
  if (s.mic.sck >= 0) {
    JsonObject m = p["mic"].to<JsonObject>();
    m["sck"] = s.mic.sck, m["ws"] = s.mic.ws, m["sd"] = s.mic.sd;
    if (s.mic.lr >= 0) m["lr"] = s.mic.lr;
  }
  doc["tz"] = s.tz;
  doc["name"] = s.name;
  doc["nod"]["min"] = s.nod.min;
  doc["nod"]["max"] = s.nod.max;
  doc["nod"]["every"] = s.nod.every;
  doc["blink"] = s.blink;
  if (s.body[0]) doc["body"] = s.body;
  if (s.display == D_IPS24) doc["display"] = "ips-2.4";
  else if (s.display == D_ILI24) doc["display"] = "ips-2.4-ili9341";
  else if (s.display == D_IPS) doc["display"] = "ips-1.69";
  else if (s.display == D_OLED && s.pins.sda >= 0) doc["display"] = "oled-1.3";
  if (s.look) doc["look"] = s.look;
  if (s.beh) behToJson(*s.beh, doc["beh"].to<JsonObject>());
  if (s.server[0]) doc["server"] = s.server;
  if (s.device[0]) doc["device"] = s.device;
  size_t len = serializeJson(doc, out, cap);
  return len == 0 || len >= cap ? 0 : len;
}

/** The whole 4096-byte image for these settings. False if the JSON doesn't fit. */
static bool settingsImage(const Settings& s, uint8_t* out) {
  memset(out, 0xFF, SETTINGS_SIZE);
  size_t len = settingsToJson(s, (char*)out + SETTINGS_HEADER, SETTINGS_SIZE - SETTINGS_HEADER);
  if (!len) return false;
  out[SETTINGS_HEADER + len] = 0xFF;  // serializeJson null-terminates; keep the padding clean
  memcpy(out, "PSET", 4);
  out[4] = 1;
  out[5] = len & 0xFF;
  out[6] = (len >> 8) & 0xFF;
  uint32_t c = settings_crc32(out + SETTINGS_HEADER, len);
  for (int i = 0; i < 4; i++) out[7 + i] = (c >> (8 * i)) & 0xFF;
  return true;
}

/** The boot line on the serial port; src/firmware/settings.ts startupLine() prints the same. `s == nullptr` means unset. */
static void startupLine(const Settings* s, const char* version, char* out, size_t cap) {
  if (!s) {
    snprintf(out, cap, "Poiara %s · Not set up yet: install again from Poiara", version);
    return;
  }
  char feats[160] = {0};
  for (int i = 0; i < F_COUNT; i++)
    if (s->features[i]) {
      if (feats[0]) strncat(feats, ", ", sizeof(feats) - strlen(feats) - 1);
      strncat(feats, FEATURE_NAMES[i], sizeof(feats) - strlen(feats) - 1);
    }
  char disp[64];
  if (s->display == D_IPS24 && s->tft.sck >= 0)
    snprintf(disp, sizeof(disp), "2.4in display on GPIO%d/%d/%d/%d/%d/%d", s->tft.sck, s->tft.mosi, s->tft.cs, s->tft.dc, s->tft.rst, s->tft.bl);
  else if (s->display == D_ILI24 && s->tft.sck >= 0)
    snprintf(disp, sizeof(disp), "2.4in display (ILI9341) on GPIO%d/%d/%d/%d/%d/%d", s->tft.sck, s->tft.mosi, s->tft.cs, s->tft.dc, s->tft.rst, s->tft.bl);
  else if (s->display == D_IPS && s->tft.sck >= 0)
    snprintf(disp, sizeof(disp), "display on GPIO%d/%d/%d/%d/%d/%d", s->tft.sck, s->tft.mosi, s->tft.cs, s->tft.dc, s->tft.rst, s->tft.bl);
  else if (s->display == D_OLED && s->pins.sda >= 0)
    snprintf(disp, sizeof(disp), "display on GPIO%d/%d", s->pins.sda, s->pins.scl);
  else
    snprintf(disp, sizeof(disp), "no display");
  snprintf(out, cap, "Poiara %s · body %s · features: %s · %s", version, s->body[0] ? s->body : "unknown", feats[0] ? feats : "none", disp);
}
