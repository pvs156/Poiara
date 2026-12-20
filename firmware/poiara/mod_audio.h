#pragma once
// Sound through the MAX98357A amplifier and the speaker: chimes, the alarm and spoken replies.
// 16 kHz, 16-bit, mono over I²S.
#include <ESP_I2S.h>
#include <SPIFFS.h>

I2SClass i2sOut;
static bool audioOn = false;
static const uint32_t AUDIO_RATE = 16000;

void setup_audio() {
  i2sOut.setPins(S.amp.bclk, S.amp.lrc, S.amp.din);
  if (!i2sOut.begin(I2S_MODE_STD, AUDIO_RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO)) {
    Serial.println("Speaker: I2S didn't start");
    return;
  }
  audioOn = true;
}

/** Where the PCM samples start in a WAV, or 0 if it isn't 16 kHz mono 16-bit PCM. */
static size_t wav_data(const uint8_t* d, size_t n, size_t* len) {
  if (n < 44 || memcmp(d, "RIFF", 4) != 0 || memcmp(d + 8, "WAVE", 4) != 0) return 0;
  size_t i = 12;
  bool fmtOk = false;
  while (i + 8 <= n) {
    uint32_t sz = d[i + 4] | (d[i + 5] << 8) | (d[i + 6] << 16) | ((uint32_t)d[i + 7] << 24);
    if (memcmp(d + i, "fmt ", 4) == 0 && i + 24 <= n) {
      uint16_t fmt = d[i + 8] | (d[i + 9] << 8), ch = d[i + 10] | (d[i + 11] << 8), bits = d[i + 22] | (d[i + 23] << 8);
      uint32_t rate = d[i + 12] | (d[i + 13] << 8) | (d[i + 14] << 16) | ((uint32_t)d[i + 15] << 24);
      fmtOk = fmt == 1 && ch == 1 && bits == 16 && rate == AUDIO_RATE;
    } else if (memcmp(d + i, "data", 4) == 0) {
      if (!fmtOk) return 0;
      *len = min((size_t)sz, n - (i + 8));
      return i + 8;
    }
    i += 8 + sz + (sz & 1);
  }
  return 0;
}

void play_wav(const uint8_t* d, size_t n) {
  if (!audioOn) return;
  size_t len = 0, at = wav_data(d, n, &len);
  if (at) i2sOut.write(d + at, len);
}

/** Plays a WAV stored in SPIFFS, a little at a time. */
void play_file(const char* path) {
  if (!audioOn) return;
  File f = SPIFFS.open(path, "r");
  if (!f) return;
  uint8_t head[256];
  size_t got = f.read(head, sizeof(head)), len = 0;
  size_t at = wav_data(head, got, &len);
  if (at) {
    f.seek(at);
    uint8_t buf[1024];
    while (len > 0) {
      size_t n = f.read(buf, min(len, sizeof(buf)));
      if (!n) break;
      i2sOut.write(buf, n);
      len -= n;
    }
  }
  f.close();
}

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
