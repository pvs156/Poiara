#pragma once
// Spoken reminders and rule messages: each text is fetched once from /api/tts, kept in SPIFFS (Install never writes it),
// and played from there when it is due. Without a stored file the bot plays the chime only.
#include <SPIFFS.h>
#include "emoji_core.h"

static bool speechOn = false;

void setup_speech() {
  speechOn = SPIFFS.begin(true);
  if (!speechOn) Serial.println("Speech: file storage didn't mount");
}

String speech_path(const char* text) {
  char p[24];
  snprintf(p, sizeof(p), "/t/%08lx.wav", (unsigned long)settings_crc32((const uint8_t*)text, strlen(text)));
  return String(p);
}

/** Whether a reminder or a rule still needs this clip (mod_behavior.h). */
bool speech_wanted(const char* path);

static bool speech_full() { return SPIFFS.usedBytes() >= SPIFFS.totalBytes() * 8 / 10; }

/** Room for a new clip: when storage is mostly full, clips of texts that are gone go. False when there is still none. */
static bool speech_make_room() {
  if (!speech_full()) return true;
  File dir = SPIFFS.open("/t");
  for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
    String name = String("/t/") + f.name();
    f.close();
    if (!speech_wanted(name.c_str())) SPIFFS.remove(name);
  }
  return !speech_full();
}

/** Fetches and stores one clip. 0: done with this text, or how long to leave the site alone before the next try. */
static uint32_t speech_fetch(const char* text) {
  String path = speech_path(text);
  uint8_t arts[EMOJI_SHOWN];
  char words[BEH_TEXT];
  emojiSplit(text, arts, words, sizeof(words));  // an emoji is shown, not said
  if (!words[0] || SPIFFS.exists(path) || !speech_make_room()) return 0;
  JsonDocument doc;
  doc["text"] = (const char*)words;
  char body[300];
  size_t n = serializeJson(doc, body, sizeof(body));
  uint8_t* out = nullptr;
  size_t len = 0;
  int status = 0;
  const bool answered = post_bot("/api/tts", "application/json", (const uint8_t*)body, n, nullptr, &out, &len, &status);
  if (answered && status == 200 && len > 44 && memcmp(out, "RIFF", 4) == 0) {
    File f = SPIFFS.open(path, "w");
    const bool whole = f && f.write(out, len) == len;
    if (f) f.close();
    if (!whole) SPIFFS.remove(path);
  }
  free(out);
  if (!answered) return 10 * 60000;
  // 400: it will never speak this text. Anything else (the day's limit, a fault) counts towards that limit: one an hour.
  return status == 200 || status == 400 ? 0 : 60 * 60000;
}

// Fetches wait for the main loop, so adding a reminder on the bot's page answers at once, and for the network: a
// reminder added while the router is away is still spoken later. There is room for every reminder and every rule.
static const int SPEECH_QUEUE = 20 + BEH_MAX_RULES * BEH_MAX_ACTIONS;
static char speechQueue[SPEECH_QUEUE][BEH_TEXT];
static uint8_t speechQueued = 0;
static uint32_t speechRest = 0, speechRestFrom = 0;

void speech_request(const char* text) {
  if (!speechOn || !*text || speechQueued >= SPEECH_QUEUE || SPIFFS.exists(speech_path(text))) return;
  for (int i = 0; i < speechQueued; i++)
    if (!strcmp(speechQueue[i], text)) return;
  copyStr(speechQueue[speechQueued++], text, sizeof(speechQueue[0]));
}

void loop_speech() {
  if (speechRest && millis() - speechRestFrom < speechRest) return;
  speechRest = 0;
  // A fetch holds the loop for a few seconds: not while an alarm may sound (its minute) or someone is speaking.
  if (!speechQueued || !net_ready() || g.listening || (g.alerting && millis() - g.alertSince < 60000)) return;
  char text[BEH_TEXT];
  strcpy(text, speechQueue[0]);
  for (int i = 1; i < speechQueued; i++) strcpy(speechQueue[i - 1], speechQueue[i]);
  speechQueued--;
  speechRest = speech_fetch(text);
  speechRestFrom = millis();
  if (speechRest) speech_request(text);  // behind the others
}

void speech_play(const char* text) {
  chime();
  if (!speechOn) return;
  String path = speech_path(text);
  if (SPIFFS.exists(path)) play_file(path.c_str());
}
