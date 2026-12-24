/** Where Google and Stripe are. Tests on this computer put a stand-in there; any other address is ignored. */
import type { Env } from "./env";

const LOCAL = /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/;
export const service = (env: Env, real: string): string => (env.STANDIN && LOCAL.test(env.STANDIN) ? env.STANDIN + new URL(real).pathname : real);
