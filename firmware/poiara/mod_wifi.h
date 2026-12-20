#pragma once
#include <WiFi.h>
#include <WiFiManager.h>
#include <ESPmDNS.h>

WiFiManager wm;
bool wifiUp = false;

// Credentials are typed on the bot's own setup page and kept by the ESP32 (in nvs), never in this source.
void setup_wifi() {
  WiFi.mode(WIFI_STA);
  wm.setConfigPortalTimeout(180);
  wm.setAPCallback([](WiFiManager*) { ui_status("Join the Wi-Fi network Poiara-Setup on your phone to connect me."); });
  if (!wm.autoConnect("Poiara-Setup")) {
    // Keep the face, button and servo working without Wi-Fi; unplug and replug to try setup again.
    ui_status("No Wi-Fi - working offline. Replug me to set up Wi-Fi.");
    return;
  }
  wifiUp = true;
  MDNS.begin("poiara");
  char msg[96];
  snprintf(msg, sizeof(msg), "Connected! Open http://poiara.local or http://%s", WiFi.localIP().toString().c_str());
  ui_status(msg);
}
