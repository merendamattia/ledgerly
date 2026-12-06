import type { AuthUser } from "./types.ts";

/**
 * Requests the MCP server makes to Ledgerly's own API on a token owner's behalf.
 * `requireAuth` reads the owner from here instead of a session cookie. Keyed by
 * the Request object itself, so nothing an HTTP client sends can claim an entry.
 */
export const internalPrincipals = new WeakMap<Request, AuthUser>();
