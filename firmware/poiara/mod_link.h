#pragma once
// The device link's Serial glue and its two core commands, hello and ping. The protocol is in link_core.h.
// It dispatches over four tables: its own, then the ones in mod_behavior.h, mod_check.h and mod_ident.h.
// A module adds a command by adding a row to its own table. Nobody edits this file.

static void link_hello(JsonVariantConst, LinkReply& r) {
  uint64_t m = ESP.getEfuseMac();
  char mac[13];
  snprintf(mac, sizeof(mac), "%02X%02X%02X%02X%02X%02X", (uint8_t)m, (uint8_t)(m >> 8), (uint8_t)(m >> 16), (uint8_t)(m >> 24), (uint8_t)(m >> 32), (uint8_t)(m >> 40));
  r.out["proto"] = LINK_PROTO;
  r.out["fw"] = POIARA_VERSION;
  r.out["chip"] = "ESP32-S3";
  r.out["mac"] = String(mac);
  r.out["settingsFormat"] = 1;
  r.out["unset"] = S.unset;
  if (S.body[0]) r.out["body"] = String(S.body);
  JsonArray features = r.out["features"].to<JsonArray>();
  for (int i = 0; i < F_COUNT; i++)
    if (S.features[i]) features.add(FEATURE_NAMES[i]);
}

static void link_ping(JsonVariantConst, LinkReply& r) {
  r.out["uptimeMs"] = millis();
}

static const LinkCommand CORE_COMMANDS[] = {{"hello", link_hello}, {"ping", link_ping}, {nullptr, nullptr}};
static const LinkCommand* const LINK_TABLES[] = {CORE_COMMANDS, BEHAVIOR_COMMANDS, CHECK_COMMANDS, IDENT_COMMANDS, nullptr};

// One line in the making for each way in: two computers, or two tabs, never mix their letters.
static LinkLine linkLines[LINK_PORT_COUNT];
static char linkOut[LINK_MAX_REPLY + 2];
/** False when two modules claim one command name: every request is then refused, so the mistake shows at once. */
static bool linkTablesOk = false;

static void link_send(Print& to, size_t n) {
  if (!n) return;
  linkOut[n] = '\n';  // in one piece, so nothing can come in between
  to.write((const uint8_t*)linkOut, n + 1);
}

void setup_link() {
  for (LinkLine& line : linkLines) linkLineReset(line);
  const char* bad = nullptr;
  linkTablesOk = linkCheckTables(LINK_TABLES, &bad);
  if (!linkTablesOk) Serial.printf("link: the command name \"%s\" is used twice or is not a valid name\n", bad ? bad : "?");
}

// Reads what has arrived, a bounded amount per pass so the rest of the loop keeps its pace.
static void loop_link_port(Stream& port, LinkLine& linkLine) {
  for (int budget = 256; budget > 0 && port.available() > 0; budget--) {
    if (!linkFeed(linkLine, (char)port.read())) continue;
    LinkRequest req;
    if (linkParse(linkLine.buf, &req)) {
      if (!linkTablesOk && !req.error) {
        req.error = "bad-request";
        snprintf(req.errorText, sizeof(req.errorText), "this firmware's command tables are broken");
      }
      link_send(port, linkDispatch(LINK_TABLES, req, linkOut, sizeof(linkOut)));
    }
    linkLineReset(linkLine);
  }
}

// The answer goes back the way the question came.
void loop_link() {
  for (int i = 0; i < LINK_PORT_COUNT; i++) loop_link_port(*LINK_PORTS[i], linkLines[i]);
}

void link_event(const char* name, JsonObjectConst data) {
  link_send(Serial, linkFormatEvent(name, data, linkOut, sizeof(linkOut)));
}
