# Banco de Questões — P3 Tinta Azul — Etapa 6

16/10/2026. Desenvolvimento exclusivamente local. Produção na v38. Nenhuma versão hospedada salva/publicada, nenhum push remoto e nenhuma Etapa 7 executada.

## Base e escopo

Árvore inicialmente limpa em `00f126eb63703c411dcc286f1129d480336e13ef`, branch `uiux/p3-simulations-checkbox-step5a`, tag `checkpoint/p3-simulations-checkbox-step5a-20261016`. Ancestralidade das tags da fundação, AppShell, Dashboard, Resolver, Simulados e correção 5A confirmada antes da implementação. Nova branch: `uiux/p3-bank-step6`.

Autorização recebida em `Texto colado(20261016-123640).txt`. Reformulação limitada ao Banco: pesquisa, filtros, listagem, seleção, ações administrativas e detalhes. Não houve alteração no editor completo, importação, histórico, configurações, navegação, Resolver, Simulados, Dashboard, cronômetro, Worker, D1, R2, APIs, schema, migrations, dados ou dependências.

## Antes e depois

| Área | Base 5A | Etapa 6 |
| --- | --- | --- |
| Pesquisa | Card alto com pesquisa e sete grupos sempre na composição principal | Pesquisa e status/comentário acessíveis; classificação/origem em disclosure nativo; critérios resumidos fora do recolhimento |
| Texto digitado | Campo e busca aplicada sem indicação explícita da diferença | Aviso de rascunho e “Texto enviado” usam os estados existentes, sem submissão automática |
| Contagem | Texto de total podia continuar indicando zero/stale em erro | “Contagem indisponível” em erro; paginação anterior escondida nesse estado; total real continua exclusivamente da API |
| Listagem | Card com largura mínima de 68rem e muitos badges | Tabela de 54rem mínimos, células compactas, origem/status distintos em texto, linhas selecionadas perceptíveis |
| Identificação | Duas linhas resumidas e limite de largura do botão | Até três linhas na lista, contexto preservado e acesso imediato ao Sheet integral |
| Ações | Ícones genéricos sem ID no nome acessível | Mesmas ações em faixa compacta; nomes acessíveis com ID da questão e alvos mínimos de 44px |
| Seleção | Contagem entre páginas e ações em card | Faixa de seleção com escopo explícito: página atual não significa toda a pesquisa; falhas em região identificável |
| Mobile/intermediário | Transformação de tabela baseada na viewport | Linhas adaptativas pela largura real do contêiner; todos os campos e ações disponíveis |
| Detalhes | Sheet limitado a aproximadamente 36rem, badges e texto-base em caixa | Sheet de até 52rem, limitado à viewport; hierarquia editorial, prosa literal, alternativas flexíveis e gabarito administrativo preservado |
| Carregamento | Skeleton | Mensagens estáticas de status, sem movimento novo |

A prévia inclui uma cena “Antes · checkpoint 5A”, carregando o componente e CSS compilado da base, e 21 cenas da nova apresentação. Essa comparação é estática, sem alegação de inspeção visual real.

## Contrato funcional auditado e preservado

GET `/api/questions` continua com `page`, `pageSize=25`, `q` trimado após envio do formulário, `disciplineIds`, `topicIds`, `subtopicIds`, `boardIds`, `organizationIds`, `contestIds`, `years`, `status` e `comment`. Filtros de catálogo/status/comentário disparam a pesquisa como antes; somente o texto aguarda o formulário. Não há filtros, endpoints, contagens de disponibilidade ou requests adicionais.

A hierarquia Disciplina → Assunto → Subassunto conserva a remoção de filhos incompatíveis. Banca, órgão, concurso e anos continuam independentes, multisselecionáveis e provenientes do catálogo. Status disponíveis: Ativa, Anulada, Desatualizada, Sem gabarito e Em revisão. Comentários: todos, com e sem. Limpar filtros e alterações que reiniciam a página preservam seus callbacks.

O Banco não adota a elegibilidade do Resolver. Não elimina questões anuladas, desatualizadas ou sem gabarito por decisão de frontend. `total` continua vindo do servidor; teste usa 784 de total com somente 25 linhas para impedir recálculo pela página. Dashboard e Resolver permanecem byte a byte intactos.

A concorrência mantém o AbortController e o número de versão original: nova pesquisa aborta a anterior, resposta/erro obsoletos não substituem o resultado atual e unmount aborta o request. Página acima do último total retorna à última página válida pelo fluxo anterior.

### Seleção e lotes

Seleção individual e da página usam os mesmos IDs, união e remoção originais. Marcar a página soma apenas os registros exibidos; desmarcá-la mantém IDs das demais páginas. Mudança de filtros, limpar filtros e paginação continuam preservando seleção. Isso agora está explicado na faixa de ações; nenhuma política foi alterada silenciosamente.

PATCH `/api/questions/bulk` continua recebendo `{ids, action, value}` com lotes de no máximo 500 por chamada. Operações existentes: marcar/desmarcar revisão, status disponíveis no menu original, disciplina, assunto, subassunto e excluir selecionadas. O backend admite cinco status, mas o menu em lote atual oferece Ativa/Em revisão/Desatualizada; essa diferença existente foi preservada, sem criar opções nesta etapa.

Após o lote, a contagem de afetadas, falhas por ID/motivo, seleção restrita aos IDs que falharam, limpeza da ação e recarga da listagem permanecem. Falha de um request identifica as questões ainda não processadas com o motivo real. Guardas de processamento e confirmação nativa de exclusão em lote mantidas.

### Duas políticas de exclusão

| Individual | Em lote |
| --- | --- |
| GET `/api/questions/[id]?impact=1` antes de decidir | Confirmação nativa `window.confirm` com aviso sobre histórico |
| Exibe dependências, quantidades e consequências | PATCH de lote com `action:delete` |
| `requiresPermanent` exige uma segunda confirmação | Sem `?permanent=1` e sem DELETE individual |
| DELETE com `?permanent=1` somente quando exigido pelo impacto | Servidor exclui apenas questões sem tentativas/vínculos de simulado; demais falham com ID e motivo |
| Cancelamento e bloqueio durante consulta/exclusão preservados | Falhas permanecem selecionadas e identificáveis |
| Sucesso e atualização somente depois do retorno do servidor | Mesma política e mesmas mensagens operacionais anteriores |

As funções de impacto, exclusão, lote e diálogos não foram reescritas. A apresentação do título da exclusão individual ganhou o ID; alertas e consequências foram mantidos. Todas as mutações de QA usaram fixtures e mocks locais.

### Detalhes, edição e duplicação

Sheet conserva ID, disciplina/assunto, origem, dificuldade, texto-base/título/imagens, enunciado, opções de quantidade variável, gabarito, comentário/origem/revisão, marcação manual e edição. Gabarito permanece disponível nessa tela administrativa, independentemente do sigilo próprio do Resolver. Texto-base, alternativas e comentário preservam caracteres, espaços e quebras; imagens mantêm ordem e referências.

Edição continua no link nativo `/questoes/[id]/editar`; criação em `/nova`. Nenhum roteador próprio ou listener global novo.

Duplicação mantém o GET original, POST com o mesmo objeto completo, campos de texto-base e sourceName, upload das imagens próprias via FormData e mensagem específica de falha parcial. Pelo contrato real do servidor, `baseTextId` existente é reutilizado, preservando o texto-base e suas mídias compartilhadas; sem ID válido, o servidor pode criar texto-base a partir do conteúdo enviado. O frontend copia as imagens próprias da questão, sem clonar por conta própria mídias do texto-base. Nenhum mecanismo foi reinventado.

Marcação manual continua POST `/api/review` com `{questionId,marked}` e altera o estado somente após sucesso. Mensagens reais de duplicação, revisão e exclusão foram preservadas.

## Mapeamento dos controles

| Controle anterior | Local atual e preservação |
| --- | --- |
| Pesquisar questões / Buscar | Faixa superior; mesmo input, formulário e submitSearch |
| Status / comentário | Faixa superior; mesmos Select, opções e callbacks |
| Sete multisseleções | Disclosure de classificação/origem; mesmos CatalogMultiFilter e hierarquia |
| Filtros ativos / limpar | Resumo fora do disclosure; mesmo clearFilters; texto enviado separado do rascunho |
| Selecionar página do cabeçalho | Mesmo checkbox e callback, alvo por rótulo |
| Selecionar página no celular | Controle equivalente exibido pela largura do contêiner; mesmo callback; não seleciona toda a pesquisa |
| Seleção individual | Checkbox com nome e ID; mesmo callback; destaque da linha |
| Ação em lote / aplicar | Faixa após contagem; mesmos valores, applyBulk e desabilitação |
| Excluir selecionadas / limpar seleção | Mesmos callbacks e política; aviso de escopo sempre visível quando há seleção |
| Falhas de lote | Região de status com lista completa de IDs e motivos |
| Enunciado / visualizar | Mesmo showDetail; resumo nunca substitui o texto integral |
| Editar / nova questão | Mesmos links nativos |
| Duplicar | Mesmo duplicateQuestion e tratamento parcial de mídia |
| Excluir individual / continuar / cancelar / excluir permanentemente | Mesmo inspectDeletion/removeQuestion e confirmação em dois passos quando necessária |
| Anterior / próxima | Mesmos setters, cálculo de páginas e limites |
| Sheet fechar / Escape | Mesmo componente Radix e estado de detalhe |
| Marcar/desmarcar revisão | Mesmo toggleManualReview e POST |

## Estados e regressões

44 novos testes, com os 285 anteriores preservados sem edição. Componentes reais React/Radix montados em DOM simulado; apenas host/fetch, confirmação nativa e dados são isolados.

Cobertura: parâmetros do formulário; texto enviado/rascunho; multisseleção/hierarquia; catálogos independentes/anos; todos os status e comentários; total do servidor; paginação de 25; seleção individual/página/entre páginas/filtros; seis tipos de lote e falha parcial/total; lote pendente/duplicidade/cancelamento; proteção de histórico; impacto/dependências/segunda confirmação/permanência condicional; exclusão pendente/erro; recuo após redução do total; conteúdo integral/literal/imagens/alternativas numerosas; revisão e falha; duplicação e falha parcial; links nativos; banco vazio/pesquisa vazia/erro de lista e catálogo; concorrência de respostas e erros; abort no unmount; AppShell/tema/larguras; geometria de checkboxes.

Snapshot do checkpoint compara literalmente todos os estados, efeitos, funções de request/mutação e expressões de callbacks em QuestionBank e QuestionDetail. Componentes compartilhados, globals, outras etapas e servidor também são comparados à base. A alteração é de apresentação; não há nova engine.

## Validação técnica

| Verificação | Resultado |
| --- | --- |
| Suíte integral do Site | **329/329**, zero skips — 285 anteriores + 44 novos |
| Lint | Aprovado, sem erros ou avisos |
| `git diff --check` | Aprovado |
| TypeScript | 161 na base e 161 atuais; nenhum diagnóstico novo ou removido |
| Build | Aprovado: [1/5] a [5/5], `Build complete`, código 0 |
| Isolamento | CSS local; nenhum componente global alterado |
| Produção | Consulta somente leitura: status ativo, última versão 38 |

TypeScript executado com `npx tsc --noEmit --incremental false` nos dois checkouts; comparação por multiconjunto normaliza apenas linha/coluna. Código 2 pelos diagnósticos preexistentes; não se declara TypeScript limpo. Suíte do Worker externo não executada, conforme separação já existente no script da suíte do Site. Nenhuma gravação real em produção.

Build usa o procedimento local já validado: `RAYON_NUM_THREADS=1`, `UV_THREADPOOL_SIZE=1`, CLI Vinext existente e keepalive no processo de validação, exigindo cinco fases e `Build complete`. Nenhum script de produção alterado. Classificação parcial de rotas é a limitação informada pelo Vinext, não uma falha de conclusão.

Contraste calculado dos pares de tokens opacos usados:

| Par | Claro | Escuro |
| --- | ---: | ---: |
| Texto / superfície | 13,69:1 | 12,48:1 |
| Texto secundário / superfície | 5,61:1 | 7,77:1 |
| Texto / seleção | 11,90:1 | 9,47:1 |
| Texto do checkbox selecionado / primário | 7,01:1 | 7,47:1 |
| Atenção / superfície | 5,97:1 | 9,64:1 |
| Erro / fundo de erro | 5,99:1 | 7,55:1 |
| Informação / fundo informativo | 5,94:1 | 5,77:1 |
| Borda de controle / superfície | 4,21:1 | 4,91:1 |
| Foco / superfície | 6,83:1 | 7,60:1 |

Esses pares superam 4,5:1 para texto e 3:1 para contornos/foco. Isso não equivale a inspeção de todos os estados pintados no navegador.

## Responsividade e acessibilidade

Consultas ao contêiner acompanham a largura disponível com sidebar expandida/recolhida. Em espaço estreito a tabela apresenta registros em linhas adaptativas, com seleção, ID, questão/contexto, disciplina, origem, status, tentativas e ações. Cabeçalho permanece semanticamente disponível; o checkbox duplicado do cabeçalho é ocultado nesse modo e existe um controle equivalente visível de seleção da página. Nenhum campo essencial foi removido.

Checkboxes continuam quadrados pelas regras globais P3 — 16×16 no desktop e 24×24 no mobile com fonte raiz padrão. Área de toque ampliada pelos rótulos, sem min-height de botão de ação no indicador. Teste compara os seletores locais aos checkboxes reais. Nomes das ações incluem o ID; foco global e teclado Radix preservados. Botões de ação têm mínimo de 44px; popovers e diálogos seguem os componentes existentes.

Sheet permite largura útil maior e rolagem vertical; texto integral não tem altura fixa ou limite de 68ch. Close de 44px e Escape preservados, sem overlay residual no teste DOM. O único recorte de prosa está no resumo da lista, com acesso imediato ao conteúdo completo.

## Prévia e QA visual pendente

`Banco_de_Questoes_P3_Banco_Etapa6.html` contém 22 cenas: antes 5A; listagem; filtros abertos/recolhidos; rascunho extenso; seleção entre páginas/página inteira; lote pendente/parcial; Sheet normal/longo; metadados extensos; exclusão com dependências/segunda confirmação/sem dependências; banco vazio/pesquisa sem resultado; erros de lista/metadados; carregamentos; catálogo com nomes longos. Tema claro/escuro, 1440/1024/768/390/320, sidebar e fonte 200% são controles externos do laboratório. Antes usa o componente e CSS compilado da base, com os mesmos dados isolados.

Links e controles do produto estão inativos; não há hidratação React ou conexão à API. Diálogos/Sheet são capturas de portais reais no DOM, não desenhos substitutos. A confirmação nativa de lote é validada em teste, pois não é um portal HTML. Mídias da prévia são figuras locais identificadas.

**QA visual real: PENDENTE.** A [skill Sites](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md) exige: “If `$control-browser` is unavailable, skip browser QA: do not start a preview server, install a browser, or improvise another browser-control path.” Ferramenta indisponível nesta sessão; nenhum servidor ou navegador alternativo foi iniciado.

Pendentes: inspeção das cinco larguras e dois temas; zoom real de 200% (fonte ampliada na prévia não equivale a zoom); overflow real; pintura dos checkboxes; alvos físicos; Tab/Espaço/Enter e retorno de foco; leitores de tela/Safari; Sheet e exclusão em telefone real. DOM/CSS compilado não comprovam layout ou interação de navegador. Não publicar sem inspeção visual posterior.

## Limitações existentes documentadas

- A seleção permanece ao mudar filtros por contrato; o novo texto deixa isso explícito.
- A proteção no lote é aplicada pelo backend; os testes novos verificam o tratamento de respostas protegidas no frontend, com as regras reais preservadas e a suíte anterior também mantida.
- Não foram criadas novas travas para duplicação, marcação manual ou limpeza da seleção durante lote. A engine e suas guardas existentes permanecem; eventuais melhorias de concorrência exigem escopo próprio.
- Metadados compartilham o estado de erro da lista na implementação anterior. A apresentação informa catálogo ainda indisponível sem presumir progresso ou criar dados substitutos; não foi criada nova política de retry.
- Diálogos controlados e Sheet não ganharam um novo mecanismo de retorno de foco. Comportamento anterior preservado; validar acessibilidade real e eventual correção separadamente.
- Texto-base existente é compartilhado na duplicação por ID; não foi transformado em uma cópia independente.

## Arquivos e recuperação

Arquivos: `components/question-bank.tsx`, `components/question-bank.css`, `tests/fixtures/bank-engine.json`, `tests/fixtures/bank.ts`, `tests/helpers/bank-dom.ts`, `tests/bank-dom.test.ts`, `tests/bank-design.test.ts`, `examples/create-bank-preview.ts` e `docs/archive/p3-06-bank.md`.

Branch `uiux/p3-bank-step6`; tag `checkpoint/p3-bank-step6-20261016`; bundle `banco-p3-bank-step6.bundle`. SHA completo e verificação do clone constam no `CHECKPOINT.txt` do pacote e na cópia final do relatório. Bundle deve conter explicitamente branch, tag e histórico completo. Recuperação: `git clone --branch uiux/p3-bank-step6 banco-p3-bank-step6.bundle banco-etapa6`.

A entrega verifica `git bundle verify`, refs, clone separado, HEAD, tag, ancestralidade de todas as etapas e árvore limpa. A hospedagem continua na v38.

Próxima proposta para revisão: Etapa 7 — formulários de criação e edição de questões, mediante nova autorização. Nenhuma parte dessa etapa foi executada. Aguardar revisão da Etapa 6.
