#pragma once
// Wi-Fi, without ever holding up the rest of the bot: joining the saved network and staying on it, and the bot's own
// setup network with its page. What to do when is decided in wifi_core.h.
//
// The setup network is open (it has no password), so it is only there while it is needed: 15 minutes without a phone
// on it, an hour at most. Its page can do one thing, give the bot a Wi-Fi network. The bot's settings, reminders and
// firmware can't be reached through it.
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <esp_system.h>
#include <esp_wifi.h>
#include "ident_core.h"
#include "web_core.h"
#include "wifi_core.h"

/** True while the bot is on a network. */
bool wifiUp = false;
// This robot's own setup network and its name on the network, so two robots in one home can be told apart.
static char setupNetwork[IDENT_AP_SIZE] = "";
static char ownHost[IDENT_HOST_SIZE] = "";

static WifiCore wifi;
static WifiLogin wifiSaved = {"", ""}, wifiTyped = {"", ""};
static WebServer setupServer(80);
static DNSServer setupDns;
static const char* setupError = "";
static uint32_t setupScanAt = 0;
// Written by the radio's own task.
static volatile uint8_t wifiReason = 0;
static uint8_t wifiFailed = 0;

/** The bot came onto a network: what depends on that starts now (poiara.ino). */
void wifi_went_online();

// ---- What is stored: the login, and how often the bot was switched on for a moment only (both in nvs) ----

static bool login_load() {
  Preferences p;
  WifiLogin l;
  bool ok = p.begin("wifi", true) && p.getBytes("login", &l, sizeof(l)) == sizeof(l);
  p.end();
  l.ssid[sizeof(l.ssid) - 1] = l.pass[sizeof(l.pass) - 1] = 0;
  if (ok && l.ssid[0]) wifiSaved = l;
  return ok && l.ssid[0];
}
static void login_save() {
  Preferences p;
  if (!p.begin("wifi", false)) return;
  p.putBytes("login", &wifiSaved, sizeof(wifiSaved));
  p.end();
}
/** Bots set up with older firmware: the ESP32's own radio code has the network. It is copied once. */
static bool login_from_radio() {
  wifi_config_t c;
  if (esp_wifi_get_config(WIFI_IF_STA, &c) != ESP_OK || !c.sta.ssid[0]) return false;
  memset(&wifiSaved, 0, sizeof(wifiSaved));
  memcpy(wifiSaved.ssid, c.sta.ssid, sizeof(c.sta.ssid));  // 32 and 64 bytes, not always ended with a 0
  memcpy(wifiSaved.pass, c.sta.password, sizeof(c.sta.password));
  login_save();
  return true;
}

static bool quickPending = false;
/** Counts this start, and says whether it is the third short one in a row: the way to ask for setup without a button. */
static bool quick_start() {
  // Power or the board's reset button, not a restart that the installer or a fault caused.
  const esp_reset_reason_t why = esp_reset_reason();
  if (why != ESP_RST_POWERON && why != ESP_RST_EXT) return false;
  Preferences p;
  if (!p.begin("wifi", false)) return false;
  const uint8_t n = p.getUChar("quick", 0) + 1;
  const bool asked = wifiAskedBy(n);
  p.putUChar("quick", asked ? 0 : n);
  p.end();
  quickPending = !asked;
  return asked;
}
static void quick_start_over() {
  quickPending = false;
  Preferences p;
  if (!p.begin("wifi", false)) return;
  p.putUChar("quick", 0);
  p.end();
}

// ---- The setup page ----

static const char SETUP_HEAD[] = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>Poiara setup</title>"
  "<style>body{font-family:system-ui;max-width:420px;margin:24px auto;padding:0 16px;color:#1f1b16;background:#f6f2ea}h1{font-size:1.4rem}"
  "form{display:grid;gap:12px;background:#fff;padding:14px;border-radius:12px}label{display:grid;gap:4px}input,select,button{font:inherit;padding:10px;border-radius:8px;border:1px solid #ddd}"
  "button{background:#c2502b;color:#fff;border:0}a{color:#c2502b}.bad{color:#a32d17}</style>";

static void setup_scan() {
  WiFi.scanDelete();
  WiFi.scanNetworks(true);  // in the background; the page shows what is there when it is asked
  setupScanAt = millis();
}

static void setup_send(const String& body, int again = 0) {
  String h = SETUP_HEAD;
  if (again) h += "<meta http-equiv=refresh content='" + String(again) + ";url=http://" + WiFi.softAPIP().toString() + "/'>";
  setupServer.sendHeader("Cache-Control", "no-store");
  setupServer.send(200, "text/html", h + body);
}

static void setup_page() {
  // Someone on the home network already asks for the bot's own page, which opens when this one closes.
  if (setupServer.client().localIP() != WiFi.softAPIP()) {
    setupServer.sendHeader("Refresh", "5");
    setupServer.send(200, "text/plain", "One moment. The bot is finishing its Wi-Fi setup.");
    return;
  }
  if (wifi.online) {
    const String ip = WiFi.localIP().toString();
    setup_send("<h1>Your bot is on Wi-Fi</h1><p>Put your phone back on your own Wi-Fi. The bot's page is <b>http://" + String(ownHost) + ".local</b> or <b>http://" + ip + "</b>.</p>");
    return;
  }
  if (wifi.wanted || wifi.trying) {
    setup_send("<h1>Joining " + esc(wifiTyped.ssid) + "</h1><p>This takes up to half a minute. Your phone may leave this network meanwhile. Look at the bot's screen: it says whether it worked.</p>", 4);
    return;
  }
  String h = "<h1>Connect your bot to Wi-Fi</h1>";
  if (setupError[0]) h += "<p class=bad>" + String(setupError) + "</p>";
  else if (wifi.result != WIFI_WHY_NONE) h += "<p class=bad>" + String(wifiWhyText(wifi.result)) + " Check it and try again.</p>";
  h += "<form method=post action=/save autocomplete=off>";
  const int found = WiFi.scanComplete();
  if (found > 0) {
    h += "<label>Your network<select name=pick><option value=''>Pick one</option>";
    for (int i = 0, shown = 0; i < found && shown < 20; i++) {
      const String name = WiFi.SSID(i);
      bool twice = !name.length();
      for (int k = 0; k < i && !twice; k++) twice = WiFi.SSID(k) == name;
      if (twice) continue;
      shown++;
      h += "<option value=\"" + esc(name.c_str()) + "\"" + (name == wifiTyped.ssid ? " selected>" : ">") + esc(name.c_str()) + "</option>";
    }
    h += "</select></label>";
  }
  h += "<label>";
  h += found > 0 ? "Not in the list? Type its name" : found == WIFI_SCAN_RUNNING ? "Looking for networks. Reload in a moment, or type the name" : "Your network's name";
  h += "<input name=ssid maxlength=32></label><label>Its password<input name=pass type=password maxlength=64></label><button>Connect</button></form>"
       "<p><a href=/scan>Look for networks again</a></p><p><small>The bot needs 2.4 GHz Wi-Fi. It can't see a network that is 5 GHz only.</small></p>";
  setup_send(h);
}

static void setup_save() {
  const String picked = setupServer.arg("pick"), typed = setupServer.arg("ssid");
  WifiLogin l;
  const char* wrong = wifiLogin(typed.length() ? typed.c_str() : picked.c_str(), setupServer.arg("pass").c_str(), &l);
  setupError = wrong ? wrong : "";
  if (!wrong && wifiTry(wifi, millis())) wifiTyped = l;
  setupServer.sendHeader("Location", "/");
  setupServer.send(303);
}

static void setup_routes() {
  setupServer.on("/", HTTP_GET, setup_page);
  setupServer.on("/save", HTTP_POST, setup_save);
  setupServer.on("/scan", HTTP_GET, []() {
    // Not while the radio is busy joining, and not over and over: a scan makes the setup network stutter.
    if (!wifi.wanted && !wifi.trying && millis() - setupScanAt > 5000) setup_scan();
    setupServer.sendHeader("Location", "/");
    setupServer.send(303);
  });
  // Phones ask for a page of their own to see whether a network has internet. Sent here, they open the setup page.
  setupServer.onNotFound([]() {
    setupServer.sendHeader("Location", "http://" + WiFi.softAPIP().toString() + "/");
    setupServer.send(302);
  });
}

// ---- Doing what wifi_core.h says ----

static void wifi_open_setup() {
  setupError = "";
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(setupNetwork, nullptr, 1, 0, 2);  // open, and for two phones at most
  setupDns.start();  // every name leads to the bot, which makes phones open the page by themselves
  setupServer.begin();
  setup_scan();
}
static void wifi_close_setup() {
  setupServer.stop();
  setupDns.stop();
  WiFi.scanDelete();
  WiFi.softAPdisconnect(true);
  Serial.println("Wi-Fi setup is closed.");
}

static void wifi_join(const WifiLogin& l) {
  wifiReason = 0;
  wifiFailed = 0;
  WiFi.begin(l.ssid, l.pass[0] ? l.pass : nullptr);
}

/** The bot's address. The small OLED fits 21 characters on a line, so "http://" is left out there: it would push the name off the edge. */
static void wifi_say_address() {
  const char* scheme = screen && screen->w() <= 128 ? "" : "http://";
  char msg[96];
  snprintf(msg, sizeof(msg), "Connected! Open %s%s.local or %s%s", scheme, ownHost, scheme, WiFi.localIP().toString().c_str());
  ui_address(msg);
}

static void wifi_online(bool typed) {
  static bool named = false, said = false;
  static char lastIp[16] = "";
  wifiUp = true;
  if (!named) named = MDNS.begin(ownHost);
  // The address goes on the screen when someone may need it, not each time the router takes a break.
  char ip[16];
  snprintf(ip, sizeof(ip), "%s", WiFi.localIP().toString().c_str());
  if (!said || typed || strcmp(ip, lastIp)) wifi_say_address();
  else Serial.println("Wi-Fi is back.");
  said = true;
  strcpy(lastIp, ip);
  wifi_went_online();
}

static void wifi_do(uint16_t what) {
  if (what & WIFI_LEAVE) WiFi.disconnect();
  if (what & WIFI_SAVE) {
    wifiSaved = wifiTyped;
    login_save();
  }
  if (what & WIFI_UP) wifi_online(what & WIFI_SAVE);
  if (what & WIFI_DOWN) {
    wifiUp = false;
    Serial.println("Wi-Fi is gone. Trying again until it is back.");
  }
  if (what & WIFI_OPEN) wifi_open_setup();
  if (what & WIFI_CLOSE) wifi_close_setup();
  if (what & WIFI_JOIN_SAVED) wifi_join(wifiSaved);
  if (what & WIFI_JOIN_NEW) wifi_join(wifiTyped);
}

/** The whole screen while the bot needs its owner, or "" (mod_display.h). */
const char* wifi_screen() {
  static char text[96];
  wifiScreen(wifi, setupNetwork, wifiTyped.ssid, millis(), text, sizeof(text));
  return text;
}
const char* wifi_note() { return wifiNote(wifi, millis()); }
bool wifi_holds_screen() { return wifiHoldsScreen(wifi); }

static void wifi_pass() {
  WifiNow now = {millis(), false, WIFI_WHY_NONE, false};
  // An address, not WiFi.status(): that one stays "connected" after some kinds of loss.
  now.connected = WiFi.STA.hasIP();
  now.phone = wifi.setup && WiFi.softAPgetStationNum() > 0;
  if (const uint8_t reason = wifiReason) {
    wifiReason = 0;
    // A first try often fails for no reason that matters. Someone waits for this one, so it gets a second.
    if (wifi.trying && ++wifiFailed < 2) WiFi.begin(wifiTyped.ssid, wifiTyped.pass[0] ? wifiTyped.pass : nullptr);
    else now.why = wifiWhyOf(reason);
  }
  wifi_do(wifiStep(wifi, now));
}

void setup_wifi() {
  identSetupNetwork(ident_suffix(), setupNetwork, sizeof(setupNetwork));
  identHost(ident_suffix(), ownHost, sizeof(ownHost));
  bool saved = login_load();
  if (saved) WiFi.persistent(false);  // the login is kept here; the radio's own copy is only read, once
  WiFi.mode(WIFI_STA);
  if (!saved) {
    saved = login_from_radio();
    esp_wifi_set_storage(WIFI_STORAGE_RAM);
  }
  WiFi.setAutoReconnect(false);  // wifi_core.h does that, for as long as it takes
  WiFi.onEvent([](arduino_event_id_t, arduino_event_info_t info) {
    const uint8_t reason = info.wifi_sta_disconnected.reason;
    if (reason != WIFI_REASON_ASSOC_LEAVE) wifiReason = reason ? reason : 1;  // 8: the bot itself left
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  setup_routes();
  wifiStart(wifi, saved, quick_start() && saved, millis());
  wifi_pass();
}

void loop_wifi() {
  if (wifi.setup) setupServer.handleClient();
  static uint32_t last = 0;
  if (millis() - last < 50) return;
  last = millis();
  if (quickPending && millis() >= WIFI_QUICK_MS) quick_start_over();
  wifi_pass();
  // What the screen says also goes to the log, once: some bots have no screen.
  static char logged[96] = "";
  const char* text = wifi_screen();
  if (text[0] && strcmp(text, logged)) Serial.println(text);
  if (text[0]) strcpy(logged, text);
}
