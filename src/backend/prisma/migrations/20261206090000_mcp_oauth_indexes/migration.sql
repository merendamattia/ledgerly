-- Connected apps list (latest token per app) and disconnect (all tokens of one app for one user).
CREATE INDEX "oauth_access_token_userId_clientId_createdAt_idx" ON "oauth_access_token"("userId", "clientId", "createdAt");

CREATE INDEX "oauth_refresh_token_userId_clientId_idx" ON "oauth_refresh_token"("userId", "clientId");
