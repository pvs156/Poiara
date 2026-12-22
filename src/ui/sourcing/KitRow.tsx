"use client";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { STATUS_LABEL, statusOf } from "@/sourcing/status";

/** Beside a part in "Check your kit": where it is, or a warning. Nothing for a part that was never marked. */
export function KitRow({ partId }: { partId: PartId }) {
  const status = useProject((s) => statusOf(s.project.sourcing, partId));
  if (status === "needed") return null;
  return (
    <span className={`src-kit src-is-${status}`}>
      {status === "mismatch" ? `⚠ ${STATUS_LABEL.mismatch}. Sort this out in Parts before you build.` : STATUS_LABEL[status]}
    </span>
  );
}
