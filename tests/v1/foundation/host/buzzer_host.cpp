// Host-side test of the real mod_buzzer.h: what the buzzer pin is told, pass by pass.
// Usage: buzzer_host <scenario>   → one word per thing the buzzer did, space-separated
//   setup            setting the buzzer up (no greeting: that is poiara.ino's, behind behavior_on_boot())
//   alert            an alert through its first second, not in quiet hours
//   quiet-mid-beep   an alert is sounding when quiet hours start
//   quiet-from-start an alert that starts inside quiet hours
//   quiet-ends       quiet hours end while the alert is still showing
//   dismiss          an alert dismissed mid-beep
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>

enum Feature { F_ALARM_SOUND };
struct FakePins { int buzzer = 4; };
struct FakeSettings {
  FakePins pins;
  bool has(Feature) const { return true; }
} S;
struct State { bool alerting = false; uint32_t alertSince = 0; } g;

static std::string calls;
static void note(const std::string& what) { calls += (calls.empty() ? "" : " "); calls += what; }
static uint32_t now = 0;
static int pinHz = 0;  // what the pin is sounding now
static uint32_t millis() { return now; }
static void delay(int ms) { note("delay:" + std::to_string(ms)); now += ms; }
static void ledcAttach(int, int, int) { note("attach"); }
static void ledcWriteTone(int, int hz) {
  if (hz != pinHz) note(hz ? "tone:" + std::to_string(hz) : "off");
  pinHz = hz;
}
static bool audioOn = false;  // no amplifier: the buzzer makes the sound
static void tone_ms(int, int) { note("speaker"); }

#include "mod_buzzer.h"

/** Runs loop passes 5 ms apart until `until` ms after the alert started. */
static void run(uint32_t until, bool quiet) {
  for (; now - g.alertSince < until; now += 5) loop_alert_sound(g.alerting && quiet);
}

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  const std::string scenario = argv[1];
  setup_buzzer();
  if (scenario != "setup") calls.clear();
  now = 1000;
  if (scenario != "setup") {
    g.alerting = true;
    g.alertSince = now;
  }
  if (scenario == "alert") run(1000, false);
  if (scenario == "quiet-mid-beep") { run(50, false); run(1000, true); }
  if (scenario == "quiet-from-start") run(1000, true);
  if (scenario == "quiet-ends") { run(1000, true); run(2000, false); }
  if (scenario == "dismiss") {
    run(50, false);
    g.alerting = false;
    buzzer_off();  // what alert_stop() does
    run(1000, false);
  }
  printf("%s | pin=%d\n", calls.c_str(), pinHz);
  (void)beep;
  (void)tone_ms;
  (void)delay;
  return 0;
}
