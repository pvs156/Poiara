/** The browser's side of the account API (/api/me, /api/auth/*, /api/designs). */
import type { ProjectDoc } from "@/model/project";

export type Me = { id: string; passkeys: number };
export type RemoteMeta = { id: string; name: string; updatedAt: string };
export type RemoteDesign = RemoteMeta & { doc: ProjectDoc };
export type PutResult = { updatedAt: string; copy?: RemoteMeta } | { notFound: true };
export type DesignsApi = {
  list(): Promise<RemoteMeta[]>;
  get(id: string): Promise<RemoteDesign>;
  put(id: string, body: { name: string; doc: ProjectDoc; baseUpdatedAt: string | null }): Promise<PutResult>;
  remove(id: string): Promise<void>;
};

/** The session has ended (401): show "Sign in" and keep every local design. */
export class SignedOutError extends Error {
  constructor() {
    super("signed out");
    this.name = "SignedOutError";
  }
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public error: string,
  ) {
    super(error);
    this.name = "ApiError";
  }
}

/** fetch with the session cookie and JSON; 401 → SignedOutError, other failures → ApiError. */
export async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    credentials: "same-origin",
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 401) throw new SignedOutError();
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `HTTP ${res.status}`);
  return data;
}

/** Who is signed in; null when nobody is, or the account can't be reached. */
export async function getMe(): Promise<Me | null> {
  try {
    return (await request<{ user: Me | null }>("/api/me")).user;
  } catch {
    return null;
  }
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { body: {} });
}

export async function deleteAccount(): Promise<void> {
  await request("/api/auth/delete-account", { body: {} });
}

const path = (id: string) => `/api/designs/${encodeURIComponent(id)}`;
export const designsApi: DesignsApi = {
  list: async () => (await request<{ designs: RemoteMeta[] }>("/api/designs")).designs,
  get: (id) => request<RemoteDesign>(path(id)),
  put: async (id, body) => {
    try {
      return await request<{ updatedAt: string; copy?: RemoteMeta }>(path(id), { method: "PUT", body });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { notFound: true };
      throw e;
    }
  },
  remove: async (id) => {
    try {
      await request(path(id), { method: "DELETE" });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
  },
};
