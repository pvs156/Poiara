#pragma once
// What poiara.ino, mod_button.h and the link call in the three modules the V1 streams own, declared here so the
// frozen files compile whatever order the modules come in. Each module defines its hooks; the first versions do
// nothing, so the bot behaves exactly as it did before them.
#include <ArduinoJson.h>

// Behavior rules: mod_behavior.h
void setup_behavior();
void loop_behavior();
// Called once, early in setup(), after the settings load and before any output is set up, on every bot. Answer only:
// true when a startup rule will run (run it from setup_behavior()). The default greeting is then skipped on both
// outputs: the speaker's chime and the buzzer's two beeps.
bool behavior_on_boot();
bool behavior_on_button();                      // true: handled, skip the default beep and gesture
bool behavior_quiet_now();                      // true: quiet hours, alerts show text only
void behavior_on_alert_start(const char* text);
void behavior_on_alert_stop();

// Device checks: mod_check.h
void setup_check();
void loop_check();
void check_note_button();                       // called on every button press, before anything else

// Identity: mod_ident.h
void setup_ident();                             // runs before setup_wifi()
const char* ident_suffix();                     // last 4 hex of the MAC, upper case; "" until the module provides it

// The device link: mod_link.h. A module sends an event to the browser with link_event("beh.fire", data).
void setup_link();
void loop_link();
void link_event(const char* name, JsonObjectConst data);
