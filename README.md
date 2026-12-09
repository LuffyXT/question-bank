# Banco de Questões

A personal study app for exam questions: practice, timed mock exams, an error notebook, recommended reviews, question import (TXT/DOCX/PDF), classification and analytics. The interface is in English by default, with Brazilian Portuguese available.

It runs on Cloudflare Workers: a Site Worker (vinext, Google OAuth gate) in front of a private API Worker with D1 and R2.

- `CLAUDE.md`: architecture, commands, local full-stack setup, testing conventions and production safety rules.
- `docs/infrastructure.md`: Workers, bindings, secrets and data resources.
- `docs/import-prompt.md` and `docs/import-example.txt`: the question import format.
- `docs/archive/`: historical reports and guides, kept for reference.

```sh
npx --yes pnpm@11.25.0 install --frozen-lockfile
npm run dev     # Site on http://localhost:5173 (see CLAUDE.md for the local API Worker)
npm test
```
