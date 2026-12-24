// @vitest-environment jsdom
/**
 * A design that has parts and no chat gets one note naming it, once. React's development mode runs every effect
 * twice, and the V1 end-to-end runs use the development server (playwright.v1.config.ts), so "once" has to hold
 * there too: tests/e2e/workspace.spec.ts "a saved design opens on its tabs with a note naming it" depends on it.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { StrictMode } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));
vi.mock("@/account/AccountButton", () => ({ AccountButton: () => null, SyncStatus: () => null }));
vi.mock("@/ui/workspace/ChatPanel", () => ({ ChatPanel: () => null }));

import { Studio } from "@/ui/Studio";
import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { designWith } from "../_kit/docs";
import { mount, type Mounted } from "../_kit/render";
import { openDesign } from "../_kit/screens";

const doc = designWith(["clock", "face"], "retro-tv", "A retro TV desk clock");
const notes = () => useChat.getState().byDesign[useProject.getState().openId] ?? [];
let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
  useChat.setState({ byDesign: {} });
});

describe("the note that names an existing design", () => {
  it("is added once when the design has parts and no chat", async () => {
    openDesign(doc);
    useChat.setState({ byDesign: {} });
    m = await mount(<Studio />);
    expect(notes().map((n) => n.text)).toEqual(["This is *A retro TV desk clock*. Ask me to change it or ask about it."]);
  });
  it("is added once in React's development mode too, where effects run twice", async () => {
    openDesign(doc);
    useChat.setState({ byDesign: {} });
    m = await mount(
      <StrictMode>
        <Studio />
      </StrictMode>,
    );
    expect(notes()).toHaveLength(1);
    expect(notes()[0].role).toBe("system");
  });
  it("is not added to a design that already has chat", async () => {
    openDesign(doc);
    useChat.setState({ byDesign: { [useProject.getState().openId]: [{ id: "m1", role: "user", text: "make it wider" }] } });
    m = await mount(
      <StrictMode>
        <Studio />
      </StrictMode>,
    );
    expect(notes().map((n) => n.id)).toEqual(["m1"]);
  });
});
