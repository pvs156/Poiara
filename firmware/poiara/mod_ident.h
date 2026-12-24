#pragma once
// Which robot this is, and its link commands. Owner: stream I. The logic is in ident_core.h.
#include "ident_core.h"
#include "minute_core.h"

static char identTail[5] = "";

void setup_ident() { identSuffix(ESP.getEfuseMac(), identTail); }
const char* ident_suffix() { return identTail; }

/** Name and blink are read as they are used; these two were copied when the robot started. */
void settings_changed() {
  minuteMoves++;  // another time zone moves the clock: nothing was missed
  if (S.has(F_CLOCK) || S.has(F_VOICE)) apply_time_zone();
  if (nodOn) nod_angles();
}

static void ident_get(JsonVariantConst, LinkReply& r) { identGet(S, r); }

static void ident_set(JsonVariantConst args, LinkReply& r) {
  identSet(S, args, r, save_settings);
  if (!r.errCode) settings_changed();
}

// Add a command with one row: {"ident.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand IDENT_COMMANDS[] = {
  {"settings.get", ident_get},
  {"settings.set", ident_set},
  {nullptr, nullptr}
};
