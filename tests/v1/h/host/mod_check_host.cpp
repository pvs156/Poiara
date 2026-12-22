// Host-side test of the module itself (firmware/poiara/mod_check.h) with the little of the sketch it uses: its own
// command row, its own counter behind the hook mod_button.h calls, and what it reads from Wi-Fi and the clock.
// Usage: mod_check_host online|offline <presses>   → the reply line to "@poi 7 check.run"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <string>
#include "hooks.h"
#include "link_core.h"

static bool online = false;
enum { WL_DISCONNECTED = 6, WL_CONNECTED = 3 };
struct FakeAddress { std::string toString() const { return "192.168.1.20"; } };
struct FakeWiFi {
  int status() const { return online ? WL_CONNECTED : WL_DISCONNECTED; }
  FakeAddress localIP() const { return {}; }
} WiFi;
static unsigned long millis() { return 61000; }
static bool time_now(struct tm* t) {
  if (!online) return false;
  *t = {};
  t->tm_year = 126; t->tm_mon = 11; t->tm_mday = 21; t->tm_hour = 14; t->tm_min = 5; t->tm_sec = 9;
  return true;
}

#include "mod_check.h"

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  online = !strcmp(argv[1], "online");
  setup_check();
  for (int i = atoi(argv[2]); i > 0; i--) check_note_button();
  loop_check();
  static const LinkCommand* const TABLES[] = {CHECK_COMMANDS, nullptr};
  const char* bad = nullptr;
  if (!linkCheckTables(TABLES, &bad)) return 4;
  LinkRequest req;
  if (!linkParse("@poi 7 check.run", &req)) return 3;
  static char out[LINK_MAX_REPLY + 2];
  linkDispatch(TABLES, req, out, sizeof(out));
  puts(out);
  return 0;
}
