#pragma once
// The bot's file storage, in memory: names, sizes, and how full it is.
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <map>
#include <string>
using String = std::string;
static std::map<std::string, size_t> files;
static size_t storageTotal = 1000000;
struct File {
  std::string path;
  bool ok = false, dir = false;
  std::map<std::string, size_t> seen;
  explicit operator bool() const { return ok; }
  size_t write(const uint8_t*, size_t n) { return files[path] += n, n; }
  void close() {}
  const char* name() const { return path.c_str() + (path.rfind("/t/", 0) == 0 ? 3 : 0); }
  File openNextFile() {
    if (seen.empty()) return {};
    File f;
    f.path = seen.begin()->first, f.ok = true;
    seen.erase(seen.begin());
    return f;
  }
};
struct {
  bool begin(bool) { return true; }
  size_t totalBytes() { return storageTotal; }
  size_t usedBytes() {
    size_t n = 0;
    for (auto& f : files) n += f.second;
    return n;
  }
  bool exists(const std::string& p) { return files.count(p) > 0; }
  void remove(const std::string& p) { files.erase(p); }
  File open(const std::string& p, const char* mode = "r") {
    File f;
    f.path = p, f.ok = true;
    if (*mode == 'w') files[p] = 0;
    else f.seen = files;
    return f;
  }
} SPIFFS;
