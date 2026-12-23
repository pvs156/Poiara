#pragma once
// Push-to-talk: while the button is held, record 16 kHz mono 16-bit audio from the INMP441 into PSRAM (8 s at most),
// then send it. Recordings never touch flash and are freed as soon as they're sent.
#include <ESP_I2S.h>

void voice_send(const uint8_t* wav, size_t n);
void talk_stop();

I2SClass i2sIn;
static bool micOn = false, recording = false;
static const uint32_t MIC_RATE = 16000;
static const uint32_t MAX_TALK_MS = 8000;
static const size_t WAV_HEADER = 44, MAX_PCM = 8 * 16000 * 2;
static uint8_t* talkBuf = nullptr;
static size_t talkLen = 0;
static uint32_t talkStarted = 0;

void setup_mic() {
  if (S.mic.lr >= 0) {  // L/R goes to a pin: held low before the clock starts, it means "left", as GND does
    pinMode(S.mic.lr, OUTPUT);
    digitalWrite(S.mic.lr, LOW);
  }
  i2sIn.setPins(S.mic.sck, S.mic.ws, -1, S.mic.sd);
  // The INMP441 sends 24-bit samples in 32-bit slots, left channel (L/R low).
  if (!i2sIn.begin(I2S_MODE_STD, MIC_RATE, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)) {
    Serial.println("Microphone: I2S didn't start");
    return;
  }
  micOn = true;
}

static void put32(uint8_t* p, uint32_t v) { p[0] = v, p[1] = v >> 8, p[2] = v >> 16, p[3] = v >> 24; }

static void wav_header(uint8_t* h, uint32_t pcm) {
  memcpy(h, "RIFF", 4), put32(h + 4, 36 + pcm), memcpy(h + 8, "WAVEfmt ", 8), put32(h + 16, 16);
  h[20] = 1, h[21] = 0, h[22] = 1, h[23] = 0;  // PCM, mono
  put32(h + 24, MIC_RATE), put32(h + 28, MIC_RATE * 2);
  h[32] = 2, h[33] = 0, h[34] = 16, h[35] = 0;  // block align 2, 16 bits
  memcpy(h + 36, "data", 4), put32(h + 40, pcm);
}

void talk_start() {
  if (!micOn || recording) return;
  if (!net_ready()) {
    ui_status("Voice needs Wi-Fi and an install from Poiara.");
    return;
  }
  talkBuf = (uint8_t*)ps_malloc(WAV_HEADER + MAX_PCM);
  if (!talkBuf) return;
  talkLen = 0;
  talkStarted = millis();
  ui_status("Listening...");
  recording = true;
  g.listening = true;
}

/** Pulls what the microphone has into the buffer; call often while recording. */
void loop_mic() {
  if (!recording) return;
  int32_t raw[256];
  int16_t* pcm = (int16_t*)(talkBuf + WAV_HEADER);
  // Drain everything the I2S buffer holds, so a slow pass of the loop doesn't drop audio.
  do {
    size_t got = i2sIn.readBytes((char*)raw, sizeof(raw)) / 4;
    for (size_t i = 0; i < got && talkLen + 2 <= MAX_PCM; i++) {
      int32_t v = raw[i] >> 14;  // 24-bit sample in the top bits, with some gain
      pcm[talkLen / 2] = (int16_t)constrain(v, -32768, 32767);
      talkLen += 2;
    }
  } while (talkLen + 2 <= MAX_PCM && i2sIn.available() >= (int)sizeof(raw));
  if (talkLen + 2 > MAX_PCM || millis() - talkStarted >= MAX_TALK_MS) talk_stop();
}

void talk_stop() {
  if (!recording) return;
  recording = false;
  g.listening = false;
  if (talkLen >= MIC_RATE / 2) {  // shorter than half a second: a slip, not a question
    wav_header(talkBuf, talkLen);
    ui_status("Thinking...");
    voice_send(talkBuf, WAV_HEADER + talkLen);
  }
  free(talkBuf);
  talkBuf = nullptr;
  talkLen = 0;
}
