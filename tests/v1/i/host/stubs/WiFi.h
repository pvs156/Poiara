#pragma once
// The radio: it prints what it is told, and is on a network when `address` is set. WiFi.lose(reason) is its report that joining failed.
#include "arduino_host.h"
enum { WIFI_STA, WIFI_AP_STA, WL_DISCONNECTED = 6, WL_CONNECTED = 3, WIFI_SCAN_RUNNING = -1, WIFI_REASON_ASSOC_LEAVE = 8 };
enum arduino_event_id_t { ARDUINO_EVENT_WIFI_STA_DISCONNECTED = 5 };
struct arduino_event_info_t { struct { uint8_t reason; } wifi_sta_disconnected; };
struct FakeIp {
  std::string s;
  String toString() const { return s; }
  bool operator!=(const FakeIp& o) const { return s != o.s; }
};
struct FakeWiFi {
  std::string address;
  int phones = 0;
  std::vector<std::string> nearby;
  void (*failed)(arduino_event_id_t, arduino_event_info_t) = nullptr;
  struct { FakeWiFi* radio; bool hasIP() const { return !radio->address.empty(); } } STA{this};
  void persistent(bool on) { printf("radio keeps logins %d\n", on); }
  void mode(int m) { if (m == WIFI_AP_STA) printf("setup radio on\n"); }
  void setAutoReconnect(bool) {}
  void onEvent(void (*fn)(arduino_event_id_t, arduino_event_info_t), arduino_event_id_t) { failed = fn; }
  void lose(int reason) { failed(ARDUINO_EVENT_WIFI_STA_DISCONNECTED, {{(uint8_t)reason}}); }
  bool softAP(const char* name, const char* pass, int, int, int phones) { return printf("network %s %s, %d phones\n", name, pass ? pass : "open", phones) > 0; }
  bool softAPdisconnect(bool) { return printf("setup radio off\n") > 0; }
  int softAPgetStationNum() { return phones; }
  FakeIp softAPIP() const { return {"192.168.4.1"}; }
  FakeIp localIP() const { return {address.empty() ? "0.0.0.0" : address}; }
  int status() const { return address.empty() ? WL_DISCONNECTED : WL_CONNECTED; }
  void begin(const char* ssid, const char* pass) { printf("join %s %s\n", ssid, pass ? pass : "open"); }
  bool disconnect() { return printf("leave\n") > 0; }
  void scanDelete() {}
  int scanNetworks(bool) { return printf("scan\n"), WIFI_SCAN_RUNNING; }
  int scanComplete() { return nearby.empty() ? WIFI_SCAN_RUNNING : (int)nearby.size(); }
  String SSID(int i) { return nearby[i]; }
};
static FakeWiFi WiFi;
