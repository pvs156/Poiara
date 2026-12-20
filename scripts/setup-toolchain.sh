#!/usr/bin/env bash
# Installs arduino-cli, the ESP32 core and the libraries Poiara firmware uses.
set -euo pipefail
if ! command -v arduino-cli >/dev/null; then
  if command -v brew >/dev/null; then brew install arduino-cli
  else
    # The installer refuses a missing BINDIR (fresh CI machines don't have ~/.local/bin).
    mkdir -p "$HOME/.local/bin"
    curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | BINDIR="$HOME/.local/bin" sh
    export PATH="$HOME/.local/bin:$PATH"
  fi
fi
arduino-cli config init --overwrite >/dev/null
arduino-cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core update-index
# Pinned so every build of the universal firmware is the same.
arduino-cli core install esp32:esp32@4.0.0
arduino-cli lib install U8g2@2.36.19 ESP32Servo@6.0.0 WiFiManager@2.0.17 ArduinoJson@7.4.3 LovyanGFX@1.3.1
echo "Toolchain ready: $(arduino-cli version)"
