#pragma once
// The bot talks on both of the board's USB ways in: the USB-serial chip behind UART0, and the ESP32-S3's own USB. Some
// boards have a USB port for each, others lead both to one port, where a computer then lists two. Whichever is used,
// the log and the device link work.
#include <HWCDC.h>
#undef Serial  // the core's name for UART0 alone

class BotSerial : public Print {
 public:
  HWCDC usb;
  void setRxBufferSize(size_t n) { Serial0.setRxBufferSize(n), usb.setRxBufferSize(n); }
  void setTxBufferSize(size_t n) { Serial0.setTxBufferSize(n), usb.setTxBufferSize(n); }
  void begin(unsigned long baud) {
    Serial0.begin(baud);
    usb.setTxTimeoutMs(10);  // no computer there: never wait for one
    usb.begin(baud);
  }
  size_t write(uint8_t c) override { return write(&c, 1); }
  /** To both. A computer that is plugged in but not reading fills the USB side: a line that has no room there is dropped. */
  size_t write(const uint8_t* b, size_t n) override {
    if (usb.availableForWrite() >= (int)n) usb.write(b, n);
    return Serial0.write(b, n);
  }
  using Print::write;
};
static BotSerial botSerial;
#define Serial botSerial

/** Where a request can come from, and its answer goes. */
static Stream* const LINK_PORTS[] = {&Serial0, &botSerial.usb};
static const int LINK_PORT_COUNT = 2;
