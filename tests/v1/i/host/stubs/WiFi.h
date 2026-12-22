#pragma once
#include "arduino_host.h"
enum { WIFI_STA };
struct FakeIp { String toString() const { return "192.168.1.20"; } };
struct FakeWiFi { void mode(int) {} FakeIp localIP() const { return {}; } };
static FakeWiFi WiFi;
