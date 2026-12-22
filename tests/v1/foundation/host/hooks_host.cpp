// Host-side test of the hooks the frozen firmware files call (firmware/poiara/hooks.h), around the real
// mod_button.h. Built two ways:
//   default        with the three stub modules as shipped: the button must behave exactly as it did before them
//   -DRECORDING    with hooks that record their calls and can claim the press: proves where each hook is called
// Usage: hooks_host <alerting 0|1> [claim]   → the calls a short press makes, in order, space-separated
#include <cstdio>
#include <cstring>
#include <string>
#include "hooks.h"
#include "link_core.h"

// The little of the sketch that mod_button.h needs.
#define INPUT_PULLUP 2
#define HIGH 1
#define LOW 0
enum Feature { F_VOICE };
struct FakePins { int button = 5; };
struct FakeSettings {
  FakePins pins;
  bool has(Feature) const { return false; }
} S;
struct State { bool alerting = false; } g;
static std::string calls;
static void note(const char* what) { calls += (calls.empty() ? "" : " "); calls += what; }
static unsigned long millis() { return 0; }
static void pinMode(int, int) {}
static int digitalRead(int) { return HIGH; }
static void alert_stop() { g.alerting = false; note("alert_stop"); }
static void beep(int, int) { note("beep"); }
static void gesture() { note("gesture"); }
static void talk_start() { note("talk_start"); }
static void talk_stop() { note("talk_stop"); }

#ifdef RECORDING
static bool claim = false;
void setup_behavior() {}
void loop_behavior() {}
bool behavior_on_boot() { return false; }
bool behavior_on_button() { note("behavior_on_button"); return claim; }
bool behavior_quiet_now() { return false; }
void behavior_on_alert_start(const char*) {}
void behavior_on_alert_stop() {}
void setup_check() {}
void loop_check() {}
void check_note_button() { note("check_note_button"); }
void setup_ident() {}
const char* ident_suffix() { return ""; }
#else
#include "mod_behavior.h"
#include "mod_check.h"
#include "mod_ident.h"
#endif

#include "mod_button.h"

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  g.alerting = argv[1][0] == '1';
#ifdef RECORDING
  claim = argc > 2 && !strcmp(argv[2], "claim");
#else
  // The stubs give the neutral answers.
  if (behavior_on_boot() || behavior_on_button() || behavior_quiet_now() || strcmp(ident_suffix(), "") != 0) return 3;
  if (BEHAVIOR_COMMANDS[0].name || CHECK_COMMANDS[0].name || IDENT_COMMANDS[0].name) return 4;
#endif
  setup_button();
  on_button();
  printf("%s | alerting=%d\n", calls.c_str(), g.alerting ? 1 : 0);
  (void)loop_button;
  (void)talk_start;
  (void)talk_stop;
  (void)millis;
  (void)digitalRead;
  return 0;
}
