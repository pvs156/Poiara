#pragma once
#include <ESP32Servo.h>

Servo neck;
static bool nodOn = false;
static int nodSeq[4] = {90, 70, 110, 90};
static int nodStep = -1;
static uint32_t nodAt = 0, nodWait = 0, lastNod = 0;

void nod_once() {
  if (!nodOn) return;
  nodStep = 0;
  nodWait = 0;  // the first step at once
  lastNod = millis();
}

/** The angles as they are set now: from the settings, never past the range the body was checked for. */
void nod_angles() {
  clamp_nod(S.nod);
  nodSeq[1] = S.nod.min;
  nodSeq[2] = S.nod.max;
}

/** "Hello": the head nods, or on a body without a neck (the Pod) the face smiles. */
void gesture() {
  if (nodOn) nod_once();
  else face_smile();
}

void setup_nod() {
  nod_angles();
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
  if (nodStep < 0 || millis() - nodAt < nodWait) return;
  neck.write(nodSeq[nodStep]);
  nodAt = millis();
  nodWait = 280;
  if (++nodStep >= 4) nodStep = -1;
}
