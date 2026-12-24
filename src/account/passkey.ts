/** The three passkey ceremonies, through @simplewebauthn/browser. */
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { ApiError, request, type Me } from "./api";

export class PasskeyError extends Error {
  constructor(public kind: "cancelled" | "unknown" | "limit" | "failed") {
    super(kind);
    this.name = "PasskeyError";
  }
}

function isCancel(e: unknown): boolean {
  const names = [(e as Error)?.name, ((e as { cause?: Error })?.cause as Error | undefined)?.name];
  return names.some((n) => n === "NotAllowedError" || n === "AbortError");
}

async function ceremony(kind: "register" | "login"): Promise<Me> {
  let response: unknown;
  try {
    const optionsJSON = await request<never>(`/api/auth/${kind}/options`, { body: {} });
    response = kind === "register" ? await startRegistration({ optionsJSON }) : await startAuthentication({ optionsJSON });
  } catch (e) {
    throw new PasskeyError(isCancel(e) ? "cancelled" : e instanceof ApiError && e.error === "too many accounts" ? "limit" : "failed");
  }
  try {
    return (await request<{ user: Me }>(`/api/auth/${kind}/verify`, { body: response })).user;
  } catch (e) {
    throw new PasskeyError(e instanceof ApiError && e.error === "unknown passkey" ? "unknown" : "failed");
  }
}

/** Makes a new account with a new passkey, and signs in. */
export const createPasskey = () => ceremony("register");
/** Signs in with a passkey this browser or a synced device holds. */
export const signInWithPasskey = () => ceremony("login");
/** Adds another passkey to the signed-in account. */
export const addPasskey = () => ceremony("register");

export const PASSKEY_MESSAGES: Record<PasskeyError["kind"], string> = {
  cancelled: "The passkey prompt was closed. Nothing changed.",
  unknown: "That passkey isn't linked to a Poiara account. Create a passkey instead.",
  limit: "Too many new accounts were started from your network today. Try again tomorrow. Signing in still works.",
  failed: "Something went wrong with the passkey. Nothing changed. Try again.",
};
