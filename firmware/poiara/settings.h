#pragma once
// Reads and writes the bot's settings from the `poiara` data partition (see partitions.csv).
#include <esp_partition.h>
#include <ArduinoJson.h>
#include "settings_core.h"

Settings S;

static const esp_partition_t* settings_partition() {
  return esp_partition_find_first(ESP_PARTITION_TYPE_DATA, (esp_partition_subtype_t)0x40, "poiara");
}

static uint8_t settingsBuf[SETTINGS_SIZE];

void load_settings() {
  S = defaults();
  const esp_partition_t* part = settings_partition();
  uint16_t len = 0;
  if (!part || esp_partition_read(part, 0, settingsBuf, SETTINGS_SIZE) != ESP_OK || !parseSettingsHeader(settingsBuf, SETTINGS_SIZE, &len)) {
    S.unset = true;
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, (const char*)settingsBuf + SETTINGS_HEADER, len)) {
    S.unset = true;
    return;
  }
  for (JsonVariantConst f : doc["features"].as<JsonArrayConst>())
    for (int i = 0; i < F_COUNT; i++)
      if (strcmp(f.as<const char*>() ? f.as<const char*>() : "", FEATURE_NAMES[i]) == 0) S.features[i] = true;
  S.pins.sda = doc["pins"]["sda"] | -1;
  S.pins.scl = doc["pins"]["scl"] | -1;
  S.pins.buzzer = doc["pins"]["buzzer"] | -1;
  S.pins.button = doc["pins"]["button"] | -1;
  S.pins.servo = doc["pins"]["servo"] | -1;
  strlcpy(S.tz, doc["tz"] | "UTC0", sizeof(S.tz));
  strlcpy(S.name, doc["name"] | "Poiara", sizeof(S.name));
  S.nod.min = doc["nod"]["min"] | 70;
  S.nod.max = doc["nod"]["max"] | 110;
  S.nod.every = doc["nod"]["every"] | 0;
  S.blink = doc["blink"] | 5;
}

/** Rewrites the partition with the current settings (used by the bot's own Settings page). */
bool save_settings() {
  const esp_partition_t* part = settings_partition();
  if (!part) return false;
  JsonDocument doc;
  JsonArray f = doc["features"].to<JsonArray>();
  for (int i = 0; i < F_COUNT; i++)
    if (S.features[i]) f.add(FEATURE_NAMES[i]);
  doc["pins"]["sda"] = S.pins.sda;
  doc["pins"]["scl"] = S.pins.scl;
  doc["pins"]["buzzer"] = S.pins.buzzer;
  doc["pins"]["button"] = S.pins.button;
  doc["pins"]["servo"] = S.pins.servo;
  doc["tz"] = S.tz;
  doc["name"] = S.name;
  doc["nod"]["min"] = S.nod.min;
  doc["nod"]["max"] = S.nod.max;
  doc["nod"]["every"] = S.nod.every;
  doc["blink"] = S.blink;
  memset(settingsBuf, 0xFF, SETTINGS_SIZE);
  size_t len = serializeJson(doc, (char*)settingsBuf + SETTINGS_HEADER, SETTINGS_SIZE - SETTINGS_HEADER);
  if (len == 0 || len >= SETTINGS_SIZE - SETTINGS_HEADER) return false;
  settingsBuf[SETTINGS_HEADER + len] = 0xFF;  // serializeJson null-terminates; keep the padding clean
  memcpy(settingsBuf, "PSET", 4);
  settingsBuf[4] = 1;
  settingsBuf[5] = len & 0xFF;
  settingsBuf[6] = (len >> 8) & 0xFF;
  uint32_t c = settings_crc32(settingsBuf + SETTINGS_HEADER, len);
  for (int i = 0; i < 4; i++) settingsBuf[7 + i] = (c >> (8 * i)) & 0xFF;
  if (esp_partition_erase_range(part, 0, SETTINGS_SIZE) != ESP_OK) return false;
  return esp_partition_write(part, 0, settingsBuf, SETTINGS_SIZE) == ESP_OK;
}
