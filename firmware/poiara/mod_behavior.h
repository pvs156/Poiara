#pragma once
// Behavior rules on the bot, and its link commands (beh.*, sim.*). Owner: stream G.
// This first version does nothing: the bot behaves exactly as it did before.

void setup_behavior() {}
void loop_behavior() {}
bool behavior_on_boot() { return false; }
bool behavior_on_button() { return false; }
bool behavior_quiet_now() { return false; }
void behavior_on_alert_start(const char*) {}
void behavior_on_alert_stop() {}

// Add a command with one row: {"beh.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand BEHAVIOR_COMMANDS[] = {
  {nullptr, nullptr}
};
