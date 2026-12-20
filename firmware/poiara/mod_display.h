#pragma once
#include <Wire.h>
#include <U8g2lib.h>

U8G2_SH1106_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE);
static bool displayOn = false;
static char statusLine[96] = "";
static uint32_t statusUntil = 0;

void draw_face(int y0, int h);
void draw_time(int y0);

static void draw_wrapped(const char* s, int y, int lineH) {
  char buf[96];
  strncpy(buf, s, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;
  char* word = strtok(buf, " ");
  char line[32] = "";
  while (word) {
    if (strlen(line) + strlen(word) + 1 > 21) {
      u8g2.drawStr(0, y, line);
      y += lineH;
      line[0] = 0;
    }
    if (line[0]) strcat(line, " ");
    strncat(line, word, sizeof(line) - strlen(line) - 1);
    word = strtok(nullptr, " ");
  }
  if (line[0]) u8g2.drawStr(0, y, line);
}

void ui_status(const char* s) {
  Serial.println(s);
  if (!displayOn) return;
  strncpy(statusLine, s, sizeof(statusLine) - 1);
  statusUntil = millis() + 8000;
  u8g2.clearBuffer();
  u8g2.setFont(u8g2_font_6x12_tf);
  draw_wrapped(statusLine, 14, 13);
  u8g2.sendBuffer();
}

void setup_display() {
  Wire.begin(S.pins.sda, S.pins.scl);
  u8g2.begin();
  displayOn = true;
  ui_status("Hello! Poiara is waking up...");
}

void loop_display() {
  if (!displayOn) return;
  static uint32_t last = 0;
  if (millis() - last < 80) return;
  last = millis();
  u8g2.clearBuffer();
  if (g.alerting) {
    u8g2.setFont(u8g2_font_7x14B_tf);
    u8g2.drawStr(0, 14, "Reminder");
    u8g2.setFont(u8g2_font_6x12_tf);
    draw_wrapped(g.alertText, 30, 12);
  } else if (S.unset || millis() < statusUntil) {
    u8g2.setFont(u8g2_font_6x12_tf);
    draw_wrapped(S.unset ? "Not set up yet: install again from Poiara" : statusLine, 14, 13);
  } else if (S.has(F_FACE) && S.has(F_CLOCK)) {
    draw_face(0, 40);
    draw_time(62);
  } else if (S.has(F_FACE)) {
    draw_face(4, 56);
  } else if (S.has(F_CLOCK)) {
    draw_time(44);
  }
  u8g2.sendBuffer();
}
