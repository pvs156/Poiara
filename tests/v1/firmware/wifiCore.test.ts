/** When the bot joins Wi-Fi, when it opens its own setup network, and what its screen says: wifi_core.h on the host. */
import { it, expect } from "vitest";
import { describeHost, hostCpp } from "../_kit/hostCpp";

const host = hostCpp("tests/v1/firmware/host/wifi_host.cpp", { arduinoJson: false });
const START = "1000";
const at = (start: string, saved: boolean, asked: boolean, ...steps: string[]) => {
  const r = host.run(saved ? "1" : "0", asked ? "1" : "0", start, ...steps);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.split("\n");
};
const saved = (...steps: string[]) => at(START, true, false, ...steps);
const fresh = (...steps: string[]) => at(START, false, false, ...steps);
/** The seconds at which it did this. */
const times = (out: string[], what: string) => out.filter((l) => l.split(" ").includes(what)).map((l) => Number(l.split(" ")[0]));
/** The longest line of the small screen is 21 letters, and it has four of them. */
function oledLines(text: string): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const last = out[out.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= 21) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

describeHost(host, "a bot with saved Wi-Fi", () => {
  it("joins at once, and joins again as soon as the network is lost", () => {
    expect(saved("+2", "on", "+3600", "off", "+1")).toEqual(["0.0 join-saved", "2.0 up", "3602.0 down join-saved"]);
  });
  it("never gives up: with the router away for a week it still tries, at most a minute apart, and joins when it is back", () => {
    const out = saved("+604800", "on");
    const joins = times(out, "join-saved");
    const gaps = joins.slice(1).map((t, i) => t - joins[i]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(81); // an attempt of 20 s, then a minute
    expect(gaps[0]).toBeLessThan(gaps[5]);
    expect(times(out, "open")).toEqual([]);
    expect(out.at(-1)).toMatch(/ up$/);
  });
  it("starts with short waits again after it was online", () => {
    const joins = times(saved("+600", "on", "+60", "off", "why:gone", "+30"), "join-saved").filter((t) => t >= 660);
    expect(joins[1] - joins[0]).toBeLessThanOrEqual(6);
  });
  it("keeps its pace when millis() starts again at zero", () => {
    expect(at("4294960000", true, false, "+300")).toEqual(saved("+300"));
    expect(at("4294300000", false, false, "+1000")).toEqual(fresh("+1000"));
  });
  it("a password that stopped working opens the setup network once, and the saved one is still tried", () => {
    const out = saved("answers:password", "+700");
    expect(times(out, "open")).toHaveLength(1);
    expect(times(out, "join-saved").filter((t) => t > times(out, "open")[0]).length).toBeGreaterThan(2);
    // one refused try is not enough: a weak signal looks the same
    expect(times(saved("answers:password", "+40"), "open")).toEqual([]);
  });
  it("when the saved password works after all, the setup network closes", () => {
    const out = saved("answers:password", "+100", "on", "+1");
    expect(out.at(-1)).toMatch(/ up close$/);
  });
  it("says that it has no Wi-Fi, and how to change it, without covering the screen", () => {
    expect(saved("look")[1]).toBe("[] [Joining Wi-Fi] first");
    const out = saved("+30", "look", "+4", "look").filter((l) => l.startsWith("["));
    expect(out).toEqual(["[] [No Wi-Fi, retrying]", "[] [No Wi-Fi, retrying]"]);
    const later = saved("+300", ...Array.from({ length: 4 }, () => ["+4", "look"]).flat()).filter((l) => l.startsWith("["));
    expect(new Set(later)).toEqual(new Set(["[] [No Wi-Fi, retrying]", "[] [New one? Replug 3x]"]));
    expect(saved("on", "look").at(-1)).toBe("[] []");
  });
});

describeHost(host, "a bot without Wi-Fi", () => {
  it("opens its setup network at once and names it on the screen", () => {
    expect(fresh("look")).toEqual(["0.0 open", "[On your phone, join Wi-Fi Poiara-Setup-E4F5] [] first"]);
    expect(fresh("phone:1", "look").at(-1)).toBe("[Pick your Wi-Fi on your phone. No page? Open 192.168.4.1] [] first");
  });
  it("keeps it open for 15 minutes, then says how to get it back", () => {
    const out = fresh("+899", "look", "+2", "look", "+4", "look");
    expect(times(out, "close")).toEqual([900]);
    expect(out.slice(1, 2)[0]).toMatch(/^\[On your phone/);
    expect(new Set(out.slice(-2))).toEqual(new Set(["[] [Wi-Fi not set up]", "[] [Replug me for setup]"]));
  });
  it("a phone that is on it keeps it open, but for an hour at most", () => {
    expect(times(fresh("phone:1", "+1200", "phone:0", "+899"), "close")).toEqual([]);
    expect(times(fresh("phone:1", "+4000"), "close")).toEqual([3600]);
  });
  it("the right password: saved only once it works, and the setup network stays a moment so the phone can read the address", () => {
    const out = fresh("phone:1", "+60", "try", "look", "+4", "on", "look", "+30");
    expect(out).toEqual(["0.0 open", "accepted", "60.0 join-new", "[Joining HomeNet...] [] first", "64.0 save up", "[] []", "74.0 close"]);
  });
  it.each([
    ["password", "Password did not work."],
    ["gone", "Can't find that Wi-Fi."],
    ["other", "Could not join that Wi-Fi."],
  ])("a try that fails (%s) saves nothing and leads back to setup with a message", (why, said) => {
    const out = fresh("phone:1", "try", `why:${why}`, "look", "phone:0", "look", "+100");
    expect(out.join("\n")).not.toMatch(/save|close|join-saved/);
    expect(out).toContain(`[${said} Try again on your phone.] [] first`);
    expect(out).toContain(`[${said} Join Poiara-Setup-E4F5 to try again.] [] first`);
    expect(fresh("phone:1", "try", `why:${why}`, "try", "on").at(-1)).toMatch(/save up$/);
  });
  it("a try that never answers ends after 20 seconds", () => {
    expect(fresh("try", "+21", "look").slice(-2)).toEqual(["20.0 leave", "[Could not join that Wi-Fi. Join Poiara-Setup-E4F5 to try again.] [] first"]);
  });
  it("one try at a time", () => {
    expect(fresh("try", "try").filter((l) => /^(accepted|refused)$/.test(l))).toEqual(["accepted", "refused"]);
  });
  it("every message fits the smallest screen", () => {
    const phone = fresh("look", "phone:1", "look", "try", "look", "why:password", "look", "phone:0", "look", "try", "why:gone", "look", "try", "why:other", "look");
    const refused = saved("answers:password", "+100", "look");
    for (const line of [...phone, ...refused].filter((l) => l.startsWith("["))) {
      const [, full, note] = /^\[(.*?)\] \[(.*?)\]/.exec(line)!;
      expect(oledLines(full).length, full).toBeLessThanOrEqual(4);
      for (const l of oledLines(full)) expect(l.length, l).toBeLessThanOrEqual(21);
      expect(note.length).toBeLessThanOrEqual(21);
    }
  });
});

describeHost(host, "someone asks for setup on a bot that has Wi-Fi", () => {
  it("three short power-ups in a row ask for it", () => {
    expect(saved("starts:1", "starts:2", "starts:3", "starts:4").slice(1)).toEqual(["no", "no", "setup", "setup"]);
  });
  it("the saved network waits meanwhile, and is used again after 5 minutes without a phone", () => {
    expect(at(START, true, true, "+290")).toEqual(["0.0 open"]);
    expect(at(START, true, true, "+301", "on").slice(1)).toEqual(["300.0 close join-saved", "301.0 up"]);
  });
  it("a wrong password for the new one does not lose the old one", () => {
    const out = at(START, true, true, "phone:1", "try", "why:password", "phone:0", "+310");
    expect(out.join("\n")).not.toContain("save ");
    expect(out.at(-1)).toContain("close join-saved");
  });
});

describeHost(host, "a setup that opened by itself", () => {
  const refused = ["answers:password", "+100"];
  it("says why, and takes turns with the clock", () => {
    const looks = saved(...refused, ...Array.from({ length: 6 }, () => ["look", "+4"]).flat()).filter((l) => l.startsWith("["));
    expect(new Set(looks.map((l) => l.replace(" first", "")))).toEqual(new Set(["[Wi-Fi password not accepted. Join Poiara-Setup-E4F5 to change it.] []", "[] [Wi-Fi needs setup]"]));
  });
  it("while a phone is on it the radio stays with the phone", () => {
    const out = saved(...refused, "phone:1", "+25", "+300");
    const opened = times(out, "open")[0];
    expect(times(out, "join-saved").filter((t) => t > opened + 90)).toEqual([]);
  });
});
