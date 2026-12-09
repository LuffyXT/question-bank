# P3 — Etapa 13B.1: exclusão atômica do Histórico

19/10/2026. Correção **local** exclusiva de R05/D05. Base: `8f25940640a3fab61ac0517cc9931fe93e385e4d`, checkpoint 12 preservado; branch `fix/p3-history-atomic-delete-step13b1`. Sem publicação, deploy, SQL remoto, push, migration ou dados reais. Nenhum outro risco da 13A corrigido.

## Causa e garantia

Antes, DELETE `/api/attempts` → `/v1/attempts` fazia COUNT e DELETE em chamadas separadas. Inserir entre elas podia ampliar o conjunto e retornar 409 somente depois de apagar mais que `expectedCount`. Individual e seleção usam IDs explícitos; `filtered` e `all` usam predicados e eram suscetíveis a essa ampliação.

Agora COUNT, DELETE e uma asserção `changes() = expectedCount` pertencem ao mesmo `db.batch` D1. Ambas as guardas usam CASE; o ramo inválido invoca `json_extract` com JSON deliberadamente inválido, lançando erro SQL **dentro da transação**. Divergência antes ou após o DELETE aborta o batch e reverte suas alterações. Não há BEGIN/COMMIT separados, tabela sentinela, constraint ou compensação posterior.

A garantia foi demonstrada em D1 Miniflare com migrations reais: erro SQL após o DELETE e trigger descartável RAISE(IGNORE) deixam o banco exatamente no estado anterior. No segundo caso houve exclusão parcial no statement, mas a guarda posterior falhou e a transação restaurou as linhas. Também foi ensaiado no Worker realmente compilado, via HTTP autenticado local. Não é uma conclusão baseada apenas na existência de db.batch.

**D05 diferencial:** confirmação1, inserção concorrente, implementação anterior 409/affected 2/banco vazio; corrigida 409/nenhuma exclusão da solicitação/banco com as 2 tentativas. A inserção concorrente permanece; o rollback não desfaz a transação de outro consumidor.

## Before / After / Why

| Antes | Depois | Motivo |
|---|---|---|
| COUNT await → DELETE await → verificar affected | Guardas/DELETE em um único batch | Fechar a janela entre validação e exclusão |
| Erro409 podia acompanhar exclusão já persistida |409 de conflito garante que a solicitação não excluiu tentativas | Não confundir recusa com exclusão parcial aceita |
| Filtro lido ao enviar | Disciplina/resultado capturados ao abrir pending | Não trocar o escopo da confirmação se o estado dos filtros mudar |
| Erro genérico orientava repetir | Erros distinguem conflito/SQL revertido/resultado desconhecido/commit conhecido | Não anunciar rollback ou sucesso sem prova; não criar retry |

## Contratos preservados

- Endpoint/método/payload: DELETE attempts com `mode`, `ids`, `disciplineId`, `result`, `expectedCount`. Nenhum campo novo exigido; proxy, GET e POST intactos.
- `selected`:1–500 IDs únicos positivos seguros; individual é ids:[id]. Mantém coerção/dedup anteriores; expected deve ser a quantidade única. IDs inexistentes ou já excluídos causam409 sem apagar subconjunto.
- `filtered`: disciplina atual da questão e/ou resultado da tentativa, combinados por AND. Quantidade é total do recorte, não só da página. `all`: escopo global, ignora filtros. Esses modos não têm teto 500 nem chunks; testes 1203.
- Sucesso200 conserva `{ok:true,affected,message}`. Validação400 conserva as regras. Conflito409 retorna error e zero exclusões desta solicitação; não retorna affected de uma parcial que deixou de ser permitida. Falhas500 mantêm error, com mensagem de estado honesto.
- Os 14 callbacks JSX permanecem literais. Diálogo, filtros, paginação100, seleção entre páginas, carregamento, cancelamento, refetch/evento e fluxo de sucesso/erro intactos. Somente pending e os dois campos de escopo usados pelo envio mudaram; nenhuma alteração de CSS.
- Estatísticas e Caderno continuam lendo as tentativas realmente existentes, sem fórmula/algoritmo novo. Exclusão não altera questões/classificações, `simulation_questions` ou agregados salvos em `simulations`, bases, mídia, importações ou taxonomia.

A opção **B** foi usada nos modos por quantidade/escopo. O contrato não contém um snapshot/token de identidade para todas as linhas de filtered/all. Trocas compensadas de registros com a mesma contagem não são detectadas como conflito de identidade: a autorização continua sendo o predicado e sua cardinalidade no ponto atômico. Garantir identidade histórica de cada linha desses modos seria outro contrato e não foi implementado. `selected` já fornece o conjunto de IDs explícitos. Não se promete um novo protocolo de confirmação.

## Falhas e concorrência

SQL reconhecido do batch implica rollback; a guarda inválida retorna409 com orientação de atualizar/reconfirmar. Erro de transporte durante a chamada pode ocorrer antes ou depois do commit:500 informa resultado desconhecido, sem anunciar rollback. Se a falha é posterior ao retorno bem-sucedido do batch, a mensagem informa que a exclusão foi gravada e pede atualização antes de reenviar. Nenhum retry automático adicionado. Confirmar de novo exige ação do usuário; erro não produz toast de sucesso.

Os testes controlam a escrita concorrente entre a confirmação e a unidade atômica. O handler antigo possui ponto entre COUNT e DELETE; o corrigido eliminou esse ponto externo. Inserção fora do filtro e ID não selecionado sobrevivem. Exclusão concorrente de alvo nos três modos causa409e não apaga os restantes. FalhasSQL/changes/transportes, payloads inválidos, limites e estados finais são verificados diretamente no banco descartável.

## Testes e proteções

Baseline anterior: Site 680/680, Worker 13/13; TS 161/exit 2. Atual: Site 705/705, Worker 14/14, sem skips. Lint e build completo aprovados; TypeScript161 idênticos, novos 0/removidos 0, **exit 2, não aprovado**. Logs integrais e tentativas acompanham a entrega externa.

Novos:20 contagens D1 (19 cenários+grupo),5 DOM e1 HTTP Worker. Diferenciais executam o handler original real do checkpoint 12 e a correção em fixtures equivalentes; operações normais conservam status/resposta/banco. D05 histórico é demonstrado como defeito anterior; somente a versão nova precisa satisfazer a garantia de não persistir exclusão indevida.

As antigas proteções byte a byte de Histórico/Worker precisaram reconhecer a mudança autorizada. Foram preservadas e tornadas específicas: GET/POST e demais statements do endpoint são literais; a tela inteira é igual após normalizar apenas os dois campos de payload e excetuar o estado/wrapper da confirmação; 14 callbacks e formatDate continuam literais. O teste Worker permite uma única adição nomeada e compara todos os tokens dos casos anteriores, inclusive9C. Nenhum snapshot antigo removido, teste funcional enfraquecido ou skip criado.

O harness SQLite existente passou a envelopar erro SQL no formato D1_ERROR/SQLITE_ERROR, para exercitar o mesmo contrato de erro do binding real. Suas asserções anteriores não foram alteradas. A suíte nova usa D1 Miniflare real e não depende desse envelopamento para comprovar rollback.

## Escopo, riscos e parada

Produto: apenas `worker/domain/api/attempts/route.ts` (DELETE) e `components/history-table.tsx` (snapshot da confirmação). Testes: novos integrity/interactions/helper; adaptação de proteções history/settings/statistics; harness persistence; adiçãoHTTPWorker. Worker 9C/helper/classificationtests e motores10–12 fora dessa exclusão preservados.

Riscos residuais:resultado desconhecido sob falha de transporte; custo de COUNT/DELETE/batch com volume muito maior; formatação de erro D1 não reconhecida cai conservadoramente em unknown. Defeitos13A fora de R05 não tratados. `control-browser` indisponível; conforme skill Sites, nenhum servidor/browser alternativo criado. **QA real permanece PENDENTE**, assim como a homologação P3. Testes DOM não comprovam hidratação/foco/zoom nativos.

Tag de recuperação: `checkpoint/p3-history-atomic-delete-step13b1-20261019`. A entrega externa registra commit completo, bundle --all, hash, verificação de clone e referências. Nenhuma etapa 13B.2 iniciada. **Parar para revisão.**
