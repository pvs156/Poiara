// @vitest-environment jsdom
/** The body picked on the landing page stays through the first description, unless the words name another. */
import { beforeEach, expect, it, vi } from "vitest";
import { startChat } from "@/chat/send";
import { startProject } from "@/landing/start";
import { useProject } from "@/model/store";
import type { StyleId } from "@/model/ids";
import { prepareBrowser } from "../../v1/_kit/screens";

beforeEach(() => {
  prepareBrowser();
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
});
it.each<[StyleId, string, StyleId]>([
  ["retro-tv", "a clock with a face", "retro-tv"],
  ["pod", "a silent clock that reminds me to stretch at 3 pm", "pod"],
  ["retro-tv", "a rounded cube clock", "rounded-cube"],
  ["pod", "a retro tv clock", "retro-tv"],
])("%s, then “%s”: %s", async (picked, words, body) => {
  startProject(picked);
  await startChat(words);
  expect(useProject.getState().project.parts.length).toBeGreaterThan(0);
  expect(useProject.getState().project.shell.styleId).toBe(body);
});
