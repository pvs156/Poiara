#pragma once
// The emoji in a text and how they are drawn. Plain C++ (no Arduino.h): tests/emoji/firmware.test.ts.
// src/emoji/text.ts splits a text the same way, and src/sim/screen.ts draws the same shapes; keep them in step.
#include <string.h>
#include "emoji_art.h"
#include "screen.h"

static const int EMOJI_SHOWN = 3;  // side by side above the words; more than this are left out

/** The next character of a UTF-8 text, moving `s` past it. A broken or cut-off one counts as one byte of no character. */
static inline uint32_t utf8Next(const char*& s) {
  const uint8_t a = (uint8_t)*s++;
  const int more = a < 0xC0 ? 0 : a < 0xE0 ? 1 : a < 0xF0 ? 2 : a < 0xF8 ? 3 : 0;
  if (!more) return a < 0x80 ? a : 0xFFFD;
  uint32_t c = a & (0x3F >> more);
  const char* p = s;
  for (int i = 0; i < more; i++, p++) {
    if (((uint8_t)*p & 0xC0) != 0x80) return 0xFFFD;
    c = c << 6 | ((uint8_t)*p & 0x3F);
  }
  s = p;
  return c;
}

/** Characters that only change how the emoji before them looks. */
static inline bool emojiDressing(uint32_t c) { return c == 0x200D || c == 0xFE0E || c == 0xFE0F || c == 0x20E3 || (c >= 0x1F3FB && c <= 0x1F3FF); }

/** Its picture's place in EMOJI_ARTS, or -1. */
static inline int emojiArt(uint32_t c) {
  int lo = 0, hi = EMOJI_CHAR_COUNT - 1;
  while (lo <= hi) {
    const int mid = (lo + hi) / 2;
    if (EMOJI_CHARS[mid].code == c) return EMOJI_CHARS[mid].art;
    if (EMOJI_CHARS[mid].code < c) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/**
 * Takes the emoji it can draw out of a text: their pictures go into `arts` (up to EMOJI_SHOWN), the rest into `words`,
 * with single blanks. Returns how many pictures there are. A character the bot has no picture of stays in the words.
 */
static inline int emojiSplit(const char* text, uint8_t* arts, char* words, size_t cap) {
  int found = 0;
  size_t n = 0;
  bool blank = false;
  for (const char* s = text; *s;) {
    const char* from = s;
    const uint32_t c = utf8Next(s);
    if (emojiDressing(c) || c == 0xFFFD) continue;
    const int art = emojiArt(c);
    if (art >= 0 && found < EMOJI_SHOWN) arts[found++] = art;
    if (art >= 0 || c == ' ') {
      blank = n > 0;
      continue;
    }
    const size_t len = s - from;
    if (n + len + (blank ? 1 : 0) >= cap) break;
    if (blank) words[n++] = ' ';
    blank = false;
    memcpy(words + n, from, len);
    n += len;
  }
  words[n] = 0;
  return found;
}

/** One picture, `size` pixels square, with its top left corner at x, y. */
static inline void drawEmoji(Screen& s, int art, int x, int y, int size) {
  const EmojiArt& e = EMOJI_ARTS[art];
  for (int i = e.first; i < e.first + e.count; i++) {
    const EmojiShape& h = EMOJI_SHAPES[i];
    const EmojiColour& k = EMOJI_COLOURS[h.colour];
    const uint16_t c = s.color() ? k.rgb : k.lit ? C_WHITE : C_BLACK;
    int v[6];
    for (int j = 0; j < 6; j++) v[j] = h.at[j] * size / 100;
    if (h.kind == EMOJI_DISC) s.fillCircle(x + v[0], y + v[1], v[2], c);
    else if (h.kind == EMOJI_TRI) s.fillTriangle(x + v[0], y + v[1], x + v[2], y + v[3], x + v[4], y + v[5], c);
    else {
      const int w = v[2] < 1 ? 1 : v[2], t = v[3] < 1 ? 1 : v[3];  // a thin line stays a line on the small screen
      if (v[4]) s.fillRoundRect(x + v[0], y + v[1], w, t, v[4], c);
      else s.fillRect(x + v[0], y + v[1], w, t, c);
    }
  }
}
