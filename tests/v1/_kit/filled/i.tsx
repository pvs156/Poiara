/** Stream I filled in: robots that are found by design, My robots in the top bar, its own install step, and a mount. */
import type { DeviceRecord } from "@/devices/types";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { button, mark } from "./mark";

export const deviceForDesign = (devices: DeviceRecord[], designId: string): DeviceRecord | null => devices.find((d) => d.designId === designId) ?? null;

export const ext: StreamExt = {
  topbar: [{ id: "robots", Item: button("My robots") }],
  slots: { "guide.install": mark("i:install") },
  mount: function UnloadWarning() {
    return null;
  },
};
export const pack: PackContributor = { files: () => [] };
export const checks: CheckProvider[] = [];
