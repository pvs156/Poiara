#!/usr/bin/env bash
# Installs arduino-cli, the ESP32 core and the libraries Poiara firmware uses.
set -euo pipefail
if ! command -v arduino-cli >/dev/null; then
  if command -v brew >/dev/null; then brew install arduino-cli
  else curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | BINDIR="$HOME/.local/bin" sh; export PATH="$HOME/.local/bin:$PATH"; fi
fi
arduino-cli config init --overwrite >/dev/null
arduino-cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core update-index
arduino-cli core install esp32:esp32
arduino-cli lib install U8g2 ESP32Servo WiFiManager
echo "Toolchain ready: $(arduino-cli version)"
