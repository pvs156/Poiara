// Host-side test of the device link's core (firmware/poiara/link_core.h): parse, dispatch over several tables,
// events, the line assembler and the table check. Usage:
//   link_host parse <line>            → "none" | "ok <id> <cmd> <args json or ->" | "err <id> <code>"
//   link_host dispatch <line>         → the reply line, or "none" for a line that is not a request
//   link_host event <name> <json>     → the event line, or "none"
//   link_host tables ok|dup|badname   → "ok" | "bad <name>"
//   link_host feed <file>             → every reply to the bytes in <file>, one per line
//   link_host big <bytes>             → the reply to a command whose answer is about that many bytes
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include "link_core.h"

static int bigSize = 0;
static const LinkCommand* const* allTables = nullptr;

static void h_hello(JsonVariantConst, LinkReply& r) {
  r.out["proto"] = LINK_PROTO;
  r.out["fw"] = "host";
}
static void h_ping(JsonVariantConst, LinkReply&) {}
static void h_echo(JsonVariantConst args, LinkReply& r) {
  r.out["got"] = args;
}
static void h_sum(JsonVariantConst args, LinkReply& r) {
  if (!args["a"].is<int>() || !args["b"].is<int>()) {
    linkFail(r, "bad-args", "a and b must be numbers");
    return;
  }
  r.out["sum"] = args["a"].as<int>() + args["b"].as<int>();
}
static void h_refuse(JsonVariantConst, LinkReply& r) {
  r.out["partial"] = true;  // dropped: an error reply carries no data
  linkFail(r, "refused", "only name, tz, blink and nod can be set");
}
static void h_big(JsonVariantConst, LinkReply& r) {
  r.out["text"] = std::string((size_t)bigSize, 'x');
}
static void h_reenter(JsonVariantConst, LinkReply& r) {
  // A handler that asks the dispatcher again: the dispatcher answers "busy".
  LinkRequest inner;
  char buf[256];
  linkParse("@poi 77 ping", &inner);
  linkDispatch(allTables, inner, buf, sizeof(buf));
  r.out["inner"] = std::string(buf);
}
static void h_shadow(JsonVariantConst, LinkReply& r) {
  r.out["from"] = "second table";
}

static const LinkCommand CORE[] = {{"hello", h_hello}, {"ping", h_ping}, {"echo", h_echo}, {nullptr, nullptr}};
static const LinkCommand BEHAVIOR[] = {{"beh.sum", h_sum}, {"sim.big", h_big}, {"beh.reenter", h_reenter}, {nullptr, nullptr}};
static const LinkCommand CHECK[] = {{nullptr, nullptr}};  // a stream that has added nothing yet
static const LinkCommand IDENT[] = {{"settings.set", h_refuse}, {nullptr, nullptr}};
static const LinkCommand* const TABLES[] = {CORE, BEHAVIOR, CHECK, IDENT, nullptr};

static const LinkCommand DUP[] = {{"ident.mac", h_ping}, {"ping", h_shadow}, {nullptr, nullptr}};
static const LinkCommand* const TABLES_DUP[] = {CORE, BEHAVIOR, DUP, nullptr};
static const LinkCommand BADNAME[] = {{"Check.Run", h_ping}, {nullptr, nullptr}};
static const LinkCommand* const TABLES_BADNAME[] = {CORE, BADNAME, nullptr};

static void reply(const char* line) {
  static char out[LINK_MAX_REPLY + 2];
  LinkRequest req;
  if (!linkParse(line, &req)) {
    puts("none");
    return;
  }
  size_t n = linkDispatch(TABLES, req, out, sizeof(out));
  if (!n) puts("nothing");
  else printf("%s\n", out);
}

int main(int argc, char** argv) {
  allTables = TABLES;
  if (argc < 2) return 2;
  std::string mode = argv[1];
  if (mode == "parse" && argc > 2) {
    LinkRequest req;
    if (!linkParse(argv[2], &req)) {
      puts("none");
      return 0;
    }
    if (req.error) {
      printf("err %d %s\n", req.id, req.error);
      return 0;
    }
    std::string args = "-";
    if (!req.args.isNull()) {
      args.clear();
      serializeJson(req.args, args);
    }
    printf("ok %d %s %s\n", req.id, req.cmd, args.c_str());
    return 0;
  }
  if (mode == "dispatch" && argc > 2) {
    reply(argv[2]);
    return 0;
  }
  if (mode == "big" && argc > 2) {
    bigSize = atoi(argv[2]);
    reply("@poi 5 sim.big");
    return 0;
  }
  if (mode == "event" && argc > 3) {
    JsonDocument doc;
    if (deserializeJson(doc, argv[3])) return 3;
    char out[512];
    size_t n = linkFormatEvent(argv[2], doc.as<JsonObjectConst>(), out, sizeof(out));
    if (!n) puts("none");
    else printf("%s\n", out);
    return 0;
  }
  if (mode == "tables" && argc > 2) {
    std::string which = argv[2];
    const char* bad = nullptr;
    bool ok = linkCheckTables(which == "dup" ? TABLES_DUP : which == "badname" ? TABLES_BADNAME : TABLES, &bad);
    if (ok) puts("ok");
    else printf("bad %s\n", bad ? bad : "?");
    return 0;
  }
  if (mode == "feed" && argc > 2) {
    FILE* f = fopen(argv[2], "rb");
    if (!f) return 2;
    LinkLine line;
    linkLineReset(line);
    int c;
    while ((c = fgetc(f)) != EOF) {
      if (!linkFeed(line, (char)c)) continue;
      reply(line.buf);
      linkLineReset(line);
    }
    fclose(f);
    return 0;
  }
  return 2;
}
