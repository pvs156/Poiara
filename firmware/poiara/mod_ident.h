#pragma once
// Which bot this is, and its link commands (ident.*, settings.*). Owner: stream I.
// This first version does nothing: the bot behaves exactly as it did before.

void setup_ident() {}
const char* ident_suffix() { return ""; }

// Add a command with one row: {"ident.name", handler}. The table ends with {nullptr, nullptr}.
static const LinkCommand IDENT_COMMANDS[] = {
  {nullptr, nullptr}
};
