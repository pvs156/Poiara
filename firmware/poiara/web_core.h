#pragma once
// What the bot's web pages have in common: writing text into a page, and telling the bot's own page from a stranger's.
// Plain C++ over any String type, so the host tests compile it.
#include <stddef.h>
#include <string.h>

/** Text that is safe inside a page, and inside an attribute in double quotes. */
static String esc(const char* s) {
  String o;
  for (; *s; s++) {
    if (*s == '<') o += "&lt;"; else if (*s == '>') o += "&gt;"; else if (*s == '&') o += "&amp;"; else if (*s == '"') o += "&quot;"; else if (*s == '\'') o += "&#39;"; else o += *s;
  }
  return o;
}

static inline char webLower(char c) { return c >= 'A' && c <= 'Z' ? c + ('a' - 'A') : c; }
static inline bool webSame(const char* a, size_t n, const char* b) {
  size_t i = 0;
  for (; i < n && b[i]; i++)
    if (webLower(a[i]) != webLower(b[i])) return false;
  return i == n && !b[i];
}

/**
 * Whether a request was meant for this bot: its Host header is the bot's address, or its own name, bare or with an
 * ending that home routers use. A web page somewhere else can point a name of its own at the bot; that name is not here.
 */
static inline bool webHostOk(const char* host, const char* name, const char* ip) {
  size_t n = strlen(host);
  const char* port = strchr(host, ':');
  if (port) n = (size_t)(port - host);
  if (n && host[n - 1] == '.') n--;
  if (!n) return false;
  if (webSame(host, n, ip)) return true;
  static const char* const ENDS[] = {"", ".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain", ".fritz.box"};
  const size_t own = strlen(name);
  if (n < own || !webSame(host, own, name)) return false;
  for (const char* end : ENDS)
    if (webSame(host + own, n - own, end)) return true;
  return false;
}

/**
 * Whether a change may be made: browsers say which page a form was sent from, and that must be the bot's own page, at
 * the address the request was made to. "" is a browser, or a tool, that does not say.
 */
static inline bool webOriginOk(const char* origin, const char* host) {
  if (!origin[0]) return true;
  return strncmp(origin, "http://", 7) == 0 && webSame(origin + 7, strlen(origin + 7), host);
}

// ---- Time zone rules, as POSIX writes them: "EST5EDT,M3.2.0,M11.1.0" ----

static inline bool tzDigits(const char*& s, int max) {
  int n = 0, v = 0;
  for (; *s >= '0' && *s <= '9' && n < 3; s++, n++) v = v * 10 + (*s - '0');
  return n && v <= max;
}
/** Hours, with minutes and seconds if they are there. */
static inline bool tzTime(const char*& s, int maxHours) {
  if (*s == '+' || *s == '-') s++;
  if (!tzDigits(s, maxHours)) return false;
  for (int i = 0; i < 2 && *s == ':'; i++)
    if (!tzDigits(++s, 59)) return false;
  return true;
}
static inline bool tzName(const char*& s) {
  const bool quoted = *s == '<';
  if (quoted) s++;
  int n = 0;
  for (; (webLower(*s) >= 'a' && webLower(*s) <= 'z') || (quoted && ((*s >= '0' && *s <= '9') || *s == '+' || *s == '-')); s++) n++;
  return n >= 3 && n <= 10 && (!quoted || *s++ == '>');
}
static inline bool tzDay(const char*& s) {
  if (*s++ != ',') return false;
  if (*s == 'M') {
    if (!tzDigits(++s, 12) || *s++ != '.' || !tzDigits(s, 5) || *s++ != '.' || !tzDigits(s, 6)) return false;
  } else {
    if (*s == 'J') s++;
    if (!tzDigits(s, 365)) return false;
  }
  return *s != '/' || tzTime(++s, 167);
}
/** Whether the bot's clock can use this rule. A typing mistake would quietly put it on UTC. */
static inline bool tzRuleOk(const char* s) {
  if (strlen(s) > 63 || !tzName(s) || !tzTime(s, 24)) return false;
  if (!*s) return true;
  if (!tzName(s) || (*s && *s != ',' && !tzTime(s, 24))) return false;
  return !*s || (tzDay(s) && tzDay(s) && !*s);
}
