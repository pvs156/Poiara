#pragma once
// Written by scripts/build-emoji.ts from src/emoji/art.ts. Change that file, not this one.
// The pictures: discs, boxes and triangles on a 100 x 100 grid.
#include <stdint.h>

enum : uint8_t { EMOJI_DISC, EMOJI_BOX, EMOJI_TRI };
struct EmojiShape {
  uint8_t kind, colour;
  uint8_t at[6];
};
/** RGB565, and whether the one-colour screen lights it. */
struct EmojiColour {
  uint16_t rgb;
  bool lit;
};
static const EmojiColour EMOJI_COLOURS[] = {
  {0x0000, false},  // black
  {0x4942, false},  // dark
  {0x3943, true},  // ink
  {0xFFFF, true},  // white
  {0xFFFF, false},  // snow
  {0xFE47, true},  // yellow
  {0xF4C3, true},  // gold
  {0xFBE4, true},  // orange
  {0xF1C9, true},  // red
  {0xF1C9, false},  // rose
  {0xFC36, true},  // pink
  {0xFC6B, false},  // blush
  {0x3D5E, true},  // blue
  {0xC75F, false},  // sky
  {0x4DC8, true},  // green
  {0x9B06, true},  // brown
  {0xB5F8, true},  // grey
};
static const EmojiShape EMOJI_SHAPES[] = {
  // smile
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 56, 24, 0, 0, 0}},
  {EMOJI_DISC, 5, {50, 48, 25, 0, 0, 0}},
  {EMOJI_DISC, 1, {34, 42, 7, 0, 0, 0}},
  {EMOJI_DISC, 1, {66, 42, 7, 0, 0, 0}},
  {EMOJI_DISC, 11, {20, 58, 7, 0, 0, 0}},
  {EMOJI_DISC, 11, {80, 58, 7, 0, 0, 0}},
  // laughing
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 54, 28, 0, 0, 0}},
  {EMOJI_BOX, 5, {20, 24, 60, 31, 0, 0}},
  {EMOJI_BOX, 4, {28, 55, 44, 8, 0, 0}},
  {EMOJI_BOX, 1, {22, 38, 20, 6, 3, 0}},
  {EMOJI_BOX, 1, {58, 38, 20, 6, 3, 0}},
  {EMOJI_DISC, 12, {13, 58, 11, 0, 0, 0}},
  {EMOJI_DISC, 12, {87, 58, 11, 0, 0, 0}},
  // heart eyes
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 56, 24, 0, 0, 0}},
  {EMOJI_DISC, 5, {50, 48, 25, 0, 0, 0}},
  {EMOJI_DISC, 9, {25, 36, 8, 0, 0, 0}},
  {EMOJI_DISC, 9, {37, 36, 8, 0, 0, 0}},
  {EMOJI_TRI, 9, {17, 39, 45, 39, 31, 56}},
  {EMOJI_DISC, 9, {63, 36, 8, 0, 0, 0}},
  {EMOJI_DISC, 9, {75, 36, 8, 0, 0, 0}},
  {EMOJI_TRI, 9, {55, 39, 83, 39, 69, 56}},
  // sunglasses
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 56, 24, 0, 0, 0}},
  {EMOJI_DISC, 5, {50, 48, 25, 0, 0, 0}},
  {EMOJI_BOX, 1, {12, 32, 34, 22, 9, 0}},
  {EMOJI_BOX, 1, {54, 32, 34, 22, 9, 0}},
  {EMOJI_BOX, 1, {42, 35, 16, 5, 0, 0}},
  // wink
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 56, 24, 0, 0, 0}},
  {EMOJI_DISC, 5, {50, 48, 25, 0, 0, 0}},
  {EMOJI_DISC, 1, {34, 42, 7, 0, 0, 0}},
  {EMOJI_BOX, 1, {57, 39, 19, 6, 3, 0}},
  {EMOJI_DISC, 11, {20, 58, 7, 0, 0, 0}},
  {EMOJI_DISC, 11, {80, 58, 7, 0, 0, 0}},
  // sad
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 76, 15, 0, 0, 0}},
  {EMOJI_DISC, 5, {50, 81, 14, 0, 0, 0}},
  {EMOJI_DISC, 1, {34, 42, 7, 0, 0, 0}},
  {EMOJI_DISC, 1, {66, 42, 7, 0, 0, 0}},
  {EMOJI_DISC, 12, {28, 64, 9, 0, 0, 0}},
  {EMOJI_TRI, 12, {20, 61, 36, 61, 28, 48}},
  // sleeping
  {EMOJI_DISC, 5, {50, 50, 46, 0, 0, 0}},
  {EMOJI_BOX, 1, {22, 44, 20, 6, 3, 0}},
  {EMOJI_BOX, 1, {54, 44, 20, 6, 3, 0}},
  {EMOJI_DISC, 1, {48, 68, 9, 0, 0, 0}},
  {EMOJI_DISC, 0, {85, 17, 15, 0, 0, 0}},
  {EMOJI_BOX, 3, {74, 5, 21, 5, 0, 0}},
  {EMOJI_BOX, 3, {74, 25, 21, 5, 0, 0}},
  {EMOJI_TRI, 3, {88, 9, 95, 9, 74, 26}},
  {EMOJI_TRI, 3, {95, 9, 81, 26, 74, 26}},
  // heart
  {EMOJI_DISC, 8, {28, 32, 24, 0, 0, 0}},
  {EMOJI_DISC, 8, {72, 32, 24, 0, 0, 0}},
  {EMOJI_BOX, 8, {28, 32, 44, 18, 0, 0}},
  {EMOJI_TRI, 8, {8, 45, 92, 45, 50, 95}},
  {EMOJI_DISC, 13, {25, 28, 6, 0, 0, 0}},
  // star
  {EMOJI_TRI, 5, {62, 33, 70, 56, 50, 71}},
  {EMOJI_TRI, 5, {62, 33, 50, 71, 30, 56}},
  {EMOJI_TRI, 5, {62, 33, 30, 56, 38, 33}},
  {EMOJI_TRI, 5, {50, 1, 62, 33, 38, 33}},
  {EMOJI_TRI, 5, {97, 35, 70, 56, 62, 33}},
  {EMOJI_TRI, 5, {79, 90, 50, 71, 70, 56}},
  {EMOJI_TRI, 5, {21, 90, 30, 56, 50, 71}},
  {EMOJI_TRI, 5, {3, 35, 38, 33, 30, 56}},
  // sun
  {EMOJI_TRI, 6, {50, 1, 59, 21, 41, 21}},
  {EMOJI_TRI, 6, {85, 15, 77, 36, 64, 23}},
  {EMOJI_TRI, 6, {99, 50, 79, 59, 79, 41}},
  {EMOJI_TRI, 6, {85, 85, 64, 77, 77, 64}},
  {EMOJI_TRI, 6, {50, 99, 41, 79, 59, 79}},
  {EMOJI_TRI, 6, {15, 85, 23, 64, 36, 77}},
  {EMOJI_TRI, 6, {1, 50, 21, 41, 21, 59}},
  {EMOJI_TRI, 6, {15, 15, 36, 23, 23, 36}},
  {EMOJI_DISC, 5, {50, 50, 25, 0, 0, 0}},
  // moon
  {EMOJI_DISC, 5, {46, 52, 44, 0, 0, 0}},
  {EMOJI_DISC, 0, {65, 41, 34, 0, 0, 0}},
  // cloud
  {EMOJI_DISC, 3, {27, 60, 21, 0, 0, 0}},
  {EMOJI_DISC, 3, {52, 44, 27, 0, 0, 0}},
  {EMOJI_DISC, 3, {76, 61, 19, 0, 0, 0}},
  {EMOJI_BOX, 3, {26, 58, 51, 23, 10, 0}},
  // rain
  {EMOJI_DISC, 16, {27, 42, 19, 0, 0, 0}},
  {EMOJI_DISC, 16, {52, 28, 24, 0, 0, 0}},
  {EMOJI_DISC, 16, {76, 43, 17, 0, 0, 0}},
  {EMOJI_BOX, 16, {26, 40, 51, 21, 9, 0}},
  {EMOJI_BOX, 12, {26, 70, 7, 20, 3, 0}},
  {EMOJI_BOX, 12, {47, 76, 7, 20, 3, 0}},
  {EMOJI_BOX, 12, {68, 70, 7, 20, 3, 0}},
  // water drop
  {EMOJI_DISC, 12, {50, 64, 31, 0, 0, 0}},
  {EMOJI_TRI, 12, {22, 51, 78, 51, 50, 4}},
  {EMOJI_DISC, 13, {38, 68, 8, 0, 0, 0}},
  // fire
  {EMOJI_DISC, 7, {50, 66, 31, 0, 0, 0}},
  {EMOJI_TRI, 7, {20, 60, 46, 3, 70, 48}},
  {EMOJI_TRI, 7, {50, 52, 81, 63, 78, 26}},
  {EMOJI_DISC, 5, {50, 76, 18, 0, 0, 0}},
  {EMOJI_TRI, 5, {34, 68, 66, 68, 50, 40}},
  // plant
  {EMOJI_BOX, 14, {47, 46, 7, 50, 3, 0}},
  {EMOJI_DISC, 14, {26, 36, 18, 0, 0, 0}},
  {EMOJI_TRI, 14, {14, 49, 40, 25, 50, 62}},
  {EMOJI_DISC, 14, {75, 26, 20, 0, 0, 0}},
  {EMOJI_TRI, 14, {59, 14, 88, 41, 50, 54}},
  // flower
  {EMOJI_DISC, 10, {50, 22, 20, 0, 0, 0}},
  {EMOJI_DISC, 10, {77, 41, 20, 0, 0, 0}},
  {EMOJI_DISC, 10, {66, 73, 20, 0, 0, 0}},
  {EMOJI_DISC, 10, {34, 73, 20, 0, 0, 0}},
  {EMOJI_DISC, 10, {23, 41, 20, 0, 0, 0}},
  {EMOJI_DISC, 6, {50, 50, 12, 0, 0, 0}},
  {EMOJI_DISC, 1, {50, 50, 7, 0, 0, 0}},
  // coffee
  {EMOJI_DISC, 3, {76, 58, 16, 0, 0, 0}},
  {EMOJI_DISC, 0, {76, 58, 8, 0, 0, 0}},
  {EMOJI_BOX, 3, {16, 38, 58, 48, 14, 0}},
  {EMOJI_BOX, 1, {23, 43, 44, 9, 4, 0}},
  {EMOJI_BOX, 3, {6, 90, 78, 7, 3, 0}},
  {EMOJI_BOX, 16, {28, 12, 6, 19, 3, 0}},
  {EMOJI_BOX, 16, {42, 7, 6, 24, 3, 0}},
  {EMOJI_BOX, 16, {56, 12, 6, 19, 3, 0}},
  // apple
  {EMOJI_BOX, 15, {47, 10, 6, 28, 3, 0}},
  {EMOJI_DISC, 14, {64, 18, 10, 0, 0, 0}},
  {EMOJI_DISC, 8, {32, 54, 25, 0, 0, 0}},
  {EMOJI_DISC, 8, {68, 54, 25, 0, 0, 0}},
  {EMOJI_DISC, 8, {41, 70, 25, 0, 0, 0}},
  {EMOJI_DISC, 8, {59, 70, 25, 0, 0, 0}},
  {EMOJI_DISC, 13, {25, 48, 6, 0, 0, 0}},
  // plate
  {EMOJI_DISC, 3, {50, 50, 31, 0, 0, 0}},
  {EMOJI_DISC, 16, {50, 50, 21, 0, 0, 0}},
  {EMOJI_DISC, 4, {50, 50, 17, 0, 0, 0}},
  {EMOJI_BOX, 16, {6, 12, 3, 24, 1, 0}},
  {EMOJI_BOX, 16, {11, 12, 3, 24, 1, 0}},
  {EMOJI_BOX, 16, {3, 32, 14, 9, 4, 0}},
  {EMOJI_BOX, 16, {7, 36, 6, 54, 3, 0}},
  {EMOJI_BOX, 16, {85, 12, 11, 42, 5, 0}},
  {EMOJI_BOX, 16, {86, 40, 6, 50, 3, 0}},
  // cake
  {EMOJI_BOX, 12, {46, 26, 8, 26, 2, 0}},
  {EMOJI_DISC, 5, {50, 15, 8, 0, 0, 0}},
  {EMOJI_BOX, 10, {12, 52, 76, 40, 8, 0}},
  {EMOJI_BOX, 4, {12, 48, 76, 16, 8, 0}},
  {EMOJI_DISC, 4, {28, 64, 7, 0, 0, 0}},
  {EMOJI_DISC, 4, {50, 65, 8, 0, 0, 0}},
  {EMOJI_DISC, 4, {72, 64, 7, 0, 0, 0}},
  {EMOJI_BOX, 16, {4, 91, 92, 6, 3, 0}},
  // party
  {EMOJI_TRI, 6, {6, 95, 24, 42, 58, 76}},
  {EMOJI_TRI, 8, {14, 72, 19, 57, 43, 81}},
  {EMOJI_DISC, 8, {46, 34, 6, 0, 0, 0}},
  {EMOJI_DISC, 12, {66, 14, 6, 0, 0, 0}},
  {EMOJI_DISC, 14, {88, 34, 6, 0, 0, 0}},
  {EMOJI_DISC, 10, {70, 48, 6, 0, 0, 0}},
  {EMOJI_DISC, 5, {90, 66, 6, 0, 0, 0}},
  {EMOJI_DISC, 5, {40, 10, 6, 0, 0, 0}},
  {EMOJI_BOX, 14, {58, 28, 13, 6, 2, 0}},
  {EMOJI_BOX, 12, {74, 64, 6, 13, 2, 0}},
  {EMOJI_BOX, 10, {82, 8, 7, 13, 2, 0}},
  // gift
  {EMOJI_DISC, 5, {36, 20, 13, 0, 0, 0}},
  {EMOJI_DISC, 0, {36, 20, 6, 0, 0, 0}},
  {EMOJI_DISC, 5, {64, 20, 13, 0, 0, 0}},
  {EMOJI_DISC, 0, {64, 20, 6, 0, 0, 0}},
  {EMOJI_BOX, 8, {12, 48, 76, 47, 6, 0}},
  {EMOJI_BOX, 8, {6, 31, 88, 20, 5, 0}},
  {EMOJI_BOX, 5, {43, 31, 14, 64, 0, 0}},
  {EMOJI_BOX, 1, {41, 31, 2, 64, 0, 0}},
  {EMOJI_BOX, 1, {57, 31, 2, 64, 0, 0}},
  // bell
  {EMOJI_DISC, 6, {50, 10, 7, 0, 0, 0}},
  {EMOJI_DISC, 5, {50, 40, 29, 0, 0, 0}},
  {EMOJI_BOX, 5, {21, 40, 58, 34, 0, 0}},
  {EMOJI_BOX, 6, {10, 71, 80, 10, 5, 0}},
  {EMOJI_DISC, 6, {50, 87, 9, 0, 0, 0}},
  // alarm clock
  {EMOJI_DISC, 8, {22, 18, 14, 0, 0, 0}},
  {EMOJI_DISC, 8, {78, 18, 14, 0, 0, 0}},
  {EMOJI_TRI, 8, {20, 97, 34, 82, 24, 76}},
  {EMOJI_TRI, 8, {80, 97, 66, 82, 76, 76}},
  {EMOJI_DISC, 8, {50, 54, 41, 0, 0, 0}},
  {EMOJI_DISC, 4, {50, 54, 32, 0, 0, 0}},
  {EMOJI_BOX, 2, {47, 32, 6, 25, 3, 0}},
  {EMOJI_BOX, 2, {47, 51, 22, 6, 3, 0}},
  // pill
  {EMOJI_BOX, 3, {4, 31, 92, 38, 19, 0}},
  {EMOJI_BOX, 8, {4, 31, 38, 38, 19, 0}},
  {EMOJI_BOX, 8, {25, 31, 25, 38, 0, 0}},
  {EMOJI_BOX, 1, {49, 31, 3, 38, 0, 0}},
  {EMOJI_BOX, 13, {18, 38, 24, 5, 2, 0}},
  // book
  {EMOJI_BOX, 12, {2, 22, 96, 66, 6, 0}},
  {EMOJI_BOX, 3, {7, 16, 42, 64, 4, 0}},
  {EMOJI_BOX, 3, {51, 16, 42, 64, 4, 0}},
  {EMOJI_BOX, 1, {14, 28, 27, 4, 0, 0}},
  {EMOJI_BOX, 1, {14, 40, 27, 4, 0, 0}},
  {EMOJI_BOX, 1, {14, 52, 18, 4, 0, 0}},
  {EMOJI_BOX, 1, {59, 28, 27, 4, 0, 0}},
  {EMOJI_BOX, 1, {59, 40, 27, 4, 0, 0}},
  {EMOJI_BOX, 1, {59, 52, 18, 4, 0, 0}},
  // tick
  {EMOJI_BOX, 14, {5, 5, 90, 90, 18, 0}},
  {EMOJI_TRI, 4, {20, 52, 30, 42, 44, 76}},
  {EMOJI_TRI, 4, {30, 42, 44, 56, 44, 76}},
  {EMOJI_TRI, 4, {44, 56, 72, 25, 82, 35}},
  {EMOJI_TRI, 4, {44, 56, 82, 35, 44, 76}},
  // thumbs up
  {EMOJI_BOX, 12, {6, 46, 18, 44, 4, 0}},
  {EMOJI_BOX, 5, {29, 44, 50, 46, 12, 0}},
  {EMOJI_TRI, 5, {29, 58, 62, 48, 44, 18}},
  {EMOJI_DISC, 5, {50, 17, 11, 0, 0, 0}},
  {EMOJI_BOX, 5, {40, 17, 21, 36, 9, 0}},
  {EMOJI_BOX, 1, {57, 55, 24, 3, 0, 0}},
  {EMOJI_BOX, 1, {57, 66, 24, 3, 0, 0}},
  {EMOJI_BOX, 1, {57, 77, 22, 3, 0, 0}},
  // cat
  {EMOJI_TRI, 7, {10, 6, 12, 54, 50, 24}},
  {EMOJI_TRI, 7, {90, 6, 88, 54, 50, 24}},
  {EMOJI_DISC, 7, {50, 57, 40, 0, 0, 0}},
  {EMOJI_DISC, 1, {33, 50, 7, 0, 0, 0}},
  {EMOJI_DISC, 1, {67, 50, 7, 0, 0, 0}},
  {EMOJI_TRI, 1, {43, 62, 57, 62, 50, 70}},
  {EMOJI_BOX, 1, {48, 69, 3, 8, 0, 0}},
  {EMOJI_BOX, 1, {14, 64, 18, 3, 0, 0}},
  {EMOJI_BOX, 1, {14, 73, 18, 3, 0, 0}},
  {EMOJI_BOX, 1, {68, 64, 18, 3, 0, 0}},
  {EMOJI_BOX, 1, {68, 73, 18, 3, 0, 0}},
  // dog
  {EMOJI_DISC, 6, {50, 50, 37, 0, 0, 0}},
  {EMOJI_BOX, 15, {4, 14, 24, 52, 12, 0}},
  {EMOJI_BOX, 15, {72, 14, 24, 52, 12, 0}},
  {EMOJI_DISC, 3, {50, 68, 22, 0, 0, 0}},
  {EMOJI_DISC, 1, {35, 44, 6, 0, 0, 0}},
  {EMOJI_DISC, 1, {65, 44, 6, 0, 0, 0}},
  {EMOJI_BOX, 1, {41, 55, 18, 12, 6, 0}},
  {EMOJI_BOX, 1, {48, 65, 4, 10, 0, 0}},
  {EMOJI_DISC, 8, {50, 80, 6, 0, 0, 0}},
  // music
  {EMOJI_DISC, 12, {24, 78, 16, 0, 0, 0}},
  {EMOJI_DISC, 12, {74, 70, 16, 0, 0, 0}},
  {EMOJI_BOX, 12, {32, 20, 8, 58, 0, 0}},
  {EMOJI_BOX, 12, {82, 12, 8, 58, 0, 0}},
  {EMOJI_TRI, 12, {32, 20, 90, 10, 90, 28}},
  {EMOJI_TRI, 12, {32, 20, 90, 28, 32, 38}},
  // rocket
  {EMOJI_TRI, 8, {30, 52, 30, 84, 12, 84}},
  {EMOJI_TRI, 8, {70, 52, 70, 84, 88, 84}},
  {EMOJI_TRI, 5, {38, 78, 62, 78, 50, 99}},
  {EMOJI_BOX, 3, {30, 28, 40, 52, 10, 0}},
  {EMOJI_TRI, 8, {30, 36, 70, 36, 50, 2}},
  {EMOJI_DISC, 1, {50, 48, 10, 0, 0, 0}},
  {EMOJI_DISC, 12, {50, 48, 7, 0, 0, 0}},
  // house
  {EMOJI_BOX, 5, {18, 46, 64, 48, 3, 0}},
  {EMOJI_TRI, 8, {2, 50, 98, 50, 50, 6}},
  {EMOJI_BOX, 1, {42, 64, 17, 30, 2, 0}},
  {EMOJI_BOX, 13, {24, 58, 13, 13, 1, 0}},
  {EMOJI_BOX, 13, {64, 58, 13, 13, 1, 0}},
};
struct EmojiArt {
  uint16_t first;
  uint8_t count;
};
static const EmojiArt EMOJI_ARTS[] = {
  {0, 7},  // smile
  {7, 8},  // laughing
  {15, 9},  // heart eyes
  {24, 6},  // sunglasses
  {30, 7},  // wink
  {37, 7},  // sad
  {44, 9},  // sleeping
  {53, 5},  // heart
  {58, 8},  // star
  {66, 9},  // sun
  {75, 2},  // moon
  {77, 4},  // cloud
  {81, 7},  // rain
  {88, 3},  // water drop
  {91, 5},  // fire
  {96, 5},  // plant
  {101, 7},  // flower
  {108, 8},  // coffee
  {116, 7},  // apple
  {123, 9},  // plate
  {132, 8},  // cake
  {140, 11},  // party
  {151, 9},  // gift
  {160, 5},  // bell
  {165, 8},  // alarm clock
  {173, 5},  // pill
  {178, 9},  // book
  {187, 5},  // tick
  {192, 8},  // thumbs up
  {200, 11},  // cat
  {211, 9},  // dog
  {220, 6},  // music
  {226, 7},  // rocket
  {233, 5},  // house
};
/** Every emoji it knows, in order, and its picture. */
struct EmojiChar {
  uint32_t code;
  uint8_t art;
};
static const EmojiChar EMOJI_CHARS[] = {
  {0x0231A, 24},
  {0x023F0, 24},
  {0x023F1, 24},
  {0x023F2, 24},
  {0x02600, 9},
  {0x02601, 11},
  {0x02611, 27},
  {0x02614, 12},
  {0x02615, 17},
  {0x02618, 15},
  {0x02639, 5},
  {0x0263A, 0},
  {0x02665, 7},
  {0x02705, 27},
  {0x02714, 27},
  {0x02728, 8},
  {0x02764, 7},
  {0x02B50, 8},
  {0x1F305, 9},
  {0x1F319, 10},
  {0x1F31A, 10},
  {0x1F31B, 10},
  {0x1F31C, 10},
  {0x1F31E, 9},
  {0x1F31F, 8},
  {0x1F324, 9},
  {0x1F326, 12},
  {0x1F327, 12},
  {0x1F331, 15},
  {0x1F335, 15},
  {0x1F337, 16},
  {0x1F338, 16},
  {0x1F339, 16},
  {0x1F33A, 16},
  {0x1F33B, 16},
  {0x1F33C, 16},
  {0x1F33F, 15},
  {0x1F340, 15},
  {0x1F34A, 18},
  {0x1F34C, 18},
  {0x1F34E, 18},
  {0x1F34F, 18},
  {0x1F353, 18},
  {0x1F354, 19},
  {0x1F355, 19},
  {0x1F370, 20},
  {0x1F372, 19},
  {0x1F374, 19},
  {0x1F375, 17},
  {0x1F37D, 19},
  {0x1F381, 22},
  {0x1F382, 20},
  {0x1F388, 21},
  {0x1F389, 21},
  {0x1F38A, 21},
  {0x1F3B5, 31},
  {0x1F3B6, 31},
  {0x1F3BC, 31},
  {0x1F3E0, 33},
  {0x1F3E1, 33},
  {0x1F408, 29},
  {0x1F415, 30},
  {0x1F431, 29},
  {0x1F436, 30},
  {0x1F43E, 30},
  {0x1F44D, 28},
  {0x1F489, 25},
  {0x1F48A, 25},
  {0x1F490, 16},
  {0x1F495, 7},
  {0x1F496, 7},
  {0x1F497, 7},
  {0x1F499, 7},
  {0x1F49A, 7},
  {0x1F49B, 7},
  {0x1F49C, 7},
  {0x1F4A4, 6},
  {0x1F4A6, 13},
  {0x1F4A7, 13},
  {0x1F4D5, 26},
  {0x1F4D6, 26},
  {0x1F4D7, 26},
  {0x1F4D8, 26},
  {0x1F4D9, 26},
  {0x1F4DA, 26},
  {0x1F514, 23},
  {0x1F525, 14},
  {0x1F550, 24},
  {0x1F552, 24},
  {0x1F55B, 24},
  {0x1F600, 0},
  {0x1F601, 0},
  {0x1F602, 1},
  {0x1F603, 0},
  {0x1F604, 0},
  {0x1F605, 1},
  {0x1F606, 1},
  {0x1F609, 4},
  {0x1F60A, 0},
  {0x1F60D, 2},
  {0x1F60E, 3},
  {0x1F614, 5},
  {0x1F618, 2},
  {0x1F61E, 5},
  {0x1F622, 5},
  {0x1F62A, 6},
  {0x1F62D, 5},
  {0x1F634, 6},
  {0x1F638, 29},
  {0x1F63A, 29},
  {0x1F641, 5},
  {0x1F642, 0},
  {0x1F680, 32},
  {0x1F6B0, 13},
  {0x1F6CE, 23},
  {0x1F923, 1},
  {0x1F957, 19},
  {0x1F95B, 13},
  {0x1F964, 13},
  {0x1F970, 2},
  {0x1F971, 6},
  {0x1F973, 21},
  {0x1F9AE, 30},
  {0x1F9C1, 20},
  {0x1F9E1, 7},
  {0x1FA79, 25},
  {0x1FAB4, 15},
  {0x1FAD6, 17},
  {0x1FAD7, 13},
};
static const int EMOJI_CHAR_COUNT = sizeof(EMOJI_CHARS) / sizeof(EMOJI_CHARS[0]);
