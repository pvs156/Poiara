#pragma once
// Runs the behavior rules on the bot, and tells the browser over the link what happened. Owner: stream G.
// Which rules fire is decided in behavior_core.h; the rules come with the settings (S.beh, nullptr without any).
//
// A rule's message or alarm is an alert, like a reminder: the button dismisses it. It never goes through
// alert_start(), which would also gesture and speak: a rule does only what it says. With a button it stays until it
// is dismissed; without one it goes after a minute. The alarm stops after a minute either way.
#include <Preferences.h>
#include "behavior_core.h"

static const uint32_t BEH_ALARM_MS = 60000;  // as long as the buzzer rings (mod_buzzer.h)
static const uint32_t BEH_PAGE_MS = 4000;    // an alert with several texts shows them in turn
static const uint32_t BEH_SMILE_MS = 1400;   // as long as face_smile()

static BehStamps behStamps;
static bool behClockSet = false;
static uint32_t behClockTried = 0;
static uint32_t behSmileUntil = 0;

/** What belongs to the alert on the screen. It is the current one only while `since` equals g.alertSince. */
static struct {
  uint32_t since;
  bool rule;       // raised by a rule, not by a reminder
  bool alarm;
  bool asked;      // by the button or at start-up: it sounds in quiet hours too
  bool face;
  uint8_t pages;
  const char* page[BEH_MAX_RULES * BEH_MAX_ACTIONS + 1];
} behAlert;

/** The local time. While the clock is not set it asks only once a second: each try waits for up to 10 ms. */
static bool beh_clock(struct tm* t) {
  if (!behClockSet && behClockTried && millis() - behClockTried < 1000) return false;
  behClockTried = millis();
  return behClockSet = time_now(t);
}

static BehMoment beh_moment(BehEvent event) {
  struct tm t;
  if (!beh_clock(&t)) return {0, -1, 0, event};
  return {t.tm_wday, t.tm_hour * 60 + t.tm_min, (int32_t)t.tm_year * 366 + t.tm_yday, event};
}

static bool beh_showing() { return g.alerting && behAlert.since == g.alertSince; }
static bool beh_quiet_hours() { return S.beh && behQuiet(*S.beh, beh_moment(BEH_TICK).minute); }

// ---- Events for the browser: @evt boot, beh.fire, alert.start, alert.stop, button ----

/** Every event says when it was, on the bot's own clock, once that is set: "d" is the weekday (0 = Sunday). */
static void beh_event(const char* name, JsonDocument& data) {
  JsonDocument out;
  BehMoment m = beh_moment(BEH_TICK);
  if (m.minute >= 0) {
    char t[8];
    snprintf(t, sizeof(t), "%02d:%02d", m.minute / 60, m.minute % 60);
    out["d"] = m.weekday;
    out["t"] = t;
  }
  for (JsonPairConst p : data.as<JsonObjectConst>()) out[p.key()] = p.value();
  if (out.isNull()) out.to<JsonObject>();
  link_event(name, out.as<JsonObjectConst>());
}
static void beh_event(const char* name) {
  JsonDocument none;
  beh_event(name, none);
}
static void beh_event_alert(const char* from, const char* text, bool sound) {
  JsonDocument d;
  d["from"] = from;
  d["text"] = text;
  d["sound"] = sound;
  beh_event("alert.start", d);
}

// ---- Running rules ----

static void beh_stamps_load() {
  uint8_t bytes[sizeof(BehStamps)];
  Preferences p;
  size_t n = 0;
  if (p.begin("beh", true)) {
    n = p.getBytes("fired", bytes, sizeof(bytes));
    p.end();
  }
  behStampsLoad(behStamps, bytes, n);
}
static void beh_stamps_save() {
  Preferences p;
  if (!p.begin("beh", false)) return;
  p.putBytes("fired", &behStamps, sizeof(behStamps));
  p.end();
}

static void beh_add_page(const char* text) {
  if (behAlert.pages < sizeof(behAlert.page) / sizeof(behAlert.page[0])) behAlert.page[behAlert.pages++] = text;
}

/** Runs every rule this event (or this minute) fires, as one alert at most. True when any did. */
static bool beh_run(BehEvent event) {
  if (!S.beh) return false;
  BehMoment now = beh_moment(event);
  BehFiring fire[BEH_MAX_RULES];
  const int n = behRulesFiring(*S.beh, now, behStamps, fire);
  if (!n) return false;
  if (event == BEH_TICK) {
    // Stored before anything is done: a restart in the middle of it must not start it again.
    for (int i = 0; i < n; i++) behStamp(behStamps, fire[i].rule->id, now.day, now.minute);
    beh_stamps_save();
  }
  const char* first = nullptr;
  bool alarm = false, happy = false, chimes = false, nods = false;
  for (int i = 0; i < n; i++) {
    JsonDocument d;
    d["rule"] = (const char*)fire[i].rule->id;
    beh_event("beh.fire", d);
    for (int a = 0; a < fire[i].rule->actionCount; a++) {
      if (!(fire[i].actions & (1 << a))) continue;
      const BehAction& act = fire[i].rule->actions[a];
      if (act.kind == BEH_MESSAGE && !first) first = act.text;
      alarm |= act.kind == BEH_ALARM;
      happy |= act.kind == BEH_HAPPY;
      chimes |= act.kind == BEH_CHIME;
      nods |= act.kind == BEH_NOD;
    }
  }
  if (first || alarm) {
    Serial.printf("Rule: %s\n", first ? first : "alarm");
    // A reminder that is showing keeps its words: the rule's text takes turns with them.
    const bool join = beh_showing() && !behAlert.rule;
    if (!join) {
      behAlert = {};
      behAlert.rule = true;
      behAlert.asked = event == BEH_ON_BUTTON || event == BEH_ON_STARTUP;
      copyStr(g.alertText, first ? first : "", sizeof(g.alertText));
      behAlert.since = g.alertSince = millis();
      g.alerting = true;
    }
    behAlert.alarm |= alarm;
    behAlert.face |= happy;
    for (int i = 0; i < n; i++)
      for (int a = 0; a < fire[i].rule->actionCount; a++)
        if ((fire[i].actions & (1 << a)) && fire[i].rule->actions[a].kind == BEH_MESSAGE) beh_add_page(fire[i].rule->actions[a].text);
    if (!join) beh_event_alert("rule", first ? first : "", alarm);
  } else if (happy) {
    if (beh_showing()) behAlert.face = true;
    if (S.has(F_FACE)) face_smile();
    else behSmileUntil = millis() + BEH_SMILE_MS;
  }
  // Last, because they take a moment: the text is up by then.
  if (nods) nod_once();
  if (chimes) {
    if (audioOn) {
      chime();
    } else {
      beep(60, 1800);
      beep(60, 2600);
    }
  }
  return true;
}

// ---- What the screen shows (mod_display.h) ----

AlertView behavior_alert_view() {
  if (!g.alerting) return {"", "", false};
  if (!beh_showing()) return {"Reminder", g.alertText, false};
  const char* text = behAlert.pages ? behAlert.page[(millis() - behAlert.since) / BEH_PAGE_MS % behAlert.pages] : "";
  if (!behAlert.rule) return {"Reminder", text, behAlert.face};
  if (!behAlert.pages) return {"Alarm", buttonOn ? "Press the button to stop" : "", behAlert.face};
  return {"", text, behAlert.face};
}

/** A smile a rule asked for, on a bot without the animated face: the screen draws one for a moment. */
bool behavior_smiling() { return behSmileUntil && (int32_t)(behSmileUntil - millis()) > 0; }

/** One short line for the top of the screen, or "". */
const char* behavior_status() {
  if (behClockSet || !S.beh) return "";
  for (int i = 0; i < S.beh->count; i++)
    if (S.beh->rules[i].when == BEH_AT || S.beh->rules[i].when == BEH_EVERY) return "time not set";
  return "";
}

// ---- The hooks (hooks.h) ----

bool behavior_on_boot() {
  if (!S.beh) return false;
  BehStamps none;
  behStampsLoad(none, nullptr, 0);
  BehFiring fire[BEH_MAX_RULES];
  return behRulesFiring(*S.beh, {0, -1, 0, BEH_ON_STARTUP}, none, fire) > 0;
}

void setup_behavior() {
  beh_stamps_load();
  JsonDocument d;
  d["rules"] = S.beh ? S.beh->count : 0;
  beh_event("boot", d);
  beh_run(BEH_ON_STARTUP);
}

/** True: say the alert on the screen without sound. A rule's own alert sounds only if the rule says "alarm". */
bool behavior_quiet_now() {
  if (beh_showing() && behAlert.rule) return !behAlert.alarm || (!behAlert.asked && beh_quiet_hours());
  return beh_quiet_hours();
}

bool behavior_on_button() {
  beh_event("button");
  return beh_run(BEH_ON_BUTTON);
}

/** An on-bot reminder went off (alert_start in poiara.ino). */
void behavior_on_alert_start(const char* text) {
  const bool quiet = beh_quiet_hours();
  behAlert = {};
  behAlert.since = g.alertSince;
  beh_add_page(g.alertText);
  beh_event_alert("reminder", text, !quiet);
  beh_run(BEH_ON_REMINDER);
}

void behavior_on_alert_stop() {
  behAlert = {};
  beh_event("alert.stop");
}

void loop_behavior() {
  if (beh_showing()) {
    const uint32_t shown = millis() - g.alertSince;
    // The speaker rings by itself only with the Alarm sound feature (mod_buzzer.h); a rule's alarm rings without it.
    static uint32_t rang = 0;
    if (behAlert.alarm && audioOn && !S.has(F_ALARM_SOUND) && shown <= BEH_ALARM_MS && millis() - rang >= 1000 && !behavior_quiet_now()) {
      rang = millis();
      tone_ms(2400, 120);
      delay(100);
      tone_ms(2400, 120);
    }
    if (behAlert.rule && !buttonOn && shown > BEH_ALARM_MS) alert_stop();
  }
  static uint32_t last = 0;
  if (millis() - last < 1000) return;
  last = millis();
  if (S.beh) beh_run(BEH_TICK);
}

// Add a command with one row: {"beh.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand BEHAVIOR_COMMANDS[] = {
  {nullptr, nullptr}
};
