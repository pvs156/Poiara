#pragma once
#include "arduino_host.h"
enum { HTTP_GET, HTTP_POST };
struct WebServer {
  std::map<std::string, std::function<void()>> routes;
  std::map<std::string, std::string> args;
  explicit WebServer(int) {}
  void on(const char* path, int method, std::function<void()> fn) { routes[(method == HTTP_POST ? "POST " : "GET ") + std::string(path)] = fn; }
  String arg(const char* name) { return args.count(name) ? String(args[name]) : String(); }
  void sendHeader(const char* name, const char* value) { printf("%s: %s\n", name, value); }
  void send(int code) { printf("status %d\n", code); }
  void send(int code, const char*, const String& body) { printf("status %d\n%s\n", code, body.c_str()); }
  void begin() {}
  void handleClient() {}
};
