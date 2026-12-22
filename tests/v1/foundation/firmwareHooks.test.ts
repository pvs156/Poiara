/** The firmware's module hooks: declared once, defined once each by the three modules, and called where the contract says. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { describeHost, hostCpp, FIRMWARE_DIR } from "../_kit/hostCpp";

const read = (f: string) => readFileSync(`${FIRMWARE_DIR}/${f}`, "utf8");
/** The body of `void name() { … }` in a source file. */
const body = (src: string, signature: string) => {
  // the definition, not a forward declaration: the signature, then "{" with no ";" between
  const m = new RegExp(`${signature.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^;{]*\\{`).exec(src);
  expect(m, signature).not.toBeNull();
  const open = m!.index + m![0].length - 1;
  let depth = 1;
  let i = open + 1;
  for (; depth > 0 && i < src.length; i++) depth += src[i] === "{" ? 1 : src[i] === "}" ? -1 : 0;
  return src.slice(open + 1, i - 1);
};
const order = (text: string, ...parts: string[]) => {
  let from = 0;
  for (const p of parts) {
    const at = text.indexOf(p, from);
    expect(at, `"${p}" after position ${from}`).toBeGreaterThan(-1);
    from = at + p.length;
  }
};

const HOOKS: Record<string, string[]> = {
  "mod_behavior.h": ["void setup_behavior()", "void loop_behavior()", "bool behavior_on_boot()", "bool behavior_on_button()", "bool behavior_quiet_now()", "void behavior_on_alert_start(const char*", "void behavior_on_alert_stop()"],
  "mod_check.h": ["void setup_check()", "void loop_check()", "void check_note_button()"],
  "mod_ident.h": ["void setup_ident()", "const char* ident_suffix()"],
};

describe("hooks.h and the three modules", () => {
  it("hooks.h declares every hook, and the link's three functions", () => {
    const hooks = read("hooks.h");
    for (const sig of Object.values(HOOKS).flat()) expect(hooks, sig).toContain(sig);
    for (const sig of ["void setup_link();", "void loop_link();", "void link_event(const char* name, JsonObjectConst data);"]) expect(hooks).toContain(sig);
  });
  it.each(Object.entries(HOOKS))("%s defines each of its hooks, once", (file, sigs) => {
    const src = read(file);
    for (const sig of sigs) {
      body(src, sig);
      expect(src.split(new RegExp(`^${sig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^;{]*\\{`, "m")), `${file}: ${sig}`).toHaveLength(2);
    }
  });
});

describe("the link's command tables", () => {
  const names = (file: string, table: string) => {
    const rows = new RegExp(`${table}\\[\\] = \\{([\\s\\S]*?)\\};`).exec(read(file));
    expect(rows, `${file}: ${table}`).not.toBeNull();
    return [...rows![1].matchAll(/\{"([^"]+)",/g)].map((m) => m[1]);
  };
  it("each module's commands keep to its own prefixes, and no name is used twice", () => {
    const own: [string, string, RegExp][] = [
      ["mod_link.h", "CORE_COMMANDS", /^(hello|ping)$/],
      ["mod_behavior.h", "BEHAVIOR_COMMANDS", /^(beh|sim)\./],
      ["mod_check.h", "CHECK_COMMANDS", /^check\./],
      ["mod_ident.h", "IDENT_COMMANDS", /^(ident|settings)\./],
    ];
    const all = own.flatMap(([file, table, prefix]) => {
      const list = names(file, table);
      for (const n of list) expect(n, file).toMatch(prefix);
      return list;
    });
    expect(all).toEqual(expect.arrayContaining(["hello", "ping", "sim.time", "check.run", "settings.get", "settings.set"]));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("poiara.ino calls the hooks where the contract says", () => {
  const ino = read("poiara.ino");
  it("includes hooks.h and link_core.h first, then the existing modules, then the three modules and the link", () => {
    order(ino, '#include "hooks.h"', '#include "link_core.h"', '#include "mod_display.h"', '#include "mod_wifi.h"', '#include "mod_button.h"', '#include "mod_web.h"', '#include "mod_behavior.h"', '#include "mod_check.h"', '#include "mod_ident.h"', '#include "mod_link.h"');
  });
  it("setup: identity before Wi-Fi, then behavior, checks and the link last", () => {
    const setup = body(ino, "void setup()");
    order(setup, "setup_audio();", "setup_ident();", "setup_wifi();", "setup_web();", "setup_behavior();", "setup_check();", "setup_link();");
    expect(setup.trim().endsWith("setup_link();")).toBe(true);
  });
  it("setup: the serial buffers are sized for the link's longest lines before the port opens", () => {
    const setup = body(ino, "void setup()");
    order(setup, "Serial.setRxBufferSize(1024);", "Serial.setTxBufferSize(LINK_MAX_REPLY + 64);", "Serial.begin(115200);");
    expect(setup.trim().startsWith("//") || setup.trim().startsWith("Serial.set")).toBe(true);
    // the request limit fits the receive buffer with room to spare, and the reply limit is the one in link_core.h
    const core = read("link_core.h");
    expect(Number(/LINK_MAX_REQUEST = (\d+);/.exec(core)![1])).toBeLessThanOrEqual(512);
    expect(core).toMatch(/LINK_MAX_REPLY = 4608;/);
  });
  it("setup: the startup rule is asked for once, and its answer guards the default greeting on both outputs", () => {
    const setup = body(ino, "void setup()");
    expect(setup.match(/behavior_on_boot\(\)/g)).toHaveLength(1);
    // asked before any output is set up, so the two greetings share one answer
    order(setup, "load_settings();", "const bool greet = !behavior_on_boot();", "setup_display();", "setup_audio();", "if (greet) chime();", "setup_buzzer();", "if (greet) boot_beeps();", "setup_ident();");
    expect(setup.match(/chime\(\)/g)).toHaveLength(1);
    expect(setup.match(/boot_beeps\(\)/g)).toHaveLength(1);
    // the two beeps are the ones setup_buzzer() used to make, and it no longer makes them itself
    expect(body(ino, "void boot_beeps()").replace(/\s+/g, " ").trim()).toBe("beep(60, 1800); beep(60, 2600);");
    expect(body(read("mod_buzzer.h"), "void setup_buzzer()")).not.toMatch(/beep\(/);
  });
  it("loop: the link, behavior and checks run every pass; while an alert is quiet the buzzer is switched off, not just skipped", () => {
    const loop = body(ino, "void loop()");
    for (const call of ["loop_link();", "loop_behavior();", "loop_check();"]) expect(loop, call).toContain(call);
    expect(loop).toContain("loop_alert_sound(g.alerting && behavior_quiet_now());");
    expect(loop).not.toContain("loop_buzzer()");
    expect(body(read("mod_buzzer.h"), "void loop_alert_sound(bool quiet)").replace(/\s+/g, " ").trim()).toBe("if (quiet) { buzzer_off(); return; } loop_buzzer();");
    for (const call of ["loop_display();", "loop_nod();", "loop_reminders();", "loop_button();", "loop_mic();", "loop_speech();", "loop_web();", "delay(5);"]) expect(loop, call).toContain(call);
  });
  it("alert_start: the reminder line is always printed; the gesture and speech only outside quiet hours; then the hook", () => {
    const start = body(ino, "void alert_start(const char* text)");
    order(start, 'Serial.printf("Reminder: %s\\n", text);', "if (!behavior_quiet_now()) {", "gesture();", "if (S.has(F_SPEECH)) speech_play(text);", "}", "behavior_on_alert_start(text);");
    expect(start.trim().endsWith("behavior_on_alert_start(text);")).toBe(true);
  });
  it("alert_stop ends with its hook", () => {
    const stop = body(ino, "void alert_stop()");
    order(stop, "g.alerting = false;", "buzzer_off();", "behavior_on_alert_stop();");
    expect(stop.trim().endsWith("behavior_on_alert_stop();")).toBe(true);
  });
  it("the boot line and the Reminder line are exactly as they were", () => {
    expect(ino).toContain("startupLine(S.unset ? nullptr : &S, POIARA_VERSION, line, sizeof(line));");
    expect(ino).toContain("Serial.println(line);");
    expect(ino).toContain('Serial.printf("Reminder: %s\\n", text);');
  });
});

describe("mod_buzzer.h", () => {
  const buzzer = hostCpp("tests/v1/foundation/host/buzzer_host.cpp", { arduinoJson: false });
  const beepBeep = "tone:2400 off tone:2400 off";
  describeHost(buzzer, "the buzzer pin, pass by pass", () => {
    it("setting it up attaches the pin and makes no sound: the greeting is poiara.ino's, behind the startup rule", () => {
      expect(buzzer.run("setup").stdout).toBe("attach | pin=0");
    });
    it("an alert beeps twice a second, as before", () => {
      expect(buzzer.run("alert").stdout).toBe(`${beepBeep} | pin=0`);
    });
    it("a tone that is sounding when quiet hours start is switched off at once, and stays off", () => {
      expect(buzzer.run("quiet-mid-beep").stdout).toBe("tone:2400 off | pin=0");
    });
    it("an alert that starts in quiet hours makes no sound", () => {
      expect(buzzer.run("quiet-from-start").stdout).toBe(" | pin=0".trim());
    });
    it("when quiet hours end with the alert still showing, the beeps start again", () => {
      expect(buzzer.run("quiet-ends").stdout).toBe(`${beepBeep} | pin=0`);
    });
    it("dismissing mid-beep switches the tone off", () => {
      expect(buzzer.run("dismiss").stdout).toBe("tone:2400 off | pin=0");
    });
  });
});

describe("mod_button.h", () => {
  it("on_button notes the press first, and asks the behavior hook only after the dismiss branch", () => {
    const fn = body(read("mod_button.h"), "void on_button()");
    order(fn, "check_note_button();", "if (g.alerting) { alert_stop(); return; }", "if (behavior_on_button()) return;", "beep(40, 2000);", "gesture();");
    expect(fn.trim().startsWith("check_note_button();")).toBe(true);
  });

  const stubs = hostCpp("tests/v1/foundation/host/hooks_host.cpp");
  const recording = hostCpp("tests/v1/foundation/host/hooks_host.cpp", { flags: ["-DRECORDING"] });
  describeHost(stubs, "a short press, with modules that have nothing to do", () => {
    it("beeps and gestures, exactly as before", () => {
      expect(stubs.run("0").stdout).toBe("beep gesture | alerting=0");
    });
    it("dismisses a reminder, and nothing else, exactly as before", () => {
      expect(stubs.run("1").stdout).toBe("alert_stop | alerting=0");
    });
  });
  describeHost(recording, "a short press, with hooks that record", () => {
    it("the check hook is called first, then the behavior hook, then the default beep and gesture", () => {
      expect(recording.run("0").stdout).toBe("check_note_button behavior_on_button beep gesture | alerting=0");
    });
    it("a behavior hook that handles the press skips the default beep and gesture", () => {
      expect(recording.run("0", "claim").stdout).toBe("check_note_button behavior_on_button | alerting=0");
    });
    it("dismissing a reminder comes before the behavior hook: the button always dismisses", () => {
      expect(recording.run("1", "claim").stdout).toBe("check_note_button alert_stop | alerting=0");
    });
  });
});
