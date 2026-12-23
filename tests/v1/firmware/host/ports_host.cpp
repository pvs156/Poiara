// Host-side test of mod_serial.h and mod_link.h: the bot's log and its link on both USB ways in.
// Usage: ports_host <step>...   then prints "uart:" and "usb:" with all that went out of each, line ends as "|".
//   uart:<text> | usb:<text>   arrives there ("|" is a line end)
//   log:<text>                 a line of the bot's log
//   event                      the bot sends an event
//   full                       the USB side has no room: a computer that does not read
//   loop                       one pass
#include "HWCDC.h"
#include "settings_core.h"
#include "link_core.h"
#include "hooks.h"
#include "mod_serial.h"
using String = std::string;
#define POIARA_VERSION "abc1234"
Settings S;
static uint32_t millis() { return 61000; }
static struct { uint64_t getEfuseMac() { return 0xF5E4D3C2B1A0ull; } } ESP;
static const LinkCommand BEHAVIOR_COMMANDS[] = {{nullptr, nullptr}}, CHECK_COMMANDS[] = {{nullptr, nullptr}}, IDENT_COMMANDS[] = {{nullptr, nullptr}};
#include "mod_link.h"

static std::string lines(std::string s, char from, char to) {
  for (char& c : s)
    if (c == from) c = to;
  return s;
}

int main(int argc, char** argv) {
  setDefaults(S);
  Serial.begin(115200);
  setup_link();
  for (int i = 1; i < argc; i++) {
    const std::string s = argv[i], rest = lines(s.substr(s.find(':') + 1), '|', '\n');
    if (s.rfind("uart:", 0) == 0) Serial0.in += rest;
    else if (s.rfind("usb:", 0) == 0) Serial.usb.in += rest;
    else if (s.rfind("log:", 0) == 0) Serial.println(rest.c_str());
    else if (s == "event") link_event("beh.fire", JsonObjectConst());
    else if (s == "full") Serial.usb.room = 0;
    else if (s == "loop") loop_link();
    else return 2;
  }
  printf("uart:%s\nusb:%s\n", lines(Serial0.out, '\n', '|').c_str(), lines(Serial.usb.out, '\n', '|').c_str());
  return 0;
}
