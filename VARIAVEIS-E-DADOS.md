# Variáveis, bindings e dados

Hospedagem na conta Cloudflare do dono, com dois Workers:

```text
Navegador → Site "banco-questoes" (https://banco-questoes.gustavoabreudias86.workers.dev)
          → Service Binding API → Worker "banco-questoes-api-v2" (sem URL pública)
          → D1 banco-questoes-db-v2 (DB) + R2 banco-questoes-midia-v2 (MEDIA)
```

## Site (`wrangler.jsonc` na raiz)

Todos os valores abaixo são **secrets** (`wrangler secret put NOME`), nunca colocados em `wrangler.jsonc` nem no repositório.

| Nome | Finalidade |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client ID do OAuth 2.0 (tipo "Web application") no Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Client secret do mesmo cliente OAuth. |
| `SESSION_SECRET` | Chave HMAC (mín. 32 caracteres) que assina o cookie de sessão. Trocar o valor derruba todas as sessões. |
| `ALLOWED_GOOGLE_EMAIL` | Único e-mail Google com acesso. Exige `email_verified === true`. Trocar o valor derruba as sessões do e-mail antigo. |
| `BANCO_QUESTOES_API_SECRET` | Segredo compartilhado com a API; deve ser igual a `API_SHARED_SECRET`. |

| Binding | Tipo | Destino |
| --- | --- | --- |
| `API` | Service Binding | Worker `banco-questoes-api-v2` |

Callback a cadastrar no Google Cloud Console (Authorized redirect URIs):
`https://banco-questoes.gustavoabreudias86.workers.dev/auth/google/callback`

Somente no `.dev.vars` local (nunca em produção):

| Nome | Finalidade |
| --- | --- |
| `BANCO_QUESTOES_API_URL` | `http://127.0.0.1:8787/`: o proxy usa o Worker local por HTTP em vez do Service Binding. Só é aceito quando o próprio pedido chega por loopback. |
| `LOCAL_MOCK_AUTH` | `"1"` habilita `/auth/dev-login` (login simulado para o Playwright), apenas em `http://localhost` / `127.0.0.1`. |

## Worker de API (`worker/wrangler.jsonc`)

| Nome | Tipo | Recurso |
| --- | --- | --- |
| `API_SHARED_SECRET` | Secret | Igual a `BANCO_QUESTOES_API_SECRET` do Site. |
| `DB` | Binding D1 | `banco-questoes-db-v2`, UUID `020852a6-a2e0-4f25-ac6d-d32a6bdf8bf3`, região ENAM (criado em 04/12/2026). |
| `MEDIA` | Binding R2 | Bucket privado `banco-questoes-midia-v2`, location hint ENAM (criado em 04/12/2026). |

`workers_dev: false`: a API não tem URL pública e só responde a quem tem o binding e o Bearer correto.

## Recursos antigos (ChatGPT Sites): apagados em 04/12/2026

Worker `banco-questoes-db-api`, D1 `banco-questoes-db` (`f134e9ca-a9b6-4dc4-a3e2-d8e58c179b5a`) e R2 `banco-questoes-imagens` (21 imagens) foram apagados a pedido do dono; a nova instalação começa com dados zerados. Resta apenas o backup local do D1 antigo em `backups/d1-antigo-20261204.sql` (ignorado pelo Git); as imagens antigas não têm cópia.

## Dados fora do repositório

- Registros do D1 e objetos do R2.
- Secrets e configuração de acesso.
- Preferências salvas no navegador de cada dispositivo.

`db/schema.ts` e `drizzle/` definem a estrutura do banco; não são backup dos registros.
