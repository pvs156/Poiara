#pragma once
// Which minutes have passed since the last look at the clock. The loop can miss some: an answer from the internet can
// take a minute, and in spring an hour is skipped. What was set for a time in between is then done a little late
// instead of never. Plain C++ (no Arduino.h): tests/v1/firmware/missed.test.ts.
#include <stdint.h>
#include <time.h>

static const int MINUTES_LATE = 75;       // a longer gap is a clock that was set, not a minute that was missed
static const int MINUTES_LATE_EVERY = 3;  // rules that repeat come again soon anyway: only a busy loop counts

/** Counts up when the clock is moved on purpose (another time zone, the test clock): nothing was missed then. */
static uint32_t minuteMoves = 0;

struct MinuteWatch {
  bool on;
  uint32_t moves;
  int32_t last;
};
struct MinuteAt {
  int weekday, minute, yday, year;
};

static inline bool minuteLeap(int year) { return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0; }

/** Minutes on the wall clock since year 0. */
static inline int32_t minuteSerial(const struct tm& t) {
  const int32_t y = t.tm_year + 1899;  // the full years before this one
  return (y * 365 + y / 4 - y / 100 + y / 400 + t.tm_yday) * 1440 + t.tm_hour * 60 + t.tm_min;
}

/** How many minutes to look at, this one included: 1 when none was missed. Say minutesSeen() once they are dealt with. */
static inline int minutesToLook(const MinuteWatch& w, const struct tm& t) {
  if (!w.on || w.moves != minuteMoves) return 1;
  const int32_t gone = minuteSerial(t) - w.last;
  return gone > 1 && gone <= MINUTES_LATE ? (int)gone : 1;
}
static inline void minutesSeen(MinuteWatch& w, const struct tm& t) { w = {true, minuteMoves, minuteSerial(t)}; }

/** The minute `back` minutes ago, 0 being now. Less than a day back. */
static inline MinuteAt minuteBack(const struct tm& t, int back) {
  MinuteAt m = {t.tm_wday, t.tm_hour * 60 + t.tm_min - back, t.tm_yday, t.tm_year};
  if (m.minute >= 0) return m;
  m.minute += 1440;
  m.weekday = (m.weekday + 6) % 7;
  if (m.yday > 0) m.yday--;
  else m.year--, m.yday = minuteLeap(m.year + 1900) ? 365 : 364;
  return m;
}
