# Frontend image. Build context must be the REPO ROOT (bun workspace).
#   docker build -f src/frontend/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.example .
# NEXT_PUBLIC_API_URL is baked into the client bundle at build time.
FROM oven/bun:1.4 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY src/backend/package.json ./src/backend/package.json
COPY src/frontend/package.json ./src/frontend/package.json
# Backend imports are type-only. CI validates them with the generated client.
# Keep the server source and Prisma generation out of this build cache key.
RUN bun install --frozen-lockfile --filter ledgerly-frontend
COPY src/frontend ./src/frontend
WORKDIR /app/src/frontend
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APPLE_PAY_SHORTCUT_URL=https://www.icloud.com/shortcuts/482dbff891ee48098294df6ac773702f
ENV NEXT_PUBLIC_APPLE_PAY_SHORTCUT_URL=$NEXT_PUBLIC_APPLE_PAY_SHORTCUT_URL
# Type-checked by the CI frontend job; see next.config.ts.
# Next traces native image libraries even with precompressed, unoptimized assets.
RUN NEXT_SKIP_TYPECHECK=1 bun run build && \
    cd .next/standalone/node_modules/.bun && rm -rf @img+sharp-* sharp@*

# Runtime ships the standalone server with its traced dependencies.
FROM alpine:3.23 AS runtime
RUN apk add --no-cache nodejs icu-data-full && addgroup -S bun && adduser -S -G bun bun
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
# Owned by `bun` so Next can write its runtime cache (.next/cache: ISR).
COPY --from=build --chown=bun:bun /app/src/frontend/.next/standalone ./
WORKDIR /app/src/frontend
USER bun
EXPOSE 3000
CMD ["node", "server.js"]
