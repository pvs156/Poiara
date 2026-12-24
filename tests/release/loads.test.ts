/** The two parts of the page that load late say why they can't: an update, or the connection. */
import { afterEach, expect, it, vi } from "vitest";
import { newProject } from "@/model/project";

vi.mock("esptool-js", () => {
  throw new Error("Failed to load chunk");
});
const live = (answer: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(answer));
const updated = async () => Response.json({ release: "other" });
const offline = async () => {
  throw new TypeError("offline");
};
afterEach(() => void vi.unstubAllGlobals());

it.each([
  ["an update", updated, /Poiara was updated.*Reload/],
  ["no connection", offline, /Check your connection/],
])("the 3D builder: %s", async (_, answer, says) => {
  live(answer);
  vi.stubGlobal(
    "Worker",
    class {
      onerror?: () => void;
      postMessage() {
        this.onerror!();
      }
      terminate() {}
    },
  );
  const { buildInWorker } = await import("@/geometry/client");
  await expect(buildInWorker(newProject("a clock"))).rejects.toThrow(says);
});

it.each([
  ["an update", updated, /Poiara was updated.*Reload/],
  ["no connection", offline, /Check your connection/],
])("the USB installer: %s", async (_, answer, says) => {
  live(answer);
  const { flash } = await import("@/flash/flasher");
  await expect(flash([], () => {})).rejects.toMatchObject({ message: "The installer couldn't load.", hint: expect.stringMatching(says) });
});
