#pragma once
// The bot's own checks, and its link commands (check.*). Owner: stream H.
// The guide's "Run checks" button asks `check.run`: is Wi-Fi up, has the clock set itself, how often was the button
// pressed. What the bot cannot sense (its screen, its sound, its movement) stays a question for the person.
#include "check_core.h"

static CheckCounter checkCounter = {0};

void setup_check() {}
void loop_check() {}
void check_note_button() { checkNotePress(checkCounter); }

static void check_run(JsonVariantConst, LinkReply& r) {
  CheckFacts f = {};
  f.wifi = WiFi.status() == WL_CONNECTED;
  if (f.wifi) snprintf(f.ip, sizeof(f.ip), "%s", WiFi.localIP().toString().c_str());
  struct tm t;
  f.clockSynced = time_now(&t);  // waits 5 ms at most
  if (f.clockSynced) strftime(f.time, sizeof(f.time), "%Y-%m-%d %H:%M:%S", &t);
  f.buttonPresses = checkCounter.presses;
  f.uptimeMs = millis();
  checkReply(f, r.out);
}

// Add a command with one row: {"check.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand CHECK_COMMANDS[] = {
  {"check.run", check_run},
  {nullptr, nullptr}
};
