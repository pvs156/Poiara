#pragma once
// The ST7789 colour screen, through LovyanGFX configured at run time from the settings' pins:
// the 2.4" 320×240 landscape panel, or the 1.69" 240×280 portrait one on already-built Pods.
#include <LovyanGFX.hpp>
#include "screen.h"

class PodPanel : public lgfx::LGFX_Device {
 public:
  lgfx::Panel_ST7789 panel;
  lgfx::Bus_SPI bus;
  lgfx::Light_PWM light;
  void configure(const TftPins& p, bool big) {
    auto b = bus.config();
    b.spi_host = SPI2_HOST;
    b.spi_mode = 0;
    b.freq_write = big ? 24000000 : 40000000;
    b.pin_sclk = p.sck;
    b.pin_mosi = p.mosi;
    b.pin_miso = -1;
    b.pin_dc = p.dc;
    bus.config(b);
    panel.setBus(&bus);
    auto c = panel.config();
    c.pin_cs = p.cs;
    c.pin_rst = p.rst;
    c.pin_busy = -1;
    c.panel_width = 240;
    c.panel_height = big ? 320 : 280;
    c.memory_width = 240;
    c.memory_height = 320;
    c.offset_x = 0;
    c.offset_y = big ? 0 : 20;
    c.invert = true;
    c.readable = false;
    c.bus_shared = false;
    panel.config(c);
    auto l = light.config();
    l.pin_bl = p.bl;
    l.invert = false;
    l.freq = 12000;
    l.pwm_channel = 7;
    light.config(l);
    panel.setLight(&light);
    setPanel(&panel);
  }
};

class TftScreen : public Screen {
 public:
  PodPanel lcd;
  LGFX_Sprite canvas{&lcd};
  bool sprite = false;
  int width = 240, height = 280;
  lgfx::LovyanGFX& g() { return sprite ? (lgfx::LovyanGFX&)canvas : (lgfx::LovyanGFX&)lcd; }
  bool begin(const TftPins& p, bool big) {
    lcd.configure(p, big);
    if (!lcd.init()) return false;
    if (big) lcd.setRotation(1);  // landscape
    width = big ? 320 : 240;
    height = big ? 240 : 280;
    lcd.setBrightness(200);
    lcd.fillScreen(TFT_BLACK);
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

/** True when the colour screen answered. */
bool setup_tft(bool big) {
  tft = new TftScreen();
  if (!tft->begin(S.tft, big)) {
    delete tft;
    tft = nullptr;
    return false;
  }
  screen = tft;
  return true;
}
