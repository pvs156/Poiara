// Host-side test of the bot's own checks (firmware/poiara/check_core.h), through the real dispatcher in link_core.h.
// Usage: check_host online|offline|worst <presses>   → the reply line to "@poi 7 check.run"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include "link_core.h"
#include "check_core.h"

static CheckCounter counter;
static std::string mode;

static void check_run(JsonVariantConst, LinkReply& r) {
  // On the handler's own stack, as in mod_check.h: the reply is written after this returns, so it must hold copies.
  CheckFacts f = {};
  if (mode != "offline") {
    f.wifi = true;
    snprintf(f.ip, sizeof(f.ip), "%s", mode == "worst" ? "255.255.255.255" : "192.168.1.20");
    f.clockSynced = true;
    snprintf(f.time, sizeof(f.time), "2026-12-21 14:05:09");
  }
  f.buttonPresses = mode == "worst" ? 4294967295u : counter.presses;
  f.uptimeMs = mode == "worst" ? 4294967295u : 61000;
  checkReply(f, r.out);
  memset((void*)&f, 'x', sizeof(f));
}

static const LinkCommand CHECK[] = {{"check.run", check_run}, {nullptr, nullptr}};
static const LinkCommand* const TABLES[] = {CHECK, nullptr};

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  mode = argv[1];
  checkReset(counter);
  for (int i = atoi(argv[2]); i > 0; i--) checkNotePress(counter);
  LinkRequest req;
  if (!linkParse("@poi 7 check.run", &req)) return 3;
  static char out[LINK_MAX_REPLY + 2];
  linkDispatch(TABLES, req, out, sizeof(out));
  puts(out);
  return 0;
}
