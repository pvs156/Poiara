/** The firmware's module hooks: declared once, defined as do-nothing stubs, and called where the contract says. */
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

describe("hooks.h and the three stub modules", () => {
  it("hooks.h declares every hook, and the link's three functions", () => {
    const hooks = read("hooks.h");
    for (const sig of Object.values(HOOKS).flat()) expect(hooks, sig).toContain(sig);
    for (const sig of ["void setup_link();", "void loop_link();", "void link_event(const char* name, JsonObjectConst data);"]) expect(hooks).toContain(sig);
  });
  it.each(Object.entries(HOOKS))("%s defines each of its hooks with a body that does nothing", (file, sigs) => {
    const src = read(file);
    for (const sig of sigs) {
      const b = body(src, sig).trim();
      expect(b === "" || /^return (false|"");$/.test(b), `${file}: ${sig} { ${b} }`).toBe(true);
    }
    expect(src).not.toMatch(/Serial\.|delay\(|millis\(/);
  });
});

describe("poiara.ino calls the hooks where the contract says", () => {
  const ino = read("poiara.ino");
  it("includes hooks.h and link_core.h first, then the existing modules, then the three modules and the link", () => {
    order(ino, '#include "hooks.h"', '#include "link_core.h"', '#include "mod_display.h"', '#include "mod_wifi.h"', '#include "mod_button.h"', '#include "mod_web.h"', '#include "mod_behavior.h"', '#include "mod_check.h"', '#include "mod_ident.h"', '#include "mod_link.h"');
  });
  it("setup: identity before Wi-Fi, the start-up chime only if no startup rule ran, then behavior, checks and the link last", () => {
    const setup = body(ino, "void setup()");
    order(setup, "setup_audio();", "if (!behavior_on_boot()) chime();", "setup_ident();", "setup_wifi();", "setup_web();", "setup_behavior();", "setup_check();", "setup_link();");
    expect(setup.trim().endsWith("setup_link();")).toBe(true);
    expect(setup.match(/chime\(\)/g)).toHaveLength(1);
  });
  it("loop: the link, behavior and checks run every pass; the buzzer is skipped while an alert is quiet", () => {
    const loop = body(ino, "void loop()");
    for (const call of ["loop_link();", "loop_behavior();", "loop_check();"]) expect(loop, call).toContain(call);
    expect(loop).toMatch(/if \(!\(g\.alerting && behavior_quiet_now\(\)\)\) loop_buzzer\(\);/);
    expect(loop.match(/loop_buzzer\(\)/g)).toHaveLength(1);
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

describe("mod_button.h", () => {
  it("on_button notes the press first, and asks the behavior hook only after the dismiss branch", () => {
    const fn = body(read("mod_button.h"), "void on_button()");
    order(fn, "check_note_button();", "if (g.alerting) { alert_stop(); return; }", "if (behavior_on_button()) return;", "beep(40, 2000);", "gesture();");
    expect(fn.trim().startsWith("check_note_button();")).toBe(true);
  });

  const stubs = hostCpp("tests/v1/foundation/host/hooks_host.cpp");
  const recording = hostCpp("tests/v1/foundation/host/hooks_host.cpp", { flags: ["-DRECORDING"] });
  describeHost(stubs, "a short press, with the stub modules as shipped", () => {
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
