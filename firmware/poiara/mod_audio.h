#pragma once
// Sound through the MAX98357A amplifier and the speaker: chimes, the alarm and spoken replies.
// 16 kHz, 16-bit, mono over I²S.
#include <ESP_I2S.h>
#include <SPIFFS.h>
#include "wav_core.h"

I2SClass i2sOut;
static bool audioOn = false;

void setup_audio() {
  i2sOut.setPins(S.amp.bclk, S.amp.lrc, S.amp.din);
  if (!i2sOut.begin(I2S_MODE_STD, AUDIO_RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO)) {
    Serial.println("Speaker: I2S didn't start");
    return;
  }
  audioOn = true;
}

void play_wav(const uint8_t* d, size_t n) {
  if (!audioOn) return;
  size_t len = 0, at = wav_data(d, n, &len, true);
  if (!at) return;
  static uint8_t buf[1024];
  for (size_t done = 0; done < len;) {
    const size_t n = min(len - done, sizeof(buf));
    memcpy(buf, d + at + done, n);
    wav_quieter(buf, n);
    i2sOut.write(buf, n);
    done += n;
  }
}

/** Plays a WAV stored in SPIFFS, a little at a time. */
void play_file(const char* path) {
  if (!audioOn) return;
  File f = SPIFFS.open(path, "r");
  if (!f) return;
  uint8_t head[WAV_HEAD_BYTES];
  size_t got = f.read(head, sizeof(head)), at = 0;
  size_t len = wav_file_play_length(head, got, f.size(), &at);
  if (len) {
    f.seek(at);
    uint8_t buf[1024];
    while (len > 0) {
      size_t n = f.read(buf, min(len, sizeof(buf)));
      if (!n) break;
      wav_quieter(buf, n);
      i2sOut.write(buf, n);
      len -= n;
    }
  }
  f.close();
}

/** Chimes and the alarm: under a fifth of full scale, so well below VOLUME_PERCENT as they are. */
void tone_ms(int hz, int ms) {
  if (!audioOn) return;
  static int16_t buf[256];
  const int total = AUDIO_RATE * ms / 1000;
  const int half = max(1, (int)(AUDIO_RATE / (2 * max(hz, 1))));
  for (int done = 0; done < total;) {
    int n = min(256, total - done);
    for (int i = 0; i < n; i++) buf[i] = ((done + i) / half) % 2 ? 6000 : -6000;
    i2sOut.write((const uint8_t*)buf, n * 2);
    done += n;
  }
}

void chime() {
  tone_ms(880, 90);
  tone_ms(1320, 140);
}
