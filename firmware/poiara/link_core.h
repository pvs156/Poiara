#pragma once
// The device link, protocol poi/1: a request/response conversation with the browser over the USB serial port.
// Plain C++ and ArduinoJson only (no Arduino.h), so the host test compiles it: tests/v1/foundation/host/link_host.cpp.
// The browser side is src/flash/deviceLink.ts; keep the two in step.
//
//   request   @poi <id> <cmd> [<json object>]
//   reply     @poi <id> ok <json object>
//             @poi <id> err <code> <text>
//   event     @evt <name> <json object>
//
// <id> is 1 to 9999, chosen by the browser and echoed. <cmd> and <name> are [a-z][a-z0-9.]{0,23}. Lines end with \n.
// Any other line is log text. One request at a time. A handler returns within 50 ms and never waits on the network.
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <ArduinoJson.h>

static const int LINK_PROTO = 1;
/** The most bytes in a request line and in a reply line, not counting the newline. */
static const size_t LINK_MAX_REQUEST = 512;
static const size_t LINK_MAX_REPLY = 4608;
static const size_t LINK_NAME_MAX = 24;

/** What a handler fills in: its answer in `out`, or an error with linkFail(). */
struct LinkReply {
  JsonObject out;
  const char* errCode;
  char errText[96];
};
typedef void (*LinkHandler)(JsonVariantConst args, LinkReply& reply);
/** One command. A table of them ends with {nullptr, nullptr}. */
struct LinkCommand {
  const char* name;
  LinkHandler fn;
};

/** A parsed request line. `error` is nullptr, or the dispatcher's code for a line that is a request but a broken one. */
struct LinkRequest {
  int id;
  char cmd[LINK_NAME_MAX + 1];
  JsonDocument args;
  const char* error;
  char errorText[64];
};

/** Makes the reply an error: `@poi <id> err <code> <text>`. Anything already put in `out` is dropped. */
static inline void linkFail(LinkReply& reply, const char* code, const char* text) {
  reply.errCode = code;
  snprintf(reply.errText, sizeof(reply.errText), "%s", text ? text : "");
}

/** [a-z][a-z0-9.]{0,23}, over the first `len` bytes. */
static inline bool linkNameOk(const char* s, size_t len) {
  if (len < 1 || len > LINK_NAME_MAX || s[0] < 'a' || s[0] > 'z') return false;
  for (size_t i = 1; i < len; i++) {
    char c = s[i];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.')) return false;
  }
  return true;
}

static inline bool linkBad(LinkRequest* out, const char* code, const char* text) {
  out->error = code;
  snprintf(out->errorText, sizeof(out->errorText), "%s", text);
  return true;
}

/**
 * Reads one line. False: it is not a request (log text, an event, anything else) and must be ignored.
 * True: it is a request. `out->error` is then nullptr, or "bad-request" / "too-long" with `out->id` set when the
 * line had a usable one (0 otherwise).
 */
static inline bool linkParse(const char* line, LinkRequest* out) {
  out->id = 0;
  out->cmd[0] = 0;
  out->error = nullptr;
  out->errorText[0] = 0;
  out->args.clear();
  if (strncmp(line, "@poi", 4) != 0 || (line[4] != ' ' && line[4] != 0 && line[4] != '\r')) return false;
  size_t len = strlen(line);
  while (len && (line[len - 1] == '\r' || line[len - 1] == '\n')) len--;
  const char* p = line + 4;
  const char* end = line + len;
  if (p >= end || *p != ' ') return linkBad(out, "bad-request", "a request is: @poi <id> <cmd> [<json object>]");
  p++;
  int id = 0, digits = 0;
  while (p < end && *p >= '0' && *p <= '9' && digits < 5) {
    id = id * 10 + (*p - '0');
    p++;
    digits++;
  }
  if (digits < 1 || digits > 4 || id < 1 || (p < end && *p != ' ')) return linkBad(out, "bad-request", "the id must be 1 to 9999");
  out->id = id;
  if (len > LINK_MAX_REQUEST) return linkBad(out, "too-long", "a request line is at most 512 bytes");
  if (p >= end) return linkBad(out, "bad-request", "the command is missing");
  p++;
  const char* name = p;
  while (p < end && *p != ' ') p++;
  size_t n = (size_t)(p - name);
  if (!linkNameOk(name, n)) return linkBad(out, "bad-request", "that is not a command name");
  memcpy(out->cmd, name, n);
  out->cmd[n] = 0;
  if (p >= end) return true;
  p++;
  if (deserializeJson(out->args, p, (size_t)(end - p)) || !out->args.is<JsonObject>()) {
    out->args.clear();
    return linkBad(out, "bad-request", "the arguments must be one JSON object");
  }
  return true;
}

static inline size_t linkWriteError(int id, const char* code, const char* text, char* out, size_t cap) {
  int n = snprintf(out, cap, "@poi %d err %s %s", id, code, text ? text : "");
  if (n < 0) return 0;
  if ((size_t)n >= cap) n = (int)cap - 1;
  for (int i = 0; i < n; i++)
    if (out[i] == '\n' || out[i] == '\r') out[i] = ' ';
  return (size_t)n;
}

/**
 * Checks the tables once at start-up: every name follows the naming rule and is used once across all tables.
 * False, with *bad set to the offending name, otherwise. `tables` is a nullptr-ended list of tables.
 */
static inline bool linkCheckTables(const LinkCommand* const* tables, const char** bad) {
  for (size_t t = 0; tables[t]; t++)
    for (const LinkCommand* c = tables[t]; c->name; c++) {
      bool ok = linkNameOk(c->name, strlen(c->name)) && c->fn;
      for (size_t t2 = 0; ok && tables[t2]; t2++)
        for (const LinkCommand* d = tables[t2]; ok && d->name; d++)
          if (d != c && strcmp(d->name, c->name) == 0) ok = false;
      if (!ok) {
        if (bad) *bad = c->name;
        return false;
      }
    }
  return true;
}

/**
 * Answers one request: writes the reply line (no newline, NUL-terminated) into `out` and returns its length.
 * Dispatcher codes: "unknown-command", "bad-request", "too-long" (the request, or a reply over 4608 bytes) and
 * "busy" (a request arrived while one was being handled). Handlers add their own with linkFail().
 */
static inline size_t linkDispatch(const LinkCommand* const* tables, const LinkRequest& req, char* out, size_t cap) {
  static bool running = false;
  if (cap < 32) return 0;
  if (req.error) return linkWriteError(req.id, req.error, req.errorText, out, cap);
  if (running) return linkWriteError(req.id, "busy", "one request at a time", out, cap);
  LinkHandler fn = nullptr;
  for (size_t t = 0; !fn && tables[t]; t++)
    for (const LinkCommand* c = tables[t]; c->name; c++)
      if (strcmp(c->name, req.cmd) == 0) {
        fn = c->fn;
        break;
      }
  if (!fn) return linkWriteError(req.id, "unknown-command", req.cmd, out, cap);
  JsonDocument doc;
  LinkReply reply;
  reply.out = doc.to<JsonObject>();
  reply.errCode = nullptr;
  reply.errText[0] = 0;
  running = true;
  fn(req.args.as<JsonVariantConst>(), reply);
  running = false;
  if (reply.errCode) return linkWriteError(req.id, reply.errCode, reply.errText, out, cap);
  int head = snprintf(out, cap, "@poi %d ok ", req.id);
  size_t body = measureJson(doc);
  size_t limit = cap - 1 < LINK_MAX_REPLY ? cap - 1 : LINK_MAX_REPLY;
  if (head < 0 || doc.overflowed() || (size_t)head + body > limit) return linkWriteError(req.id, "too-long", "the reply is over 4608 bytes", out, cap);
  serializeJson(doc, out + head, cap - (size_t)head);
  return (size_t)head + body;
}

/** Writes `@evt <name> <json>` (no newline) into `out` and returns its length, or 0 if the name is bad or it does not fit. */
static inline size_t linkFormatEvent(const char* name, JsonObjectConst data, char* out, size_t cap) {
  if (!name || !linkNameOk(name, strlen(name))) return 0;
  int head = snprintf(out, cap, "@evt %s ", name);
  size_t body = data.isNull() ? 2 : measureJson(data);
  size_t limit = cap - 1 < LINK_MAX_REPLY ? cap - 1 : LINK_MAX_REPLY;
  if (head < 0 || (size_t)head + body > limit) return 0;
  if (data.isNull()) memcpy(out + head, "{}", 3);
  else serializeJson(data, out + head, cap - (size_t)head);
  return (size_t)head + body;
}

/** Collects the bytes of one line. One byte longer than a request may be, so linkParse can tell "too long". */
struct LinkLine {
  char buf[LINK_MAX_REQUEST + 2];
  size_t len;
};

static inline void linkLineReset(LinkLine& l) {
  l.len = 0;
  l.buf[0] = 0;
}

/**
 * Takes one byte. True when a whole line is ready in l.buf (NUL-terminated, without its line end): use it, then call
 * linkLineReset. Bytes past the limit are dropped until the line ends.
 */
static inline bool linkFeed(LinkLine& l, char c) {
  if (c == '\n') {
    if (l.len && l.buf[l.len - 1] == '\r') l.len--;
    l.buf[l.len] = 0;
    return true;
  }
  if (l.len <= LINK_MAX_REQUEST) l.buf[l.len++] = c;
  return false;
}
