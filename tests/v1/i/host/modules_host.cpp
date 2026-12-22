// Host-side test of the modules around ident_core.h, the real files: mod_ident.h, mod_wifi.h, mod_web.h, and mod_nod.h,
// whose angles settings.set changes. Hardware and network calls are the stubs in ./stubs, which print what they get.
// Usage:
//   modules_host set <features json> <nods 0|1> <request line>   → the reply, "time zone <tz>" when the clock was set again, and the nod angles
//   modules_host wifi <12 hex> <portal 0|1> <joins 0|1> <screen width>  → the setup network, every screen message, the mDNS name
//   modules_host page <12 hex> [post key=value...]               → the robot's own page, or what its settings form does
#include "arduino_host.h"
#include "settings_core.h"
#include "link_core.h"
#include "hooks.h"
#include "screen.h"
#define POIARA_VERSION "abc1234"

Settings S;
static int saves = 0;
bool save_settings() { return ++saves, true; }
void ui_status(const char* s) { printf("screen %s\n", s); }
void apply_time_zone() { printf("time zone %s\n", S.tz); }
void face_smile() {}
static String esc(const char* s) { return String(s); }
static String reminders_html() { return "<h2>Reminders</h2>"; }

#include "mod_nod.h"
#include "mod_wifi.h"
#include "WebServer.h"
static void reminders_routes(WebServer&) {}
#include "mod_web.h"
#include "mod_ident.h"

struct HostScreen : Screen {
  int width = 240;
  int w() override { return width; }
  int h() override { return 64; }
  bool color() override { return true; }
  void clear() override {}
  void fillRoundRect(int, int, int, int, int, uint16_t) override {}
  void fillRect(int, int, int, int, uint16_t) override {}
  void fillCircle(int, int, int, uint16_t) override {}
  void text(int, int, const char*, uint8_t) override {}
  int textWidth(const char*, uint8_t) override { return 0; }
  void flush() override {}
} hostScreen;

static void setup_mac(const char* hex) {
  ESP.mac = 0;
  for (int i = 0; i < 6; i++) ESP.mac |= (uint64_t)strtoul(std::string(hex + 2 * i, 2).c_str(), nullptr, 16) << (8 * i);
  setup_ident();
}
static void setup_settings(const std::string& features) {
  const std::string json = "{\"features\":" + features + ",\"pins\":{\"sda\":-1,\"scl\":-1,\"buzzer\":-1,\"button\":-1,\"servo\":6},\"tz\":\"EST5EDT,M3.2.0,M11.1.0\","
                           "\"name\":\"Clocky\",\"nod\":{\"min\":70,\"max\":110,\"every\":0},\"blink\":5}";
  settingsFromJson(json.c_str(), json.size(), &S);
}

int main(int argc, char** argv) {
  const std::string mode = argc > 1 ? argv[1] : "";
  if (mode == "set" && argc == 5) {
    setup_settings(argv[2]);
    if (argv[3][0] == '1') setup_nod();
    LinkRequest req;
    if (!linkParse(argv[4], &req)) return 3;
    static char out[LINK_MAX_REPLY + 2];
    const LinkCommand* const tables[] = {IDENT_COMMANDS, nullptr};
    linkDispatch(tables, req, out, sizeof(out));
    printf("%s\nnod %d %d %d %d\nsaves %d\n", out, nodSeq[0], nodSeq[1], nodSeq[2], nodSeq[3], saves);
    return 0;
  }
  if (mode == "wifi" && argc == 6) {
    setup_mac(argv[2]);
    wm.portal = argv[3][0] == '1';
    wm.joins = argv[4][0] == '1';
    hostScreen.width = atoi(argv[5]);
    if (hostScreen.width) screen = &hostScreen;
    setup_wifi();
    printf("wifi %d\n", wifiUp ? 1 : 0);
    return 0;
  }
  if (mode == "page" && argc >= 3) {
    setup_mac(argv[2]);
    setup_settings("[\"clock\",\"reminders\"]");
    setup_web();
    if (argc == 3) {
      server.routes["GET /"]();
      return 0;
    }
    for (int i = 4; i < argc; i++) {
      const std::string kv = argv[i];
      const size_t eq = kv.find('=');
      server.args[kv.substr(0, eq)] = kv.substr(eq + 1);
    }
    server.routes["POST /settings"]();
    printf("now %s|%s|%d|%d-%d/%d saves %d\n", S.name, S.tz, S.blink, S.nod.min, S.nod.max, S.nod.every, saves);
    return 0;
  }
  return 2;
}
