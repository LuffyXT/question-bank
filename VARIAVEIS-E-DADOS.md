# Variáveis, bindings e dados

## Variáveis usadas pelo frontend

| Nome | Tipo | Finalidade |
| --- | --- | --- |
| `BANCO_QUESTOES_API_URL` | Configuração server-side | URL HTTPS base do Worker, sem caminho extra. Deve corresponder ao hostname permitido em `lib/server/banco-api.ts`. |
| `BANCO_QUESTOES_API_SECRET` | Secret server-side | Segredo compartilhado para o proxy acessar o Worker; deve corresponder a `API_SHARED_SECRET`. |
| `CF_ACCESS_TEAM_DOMAIN` | Configuração server-side | Domínio da equipe Zero Trust, ex.: `minha-equipe.cloudflareaccess.com`. |
| `CF_ACCESS_AUD` | Configuração server-side | Application Audience (AUD) Tag da aplicação do Cloudflare Access. |
| `AUTH_ALLOWED_EMAILS` | Configuração server-side (opcional) | E-mails liberados, separados por vírgula. |
| `AUTH_DEV_EMAIL` | Somente desenvolvimento local | Usuário simulado em `pnpm dev`; ignorado em produção. |

Não use prefixos públicos como `NEXT_PUBLIC_` para esses secrets e não os inclua no código do navegador.

## Worker de domínio

| Nome | Tipo | Recurso original do checkpoint |
| --- | --- | --- |
| `API_SHARED_SECRET` | Secret | Não incluído no ZIP. |
| `DB` | Binding D1 | `banco-questoes-db`, UUID `f134e9ca-a9b6-4dc4-a3e2-d8e58c179b5a`. |
| `MEDIA` | Binding R2 | Bucket `banco-questoes-imagens`. |

URL original: `https://banco-questoes-db-api.gustavoabreudias86.workers.dev`.
Nome original: `banco-questoes-db-api`.
Esses nomes, URLs e UUIDs são identificadores de recursos, não credenciais de acesso.

O Worker exige Bearer auth, atendida pelo backend do frontend. Não coloque o segredo em chamadas diretas do navegador.

O código também contém helpers legados com referências a variáveis de API Cloudflare e credenciais S3/R2. A arquitetura publicada usa o proxy no Site e os bindings nativos DB/MEDIA no Worker. Não crie/revele todas as credenciais citadas no código apenas por vê-las nos arquivos; confira o caminho realmente usado por sua instalação.

## Dados que permanecem fora do ZIP

- Registros de questões, alternativas, tentativas, simulados, classificações, entidades e demais tabelas do D1.
- Objetos de mídia do R2, incluindo imagens anexadas a questões/textos-base/importações.
- Variáveis secretas e configurações de acesso da hospedagem.
- Preferências locais já salvas no navegador de cada dispositivo.

Os arquivos `db/schema.ts` e `drizzle/` preservam a definição estrutural do banco; não são um backup dos registros. `public/` contém os assets versionados do aplicativo, não todo o conteúdo de mídia do R2.

Nenhum dado real foi consultado ou exportado para montar este pacote. Nenhuma credencial remota foi copiada. Para manter os dados atuais, você pode continuar utilizando o D1/R2 e o Worker existentes, desde que a nova hospedagem tenha a autenticação e configuração adequadas.
