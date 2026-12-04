# Worker privado do Banco de Questões

> **Histórico (até a v25).** O Worker atual chama-se `banco-questoes-api-v2`, não tem URL pública (`workers_dev: false`) e é chamado pelo Site via Service Binding, com D1 `banco-questoes-db-v2` e R2 `banco-questoes-midia-v2` novos. As instruções de deploy abaixo referem-se ao Worker antigo `banco-questoes-db-api`, que foi apagado em 04/12/2026 junto com o D1 e o R2 antigos; veja `CLAUDE.md` e `VARIAVEIS-E-DADOS.md`.

Este código atualiza **o Worker existente** `banco-questoes-db-api`. A configuração usa o D1 `banco-questoes-db` (`DB`) e o R2 privado `banco-questoes-imagens` (`MEDIA`). A API exige `Authorization: Bearer <API_SHARED_SECRET>` e só atende as rotas e os métodos de domínio declarados em `index.ts`. Não há endpoint para SQL livre nem para chaves R2 enviadas pelo Site.

O D1 externo **já possui** oito migrations e as cinco disciplinas iniciais. Não execute migrations nem seed ao implantar o Worker. O antigo D1 do Site não é alterado. O armazenamento R2 não é limpo.

## Build e implantação no Worker existente

Na raiz do repositório, depois de instalar as dependências já declaradas:

```sh
node worker/build.mjs
./node_modules/.bin/wrangler deploy --config worker/wrangler.jsonc --dry-run --keep-vars
./node_modules/.bin/wrangler deploy --config worker/wrangler.jsonc --keep-vars
```

Se você recebeu somente o pacote compilado para implantação, entre na pasta extraída e execute `npx wrangler@4.92.0 deploy --config wrangler.jsonc --dry-run --keep-vars` e, após conferir o **nome do Worker e ambos os bindings**, o mesmo comando sem `--dry-run`.

Use `--keep-vars` para preservar as variáveis configuradas no Worker e mantenha o secret `API_SHARED_SECRET` existente. Nunca coloque o valor do secret no código, no ZIP ou no chat. Confira no painel da Cloudflare que o deployment atualizou **o Worker existente**, com a mesma URL e os bindings `DB` e `MEDIA`. Uma chamada sem `Authorization` deve receber 401; nenhuma alteração no Site deve ser publicada antes de confirmar que as chamadas autenticadas funcionam.

O Site utiliza somente `BANCO_QUESTOES_API_URL` e `BANCO_QUESTOES_API_SECRET` para chamar o Worker pelo backend. As rotas `/api/*` do Site preservam os formatos de resposta anteriores; não fazem fallback para o D1 antigo nem usam S3.

## QA

`node --test --experimental-strip-types tests/*.test.ts` executa a suíte de regressão, incluindo o arquivo `docs/exemplo-importacao.txt`. O teste de integração usa D1/R2 efêmeros do Miniflare e os remove ao final; não escreve no banco remoto. Após o deploy real, validar o Worker e o Site antes do cutover.

## Revisão v24 do importador

Atualiza parser, validação, resolução de entidades editadas, mídia na revisão e checagem de repetição na confirmação. Não altera schema, bindings ou formato canônico TXT. O novo `PATCH /v1/import-candidates/:id`, com `action: "review"`, pode salvar edições em estado `Pendente` enquanto houver entidades ausentes; sem pendências, retorna `Revisada`. A UI correspondente depende deste Worker. Implante o Worker v24 antes de publicar o Site v24. Não execute migrations ou seed.

## v25: ações em lote

O Site v25 depende deste Worker. Implante o Worker primeiro e confirme `DB`, `MEDIA` e `/v1/meta` autenticado antes de publicar a versão salva do Site. Não execute migrations ou seed.

- `PATCH /v1/imports/:id/reviews`: recebe `{candidates:[{id,draft}]}` (até 2 por requisição); usa a mesma validação da revisão individual e retorna `saved` e `results` por candidata. A UI divide seleções maiores em blocos e recarrega o staging uma vez. `PATCH /v1/imports/:id` com `action: "confirm"` também aceita até 2 IDs por requisição. O limite conserva margem para consultas D1 de metadados completos, alternativas e textos-base, inclusive no plano Free (50 consultas por invocação).
- `PATCH /v1/imports/:id`, ação `confirm`: preserva a rota anterior; devolve `results` por candidata, importa as aptas e mantém as bloqueadas no staging. Se nenhuma for processada, responde 409 com os motivos.
- `PATCH /v1/questions/bulk`, ação `delete`: reutiliza a exclusão controlada. Questões com tentativas ou vínculos de simulado não são excluídas por lote; retorna `affected` e `results` individuais. A exclusão individual com confirmação permanente permanece disponível.
- `POST /v1/settings/entities/bulk`: recebe `{kind,ids}` (até 100), aplica a mesma exclusão individual sem optar pelo cascade permanente e retorna resultados por cadastro. Entidades em uso são preservadas.

Não há alteração de schema, bindings, segredos ou formato de importação.
