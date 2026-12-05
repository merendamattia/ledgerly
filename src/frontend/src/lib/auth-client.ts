import { createAuthClient } from "better-auth/react";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";

// Better Auth client pointed at the backend. The backend serves auth under
// /api/auth (Better Auth's default base path).
const baseURL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

// oauthProviderClient signs the OAuth query of /login and /oauth/consent into
// sign-in and consent requests, so an MCP client's authorization resumes after them.
export const authClient = createAuthClient({ baseURL, plugins: [oauthProviderClient()] });

export const { signIn, signOut } = authClient;

type AccessUser = NonNullable<ReturnType<typeof authClient.useSession>["data"]>["user"] & {
  role?: string;
  mustChangePassword?: boolean;
};

/** Adds Ledgerly's role and onboarding fields to Better Auth's client session type. */
export function useSession() {
  const result = authClient.useSession();
  return {
    ...result,
    data: result.data
      ? { ...result.data, user: result.data.user as AccessUser }
      : result.data,
  };
}
