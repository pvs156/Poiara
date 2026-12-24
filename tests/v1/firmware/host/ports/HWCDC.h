#pragma once
// Just enough of the core's serial classes for mod_serial.h and mod_link.h: what comes in, what goes out, and how much
// room the USB side has.
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
struct Print {
  virtual size_t write(uint8_t c) { return write(&c, 1); }
  virtual size_t write(const uint8_t* b, size_t n) = 0;
  size_t println(const char* s) { return write((const uint8_t*)s, strlen(s)) + write((const uint8_t*)"\n", 1); }
  void printf(const char* fmt, ...) {
    char buf[300];
    va_list ap;
    va_start(ap, fmt);
    write((const uint8_t*)buf, vsnprintf(buf, sizeof(buf), fmt, ap));
    va_end(ap);
  }
};
struct Stream : Print {
  std::string in, out;
  size_t at = 0;
  int available() { return (int)(in.size() - at); }
  int read() { return in[at++]; }
  using Print::write;
  size_t write(const uint8_t* b, size_t n) override { return out.append((const char*)b, n), n; }
  void setRxBufferSize(size_t) {}
  void setTxBufferSize(size_t) {}
  void begin(unsigned long) {}
};
struct HardwareSerial : Stream {};
struct HWCDC : Stream {
  int room = 4096;
  void setTxTimeoutMs(uint32_t) {}
  int availableForWrite() { return room; }
};
static HardwareSerial Serial0;
