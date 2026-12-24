#pragma once
enum esp_reset_reason_t { ESP_RST_POWERON = 1, ESP_RST_EXT = 2, ESP_RST_SW = 3 };
static esp_reset_reason_t resetReason = ESP_RST_POWERON;
static inline esp_reset_reason_t esp_reset_reason() { return resetReason; }
