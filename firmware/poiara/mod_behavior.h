#pragma once
// Runs the behavior rules on the bot, and tells the browser over the link what happened. Owner: stream G.
// Which rules fire is decided in behavior_core.h; the rules come with the settings (S.beh, nullptr without any).
//
// A rule's message or alarm is an alert, like a reminder: the button dismisses it. It never goes through
// alert_start(), which would also gesture: a rule does only what it says. On a bot with speech its messages are also
// spoken, outside quiet hours, by loop_behavior() once the screen has shown them. With a button it stays until it
// is dismissed; without one it goes after a minute. The alarm stops after a minute either way.
#include <Preferences.h>
#include "behavior_core.h"
#include "minute_core.h"

static const uint32_t BEH_ALARM_MS = 60000;  // as long as the buzzer rings (mod_buzzer.h)
static const uint32_t BEH_PAGE_MS = 4000;    // an alert with several texts shows them in turn
static const uint32_t BEH_SMILE_MS = 1400;   // as long as face_smile()

static BehStamps behStamps;
static MinuteWatch behWatch = {false, 0, 0};
static bool behClockSet = false;
static uint32_t behClockTried = 0;
static uint32_t behSmileUntil = 0;

/** What belongs to the alert on the screen. It is the current one only while `since` equals g.alertSince. */
static struct {
  uint32_t since;
  bool rule;       // raised by a rule, not by a reminder
  bool alarm;
  bool asked;      // by the button or at start-up: it sounds in quiet hours too
  bool startup;    // raised by a start-up rule
  bool face;
  uint8_t pages;
  uint64_t toSay;  // one bit per page: still to be spoken
  const char* page[BEH_MAX_RULES * BEH_MAX_ACTIONS + 1];
} behAlert;

// ---- The test clock: sim.time over the link (src/ui/sim/CompareWithBot.tsx) ----
// To compare a bot with the simulator without waiting for the hours to pass. It moves the clock that the rules, quiet
// hours and reminders go by, in memory only: a restart clears it, and so does a page that is gone (BEH_TEST_ALONE_MS).
// The screen says TEST CLOCK while it is on, and what runs meanwhile is not stored, so it neither uses up a reminder
// nor counts as a rule's last run.
static bool behTestOn = false;
static uint32_t behTestSetAt = 0;
static uint32_t behTestHeard = 0;                      // the last sim.time from the page
static const uint32_t BEH_TEST_ALONE_MS = 5 * 60000;  // the page says "keep" twice a minute, or once while it is hidden
static uint32_t behTestFrom = 0;  // seconds since Sunday 00:00
static const int BEH_TEST_DAY = 400;  // days of the year no real clock has

static uint32_t beh_test_seconds() { return behTestFrom + (millis() - behTestSetAt) / 1000; }

/** The test clock's time, or false while it is off. */
bool behavior_test_clock(struct tm* t) {
  if (!behTestOn) return false;
  const uint32_t s = beh_test_seconds();
  memset(t, 0, sizeof(*t));
  t->tm_wday = s / 86400 % 7;
  t->tm_hour = s / 3600 % 24;
  t->tm_min = s / 60 % 60;
  t->tm_sec = s % 60;
  t->tm_yday = BEH_TEST_DAY + s / 86400;
  return true;
}

/** The time the rules go by. While the clock is not set it asks only once a second: each try waits for up to 10 ms. */
static bool beh_clock(struct tm* t) {
  if (behavior_test_clock(t)) return true;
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

/** How many rules this bot has, and the short code of the rules and quiet hours when it has any: is it still the design's? */
static void beh_describe_rules(JsonObject out) {
  out["rules"] = S.beh ? S.beh->count : 0;
  if (!S.beh) return;
  char hash[9];
  snprintf(hash, sizeof(hash), "%08lx", (unsigned long)behRulesHash(*S.beh));
  out["hash"] = hash;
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
  if (behTestOn) return;
  Preferences p;
  if (!p.begin("beh", false)) return;
  p.putBytes("fired", &behStamps, sizeof(behStamps));
  p.end();
}

/** Each text once: a rule that runs again while its text is still showing must not crowd out the others. */
static void beh_add_page(const char* text, bool say = false) {
  for (int i = 0; i < behAlert.pages; i++)
    if (!strcmp(behAlert.page[i], text)) return;
  if (behAlert.pages >= sizeof(behAlert.page) / sizeof(behAlert.page[0])) return;
  if (say) behAlert.toSay |= 1ull << behAlert.pages;
  behAlert.page[behAlert.pages++] = text;
}

// ---- Speech (mod_speech.h) ----

/** Whether this rule's messages are ever spoken. At start-up the clock is not set: it could be the middle of the night. */
static bool beh_speaks(const BehRule& r) { return S.has(F_SPEECH) && r.when != BEH_STARTUP; }

/** Asks for the speech of the rules' messages that is still missing, once the bot is on a network. */
void behavior_speech() {
  for (int i = 0; S.beh && i < S.beh->count; i++)
    for (int a = 0; a < S.beh->rules[i].actionCount; a++)
      if (beh_speaks(S.beh->rules[i]) && S.beh->rules[i].actions[a].kind == BEH_MESSAGE) speech_request(S.beh->rules[i].actions[a].text);
}

/** Whether a stored clip is still needed: by a reminder, or by a rule. */
bool speech_wanted(const char* path) {
  for (int i = 0; i < remCount; i++)
    if (speech_path(rems[i].text) == path) return true;
  for (int i = 0; S.beh && i < S.beh->count; i++)
    for (int a = 0; a < S.beh->rules[i].actionCount; a++)
      if (S.beh->rules[i].actions[a].kind == BEH_MESSAGE && speech_path(S.beh->rules[i].actions[a].text) == path) return true;
  return false;
}

/** Speaks one message that is on the screen. One a pass, so the clock and the button have their turn in between. */
static void beh_say_next() {
  if (!behAlert.toSay || !beh_showing() || g.listening) return;
  int i = 0;
  while (!(behAlert.toSay >> i & 1)) i++;
  behAlert.toSay &= ~(1ull << i);
  speech_request(behAlert.page[i]);  // for the next time, if its clip is missing; nothing if it is there
  speech_play(behAlert.page[i]);
}

/** The timed rules that are due, each once: of this minute, and of the ones the loop missed before it. */
static int beh_due(BehFiring* out) {
  struct tm t;
  if (!beh_clock(&t)) return 0;
  int n = 0;
  const int look = minutesToLook(behWatch, t);
  for (int back = look - 1; back >= 0; back--) {
    const MinuteAt m = minuteBack(t, back);
    const BehMoment at = {m.weekday, m.minute, (int32_t)m.year * 366 + m.yday, BEH_TICK};
    BehFiring fire[BEH_MAX_RULES];
    const int found = behRulesFiring(*S.beh, at, behStamps, fire);
    for (int i = 0; i < found; i++) {
      if (back && look > MINUTES_LATE_EVERY && fire[i].rule->when != BEH_AT) continue;
      behStamp(behStamps, fire[i].rule->id, at.day, at.minute);
      bool twice = false;
      for (int k = 0; k < n; k++) twice |= out[k].rule == fire[i].rule;
      if (!twice) out[n++] = fire[i];
    }
  }
  minutesSeen(behWatch, t);
  // Stored before anything is done: a restart in the middle of it must not start it again.
  if (n) beh_stamps_save();
  return n;
}

/** Runs every rule this event (or this minute) fires, as one alert at most. True when any did. */
static bool beh_run(BehEvent event) {
  if (!S.beh) return false;
  BehFiring fire[BEH_MAX_RULES];
  const int n = event == BEH_TICK ? beh_due(fire) : behRulesFiring(*S.beh, beh_moment(event), behStamps, fire);
  if (!n) return false;
  const char* first = nullptr;
  bool alarm = false, happy = false, chimes = false, nods = false;
  const bool say = S.has(F_SPEECH) && event != BEH_ON_STARTUP && !beh_quiet_hours();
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
    // A reminder that is showing keeps its words: the rule's text takes turns with them. An alarm starts the alert's
    // minute of sound again: the reminder's own may be long over.
    const bool join = beh_showing() && !behAlert.rule;
    if (!join) {
      behAlert = {};
      behAlert.rule = true;
      behAlert.asked = event == BEH_ON_BUTTON || event == BEH_ON_STARTUP;
      behAlert.startup = event == BEH_ON_STARTUP;
      copyStr(g.alertText, first ? first : "", sizeof(g.alertText));
      behAlert.since = g.alertSince = millis();
      g.alerting = true;
    } else if (alarm) {
      behAlert.since = g.alertSince = millis();
    }
    behAlert.alarm |= alarm;
    behAlert.face |= happy;
    for (int i = 0; i < n; i++)
      for (int a = 0; a < fire[i].rule->actionCount; a++)
        if ((fire[i].actions & (1 << a)) && fire[i].rule->actions[a].kind == BEH_MESSAGE) beh_add_page(fire[i].rule->actions[a].text, say);
    if (!join) beh_event_alert("rule", first ? first : "", alarm);
  } else if (happy) {
    if (beh_showing()) behAlert.face = true;
    if (S.has(F_FACE)) face_smile();
    else behSmileUntil = millis() + BEH_SMILE_MS;
  }
  // Last, because they take a moment: the text is up by then.
  if (nods) nod_once();
  if (chimes && !(first && say)) {  // speech starts with the chime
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
  if (!behAlert.pages) return {"Alarm", buttonOn ? "Press the button to stop" : "", behAlert.face, behAlert.startup};
  return {"", text, behAlert.face, behAlert.startup};
}

/** A smile a rule asked for, on a bot without the animated face: the screen draws one for a moment. */
bool behavior_smiling() { return behSmileUntil && (int32_t)(behSmileUntil - millis()) > 0; }

/** One short line for the screen, or "". */
const char* behavior_status() {
  if (behTestOn) return "TEST CLOCK";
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
  beh_describe_rules(d.to<JsonObject>());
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
  static char words[4][sizeof(g.alertText)];
  static uint8_t used = 0;
  const bool quiet = beh_quiet_hours();
  // One that comes while another is still showing takes turns with it: two for the same minute must both be seen.
  if (behAlert.rule || !behAlert.pages) {
    behAlert = {};
    used = 0;
  }
  behAlert.since = g.alertSince;
  if (used < 4) {
    copyStr(words[used], g.alertText, sizeof(words[0]));
    beh_add_page(words[used++]);
  }
  beh_event_alert("reminder", text, !quiet);
  beh_run(BEH_ON_REMINDER);
}

void behavior_on_alert_stop() {
  behAlert = {};
  beh_event("alert.stop");
}

/** Back to the real clock, and to what really ran. */
static void beh_test_end() {
  behTestOn = false;
  minuteMoves++;
  reminders_after_test();
  beh_stamps_load();
}

void loop_behavior() {
  // The page that set the test clock was closed, or its computer sleeps: the bot must not stay on a wrong time.
  if (behTestOn && millis() - behTestHeard >= BEH_TEST_ALONE_MS) beh_test_end();
  // Forgotten once it is over: compared weeks later, a time that old looks like one still to come.
  if (!behavior_smiling()) behSmileUntil = 0;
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
  beh_say_next();
  static uint32_t last = 0;
  if (millis() - last < 1000) return;
  last = millis();
  if (S.beh && !g.listening) beh_run(BEH_TICK);  // a rule's alarm waits until the recording is over
}

/** "HH:MM" or "HH:MM:SS" as seconds since midnight, or -1. */
static int32_t beh_seconds(const char* s) {
  const size_t n = s ? strlen(s) : 0;
  if (n != 5 && n != 8) return -1;
  int v[3] = {0, 0, 0};
  for (size_t i = 0; i < n; i++) {
    if (i % 3 == 2 ? s[i] != ':' : (s[i] < '0' || s[i] > '9')) return -1;
    if (i % 3 != 2) v[i / 3] = v[i / 3] * 10 + (s[i] - '0');
  }
  return v[0] > 23 || v[1] > 59 || v[2] > 59 ? -1 : v[0] * 3600 + v[1] * 60 + v[2];
}

/** sim.time {"d": 0-6, "t": "HH:MM[:SS]"} starts the test clock there; {"off": true} goes back to the real one;
 *  {"keep": true} changes nothing, and says that the page is still there. The reply's "test" is whether it is on. */
static void beh_sim_time(JsonVariantConst args, LinkReply& reply) {
  if (args["off"].is<bool>() && args["off"].as<bool>()) {
    beh_test_end();
    reply.out["test"] = false;
    return;
  }
  if (args["keep"].is<bool>() && args["keep"].as<bool>()) {
    behTestHeard = millis();
    reply.out["test"] = behTestOn;
    return;
  }
  const int day = args["d"].is<int>() ? args["d"].as<int>() : -1;
  const int32_t s = beh_seconds(args["t"].is<const char*>() ? args["t"].as<const char*>() : nullptr);
  if (day < 0 || day > 6 || s < 0) return linkFail(reply, "bad-request", "send a day, d 0-6, and a time, t HH:MM");
  const uint32_t to = day * 86400 + s;
  // Switched on or moved back, it starts with a clean slate, so the same minute can be played again. Moved forward it
  // keeps what ran: the time it lands on may be in the very minute a rule just ran in.
  if (!behTestOn || to <= beh_test_seconds()) {
    behStampsLoad(behStamps, nullptr, 0);
    reminders_after_test();
  }
  behTestFrom = to;
  behTestSetAt = behTestHeard = millis();
  behTestOn = true;
  minuteMoves++;
  reply.out["test"] = true;
  reply.out["d"] = day;
  reply.out["t"] = String(args["t"].as<const char*>());
}

/** beh.rules: what "boot" says, for a browser that did not see the bot start. */
static void beh_rules(JsonVariantConst, LinkReply& reply) { beh_describe_rules(reply.out); }

// Add a command with one row: {"beh.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand BEHAVIOR_COMMANDS[] = {
  {"sim.time", beh_sim_time},
  {"beh.rules", beh_rules},
  {nullptr, nullptr}
};
