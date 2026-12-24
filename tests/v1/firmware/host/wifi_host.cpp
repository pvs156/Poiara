// Host-side test of wifi_core.h: when the bot joins Wi-Fi, opens its own setup network, and what its screen says.
// Usage: wifi_host <saved 0|1> <asked 0|1> <start ms> <step>...
//   +<seconds>         that much time passes, looked at every 100 ms
//   on | off           the bot is on a network / is not
//   why:password|gone|other   the running attempt failed
//   answers:password|gone|other   from now on every attempt fails that way after 4 seconds
//   phone:0|1          a phone is on the setup network
//   try                someone typed a network and its password on the setup page
//   look               prints what the screen shows, and its one-line note
//   starts:<n>,<n>...  wifiAskedBy(): the power-ups counted so far → whether setup opens
// Prints "<seconds since the start> <what the bot did>" as it happens.
#include <cstdio>
#include <cstdlib>
#include <string>
#include "wifi_core.h"

int main(int argc, char** argv) {
  if (argc < 4) return 2;
  WifiCore w;
  uint32_t ms = (uint32_t)strtoul(argv[3], nullptr, 10);
  const uint32_t start = ms;
  WifiNow now = {ms, false, WIFI_WHY_NONE, false};
  WifiWhy answers = WIFI_WHY_NONE;
  auto why = [](const std::string& s) { return s == "password" ? WIFI_WHY_PASSWORD : s == "gone" ? WIFI_WHY_NOT_FOUND : WIFI_WHY_OTHER; };
  wifiStart(w, argv[1][0] == '1', argv[2][0] == '1', ms);
  auto pass = [&]() {
    now.ms = ms;
    if (answers != WIFI_WHY_NONE && w.joining && ms - w.startedAt >= 4000) now.why = answers;
    const uint16_t did = wifiStep(w, now);
    now.why = WIFI_WHY_NONE;
    static const char* const NAMES[] = {"leave", "save", "up", "down", "open", "close", "join-saved", "join-new"};
    std::string out;
    for (int i = 0; i < 8; i++)
      if (did & (1 << i)) out += std::string(" ") + NAMES[i];
    if (!out.empty()) printf("%.1f%s\n", (uint32_t)(ms - start) / 1000.0, out.c_str());
  };
  pass();
  for (int i = 4; i < argc; i++) {
    const std::string s = argv[i];
    if (s[0] == '+') {
      for (long n = atof(s.c_str() + 1) * 10; n > 0; n--) ms += 100, pass();
    } else if (s == "on" || s == "off") {
      now.connected = s == "on";
      pass();
    } else if (s.rfind("why:", 0) == 0) {
      now.why = why(s.substr(4));
      pass();
    } else if (s.rfind("answers:", 0) == 0) {
      answers = why(s.substr(8));
    } else if (s.rfind("phone:", 0) == 0) {
      now.phone = s[6] == '1';
      pass();
    } else if (s == "try") {
      printf("%s\n", wifiTry(w, ms) ? "accepted" : "refused");
      pass();
    } else if (s == "look") {
      char full[120];
      wifiScreen(w, "Poiara-Setup-E4F5", "HomeNet", ms, full, sizeof(full));
      printf("[%s] [%s]%s\n", full, wifiNote(w, ms), wifiHoldsScreen(w) ? " first" : "");
    } else if (s.rfind("starts:", 0) == 0) {
      printf("%s\n", wifiAskedBy(atoi(s.c_str() + 7)) ? "setup" : "no");
    } else {
      return 2;
    }
  }
  return 0;
}
