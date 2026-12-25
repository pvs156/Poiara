// Host-side test of the modules around ident_core.h, the real files: mod_ident.h, mod_wifi.h, mod_web.h, and mod_nod.h,
// whose angles settings.set changes. Hardware and network calls are the stubs in ./stubs, which print what they get.
// Usage:
//   modules_host set <features json> <nods 0|1> <request line>   → the reply, "time zone <tz>" when the clock was set again, and the nod angles
//   modules_host wifi <12 hex> <screen width> <nvs file> <step>...    → what the radio, the screen and the setup page do:
//       old:<name>/<password>   the radio still holds a login from older firmware (before the start)
//       reset                   this start came from the installer, not from power (before the start)
//       start                   setup_wifi()
//       +<seconds>              that much time in loop passes
//       on:<address> | off      the bot is on a network / is not
//       fail:<reason>           joining failed, with the radio's reason code
//       phone:<n>               phones on the setup network
//       near:<a>,<b>...         networks in reach
//       get:<path>, home:<path> a page is asked for, on the setup network or from the home network
//       save:<key=value&...>    the setup form
//       look                    the full-screen message, the note, and wifiUp
//   modules_host tz <rule>                                 → whether the page takes that time zone code
//   modules_host page <12 hex> [ask <GET|POST> <path> [header:<name>=<value>|key=value]...]   → the robot's own page, or what a request does
#include "arduino_host.h"
#include "settings_core.h"
#include "link_core.h"
#include "hooks.h"
#include <ctime>
#include "screen.h"
#define POIARA_VERSION "abc1234"

Settings S;
static int saves = 0;
bool save_settings() { return ++saves, true; }
void ui_status(const char* s) { printf("screen %s\n", s); }
void ui_address(const char* s) { printf("address %s\n", s); }
void wifi_went_online() { printf("online\n"); }
std::string nvsPath;
int nvsWrites = 0;
void apply_time_zone() { printf("time zone %s\n", S.tz); }
void face_smile() {}
static String reminders_html() { return "<h2>Reminders</h2>"; }

#include "mod_nod.h"
#include "mod_wifi.h"
#include "WebServer.h"
static void reminders_routes(WebServer&, bool (*)()) {}
static bool getLocalTime(struct tm* t, int) { return *t = {}, t->tm_hour = 9, t->tm_min = 5, true; }
static void ui_test_picture() { printf("test picture\n"); }
static void tft_look() { printf("look %d\n", S.look); }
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
  void fillTriangle(int, int, int, int, int, int, uint16_t) override {}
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
                           "\"display\":\"ips-2.4-ili9341\",\"name\":\"Clocky\",\"nod\":{\"min\":70,\"max\":110,\"every\":0},\"blink\":5}";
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
  if (mode == "wifi" && argc >= 6) {
    setup_mac(argv[2]);
    hostScreen.width = atoi(argv[3]);
    if (hostScreen.width) screen = &hostScreen;
    nvsPath = argv[4];
    for (int i = 5; i < argc; i++) {
      const std::string s = argv[i], rest = s.substr(s.find(':') + 1);
      static std::string oldSsid, oldPass;
      if (s.rfind("old:", 0) == 0) {
        oldSsid = rest.substr(0, rest.find('/')), oldPass = rest.substr(rest.find('/') + 1);
        radioSsid = oldSsid.c_str(), radioPass = oldPass.c_str();
      } else if (s == "reset") {
        resetReason = ESP_RST_SW;
      } else if (s == "start") {
        setup_wifi();
      } else if (s[0] == '+') {
        for (long n = atof(s.c_str() + 1) * 10; n > 0; n--) hostMs += 100, loop_wifi();
      } else if (s.rfind("on:", 0) == 0 || s == "off") {
        WiFi.address = s == "off" ? "" : rest;
        hostMs += 100, loop_wifi();
      } else if (s.rfind("fail:", 0) == 0) {
        WiFi.lose(atoi(rest.c_str()));
        hostMs += 100, loop_wifi();
      } else if (s.rfind("phone:", 0) == 0) {
        WiFi.phones = atoi(rest.c_str());
        hostMs += 100, loop_wifi();
      } else if (s.rfind("near:", 0) == 0) {
        WiFi.nearby.clear();
        for (size_t at = 0; at <= rest.size();) {
          size_t end = rest.find(',', at);
          if (end == std::string::npos) end = rest.size();
          WiFi.nearby.push_back(rest.substr(at, end - at));
          at = end + 1;
        }
      } else if (s.rfind("get:", 0) == 0 || s.rfind("home:", 0) == 0) {
        setupServer.at = s[0] == 'g' ? "192.168.4.1" : WiFi.address;
        setupServer.ask("GET " + rest);
      } else if (s.rfind("save:", 0) == 0) {
        setupServer.args.clear();
        for (size_t at = 0; at < rest.size();) {
          size_t end = rest.find('&', at);
          if (end == std::string::npos) end = rest.size();
          const std::string kv = rest.substr(at, end - at);
          setupServer.args[kv.substr(0, kv.find('='))] = kv.substr(kv.find('=') + 1);
          at = end + 1;
        }
        setupServer.ask("POST /save");
        hostMs += 100, loop_wifi();
      } else if (s == "look") {
        printf("[%s] [%s] wifi %d\n", wifi_screen(), wifi_note(), wifiUp ? 1 : 0);
      } else {
        return 2;
      }
    }
    return 0;
  }
  if (mode == "tz" && argc == 3) return puts(tzRuleOk(argv[2]) ? "yes" : "no"), 0;
  if (mode == "page" && argc >= 3) {
    setup_mac(argv[2]);
    setup_settings("[\"clock\",\"reminders\"]");
    identHost(ident_suffix(), ownHost, sizeof(ownHost));
    setup_web();
    wifiUp = true;
    WiFi.address = "192.168.1.20";
    loop_web();
    server.headers["Host"] = "poiara-e4f5.local";
    if (argc == 3) {
      server.ask("GET /");
      return 0;
    }
    for (int i = 6; i < argc; i++) {
      std::string kv = argv[i];
      auto& to = kv.rfind("header:", 0) == 0 ? server.headers : server.args;
      if (&to == &server.headers) kv = kv.substr(7);
      const size_t eq = kv.find('=');
      to[kv.substr(0, eq)] = kv.substr(eq + 1);
    }
    if (S.has(F_NOD)) setup_nod();
    server.ask(std::string(argv[4]) + " " + argv[5]);
    printf("now %s|%s|%d|%d-%d/%d saves %d\n", S.name, S.tz, S.blink, S.nod.min, S.nod.max, S.nod.every, saves);
    if (S.has(F_NOD)) printf("nods %d-%d\n", nodSeq[1], nodSeq[2]);
    return 0;
  }
  return 2;
}
