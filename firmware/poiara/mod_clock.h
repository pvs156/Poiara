#pragma once
#include <time.h>

void apply_time_zone() { configTzTime(S.tz, "pool.ntp.org", "time.nist.gov"); }

void setup_clock() { apply_time_zone(); }

bool time_now(struct tm* t) { return getLocalTime(t, 5); }

void draw_time(int y0) {
  struct tm t;
  if (!time_now(&t)) {
    u8g2.setFont(u8g2_font_6x12_tf);
    u8g2.drawStr(20, y0, "syncing time...");
    return;
  }
  char buf[8];
  strftime(buf, sizeof(buf), "%H:%M", &t);
  u8g2.setFont(u8g2_font_logisoso20_tn);
  int w = u8g2.getStrWidth(buf);
  u8g2.drawStr((128 - w) / 2, y0, buf);
}
