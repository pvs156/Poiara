#pragma once
// What the fake screens (shim/LovyanGFX.hpp, shim/U8g2lib.h) write down. A letter is 10, 14 or 26 px wide, by text size.
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
extern std::vector<std::string> drawn;
static const int LETTER[] = {0, 10, 14, 26};
static inline void draws(const char* what, int x, int y, const std::string& rest) { drawn.push_back(std::string(what) + " " + std::to_string(x) + "," + std::to_string(y) + " " + rest); }
static inline std::string colourOf(int c) { return c == 0 ? "black" : c == 0xEB07 ? "coral" : c == 1 || c == 0xFFFF ? "white" : "#" + std::to_string(c); }
static inline void draw_box(int x, int y, int w, int h, int r, int c) { draws("box", x, y, std::to_string(w) + "x" + std::to_string(h) + " r" + std::to_string(r) + " " + colourOf(c)); }
static inline void draw_disc(int x, int y, int r, int c) { draws("disc", x, y, "r" + std::to_string(r) + " " + colourOf(c)); }
static inline void draw_tri(int a, int b, int c, int d, int e, int f, int k) { draws("tri", a, b, std::to_string(c) + "," + std::to_string(d) + " " + std::to_string(e) + "," + std::to_string(f) + " " + colourOf(k)); }
static inline void draw_text(int x, int y, int size, const char* s) { draws("text", x, y, std::to_string(size) + " " + s); }
