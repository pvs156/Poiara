#pragma once
#include <WebServer.h>
#include <Preferences.h>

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
  h += F("</ul><form method=post action=/add><b>Add a reminder</b><input name=time type=time required>"
         "<input name=text maxlength=47 placeholder='What should I remind you about?' required>"
         "<select name=repeat><option value=0>Once</option><option value=1>Every day</option></select><button>Add</button></form>");
  return h;
}

void reminders_routes(WebServer& server) {
  server.on("/add", HTTP_POST, [&server]() {
    String t = server.arg("time"), txt = server.arg("text");
    if (remCount < MAX_REMINDERS && t.length() >= 5 && txt.length()) {
      Reminder& r = rems[remCount++];
      r.h = t.substring(0, 2).toInt();
      r.m = t.substring(3, 5).toInt();
      r.repeat = server.arg("repeat") == "1";
      r.lastDay = -1;
      strncpy(r.text, txt.c_str(), sizeof(r.text) - 1);
      r.text[sizeof(r.text) - 1] = 0;
      rem_save();
    }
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
  if (!getLocalTime(&t, 5)) return;
  for (int i = 0; i < remCount; i++) {
    Reminder& r = rems[i];
    if (r.h == t.tm_hour && r.m == t.tm_min && r.lastDay != t.tm_yday) {
      r.lastDay = t.tm_yday;
      alert_start(r.text);
      if (!r.repeat) {
        for (int k = i; k < remCount - 1; k++) rems[k] = rems[k + 1];
        remCount--;
      }
      rem_save();
      break;
    }
  }
}
