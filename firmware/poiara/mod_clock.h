#pragma once
#include <time.h>

void apply_time_zone() { configTzTime(S.tz, "pool.ntp.org", "time.nist.gov"); }

void setup_clock() { apply_time_zone(); }

bool time_now(struct tm* t) { return getLocalTime(t, 5); }

void draw_time(int y0) {
  struct tm t;
  if (!time_now(&t)) {
    const char* msg = "syncing time...";
    screen->text((screen->w() - screen->textWidth(msg, 1)) / 2, y0, msg, 1);
    return;
  }
  char buf[8];
  strftime(buf, sizeof(buf), "%H:%M", &t);
  screen->text((screen->w() - screen->textWidth(buf, 3)) / 2, y0, buf, 3);
}
