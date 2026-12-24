// Host-side test of what the bot's screen shows: the real mod_display.h, mod_tft.h, mod_clock.h and mod_face.h, on fake
// screens that write down what is drawn. What the rules want shown is given here; that mod_behavior.h asks for the right
// thing is module_host.cpp's part.
// Usage: display_host <settings json> [clock=HH:MM] [test=HH:MM] [note=<text>] [alert=<title>|<text>] [face] [smile] [status=<text>]
//        [wifi=<full message>] [wifinote=<text>] [picture] [look=<bits>]
//   prints one line per shape or text of one pass of loop_display(), 22 s after the start
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <string>
#include "settings_core.h"
#include "hooks.h"
#include "behavior_core.h"
#include "draws.h"
using std::max;
using std::min;

std::vector<std::string> drawn;
static uint32_t now_ms = 0;
static uint32_t millis() { return now_ms; }
static long random(long) { return 0; }
static void randomSeed(uint32_t) {}
static uint32_t esp_random() { return 0; }
static struct { void println(const char*) {} } Serial;
Settings S;
struct State { bool alerting = false; bool listening = false; } g;

static struct tm wall, test;
static bool clockSet = false, testOn = false, smile = false;
static bool getLocalTime(struct tm* t, uint32_t) {
  if (clockSet) *t = wall;
  return clockSet;
}
static void configTzTime(const char*, const char*, const char*) {}

#include "mod_display.h"
#include "mod_clock.h"
#include "mod_face.h"

static std::string note, title, words;
static AlertView view = {"", "", false};
AlertView behavior_alert_view() { return view; }
const char* behavior_status() { return note.c_str(); }
bool behavior_smiling() { return smile; }
bool behavior_test_clock(struct tm* t) {
  if (testOn) *t = test;
  return testOn;
}

static std::string wifiMessage, wifiLine;
const char* wifi_screen() { return wifiMessage.c_str(); }
const char* wifi_note() { return wifiLine.c_str(); }
bool wifi_holds_screen() { return !wifiMessage.empty(); }

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  std::string json, status;
  bool picture = false;
  FILE* f = fopen(argv[1], "rb");
  if (!f) return 2;
  for (int c; (c = fgetc(f)) != EOF;) json += (char)c;
  fclose(f);
  if (!settingsFromJson(json.c_str(), json.size(), &S)) return 3;
  memset(&wall, 0, sizeof(wall));
  memset(&test, 0, sizeof(test));
  for (int i = 2; i < argc; i++) {
    const std::string a = argv[i], v = a.substr(a.find('=') + 1);
    if (a.rfind("clock=", 0) == 0) clockSet = sscanf(v.c_str(), "%d:%d", &wall.tm_hour, &wall.tm_min) == 2;
    else if (a.rfind("test=", 0) == 0) testOn = sscanf(v.c_str(), "%d:%d", &test.tm_hour, &test.tm_min) == 2;
    else if (a.rfind("note=", 0) == 0) note = v;
    else if (a.rfind("alert=", 0) == 0) g.alerting = true, title = v.substr(0, v.find('|')), words = v.substr(v.find('|') + 1);
    else if (a.rfind("wifi=", 0) == 0) wifiMessage = v;
    else if (a.rfind("wifinote=", 0) == 0) wifiLine = v;
    else if (a == "picture") picture = true;
    else if (a.rfind("look=", 0) == 0) S.look = atoi(v.c_str());
    else if (a == "face") view.face = true;
    else if (a == "smile") smile = true;
    else if (a.rfind("status=", 0) == 0) status = v;
    else return 2;
  }
  view.title = title.c_str();
  view.text = words.c_str();
  setup_display();
  now_ms = 21000;  // the first pass starts with a blink, which is over a second later
  loop_display();
  if (!status.empty()) ui_status(status.c_str());
  if (picture) ui_test_picture();
  now_ms = 22000;
  loop_display();
  if (tft && S.look) printf("rotation %d rgb %d invert %d\n", tft->lcd.rotation, tft->lcd.ili9341.c.rgb_order, tft->lcd.ili9341.c.invert);
  for (const std::string& d : drawn) printf("%s\n", d.c_str());
  (void)setup_clock;
  (void)ui_address;
  (void)tft_look;
  (void)setup_face;
  (void)face_smile;
  return 0;
}
