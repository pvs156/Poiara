#pragma once
#include "arduino_host.h"
/** `portal`: it has no saved Wi-Fi, so it opens its setup network. `joins`: it ends up on a network. */
struct WiFiManager {
  bool portal = false, joins = true;
  void (*onPortal)(WiFiManager*) = nullptr;
  void setConfigPortalTimeout(int seconds) { printf("portal timeout %d\n", seconds); }
  void setAPCallback(void (*fn)(WiFiManager*)) { onPortal = fn; }
  bool autoConnect(const char* network) {
    if (portal) {
      printf("network %s\n", network);
      onPortal(this);
    }
    return joins;
  }
};
