"use client";
import { useMemo } from "react";
import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { lastProject } from "./links";

/** The project "Resume" opens, as it is in this browser. Null on the server and while there is none. */
export function useLastProject() {
  const designs = useProject((s) => s.designs);
  const openId = useProject((s) => s.openId);
  const chats = useChat((s) => s.byDesign);
  return useMemo(() => lastProject({ designs, openId }, chats), [designs, openId, chats]);
}
