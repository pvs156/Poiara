#pragma once
#include <ESP32Servo.h>

Servo neck;
static bool nodOn = false;
static int nodSeq[4] = {90, 70, 110, 90};
static int nodStep = -1;
static uint32_t nodAt = 0, lastNod = 0;

void nod_once() {
  if (!nodOn) return;
  nodStep = 0;
  nodAt = 0;
  lastNod = millis();
}

/** "Hello": the head nods, or on a body without a neck (the Pod) the face smiles. */
void gesture() {
  if (nodOn) nod_once();
  else face_smile();
}

void setup_nod() {
  nodSeq[1] = constrain(S.nod.min, 0, 180);
  nodSeq[2] = constrain(S.nod.max, 0, 180);
  neck.setPeriodHertz(50);
  neck.attach(S.pins.servo, 500, 2400);
  neck.write(90);  // centred: attach the head and horn in this position
  nodOn = true;
  delay(400);
  nod_once();
}

void loop_nod() {
  if (!nodOn) return;
  // nod.every > 0: nod on its own every N seconds; 0 means only on events.
  if (S.nod.every > 0 && nodStep < 0 && millis() - lastNod > (uint32_t)S.nod.every * 1000) nod_once();
  if (nodStep < 0 || millis() < nodAt) return;
  neck.write(nodSeq[nodStep]);
  nodAt = millis() + 280;
  if (++nodStep >= 4) nodStep = -1;
}
