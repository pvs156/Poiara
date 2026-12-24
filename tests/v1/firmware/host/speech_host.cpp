// Host-side test of mod_speech.h: what is fetched, when, and how often. Usage: speech_host <step>...
//   ask:<text>     a reminder or a rule wants this spoken
//   keep:<text>    a text the bot still has (storage must not lose its clip)
//   old:<bytes>    a clip of a text nobody has any more takes this much room
//   room:<bytes>   how big the storage is (1,000,000 otherwise)
//   status:<n>     what the site answers from now on (0: it cannot be reached)
//   wait:<ms>      one loop pass after that long
//   alert:<ms>     an alert has been showing that long / alert:off
//   play:<text>    it is spoken now
// Prints "fetch <text>" and "file"/"chime" as they happen, one line per step.
#include <cstdlib>
#include <set>
#include "SPIFFS.h"
#include "settings_core.h"
#include <ArduinoJson.h>

static uint32_t now_ms = 4294900000u;  // the counter starts again soon after
static uint32_t millis() { return now_ms; }
struct { void println(const char*) {} } Serial;
struct { bool alerting = false; uint32_t alertSince = 0; bool listening = false; } g;
static int status_ = 200;
static bool net_ready() { return true; }
static void chime() { printf(" chime"); }
static void play_file(const char*) { printf(" file"); }
static bool post_bot(const char*, const char*, const uint8_t* body, size_t n, const char*, uint8_t** out, size_t* len, int* status) {
  JsonDocument d;
  deserializeJson(d, (const char*)body, n);
  printf(" fetch %s", d["text"].as<const char*>());
  *status = status_;
  if (!status_) return false;
  *len = 100000;
  *out = (uint8_t*)calloc(1, *len);
  memcpy(*out, "RIFF", 4);
  return true;
}
#include "mod_speech.h"
static std::set<std::string> kept;
bool speech_wanted(const char* path) { return kept.count(path) > 0; }

int main(int argc, char** argv) {
  setup_speech();
  for (int i = 1; i < argc; i++) {
    const std::string s = argv[i], rest = s.substr(s.find(':') + 1);
    printf("%s |", s.substr(0, 40).c_str());
    if (s.rfind("ask:", 0) == 0) kept.insert(speech_path(rest.c_str())), speech_request(rest.c_str());
    else if (s.rfind("keep:", 0) == 0) kept.insert(speech_path(rest.c_str())), files[speech_path(rest.c_str())] = 100000;
    else if (s.rfind("old:", 0) == 0) files["/t/old.wav"] = atol(rest.c_str());
    else if (s.rfind("room:", 0) == 0) storageTotal = atol(rest.c_str());
    else if (s.rfind("status:", 0) == 0) status_ = atoi(rest.c_str());
    else if (s.rfind("wait:", 0) == 0) now_ms += atol(rest.c_str()), loop_speech();
    else if (s == "alert:off") g.alerting = false;
    else if (s.rfind("alert:", 0) == 0) g.alerting = true, g.alertSince = now_ms - atol(rest.c_str());
    else if (s.rfind("play:", 0) == 0) speech_play(rest.c_str());
    else return 2;
    printf("\n");
  }
  return 0;
}
