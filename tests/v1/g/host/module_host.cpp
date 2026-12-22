// Host-side test of mod_behavior.h with the real mod_button.h, mod_buzzer.h and alert_start()/alert_stop() around it
// (the last two are cut out of poiara.ino by the test, into ino_alerts.h). Pins, sound, clock and storage are fakes.
// Usage: module_host <settings json> <nvs file> <step>...   Every step prints "<step> | <what the bot did>".
//   boot              setup(), as far as behavior goes: the greeting it skips, then setup_behavior()
//   clock:<weekday>:<HH>:<MM>[:<day>]   sets the clock (it then stands still)
//   noclock           the clock is not set
//   loop              a second passes, then one loop pass
//   wait:<ms>         that much time passes in loop passes of 50 ms
//   press             a short press of the button
//   remind:<text>     an on-bot reminder goes off
//   look              what the screen shows: "<title>/<text>/<face>", the status line, and whether it is quiet
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdarg>
#include <ctime>
#include <string>
#include "settings_core.h"
#include "hooks.h"
#include "link_core.h"

std::string nvsPath;
int nvsWrites = 0;
static std::string did;
static void note(const std::string& what) { did += (did.empty() ? "" : "; ") + what; }

static unsigned long now_ms = 5000;
static unsigned long millis() { return now_ms; }
static void delay(unsigned long ms) { now_ms += ms; }
#define INPUT_PULLUP 2
#define HIGH 1
#define LOW 0
static void pinMode(int, int) {}
static int digitalRead(int) { return HIGH; }
static void ledcAttach(int, int, int) {}
static int pinTone = 0;
static void ledcWriteTone(int, int hz) {
  if (hz != pinTone) note(hz ? "tone " + std::to_string(hz) : "tone off");
  pinTone = hz;
}
struct {
  void printf(const char* fmt, ...) {
    char buf[300];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    std::string s = buf;
    while (!s.empty() && s.back() == '\n') s.pop_back();
    note("log \"" + s + "\"");
  }
  void println(const char* s) { this->printf("%s", s); }
} Serial;

Settings S;
struct State { bool alerting = false; char alertText[80] = {0}; uint32_t alertSince = 0; bool listening = false; } g;
void alert_start(const char* text);
void alert_stop();

static bool audioOn = false;
static void tone_ms(int hz, int) { note("speaker " + std::to_string(hz)); }
static void chime() { note("chime"); }
static bool nodOn = false;
static void nod_once() { if (nodOn) note("nod"); }
static void face_smile() { note("smile"); }
static void gesture() { note("gesture"); }
static void speech_play(const char*) { note("speech"); }
static void talk_start() {}
static void talk_stop() {}

static bool clockSet = false;
static struct tm wall;
bool time_now(struct tm* t) {
  if (clockSet) *t = wall;
  return clockSet;
}

#include "mod_buzzer.h"
#include "mod_button.h"
#include "mod_behavior.h"
#include "mod_check.h"
#include "ino_alerts.h"

void link_event(const char* name, JsonObjectConst data) {
  char line[600];
  if (linkFormatEvent(name, data, line, sizeof(line))) note(line);
  else note("BAD EVENT");
}

static void pass() {
  loop_alert_sound(g.alerting && behavior_quiet_now());
  loop_behavior();
}

int main(int argc, char** argv) {
  if (argc < 4) return 2;
  std::string json;
  FILE* f = fopen(argv[1], "rb");
  if (!f) return 2;
  for (int c; (c = fgetc(f)) != EOF;) json += (char)c;
  fclose(f);
  if (!settingsFromJson(json.c_str(), json.size(), &S)) return 3;
  nvsPath = argv[2];
  memset(&wall, 0, sizeof(wall));
  for (int i = 3; i < argc; i++) {
    std::string step = argv[i];
    did.clear();
    if (step == "boot") {
      const bool greet = !behavior_on_boot();
      note(greet ? "greeting" : "no greeting");
      audioOn = S.amp.bclk >= 0;
      if (S.has(F_ALARM_SOUND) && S.pins.buzzer >= 0) setup_buzzer();
      nodOn = S.has(F_NOD) && S.pins.servo >= 0;
      if ((S.has(F_DISMISS_BUTTON) || S.has(F_VOICE)) && S.pins.button >= 0) setup_button();
      setup_behavior();
    } else if (step.rfind("clock:", 0) == 0) {
      int day = 100;
      sscanf(step.c_str(), "clock:%d:%d:%d:%d", &wall.tm_wday, &wall.tm_hour, &wall.tm_min, &day);
      wall.tm_yday = day;
      wall.tm_year = 126;
      clockSet = true;
    } else if (step == "noclock") {
      clockSet = false;
    } else if (step == "loop") {
      now_ms += 1000;
      pass();
    } else if (step.rfind("wait:", 0) == 0) {
      for (unsigned long end = now_ms + atol(step.c_str() + 5); now_ms < end; now_ms += 50) pass();
    } else if (step == "press") {
      on_button();
    } else if (step.rfind("remind:", 0) == 0) {
      alert_start(step.c_str() + 7);
    } else if (step == "look") {
      AlertView v = behavior_alert_view();
      note(g.alerting ? std::string(v.title) + "/" + v.text + "/" + (v.face ? "face" : "") : "nothing");
      note(std::string("status \"") + behavior_status() + "\"");
      note(behavior_smiling() ? "smiling" : "not smiling");
      note(behavior_quiet_now() ? "quiet" : "not quiet");
      note("writes " + std::to_string(nvsWrites));
    } else {
      return 2;
    }
    printf("%s | %s\n", step.c_str(), did.c_str());
  }
  (void)loop_button;
  return 0;
}
