// Host-side test of the bot's first minute: the real screen (mod_display.h, mod_tft.h) with the real rules, button,
// buzzer and reminders behind it, so what a start-up rule does to the bot's address can be seen on the fake screens.
// alert_start()/alert_stop() are cut out of poiara.ino by the test, into ino_alerts.h.
// Usage: startup_screen_host <settings json> <step>...   Every step prints "<step> | <the words on the screen>".
//   boot:<text>       setup(): the screen, then the bot's address (<text>, or nothing), then the start-up rule
//   wifi:<message>|<note>|<0|1>   what the Wi-Fi puts on the screen from now on, and whether that comes first
//   at:<ms>           loop passes (7 ms each) until that long after the boot step
//   status:<text>     something else in the firmware puts a line on the screen (voice does)
//   remind:<text>     an on-bot reminder goes off
//   press             a short press of the button
#include <algorithm>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <string>
#include "settings_core.h"
#include "hooks.h"
#include "link_core.h"
#include "draws.h"
using std::max;
using std::min;

std::vector<std::string> drawn;
std::string nvsPath;
int nvsWrites = 0;
static unsigned long now_ms = 1000;
static uint32_t millis() { return (uint32_t)now_ms; }
static void delay(unsigned long ms) { now_ms += ms; }
static long random(long) { return 0; }
static void randomSeed(uint32_t) {}
static uint32_t esp_random() { return 0; }
#define INPUT_PULLUP 2
#define HIGH 1
#define LOW 0
static void pinMode(int, int) {}
static int digitalRead(int) { return HIGH; }
static void ledcAttach(int, int, int) {}
static void ledcWriteTone(int, int) {}
static struct {
  void println(const char*) {}
  void printf(const char*, ...) {}
} Serial;
/** The clock is never set here. */
static bool getLocalTime(struct tm*, uint32_t) { return false; }
static void configTzTime(const char*, const char*, const char*) {}

Settings S;
struct State { bool alerting = false; char alertText[80] = {0}; uint32_t alertSince = 0; bool listening = false; } g;
void ui_status(const char* s);
void alert_start(const char* text);
void alert_stop();

#include "mod_display.h"
#include "mod_clock.h"
#include "mod_face.h"
static bool audioOn = false;
static void tone_ms(int, int) {}
static void chime() {}
static void nod_once() {}
static void gesture() { face_smile(); }
static void speech_play(const char*) {}
static void speech_request(const char*) {}
static std::string speech_path(const char* text) { return text; }
static void talk_start() {}
static void talk_stop() {}
#include "mod_buzzer.h"
#include "mod_reminders.h"
#include "mod_button.h"
#include "mod_behavior.h"
void check_note_button() {}
void link_event(const char*, JsonObjectConst) {}
#include "ino_alerts.h"

static std::string words() {
  std::string out;
  for (const std::string& d : drawn) {
    if (d.rfind("text ", 0) != 0) continue;
    const size_t size = d.find(' ', 5) + 1;
    out += (out.empty() ? "" : " ") + d.substr(d.find(' ', size) + 1);
  }
  return out;
}

static std::string wifiMessage, wifiLine;
static bool wifiFirst = false;
const char* wifi_screen() { return wifiMessage.c_str(); }
const char* wifi_note() { return wifiLine.c_str(); }
bool wifi_holds_screen() { return wifiFirst; }

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  std::string json;
  FILE* f = fopen(argv[1], "rb");
  if (!f) return 2;
  for (int c; (c = fgetc(f)) != EOF;) json += (char)c;
  fclose(f);
  if (!settingsFromJson(json.c_str(), json.size(), &S)) return 3;
  unsigned long booted = 0;
  for (int i = 2; i < argc; i++) {
    const std::string step = argv[i], rest = step.substr(step.find(':') + 1);
    if (step.rfind("boot:", 0) == 0) {
      // In the order of setup() in poiara.ino.
      setup_display();
      if (S.has(F_FACE)) setup_face();
      if (S.has(F_ALARM_SOUND) && S.pins.buzzer >= 0) setup_buzzer();
      if ((S.has(F_DISMISS_BUTTON) || S.has(F_VOICE)) && S.pins.button >= 0) setup_button();
      now_ms += 3000;
      if (!rest.empty()) ui_address(rest.c_str());
      setup_clock();
      if (S.has(F_REMINDERS) || S.has(F_VOICE)) setup_reminders();
      setup_behavior();
      booted = now_ms;
    } else if (step.rfind("at:", 0) == 0) {
      for (const unsigned long end = booted + atol(rest.c_str()); now_ms < end; now_ms += 7) {
        loop_display();
        loop_alert_sound(g.alerting && behavior_quiet_now());
        loop_reminders();
        loop_button();
        loop_behavior();
      }
    } else if (step.rfind("wifi:", 0) == 0) {
      const size_t a = rest.find('|'), b = rest.rfind('|');
      wifiMessage = rest.substr(0, a), wifiLine = rest.substr(a + 1, b - a - 1), wifiFirst = rest[b + 1] == '1';
    } else if (step.rfind("status:", 0) == 0) {
      ui_status(rest.c_str());
    } else if (step.rfind("remind:", 0) == 0) {
      alert_start(rest.c_str());
    } else if (step == "press") {
      on_button();
    } else {
      return 2;
    }
    printf("%s | %s\n", step.c_str(), words().c_str());
  }
  (void)reminder_cancel_last;
  (void)reminder_next;
  (void)reminders_routes;
  (void)reminders_html;
  (void)reminders_speech;
  (void)behavior_speech;
  (void)speech_wanted;
  (void)ui_test_picture;
  (void)tft_look;
  return 0;
}
