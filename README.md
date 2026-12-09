# Question Bank

A study app for multiple-choice exam questions: practice sessions, timed mock exams, an error notebook and analytics, running entirely on Cloudflare Workers, D1 and R2.

![Next.js 16](https://img.shields.io/badge/Next.js-16.3-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19.2-149eca?logo=react&logoColor=white)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20D1%20%C2%B7%20R2-f38020?logo=cloudflare&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS-4.2-06b6d4?logo=tailwindcss&logoColor=white)

### [Live demo → banco-questoes.gustavoabreudias86.workers.dev](https://banco-questoes.gustavoabreudias86.workers.dev)

Click **Try Demo** on the sign-in page. No account is needed: the demo seeds a sample workspace (15 original Algorithms, Calculus, Discrete Mathematics and Physics questions) into your browser's IndexedDB, and everything you do, including creating questions, importing files and taking mock exams, is saved only there. **Reset demo** restores the initial data.

![Practice session with an RC-circuit figure, editorial typography and answer options](docs/screenshots/hero-practice-light.png)

## Overview

| Feature | What it does |
|---|---|
| **Practice** | Sessions built from combined filters: free-text search (accent- and case-insensitive), subjects, topics and subtopics, plus exam board, institution, exam, role, difficulty, year and attempt history (previously incorrect, marked for review, with comment). The answer is revealed after you confirm, together with how sure you were (confident, unsure, guess). |
| **Timed mock exams** | Automatic or custom block distribution across subjects, an optional timer, the same catalog filters, and a history of finished exams with scores. |
| **Error notebook & review** | The notebook gathers questions answered incorrectly, unsure or as a guess, plus manually flagged ones. The recommended-review queue ranks questions by attempt history, time since the last review, topic mastery and manual flags, with deterministic rules and no AI. |
| **Analytics** | Raw accuracy and a confidence-weighted mastery score, a daily trend chart, strongest and weakest topics, and a breakdown by subject, topic and subtopic. |
| **Bulk import** | TXT, DOCX and PDF files are parsed in the browser (mammoth, pdf.js) into staged candidates. Each candidate is checked for duplicates against the bank (exact normalized match or ≥ 0.92 token similarity) before you review, classify and confirm it. |
| **Bilingual UI** | English by default, Brazilian Portuguese selectable from the sidebar or Settings. Dates and numbers follow the locale, and API error messages are translated on the way out. |
| **Light and dark themes** | One token set (`app/globals.css`) for both themes. The choice is mirrored into a cookie, so even the sign-in page opens in the right theme. |

## Architecture

```mermaid
flowchart LR
    B["Browser"]
    subgraph SITE["Site Worker · banco-questoes"]
        G["Auth gate<br/>Google OAuth (PKCE) + signed session cookie"]
        V["vinext app (Next.js App Router)<br/>pages + /api/* proxies"]
        G --> V
    end
    subgraph API["API Worker · banco-questoes-api-v2<br/>no public URL (workers_dev: false)"]
        R["Route allowlist<br/>/v1/* domain handlers"]
    end
    D1[("Cloudflare D1<br/>SQLite")]
    R2[("Cloudflare R2<br/>question images")]
    IDB[("IndexedDB<br/>demo workspace")]

    B -->|HTTPS| G
    V -->|"Service Binding<br/>+ Bearer secret (timing-safe check)"| R
    R --> D1
    R --> R2
    B -.->|"demo session: /api/* answered in the browser"| IDB
```

- **Site Worker** (`site/worker.ts`, `site/auth.ts`). Every request that is not a static asset passes the gate. It handles Google sign-in (Authorization Code + PKCE, signed `state` cookie, e-mail allowlist), verifies an HMAC-signed session cookie, strips any client-sent identity headers and sets trusted ones. Pages without a session redirect to sign-in, and API calls get `401`.
- **Proxies** (`app/api/**/route.ts`) contain no business logic. Each one rewrites `/api/x` to `/v1/x`, adds the shared Bearer secret and calls the API Worker through the Service Binding.
- **API Worker** (`worker/`) checks the Bearer token with a constant-time comparison, then dispatches through an explicit regex allowlist of routes to handlers in `worker/domain/api/**`, which run SQL against D1 and store image binaries in R2.
- **Demo mode** is a separate branch. A demo session never reaches the API Worker (see below).

## Engineering highlights

- **A private API with no public route.** `worker/wrangler.jsonc` sets `workers_dev: false` and `preview_urls: false`, so the API Worker is reachable only through the Site's Service Binding. The Site validates the session first. The API still requires the Bearer secret, compared in constant time.
- **Raw SQL on D1, Drizzle only for the schema.** `db/schema.ts` and `drizzle-kit` generate the migrations in `drizzle/`. At runtime the handlers use the D1 binding directly with prepared statements, and no handler imports `drizzle-orm`.
- **Built around D1 Free-plan limits:**
  - *100 bound parameters per query:* ID lists and catalog filters are passed as one JSON parameter and expanded in SQL with `IN (SELECT value FROM json_each(?))`, so a filter costs one parameter however many values it holds.
  - *50 queries per invocation:* each imported document is staged with a single `db.batch()`, which D1 counts as one query and runs as one transaction. Rows inside the batch reference their parent through `(SELECT MAX(id) …)` subqueries, because `last_insert_rowid()` changes with every inserted row, options included. Requests are capped at 40 staged questions and 2 confirmations, and the UI splits larger selections into batches (`lib/import-batch.ts`).
- **Demo parity in the browser.** `lib/demo/` re-implements the API over an in-memory state persisted to IndexedDB. It reuses the same pure grading, metrics, validation and import-parsing modules, and mirrors the API's JSON contracts and error messages, so the UI and localization behave identically. Isolation has two layers. In the browser, a `fetch` interceptor is mounted only for demo sessions. On the server, the proxy answers every non-owner session from the demo layer before it touches the API secret or the Service Binding. Tests assert zero upstream calls for demo and unknown roles.
- **No third-party font or asset CDN.** Source Serif 4, Source Sans 3 and Source Code Pro are self-hosted as variable WOFF2 subsets (latin, latin-ext and greek) in `public/fonts/`.
- **Contrast enforced by tests.** Design-system tests parse the theme tokens and require ≥ 4.5:1 for text and state pairs and ≥ 3:1 for control borders, focus rings and semantic borders, in both themes.
- **Safe rendering of question content.** Statements, passages and comments go through `StudyText` (`components/shared/study-text.tsx`), which builds code blocks and paragraphs from React text nodes only. User content never goes through `dangerouslySetInnerHTML`.
- **Signature-checked uploads.** Images bound for R2 must match their declared type by magic bytes (PNG header, JPEG `FF D8 FF`, `RIFF…WEBP`), extension and an 8 MB limit (`lib/media-validation.ts`). Served media carry `nosniff`.

## Visual tour

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/analytics-dark.png" alt="Analytics in dark theme: overview metrics, raw and mastery trend chart, topics in focus"><br><sub><b>Analytics</b> (dark): overview metrics, daily trend and topics in focus</sub></td>
    <td width="50%"><img src="docs/screenshots/mock-exams-light.png" alt="Mock exam setup: distribution, subjects, timer, catalog filters and attempt history"><br><sub><b>Mock exams</b>: distribution, timer, catalog filters and attempt history</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/question-bank-light.png" alt="Question bank: search, status and comment filters, question list with actions"><br><sub><b>Question bank</b>: search, filters and the question list</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/mobile-practice-dark.png" width="260" alt="Practice session on a 390 px wide phone in dark theme"><br><sub><b>Mobile</b> (dark, 390 px): practice session with figure and options</sub></td>
  </tr>
</table>

## Tech stack & quality

| Layer | Technology |
|---|---|
| Framework | Next.js 16.3.4 App Router on [vinext](https://github.com/cloudflare/vinext) 1.0.0-beta.5 (Vite 8.0.13) |
| UI | React 19.2.6, Tailwind CSS 4.2.1, Radix UI primitives (shadcn/ui), lucide-react, Recharts 3, sonner |
| Runtime | Cloudflare Workers (Wrangler 4.92.0), Service Bindings, D1, R2 |
| Data | Drizzle Kit 0.31.10 for schema and migrations; raw SQL at runtime |
| Import | mammoth (DOCX), pdfjs-dist (PDF) |
| Language & tooling | TypeScript 5.9.3, ESLint 9, Node.js ≥ 22.13, pnpm 11.25.0 |

| Check | Result |
|---|---|
| `npm test`: Site suite (`node:test` with type stripping, JSDOM) | 824 tests passing |
| `npm run test:worker`: API Worker integration in Miniflare with throwaway D1/R2 | 23 tests passing |
| `npm run typecheck` (`tsc --noEmit`) | 0 errors |
| `npm run lint` | clean |

## Local development & deployment

Requirements: Node.js ≥ 22.13.0 and pnpm 11.25.0 (pinned with `pnpm-lock.yaml`).

```sh
npx --yes pnpm@11.25.0 install --frozen-lockfile
```

1. Create the git-ignored env files from the templates (no real values are committed):
   - `.dev.vars` from `frontend.dev.vars.example` (Site: local API URL, shared secret, session secret, `LOCAL_MOCK_AUTH="1"`);
   - `worker/.dev.vars` from `worker/dev.vars.example` (`API_SHARED_SECRET`, the same value as the Site's `BANCO_QUESTOES_API_SECRET`).
2. Build the API Worker and apply the migrations to a **local** D1:

   ```sh
   node worker/build.mjs
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --config worker/wrangler.jsonc --persist-to .wrangler/worker-state
   ```

3. Run both Workers, in two terminals:

   ```sh
   # API Worker on 127.0.0.1:8787 (Miniflare D1/R2)
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config worker/wrangler.jsonc --local --persist-to .wrangler/worker-state --ip 127.0.0.1 --port 8787 --inspector-port 0

   # Site on http://localhost:5173
   npm run dev
   ```

4. Sign in locally at `http://localhost:5173/auth/dev-login?return_to=/`. This route exists only over loopback HTTP with `LOCAL_MOCK_AUTH="1"`, and returns 404 anywhere else. **Try Demo** works locally too.

Tests and builds:

```sh
npm test                 # Site suite
npm run test:worker      # builds the API Worker and runs it in Miniflare
npm run typecheck
npm run lint
npm run build            # Site → dist/client + dist/server (dist/server/wrangler.json)
node worker/build.mjs    # API Worker → worker/dist/index.js
npm run db:generate      # new migration after editing db/schema.ts
```

**Deployment order: API Worker first, then the Site.** The Site's Service Binding resolves only once `banco-questoes-api-v2` exists, and a new Site version may depend on new API routes.

1. API Worker: `node worker/build.mjs`, apply any new migrations with `wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc`, then `wrangler deploy --config worker/wrangler.jsonc`.
2. Site: `npm run build`, then `wrangler deploy --config dist/server/wrangler.json`.

Production secrets are set with `wrangler secret put`, never in config: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `ALLOWED_GOOGLE_EMAIL` and `BANCO_QUESTOES_API_SECRET` on the Site, and `API_SHARED_SECRET` on the API Worker. See `docs/infrastructure.md` for every binding and resource, and `CLAUDE.md` for the full architecture notes and conventions.
