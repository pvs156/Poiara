#pragma once
// The colour screens, through LovyanGFX configured at run time from the settings' pins. Which models there are, and how
// each is driven, is the table in look_core.h.
#include <LovyanGFX.hpp>
#include "screen.h"
#include "look_core.h"

class ColorPanel : public lgfx::LGFX_Device {
 public:
  lgfx::Panel_ST7789 st7789;
  lgfx::Panel_ILI9341 ili9341;
  lgfx::Bus_SPI bus;
  lgfx::Light_PWM light;
  template <class Panel> void use(Panel& panel, const TftPins& p, const TftModel& m) {
    panel.setBus(&bus);
    auto c = panel.config();
    c.pin_cs = p.cs;
    c.pin_rst = p.rst;
    c.pin_busy = -1;
    c.panel_width = 240;
    c.panel_height = m.panelH;
    c.memory_width = 240;
    c.memory_height = 320;
    c.offset_x = 0;
    c.offset_y = m.offsetY;
    c.readable = false;
    c.bus_shared = false;
    panel.config(c);
    panel.setLight(&light);
    setPanel(&panel);
  }
  template <class Panel> void colours(Panel& panel, const TftModel& m, uint8_t look) {
    auto c = panel.config();
    c.invert = m.negative != ((look & LOOK_NEGATIVE) != 0);
    c.rgb_order = m.rgb != ((look & LOOK_SWAPPED) != 0);
    panel.config(c);
  }
  /** Which way round the picture goes and in which colours. The screen is told by the two calls after the settings. */
  void look(const TftModel& m, uint8_t look) {
    if (m.ili9341) colours(ili9341, m, look);
    else colours(st7789, m, look);
    setRotation(lookRotation(m.rotation, look));
    invertDisplay(false);  // "as set above", not "not inverted"
  }
  void configure(const TftPins& p, const TftModel& m) {
    auto b = bus.config();
    b.spi_host = SPI2_HOST;
    b.spi_mode = 0;
    b.freq_write = m.hz;
    b.pin_sclk = p.sck;
    b.pin_mosi = p.mosi;
    b.pin_miso = -1;
    b.pin_dc = p.dc;
    bus.config(b);
    auto l = light.config();
    l.pin_bl = p.bl;
    l.invert = false;
    l.freq = 12000;
    l.pwm_channel = 7;
    light.config(l);
    if (m.ili9341) use(ili9341, p, m);
    else use(st7789, p, m);
  }
};

class TftScreen : public Screen {
 public:
  ColorPanel lcd;
  LGFX_Sprite canvas{&lcd};
  bool sprite = false;
  int width = 240, height = 280;
  lgfx::LovyanGFX& g() { return sprite ? (lgfx::LovyanGFX&)canvas : (lgfx::LovyanGFX&)lcd; }
  bool begin(const TftPins& p, const TftModel& m, uint8_t look) {
    lcd.configure(p, m);
    if (!lcd.init()) return false;
    lcd.look(m, look);
    lcd.setBrightness(200);
    lcd.fillScreen(TFT_BLACK);
    width = m.w;
    height = m.h;
    // A full-screen buffer in PSRAM stops flicker; without PSRAM it draws straight to the panel.
    canvas.setPsram(true);
    canvas.setColorDepth(16);
    sprite = canvas.createSprite(width, height) != nullptr;
    return true;
  }
  int w() override { return width; }
  int h() override { return height; }
  bool color() override { return true; }
  void clear() override { g().fillScreen(TFT_BLACK); }
  void fillRoundRect(int x, int y, int w, int h, int r, uint16_t c) override { g().fillRoundRect(x, y, w, h, r, c); }
  void fillRect(int x, int y, int w, int h, uint16_t c) override { g().fillRect(x, y, w, h, c); }
  void fillCircle(int x, int y, int r, uint16_t c) override { g().fillCircle(x, y, r, c); }
  void fillTriangle(int x1, int y1, int x2, int y2, int x3, int y3, uint16_t c) override { g().fillTriangle(x1, y1, x2, y2, x3, y3, c); }
  void font(uint8_t size) {
    g().setFont(size >= 3 ? &fonts::FreeSansBold24pt7b : size == 2 ? &fonts::FreeSansBold12pt7b : &fonts::FreeSans9pt7b);
    g().setTextDatum(lgfx::baseline_left);
    g().setTextColor(TFT_WHITE);
  }
  void text(int x, int y, const char* s, uint8_t size) override {
    font(size);
    g().drawString(s, x, y);
  }
  int textWidth(const char* s, uint8_t size) override {
    font(size);
    return g().textWidth(s);
  }
  void flush() override {
    if (sprite) canvas.pushSprite(0, 0);
  }
};

static TftScreen* tft = nullptr;

/** True when the colour screen could be started. */
bool setup_tft() {
  const TftModel* model = tftModel(S.display);
  if (!model) return false;
  tft = new TftScreen();
  if (!tft->begin(S.tft, *model, S.look)) {
    delete tft;
    tft = nullptr;
    return false;
  }
  screen = tft;
  return true;
}

/** The picture was turned, mirrored or recoloured on the bot's page: it shows at once. */
void tft_look() {
  const TftModel* model = tftModel(S.display);
  if (tft && model) tft->lcd.look(*model, S.look);
}
