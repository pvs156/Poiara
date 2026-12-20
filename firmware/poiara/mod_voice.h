#pragma once
// Voice commands: the recording goes to /api/voice with the bot's key; the reply says which of five things to do,
// what to say, and the speech for it. The bot does the thing itself: reminders live here, not on the server.
// The five: "remind", "time", "next_reminder", "cancel_last", "say_hi" (anything else is "unknown").

static void voice_play_canned(const char* url) {
  if (speechOn && SPIFFS.exists("/cant.wav")) {
    play_file("/cant.wav");
    return;
  }
  uint8_t* out = nullptr;
  size_t len = 0;
  int status = 0;
  if (get_bot(url, &out, &len, &status) && status == 200 && len > 44) {
    play_wav(out, len);
    if (speechOn) {
      File f = SPIFFS.open("/cant.wav", "w");
      if (f) {
        f.write(out, len);
        f.close();
      }
    }
  } else {
    chime();
  }
  free(out);
}

void voice_send(const uint8_t* wav, size_t n) {
  struct tm t;
  if (!net_ready()) {
    ui_status("Voice needs Wi-Fi and an install from Poiara.");
    return;
  }
  if (!time_now(&t)) {
    ui_status("Still setting the clock. Try again in a minute.");
    return;
  }
  char headers[200], next[64];
  int len = snprintf(headers, sizeof(headers), "X-Poiara-Time: %02d:%02d\n", t.tm_hour, t.tm_min);
  if (reminder_next(t.tm_hour * 60 + t.tm_min, t.tm_yday, next, sizeof(next)))
    snprintf(headers + len, sizeof(headers) - len, "X-Poiara-Next: %s\n", b64url(next).c_str());
  uint8_t* out = nullptr;
  size_t outLen = 0;
  int status = 0;
  if (!post_bot("/api/voice", "audio/wav", wav, n, headers, &out, &outLen, &status)) {
    free(out);
    ui_status("I couldn't reach Poiara. Check the Wi-Fi.");
    return;
  }
  JsonDocument filter;
  filter["intent"] = true, filter["args"] = true, filter["say"] = true, filter["audioUrl"] = true;
  JsonDocument doc;
  if (deserializeJson(doc, (const char*)out, outLen, DeserializationOption::Filter(filter))) {
    free(out);
    ui_status("Sorry, something went wrong.");
    return;
  }
  const char* intent = doc["intent"] | "unknown";
  const char* say = doc["say"] | "";
  if (*say) ui_status(say);
  if (strcmp(intent, "remind") == 0) {
    const char* time = doc["args"]["time"] | "";
    const char* text = doc["args"]["text"] | "";
    if (strlen(time) == 5 && *text) reminder_add(atoi(time), atoi(time + 3), text, false);
  } else if (strcmp(intent, "cancel_last") == 0) {
    reminder_cancel_last();
  } else if (strcmp(intent, "say_hi") == 0) {
    gesture();
  }
  // "time" and "next_reminder" are spoken only.
  char* audio = strstr((char*)out, "\"audio\":\"");
  if (audio) {
    audio += 9;
    char* end = strchr(audio, '"');
    size_t bytes = b64_decode_inplace(audio, end ? end - audio : strlen(audio));
    play_wav((const uint8_t*)audio, bytes);
  } else if (doc["audioUrl"].is<const char*>()) {
    voice_play_canned(doc["audioUrl"]);
  } else if (status != 200) {
    chime();
  }
  free(out);
}
