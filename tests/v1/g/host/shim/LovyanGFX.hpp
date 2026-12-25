#pragma once
// Just enough of LovyanGFX for mod_tft.h on the host: it writes down what is drawn.
#include "../draws.h"
#include <cstdint>
enum { SPI2_HOST = 1, TFT_BLACK = 0, TFT_WHITE = 0xFFFF };
namespace fonts {
struct Font { int size; };
static const Font FreeSans9pt7b{1}, FreeSansBold12pt7b{2}, FreeSansBold24pt7b{3};
}
namespace lgfx {
enum { baseline_left };
struct Config {
  int spi_host, spi_mode, freq_write, pin_sclk, pin_mosi, pin_miso, pin_dc, pin_cs, pin_rst, pin_busy, panel_width, panel_height, memory_width, memory_height, offset_x, offset_y, pin_bl, freq, pwm_channel;
  bool invert, rgb_order, readable, bus_shared;
};
struct Part {
  Config c{};
  Config config() { return c; }
  void config(const Config& n) { c = n; }
  void setBus(Part*) {}
  void setLight(Part*) {}
};
struct Bus_SPI : Part {};
struct Light_PWM : Part {};
struct Panel_ST7789 : Part {};
struct Panel_ILI9341 : Part {};
struct LovyanGFX {
  int size = 1;
  void setFont(const fonts::Font* f) { size = f->size; }
  void setTextDatum(int) {}
  void setTextColor(int) {}
  void fillScreen(int) { drawn.clear(); }
  void fillRoundRect(int x, int y, int w, int h, int r, int c) { draw_box(x, y, w, h, r, c); }
  void fillRect(int x, int y, int w, int h, int c) { draw_box(x, y, w, h, 0, c); }
  void fillCircle(int x, int y, int r, int c) { draw_disc(x, y, r, c); }
  void fillTriangle(int a, int b, int c, int d, int e, int f, int k) { draw_tri(a, b, c, d, e, f, k); }
  void drawString(const char* s, int x, int y) { draw_text(x, y, size, s); }
  int textWidth(const char* s) { return strlen(s) * LETTER[size]; }
};
struct LGFX_Device : LovyanGFX {
  bool init() { return true; }
  void setPanel(Part*) {}
  int rotation = 0;
  void setRotation(int r) { rotation = r; }
  void invertDisplay(bool) {}
  void setBrightness(int) {}
};
}
struct LGFX_Sprite : lgfx::LovyanGFX {
  LGFX_Sprite(lgfx::LovyanGFX*) {}
  void setPsram(bool) {}
  void setColorDepth(int) {}
  void* createSprite(int, int) { return this; }
  void pushSprite(int, int) {}
};
