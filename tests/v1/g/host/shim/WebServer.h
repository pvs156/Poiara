#pragma once
// Just enough of Arduino's String and WebServer for mod_reminders.h on the host.
#include <cstdlib>
#include <functional>
#include <string>
#define F(s) s
struct String : std::string {
  String() {}
  String(const char* s) : std::string(s) {}
  String(const std::string& s) : std::string(s) {}
  String(int n) : std::string(std::to_string(n)) {}
  int toInt() const { return atoi(c_str()); }
  String substring(int a, int b) const { return String(substr(a, b - a)); }
};
inline String operator+(const char* a, const String& b) { return String(std::string(a) + static_cast<const std::string&>(b)); }
inline String operator+(const String& a, const char* b) { return String(static_cast<const std::string&>(a) + b); }
inline String operator+(const String& a, const String& b) { return String(static_cast<const std::string&>(a) + static_cast<const std::string&>(b)); }
enum { HTTP_GET, HTTP_POST };
struct WebServer {
  void on(const char*, int, std::function<void()>) {}
  String arg(const char*) { return ""; }
  void sendHeader(const char*, const char*) {}
  void send(int) {}
};
