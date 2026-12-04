# Guia para hospedar por conta própria

> **Histórico.** Este guia descreve a exportação do ChatGPT Sites. A hospedagem atual é a conta Cloudflare do dono (Site `banco-questoes` + API `banco-questoes-api-v2` por Service Binding, login Google OAuth): veja `VARIAVEIS-E-DADOS.md` e `CLAUDE.md`.

Este guia descreve o código exportado; não executa nenhuma ação na sua conta. O destino de hospedagem ainda não foi escolhido. Não se trata de uma versão já portada e homologada fora do ChatGPT Sites.

## 1. Arquitetura atual

```text
Navegador → Site (Vinext/React e rotas /api)
          → Worker privado (rotas /v1)
          → DB: Cloudflare D1
          → MEDIA: Cloudflare R2
```

O frontend possui telas em `projeto/app/`, componentes em `projeto/components/` e estilos P3. As rotas `projeto/app/api/` usam `projeto/lib/server/banco-api.ts` para encaminhar operações ao Worker. O Worker está em `projeto/worker/` e usa os bindings nativos `DB` e `MEDIA`.

O runtime utiliza `cloudflare:workers`. Portanto, a configuração atual não é um frontend HTML estático nem um servidor Node genérico pronto para qualquer hospedagem. Cloudflare Workers é o alvo atual do build. Para outro runtime, será necessário portar os acessos ao ambiente, ao banco/arquivos e a configuração de build.

## 2. Instalar e abrir o projeto localmente

Pré-requisitos declarados pelo repositório: Node.js `>=22.13.0` e pnpm `11.25.0`. Respeite também os requisitos de runtime dessa versão do pnpm. O lockfile é `pnpm-lock.yaml`; use o gerenciador e a versão fixados em `package.json`.

No PowerShell, entre em `projeto/` e execute:

```powershell
npx --yes pnpm@11.25.0 install --frozen-lockfile
npx --yes pnpm@11.25.0 dev
```

Use o endereço local mostrado no terminal. Sem seleção local de perfil, `scripts/execution-profile.mjs` usa o perfil `portable`. O script `dev` inicia o desenvolvimento local em porta 5173 por padrão.

O modo local fornece uma simulação de login limitada a loopback. O caminho é `/signin-with-chatgpt?return_to=/`. Isso é um recurso de desenvolvimento; não substitui autenticação de produção e não é incluído no build de produção.

Para as rotas de dados funcionarem, configure o backend e as variáveis indicadas em `VARIAVEIS-E-DADOS.md`. Instalar e iniciar o frontend não copia nem cria os dados do D1/R2.

## 3. Configurar o ambiente de desenvolvimento

Há modelos em `hospedagem/exemplos/`. Os modelos são somente referência e não são carregados automaticamente pelo projeto.

- Frontend: `BANCO_QUESTOES_API_URL` e `BANCO_QUESTOES_API_SECRET` no ambiente server-side do frontend.
- Worker: `API_SHARED_SECRET`, binding `DB` e binding `MEDIA`.

Para desenvolvimento com Wrangler/Vite, use o mecanismo de variáveis locais suportado pelo runtime, normalmente `.dev.vars` no diretório de configuração correspondente. O frontend e o Worker têm ambientes separados. Os nomes dos arquivos de exemplo foram escolhidos para evitar que sejam carregados como configuração real sem edição.

O código de `lib/server/banco-api.ts` aceita somente o hostname original do Worker. Caso você crie um Worker com outro hostname, ajuste também a constante `WORKER_HOST` nessa implementação; mudar apenas a variável da URL será rejeitado pela validação existente.

## 4. Builds e testes existentes

Na pasta `projeto/`:

```powershell
# Build do Site: gera dist/client e dist/server
npx --yes pnpm@11.25.0 build

# Build separado da API: gera worker/dist/index.js
node .\worker\build.mjs

# Suítes locais
npx --yes pnpm@11.25.0 test:site
npx --yes pnpm@11.25.0 test:worker
npx --yes pnpm@11.25.0 lint
npx --yes pnpm@11.25.0 exec tsc --noEmit
```

O script `start` do projeto é uma prévia **local** com Wrangler; ele não publica o Site. `test:worker` utiliza D1/R2 descartáveis em Miniflare. Os arquivos `scripts/qa-worker-remote.mjs`, `scripts/verify-remote-worker.mjs` e os SQLs `production-reset*` são utilitários históricos: leia-os antes de qualquer uso e não os utilize como rotina de instalação/teste sobre dados reais. Não fazem parte dos comandos acima.

Validações históricas do checkpoint: Site 705/705, Worker 14/14, lint e build aprovados. O TypeScript tinha 161 diagnósticos preexistentes, com exit code 2. Esses resultados são históricos de outubro de 2026; as suítes e o build não foram executados novamente nesta exportação. Nesta entrega foram verificados o commit, os 378 arquivos-fonte, a integridade do ZIP e os hashes.

## 5. O que precisa ser adaptado para publicar fora do Sites

### Autenticação do frontend

`app/chatgpt-auth.ts` lê os headers de identidade fornecidos pelo ChatGPT Sites. As APIs rejeitam pedidos sem essa identidade. Fora dessa plataforma, `/signin-with-chatgpt`, `/signout-with-chatgpt` e a injeção dos headers não são fornecidos automaticamente.

Integre um provedor de autenticação/sessão na plataforma escolhida e adapte `getChatGPTUser()` e os fluxos de entrada/saída, preservando a verificação de acesso nas rotas. Não resolva isso tornando o proxy público nem aceitando headers de identidade arbitrários enviados pelo navegador.

### Configuração de hospedagem do frontend

O build atual utiliza Vite, Vinext e `@cloudflare/vite-plugin`. O entrypoint produzido é `dist/server/index.js` e os assets ficam em `dist/client`. Esses dois conjuntos precisam ser servidos pela hospedagem; copiar apenas `dist/client` não disponibiliza as APIs e a renderização no servidor.

`.openai/hosting.json` identifica o Site original. `dist/server/wrangler.json` é configuração gerada com defaults/bindings locais do projeto. Para deploy na sua própria conta, prepare uma configuração Wrangler para o frontend com o nome, domínio, assets, variáveis e bindings adequados. Não trate o UUID placeholder `00000000-0000-4000-8000-000000000000` de `vite.config.ts` como banco real. Os detalhes dependem da plataforma escolhida e da adaptação de autenticação.

### Worker de domínio

`worker/wrangler.jsonc` mantém os identificadores originais do projeto. Se continuar usando o Worker existente, não é necessário recriá-lo apenas para exportar/hospedar o frontend. Preserve seu secret e os recursos vinculados.

Se criar outro Worker, use o modelo `exemplos/worker.wrangler.exemplo.jsonc`, preencha os seus recursos e forneça o mesmo segredo no frontend e no Worker. O modelo aponta para `worker/dist/index.js` e não contém migrations ou seed.

Depois de ter uma configuração válida, faça primeiro um dry-run local do Worker:

```powershell
# Executar em projeto/, após node worker/build.mjs
npx --yes pnpm@11.25.0 exec wrangler deploy --config .\worker\wrangler.jsonc --no-bundle --keep-vars --dry-run
```

Esse exemplo usa a configuração original: ajuste o caminho para sua cópia caso esteja criando outra instalação. A publicação real é uma decisão sua na sua conta. Este pacote não executa deploy nem inclui script de publicação automática.

## 6. Dados e implantação

As migrations históricas estão em `drizzle/`, com a ordem em `drizzle/meta/_journal.json`. Elas são para referência/reprodução de schema e não devem ser reaplicadas cegamente num banco existente. A exportação não inclui um dump do D1 ou o conteúdo do R2.

Se mantiver os recursos atuais, preserve-os e os vínculos existentes. Se optar por novos recursos, a criação do schema e a transferência de registros/objetos devem ser planejadas separadamente. Não misture a migração de hospedagem com uma limpeza/reset dos dados.

Antes de direcionar usuários para o novo domínio, confirme login real, carregamento de questões, filtros, imagens, Resolver, Histórico, Estatísticas e Configurações. Use primeiro dados descartáveis para testar gravações. Preserve o Site atual até verificar a nova instalação.
