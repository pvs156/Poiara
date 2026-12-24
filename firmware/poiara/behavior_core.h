#pragma once
// Which behavior rules fire at a given moment. Plain C++ (no Arduino.h, no JSON): the C++ twin of
// src/behavior/eval.ts and src/behavior/schedule.ts. tests/v1/g/vectors.json runs through both; keep them in step.
// settings_core.h reads the rules from the settings image, mod_behavior.h runs them on the bot.
#include <stdint.h>
#include <stddef.h>
#include <string.h>

static const int BEH_MAX_RULES = 8;    // MAX_RULES in src/model/v1/behavior.ts
static const int BEH_MAX_ACTIONS = 4;
static const int BEH_TEXT = 47 * 3 + 1;  // 47 letters of up to 3 bytes in UTF-8
static const int BEH_ID = 40 * 3 + 1;
static const int BEH_DAY = 1440;       // minutes

enum BehWhen : uint8_t { BEH_STARTUP, BEH_AT, BEH_EVERY, BEH_BUTTON, BEH_REMINDER };
enum BehDo : uint8_t { BEH_MESSAGE, BEH_HAPPY, BEH_CHIME, BEH_ALARM, BEH_NOD };
/** What is happening now. BEH_TICK: only time passing. */
enum BehEvent : uint8_t { BEH_TICK, BEH_ON_STARTUP, BEH_ON_BUTTON, BEH_ON_REMINDER };

struct BehAction {
  uint8_t kind;
  char text[BEH_TEXT];
};
struct BehRule {
  char id[BEH_ID];
  uint8_t when;
  /** Minutes past midnight. A rule at one time uses only `from`. */
  int16_t from, to;
  int16_t every;
  /** One bit per day: bit 0 is Sunday, as in tm_wday. */
  uint8_t days;
  uint8_t actionCount;
  BehAction actions[BEH_MAX_ACTIONS];
};
struct BehRules {
  bool hasQuiet;
  int16_t quietFrom, quietTo;
  uint8_t count;
  BehRule rules[BEH_MAX_RULES];
};

/** `minute` is -1 while the clock is not set. `day` is any number that is different for every calendar day. */
struct BehMoment {
  int weekday;
  int minute;
  int32_t day;
  BehEvent event;
};
/** One firing: the rule, and which of its actions to run (bit i is actions[i]). */
struct BehFiring {
  const BehRule* rule;
  uint8_t actions;
};

/** When each rule last fired. Stored as it is, so a restart in the same minute does not fire twice. */
struct BehStamp {
  uint32_t rule;  // a hash of the rule's id
  int32_t day;
  int32_t minute;
};
struct BehStamps {
  uint32_t mark;
  int32_t count;
  BehStamp at[BEH_MAX_RULES];
};
static const uint32_t BEH_STAMPS_MARK = 0x31484542;  // "BEH1"

/** What an alert shows. An empty title and text means there is none. */
struct AlertView {
  const char* title;
  const char* text;
  bool face;
  bool startup = false;  // a start-up rule's: the screen shows the bot's address first (mod_display.h)
};

static inline int behForward(int from, int to) { return (to - from + BEH_DAY) % BEH_DAY; }

/** From the first quiet minute up to, not including, the last. Never quiet while the clock is not set. */
static inline bool behQuiet(const BehRules& b, int minute) {
  if (!b.hasQuiet || minute < 0) return false;
  return behForward(b.quietFrom, minute) < behForward(b.quietFrom, b.quietTo);
}

/**
 * Whether a timed rule is due at this minute, quiet hours aside. An interval counts from its window's start, both
 * ends are in the window, and a window across midnight belongs to the day it started on.
 */
static inline bool behDue(const BehRule& r, int weekday, int minute) {
  if (minute < 0) return false;
  if (r.when == BEH_AT) return minute == r.from && ((r.days >> weekday) & 1);
  if (r.when != BEH_EVERY || r.every < 1) return false;
  const int since = behForward(r.from, minute);
  if (since > behForward(r.from, r.to) || since % r.every != 0) return false;
  return (r.days >> (minute >= r.from ? weekday : (weekday + 6) % 7)) & 1;
}

static inline uint32_t behHash(const char* id) {
  uint32_t h = 0x811c9dc5u;
  for (; *id; id++) h = (h ^ (uint8_t)*id) * 0x01000193u;
  return h;
}

/**
 * A short code for these rules and quiet hours, any change to which gives another. behaviorHash() in
 * src/behavior/image.ts works out the same for a design: keep the two in step.
 */
static inline uint32_t behRulesHash(const BehRules& b) {
  uint32_t h = 0x811c9dc5u;
  auto byte = [&h](uint8_t v) { h = (h ^ v) * 0x01000193u; };
  auto number = [&byte](int16_t v) { byte((uint8_t)v), byte((uint8_t)((uint16_t)v >> 8)); };
  auto text = [&byte](const char* s) {
    for (; *s; s++) byte((uint8_t)*s);
    byte(0);
  };
  byte(b.hasQuiet ? 1 : 0);
  number(b.hasQuiet ? b.quietFrom : 0), number(b.hasQuiet ? b.quietTo : 0);
  byte(b.count);
  for (int i = 0; i < b.count; i++) {
    const BehRule& r = b.rules[i];
    text(r.id);
    byte(r.when);
    number(r.from), number(r.to), number(r.every);
    byte(r.days);
    byte(r.actionCount);
    for (int a = 0; a < r.actionCount; a++) byte(r.actions[a].kind), text(r.actions[a].text);
  }
  return h;
}

/** Reads stored stamps. Anything that is not a whole, sound record is no stamps. */
static inline void behStampsLoad(BehStamps& s, const uint8_t* bytes, size_t n) {
  if (bytes && n == sizeof(BehStamps)) {
    memcpy(&s, bytes, sizeof(s));
    if (s.mark == BEH_STAMPS_MARK && s.count >= 0 && s.count <= BEH_MAX_RULES) return;
  }
  memset(&s, 0, sizeof(s));
  s.mark = BEH_STAMPS_MARK;
}

static inline bool behStamped(const BehStamps& s, const char* id, int32_t day, int minute) {
  const uint32_t h = behHash(id);
  for (int i = 0; i < s.count; i++)
    if (s.at[i].rule == h) return s.at[i].day == day && s.at[i].minute == minute;
  return false;
}

/** Records that a rule fired. When the list is full of rules that are gone, the oldest makes room. */
static inline void behStamp(BehStamps& s, const char* id, int32_t day, int minute) {
  const uint32_t h = behHash(id);
  int slot = -1;
  for (int i = 0; i < s.count && slot < 0; i++)
    if (s.at[i].rule == h) slot = i;
  if (slot < 0 && s.count < BEH_MAX_RULES) slot = s.count++;
  if (slot < 0) {
    slot = 0;
    for (int i = 1; i < s.count; i++)
      if (s.at[i].day < s.at[slot].day || (s.at[i].day == s.at[slot].day && s.at[i].minute < s.at[slot].minute)) slot = i;
  }
  s.at[slot] = {h, day, minute};
}

/** Whether a rule at a fixed time is due at this minute. It then has the minute to itself. */
static inline bool behFixedDue(const BehRules& b, int weekday, int minute) {
  for (int i = 0; i < b.count; i++)
    if (b.rules[i].when == BEH_AT && behDue(b.rules[i], weekday, minute)) return true;
  return false;
}

/**
 * The rules that fire now, in order; `out` holds BEH_MAX_RULES. With an event, only that event's rules; on a tick,
 * only timed rules that are due. A fixed time wins its minute: an interval that is due in it skips that one, also
 * after the fixed rule has run (its stamp does not matter), so it does not come later in the minute. Quiet hours skip timed rules, and take the sound and motion out of a reminder's.
 */
static inline int behRulesFiring(const BehRules& b, const BehMoment& at, const BehStamps& fired, BehFiring* out) {
  const bool quiet = behQuiet(b, at.minute);
  const bool taken = at.event == BEH_TICK && behFixedDue(b, at.weekday, at.minute);
  int n = 0;
  for (int i = 0; i < b.count; i++) {
    const BehRule& r = b.rules[i];
    if (at.event == BEH_TICK) {
      if (taken && r.when == BEH_EVERY) continue;
      if (quiet || !behDue(r, at.weekday, at.minute) || behStamped(fired, r.id, at.day, at.minute)) continue;
    } else if (r.when != (at.event == BEH_ON_STARTUP ? BEH_STARTUP : at.event == BEH_ON_BUTTON ? BEH_BUTTON : BEH_REMINDER)) {
      continue;
    }
    uint8_t actions = 0;
    for (int a = 0; a < r.actionCount; a++) {
      const uint8_t kind = r.actions[a].kind;
      const bool still = kind == BEH_MESSAGE || kind == BEH_HAPPY;
      if (still || !(quiet && at.event == BEH_ON_REMINDER)) actions |= (uint8_t)(1 << a);
    }
    if (actions) out[n++] = {&r, actions};
  }
  return n;
}
