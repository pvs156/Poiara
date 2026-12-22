#pragma once
// Reads and writes the bot's settings from the `poiara` data partition (see partitions.csv).
#include <esp_partition.h>
#include "settings_core.h"

Settings S;

static const esp_partition_t* settings_partition() {
  return esp_partition_find_first(ESP_PARTITION_TYPE_DATA, (esp_partition_subtype_t)0x40, "poiara");
}

static uint8_t settingsBuf[SETTINGS_SIZE];

void load_settings() {
  setDefaults(S);
  const esp_partition_t* part = settings_partition();
  uint16_t len = 0;
  if (!part || esp_partition_read(part, 0, settingsBuf, SETTINGS_SIZE) != ESP_OK || !parseSettingsHeader(settingsBuf, SETTINGS_SIZE, &len) ||
      !settingsFromJson((const char*)settingsBuf + SETTINGS_HEADER, len, &S)) {
    setDefaults(S);
    S.unset = true;
  }
}

/** Rewrites the partition with the current settings (used by the bot's own Settings page). Keeps every field. */
bool save_settings() {
  const esp_partition_t* part = settings_partition();
  if (!part || !settingsImage(S, settingsBuf)) return false;
  if (esp_partition_erase_range(part, 0, SETTINGS_SIZE) != ESP_OK) return false;
  return esp_partition_write(part, 0, settingsBuf, SETTINGS_SIZE) == ESP_OK;
}
