#pragma once
// Spoken reminders: fetched once from /api/tts when the reminder is added, kept in SPIFFS (Install never writes it),
// played offline when the reminder fires. Without a cached file the reminder plays the chime only.
#include <SPIFFS.h>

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

/** Room for a new clip: when storage is mostly full, the old clips go. */
static void speech_make_room() {
  if (SPIFFS.usedBytes() < SPIFFS.totalBytes() * 8 / 10) return;
  File dir = SPIFFS.open("/t");
  for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
    String name = String("/t/") + f.name();
    f.close();
    SPIFFS.remove(name);
  }
}

void speech_fetch(const char* text) {
  if (!speechOn || !net_ready() || !*text) return;
  String path = speech_path(text);
  if (SPIFFS.exists(path)) return;
  JsonDocument doc;
  doc["text"] = text;
  char body[300];
  size_t n = serializeJson(doc, body, sizeof(body));
  uint8_t* out = nullptr;
  size_t len = 0;
  int status = 0;
  if (post_bot("/api/tts", "application/json", (const uint8_t*)body, n, nullptr, &out, &len, &status) && status == 200 && len > 44 && memcmp(out, "RIFF", 4) == 0) {
    speech_make_room();
    File f = SPIFFS.open(path, "w");
    if (f) {
      f.write(out, len);
      f.close();
    }
  }
  free(out);
}

// Fetches wait for the main loop, so adding a reminder on the bot's page answers at once, and for the network: a
// reminder added while the router is away is still spoken later. There is room for every reminder.
static char speechQueue[20][48];
static uint8_t speechQueued = 0;

void speech_request(const char* text) {
  if (!speechOn || speechQueued >= 20 || SPIFFS.exists(speech_path(text))) return;
  for (int i = 0; i < speechQueued; i++)
    if (!strcmp(speechQueue[i], text)) return;
  copyStr(speechQueue[speechQueued++], text, sizeof(speechQueue[0]));
}

void loop_speech() {
  // A fetch holds the loop for a few seconds: not while an alarm sounds or someone is speaking.
  if (!speechQueued || !net_ready() || g.alerting || g.listening) return;
  char text[48];
  strcpy(text, speechQueue[0]);
  for (int i = 1; i < speechQueued; i++) strcpy(speechQueue[i - 1], speechQueue[i]);
  speechQueued--;
  speech_fetch(text);
}

void speech_play(const char* text) {
  chime();
  if (!speechOn) return;
  String path = speech_path(text);
  if (SPIFFS.exists(path)) play_file(path.c_str());
}
