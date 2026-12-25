// Host-side test of look_core.h and the volume cap in wav_core.h. Usage:
//   look_host rotation <base> <look bits>
//   look_host picture <w> <h> <colour 0|1>      → every shape and word of the test picture
//   look_host quieter <sample>...               → the samples as the speaker gets them
//   look_host settings <settings json>          → display, look, the microphone's L/R pin
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include "look_core.h"
#include "wav_core.h"

struct Paper : Screen {
  int width, height;
  bool colours;
  int w() override { return width; }
  int h() override { return height; }
  bool color() override { return colours; }
  void clear() override {}
  void fillRoundRect(int, int, int, int, int, uint16_t) override {}
  void fillRect(int x, int y, int w, int h, uint16_t c) override { printf("box %d %d %d %d %04X\n", x, y, w, h, c); }
  void fillCircle(int, int, int, uint16_t) override {}
  void fillTriangle(int, int, int, int, int, int, uint16_t) override {}
  void text(int x, int y, const char* s, uint8_t size) override { printf("text %d %d %d %s\n", x, y, size, s); }
  int textWidth(const char* s, uint8_t) override { return (int)strlen(s) * 9; }
  void flush() override {}
};

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  if (!strcmp(argv[1], "rotation") && argc == 4) return printf("%d\n", lookRotation(atoi(argv[2]), atoi(argv[3]))), 0;
  if (!strcmp(argv[1], "picture") && argc == 5) {
    Paper p;
    p.width = atoi(argv[2]), p.height = atoi(argv[3]), p.colours = argv[4][0] == '1';
    drawTestPicture(p);
    return 0;
  }
  if (!strcmp(argv[1], "quieter")) {
    std::vector<uint8_t> pcm;
    for (int i = 2; i < argc; i++) pcm.push_back(atoi(argv[i]) & 0xFF), pcm.push_back((atoi(argv[i]) >> 8) & 0xFF);
    pcm.push_back(77);  // a cut-off last sample
    wav_quieter(pcm.data(), pcm.size());
    for (size_t i = 0; i + 1 < pcm.size(); i += 2) printf("%d ", (int16_t)(pcm[i] | (pcm[i + 1] << 8)));
    printf("%d\n", pcm.back());
    return 0;
  }
  if (!strcmp(argv[1], "settings")) {
    static Settings s;
    if (!settingsFromJson(argv[2], strlen(argv[2]), &s)) return 3;
    const TftModel* m = tftModel(s.display);
    printf("display %d look %d lr %d model %s\n", s.display, s.look, s.mic.lr, !m ? "none" : m->ili9341 ? "ILI9341" : "ST7789");
    return 0;
  }
  return 2;
}
