import { createHash, randomBytes } from "node:crypto";

/** Hex SHA-256 of a bearer secret: the only form personal and MCP tokens are stored in. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** A new `<prefix><32 random bytes>` secret with its stored hash and display prefix/suffix. */
export function newSecretToken(tokenPrefix: string, shownPrefixLength: number) {
  const token = `${tokenPrefix}${randomBytes(32).toString("base64url")}`;
  return { token, tokenHash: hashSecret(token), prefix: token.slice(0, shownPrefixLength), suffix: token.slice(-4) };
}
