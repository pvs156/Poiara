#pragma once
// The screen: the 1.3" OLED over U8g2, or the colour screen (mod_tft.h), both drawn through Screen.
#include <Wire.h>
#include <U8g2lib.h>
#include "screen.h"
#include "mod_tft.h"

U8G2_SH1106_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE);

class OledScreen : public Screen {
 public:
  int w() override { return 128; }
  int h() override { return 64; }
  bool color() override { return false; }
  void clear() override { u8g2.clearBuffer(); }
  void ink(uint16_t c) { u8g2.setDrawColor(c ? 1 : 0); }
  void fillRoundRect(int x, int y, int w, int h, int r, uint16_t c) override {
    ink(c);
    r = min(r, min(w, h) / 2 - 1);
    if (r < 1) u8g2.drawBox(x, y, w, h);
    else u8g2.drawRBox(x, y, w, h, r);
    ink(1);
  }
  void fillRect(int x, int y, int w, int h, uint16_t c) override {
    ink(c);
    u8g2.drawBox(x, y, w, h);
    ink(1);
  }
  void fillCircle(int x, int y, int r, uint16_t c) override {
    ink(c);
    u8g2.drawDisc(x, y, r);
    ink(1);
  }
  void font(uint8_t size) { u8g2.setFont(size >= 3 ? u8g2_font_logisoso20_tn : size == 2 ? u8g2_font_7x14B_tf : u8g2_font_6x12_tf); }
  void text(int x, int y, const char* s, uint8_t size) override {
    font(size);
    u8g2.drawStr(x, y, s);
  }
  int textWidth(const char* s, uint8_t size) override {
    font(size);
    return u8g2.getStrWidth(s);
  }
  void flush() override { u8g2.sendBuffer(); }
};

static OledScreen oled;
static bool displayOn = false;
static char statusLine[96] = "";
static uint32_t statusUntil = 0;

void draw_face(Screen& s, int y0, int h, bool happy);
bool face_happy();
void draw_time(int y0);

// What the behavior rules put on the screen (mod_behavior.h).
AlertView behavior_alert_view();
const char* behavior_status();
bool behavior_smiling();
bool behavior_test_clock(struct tm* t);

/** Text wrapped to the screen's width, small unless `size` says otherwise. A word wider than the screen is cut. */
static void draw_wrapped(const char* str, int y, int lineH, uint8_t size = 1) {
  char buf[160];
  strncpy(buf, str, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;
  char line[64] = "";
  const int x = screen->w() > 128 ? 8 : 0, room = screen->w() - 2 * x;
  for (char* word = strtok(buf, " "); word; word = strtok(nullptr, " ")) {
    char next[64];
    snprintf(next, sizeof(next), "%s%s%s", line, line[0] ? " " : "", word);
    if (line[0] && screen->textWidth(next, size) > room) {
      screen->text(x, y, line, size);
      y += lineH;
      snprintf(next, sizeof(next), "%s", word);
    }
    while (strlen(next) > 1 && screen->textWidth(next, size) > room) {
      char cut[64];
      strcpy(cut, next);
      size_t n = strlen(cut);
      while (n > 1 && screen->textWidth(cut, size) > room) cut[--n] = 0;
      screen->text(x, y, cut, size);
      y += lineH;
      memmove(next, next + n, strlen(next + n) + 1);
    }
    snprintf(line, sizeof(line), "%s", next);
  }
  if (line[0]) screen->text(x, y, line, size);
}

/** Line height for small text on this screen. */
static int lineH() { return screen->h() > 64 ? 22 : 13; }

void ui_status(const char* s) {
  Serial.println(s);
  if (!displayOn) return;
  strncpy(statusLine, s, sizeof(statusLine) - 1);
  statusUntil = millis() + 8000;
  screen->clear();
  draw_wrapped(statusLine, lineH() + 1, lineH());
  screen->flush();
}

void setup_display() {
  if ((S.display == D_IPS || S.display == D_IPS24) && S.tft.sck >= 0) {
    if (!setup_tft(S.display == D_IPS24)) return;
  } else if (S.display == D_OLED && S.pins.sda >= 0 && S.pins.scl >= 0) {
    Wire.begin(S.pins.sda, S.pins.scl);
    u8g2.begin();
    screen = &oled;
  } else {
    return;
  }
  displayOn = true;
  ui_status("Hello! Poiara is waking up...");
}

/** The time: the test clock's while that is on, or "syncing time..." until the clock is set. */
static void draw_clock(int y0) {
  struct tm t;
  if (!behavior_test_clock(&t)) return draw_time(y0);
  char buf[8];
  snprintf(buf, sizeof(buf), "%02d:%02d", t.tm_hour, t.tm_min);
  screen->text((screen->w() - screen->textWidth(buf, 3)) / 2, y0, buf, 3);
}

/** The rules' one short line ("time not set", "TEST CLOCK"), centred on its own black strip. */
static void draw_note(int y) {
  const char* note = behavior_status();
  if (!note[0]) return;
  const bool big = screen->h() > 64;
  const int w = screen->textWidth(note, 1), x = (screen->w() - w) / 2;
  screen->fillRect(x - 3, y - (big ? 14 : 8), w + 6, big ? 18 : 10, C_BLACK);
  screen->text(x, y, note, 1);
}

/** A reminder: its title and words in small text. A rule's message: large, or small under a smiling face. */
static void draw_alert(const AlertView& a) {
  const int H = screen->h();
  const bool big = H > 64;
  if (a.face) {
    draw_face(*screen, 0, H * 24 / 64, true);
    draw_wrapped(a.text, H * 24 / 64 + (big ? 34 : 12), big ? 22 : 12);
  } else if (a.title[0]) {
    screen->text(screen->w() > 128 ? 8 : 0, big ? 30 : 14, a.title, 2);
    draw_wrapped(a.text, big ? 62 : 30, big ? 22 : 12);
  } else {
    draw_wrapped(a.text, big ? 34 : 14, big ? 32 : 15, 2);
  }
}

void loop_display() {
  if (!displayOn) return;
  // setup() ends with the bot's address, or that it has no Wi-Fi, on the screen, and only a restart shows it again. A
  // start-up rule's message waits until that has had its time. Nothing else waits, and no later status line counts.
  static const uint32_t setupStatus = statusUntil;
  // While recording, the microphone gets the loop: a full-screen redraw can take longer than its buffer lasts.
  if (g.listening) return;
  static uint32_t last = 0;
  if (millis() - last < 80) return;
  last = millis();
  const int H = screen->h();
  screen->clear();
  const AlertView alert = behavior_alert_view();
  const bool waits = alert.startup && statusUntil == setupStatus && millis() < statusUntil;
  if (g.alerting && !waits) {
    draw_alert(alert);
  } else if (S.unset || millis() < statusUntil) {
    draw_wrapped(S.unset ? "Not set up yet: install again from Poiara" : statusLine, lineH() + 1, lineH());
  } else if (behavior_smiling()) {
    draw_face(*screen, H / 16, H * 56 / 64, true);
  } else if (S.has(F_FACE) && S.has(F_CLOCK)) {
    draw_face(*screen, 0, H * 40 / 64, face_happy());
    draw_clock(H * 62 / 64);
  } else if (S.has(F_FACE)) {
    draw_face(*screen, H / 16, H * 56 / 64, face_happy());
  } else if (S.has(F_CLOCK)) {
    draw_clock(H * 44 / 64);
  }
  // At the top, over the face or the time. Words start up there, so with those on the screen only the test clock's
  // line shows, at the bottom.
  struct tm t;
  if (!g.alerting && !S.unset && millis() >= statusUntil) draw_note(H > 64 ? 18 : 9);
  else if (behavior_test_clock(&t)) draw_note(H > 64 ? H - 6 : H - 2);
  screen->flush();
}
