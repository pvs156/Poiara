#pragma once
// The screen: the 1.3" OLED over U8g2, or the colour screen (mod_tft.h), both drawn through Screen.
#include <Wire.h>
#include <U8g2lib.h>
#include "screen.h"
#include "mod_tft.h"
#include "emoji_core.h"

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
  void fillTriangle(int x1, int y1, int x2, int y2, int x3, int y3, uint16_t c) override {
    ink(c);
    u8g2.drawTriangle(x1, y1, x2, y2, x3, y3);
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
static bool statusOn = false, statusIsAddress = false;
static uint32_t statusSince = 0;
static const uint32_t STATUS_MS = 8000;

/** Whether a status line still has the screen. Forgotten once it is over: compared weeks later, it could look new again. */
static bool status_showing() {
  if (statusOn && millis() - statusSince >= STATUS_MS) statusOn = false;
  return statusOn;
}

void draw_face(Screen& s, int y0, int h, bool happy);
bool face_happy();
void draw_time(int y0);

// What the behavior rules put on the screen (mod_behavior.h).
AlertView behavior_alert_view();
const char* behavior_status();
bool behavior_smiling();
bool behavior_test_clock(struct tm* t);

// What the Wi-Fi puts there (mod_wifi.h): a full message while the bot needs its owner, one short line, and whether
// that message, or the first attempt to join, goes before a start-up rule's.
const char* wifi_screen();
const char* wifi_note();
bool wifi_holds_screen();

/** One line of draw_wrapped(). */
static void draw_line(const char* line, int x, int y, uint8_t size, bool centred) {
  screen->text(centred ? (screen->w() - screen->textWidth(line, size)) / 2 : x, y, line, size);
}

/** Text wrapped to the screen's width, small unless `size` says otherwise. A word wider than the screen is cut. */
static void draw_wrapped(const char* str, int y, int lineH, uint8_t size = 1, bool centred = false) {
  char buf[160];
  strncpy(buf, str, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;
  char line[64] = "";
  const int x = screen->w() > 128 ? 8 : 0, room = screen->w() - 2 * x;
  for (char* word = strtok(buf, " "); word; word = strtok(nullptr, " ")) {
    char next[64];
    snprintf(next, sizeof(next), "%s%s%s", line, line[0] ? " " : "", word);
    if (line[0] && screen->textWidth(next, size) > room) {
      draw_line(line, x, y, size, centred);
      y += lineH;
      snprintf(next, sizeof(next), "%s", word);
    }
    while (strlen(next) > 1 && screen->textWidth(next, size) > room) {
      char cut[64];
      strcpy(cut, next);
      size_t n = strlen(cut);
      while (n > 1 && screen->textWidth(cut, size) > room) cut[--n] = 0;
      draw_line(cut, x, y, size, centred);
      y += lineH;
      memmove(next, next + n, strlen(next + n) + 1);
    }
    snprintf(line, sizeof(line), "%s", next);
  }
  if (line[0]) draw_line(line, x, y, size, centred);
}

/** Line height for small text on this screen. */
static int lineH() { return screen->h() > 64 ? 22 : 13; }

void ui_status(const char* s) {
  Serial.println(s);
  if (!displayOn) return;
  strncpy(statusLine, s, sizeof(statusLine) - 1);
  statusOn = true;
  statusIsAddress = false;
  statusSince = millis();
  screen->clear();
  draw_wrapped(statusLine, lineH() + 1, lineH());
  screen->flush();
}

/** The bot's address: a start-up rule's message waits until this has had its time. */
void ui_address(const char* s) {
  ui_status(s);
  statusIsAddress = true;
}

// The test picture (look_core.h), for a while after it was asked for.
static bool testPicture = false;
static uint32_t testPictureSince = 0;
static const uint32_t TEST_PICTURE_MS = 30000;
void ui_test_picture() {
  testPicture = displayOn;
  testPictureSince = millis();
}
static bool test_picture_showing() {
  if (testPicture && millis() - testPictureSince >= TEST_PICTURE_MS) testPicture = false;
  return testPicture;
}

void setup_display() {
  if (displayIsTft(S.display) && S.tft.sck >= 0) {
    if (!setup_tft()) return;
  } else if (S.display == D_OLED && S.pins.sda >= 0 && S.pins.scl >= 0) {
    Wire.begin(S.pins.sda, S.pins.scl);
    u8g2.begin();
    screen = &oled;
  } else {
    return;
  }
  displayOn = true;
  ui_status("Hello! Poiara is waking up...");
  statusOn = false;  // it stands there until the loop draws, a second or so, and not longer
}

/** The time: the test clock's while that is on, or "syncing time..." until the clock is set. */
static void draw_clock(int y0) {
  struct tm t;
  if (!behavior_test_clock(&t)) return draw_time(y0);
  char buf[8];
  snprintf(buf, sizeof(buf), "%02d:%02d", t.tm_hour, t.tm_min);
  screen->text((screen->w() - screen->textWidth(buf, 3)) / 2, y0, buf, 3);
}

/** One short line, from the rules ("time not set", "TEST CLOCK") or the Wi-Fi. With both, they take turns. */
static const char* screen_note() {
  struct tm t;
  const char *rules = behavior_status(), *net = wifi_note();
  if (!net[0] || behavior_test_clock(&t)) return rules;
  return rules[0] && millis() / 4000 % 3 == 2 ? rules : net;
}

/** That line, centred on its own black strip. */
static void draw_note(int y) {
  const char* note = screen_note();
  if (!note[0]) return;
  const bool big = screen->h() > 64;
  const int w = screen->textWidth(note, 1), x = (screen->w() - w) / 2;
  screen->fillRect(x - 3, y - (big ? 14 : 8), w + 6, big ? 18 : 10, C_BLACK);
  screen->text(x, y, note, 1);
}

/** The emoji of a message, large and side by side, with its words centred under them. */
static void draw_emoji_alert(const uint8_t* arts, int count, const char* words) {
  const int W = screen->w(), H = screen->h();
  const bool big = H > 64;
  const int gap = big ? 12 : 4, room = (W - 2 * gap - (count - 1) * gap) / count;
  const int most = words[0] ? (big ? 112 : 26) : (big ? 170 : 54), size = room < most ? room : most;
  const int x = (W - count * size - (count - 1) * gap) / 2;
  const int y = words[0] ? (big ? 10 + (112 - size) / 2 : 0) : (H - size) / 2;
  for (int i = 0; i < count; i++) drawEmoji(*screen, arts[i], x + i * (size + gap), y, size);
  if (words[0]) draw_wrapped(words, big ? 154 : 38, big ? 28 : 12, big ? 2 : 1, true);
}

/**
 * A reminder: its title and words in small text. A rule's message: large, or small under a smiling face. With emoji in
 * it, those come first, in place of the title and the face.
 */
static void draw_alert(const AlertView& a) {
  const int H = screen->h();
  const bool big = H > 64;
  uint8_t arts[EMOJI_SHOWN];
  char words[160];
  const int emoji = emojiSplit(a.text, arts, words, sizeof(words));
  if (emoji) return draw_emoji_alert(arts, emoji, words);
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
  // While recording, the microphone gets the loop: a full-screen redraw can take longer than its buffer lasts.
  if (g.listening) return;
  static uint32_t last = 0;
  if (millis() - last < 80) return;
  last = millis();
  const int H = screen->h();
  if (test_picture_showing() && !g.alerting) {
    drawTestPicture(*screen);
    screen->flush();
    return;
  }
  screen->clear();
  const AlertView alert = behavior_alert_view();
  // The bot's address, or how to give it Wi-Fi, comes first: a start-up rule's message waits for it. Nothing else does.
  const bool status = status_showing(), waits = alert.startup && (wifi_holds_screen() || (status && statusIsAddress));
  const bool smiles = behavior_smiling() || (S.has(F_FACE) && face_happy());
  const char* wifi = wifi_screen();
  const bool alerts = g.alerting && !waits;
  if (alerts) {
    draw_alert(alert);
  } else if (S.unset || status) {
    draw_wrapped(S.unset ? "Not set up yet: install again from Poiara" : statusLine, lineH() + 1, lineH());
  } else if (wifi[0] && !smiles) {
    draw_wrapped(wifi, lineH() + 1, lineH());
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
  if (!alerts && !S.unset && !status && (!wifi[0] || smiles)) draw_note(H > 64 ? 18 : 9);
  else if (behavior_test_clock(&t)) draw_note(H > 64 ? H - 6 : H - 2);
  screen->flush();
}
