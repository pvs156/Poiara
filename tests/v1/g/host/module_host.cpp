// Host-side test of mod_behavior.h with the real mod_button.h, mod_buzzer.h, mod_reminders.h and alert_start()/alert_stop() around it
// (the last two are cut out of poiara.ino by the test, into ino_alerts.h). Pins, sound, clock and storage are fakes.
// Usage: module_host <settings json> <nvs file> <step>...   Every step prints "<step> | <what the bot did>".
//   boot              setup(), as far as behavior goes: the greeting it skips, then setup_behavior()
//   clock:<weekday>:<HH>:<MM>[:<day>]   sets the clock (it then stands still)
//   noclock           the clock is not set
//   loop              a second passes, then one loop pass
//   wait:<ms>         that much time passes in loop passes of 50 ms
//   later:<ms>        that much time passes in one go, without a loop pass until its end
//   press             a short press of the button
//   remind:<text>     an on-bot reminder goes off
//   run:<weekday>:<HH>:<MM>[:<SS>]   sets the clock, and it runs on from there
//   until:<ms>        loop passes until that long after the program started (a pass takes 7 ms)
//   zone              someone picks another time zone (the clock itself is set by the next step)
//   nvs:<space>.<key>=<n>     a stored byte is this, as after a power cut in the middle of a save
//   online            the bot comes onto a network: it asks for the speech it needs
//   listen:<0|1>      a voice recording starts / ends
//   daily:<HH>:<MM>:<text>    like add, every day
//   add:<HH>:<MM>:<text>      someone adds a reminder on the bot's page
//   reminders         the reminders in memory, and how many are stored
//   cmd:<command> [<json>]    a request over the link; prints the reply
//   page              the reminders part of the bot's own page is drawn (it must not crash)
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
/** 32 bits, as on the board: it starts again at 0 after 49.7 days. */
static uint32_t millis() { return (uint32_t)now_ms; }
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
static void speech_play(const char* text) { note(std::string("speech ") + text); }
static void talk_start() {}
static void talk_stop() {}

static bool clockSet = false;
static struct tm wall;
/** While the clock runs: when it was set, and to which second of the week. */
static bool clockRuns = false;
static unsigned long runsFrom = 0, setAt = 0;
bool time_now(struct tm* t) {
  if (clockSet && clockRuns) {
    const unsigned long s = runsFrom + (now_ms - setAt) / 1000;
    wall.tm_wday = s / 86400 % 7;
    wall.tm_hour = s / 3600 % 24;
    wall.tm_min = s / 60 % 60;
    wall.tm_sec = s % 60;
    wall.tm_yday = 100 + s / 86400;
    wall.tm_year = 126;
  }
  if (clockSet) *t = wall;
  return clockSet;
}
static bool getLocalTime(struct tm* t, uint32_t) { return time_now(t); }
static void speech_request(const char* text) { note(std::string("fetch speech ") + text); }
static std::string speech_path(const char* text) { return std::string("/t/") + text; }

#include "mod_buzzer.h"
#include "mod_reminders.h"
#include "mod_button.h"
#include "mod_behavior.h"
// The device checks only count the press; the module itself needs Wi-Fi and is tested by its own stream.
void check_note_button() {}
#include "ino_alerts.h"

void link_event(const char* name, JsonObjectConst data) {
  char line[600];
  if (linkFormatEvent(name, data, line, sizeof(line))) note(line);
  else note("BAD EVENT");
}

static void pass() {
  loop_alert_sound(g.alerting && behavior_quiet_now());
  loop_reminders();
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
      if (S.has(F_REMINDERS) || S.has(F_VOICE)) setup_reminders();
      setup_behavior();
    } else if (step.rfind("clock:", 0) == 0) {
      int day = 100;
      sscanf(step.c_str(), "clock:%d:%d:%d:%d", &wall.tm_wday, &wall.tm_hour, &wall.tm_min, &day);
      wall.tm_yday = day;
      wall.tm_year = 126;
      clockSet = true;
      clockRuns = false;
    } else if (step.rfind("run:", 0) == 0) {
      int d = 0, h = 0, m = 0, sec = 0;
      sscanf(step.c_str(), "run:%d:%d:%d:%d", &d, &h, &m, &sec);
      runsFrom = d * 86400ul + h * 3600ul + m * 60ul + sec;
      setAt = now_ms;
      clockSet = clockRuns = true;
    } else if (step == "online") {
      reminders_speech();
      behavior_speech();
    } else if (step == "zone") {
      minuteMoves++;
    } else if (step.rfind("nvs:", 0) == 0) {
      const size_t dot = step.find('.'), eq = step.find('=');
      Preferences p;
      p.begin(step.substr(4, dot - 4).c_str(), false);
      p.putUChar(step.substr(dot + 1, eq - dot - 1).c_str(), atoi(step.c_str() + eq + 1));
    } else if (step.rfind("listen:", 0) == 0) {
      g.listening = step[7] == '1';
    } else if (step.rfind("daily:", 0) == 0) {
      note(reminder_add(atoi(step.c_str() + 6), atoi(step.c_str() + 9), step.c_str() + 12, true) ? "added" : "refused");
    } else if (step.rfind("add:", 0) == 0) {
      note(reminder_add(atoi(step.c_str() + 4), atoi(step.c_str() + 7), step.c_str() + 10, false) ? "added" : "refused");
    } else if (step == "reminders") {
      for (int k = 0; k < remCount; k++) note(rems[k].text);
      Preferences p;
      p.begin("rem", true);
      note("stored " + std::to_string(p.getUChar("n", 0)));
    } else if (step.rfind("cmd:", 0) == 0) {
      const LinkCommand* const tables[] = {BEHAVIOR_COMMANDS, nullptr};
      LinkRequest req;
      static char out[LINK_MAX_REPLY + 2];
      if (!linkParse(("@poi 1 " + step.substr(4)).c_str(), &req) || !linkDispatch(tables, req, out, sizeof(out))) return 4;
      note(out);
    } else if (step == "page") {
      note(reminders_html().empty() ? "empty" : "drawn");
    } else if (step == "noclock") {
      clockSet = false;
    } else if (step == "loop") {
      now_ms += 1000;
      pass();
    } else if (step.rfind("wait:", 0) == 0) {
      for (unsigned long end = now_ms + atol(step.c_str() + 5); now_ms < end; now_ms += 50) pass();
    } else if (step.rfind("until:", 0) == 0) {
      for (const unsigned long end = 5000 + atol(step.c_str() + 6); now_ms < end; now_ms += 7) pass();
    } else if (step.rfind("later:", 0) == 0) {
      now_ms += atol(step.c_str() + 6);
      pass();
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
  (void)speech_wanted;
  (void)reminder_cancel_last;
  (void)reminder_next;
  (void)reminders_routes;
  return 0;
}
