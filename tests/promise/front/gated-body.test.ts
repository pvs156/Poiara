// @vitest-environment jsdom
/** The picked body also survives a first sentence that gets the questions card before any parts. */
import { beforeEach, expect, it, vi } from "vitest";
import { startChat } from "@/chat/send";
import { useChat } from "@/chat/store";
import { startProject } from "@/landing/start";
import { styleFor } from "@/intake/summary";
import { useProject } from "@/model/store";
import { prepareBrowser } from "../../v1/_kit/screens";

beforeEach(() => {
  prepareBrowser();
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
});
it.each([["help me focus", "retro-tv"], ["a rounded cube to help me focus", "rounded-cube"], ["a pod to help me focus", "pod"]])("Retro TV, then “%s”: %s", async (words, body) => {
  startProject("retro-tv");
  await startChat(words);
  const { openId, project } = useProject.getState();
  const card = useChat.getState().byDesign[openId].find((m) => m.intake)!.intake!;
  expect(styleFor(project, card)).toBe(body);
});
