#pragma once
// The radio's own copy of a login: what older firmware left on the bot.
#include "arduino_host.h"
struct wifi_config_t { struct { uint8_t ssid[32]; uint8_t password[64]; } sta; };
enum { ESP_OK = 0, WIFI_IF_STA = 0, WIFI_STORAGE_RAM = 1 };
static const char *radioSsid = "", *radioPass = "";
static inline int esp_wifi_get_config(int, wifi_config_t* c) {
  memset(c, 0, sizeof(*c));
  memcpy(c->sta.ssid, radioSsid, strlen(radioSsid));
  memcpy(c->sta.password, radioPass, strlen(radioPass));
  return ESP_OK;
}
static inline int esp_wifi_set_storage(int) { return ESP_OK; }
