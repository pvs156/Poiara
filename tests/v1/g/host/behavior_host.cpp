// Host-side test of the rules on the bot: behavior_core.h (which rules fire) and the rules' part of settings_core.h.
// The rules always arrive the way they do on a bot, through the settings JSON.
//   fire <json> <weekday> <minute> <day> <-|startup|button|reminder> [<id> <day> <minute>]...
//                      one line per firing rule: "<id>: <action>, <action>"
//   week <json>        every minute of the week at which a timed rule fires: "<minute of the week> <id>"
//   roundtrip <json>   parses, writes, parses and writes again; prints the first JSON, and "changed" if the two differ
//   restart <json> <weekday> <minute> <day>
//                      fires, stores the stamps as bytes, reads them into a new state: "<fired> <fired after> <a minute later> <a week later>"
//   stamps <bytes...>  what loading these stored bytes gives: the number of stamps
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include "settings_core.h"

static std::string readFile(const char* path) {
  std::string out;
  FILE* f = fopen(path, "rb");
  if (!f) exit(2);
  int c;
  while ((c = fgetc(f)) != EOF) out += (char)c;
  fclose(f);
  return out;
}

static void print(const BehFiring& f) {
  printf("%s:", f.rule->id);
  const char* sep = " ";
  for (int i = 0; i < f.rule->actionCount; i++) {
    if (!(f.actions & (1 << i))) continue;
    const BehAction& a = f.rule->actions[i];
    static const char* const NAMES[] = {"message:", "happy", "chime", "alarm", "nod"};
    printf("%s%s%s", sep, NAMES[a.kind], a.kind == BEH_MESSAGE ? a.text : "");
    sep = ", ";
  }
  printf("\n");
}

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  const std::string cmd = argv[1];
  if (cmd == "stamps") {
    uint8_t bytes[256];
    size_t n = 0;
    for (int i = 2; i < argc && n < sizeof(bytes); i++) bytes[n++] = (uint8_t)atoi(argv[i]);
    BehStamps s;
    behStampsLoad(s, bytes, n);
    printf("%d\n", s.count);
    return 0;
  }
  const std::string json = readFile(argv[2]);
  Settings s;
  if (!settingsFromJson(json.c_str(), json.size(), &s)) return 3;
  static BehRules none;
  const BehRules& b = s.beh ? *s.beh : none;
  BehStamps stamps;
  behStampsLoad(stamps, nullptr, 0);
  BehFiring out[BEH_MAX_RULES];

  if (cmd == "fire" && argc >= 7) {
    BehMoment m = {atoi(argv[3]), atoi(argv[4]), (int32_t)atol(argv[5]), BEH_TICK};
    if (!strcmp(argv[6], "startup")) m.event = BEH_ON_STARTUP;
    if (!strcmp(argv[6], "button")) m.event = BEH_ON_BUTTON;
    if (!strcmp(argv[6], "reminder")) m.event = BEH_ON_REMINDER;
    for (int i = 7; i + 2 < argc; i += 3) behStamp(stamps, argv[i], (int32_t)atol(argv[i + 1]), atoi(argv[i + 2]));
    int n = behRulesFiring(b, m, stamps, out);
    for (int i = 0; i < n; i++) print(out[i]);
    return 0;
  }
  if (cmd == "week") {
    for (int m = 0; m < 7 * 1440; m++) {
      int n = behRulesFiring(b, {m / 1440, m % 1440, m / 1440, BEH_TICK}, stamps, out);
      for (int i = 0; i < n; i++) printf("%d %s\n", m, out[i].rule->id);
    }
    return 0;
  }
  if (cmd == "roundtrip") {
    static char a[SETTINGS_SIZE], c[SETTINGS_SIZE];
    if (!settingsToJson(s, a, sizeof(a))) return 4;
    Settings again;
    if (!settingsFromJson(a, strlen(a), &again) || !settingsToJson(again, c, sizeof(c))) return 4;
    printf("%s\n%s", a, strcmp(a, c) ? "changed\n" : "");
    if (!s.beh != !again.beh || (s.beh && memcmp(s.beh, again.beh, sizeof(BehRules)) != 0)) printf("rules changed\n");
    return 0;
  }
  if (cmd == "restart" && argc >= 6) {
    BehMoment m = {atoi(argv[3]), atoi(argv[4]), (int32_t)atol(argv[5]), BEH_TICK};
    int first = behRulesFiring(b, m, stamps, out);
    for (int i = 0; i < first; i++) behStamp(stamps, out[i].rule->id, m.day, m.minute);
    uint8_t stored[sizeof(BehStamps)];
    memcpy(stored, &stamps, sizeof(stored));
    BehStamps after;
    behStampsLoad(after, stored, sizeof(stored));
    int second = behRulesFiring(b, m, after, out);
    BehMoment later = m, week = m;
    later.minute += 60;
    week.day += 7;
    int hour = behRulesFiring(b, later, after, out), next = behRulesFiring(b, week, after, out);
    printf("%d %d %d %d\n", first, second, hour, next);
    return 0;
  }
  return 2;
}
