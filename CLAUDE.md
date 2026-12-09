# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Banco de Questões": a personal study app for exam questions (concursos). You can solve questions, run timed simulations ("simulados"), keep an error notebook, get recommended reviews, import questions from TXT/DOCX/PDF, classify them, and see statistics. The UI is bilingual: **English (`en`) is the default**, and **Brazilian Portuguese (`pt-BR`)** can be selected. Code comments are in English; existing test names and the docs stay in pt-BR. Every new user-facing string goes into both catalogs (see *Internationalization* below).

It was exported from ChatGPT Sites and is being moved to the owner's own Cloudflare account (free plan), with Google OAuth instead of ChatGPT sign-in. `docs/infrastructure.md` lists every secret, binding and resource. Reports, guides and metadata from the ChatGPT Sites era (the vinext starter README, the self-hosting guide, the old Worker README, the "P3" step reports, the export origin) are kept for reference in `docs/archive/` and are out of date.

## Commands

Node `>=22.13.0`. The package manager is pinned to **pnpm 11.25.0** with `pnpm-lock.yaml`; don't create a `package-lock.json`.

```sh
npx --yes pnpm@11.25.0 install --frozen-lockfile
npm run dev            # vinext dev server with HMR, port 5173 (portable profile)
npm run build          # Site build -> dist/client + dist/server (dist/server/wrangler.json)
node worker/build.mjs  # API Worker build -> worker/dist/index.js
npm run lint
npm run typecheck      # tsc --noEmit; must report 0 errors; treat any error as a regression
npm test               # = test:site: every tests/*.test.ts except worker-integration
npm run test:worker    # builds the API Worker and runs it in Miniflare with throwaway D1/R2
npm run db:generate    # drizzle-kit migration after editing db/schema.ts
```

Tests use the built-in `node:test` with `--experimental-strip-types`, with no Jest or Vitest. To run one file:

```sh
node --experimental-strip-types --test tests/site-auth.test.ts
node --experimental-strip-types --test --test-name-pattern="Auth: gate" tests/site-auth.test.ts
```

Because types are stripped rather than compiled, test files import relative paths with explicit `.ts` extensions.

**The suite is green on Windows too** (`npm test`: every test passes). Keep it that way: compare paths after normalizing `\` to `/` (as the `tests/persistence.test.ts` loader does), and give Recharts a synthetic container size in JSDOM (`clientWidth`/`clientHeight` in `tests/helpers/statistics-dom.ts`), since JSDOM has no layout. The old snapshot assertions that ran `git show <commit>` or compared source hashes against checkpoints missing from this exported history were retired in Etapa 2; don't reintroduce them. Compare failing test names against a run without your change before calling something a regression. On this machine, run heavy commands (the suite with `--test-concurrency=1`, lint, `tsc`, builds, Playwright) one at a time.

## Local full-stack environment (no production)

The Site on `localhost:5173` talks to a local API Worker on `127.0.0.1:8787` (Miniflare-simulated D1/R2). Locally the proxy uses `BANCO_QUESTOES_API_URL` over HTTP instead of the Service Binding; `lib/server/api-proxy.ts` accepts that URL only for a loopback target **and** a loopback incoming request. Run commands from the repo root; with PowerShell, avoid piping wrangler into `Select-Object -First N`, because it kills the command mid-run.

**One-time setup** (already done on this machine; repeat on a fresh checkout or after deleting `.wrangler/worker-state`):

1. Create the ignored `.dev.vars` (Site, see `frontend.dev.vars.example`) and `worker/.dev.vars` (`API_SHARED_SECRET`, same value as `BANCO_QUESTOES_API_SECRET`). Generate the secrets locally and never print them.
2. Build the API Worker and apply the migrations to the **local** D1. `worker/wrangler.jsonc` sets `migrations_dir: "../drizzle"`, so Wrangler tracks what has already been applied:

```sh
node worker/build.mjs
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --config worker/wrangler.jsonc --persist-to .wrangler/worker-state
```

The local D1 should end with 19 tables (18 app tables + `d1_migrations`).

**Every day**, in two terminals:

```sh
# Terminal 1: API Worker (rebuild first whenever worker/, lib/ or db/ changed)
node worker/build.mjs
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config worker/wrangler.jsonc --local --persist-to .wrangler/worker-state --ip 127.0.0.1 --port 8787 --inspector-port 0

# Terminal 2: Site
npm run dev
```

**Sign in locally** (Playwright included): open `http://localhost:5173/auth/dev-login?return_to=/`, or click "Entrar com conta local de teste" on `/auth/login`. That route exists only over `http` on loopback with `LOCAL_MOCK_AUTH="1"` in `.dev.vars`; anywhere else it returns 404. The session identity is `local@localhost`. To sign out, use the "Sair" button (POST `/auth/logout`).

**Quick checks:** the API banner lists `env.DB (banco-questoes-db-v2)` and `env.MEDIA (banco-questoes-midia-v2)` in mode `local`. `curl http://127.0.0.1:8787/v1/meta` returns 401. Without a session, `/` redirects (302) to `/auth/login` and `/api/*` returns 401. `/auth/google/start` returns 503 locally until Google credentials are set in `.dev.vars`; that is the expected fail-closed behaviour.

## Architecture

```
Browser → Site Worker "banco-questoes" (wrangler.jsonc; entry site/worker.ts)
            ├─ /auth/*  Google OAuth + session cookie (site/auth.ts)
            └─ gate → vinext (app/ pages, app/api/* proxies)
                 → Service Binding API → Worker "banco-questoes-api-v2" (worker/, /v1/*, Bearer)
                      → D1 DB + R2 MEDIA
```

- **Auth gate (`site/worker.ts` + `site/auth.ts`).** The gate wraps `vinext/server/fetch-handler` and runs for every request that reaches the Worker (static assets are served earlier by Workers Assets). It handles `/auth/login`, `/auth/google/start`, `/auth/google/callback`, `/auth/logout`, `/auth/demo` and `/auth/dev-login`. Before the session check, GET/HEAD requests to a legacy Portuguese page route get a 308 to the English one (see *Page routes* below). Every other request needs a valid session, otherwise pages redirect to `/auth/login?return_to=…` and API or non-GET requests get 401. The gate removes any client-sent `x-banco-user-*` or `oai-authenticated-*` header, then sets `x-banco-user-email` and `x-banco-user-role` (`owner` or `demo`) from the verified session, which `getSessionUser()` (`lib/server/session-user.ts`) reads; anything but an explicit `owner` is treated as demo. `site/auth.ts` is pure Web Crypto with injectable `fetch` and `now`, and is tested in `tests/site-auth.test.ts`.
- **Google OAuth.** Authorization Code + PKCE (S256) with a signed `state` cookie (`__Host-banco_oauth`, 10 minutes). The code is exchanged server-side. The id_token claims must have Google's `iss`, `aud = GOOGLE_CLIENT_ID`, a valid `exp`, `email_verified === true`, and an e-mail equal to `ALLOWED_GOOGLE_EMAIL` (case-insensitive). The callback is `<origin>/auth/google/callback`.
- **Session.** `__Host-banco_session` (`HttpOnly; Secure; SameSite=Lax`, 180 days) holds an HMAC-SHA256-signed payload; nothing is stored server-side. Over local http the cookie is named `banco_session`, without `Secure`. Rotating `SESSION_SECRET` revokes every session. Changing `ALLOWED_GOOGLE_EMAIL` revokes the old e-mail's sessions, because the e-mail is re-checked on each request. The payload carries `role`: owner tokens say `owner` (older tokens without a role are owner tokens), demo tokens say `demo` with the fixed identity `demo@demo.invalid` and at most 2 hours of life (see *Demo mode*).
- **`app/api/**/route.ts` are thin proxies.** Every one calls `proxyDomainRequest` (`lib/server/api-proxy.ts`), which requires `getSessionUser()`, rewrites `/api/x` to `/v1/x`, adds `Authorization: Bearer BANCO_QUESTOES_API_SECRET`, and calls `env.API.fetch` (production) or the loopback URL (local). Business logic does not go here.
- **The real domain logic is in `worker/domain/api/**/route.ts`.** These are Next-style handlers taking `NextRequest`, running raw SQL through `getD1()` (`db/index.ts`) and using helpers in `lib/server/*`. `worker/index.ts` checks the timing-safe Bearer token, then dispatches through an explicit **regex route allowlist**. A new endpoint needs a handler in `worker/domain/api/...`, an entry in that table, **and** a proxy file in `app/api/...`.
- **`worker/build.mjs`** bundles with Vite and aliases `next/server` to `worker/shims/next-server.ts`, `@/lib/server/session-user` to `worker/shims/auth.ts` (always "authenticated": the Site gate already checked the session), and `@/lib/server/r2-media` to `worker/r2-native.ts`. Never import those shims into the Site bundle.
- **Deploy order:** deploy the API Worker before a Site version that depends on it. The Site's Service Binding only resolves once `banco-questoes-api-v2` exists. The D1 Free plan allows 50 queries per invocation, which is why bulk endpoints cap batch sizes (for example, 2 import candidates per confirm request, and 40 questions per staging request, each document written in one `db.batch()`, which D1 counts as one query) and the UI splits larger selections (`lib/import-batch.ts`).
- **Data:** the schema is in `db/schema.ts` (Drizzle) and the migrations in `drizzle/` (order in `meta/_journal.json`; applied with `wrangler d1 migrations apply`). Nothing is seeded: a fresh database has no disciplines, and the user creates them (form "Criar disciplina" or Configurações); `db/defaults.ts` only normalizes legacy names. Media binaries live in R2, with their metadata in D1.
- **Frontend:** `app/*/page.tsx` pages are thin and render feature components from `components/<feature>/`, one folder per page named after its route (`practice/`, `mock-exams/`, `notebook/`, `review/`, `bank/`, `import/`, `questions/`, `classify/`, `history/`, `analytics/`, `settings/`, `dashboard/`), with the feature's `.css` next to its component. Cross-feature pieces live in `components/shell/` (app shell, navigation, page heading, toggles), `components/providers/` (i18n and theme), `components/demo/` (demo runtime and context) and `components/shared/` (filters, selects, media, `StudyText`, reading settings, delete dialog). `components/ui/` holds the shadcn primitives in use; add new ones with the shadcn CLI. Pure logic lives in `lib/*.ts` and shared types in `lib/types.ts`. Navigation is defined in `components/shell/app-navigation.ts`, and the "Sair" form lives in the sidebar footer of `components/shell/app-shell.tsx`. The design system is described in *Visual system* below; `docs/archive/p3-01-design-system.md` documents the retired "P3 Tinta Azul" palette and is historical.

## Visual system ("Paper, Carbon & Slate")

- **Tokens** live in `app/globals.css` (`:root` and `.dark`, lowercase 6-digit hex, parsed by `tests/helpers/design-theme.ts`). Light: paper background `#f7f6f2`, white cards, text `#191a18`/`#5c5c56`. Dark: `#111211`/`#181a18`, text `#f0efea`/`#a0a098`. Semantics are desaturated inks (`--success`, `--warning`, `--error` with `-bg`/`-border`).
- **Roles are separate:** `--primary` (carbon `#1c1e1c`, light `#ecebe4` in dark) is only for actions. `--link` (slate `#2b455c` / `#88a8c4`) is for links, focus (`--ring`), the active sidebar item (`--sidebar-primary`) and chart series 2. Selection uses neutral surfaces with a full border; no one-sided accent bars. `--input` is the ≥3:1 control border; `--border` is decorative only.
- **Contrast is enforced by tests:** `tests/design-system.test.ts`, `design-contrast.test.ts` and the `*-design.test.ts` contrast cases require ≥4.5:1 for text/state pairs and ≥3:1 for controls, focus and semantic borders, in both themes. Change a token only together with those tests.
- **Typography is self-hosted** (no font CDN): Adobe Source Serif 4 (headings, statements, passages; `--font-editorial`), Source Sans 3 (UI; `--font-sans`) and Source Code Pro (code; `--font-mono`), as variable latin + latin-ext + greek WOFF2 subsets in `public/fonts/` with `@font-face` in `app/globals.css` (Portuguese accents are in the latin subset; Greek letters such as μ θ π Φ Ω in the greek one; math symbols such as √ ≤ ≈ ∞ → ⊥ ∥ use the system fallback, which renders cleanly). The reading preference (`lib/reading-preferences.ts`) defaults to the serif and points at those tokens. Reading text stops at `70ch`.
- **Code in question text:** statements, passages and comments render through `components/shared/study-text.tsx` (`lib/study-text.ts`), which turns fenced (```) and blank-line-separated 4-space-indented blocks into `<pre><code>` using React text nodes only (never HTML).
- **Login and theme:** `site/auth.ts` repeats the same tokens and fonts. `ThemeProvider` mirrors the next-themes choice into a `theme` cookie so `/auth/login` opens in the app's theme; without it the login follows `prefers-color-scheme`.
- **Charts:** Recharts writes inline tick fills, so axis colours go through the `tick` prop (`var(--muted-foreground)`), not CSS. Never put a percentage `max-width` on `.recharts-wrapper`/`.recharts-surface` (it collapses the chart to 0 px). Demo figures are dimmed in dark via `img[data-figure-paper]`.

## Demo mode (visitor, interactive, saved in the browser)

"Try Demo" on `/auth/login` (pt-BR: "Explorar modo demo") posts to `POST /auth/demo` (same origin only; GET gets 405). It sets the normal session cookie, signed with the same key, holding `role: "demo"` for 2 hours, and redirects to `/`. "Exit demo" in the banner and "Sign out" both use `POST /auth/logout`. A demo visitor who opens `/auth/login` sees the page (only owner sessions skip it), so they can still sign in with Google. The login page sends `Referrer-Policy: same-origin`: with `no-referrer`, Chrome posts the form with `Origin: null`, and `sameOrigin()` (correctly) refuses it with 403.

- **Isolation (security-critical, two layers).** (1) In the browser, `components/demo/demo-runtime.tsx` patches `window.fetch` so same-origin `/api/*` is answered locally; `AppShell` renders it only inside the `demoMode` branch (from the verified SSR session), so owner sessions are never intercepted. (2) On the server, `proxyDomainRequest` (`lib/server/api-proxy.ts`) calls `handleDemoRequest` (`lib/demo/handler.ts`) for every session whose role is not exactly `owner`, **before** it reads the API secret, the Service Binding or the loopback URL. A demo request therefore never reaches the API Worker, D1 or R2, read or write. Every `app/api/**/route.ts` goes through that proxy; keep it that way for new routes. `tests/worker-adapter.test.ts` asserts zero upstream calls for demo and unknown roles and that only the demo branch mounts the runtime.
- **Local workspace (`lib/demo/workspace*.ts`).** One pure in-memory implementation of the API over a `DemoState` (`lib/demo/state.ts`: entities, questions with options and audits, attempts, mock exams, review marks, media rows, imports, candidates, id sequences). `workspace.ts` routes and serves the reads, `workspace-writes.ts` the writes (questions with regrade/annulment and deletion impact, bulk, attempts, review, mock exams, the 8 settings kinds, passages, media, classification, maintenance), `workspace-imports.ts` the import staging (parse, review, create-and-link, confirm), `workspace-core.ts` shared helpers. They reuse the pure `lib/*` logic (`classifyAttempt`, `calculateMetrics`, validators, `parseImportText`, `balancedCounts`…) and mirror the JSON contracts and Portuguese messages of `worker/domain/api/**`, so `localizePayload` translates them. If a real endpoint changes its contract, mirror the change here.
- **Browser storage (`lib/demo/storage.ts`, `lib/demo/client.ts`).** IndexedDB `banco-demo-workspace` (store `state` key `workspace`, store `blobs` keyed by media id for uploaded images), with a memory fallback when IndexedDB is missing or fails. localStorage was rejected: ~5 MB, strings only, synchronous. `createDemoClient` seeds from the dataset on the first visit (or when the saved `version` differs from `DEMO_STATE_VERSION`), reloads the state on each request (so other tabs' changes are seen), serializes requests per tab and saves only when a route reports `changed`. Each browser profile has its own workspace. `<img>` does not go through `fetch`, so `MediaGallery` uses `lib/media-url.ts`: in the demo it shows a `blob:` URL read from the workspace (empty during SSR, so the server is never asked for a local-only image).
- **Server fallback (`lib/demo/handler.ts`).** Only reached when the interceptor is not active (JS not loaded, direct requests). Reads are answered from a freshly seeded state; `POST /api/attempts` is graded and returned with `persisted: false`; every other write and `?impact=1` returns 403 `{ error, code: "DEMO_READ_ONLY" }` in the active locale ("Demo changes are saved only in your browser. Reload the page and try again.").
- **`lib/demo/dataset.ts`**: 15 original questions (Algorithms, Calculus, Discrete Mathematics, Physics), 2 passages, catalog with fictional institutions, an attempt history and 1 finished mock exam scored by `calculateMetrics`. Timestamps are relative to "now". All content is in English; only canonical API values stay in Portuguese. `tests/demo-mode.test.ts` recomputes every answer key (Dijkstra vs. Bellman–Ford, brute-force counts, numeric calculus, the physics numbers) and fails on Portuguese text, so update both together.
- **`lib/demo/media.ts`**: 4 SVG figures generated in code (graph, incline, RC circuit, function plot), each on its own light "paper" background, served by `GET /api/media/:id` with `nosniff` and a sandboxing CSP. The figures use the same numbers as the statements; the tests check the labels.
- **Banner.** `app/layout.tsx` reads the role (`isDemoSession()`) during SSR and passes `demoMode` to `AppShell`, which shows `.shell-demo-banner` (`shell.demoBanner`: changes are saved only in this browser), **Reset demo** (`DemoResetButton`: confirmation dialog, then clears IndexedDB, reseeds and reloads) and **Exit demo**. Tests: `tests/demo-mode.test.ts` (dataset, server layer, banner) and `tests/demo-workspace.test.ts` (local CRUD, practice metrics, mock exams, media, import, persistence on reopen, isolation, reset, interceptor scope).

## Page routes

Page URLs are in English; `lib/routes.ts` holds the canonical paths (`routes`) and the legacy table. `/api/*` and `/auth/*` keep their names.

| Page | Route | Legacy (redirected) |
|---|---|---|
| Dashboard | `/` | — |
| Practice | `/practice` | `/resolver` |
| Mock exams | `/mock-exams`, `/mock-exams/history`, `/mock-exams/[id]` | `/simulados`, `/simulados/historico`, `/simulados/[id]` |
| Error notebook | `/notebook` | `/caderno` |
| Review | `/review` | `/revisao` |
| Bank | `/bank` | `/banco` |
| Import | `/import` | `/importar` |
| New / edit question | `/questions/new`, `/questions/[id]/edit` | `/nova`, `/questoes/[id]/editar` |
| Classify | `/classify` | `/classificar` |
| History | `/history` | `/historico` |
| Analytics | `/analytics` | `/estatisticas` |
| Settings | `/settings` | `/configuracoes` |

The gate (`gateRequest` in `site/auth.ts`) answers a legacy GET/HEAD with a 308 to the canonical path, keeping the query string, before checking the session. `safeReturnTo` maps legacy paths too, so old `/auth/login?return_to=/resolver` links land on `/practice`. A new page needs its folder under `app/`, an entry in `routes` and, if it goes in the sidebar, in `components/shell/app-navigation.ts`. Tested in `tests/legacy-routes.test.ts`.

## Internationalization

- **Catalogs:** `lib/i18n/sections/*.ts` each export `en` and `ptBR: Widen<typeof en>`, so TypeScript requires pt-BR to have exactly the same keys as English. `lib/i18n/en.ts` and `pt-BR.ts` only combine the sections. Components read text through `useI18n()` (`components/providers/i18n-provider.tsx`): `{ locale, t, setLocale, formatDate, formatDateTime, formatNumber, formatPercent }`. Dates and numbers use `en-US` or `pt-BR`.
- **Locale choice:** the `locale` cookie (read in SSR by `lib/i18n/server-locale.ts` for `<html lang>`, metadata and the login page) and `localStorage["banco-locale"]` (synced across tabs through `StorageEvent`). Without either, the app uses English (`lib/i18n/default-locale.ts`). Users switch in Settings → Appearance or with the `EN / PT` toggle in the sidebar.
- **Canonical values never change:** statuses, confidence, results and other values stored in D1 or sent to the API stay in Portuguese (`Ativa`, `Anulada`, `Seguro`, `ACERTO`…). The lists live in `lib/canonical-values.ts` (no imports, pinned by `tests/canonical-values.test.ts`); import them instead of repeating a list. Only the label shown changes, through `enumLabel`, `topicLabel` and `difficultyLabel` (`lib/i18n/labels.ts`). User content (question text, options, passages, names) is never translated.
- **Server messages:** the Worker still writes messages in Portuguese. The proxy forwards the active locale in `x-locale`, and `worker/index.ts` runs JSON responses through `localizePayload` (`lib/i18n/server-messages.ts`), which translates known messages in message fields only. A new server message needs an entry there; `tests/i18n-server-messages.test.ts` fails otherwise. The login page and `/auth/*` use `lib/i18n/login.ts`.
- **Tests:** `createUiLoader` pins the default locale to `pt-BR`, so legacy tests keep matching Portuguese text. i18n tests pass `{ locale: "native" }` (the real English default), or mount with `locale: "en"` in the DOM helpers.

## Testing conventions

- UI tests load the real TSX components with `tests/helpers/ui-module.ts`, which transpiles them with TypeScript and resolves `@/` by hand. They render with `renderToStaticMarkup` and assert in JSDOM. No browser or bundler is involved. Fixtures live in `tests/fixtures/` (paired `*.ts` + `*-engine.json`), and DOM helpers in `tests/helpers/`.
- The import format is documented in `docs/import-prompt.md`. `docs/import-example.txt` is used as a regression fixture.

## Caution

**Never run anything against production without explicit confirmation from the user for that specific action, in the current conversation.** This includes:
- deploys: `wrangler deploy` for the API Worker or the Site, including anything that publishes (a `--dry-run` is fine);
- creating or deleting Cloudflare resources (`wrangler d1 create/delete`, `r2 bucket create/delete`, deleting Workers);
- migrations or SQL against a remote D1: `wrangler d1 execute` / `d1 migrations apply` / `d1 export` without `--local`, or any `--remote`;
- seeds, data imports or bulk writes or deletes against a live API;
- resets or cleanups of D1 or R2 (there is no reset script in the repo: the old one targeted the deleted database and would have wiped every user discipline in v2; write and review a new one before any reset);
- any script or ad-hoc request that calls the deployed API Worker or Site (remote QA, smoke or verification runs);
- changing secrets or vars (`wrangler secret put/delete`).

Approval for one of these actions doesn't carry over to the next one. When unsure whether a command touches production, ask first. Local work (`npm run dev`, Miniflare tests, `--local` D1 commands) needs no confirmation. The Cloudflare MCP connection is read-only by choice; keep it that way.

- `wrangler.jsonc` and `worker/wrangler.jsonc` name the real production Workers, D1 (`banco-questoes-db-v2`) and R2 (`banco-questoes-midia-v2`). They stay local only because of `--local`; never drop it or add `--remote` casually. The old ChatGPT Sites resources (`banco-questoes-db-api`, `banco-questoes-db`, `banco-questoes-imagens`) were deleted on 2026-12-04.
- Secrets go in the ignored `.dev.vars` files locally and in `wrangler secret put` in production; never in code, `wrangler.jsonc` or chat. `backups/` holds local exports of production data and is git-ignored.
