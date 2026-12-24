#pragma once
// One face for both screens. On the colour screen it gets coral cheeks and glances aside now and then; while happy it smiles.
#include "face_core.h"

// How long ago something was, never a time still to come: millis() starts again at 0 after 49 days.
static uint32_t blinkAt = 0, blinkWait = 0, happyAt = 0;
static bool happyNow = false;

/** The Pod's gesture: smile for a moment. */
void face_smile() {
  happyAt = millis();
  happyNow = true;
}
bool face_happy() {
  if (happyNow && millis() - happyAt >= 1400) happyNow = false;
  return happyNow;
}

void draw_face(Screen& s, int y0, int h, bool happy) {
  uint32_t now = millis();
  if (now - blinkAt > blinkWait) {
    blinkAt = now;
    uint32_t every = (uint32_t)max(1, S.blink) * 1000;
    blinkWait = every - every / 5 + random(every * 2 / 5);
  }
  bool closed = now - blinkAt < 140;
  const int k = s.w() / 128;  // 1 on the OLED, about 2 on the colour screen
  int eyeW = 26 * k, eyeH = h * 6 / 10, gap = 24 * k;
  if (happy) eyeH = eyeH * 2 / 3;  // a happy squint
  int cx = s.w() / 2 + glance_offset(now, s.w()), cy = y0 + h / 2 - (happy ? h / 10 : 0);
  for (int side = -1; side <= 1; side += 2) {
    int x = cx + side * (gap / 2 + eyeW / 2) - eyeW / 2;
    if (closed) s.fillRect(x, cy - k, eyeW, 3 * k, C_WHITE);
    else s.fillRoundRect(x, cy - eyeH / 2, eyeW, eyeH, 7 * k, C_WHITE);
    if (s.color()) s.fillCircle(x + eyeW / 2 + side * eyeW / 3, cy + eyeH / 2 + 10 * k, 8 * k, C_CORAL);
  }
  if (happy) {
    // A smile: a white disc, its top half and a smaller black disc taken away.
    int r = 10 * k, my = cy + eyeH / 2 + 4 * k;
    s.fillCircle(cx, my, r, C_WHITE);
    s.fillCircle(cx, my - 3 * k, r - 2 * k, C_BLACK);
    s.fillRect(cx - r - 1, my - r - 1, 2 * r + 2, r + 1 - 3 * k, C_BLACK);
  }
}

void setup_face() { randomSeed(esp_random()); }
