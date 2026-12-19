/**
 * Hand-written, known-good firmware modules (Arduino-ESP32 core 3.x).
 * Each module defines setup_<name>() and loop_<name>(). Cross-module calls are
 * guarded by the HAS_* flags in config.h, so any subset of features compiles.
 */

export const DISPLAY_H = `#pragma once
#include <Wire.h>
#include <U8g2lib.h>

U8G2_SH1106_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE);
static char statusLine[96] = "";
static uint32_t statusUntil = 0;

void draw_face(int y0, int h);
void draw_time(int y0);

static void draw_wrapped(const char* s, int y, int lineH) {
  char buf[96];
  strncpy(buf, s, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;
  char* word = strtok(buf, " ");
  char line[32] = "";
  while (word) {
    if (strlen(line) + strlen(word) + 1 > 21) {
      u8g2.drawStr(0, y, line);
      y += lineH;
      line[0] = 0;
    }
    if (line[0]) strcat(line, " ");
    strncat(line, word, sizeof(line) - strlen(line) - 1);
    word = strtok(nullptr, " ");
  }
  if (line[0]) u8g2.drawStr(0, y, line);
}

void ui_status(const char* s) {
  Serial.println(s);
  strncpy(statusLine, s, sizeof(statusLine) - 1);
  statusUntil = millis() + 8000;
  u8g2.clearBuffer();
  u8g2.setFont(u8g2_font_6x12_tf);
  draw_wrapped(statusLine, 14, 13);
  u8g2.sendBuffer();
}

void setup_display() {
  Wire.begin(PIN_SDA, PIN_SCL);
  u8g2.begin();
  ui_status("Hello! Poiara is waking up...");
}

void loop_display() {
  static uint32_t last = 0;
  if (millis() - last < 80) return;
  last = millis();
  u8g2.clearBuffer();
  if (g.alerting) {
    u8g2.setFont(u8g2_font_7x14B_tf);
    u8g2.drawStr(0, 14, "Reminder");
    u8g2.setFont(u8g2_font_6x12_tf);
    draw_wrapped(g.alertText, 30, 12);
  } else if (millis() < statusUntil) {
    u8g2.setFont(u8g2_font_6x12_tf);
    draw_wrapped(statusLine, 14, 13);
  } else {
#if HAS_FACE && HAS_CLOCK
    draw_face(0, 40);
    draw_time(62);
#elif HAS_FACE
    draw_face(4, 56);
#elif HAS_CLOCK
    draw_time(44);
#endif
  }
  u8g2.sendBuffer();
}
`;

export const WIFI_H = `#pragma once
#include <WiFi.h>
#include <WiFiManager.h>
#include <ESPmDNS.h>

WiFiManager wm;

// Credentials are typed on the bot's own setup page and kept by the ESP32, never in this source.
void setup_wifi() {
  WiFi.mode(WIFI_STA);
  wm.setConfigPortalTimeout(180);
  wm.setAPCallback([](WiFiManager*) { ui_status("Join the Wi-Fi network Poiara-Setup on your phone to connect me."); });
  if (!wm.autoConnect("Poiara-Setup")) {
    // Keep the face, button and servo working without Wi-Fi; unplug and replug to try setup again.
    ui_status("No Wi-Fi - working offline. Replug me to set up Wi-Fi.");
    return;
  }
  MDNS.begin("poiara");
  char msg[96];
  snprintf(msg, sizeof(msg), "Connected! Open http://poiara.local or http://%s", WiFi.localIP().toString().c_str());
  ui_status(msg);
}

void loop_wifi() {}
`;

export const CLOCK_H = `#pragma once
#include <time.h>
#include <Preferences.h>

void setup_clock() {
  Preferences p;
  p.begin("cfg", true);
  String tz = p.getString("tz", POIARA_TZ);
  p.end();
  configTzTime(tz.c_str(), "pool.ntp.org", "time.nist.gov");
}

bool time_now(struct tm* t) { return getLocalTime(t, 5); }

void draw_time(int y0) {
  struct tm t;
  if (!time_now(&t)) {
    u8g2.setFont(u8g2_font_6x12_tf);
    u8g2.drawStr(20, y0, "syncing time...");
    return;
  }
  char buf[8];
  strftime(buf, sizeof(buf), "%H:%M", &t);
  u8g2.setFont(u8g2_font_logisoso20_tn);
  int w = u8g2.getStrWidth(buf);
  u8g2.drawStr((128 - w) / 2, y0, buf);
}

void loop_clock() {}
`;

export const FACE_H = `#pragma once

static uint32_t nextBlink = 0, blinkUntil = 0;

void draw_face(int y0, int h) {
  uint32_t now = millis();
  if (now > nextBlink) {
    blinkUntil = now + 140;
    nextBlink = now + 4000 + random(2000);
  }
  bool closed = now < blinkUntil;
  int eyeW = 26, eyeH = h * 6 / 10, gap = 24;
  int cx = 64, cy = y0 + h / 2;
  for (int s = -1; s <= 1; s += 2) {
    int x = cx + s * (gap / 2 + eyeW / 2) - eyeW / 2;
    if (closed) u8g2.drawBox(x, cy - 1, eyeW, 3);
    else u8g2.drawRBox(x, cy - eyeH / 2, eyeW, eyeH, 7);
  }
}

void setup_face() { randomSeed(esp_random()); }
void loop_face() {}
`;

export const BUZZER_H = `#pragma once

void buzzer_off() { ledcWriteTone(PIN_BUZZER, 0); }

void beep(int ms, int hz = 2200) {
  ledcWriteTone(PIN_BUZZER, hz);
  delay(ms);
  ledcWriteTone(PIN_BUZZER, 0);
}

void setup_buzzer() {
  ledcAttach(PIN_BUZZER, 2000, 8);
  buzzer_off();
  beep(60, 1800);
  beep(60, 2600);
}

// While a reminder is showing: beep-beep every second for up to a minute.
void loop_buzzer() {
  if (!g.alerting) return;
  uint32_t t = millis() - g.alertSince;
  if (t > 60000) { buzzer_off(); return; }
  uint32_t phase = t % 1000;
  ledcWriteTone(PIN_BUZZER, (phase < 120 || (phase > 220 && phase < 340)) ? 2400 : 0);
}
`;

export const BUTTON_H = `#pragma once

void setup_button() { pinMode(PIN_BUTTON, INPUT_PULLUP); }

void on_button() {
  if (g.alerting) { alert_stop(); return; }
#if HAS_BUZZER
  beep(40, 2000);
#endif
#if HAS_NOD
  nod_once();
#endif
}

void loop_button() {
  static bool last = HIGH;
  static uint32_t changed = 0;
  bool now = digitalRead(PIN_BUTTON);
  if (now != last && millis() - changed > 30) {
    changed = millis();
    last = now;
    if (now == LOW) on_button();
  }
}
`;

export const NOD_H = `#pragma once
#include <ESP32Servo.h>

Servo neck;
static const int NOD_SEQ[] = {90, 70, 110, 90};
static int nodStep = -1;
static uint32_t nodAt = 0;

void nod_once() { nodStep = 0; nodAt = 0; }

void setup_nod() {
  neck.setPeriodHertz(50);
  neck.attach(PIN_SERVO, 500, 2400);
  neck.write(90);  // centred: attach the head and horn in this position
  delay(400);
  nod_once();
}

void loop_nod() {
  if (nodStep < 0 || millis() < nodAt) return;
  neck.write(NOD_SEQ[nodStep]);
  nodAt = millis() + 280;
  if (++nodStep >= (int)(sizeof(NOD_SEQ) / sizeof(NOD_SEQ[0]))) nodStep = -1;
}
`;

export const REMINDERS_H = `#pragma once
#include <WebServer.h>
#include <Preferences.h>

#define MAX_REMINDERS 20
struct Reminder { uint8_t h, m, repeat; int16_t lastDay; char text[48]; };
static Reminder rems[MAX_REMINDERS];
static uint8_t remCount = 0;
WebServer server(80);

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

static void page() {
  String h = F("<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>Poiara reminders</title>"
               "<style>body{font-family:system-ui;max-width:520px;margin:24px auto;padding:0 16px;color:#1f1b16;background:#f6f2ea}"
               "h1{font-size:1.4rem}li{display:flex;justify-content:space-between;padding:10px;background:#fff;border-radius:10px;margin:6px 0}"
               "form{display:grid;gap:8px;background:#fff;padding:14px;border-radius:12px}input,select,button{font:inherit;padding:8px;border-radius:8px;border:1px solid #ddd}"
               "button{background:#c2502b;color:#fff;border:0}a{color:#c2502b}</style><h1>Reminders</h1><ul style='list-style:none;padding:0'>");
  for (int i = 0; i < remCount; i++) {
    char t[6];
    snprintf(t, sizeof(t), "%02d:%02d", rems[i].h, rems[i].m);
    h += "<li><span><b>" + String(t) + "</b> " + esc(rems[i].text) + (rems[i].repeat ? " <small>(daily)</small>" : "") +
         "</span><a href='/del?i=" + String(i) + "'>delete</a></li>";
  }
  if (!remCount) h += F("<li>No reminders yet.</li>");
  h += F("</ul><form method=post action=/add><b>Add a reminder</b><input name=time type=time required>"
         "<input name=text maxlength=47 placeholder='What should I remind you about?' required>"
         "<select name=repeat><option value=0>Once</option><option value=1>Every day</option></select><button>Add</button></form>"
         "<p><form method=post action=/tz><b>Time zone</b> (POSIX, e.g. EST5EDT,M3.2.0,M11.1.0)<input name=tz><button>Save time zone</button></form></p>");
  server.send(200, "text/html", h);
}

void setup_reminders() {
  rem_load();
  server.on("/", HTTP_GET, page);
  server.on("/add", HTTP_POST, []() {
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
  server.on("/del", HTTP_GET, []() {
    int i = server.arg("i").toInt();
    if (i >= 0 && i < remCount) {
      for (int k = i; k < remCount - 1; k++) rems[k] = rems[k + 1];
      remCount--;
      rem_save();
    }
    server.sendHeader("Location", "/");
    server.send(303);
  });
  server.on("/tz", HTTP_POST, []() {
    String tz = server.arg("tz");
    if (tz.length() > 2 && tz.length() < 60) {
      Preferences p;
      p.begin("cfg", false);
      p.putString("tz", tz);
      p.end();
      configTzTime(tz.c_str(), "pool.ntp.org", "time.nist.gov");
    }
    server.sendHeader("Location", "/");
    server.send(303);
  });
  server.begin();
}

void loop_reminders() {
  server.handleClient();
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
`;

export const MODULE_SOURCES: Record<string, string> = {
  display: DISPLAY_H,
  wifi: WIFI_H,
  clock: CLOCK_H,
  face: FACE_H,
  buzzer: BUZZER_H,
  button: BUTTON_H,
  nod: NOD_H,
  reminders: REMINDERS_H,
};
