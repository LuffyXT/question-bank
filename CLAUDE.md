# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Banco de Questões": a personal study app for exam questions (concursos). You can solve questions, run timed simulations ("simulados"), keep an error notebook, get recommended reviews, import questions from TXT/DOCX/PDF, classify them, and see statistics. All UI text, error messages, tests and docs are in **Brazilian Portuguese**; keep new user-facing strings in pt-BR.

The code was exported from ChatGPT Sites (see `ORIGEM.json`, `GUIA-HOSPEDAGEM.md`, `VARIAVEIS-E-DADOS.md`). `README.md` is mostly the generic vinext starter README. Its notes on execution profiles, SIWC auth headers and local D1 migrations still apply, but its "`db/schema.ts` starts empty" shape section is out of date.

## Commands

Node `>=22.13.0`. The package manager is pinned to **pnpm 11.25.0** with `pnpm-lock.yaml`. The untracked `package-lock.json` came from an npm install and is not the canonical lockfile.

```sh
npx --yes pnpm@11.25.0 install --frozen-lockfile
npm run dev            # vinext dev server with HMR, port 5173 (portable profile)
npm run build          # Site build -> dist/client + dist/server
node worker/build.mjs  # Worker build -> worker/dist/index.js
npm start              # run the built Site Worker locally via Wrangler (.wrangler/state)
npm run lint
npx tsc --noEmit       # historically has ~161 pre-existing diagnostics (exit 2); don't treat as a regression signal
npm test               # = test:site: every tests/*.test.ts except worker-integration
npm run test:worker    # builds the Worker and runs it in Miniflare with throwaway D1/R2
npm run db:generate    # drizzle-kit migration after editing db/schema.ts
```

Tests use the built-in `node:test` with `--experimental-strip-types`, with no Jest or Vitest. To run one file:

```sh
node --experimental-strip-types --test tests/dashboard.test.ts
node --experimental-strip-types --test --test-name-pattern="Dashboard preserva" tests/dashboard.test.ts
```

Because types are stripped rather than compiled, test files import relative paths with explicit `.ts` extensions.

## Local full-stack environment (no production)

The frontend on `localhost:5173` talks to a local Worker on `127.0.0.1:8787`, which uses Miniflare-simulated D1 and R2. `lib/server/banco-api.ts` accepts an `http` loopback Worker only when the incoming request also arrived on loopback, so this setup cannot be used by the hosted Site. Run the commands from the repo root in Git Bash; the `node ...` lines also work in PowerShell.

**One-time setup** (already done on this machine; repeat only on a fresh checkout or after deleting `.wrangler/worker-state`):

```sh
# 1. Local-only shared secret in both ignored .dev.vars files
S=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
printf 'BANCO_QUESTOES_API_URL="http://127.0.0.1:8787/"\nBANCO_QUESTOES_API_SECRET="%s"\n' "$S" > .dev.vars
printf 'API_SHARED_SECRET="%s"\n' "$S" > worker/.dev.vars

# 2. Build the Worker, then apply every migration to the LOCAL D1 only (always pass --local)
node worker/build.mjs
for tag in $(node -e "require('./drizzle/meta/_journal.json').entries.forEach(e=>console.log(e.tag))"); do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local \
    --config worker/wrangler.jsonc --persist-to .wrangler/worker-state --file "drizzle/$tag.sql"
done
```

Each migration must print `Resource location: local`. Apply only migrations that haven't run yet; replaying one fails.

**Every day**, in two terminals:

```sh
# Terminal 1: local Worker (rebuild first whenever worker/, lib/ or db/ changed)
node worker/build.mjs
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config worker/wrangler.jsonc --local --persist-to .wrangler/worker-state --ip 127.0.0.1 --port 8787 --inspector-port 0

# Terminal 2: frontend
npm run dev
```

Then sign in with the mock account at `http://localhost:5173/signin-with-chatgpt?return_to=/` (sign out: `/signout-with-chatgpt?return_to=/`).

**Quick checks:**
- The Worker banner lists `env.DB` and `env.MEDIA` in mode `local`. `curl http://127.0.0.1:8787/v1/meta` returns 401.
- The frontend log prints `Using secrets defined in .dev.vars`.
- `/api/*` returns 401 when you're not signed in, and 503 when the Worker is down or `.dev.vars` is missing.

**Notes:**
- `worker/wrangler.jsonc` names the real production resources. It stays local only because of `wrangler dev --local` and `d1 execute --local`. Never drop `--local`, and never add `--remote`.
- The frontend reads `.dev.vars` only at startup, so restart `npm run dev` after editing it.
- The local database starts empty. Disciplines are seeded lazily on first use, and any questions you create live only in `.wrangler/worker-state`.

## Architecture

There are two separately built and deployed Cloudflare Workers:

```
Browser → Site (vinext/React, app/ pages + app/api/* routes)
        → private domain Worker (worker/, /v1/* routes, Bearer auth)
        → D1 (binding DB) + R2 (binding MEDIA)
```

- **`app/api/**/route.ts` are thin proxies.** Every one calls `proxyDomainRequest` in `lib/server/banco-api.ts`. The proxy requires a signed-in ChatGPT user (`app/chatgpt-auth.ts`), rewrites `/api/x` to `/v1/x`, and forwards the request to the Worker with `BANCO_QUESTOES_API_SECRET`. The Worker hostname is hard-coded in `WORKER_HOST`, so changing the URL env var alone gets rejected. Business logic does not go here.
- **The real domain logic is in `worker/domain/api/**/route.ts`.** These are Next-style handlers that take `NextRequest` and return `NextResponse`, and they run raw SQL through `getD1()` (`db/index.ts`). They rely on helpers in `lib/server/*` (questions, imports, media, statistics, simulations, deletion, and so on).
- **`worker/index.ts`** checks a timing-safe Bearer token (`API_SHARED_SECRET`), then dispatches through an explicit **regex route allowlist**. A new endpoint needs a handler in `worker/domain/api/...`, an entry in that route table, **and** a proxy file in `app/api/...`. The Worker rebuilds the request with the original `/api/...` URL and the Site origin, so the handlers behave as they would inside Next.
- **`worker/build.mjs`** bundles with Vite and aliases `next/server` to `worker/shims/next-server.ts`, `@/app/chatgpt-auth` to `worker/shims/auth.ts` (always "authenticated"), and `@/lib/server/r2-media` to `worker/r2-native.ts`. Never import those shims into the Site bundle.
- **Deploy order:** when a Site change depends on new Worker behaviour, the Worker must be deployed first (see `worker/README.md`). Deploy with `--keep-vars`. The remote D1 already has every migration and seed applied, so never re-run migrations or seeds on deploy. A D1 Free-plan limit (50 queries per invocation) is why the bulk endpoints cap batch sizes, for example 2 import candidates per request. The UI splits larger selections into chunks (`lib/import-batch.ts`).
- **Data:** the schema is in `db/schema.ts` (Drizzle), the migrations are in `drizzle/` (order in `meta/_journal.json`), and default disciplines are seeded lazily by `db/defaults.ts`. Media binaries go to R2, with metadata in D1.
- **Frontend:** the pages in `app/*/page.tsx` are thin and render feature components from `components/` (each feature has its own `.css` file, e.g. `question-bank.css`). `components/ui/` holds shadcn primitives. Pure, testable logic lives in `lib/*.ts` (parsers, selection, metrics, validation), and shared types are in `lib/types.ts`. Navigation is defined in `components/app-navigation.ts`. The design system is "P3 Tinta Azul" (`docs/design-system-p3-etapa1.md`), and the `*-design.test.ts` / `design-contrast.test.ts` tests check it by asserting on CSS tokens and contrast.

## Testing conventions

- UI tests load the real TSX components with `tests/helpers/ui-module.ts`, which transpiles them with TypeScript and resolves `@/` by hand. They render with `renderToStaticMarkup` and run assertions in JSDOM. No browser or bundler is involved. Fixtures live in `tests/fixtures/` (paired `*.ts` + `*-engine.json`), and DOM helpers live in `tests/helpers/`.
- The import format is documented in `docs/prompt-mestre-importacao.md`. `docs/exemplo-importacao.txt` is used as a regression fixture.

## Caution

**Never run anything against production without explicit confirmation from the user for that specific action, in the current conversation.** This includes:
- deploys: `wrangler deploy` for the Worker or the Site, including anything that publishes (a `--dry-run` is fine);
- migrations or SQL against the remote D1: `wrangler d1 execute` / `d1 migrations apply` without `--local`, or any `--remote`;
- seeds, data imports or bulk writes or deletes against the live Worker API;
- resets or cleanups of D1 or R2, including `scripts/production-reset*.sql`;
- the remote QA and verification scripts (`scripts/qa-worker-remote.mjs`, `scripts/verify-remote-worker.mjs`);
- changing Worker secrets or vars (`wrangler secret put`, deploying without `--keep-vars`).

Approval for one of these actions doesn't carry over to the next one. When unsure whether a command touches production, ask first. Local work (`npm run dev`, `npm start`, Miniflare tests, `d1 execute --local`) needs no confirmation.

- `scripts/production-reset*.sql`, `scripts/qa-worker-remote.mjs` and `scripts/verify-remote-worker.mjs` are historical utilities that can touch real remote data. Don't run them as part of routine work.
- `worker/wrangler.jsonc` points at the real production Worker, D1 and R2 resources.
- Secrets go in `.dev.vars`-style files (see `frontend.dev.vars.example` and `worker.dev.vars.example`), never in code.
