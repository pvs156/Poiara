#pragma once
// The bot's own page at http://poiara-<suffix>.local (mod_wifi.h), on whenever Wi-Fi is connected.
// Settings: always. Reminders: only when that feature is on. Features and pins aren't editable here: they follow the wiring.
#include <WebServer.h>

WebServer server(80);
static bool webOn = false;

static void web_page() {
  String h = F("<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>Poiara</title>"
               "<style>body{font-family:system-ui;max-width:520px;margin:24px auto;padding:0 16px;color:#1f1b16;background:#f6f2ea}"
               "h1{font-size:1.4rem}h2{font-size:1.1rem;margin-top:28px}li{display:flex;justify-content:space-between;padding:10px;background:#fff;border-radius:10px;margin:6px 0}"
               "form{display:grid;gap:8px;background:#fff;padding:14px;border-radius:12px}input,select,button{font:inherit;padding:8px;border-radius:8px;border:1px solid #ddd}"
               "button{background:#c2502b;color:#fff;border:0}a{color:#c2502b}label{display:grid;gap:4px}</style>");
  h += "<h1>" + esc(S.name) + "</h1>";
  // The same four characters as on the robot's card in Poiara, so you know which robot this page changes.
  h += "<p>Robot <b>" + String(ident_suffix()) + "</b> &middot; firmware " + esc(POIARA_VERSION) + "</p>";
  if (S.has(F_REMINDERS) || S.has(F_VOICE)) h += reminders_html();
  h += F("<h2>Settings</h2><form method=post action=/settings>");
  h += "<label>Name<input name=name maxlength=24 value=\"" + esc(S.name) + "\"></label>";
  h += "<label>Time zone (POSIX, e.g. EST5EDT,M3.2.0,M11.1.0)<input name=tz maxlength=63 value=\"" + esc(S.tz) + "\"></label>";
  h += "<label>Blink every (seconds)<input name=blink type=number min=1 max=60 value=" + String(S.blink) + "></label>";
  h += "<label>Nod from (degrees)<input name=nodmin type=number min=70 max=110 value=" + String(S.nod.min) + "></label>";
  h += "<label>Nod to (degrees)<input name=nodmax type=number min=70 max=110 value=" + String(S.nod.max) + "></label>";
  h += "<label>Nod on its own every (seconds, 0 = only on events)<input name=nodevery type=number min=0 max=3600 value=" + String(S.nod.every) + "></label>";
  h += F("<button>Save settings</button><small>Installing again from Poiara replaces these.</small></form>");
  server.send(200, "text/html", h);
}

void setup_web() {
  server.on("/", HTTP_GET, web_page);
  server.on("/settings", HTTP_POST, []() {
    String name = server.arg("name"), tz = server.arg("tz");
    if (name.length() && name.length() <= 24) strlcpy(S.name, name.c_str(), sizeof(S.name));
    if (tz.length() > 2 && tz.length() < sizeof(S.tz)) strlcpy(S.tz, tz.c_str(), sizeof(S.tz));
    S.blink = constrain(server.arg("blink").toInt(), 1, 60);
    S.nod.min = server.arg("nodmin").toInt();
    S.nod.max = server.arg("nodmax").toInt();
    S.nod.every = constrain(server.arg("nodevery").toInt(), 0, 3600);
    clamp_nod(S.nod);
    S.unset = false;
    save_settings();
    if (S.has(F_CLOCK)) apply_time_zone();
    server.sendHeader("Location", "/");
    server.send(303);
  });
  if (S.has(F_REMINDERS) || S.has(F_VOICE)) reminders_routes(server);
  server.begin();
  webOn = true;
}

void loop_web() {
  if (webOn) server.handleClient();
}
