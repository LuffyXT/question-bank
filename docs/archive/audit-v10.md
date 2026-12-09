# Auditoria da versão 9 — entrega da versão 10

Data: 23/09/2026. Base inspecionada: `4d6d504f2b9c2d48f1b2171be3215dc663a75870`.
Mesmo projeto `appgprj_6ab136fbdf248191aaa04538d1beeb31`, mesmo binding D1 `DB`, mesma URL e acesso somente do proprietário.

## Continuidade

As correções da execução interrompida foram encontradas no repositório, ainda sem commit. Foram preservadas. A retomada confirmou 56 testes aprovados, completou a atomicidade do gabarito separado, reforçou a proteção de entidades desativadas/excluídas, adicionou um teste de rollback e concluiu QA, limpeza local e preparação da publicação. Não houve nova auditoria geral nem redesign.

## Bugs corrigidos

| Comportamento anterior e causa | Correção e impacto | Validação |
|---|---|---|
| Remover alternativa mantinha a letra antiga do gabarito após renumeração. | O gabarito acompanha a alternativa correta; excluir a correta exige nova escolha. Mesmo helper no cadastro e importação. | 3 testes e remoção real no navegador, de C para B preservando “Terceira”. |
| Atualizar a importação reconstruía a seleção com todas as revisadas. | Preserva desmarcações; seleciona apenas candidatas recém-revisadas; mantém o escopo da importação. | Testes de seleção e cliques selecionar/desmarcar/atualizar. |
| Mudanças recebidas do servidor remontavam o editor e apagavam rascunhos. | Identidade estável do editor e aplicação somente dos campos alterados no servidor. | Teste de mesclagem de rascunho e edição preservada durante “Criar e vincular”. |
| Carregamento reinseria categorias iniciais e removia disciplinas vazias com nomes legados. | Removidas inserções/exclusões automáticas. “Trânsito” pode existir e ser criada manualmente; desativação é respeitada. | Teste com Trânsito desativada, Matemática excluída e dificuldade Média excluída. |
| Histórico entrava em loading ao clicar Limpar sem nenhuma mudança de filtro/página. | A operação sem mudança retorna antes de ativar loading. | Bug reproduzido e correção validada por clique. |
| Trocar de questão ou finalizar simulado descartava a alternativa ainda não salva. | Salva antes de navegar/finalizar; falha impede avançar. Salvar em branco limpa a seleção visual. | Fluxo real com duas questões, recarga, correção e resultado persistido. |
| Gravações separadas podiam deixar questão sem alternativas ou simulado incompleto. | Batches atômicos para cadastro/edição de questão, revisão de candidato, criação e finalização de simulado. | Falhas injetadas nas rotas reais com SQLite em memória e verificação de rollback. |
| Registro de gabarito separado precedia a atualização dos candidatos. | Registro e atualizações passam pelo mesmo batch. Anulação prevalece e exige revisão novamente. | Testes de anulação e falha injetada, sem registro órfão nem alteração parcial. |
| Edição de texto-base compartilhado podia modificar outras questões. | Cria texto-base próprio quando editado; mantém os vínculos das demais questões. | Teste de duas questões compartilhando texto-base. |
| Correção oficial podia alterar origem junto com conteúdo. | Mantém Oficial e grava auditoria existente na mesma operação. | Teste de confirmação, origem, auditoria e rollback. |
| Importação poderia substituir questão oficial/histórica sem passar pelo fluxo adequado. | Bloqueia essa substituição e orienta Manter ambas ou editar no banco. | Inspeção do guard no fluxo de confirmação; edição oficial coberta por teste. |
| Filtro aplicado na segunda página podia deixar página inválida; resposta antiga de busca podia sobrescrever a nova. | Filtros reiniciam página e seleção; resposta obsoleta é ignorada. Seleção entre páginas continua explícita. | Cliques com 26 questões temporárias e filtro na segunda página. |
| Lote podia truncar IDs ou ultrapassar limite de parâmetros. | IDs via JSON; limite rejeitado explicitamente; valida existência e altera apenas seleção. | Teste de escopo e importação com 130 candidatas. |
| Carregar candidatas usava um parâmetro por ID para buscar alternativas. | Consulta por vínculo à importação com um parâmetro. | 130 candidatas recuperadas sem truncamento. |
| Criar e vincular assunto em massa podia cruzar disciplinas; mesclar podia desalinhar hierarquia. | Respeita os pais e atualiza referências; unifica subassuntos equivalentes na mesclagem. | Testes de hierarquia e mesclagem entre disciplinas. |
| Cancelar a confirmação de Criar e vincular ainda criava a entidade atual. | Diálogo com cancelamento real e opção explícita de aplicar aos equivalentes. | Cancelar e confirmar executados no navegador. |
| Tentativa com alternativa inexistente podia contaminar o histórico. | Valida a alternativa antes de gravar. | Teste da rota de tentativas. |
| Campo de gabarito ausente podia chegar como undefined ao D1. | Persiste null e permite questão sem gabarito. | Cadastro e edição automatizados. |
| Simulado comum podia incluir questão desatualizada. | Exclui esse status na elegibilidade normal. | Teste de distribuição. |

Outros ajustes diretamente ligados aos fluxos: erro de Configurações mantém o nome digitado e permite tentar carregar novamente; operações em andamento desabilitam os controles envolvidos; importação de mais de dez arquivos é rejeitada explicitamente, sem descarte silencioso; status desconhecido fica visível e pode ser corrigido na revisão. Foram acrescentados nomes acessíveis aos controles alterados e ao mapa de questões.

## Parser

Quatro bugs corrigidos em `lib/import-parser.ts`: texto-base inline truncava questão; listas numeradas do comentário geravam candidatas falsas; metadados de uma questão viravam padrões das seguintes; referência explícita ausente vinculava outro texto-base pelo fallback.

Foram adicionados cinco casos de regressão, incluindo formato antigo numerado e delimitadores mistos. Continuam passando os testes anteriores de delimitadores com/sem acento, metadados da questão e comentário, conflitos, anulação, alternativas variáveis, Certo/Errado, texto-base compartilhado e comentários multilinha. Extração de TXT/DOCX/PDF não foi alterada: todos continuam usando o parser estrutural comum. Não houve novo ensaio completo de upload DOCX/PDF nesta auditoria.

## Importação e consistência

A confirmação exige IDs explícitos, pertencentes à importação e revisados. Cada candidata é persistida atomicamente com alternativas, texto-base e vínculo de confirmação. Importações com múltiplas candidatas podem concluir parcialmente: a interface informa quantas foram processadas e mantém as restantes na revisão para retomada. Não se promete transação única para a prova inteira.

Cancelamento de pendentes tem confirmação clara; questões já efetivadas permanecem. Foi testado por interface e por teste automatizado. Não foi alterada a política de limpeza automática nem executada limpeza de logs de produção.

Criação/edição de questões, revisão, criação/finalização de simulados e aplicação de gabarito usam o `batch` do D1. Testes usam as rotas reais com adaptador transacional SQLite em memória, não o banco remoto. Isto valida as operações cobertas; não constitui teste de carga ou de concorrência entre múltiplas abas.

## Simulados e histórico

O QA real selecionou respostas, avançou sem clicar Salvar, salvou em branco, respondeu novamente, finalizou e recarregou. Resultado: duas respostas preservadas, duas corretas, relatório persistido. Gabarito/comentário permaneceram bloqueados antes da finalização. Correção, tentativas e conclusão são gravadas juntas; repetição da finalização não duplica tentativas no teste automatizado.

## Arquivos e arquitetura preservados

- Extração: `lib/client-file-extract.ts` (TXT, Mammoth/DOCX, PDF.js/PDF textual e avisos visuais).
- Normalização, parsing e classificação por regras: `lib/import-parser.ts`.
- Revisão: `components/question-importer.tsx`; seleção/rascunho: `lib/import-selection.ts`.
- Persistência: `app/api/imports/route.ts`, `app/api/imports/[id]/route.ts`, `app/api/import-candidates/[id]/route.ts`, `app/api/import-candidates/[id]/entities/route.ts`; leitura: `lib/server/imports.ts`.
- Estado: React useState/useEffect, fetch sem cache e evento `bank-meta-changed`; nenhuma biblioteca adicionada.
- Rotas: `app/`; navegação compartilhada: `components/app-shell.tsx`; componentes: `components/` e `components/ui/`.
- Banco: `db/schema.ts`, `db/index.ts`, migrations em `drizzle/`; carregamento legado: `db/defaults.ts`.

Nenhuma migration nova, nenhuma migration antiga alterada, nenhuma migration em requisições. Schema, fórmulas de domínio/prioridade, dependências e lockfile preservados.

## Testes e comandos reais

- `node --experimental-strip-types --test tests/*.test.ts`: **57 aprovados**, zero falhas/ignorados; 29 anteriores preservados e 28 novos (5 parser, 2 seleção/rascunho, 3 alternativas, 18 persistência).
- `pnpm lint`: aprovado.
- Build pelo helper existente `node /root/.codex/plugins/cache/openai-curated-remote/sites/0.1.71/scripts/build-site.mjs`, que invoca `pnpm run build` e o fluxo Vinext já configurado.
- `git diff --check`: sem erros.
- Publicação pelo `site-workflow.mjs` existente, seguido de `save_version_and_deploy_private` e acompanhamento nativo do deployment. Não utilizado deploy avulso de Wrangler.

Navegador na prévia isolada: cliques nos itens do menu e atalhos do Dashboard com confirmação de URL/carregamento/volta; importação, seleção, criação/vinculação, edição, paginação/filtros, Configurações, Histórico e simulado. Tema claro/escuro e botão de sidebar foram exercitados durante o QA anterior. A retomada reabriu o resultado persistido do simulado.

**Limitação mobile:** não há controle de viewport no navegador disponível. 360/390/412 px NÃO foram executados. A inspeção dos trechos alterados não encontrou nova largura fixa/nowrap problemática; estilos responsivos da v9 foram preservados. Permanece recomendada conferência manual, após publicar, nessas larguras: revisão com entidade longa, diálogo Criar e vincular, seleção em massa, simulado, sidebar aberta/recolhida e temas claro/escuro. Não se declara aprovação visual mobile desta entrega.

## Dados e limpeza

QA persistente exclusivamente na prévia local Miniflare, binding `DB`, configuração local com ID placeholder. Testes automatizados de persistência exclusivamente em memória. Nenhum dado artificial foi inserido em produção.

Removidos apenas os registros identificados da auditoria de 23/09: 28 questões, 2 tentativas, 1 simulado, 1 importação e 1 disciplina, com dependências locais. Registros anteriores da prévia foram preservados e comparados antes/depois; `foreign_key_check` sem violações. Nenhum reset ou exclusão remota.

## Não alterado de propósito

Dashboard e Estatísticas não precisaram de redesign. Não foram acrescentados gráficos, métricas, gamificação, IA, biblioteca de cache ou refatoração arquitetural. Não foram feitas novas alterações cosméticas na retomada. Extração de mídia/arquivos, fórmulas e migrations ficaram intactas.

## Evidência

Captura do simulado de QA local, antes da remoção dos dados temporários. Não contém questões reais do proprietário.

![Resultado persistido do simulado de QA](images/audit-v10-mock-exam-qa.jpg)
