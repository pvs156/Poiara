#pragma once

static bool buzzerOn = false;

void buzzer_off() {
  if (buzzerOn) ledcWriteTone(S.pins.buzzer, 0);
}

void beep(int ms, int hz = 2200) {
  if (audioOn) {  // the speaker replaces the buzzer when it's fitted
    if (S.has(F_ALARM_SOUND)) tone_ms(hz, ms);
    return;
  }
  if (!buzzerOn) return;
  ledcWriteTone(S.pins.buzzer, hz);
  delay(ms);
  ledcWriteTone(S.pins.buzzer, 0);
}

void setup_buzzer() {
  ledcAttach(S.pins.buzzer, 2000, 8);
  buzzerOn = true;
  buzzer_off();
  beep(60, 1800);
  beep(60, 2600);
}

// While a reminder is showing: beep-beep every second for up to a minute.
void loop_buzzer() {
  if (!g.alerting) return;
  uint32_t t = millis() - g.alertSince;
  if (audioOn && S.has(F_ALARM_SOUND)) {
    static uint32_t lastRing = 0;
    if (t <= 60000 && millis() - lastRing >= 1000) {
      lastRing = millis();
      tone_ms(2400, 120);
      delay(100);
      tone_ms(2400, 120);
    }
    return;
  }
  if (!buzzerOn) return;
  if (t > 60000) { buzzer_off(); return; }
  uint32_t phase = t % 1000;
  ledcWriteTone(S.pins.buzzer, (phase < 120 || (phase > 220 && phase < 340)) ? 2400 : 0);
}
