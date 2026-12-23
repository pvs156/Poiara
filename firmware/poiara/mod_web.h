#pragma once
// The bot's own page at http://poiara-<suffix>.local (mod_wifi.h), on whenever Wi-Fi is connected.
// Settings: always. Reminders: only when that feature is on. Features and pins aren't editable here: they follow the wiring.
//
// There is no login: whoever is on the home network can open it, as with most things in a home. A web page from somewhere
// else can't use it through a visitor's browser: every request must name this bot, and a change must come from this page.
#include <WebServer.h>
#include "web_core.h"
#include "zones.h"

void settings_changed();  // mod_ident.h

WebServer server(80);
static bool webOn = false;
static const char* webSaid = "";  // shown once, on the next page

/** False, and answered, when this request was not meant for the bot. */
static bool web_meant() {
  if (webHostOk(server.hostHeader().c_str(), ownHost, WiFi.localIP().toString().c_str())) return true;
  server.send(403, "text/plain", "Open this page by the bot's own address.");
  return false;
}
/** The same for a request that changes something. */
static bool web_allowed() {
  if (!web_meant()) return false;
  if (webOriginOk(server.header("Origin").c_str(), server.hostHeader().c_str())) return true;
  server.send(403, "text/plain", "Only the bot's own page can change it.");
  return false;
}
static void web_back() {
  server.sendHeader("Location", "/");
  server.send(303);
}

static void web_zones(String& h) {
  // Several places share a rule, and only the rule is kept: the first of them stands for it.
  const Zone* now = nullptr;
  for (int i = 0; i < ZONE_COUNT && !now; i++)
    if (!strcmp(ZONES[i].rule, S.tz)) now = &ZONES[i];
  h += "<label>Time zone<select name=zone><option value=''>As it is now: ";
  h += now ? "same time as " + esc(now->city) : String("a code of your own");
  h += "</option>";
  const char* region = "";
  for (int i = 0; i < ZONE_COUNT; i++) {
    if (strcmp(region, ZONES[i].region)) {
      if (region[0]) h += "</optgroup>";
      region = ZONES[i].region;
      h += "<optgroup label=\"" + esc(region) + "\">";
    }
    h += "<option value=" + String(i + 1) + ">" + esc(ZONES[i].city) + "</option>";
  }
  h += "</optgroup></select></label>";
  h += "<details><summary>Not in the list?</summary><label>Type its code (a POSIX time zone, such as EST5EDT,M3.2.0,M11.1.0)<input name=tz maxlength=63 value=\"" + esc(S.tz) + "\"></label></details>";
}

static void web_page() {
  if (!web_meant()) return;
  String h;
  h.reserve(12000);
  h = F("<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>Poiara</title>"
        "<style>body{font-family:system-ui;max-width:520px;margin:24px auto;padding:0 16px;color:#1f1b16;background:#f6f2ea}"
        "h1{font-size:1.4rem}h2{font-size:1.1rem;margin-top:28px}li{display:flex;justify-content:space-between;padding:10px;background:#fff;border-radius:10px;margin:6px 0}"
        "form{display:grid;gap:8px;background:#fff;padding:14px;border-radius:12px}input,select,button{font:inherit;padding:8px;border-radius:8px;border:1px solid #ddd}"
        "button{background:#c2502b;color:#fff;border:0}a{color:#c2502b}label{display:grid;gap:4px}label.tick{display:block}</style>");
  h += "<h1>" + esc(S.name) + "</h1>";
  // The same four characters as on the robot's card in Poiara, so you know which robot this page changes.
  h += "<p>Robot <b>" + String(ident_suffix()) + "</b> &middot; firmware " + esc(POIARA_VERSION) + "</p>";
  struct tm t;
  if ((S.has(F_CLOCK) || S.has(F_VOICE)) && getLocalTime(&t, 5)) {
    char clock[40];
    snprintf(clock, sizeof(clock), "<p>Its clock says %02d:%02d.</p>", t.tm_hour, t.tm_min);
    h += clock;
  }
  if (webSaid[0]) h += "<p><b>" + String(webSaid) + "</b></p>";
  webSaid = "";
  if (S.has(F_REMINDERS) || S.has(F_VOICE)) h += reminders_html();
  h += F("<h2>Settings</h2><form method=post action=/settings>");
  h += "<label>Name<input name=name maxlength=24 value=\"" + esc(S.name) + "\"></label>";
  web_zones(h);
  h += "<label>Blink every (seconds)<input name=blink type=number min=1 max=60 value=" + String(S.blink) + "></label>";
  h += "<label>Nod from (degrees)<input name=nodmin type=number min=70 max=110 value=" + String(S.nod.min) + "></label>";
  h += "<label>Nod to (degrees)<input name=nodmax type=number min=70 max=110 value=" + String(S.nod.max) + "></label>";
  h += "<label>Nod on its own every (seconds, 0 = only on events)<input name=nodevery type=number min=0 max=3600 value=" + String(S.nod.every) + "></label>";
  h += F("<button>Save settings</button><small>Installing again from Poiara can keep these.</small></form>");
  if (displayIsTft(S.display)) {
    static const char* const LOOKS[] = {"Turn the picture upside down", "Mirror it (the words read backwards)", "Swap red and blue", "Swap light and dark"};
    h += F("<h2>Screen</h2><form method=post action=/picture><p>The test picture says TOP LEFT at the top, with a red, a green and a blue block under their own names.</p><button>Show the test picture</button></form>"
           "<form method=post action=/look><b>Not right? Tick what to change.</b>");
    for (int i = 0; i < 4; i++) h += "<label class=tick><input type=checkbox name=look" + String(i) + " value=1" + (S.look >> i & 1 ? " checked> " : "> ") + LOOKS[i] + "</label>";
    h += F("<button>Save and show the test picture</button></form>");
  }
  server.send(200, "text/html", h);
}

/** The number typed into a field, or what it was when the field did not come. */
static int web_number(const char* name, int was, int low, int high) {
  const String v = server.arg(name);
  return v.length() ? constrain(v.toInt(), low, high) : was;
}

static void web_settings() {
  if (!web_allowed()) return;
  const String name = server.arg("name"), tz = server.arg("tz");
  const int zone = server.arg("zone").toInt();
  webSaid = "Saved.";
  if (name.length()) copyStr(S.name, name.c_str(), sizeof(S.name));
  if (zone > 0 && zone <= ZONE_COUNT) copyStr(S.tz, ZONES[zone - 1].rule, sizeof(S.tz));
  else if (tzRuleOk(tz.c_str())) copyStr(S.tz, tz.c_str(), sizeof(S.tz));
  else if (tz.length()) webSaid = "That time zone code isn't one the clock can use, so the time zone was left as it was. The rest is saved.";
  S.blink = web_number("blink", S.blink, 1, 60);
  S.nod.min = web_number("nodmin", S.nod.min, 0, 180);
  S.nod.max = web_number("nodmax", S.nod.max, 0, 180);
  S.nod.every = web_number("nodevery", S.nod.every, 0, 3600);
  clamp_nod(S.nod);
  S.unset = false;
  if (!save_settings()) webSaid = "The bot couldn't save that. Try again.";
  settings_changed();
  web_back();
}

static void web_look() {
  if (!web_allowed()) return;
  S.look = 0;
  for (int i = 0; i < 4; i++)
    if (server.arg(("look" + String(i)).c_str()) == "1") S.look |= 1 << i;
  webSaid = save_settings() ? "Saved." : "The bot couldn't save that. Try again.";
  tft_look();
  ui_test_picture();
  web_back();
}

static void web_picture() {
  if (!web_allowed()) return;
  ui_test_picture();
  webSaid = "The test picture is on the bot's screen for half a minute.";
  web_back();
}

void setup_web() {
  server.on("/", HTTP_GET, web_page);
  server.on("/settings", HTTP_POST, web_settings);
  server.on("/look", HTTP_POST, web_look);
  server.on("/picture", HTTP_POST, web_picture);
  if (S.has(F_REMINDERS) || S.has(F_VOICE)) reminders_routes(server, web_allowed);
  static const char* wanted[] = {"Origin"};
  server.collectHeaders(wanted, 1);
}

/** The page is there while the bot is on a network. The setup page has the same port, so this one waits for it to close. */
void loop_web() {
  const bool should = wifiUp && !wifi.setup;
  if (should != webOn) {
    if (should) server.begin();
    else server.stop();
    webOn = should;
  }
  if (webOn) server.handleClient();
}
