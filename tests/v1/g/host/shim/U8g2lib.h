#pragma once
// Just enough of U8g2 for mod_display.h on the host: it writes down what is drawn.
#include "../draws.h"
#include <cstdint>
#define U8G2_R0 0
#define U8X8_PIN_NONE 255
static const uint8_t u8g2_font_6x12_tf[] = {1}, u8g2_font_7x14B_tf[] = {2}, u8g2_font_logisoso20_tn[] = {3};
class U8G2_SH1106_128X64_NONAME_F_HW_I2C {
  int size = 1, colour = 1;

 public:
  U8G2_SH1106_128X64_NONAME_F_HW_I2C(int, int) {}
  void begin() {}
  void clearBuffer() { drawn.clear(); }
  void sendBuffer() {}
  void setDrawColor(int c) { colour = c; }
  void setFont(const uint8_t* f) { size = f[0]; }
  void drawBox(int x, int y, int w, int h) { draw_box(x, y, w, h, 0, colour); }
  void drawRBox(int x, int y, int w, int h, int r) { draw_box(x, y, w, h, r, colour); }
  void drawDisc(int x, int y, int r) { draw_disc(x, y, r, colour); }
  void drawTriangle(int a, int b, int c, int d, int e, int f) { draw_tri(a, b, c, d, e, f, colour); }
  void drawStr(int x, int y, const char* s) { draw_text(x, y, size, s); }
  int getStrWidth(const char* s) { return strlen(s) * LETTER[size]; }
};
