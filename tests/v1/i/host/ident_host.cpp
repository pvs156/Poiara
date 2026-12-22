// Host-side test of the robot's identity and its settings commands (firmware/poiara/ident_core.h), through the real
// link dispatcher. The robot under test: a nodding clock with a device key.
// Usage:
//   ident_host suffix <12 hex>              → the suffix, the host name and the setup network, for that MAC
//   ident_host run [fail|unset] <line>...   → the reply to each request line, then "saves <n>" and the settings as stored
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include "settings_core.h"
#include "link_core.h"
#include "ident_core.h"

static Settings S;
static int saves = 0;
static bool failing = false;
static bool save() {
  if (failing) return false;
  saves++;
  return true;
}

static void h_get(JsonVariantConst, LinkReply& r) { identGet(S, r); }
static void h_set(JsonVariantConst args, LinkReply& r) { identSet(S, args, r, save); }
static const LinkCommand TABLE[] = {{"settings.get", h_get}, {"settings.set", h_set}, {nullptr, nullptr}};
static const LinkCommand* const TABLES[] = {TABLE, nullptr};

int main(int argc, char** argv) {
  std::string mode = argc > 1 ? argv[1] : "";
  if (mode == "suffix" && argc > 2) {
    // the way ESP.getEfuseMac() holds it: the first byte of the MAC is the lowest
    uint64_t mac = 0;
    for (int i = 0; i < 6; i++) mac |= (uint64_t)strtoul(std::string(argv[2] + 2 * i, 2).c_str(), nullptr, 16) << (8 * i);
    char suffix[5], host[IDENT_HOST_SIZE], ap[IDENT_AP_SIZE];
    identSuffix(mac, suffix);
    identHost(suffix, host, sizeof(host));
    identSetupNetwork(suffix, ap, sizeof(ap));
    printf("%s %s %s\n", suffix, host, ap);
    return 0;
  }
  if (mode != "run") return 2;
  const char* json =
      "{\"features\":[\"clock\",\"nod\"],\"pins\":{\"sda\":-1,\"scl\":-1,\"buzzer\":-1,\"button\":-1,\"servo\":6},\"tz\":\"EST5EDT,M3.2.0,M11.1.0\","
      "\"name\":\"Clocky\",\"nod\":{\"min\":70,\"max\":110,\"every\":0},\"blink\":5,\"body\":\"rounded-cube\",\"server\":\"https://poiara.example\",\"device\":\"SECRET-DEVICE-KEY\"}";
  settingsFromJson(json, strlen(json), &S);
  int i = 2;
  if (i < argc && !strcmp(argv[i], "fail")) failing = true, i++;
  if (i < argc && !strcmp(argv[i], "unset")) S.unset = true, i++;
  static char out[LINK_MAX_REPLY + 2];
  for (; i < argc; i++) {
    LinkRequest req;
    if (!linkParse(argv[i], &req)) continue;
    linkDispatch(TABLES, req, out, sizeof(out));
    printf("%s\n", out);
  }
  static char stored[SETTINGS_SIZE];
  settingsToJson(S, stored, sizeof(stored));
  printf("saves %d\n%s\n", saves, stored);
  return 0;
}
