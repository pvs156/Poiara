#pragma once

static bool buttonOn = false;

void setup_button() {
  pinMode(S.pins.button, INPUT_PULLUP);
  buttonOn = true;
}

void on_button() {
  if (g.alerting) { alert_stop(); return; }
  beep(40, 2000);
  nod_once();
}

void loop_button() {
  if (!buttonOn) return;
  static bool last = HIGH;
  static uint32_t changed = 0;
  bool now = digitalRead(S.pins.button);
  if (now != last && millis() - changed > 30) {
    changed = millis();
    last = now;
    if (now == LOW) on_button();
  }
}
