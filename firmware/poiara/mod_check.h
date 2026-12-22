#pragma once
// The bot's own checks, and its link commands (check.*). Owner: stream H.
// This first version does nothing: the bot behaves exactly as it did before.

void setup_check() {}
void loop_check() {}
void check_note_button() {}

// Add a command with one row: {"check.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand CHECK_COMMANDS[] = {
  {nullptr, nullptr}
};
