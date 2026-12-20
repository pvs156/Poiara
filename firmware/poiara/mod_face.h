#pragma once

static uint32_t nextBlink = 0, blinkUntil = 0;

void draw_face(int y0, int h) {
  uint32_t now = millis();
  if (now > nextBlink) {
    blinkUntil = now + 140;
    uint32_t every = (uint32_t)max(1, S.blink) * 1000;
    nextBlink = now + every - every / 5 + random(every * 2 / 5);
  }
  bool closed = now < blinkUntil;
  int eyeW = 26, eyeH = h * 6 / 10, gap = 24;
  int cx = 64, cy = y0 + h / 2;
  for (int s = -1; s <= 1; s += 2) {
    int x = cx + s * (gap / 2 + eyeW / 2) - eyeW / 2;
    if (closed) u8g2.drawBox(x, cy - 1, eyeW, 3);
    else u8g2.drawRBox(x, cy - eyeH / 2, eyeW, eyeH, 7);
  }
}

void setup_face() { randomSeed(esp_random()); }
