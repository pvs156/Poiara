#pragma once
#include "WiFi.h"
enum { HTTP_GET, HTTP_POST };
/** `at`: the address the request came in on. `headers`: what the browser sent. */
struct WebServer {
  struct Client { FakeIp at; FakeIp localIP() const { return at; } };
  std::map<std::string, std::function<void()>> routes;
  std::map<std::string, std::string> args, headers;
  std::function<void()> missing;
  std::string at = "192.168.4.1";
  bool open = false;
  explicit WebServer(int) {}
  void on(const char* path, int method, std::function<void()> fn) { routes[(method == HTTP_POST ? "POST " : "GET ") + std::string(path)] = fn; }
  void onNotFound(std::function<void()> fn) { missing = fn; }
  String arg(const char* name) { return args.count(name) ? String(args[name]) : String(); }
  bool hasArg(const char* name) { return args.count(name) > 0; }
  void collectHeaders(const char**, size_t) {}
  String header(const char* name) { return headers.count(name) ? String(headers[name]) : String(); }
  String hostHeader() { return header("Host"); }
  Client client() { return {{at}}; }
  void sendHeader(const String& name, const String& value) { printf("%s: %s\n", name.c_str(), value.c_str()); }
  void send(int code) { printf("status %d\n", code); }
  void send(int code, const char*, const String& body) { printf("status %d\n%s\n", code, body.c_str()); }
  void begin() { open = true; }
  void stop() { open = false; }
  void handleClient() {}
  /** A request, as the browser would make it. False: no such page. */
  bool ask(const std::string& what) {
    if (!open) return printf("no answer\n"), false;
    if (routes.count(what)) routes[what]();
    else if (missing) missing();
    else return printf("status 404\n"), false;
    return true;
  }
};
