// Poiara universal firmware: one build for every bot.
// What a bot does (features, pins, time zone, nod, blink) comes from its settings partition,
// written by the browser at install time. See settings.h and src/firmware/settings.ts.
#include <Arduino.h>
#include "mod_serial.h"
#include "settings.h"
#include "hooks.h"
#include "link_core.h"

#ifndef POIARA_VERSION
#define POIARA_VERSION "dev"
#endif

struct State { bool alerting = false; char alertText[80] = {0}; uint32_t alertSince = 0; bool listening = false; } g;
void ui_status(const char* s);
void ui_address(const char* s);
void alert_start(const char* text);
void alert_stop();

#include "mod_display.h"
#include "mod_wifi.h"
#include "mod_clock.h"
#include "mod_face.h"
#include "mod_audio.h"
#include "mod_buzzer.h"
#include "mod_nod.h"
#include "net.h"
#include "mod_speech.h"
#include "mod_reminders.h"
#include "mod_mic.h"
#include "mod_voice.h"
#include "mod_button.h"
#include "mod_web.h"
// Behavior rules, the bot's own checks, its identity, and the link to the browser over USB (see hooks.h).
#include "mod_behavior.h"
#include "mod_check.h"
#include "mod_ident.h"
#include "mod_link.h"

void alert_start(const char* text) {
  strncpy(g.alertText, text, sizeof(g.alertText) - 1);
  g.alerting = true;
  g.alertSince = millis();
  Serial.printf("Reminder: %s\n", text);
  // In quiet hours an alert shows its text only: no gesture, no speech.
  if (!behavior_quiet_now()) {
    gesture();
    if (S.has(F_SPEECH)) speech_play(text);
  }
  behavior_on_alert_start(text);
}

void alert_stop() {
  g.alerting = false;
  buzzer_off();
  behavior_on_alert_stop();
}

// The buzzer's part of the default start-up greeting (the speaker's part is chime(), in mod_audio.h).
void boot_beeps() {
  beep(60, 1800);
  beep(60, 2600);
}

// The bot came onto a network: at the start, or back on it after the router was away. The clock is set again at once,
// and speech that could not be fetched meanwhile is fetched. The bot's page follows by itself (loop_web).
void wifi_went_online() {
  if (S.has(F_CLOCK) || S.has(F_VOICE)) apply_time_zone();
  reminders_speech();
  behavior_speech();
}

void setup() {
  // The device link's lines are longer than the core's serial buffers (256 bytes in, none out). With these, a full
  // request survives a slow loop pass, and a full reply is queued instead of holding the loop until it has left.
  Serial.setRxBufferSize(1024);
  Serial.setTxBufferSize(LINK_MAX_REPLY + 64);
  Serial.begin(115200);
  load_settings();
  {
    // The start-up line: what the guide's log shows first.
    char line[300];
    startupLine(S.unset ? nullptr : &S, POIARA_VERSION, line, sizeof(line));
    Serial.println(line);
  }
  // A startup rule replaces the default greeting, whichever output makes it: the speaker's chime or the buzzer's
  // two beeps. Asked once, here, before any output is set up; the rule itself runs from setup_behavior().
  const bool greet = !behavior_on_boot();
  // Nothing here waits for Wi-Fi: the clock, the rules, the face and the button run whether there is any or not.
  if (S.display != D_NONE) setup_display();
  if (S.amp.bclk >= 0) {
    setup_audio();
    if (greet) chime();
  }
  if (S.has(F_SPEECH) && audioOn) setup_speech();
  if (S.has(F_VOICE) && S.mic.sck >= 0) setup_mic();
  if (S.unset) ui_status("Not set up yet: install again from Poiara");
  if (S.has(F_FACE)) setup_face();
  if (S.has(F_ALARM_SOUND) && S.pins.buzzer >= 0) {
    setup_buzzer();
    if (greet) boot_beeps();
  }
  if (S.has(F_NOD) && S.pins.servo >= 0) setup_nod();
  if ((S.has(F_DISMISS_BUTTON) || S.has(F_VOICE)) && S.pins.button >= 0) setup_button();
  setup_ident();
  setup_wifi();
  // Voice reads the clock and adds reminders, so it switches both on.
  if (S.has(F_CLOCK) || S.has(F_VOICE)) setup_clock();
  if (S.has(F_REMINDERS) || S.has(F_VOICE)) setup_reminders();
  setup_web();
  setup_behavior();
  setup_check();
  setup_link();
}

void loop() {
  loop_link();
  loop_wifi();
  loop_display();
  loop_alert_sound(g.alerting && behavior_quiet_now());
  loop_nod();
  loop_reminders();
  loop_button();
  loop_mic();
  loop_speech();
  loop_web();
  loop_behavior();
  loop_check();
  delay(5);
}
