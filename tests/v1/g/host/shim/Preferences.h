#pragma once
// The bot's non-volatile storage for the host test: one file, so a second run of the program is a restart.
#include <cstdio>
#include <cstring>
#include <string>
#include <map>
extern std::string nvsPath;
extern int nvsWrites;
class Preferences {
  std::string ns;
  static std::string file(const std::string& ns, const char* key) { return nvsPath + "." + ns + "." + key; }

 public:
  bool begin(const char* name, bool) {
    ns = name;
    return ns.size() <= 15;
  }
  void end() {}
  size_t getBytes(const char* key, void* out, size_t cap) {
    FILE* f = nvsPath.empty() ? nullptr : fopen(file(ns, key).c_str(), "rb");
    if (!f) return 0;
    size_t n = fread(out, 1, cap, f);
    fclose(f);
    return n;
  }
  unsigned char getUChar(const char* key, unsigned char other) {
    unsigned char v;
    return getBytes(key, &v, 1) == 1 ? v : other;
  }
  void putUChar(const char* key, unsigned char v) { putBytes(key, &v, 1); }
  size_t putBytes(const char* key, const void* in, size_t n) {
    nvsWrites++;
    FILE* f = nvsPath.empty() ? nullptr : fopen(file(ns, key).c_str(), "wb");
    if (!f) return 0;
    fwrite(in, 1, n, f);
    fclose(f);
    return n;
  }
};
