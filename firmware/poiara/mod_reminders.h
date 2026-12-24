#pragma once
#include <WebServer.h>
#include <Preferences.h>
#include "minute_core.h"
#include "web_core.h"

// The reminders people add on the bot's own page or by voice. They are not the behavior rules (mod_behavior.h), which
// come with the settings. In quiet hours alert_start() keeps them silent, by behavior_quiet_now().
// Reminders live in nvs ("rem"), so reinstalling from Poiara keeps them.
#define MAX_REMINDERS 20
struct Reminder { uint8_t h, m, repeat; int16_t lastDay; char text[48]; };
static Reminder rems[MAX_REMINDERS];
static uint8_t remCount = 0;
static bool remindersOn = false;

static void rem_save() {
  Preferences p;
  p.begin("rem", false);
  p.putBytes("list", rems, sizeof(Reminder) * remCount);
  p.putUChar("n", remCount);
  p.end();
}

static void rem_load() {
  Preferences p;
  p.begin("rem", true);
  const uint8_t n = p.getUChar("n", 0);
  // A power cut can come between the two: only reminders that are really there count.
  const size_t there = n ? p.getBytes("list", rems, sizeof(rems)) / sizeof(Reminder) : 0;
  p.end();
  remCount = 0;
  for (size_t i = 0; i < there && i < n; i++) {
    Reminder r = rems[i];
    r.text[sizeof(r.text) - 1] = 0;
    if (r.h < 24 && r.m < 60 && r.text[0]) rems[remCount++] = r;
  }
}

/** Names one reminder on the page. By its place in the list, a page that is a minute old would delete the wrong one. */
static uint32_t rem_key(const Reminder& r) { return (settings_crc32((const uint8_t*)r.text, strlen(r.text)) + (r.h * 60 + r.m)) ^ (r.repeat ? 0x80000000u : 0); }
static void rem_drop(int i) {
  for (int k = i; k < remCount - 1; k++) rems[k] = rems[k + 1];
  remCount--;
}
/** "HH:MM", or false. */
static bool rem_time(const char* s, int* h, int* m) {
  for (int i = 0; i < 5; i++)
    if (i == 2 ? s[i] != ':' : (s[i] < '0' || s[i] > '9')) return false;  // stops at the end of a shorter text
  if (s[5] && s[5] != ':') return false;  // some browsers add seconds
  *h = (s[0] - '0') * 10 + s[1] - '0', *m = (s[3] - '0') * 10 + s[4] - '0';
  return *h < 24 && *m < 60;
}
static const char* remSaid = "";  // shown once, on the next page

/** The Reminders section of the bot's page (mod_web.h shows it only when the feature is on). */
String reminders_html() {
  String h = F("<h2>Reminders</h2>");
  if (remSaid[0]) h += "<p><b>" + String(remSaid) + "</b></p>";
  remSaid = "";
  h += F("<ul style='list-style:none;padding:0'>");
  for (int i = 0; i < remCount; i++) {
    char t[6], key[9];
    snprintf(t, sizeof(t), "%02d:%02d", rems[i].h, rems[i].m);
    snprintf(key, sizeof(key), "%08lx", (unsigned long)rem_key(rems[i]));
    h += "<li><span><b>" + String(t) + "</b> " + esc(rems[i].text) + (rems[i].repeat ? " <small>(daily)</small>" : "") +
         "</span><form method=post action=/del style='padding:0'><input type=hidden name=k value=" + String((const char*)key) + "><button>Delete</button></form></li>";
  }
  if (!remCount) h += F("<li>No reminders yet.</li>");
  if (S.beh && S.beh->hasQuiet) {
    char q[120];
    snprintf(q, sizeof(q), "<li><small>Quiet hours: %02d:%02d to %02d:%02d. Reminders show without sound or motion then.</small></li>",
             S.beh->quietFrom / 60, S.beh->quietFrom % 60, S.beh->quietTo / 60, S.beh->quietTo % 60);
    h += q;
  }
  h += F("</ul><form method=post action=/add><b>Add a reminder</b><input name=time type=time required>"
         "<input name=text maxlength=47 placeholder='What should I remind you about?' required>"
         "<select name=repeat><option value=0>Once</option><option value=1>Every day</option></select><button>Add</button></form>");
  return h;
}

/** Adds a reminder (from the bot's page or a voice command) and fetches its speech when speech is on. */
bool reminder_add(int h, int m, const char* text, bool repeat) {
  if (remCount >= MAX_REMINDERS || h < 0 || h > 23 || m < 0 || m > 59 || !*text) return false;
  Reminder& r = rems[remCount++];
  r.h = h;
  r.m = m;
  r.repeat = repeat;
  r.lastDay = -1;
  copyStr(r.text, text, sizeof(r.text));
  rem_save();
  if (S.has(F_SPEECH)) speech_request(r.text);
  return true;
}

/** Asks for the speech that is still missing, once the bot is on a network. */
void reminders_speech() {
  if (S.has(F_SPEECH))
    for (int i = 0; i < remCount; i++) speech_request(rems[i].text);
}

/** Removes the most recently added reminder ("Cancel that"). */
bool reminder_cancel_last() {
  if (!remCount) return false;
  remCount--;
  rem_save();
  return true;
}

/** The next reminder to fire after `nowMin` (minutes past midnight) as "HH:MM text", or false if there are none. */
bool reminder_next(int nowMin, int yday, char* out, size_t cap) {
  int best = -1, bestIn = 1 << 30;
  for (int i = 0; i < remCount; i++) {
    int in = (rems[i].h * 60 + rems[i].m - nowMin + 1440) % 1440;
    if (in == 0 && rems[i].lastDay == yday) in = 1440;
    if (in < bestIn) bestIn = in, best = i;
  }
  if (best < 0) return false;
  snprintf(out, cap, "%02d:%02d %s", rems[best].h, rems[best].m, rems[best].text);
  return true;
}

/** `allowed`: whether this request may change something (mod_web.h). When not, it has been answered. */
void reminders_routes(WebServer& server, bool (*allowed)()) {
  server.on("/add", HTTP_POST, [&server, allowed]() {
    if (!allowed()) return;
    const String t = server.arg("time"), txt = server.arg("text");
    int h = 0, m = 0;
    if (!txt.length() || !rem_time(t.c_str(), &h, &m)) remSaid = "That reminder needs a time and a text.";
    else if (!reminder_add(h, m, txt.c_str(), server.arg("repeat") == "1")) remSaid = "The bot holds 20 reminders. Delete one first.";
    server.sendHeader("Location", "/");
    server.send(303);
  });
  server.on("/del", HTTP_POST, [&server, allowed]() {
    if (!allowed()) return;
    const String key = server.arg("k");
    const uint32_t k = key.length() == 8 ? strtoul(key.c_str(), nullptr, 16) : 0;
    for (int i = 0; k && i < remCount; i++)
      if (rem_key(rems[i]) == k) {
        rem_drop(i);
        rem_save();
        break;
      }
    server.sendHeader("Location", "/");
    server.send(303);
  });
}

/** The bot's test clock, when it is on (mod_behavior.h). */
bool behavior_test_clock(struct tm* t);

/** Forgets what went off on the test clock, so nothing of it is left when that is set again or turned off. */
void reminders_after_test() {
  for (int i = 0; i < remCount; i++)
    if (rems[i].lastDay > 365) rems[i].lastDay = -1;
}

void setup_reminders() {
  rem_load();
  remindersOn = true;
}

void loop_reminders() {
  if (!remindersOn || g.listening) return;  // the microphone would hear the alarm: it waits until the recording is over
  static uint32_t lastCheck = 0;
  if (millis() - lastCheck < 1000) return;
  lastCheck = millis();
  struct tm t;
  const bool test = behavior_test_clock(&t);
  if (!test && !getLocalTime(&t, 5)) return;
  static MinuteWatch watch = {false, 0, 0};
  // The oldest first. One a second: the others stay due, because the minutes count as seen only when nothing is left.
  for (int back = minutesToLook(watch, t) - 1; back >= 0; back--) {
    const MinuteAt at = minuteBack(t, back);
    for (int i = 0; i < remCount; i++) {
      Reminder& r = rems[i];
      // On the test clock a one-time reminder is kept, so it has to be told that it has had its turn.
      if (test && !r.repeat && r.lastDay > 365) continue;
      if (r.h * 60 + r.m != at.minute || r.lastDay == at.yday) continue;
      r.lastDay = at.yday;
      alert_start(r.text);
      if (test) return;  // a test must not use up someone's reminder, or store anything
      if (!r.repeat) rem_drop(i);
      rem_save();
      return;
    }
  }
  minutesSeen(watch, t);
}
