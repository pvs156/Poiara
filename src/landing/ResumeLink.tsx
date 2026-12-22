"use client";
import Link from "next/link";
import { openHref } from "./links";
import { useLastProject } from "./useLastProject";

/** "Resume QA Pod": back to the last project. Nothing when there is none. */
export function ResumeLink() {
  const last = useLastProject();
  if (!last) return null;
  return (
    <Link href={openHref(last.id)} className="story-resume" title={last.name}>
      Resume {last.name}
    </Link>
  );
}
