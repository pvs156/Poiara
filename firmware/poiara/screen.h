#pragma once
// One drawing surface for both screens: the 1.3" OLED (mod_display.h) and the colour screen (mod_tft.h).
// Colours are RGB565; the OLED draws any non-black colour as lit.
#include <stdint.h>

static const uint16_t C_BLACK = 0x0000;
static const uint16_t C_WHITE = 0xFFFF;
static const uint16_t C_CORAL = 0xEB07;  // #e9603f, the landing page's cheeks

struct Screen {
  virtual int w() = 0;
  virtual int h() = 0;
  virtual bool color() = 0;
  virtual void clear() = 0;
  virtual void fillRoundRect(int x, int y, int w, int h, int r, uint16_t c) = 0;
  virtual void fillRect(int x, int y, int w, int h, uint16_t c) = 0;
  virtual void fillCircle(int x, int y, int r, uint16_t c) = 0;
  virtual void fillTriangle(int x1, int y1, int x2, int y2, int x3, int y3, uint16_t c) = 0;
  /** Text with its baseline at y. size 1 = small, 2 = heading, 3 = big digits. */
  virtual void text(int x, int y, const char* s, uint8_t size) = 0;
  virtual int textWidth(const char* s, uint8_t size) = 0;
  virtual void flush() = 0;
  virtual ~Screen() {}
};

/** Null when the bot has no screen. */
Screen* screen = nullptr;
