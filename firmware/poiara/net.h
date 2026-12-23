#pragma once
// HTTPS to the Poiara site with the bot's own key. Certificates are checked against the core's CA bundle.
#include <NetworkClientSecure.h>
#include <HTTPClient.h>

static const uint32_t NET_TIMEOUT_MS = 15000;
static const size_t NET_MAX_REPLY = 900 * 1024;

/** Can this bot talk to the site at all? */
bool net_ready() { return wifiUp && S.server[0] && S.device[0]; }

static uint8_t* net_alloc(size_t n) {
  uint8_t* p = (uint8_t*)ps_malloc(n);
  return p ? p : (uint8_t*)malloc(n);
}

/** Reads the whole reply into a PSRAM buffer (null-terminated). The caller frees *out. */
static bool net_read(HTTPClient& http, uint8_t** out, size_t* outLen) {
  int size = http.getSize();
  size_t cap = size > 0 ? (size_t)size : 64 * 1024;
  if (cap > NET_MAX_REPLY) return false;
  uint8_t* buf = net_alloc(cap + 1);
  if (!buf) return false;
  NetworkClient* st = http.getStreamPtr();
  size_t got = 0;
  uint32_t last = millis();
  while ((size < 0 || got < (size_t)size) && millis() - last < NET_TIMEOUT_MS) {
    size_t avail = st->available();
    if (!avail) {
      if (!http.connected()) break;
      delay(2);
      continue;
    }
    if (got + avail > cap) {
      size_t ncap = min(NET_MAX_REPLY, max(cap * 2, got + avail));
      if (got + avail > ncap) break;
      uint8_t* nb = (uint8_t*)ps_realloc(buf, ncap + 1);
      if (!nb) break;
      buf = nb, cap = ncap;
    }
    got += st->readBytes(buf + got, min(avail, cap - got));
    last = millis();
  }
  buf[got] = 0;
  *out = buf;
  *outLen = got;
  return true;
}

static bool net_begin(HTTPClient& http, NetworkClientSecure& tls, const char* path) {
  tls.useBuiltinCACertBundle();
  // Milliseconds in this core. The handshake has a limit of its own, in seconds, which is two minutes unless it is set.
  tls.setTimeout(NET_TIMEOUT_MS);
  tls.setHandshakeTimeout(NET_TIMEOUT_MS / 1000);
  http.setTimeout(NET_TIMEOUT_MS);
  http.setConnectTimeout(NET_TIMEOUT_MS);
  http.useHTTP10(true);  // a plain body with no chunk headers, read straight off the stream
  if (!http.begin(tls, String(S.server) + path)) return false;
  http.addHeader("Authorization", String("Bot ") + S.device);
  return true;
}

/**
 * POSTs `body` to the site with "Authorization: Bot <key>". extraHeaders is "Name: value\n…" or null.
 * On a reply (any status) returns true with *status and the body in *out (PSRAM; the caller frees it).
 */
bool post_bot(const char* path, const char* type, const uint8_t* body, size_t n, const char* extraHeaders, uint8_t** out, size_t* outLen, int* status) {
  *out = nullptr, *outLen = 0, *status = 0;
  if (!net_ready()) return false;
  NetworkClientSecure tls;
  HTTPClient http;
  if (!net_begin(http, tls, path)) return false;
  http.addHeader("Content-Type", type);
  for (const char* h = extraHeaders; h && *h;) {
    const char* end = strchr(h, '\n');
    String line = end ? String(h).substring(0, end - h) : String(h);
    int colon = line.indexOf(':');
    if (colon > 0) http.addHeader(line.substring(0, colon), line.substring(colon + 1).c_str() + (line[colon + 1] == ' ' ? 1 : 0));
    h = end ? end + 1 : h + strlen(h);
  }
  *status = http.POST((uint8_t*)body, n);
  bool ok = *status > 0 && net_read(http, out, outLen);
  http.end();
  return ok;
}

/** GETs a path on the site (the canned "can't talk" clip). */
bool get_bot(const char* path, uint8_t** out, size_t* outLen, int* status) {
  *out = nullptr, *outLen = 0, *status = 0;
  if (!net_ready()) return false;
  NetworkClientSecure tls;
  HTTPClient http;
  if (!net_begin(http, tls, path)) return false;
  *status = http.GET();
  bool ok = *status > 0 && net_read(http, out, outLen);
  http.end();
  return ok;
}

static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** base64url without padding, for header values. */
String b64url(const char* s) {
  String o;
  size_t n = strlen(s);
  for (size_t i = 0; i < n; i += 3) {
    uint32_t v = (uint32_t)(uint8_t)s[i] << 16;
    if (i + 1 < n) v |= (uint32_t)(uint8_t)s[i + 1] << 8;
    if (i + 2 < n) v |= (uint8_t)s[i + 2];
    int chars = n - i >= 3 ? 4 : n - i == 2 ? 3 : 2;
    for (int k = 0; k < chars; k++) {
      char c = B64[(v >> (18 - 6 * k)) & 63];
      o += c == '+' ? '-' : c == '/' ? '_' : c;
    }
  }
  return o;
}

/** Decodes standard base64 in place; returns the decoded length. Stops at the first character that isn't base64. */
size_t b64_decode_inplace(char* s, size_t n) {
  size_t out = 0;
  uint32_t acc = 0;
  int bits = 0;
  for (size_t i = 0; i < n; i++) {
    char c = s[i];
    int v = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' || c == '-' ? 62 : c == '/' || c == '_' ? 63 : -1;
    if (v < 0) break;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      s[out++] = (char)((acc >> bits) & 0xFF);
    }
  }
  return out;
}
