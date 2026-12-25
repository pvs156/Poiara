#pragma once

static bool buzzerOn = false;
// The buzzer of the parts list (TDK PS1240) is loudest at 4 kHz. The speaker keeps its lower tone.
static const int BUZZER_ALARM_HZ = 4000;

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

// Makes no sound itself: the two start-up beeps are in poiara.ino (boot_beeps), where a startup rule can replace them.
void setup_buzzer() {
  ledcAttach(S.pins.buzzer, 2000, 8);
  buzzerOn = true;
  buzzer_off();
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
  ledcWriteTone(S.pins.buzzer, (phase < 120 || (phase > 220 && phase < 340)) ? BUZZER_ALARM_HZ : 0);
}

// One loop pass of the alert sound. `quiet` is true while an alert is showing in quiet hours: the alert is then
// silent, and a tone that was already sounding when quiet hours began is switched off instead of left on.
void loop_alert_sound(bool quiet) {
  if (quiet) { buzzer_off(); return; }
  loop_buzzer();
}
