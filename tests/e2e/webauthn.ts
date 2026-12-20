/** A virtual passkey device per page, through the Chrome DevTools WebAuthn domain. */
import type { CDPSession, Page } from "@playwright/test";

export type Authenticator = { cdp: CDPSession; id: string };

export async function addAuthenticator(page: Page): Promise<Authenticator> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return { cdp, id: authenticatorId };
}

export async function credentials(a: Authenticator) {
  return (await a.cdp.send("WebAuthn.getCredentials", { authenticatorId: a.id })).credentials;
}

/** Puts every passkey on `from` onto `to`, like a passkey synced to another computer. */
export async function copyCredentials(from: Authenticator, to: Authenticator) {
  for (const credential of await credentials(from)) await to.cdp.send("WebAuthn.addCredential", { authenticatorId: to.id, credential });
}

export async function removeAuthenticator(a: Authenticator) {
  await a.cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: a.id });
}
