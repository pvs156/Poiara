#pragma once
// One button, two jobs: a press shorter than 0.4 s dismisses a reminder or greets;
// holding it for 0.4 s or longer talks (with voice commands on).

static bool buttonOn = false;
static const uint32_t HOLD_MS = 400;

void setup_button() {
  pinMode(S.pins.button, INPUT_PULLUP);
  buttonOn = true;
}

void on_button() {
  check_note_button();
  if (g.alerting) { alert_stop(); return; }
  if (behavior_on_button()) return;
  beep(40, 2000);
  gesture();
}

void loop_button() {
  if (!buttonOn) return;
  static bool last = HIGH, talking = false;
  static uint32_t changed = 0, downAt = 0;
  bool now = digitalRead(S.pins.button);
  if (now != last && millis() - changed > 30) {
    changed = millis();
    last = now;
    if (now == LOW) {
      downAt = millis();
      talking = false;
    } else if (talking) {
      talking = false;
      talk_stop();
    } else {
      on_button();
    }
  }
  if (last == LOW && !talking && S.has(F_VOICE) && millis() - downAt >= HOLD_MS) {
    talking = true;
    talk_start();
  }
}
