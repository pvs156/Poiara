#pragma once
#include <WebServer.h>
#include <Preferences.h>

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
  p.putUChar("n", remCount);
  p.putBytes("list", rems, sizeof(Reminder) * remCount);
  p.end();
}

static void rem_load() {
  Preferences p;
  p.begin("rem", true);
  remCount = p.getUChar("n", 0);
  if (remCount > MAX_REMINDERS) remCount = MAX_REMINDERS;
  if (remCount) p.getBytes("list", rems, sizeof(Reminder) * remCount);
  p.end();
}

static String esc(const char* s) {
  String o;
  for (; *s; s++) {
    if (*s == '<') o += "&lt;"; else if (*s == '>') o += "&gt;"; else if (*s == '&') o += "&amp;"; else if (*s == '"') o += "&quot;"; else o += *s;
  }
  return o;
}

/** The Reminders section of the bot's page (mod_web.h shows it only when the feature is on). */
String reminders_html() {
  String h = F("<h2>Reminders</h2><ul style='list-style:none;padding:0'>");
  for (int i = 0; i < remCount; i++) {
    char t[6];
    snprintf(t, sizeof(t), "%02d:%02d", rems[i].h, rems[i].m);
    h += "<li><span><b>" + String(t) + "</b> " + esc(rems[i].text) + (rems[i].repeat ? " <small>(daily)</small>" : "") +
         "</span><a href='/del?i=" + String(i) + "'>delete</a></li>";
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
  strncpy(r.text, text, sizeof(r.text) - 1);
  r.text[sizeof(r.text) - 1] = 0;
  rem_save();
  if (S.has(F_SPEECH)) speech_request(r.text);
  return true;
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

void reminders_routes(WebServer& server) {
  server.on("/add", HTTP_POST, [&server]() {
    String t = server.arg("time"), txt = server.arg("text");
    if (t.length() >= 5 && txt.length()) reminder_add(t.substring(0, 2).toInt(), t.substring(3, 5).toInt(), txt.c_str(), server.arg("repeat") == "1");
    server.sendHeader("Location", "/");
    server.send(303);
  });
  server.on("/del", HTTP_GET, [&server]() {
    int i = server.arg("i").toInt();
    if (i >= 0 && i < remCount) {
      for (int k = i; k < remCount - 1; k++) rems[k] = rems[k + 1];
      remCount--;
      rem_save();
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
  if (!remindersOn) return;
  static uint32_t lastCheck = 0;
  if (millis() - lastCheck < 1000) return;
  lastCheck = millis();
  struct tm t;
  const bool test = behavior_test_clock(&t);
  if (!test && !getLocalTime(&t, 5)) return;
  for (int i = 0; i < remCount; i++) {
    Reminder& r = rems[i];
    // On the test clock a one-time reminder is kept, so it has to be told that it has had its turn.
    if (test && !r.repeat && r.lastDay > 365) continue;
    if (r.h == t.tm_hour && r.m == t.tm_min && r.lastDay != t.tm_yday) {
      r.lastDay = t.tm_yday;
      alert_start(r.text);
      if (test) break;  // a test must not use up someone's reminder, or store anything
      if (!r.repeat) {
        for (int k = i; k < remCount - 1; k++) rems[k] = rems[k + 1];
        remCount--;
      }
      rem_save();
      break;
    }
  }
}
