// Route, storage and rate-limit tests live with the Worker: tests/worker/worker.test.ts.
import { describe, it, expect } from "vitest";
import { WaitlistSchema } from "@/landing/waitlistSchema";

const good = { email: "Maker@Example.com", hasPrinter: true, kit: "parts", consent: true };

describe("waitlist schema", () => {
  it("accepts a valid entry", () => expect(WaitlistSchema.safeParse(good).success).toBe(true));
  it("rejects a bad email", () => expect(WaitlistSchema.safeParse({ ...good, email: "nope" }).success).toBe(false));
  it("requires consent", () => expect(WaitlistSchema.safeParse({ ...good, consent: false }).success).toBe(false));
  it("caps the sentence at 200 characters", () => expect(WaitlistSchema.safeParse({ ...good, sentence: "x".repeat(201) }).success).toBe(false));
});
