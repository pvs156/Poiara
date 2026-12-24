#pragma once
// Pure WAV header logic, with no Arduino types, so it also builds on the host (tests/firmware/host/wav_host.cpp).
#include <stddef.h>
#include <stdint.h>
#include <string.h>

static const uint32_t AUDIO_RATE = 16000;
/**
 * The loudest a clip may get, of what the amplifier can do. At full volume the amplifier alone can draw some 350 mA;
 * at half, a quarter of that, which leaves a voice bot room to stay within the 500 mA of a USB port while its radio
 * sends. Worked out from datasheets, not measured.
 */
static const int VOLUME_PERCENT = 50;

/** Turns 16-bit samples (low byte first) down to VOLUME_PERCENT, in place. A last odd byte is left alone. */
static void wav_quieter(uint8_t* pcm, size_t bytes) {
  for (size_t i = 0; i + 1 < bytes; i += 2) {
    const int v = (int16_t)(pcm[i] | (pcm[i + 1] << 8)) * VOLUME_PERCENT / 100;
    pcm[i] = (uint8_t)(v & 0xFF);
    pcm[i + 1] = (uint8_t)((v >> 8) & 0xFF);
  }
}

/** How much of a stored WAV play_file reads to find the data chunk (room for LIST and other chunks). */
static const size_t WAV_HEAD_BYTES = 1024;

/**
 * Where the PCM samples start in a WAV, or 0 if it isn't 16 kHz mono 16-bit PCM.
 * Sets *len to the data size the header declares; with clampToBuffer it is limited to the bytes in d
 * (for a WAV held whole in memory). For a file, pass false and limit it to the file's size yourself.
 */
static size_t wav_data(const uint8_t* d, size_t n, size_t* len, bool clampToBuffer) {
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
      size_t avail = n - (i + 8);
      *len = (clampToBuffer && sz > avail) ? avail : (size_t)sz;
      return i + 8;
    }
    if (sz > n) return 0;  // a skipped chunk can't be longer than what we hold
    i += 8 + (size_t)sz + (sz & 1);
  }
  return 0;
}

/**
 * For a WAV file: head = its first bytes (got of them, up to WAV_HEAD_BYTES), fileSize = its real size.
 * Returns how many bytes to play, with *at = where they start in the file; 0 if it isn't playable.
 */
static size_t wav_file_play_length(const uint8_t* head, size_t got, size_t fileSize, size_t* at) {
  size_t len = 0;
  *at = wav_data(head, got, &len, false);
  if (!*at || *at >= fileSize) return 0;
  size_t room = fileSize - *at;
  return len < room ? len : room;
}
