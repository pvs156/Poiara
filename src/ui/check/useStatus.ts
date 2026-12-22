"use client";
import { useMemo } from "react";
import { statusOf, type DesignStatus } from "@/check/status";
import { useProject } from "@/model/store";
import { useChecks } from "../ext/useChecks";

/** Where the open design stands: the same answers on every page that shows them. */
export function useStatus(): DesignStatus {
  const doc = useProject((s) => s.project);
  const checks = useChecks();
  return useMemo(() => statusOf(checks, doc), [checks, doc]);
}
