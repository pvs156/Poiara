#pragma once
// When the bot joins Wi-Fi, when it opens its own setup network, and what its screen says about it. Plain C++ (no
// Arduino.h), so the host test compiles it: tests/v1/firmware/host/wifi_host.cpp. mod_wifi.h does what this decides.
//
// Two rules hold everything together. Saved Wi-Fi is never given up: the bot tries again for as long as it has power.
// And nothing here waits: wifiStep() is asked once per pass of the loop, so the clock, the rules and the button go on.
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>

static const uint32_t WIFI_TRY_MS = 20000;            // one attempt to join
static const uint32_t WIFI_WAITS_S[] = {5, 10, 20, 30, 60};  // between attempts; the last one repeats
static const uint8_t WIFI_REFUSED_MAX = 5;            // refused passwords since it last joined, before setup opens by itself
static const uint32_t WIFI_SETUP_MS = 15 * 60000;     // the setup network, without a phone on it
static const uint32_t WIFI_ASKED_MS = 5 * 60000;      // the same on a bot that has saved Wi-Fi to go back to
static const uint32_t WIFI_SETUP_MAX_MS = 60 * 60000;  // and with a phone on it
static const uint32_t WIFI_LINGER_MS = 10000;         // after it worked, so the phone can show the bot's address
static const uint32_t WIFI_NOTE_MS = 4000;            // two notes take turns
static const uint32_t WIFI_QUICK_MS = 10000;          // a start shorter than this counts as a quick one
static const uint8_t WIFI_QUICK_STARTS = 3;           // this many in a row ask for setup

/** Why an attempt failed. */
enum WifiWhy : uint8_t { WIFI_WHY_NONE, WIFI_WHY_PASSWORD, WIFI_WHY_NOT_FOUND, WIFI_WHY_OTHER };

/** A network's name and password, stored as one piece so that a power cut can't leave half of it. */
struct WifiLogin {
  char ssid[33];
  char pass[65];
};

/** Fills in a login typed on the setup page. Null when a network can have it; otherwise what is wrong, in words. */
static inline const char* wifiLogin(const char* ssid, const char* pass, WifiLogin* out) {
  const size_t s = strlen(ssid), p = strlen(pass);
  if (!s) return "Pick your Wi-Fi network, or type its name.";
  if (s > 32) return "That name is too long for a Wi-Fi network.";
  if (p && p < 8) return "A Wi-Fi password has at least 8 characters.";
  if (p > 64) return "That password is too long for Wi-Fi.";
  memset(out, 0, sizeof(*out));
  memcpy(out->ssid, ssid, s);
  memcpy(out->pass, pass, p);
  return nullptr;
}

/** What the radio's reason codes mean to a person (wifi_err_reason_t in the ESP-IDF). */
static inline WifiWhy wifiWhyOf(int reason) {
  if (reason == 15 || reason == 202 || reason == 204) return WIFI_WHY_PASSWORD;  // handshake timeouts, authentication failed
  if (reason == 201 || reason == 210 || reason == 212) return WIFI_WHY_NOT_FOUND;
  return WIFI_WHY_OTHER;
}

/** What to do now, any of them together, in this order. */
enum WifiDo : uint16_t {
  WIFI_LEAVE = 1,        // stop the attempt that failed
  WIFI_SAVE = 2,         // keep the network that was just tried: it works
  WIFI_UP = 4,           // the bot is on a network
  WIFI_DOWN = 8,         // it no longer is
  WIFI_OPEN = 16,        // open the setup network and its page
  WIFI_CLOSE = 32,       // close them
  WIFI_JOIN_SAVED = 64,  // start joining the saved network
  WIFI_JOIN_NEW = 128,   // start joining the one typed on the setup page
};

/** What the radio says. `why` is set for one step, when the running attempt failed. */
struct WifiNow {
  uint32_t ms;
  bool connected;
  WifiWhy why;
  bool phone;  // a phone is on the setup network
};

struct WifiCore {
  bool saved, online, joining, trying;  // trying: the attempt that runs is for the network from the setup page
  bool wanted;                          // a network from the setup page waits for its attempt
  bool setup, asked, phone, unused;     // unused: setup closed and nothing was set up
  bool settled;                         // the first attempt after the start has ended, either way
  bool openedItself, lingering;
  uint8_t fails, refused;
  WifiWhy result;  // how the last try from the setup page went
  uint32_t startedAt, nextAt, setupAt, quietAt, closeAt, noteAt;
};

static inline bool wifiReached(uint32_t ms, uint32_t at) { return (int32_t)(ms - at) >= 0; }

/** `asked`: someone asked for setup (wifiAskedBy). The saved network then waits until setup is closed. */
static inline void wifiStart(WifiCore& w, bool saved, bool asked, uint32_t ms) {
  memset(&w, 0, sizeof(w));
  w.saved = saved;
  w.asked = asked;
  w.startedAt = w.nextAt = w.setupAt = w.quietAt = w.closeAt = w.noteAt = ms;
}

/** Unplugged and plugged in again this many times in a row, each within WIFI_QUICK_MS. */
static inline bool wifiAskedBy(int quickStarts) { return quickStarts >= WIFI_QUICK_STARTS; }

/** The network typed on the setup page. False while the last one is still being tried, or once one worked. */
static inline bool wifiTry(WifiCore& w, uint32_t ms) {
  if (!w.setup || w.online || w.wanted || w.trying) return false;
  w.wanted = true;
  w.result = WIFI_WHY_NONE;
  w.joining = false;  // a saved network that is being tried makes room
  w.nextAt = ms;
  return true;
}

static inline uint32_t wifiWait(uint8_t fails) {
  const size_t n = sizeof(WIFI_WAITS_S) / sizeof(WIFI_WAITS_S[0]);
  return WIFI_WAITS_S[fails == 0 ? 0 : fails > n ? n - 1 : fails - 1] * 1000;
}

static inline uint16_t wifiOpenSetup(WifiCore& w, uint32_t ms) {
  w.setup = true;
  w.settled = true;
  w.unused = w.lingering = false;
  w.result = WIFI_WHY_NONE;
  w.setupAt = w.quietAt = w.noteAt = ms;
  return WIFI_OPEN;
}

static inline uint16_t wifiStep(WifiCore& w, const WifiNow& now) {
  uint16_t did = 0;
  const uint32_t ms = now.ms;
  w.phone = w.setup && now.phone;

  // The network
  if (now.connected && !w.online) {
    if (w.trying) {
      w.saved = true;
      did |= WIFI_SAVE;
    }
    w.online = w.settled = true;
    w.joining = w.trying = w.wanted = false;
    w.fails = w.refused = 0;
    did |= WIFI_UP;
    if (w.setup) {
      w.lingering = true;
      w.closeAt = (did & WIFI_SAVE) || w.phone ? ms + WIFI_LINGER_MS : ms;
    }
  } else if (!now.connected && w.online) {
    w.online = w.lingering = false;
    w.nextAt = w.noteAt = ms;
    did |= WIFI_DOWN;
  } else if (w.joining && (now.why != WIFI_WHY_NONE || ms - w.startedAt >= WIFI_TRY_MS)) {
    const WifiWhy why = now.why == WIFI_WHY_NONE ? WIFI_WHY_OTHER : now.why;
    did |= WIFI_LEAVE;
    w.joining = false;
    w.settled = true;
    w.noteAt = ms;
    if (w.trying) {
      w.trying = false;
      w.result = why;
      w.quietAt = ms;  // time to find the phone again
      w.nextAt = ms + wifiWait(1);
    } else {
      if (w.fails < 255) w.fails++;
      if (why == WIFI_WHY_NOT_FOUND) w.refused = 0;
      else if (why == WIFI_WHY_PASSWORD && w.refused < 255) w.refused++;
      w.nextAt = ms + wifiWait(w.fails);
    }
  }

  // The setup network
  if (!w.setup && !w.online) {
    const bool refused = w.refused >= WIFI_REFUSED_MAX && !w.openedItself;
    if (w.asked || refused || (!w.saved && !w.unused)) {
      w.openedItself |= refused;
      did |= wifiOpenSetup(w, ms);
    }
  } else if (w.setup) {
    if (w.phone) w.quietAt = ms;
    const bool busy = w.wanted || w.trying;
    const bool alone = ms - w.quietAt >= (w.saved ? WIFI_ASKED_MS : WIFI_SETUP_MS);
    if (w.lingering ? wifiReached(ms, w.closeAt) : !busy && (alone || ms - w.setupAt >= WIFI_SETUP_MAX_MS)) {
      w.setup = w.asked = w.phone = w.lingering = false;
      w.unused = !w.saved;
      w.noteAt = ms;
      if (!w.online) w.nextAt = ms;
      did |= WIFI_CLOSE;
    }
  }

  // The next attempt. The radio has one channel: while a phone is on the setup network, or someone asked for setup, the
  // saved network waits, or the phone would be thrown off again and again.
  if (!w.online && !w.joining && wifiReached(ms, w.nextAt)) {
    const bool fresh = w.wanted;
    if (fresh || (w.saved && !(w.setup && (w.asked || w.phone)))) {
      w.wanted = false;
      w.trying = fresh;
      w.joining = true;
      w.startedAt = ms;
      did |= fresh ? WIFI_JOIN_NEW : WIFI_JOIN_SAVED;
    }
  }
  return did;
}

static inline const char* wifiWhyText(WifiWhy why) {
  return why == WIFI_WHY_PASSWORD ? "Password did not work." : why == WIFI_WHY_NOT_FOUND ? "Can't find that Wi-Fi." : "Could not join that Wi-Fi.";
}

/** A setup that opened by itself shares the screen with the clock. */
static inline bool wifiShares(const WifiCore& w) { return w.saved && !w.asked && !w.phone && w.result == WIFI_WHY_NONE; }

/** The whole screen while the bot needs its owner, or "". `network` is its setup network, `joining` the one being tried. */
static inline void wifiScreen(const WifiCore& w, const char* network, const char* joining, uint32_t ms, char* out, size_t cap) {
  out[0] = 0;
  if (!w.setup || w.online) return;
  if (w.wanted || w.trying) snprintf(out, cap, "Joining %s...", joining);
  else if (w.result != WIFI_WHY_NONE && w.phone) snprintf(out, cap, "%s Try again on your phone.", wifiWhyText(w.result));
  else if (w.result != WIFI_WHY_NONE) snprintf(out, cap, "%s Join %s to try again.", wifiWhyText(w.result), network);
  else if (w.phone) snprintf(out, cap, "Pick your Wi-Fi on your phone. No page? Open 192.168.4.1");
  else if (!wifiShares(w)) snprintf(out, cap, "On your phone, join Wi-Fi %s", network);
  else if ((ms - w.setupAt) / 8000 % 2 == 0) snprintf(out, cap, "Wi-Fi password not accepted. Join %s to change it.", network);
}

/** One short line for the top of the screen, or "". */
static inline const char* wifiNote(const WifiCore& w, uint32_t ms) {
  if (w.online) return "";
  const bool second = (ms - w.noteAt) / WIFI_NOTE_MS % 2 == 1;
  if (w.setup) return wifiShares(w) && (ms - w.setupAt) / 8000 % 2 == 1 ? "Wi-Fi needs setup" : "";
  if (!w.saved) return second ? "Replug me for setup" : "Wi-Fi not set up";
  if (!w.settled) return "Joining Wi-Fi";
  // Only after a while: a router that restarts needs nothing from anyone.
  return w.fails >= 5 && second ? "New one? Replug 3x" : "No Wi-Fi, retrying";
}

/** The Wi-Fi message goes before a start-up rule's: the first attempt is still running, or setup needs someone. */
static inline bool wifiHoldsScreen(const WifiCore& w) { return !w.online && (!w.settled || (w.setup && !wifiShares(w))); }
