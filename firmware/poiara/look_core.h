#pragma once
// Which way round a colour screen's picture goes, and the test picture that shows whether it is right.
// Plain C++ (no Arduino.h): tests/v1/firmware/look.test.ts.
#include <stdio.h>
#include "screen.h"
#include "settings_core.h"

/**
 * How each colour screen is driven. THE PLACE TO CORRECT A SCREEN MODEL when a real one shows its picture turned,
 * mirrored or in the wrong colours: change its line here. (One bot alone is corrected on its own page.)
 *   rotation  0 to 3, quarter turns from the panel's own upright picture; 1 is landscape
 *   negative  the panel shows black as white unless it is told to invert (IPS panels do)
 *   rgb       false: the panel's colour filter is wired blue, green, red
 */
struct TftModel {
  Display display;
  bool ili9341;
  int16_t w, h;       // as the bot draws on it
  int16_t panelH, offsetY;
  uint32_t hz;
  uint8_t rotation;
  bool negative, rgb;
};
static const TftModel TFT_MODELS[] = {
  {D_IPS24, false, 320, 240, 320, 0, 24000000, 1, true, false},
  {D_IPS, false, 240, 280, 280, 20, 40000000, 0, true, false},
  // Waveshare 2.4inch LCD Module. From the maker's own driver (LCD_2inch4.py): register 0x36 is 0x08 upright, so blue
  // comes first; 0x78 for landscape; and no "invert" command (0x21). That is quarter turn 1 on a panel set up by the
  // maker's driver (register 0xB6 = 0x08 0xC2 0x27). LovyanGFX sets it up with 0x0A 0xA2: both its scan directions
  // are the other way round, a half turn. So 3. Read, not seen on a real screen yet.
  {D_ILI24, true, 320, 240, 320, 0, 24000000, 3, false, false},
};
static inline const TftModel* tftModel(Display d) {
  for (const TftModel& m : TFT_MODELS)
    if (m.display == d) return &m;
  return nullptr;
}

/** LovyanGFX's rotation (4 to 7 are mirrored) for a screen that is driven with `base` and corrected with `look`. */
static inline uint8_t lookRotation(uint8_t base, uint8_t look) { return base ^ (look & LOOK_TURNED ? 2 : 0) ^ (look & LOOK_MIRRORED ? 6 : 0); }

/** "TOP" and a line at the top edge, and three blocks of colour with their names. It is right when all of that is true. */
static inline void drawTestPicture(Screen& s) {
  const int W = s.w(), H = s.h();
  const bool big = H > 64;
  s.clear();
  s.fillRect(0, 0, W, big ? 6 : 2, C_WHITE);
  s.text(big ? 12 : 2, big ? 36 : 14, "TOP LEFT", big ? 2 : 1);
  if (!s.color()) return;
  static const struct { const char* name; uint16_t color; } BLOCKS[] = {{"RED", 0xF800}, {"GREEN", 0x07E0}, {"BLUE", 0x001F}};
  const int each = W / 3, y = H * 35 / 100, tall = H * 40 / 100;
  for (int i = 0; i < 3; i++) {
    s.fillRect(i * each + 6, y, each - 12, tall, BLOCKS[i].color);
    s.text(i * each + (each - s.textWidth(BLOCKS[i].name, 1)) / 2, y + tall + 24, BLOCKS[i].name, 1);
  }
}
