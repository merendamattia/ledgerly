# Development

[Documentation index](README.md) · [Contribution process](../CONTRIBUTING.md)

Ledgerly uses Bun workspaces with a root `bun.lock`. Bun **1.4** or newer is required; CI pins **1.4.5**.
Application dependencies are installed with Bun; Python is used only for Git hooks.

The frontend vendors shadcn 4.11.0's `dist/tailwind.css` with its MIT notice in
`src/frontend/src/app/shadcn.css`. Refresh both together when updating the style.
Keep the ReUI patches when refreshing registry components. Ledgerly uses the chip row
and plain field list. The advanced builder, drag handlers and virtual field list are omitted.

## Local setup

Requirements: Bun, Docker with Compose, and Git. Run these from the repository root:

```bash
cp .env.example src/backend/.env
```

Edit that local file before starting. The example is a template, not a working local configuration:
set `DATABASE_URL` to your local Compose PostgreSQL instance (host port **5432**, database/user
`ledgerly`, password matching the local Compose file), and `REDIS_URL` to `redis://localhost:6380`.
Set `BETTER_AUTH_URL` to `http://localhost:3001`, `FRONTEND_URL` to `http://localhost:3000`,
and choose your own `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `BETTER_AUTH_SECRET` and `CRON_SECRET`.
Use a strong random auth secret (at least 32 characters) and a password/cron secret of at least
8 characters. Keep credentials out of Git.

```bash
docker compose up -d
bun install --frozen-lockfile
bun run db:generate
bun run db:migrate
bun run db:seed
bun run dev
```

Coding-agent skills are not committed: `skills-lock.json` pins them and `.claude/skills` is a
symlink to `.agents/skills`, so Codex and Claude Code read the same files. Restore them after
cloning, and update them with `bunx skills update -p -y`:

```bash
bunx skills install --agent codex -y
```

The frontend is at <http://localhost:3000> and backend at <http://localhost:3001>.
`bun run dev` starts the backend, BullMQ workers and frontend. Sign in with your configured admin
credentials; see [Getting started](getting-started.md) for onboarding and financial records.
The frontend defaults to the local backend; if overriding public frontend settings, configure
`src/frontend/.env.local`. A backend-only environment file is not loaded by the frontend.

OpenAI is needed for Wallet normalization, not for ordinary
manual bookkeeping. Configure it on the worker as described in [Deployment](deployment.md).

## Commands and migrations

| Root command | Purpose |
| --- | --- |
| `bun run dev` | Backend + worker + frontend |
| `bun run dev:backend` | Backend only |
| `bun run dev:frontend` | Frontend only |
| `bun run dev:worker` | BullMQ workers only |
| `bun run db:generate` | Generate Prisma client (also needed by frontend RPC types) |
| `bun run db:migrate` | Create/apply development migrations |
| `bun run db:deploy` | Apply committed migrations |
| `bun run db:seed` | Seed system cron definitions idempotently |
| `bun run typecheck` | Backend TypeScript check |
| `bun run lint` | Frontend ESLint |
| `bun run test` | Both workspace test suites |
| `bun run verify` | Typecheck, lint and tests |
| `bun run check` | Repository checks on every tracked file (same script as the git hooks) |
| `bun run build` | Both workspace builds; Next.js also checks frontend types |
| `bun run docker:build` | Production images with the capped builder below |

Database changes must use committed Prisma migrations, never `db push`. Prisma 7 uses the pg
adapter in `core/db.ts`; the connection URL is configured in `src/backend/prisma.config.ts`.
The seed provisions cron definitions; backend bootstrap provisions the admin and user defaults.

## Validation

Install dependencies and generate Prisma before the first check. Tests are colocated with code
as `*.test.ts` and `*.test.tsx`. Use one relevant behavior regression test for non-trivial changes,
then reproduce the applicable CI checks before pushing:

```bash
bun run check
bun run db:deploy
bun run verify
bun run build
```

Run against an isolated local test database and Redis, never production. Export the environment
required by [CI](../.github/workflows/ci.yml): `DATABASE_URL`, `REDIS_URL`, `BETTER_AUTH_SECRET`,
`BETTER_AUTH_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CRON_SECRET`, `FRONTEND_URL`, `PORT`, and
frontend `NEXT_PUBLIC_API_URL`. Use local test credentials and URLs. CI uses PostgreSQL 17 and
Redis 7; its Redis host port is **6379**, whereas local Compose exposes **6380**.

The CI backend job generates Prisma, deploys migrations, typechecks, tests and builds.
The frontend job generates Prisma, lints, tests and builds. The separate
[checks workflow](../.github/workflows/conventional-commits-check.yaml) runs `bun run check` and
validates Conventional Commits.

The toolchain is Bun only: no Node, npm or Python. Scripts run Next.js, ESLint, Prisma and `tsc` with
`bun --bun`. Git hooks live in `.githooks/` (wired by `bun install` through the root `prepare` script):
`pre-commit` runs [`scripts/check.ts`](../scripts/check.ts) on staged files (whitespace, final newline,
YAML/JSON, conflict markers, files over 500 KB, ESLint, backend `tsc`), and `commit-msg` checks the
Conventional Commit subject.

Also exercise the affected API or UI path: authenticate where necessary, confirm actual responses,
and check for validation/client contract mismatches rather than treating an empty screen as success.
For visible UI changes, check desktop/mobile layouts, interactions, errors and console output.
For documentation, check relative links, image paths, anchors and rendered desktop/mobile navigation.

## Container builds

When Dockerfiles or Compose change, build both images with repository-root context, matching the
[image workflow](../.github/workflows/check-docker-image.yaml):

```bash
docker build -f src/backend/Dockerfile .
docker build -f src/frontend/Dockerfile --build-arg NEXT_PUBLIC_API_URL=http://localhost:3001 .
```

Both production images run as the non-root `bun` user. Bun builds both workspaces.
The API and worker share a Bun Alpine image with OpenSSL, the generated PostgreSQL
client and Prisma's migration engine. Use the development workspace for Prisma Studio,
client generation and local database tooling. The API applies migrations and seeds before
the worker starts. After dependency upgrades, verify deploy, seed and worker startup
against fresh PostgreSQL and Redis instances.

The frontend runs the Next.js standalone server on Alpine Node.js with full ICU data for
Italian and English. Compress public images before committing them. Runtime image
optimization is disabled so the image can omit Sharp and its native libraries.

For local/CI Compose builds, create the capped BuildKit builder once:

```bash
docker buildx create --name ledgerly-max3 --driver docker-container \
  --buildkitd-config docker/buildkitd.toml --use --bootstrap
bun run docker:build
```

The builder caps solver parallelism at three and the root script caps concurrent Compose service
build calls at three. See [Deployment](deployment.md) for runtime configuration and operations.
