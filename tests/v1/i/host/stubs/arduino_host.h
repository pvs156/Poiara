#pragma once
// The little of Arduino that mod_ident.h, mod_wifi.h, mod_web.h and mod_nod.h use, for the host test. Every call that
// would reach the hardware or the network is printed instead, one line each.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <map>
#include <string>
#include <vector>

struct String {
  std::string s;
  String() {}
  String(const char* c) : s(c) {}
  String(const std::string& c) : s(c) {}
  explicit String(int n) : s(std::to_string(n)) {}
  size_t length() const { return s.size(); }
  void reserve(size_t n) { s.reserve(n); }
  const char* c_str() const { return s.c_str(); }
  int toInt() const { return atoi(s.c_str()); }
  String& operator+=(const String& o) { s += o.s; return *this; }
  bool operator==(const char* o) const { return s == o; }
  bool operator==(const String& o) const { return s == o.s; }
  String substring(int a, int b) const { return s.substr(a, b - a); }
  int indexOf(char c) const { const size_t at = s.find(c); return at == std::string::npos ? -1 : (int)at; }
  String& operator+=(char c) { s += c; return *this; }
};
static inline String operator+(const String& a, const String& b) { return String(a.s + b.s); }
#define F(text) text
#define constrain(v, lo, hi) ((v) < (lo) ? (lo) : (v) > (hi) ? (hi) : (v))
static inline size_t host_strlcpy(char* dst, const char* src, size_t cap) { snprintf(dst, cap, "%s", src); return strlen(src); }
#undef strlcpy
#define strlcpy host_strlcpy

static uint32_t hostMs = 0;
static inline uint32_t millis() { return hostMs; }
static inline void delay(int) {}
static struct { void println(const char* s) { printf("log %s\n", s); } } Serial;
struct FakeEsp { uint64_t mac = 0; uint64_t getEfuseMac() const { return mac; } };
static FakeEsp ESP;
