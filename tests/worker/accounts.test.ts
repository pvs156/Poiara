import { describe, it, expect } from "vitest";
import { fakeD1 } from "./d1fake";

describe("migration 0005", () => {
  it("creates the account tables and links bots and waitlist", () => {
    const db = fakeD1();
    const cols = (t: string) => (db.raw.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
    expect(cols("users")).toEqual(["id", "created_at"]);
    expect(cols("passkeys")).toEqual(["credential_id", "user_id", "public_key", "counter", "transports", "created_at"]);
    expect(cols("sessions")).toEqual(["id_hash", "user_id", "expires"]);
    expect(cols("designs")).toEqual(["id", "user_id", "name", "doc", "updated_at"]);
    expect(cols("bots")).toEqual(expect.arrayContaining(["id", "key_hash", "name", "created_at", "last_seen", "user_id"]));
    expect(cols("waitlist")).toContain("user_id");
  });
  it("keeps no email or name on users", () => {
    const names = (fakeD1().raw.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.join(",")).not.toMatch(/email|name/);
  });
});
