import { describe, it, expect } from "vitest";
import { ApiError, type DesignsApi } from "@/account/api";
import { useAccount } from "@/account/useAccount";
import { saveDirty } from "@/account/useAccountSync";
import { useProject } from "@/model/store";
import { newProject } from "@/model/project";

describe("saveDirty", () => {
  it("keeps saving the other designs when one is refused", async () => {
    const at = "2026-12-01T00:00:00.000Z";
    useProject.getState().apply({
      designs: [
        { id: "big", name: null, doc: newProject("huge"), updatedAt: at, baseUpdatedAt: null, dirty: true },
        { id: "ok", name: null, doc: newProject("small"), updatedAt: at, baseUpdatedAt: null, dirty: true },
      ],
      openId: "ok",
    });
    useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 1 } });
    const saved: string[] = [];
    const api: DesignsApi = {
      list: async () => [],
      get: async () => {
        throw new Error("unused");
      },
      put: async (id) => {
        if (id === "big") throw new ApiError(413, "too big");
        saved.push(id);
        return { updatedAt: "2026-12-02T00:00:00.000Z" };
      },
      remove: async () => {},
    };
    await saveDirty(api);
    expect(saved).toEqual(["ok"]);
    const s = useProject.getState().designs;
    expect(s.find((d) => d.id === "ok")?.dirty).toBe(false);
    expect(s.find((d) => d.id === "big")?.dirty).toBe(true);
    expect(useAccount.getState().sync).toBe("offline");
    expect(useAccount.getState().status).toBe("signedIn");
  });
});
