#pragma once
#include <WiFi.h>
#include <WiFiManager.h>
#include <ESPmDNS.h>
#include "ident_core.h"

WiFiManager wm;
bool wifiUp = false;
// This robot's own setup network and its name on the network, so two robots in one home can be told apart.
static char setupNetwork[IDENT_AP_SIZE] = "";
static char ownHost[IDENT_HOST_SIZE] = "";

// Credentials are typed on the bot's own setup page and kept by the ESP32 (in nvs), never in this source.
void setup_wifi() {
  identSetupNetwork(ident_suffix(), setupNetwork, sizeof(setupNetwork));
  identHost(ident_suffix(), ownHost, sizeof(ownHost));
  WiFi.mode(WIFI_STA);
  wm.setConfigPortalTimeout(180);
  wm.setAPCallback([](WiFiManager*) {
    char join[96];
    snprintf(join, sizeof(join), "Join the Wi-Fi network %s on your phone to connect me.", setupNetwork);
    ui_status(join);
  });
  if (!wm.autoConnect(setupNetwork)) {
    // Keep the face, button and servo working without Wi-Fi; unplug and replug to try setup again.
    ui_status("No Wi-Fi - working offline. Replug me to set up Wi-Fi.");
    return;
  }
  wifiUp = true;
  MDNS.begin(ownHost);
  // The small OLED fits 21 characters on a line, so "http://" is left out there: it would push the name off the edge.
  const char* scheme = screen && screen->w() <= 128 ? "" : "http://";
  char msg[96];
  snprintf(msg, sizeof(msg), "Connected! Open %s%s.local or %s%s", scheme, ownHost, scheme, WiFi.localIP().toString().c_str());
  ui_status(msg);
}
