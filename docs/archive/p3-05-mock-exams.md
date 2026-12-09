# Banco de Questões — P3 Tinta Azul — Etapa 5

Data: 16/10/2026. Implementação exclusivamente local. Nenhuma versão hospedada foi salva ou publicada. Etapa 6 não executada.

## Base e isolamento

Base aprovada: `b8959803f8c77ea0a99e4d517b4dfbcdd5fb3148`, branch `uiux/p3-resolver-step4`, tag `checkpoint/p3-resolver-step4-20261016`. A inspeção inicial encontrou árvore limpa; a branch `uiux/p3-simulations-step5` foi criada dessa base. O histórico preserva os checkpoints da fundação, AppShell, Dashboard e Resolver.

Nenhuma alteração em Worker, D1, R2, API, migrations, dados, bibliotecas, scripts de produção ou regras do servidor. Nenhum teste gravou em produção. As rotas `/simulados`, `/simulados/[id]` e `/simulados/historico` permanecem com seus destinos nativos e seus componentes originais.

O documento anexado que autorizou esta etapa é “BANCO DE QUESTÕES — FASE 2, ETAPA 5”, recebido em `Texto colado(20261016-114203).txt`. O pedido anterior da Etapa 2 já está concluído no histórico (`496b360`).

## Antes e depois

| Área | Antes | Depois |
| --- | --- | --- |
| Configuração | Cards separados para composição, filtros, insuficiência e recentes | Composição e filtros divididos por regras discretas; filtros recolhíveis, criação sempre fora do recolhimento; recentes em linhas |
| Execução | Cronômetro sem rótulo contextual; mapa lateral competindo com leitura | Título editorial, faixa compacta de progresso/tempo, rótulo do relógio, mapa recolhível acima da questão e leitura em toda largura útil |
| Questão | Badges de classificação e origem | Metadados textuais compactos; azul reservado à seleção durante execução |
| Resultado | Métricas em caixas e valores sem hierarquia contextual | Faixa de cinco métricas, divisão por disciplina e correção semântica explícita, com os mesmos valores |
| Histórico | Tabela larga dependente da viewport | Tabela compacta; apresentação em blocos conforme a largura disponível no AppShell; nove campos preservados |
| Carregamento | Skeletons animados | Mensagens estáticas com `role="status"` |

Tokens existentes usados exclusivamente. Verde aparece somente como semântica de acerto, nunca como marca. Sem gradientes, animações novas, rolagem automática ou barras fixas. Regras de movimento revisadas com as referências oficiais de Emil já utilizadas: `emil-design-eng`, `apple-design`, `break-ui`, `review-animations` e `mobile-native`. Progresso e alternativas agora mudam sem transição; Radix e o tratamento global de movimento reduzido permanecem.

## Inventário funcional auditado antes da implementação

| Fluxo real | Contrato preservado |
| --- | --- |
| Catálogo e recentes | `getMeta()` e GET `/api/simulations?limit=5`, sem contagem paralela ou consultas novas |
| Criação automática | Todas as disciplinas ativas ou seleção explícita, quantidade inteira de 1 a 100, distribuição balanceada pelo servidor |
| Criação personalizada | Blocos com disciplina, assunto, subassunto e quantidade; mudança de pai limpa filhos incompatíveis; blocos adicionais começam em 5 |
| Elegibilidade | Gabarito existente, status permitido, origem, catálogo, ano, revisão, comentário, classificação, nunca respondidas/já erradas e exclusão de anuladas continuam no servidor |
| Filtros independentes | Banca, órgão e concurso continuam sem dependências artificiais; anos vêm do catálogo |
| Defaults | Automática, todas as disciplinas, 10 questões, oficial+externo, excluir anuladas; demais booleanos desligados; sem cronômetro; limite configurável inicialmente 1h/0min |
| POST de criação | Mesmo objeto `title/mode/disciplineIds/quantity/allocations/filters/timerMode/timeLimitSeconds/allowPartial`; mesmo `workingRef` contra envio duplicado |
| Disponibilidade | Verificada ao criar; HTTP 409 permite reduzir quantidade/blocos, alterar filtros ou incluir já respondidas quando aplicável. Sem promessa de disponibilidade ao vivo |
| Acesso e recuperação | GET de detalhe restaura `currentPosition`, opção e certeza salvas; ordem e IDs originais preservados |
| Resposta | PATCH `action:answer`, `simulationQuestionId`, opção, certeza e posição; branco explícito usa opção nula e certeza `Branco` |
| Navegação | `goTo` salva seleção alterada antes de mudar de questão; PATCH de posição separado; revisão finalizada não grava posição |
| Persistência | Servidor continua sendo fonte de respostas/posição. Seleção ainda não salva só reside no componente e não ganha nova persistência local |
| Finalização | Mesmo diálogo, política de confirmação, salvamento pendente antes do PATCH `finish`, bloqueio por `saving`, guarda `autoFinishing` e sucesso apenas após retorno confirmado |
| Resultados | Contagens e percentuais retornados pelo servidor; mesmo cálculo existente por disciplina no frontend; nenhuma nova fórmula ou arredondamento |
| Sigilo | Servidor omite correção durante execução. A apresentação também exige `status === "Finalizado"`, inclusive se uma fixture defensiva contiver gabarito/comentário antecipados |
| Histórico | GET com `limit=21`, páginas de 20, offset, retorno à página anterior quando esvaziada; links Continuar/Revisar nativos |
| Exclusão | Consulta `?impact=1`, confirmação das dependências, DELETE `?permanent=1`, atualização da listagem; questões originais preservadas pelo mesmo contrato |
| Compartilhamento | `MediaGallery`, `ReadingSettings`, store e `readingCssVars` existentes. Sem segunda store |

Estados reais exercitados: carregamento; configuração padrão/vazia/por blocos; nenhum recente; catálogo indisponível; criação pendente/falha/409/retry; execução não respondida/selecionada/salva/em branco; falha ou demora ao salvar; mapa de 100 questões; tempo crescente/limite/sem relógio/perto do fim/expirado; confirmação/cancelamento/finalização pendente/falha; resultado/correção/ausência de comentário/sem gabarito; detalhe indisponível/sem questões; histórico vazio/falha/carregamento/paginação/exclusão. Falhas de criação, gravação e catálogo mantêm os toasts reais; não foram inventados novos estados de negócio.

## Mapeamento dos controles

| Controle anterior | Local atual e preservação |
| --- | --- |
| Nome opcional | Composição; mesmo input, estado e payload |
| Automática / personalizada | Composição; mesmos rádios e callbacks |
| Todas / escolher disciplinas | Composição; mesmos rádios, checkboxes, selecionar todas e limpar |
| Quantidade total | Composição; mesmos limites 1–100 e desabilitação da criação |
| Disciplina / assunto / subassunto por bloco | Linhas de bloco; mesmos Select Radix e limpeza hierárquica |
| Quantidade, remover e adicionar bloco | Mesmas linhas; mesmos callbacks e guarda do último bloco |
| Sem cronômetro / crescente / limite | Composição; mesmos valores e conversão de horas/minutos |
| Origem | Filtros de seleção; mesmo Select |
| Bancas / órgãos / concursos / anos | Filtros de seleção; mesmas multisseleções independentes |
| Seis restrições booleanas | Filtros de seleção; mesmas chaves e defaults |
| Criar simulado | Faixa após configuração; mesmo callback e proteção contra duplicidade; visível com filtros fechados |
| Reduzir / alterar filtros / incluir respondidas | Região de insuficiência; mesmas condições e callbacks |
| Histórico / recentes / ver todos | Mesmos links e destinos |
| Ajustes de leitura | Faixa da execução; mesmo popover e store |
| Mapa de questões | Disclosure nativo acima da questão; mesma sequência, botão e `goTo`; rótulo distingue branco salvo |
| Alternativas e grau de certeza | Folha de leitura; mesmos RadioGroup, valores e setters |
| Salvar em branco / salvar resposta | Rodapé normal da questão; mesmos callbacks e desabilitação |
| Anterior / próxima | Abaixo da questão; mesmo `goTo`, limites e validações |
| Finalizar / continuar / finalizar e corrigir | Mesma confirmação Radix e mesmos callbacks; botão vinculado ao Trigger para retorno de foco |
| Voltar ao histórico | Resultado; mesmo link nativo |
| Revisar / continuar / criar no histórico | Mesmos links nativos |
| Excluir / cancelar / excluir permanentemente | Mesmos handlers e confirmação de impacto |
| Paginação do histórico | Mesmo estado e requisições; nenhum roteador novo |

Os novos disclosures de filtros e mapa são locais ao DOM; recolhê-los não desmonta a engine nem altera respostas/tempo. Não há listeners globais novos.

## Evidências de preservação

### Tempo

`startedAt` e `Date.now()` continuam formando a diferença absoluta em segundos, com truncamento e limite inferior zero. O crescente exibe esse tempo; limite exibe `max(0, limite - decorrido)`. Não há pausa ou retomada no produto atual. A recarga usa o início gravado, não um novo início visual. O intervalo original de 1 segundo continua único e tem cleanup; após salvar o objeto de simulação muda e o efeito é reinstalado, como já ocorria, sem reiniciar o início. No modo sem cronômetro e após finalizar não há intervalo.

Testes com relógio controlado confirmam: 00:58:00 → avanço, salvamento, navegação → 00:57:45; recuperação com 15 minutos decorridos; limite próximo do fim; uma finalização na expiração; expiração durante resposta pendente aguarda a gravação. Nenhum relógio CSS ou persistência temporal paralela foi criado. Após finalização o tempo continua vindo de `elapsedSeconds` do servidor e a aparência deixa de sinalizar prazo ativo.

### Respostas

Testes montam os componentes reais com React e Radix, substituindo apenas host/fetch e relógio. Verificam payloads/IDs, troca antes de salvar, branco, restauração de posição, falha de gravação impedindo avanço, ordem answer→position e answer→finish, nenhuma gravação antecipada ou duplicada enquanto pendente. Sidebar, tema, larguras simuladas, leitura e mapa conservam a identidade dos nós e a seleção sem novo GET de detalhe.

### Resultados e sigilo

Prefixos de estado/efeitos/funções e expressões de todos os callbacks dos três componentes são comparados por SHA-256 com um snapshot do checkpoint anterior. A agregação por disciplina também é comparada literalmente à base. O backend não foi editado. O percentual sentinela `37.125%` passa sem arredondamento. Nenhuma correção ou cor de acerto aparece antes do sucesso do finish; a revisão não permite editar e não grava posição.

A contagem opcional de respondidas nos recentes usa `—` quando indisponível; zero real permanece zero. Os demais campos numéricos são obrigatórios no contrato atual e continuam exibindo os valores recebidos. Não foram criadas classificações, aprovação ou novos indicadores.

### Conteúdo e leitura

Literalidade do texto-base, título, enunciado, alternativas, comentário, quebras e espaços testada. Imagens continuam com a mesma ordem e referências `/api/media/902` e `/api/media/901` na fixture. Conteúdo não vira HTML executável. Sem altura fixa do conteúdo intelectual, limite de 68ch ou recorte de leitura. O espaçamento inicial v35 e a largura v38 continuam pelas regras globais preservadas; a implementação v37 não foi tocada.

Store `banco-questoes:reading:v1` intacta; 14/16/18/20px, serifada/confortável, espaçamentos e restauração permanecem. Preferências ficam no wrapper de leitura e não mudam a tipografia dos controles administrativos. Resolver, Dashboard, AppShell, tokens globais, componentes de leitura e servidor são comparados byte a byte à base em teste.

## Acessibilidade e compatibilidade

Nomes explícitos dos grupos de alternativas e certeza; progresso nomeado; relógio com `role="timer"` e contexto sem anúncio a cada segundo; mapa com nomes de destino, estado atual e branco salvo; foco visível existente; disclosures nativos com foco visível. Regiões estáticas de carregamento, erro e resultado usam status/alerta apropriados. Não existe novo overlay próprio.

A confirmação de finalização agora usa `AlertDialogTrigger` no botão existente. Esse ajuste de apresentação associa origem e diálogo: cancelamento e Escape retornam o foco ao botão. Mesmos callbacks, ações e regra de confirmação. O teste confirma retirada do overlay. O diálogo de exclusão do histórico mantém seu mecanismo anterior; foco e leitura reais com tecnologia assistiva ainda exigem inspeção.

Controles essenciais têm alvo mínimo de 44px no contexto de Simulados. Relógio pode quebrar linha e permanece no fluxo mobile; cabeçalho e rodapé não cobrem alternativas. Layout usa consultas ao contêiner, inclusive com sidebar expandida/recolhida. Histórico mantém tabela semântica, cabeçalho disponível e nove campos; no espaço estreito muda apresentação sem ocultar conteúdo. Validação com leitor de tela/Safari é pendente. Hover novo limitado a dispositivo com hover/ponteiro fino; inputs mobile usam 16px e zoom não é bloqueado.

## Arquivos alterados

| Arquivo | Responsabilidade |
| --- | --- |
| `components/simulation-builder.tsx` | Composição, filtros, criação e recentes |
| `components/simulation-runner.tsx` | Execução, mapa, resultado/correção e associação do diálogo |
| `components/simulation-history.tsx` | Histórico e apresentação responsiva |
| `components/simulations.css` | Estilos locais de Simulados; tokens existentes |
| `tests/fixtures/simulations-engine.json` | Snapshot dos contratos do checkpoint |
| `tests/fixtures/simulations.ts` | Fixtures locais, inclusive resultado sentinela e conteúdo longo |
| `tests/helpers/simulation-dom.ts` | Driver offline de componentes reais, relógio e armazenamento de fixture |
| `tests/simulation-dom.test.ts` | Regressões de interação, tempo, respostas, resultado e histórico |
| `tests/simulation-design.test.ts` | Contratos, isolamento, CSS e contraste |
| `examples/create-simulations-preview.ts` | Gerador da prévia estática isolada |
| `docs/archive/p3-05-mock-exams.md` | Este relatório |

Todos os testes anteriores permanecem sem edição.

## Validação

| Verificação | Resultado |
| --- | --- |
| Base anterior | 234/234 testes aprovados |
| Suíte integral | **274/274**, incluindo os 234 anteriores intactos e 40 novos |
| Lint | Aprovado, sem erros |
| `git diff --check` | Aprovado |
| TypeScript | 161 diagnósticos na base e 161 atuais; **nenhum novo ou removido** após normalizar apenas linha/coluna |
| Build convencional | Saiu com código 0, mas sem conclusão das cinco fases; inconclusivo |
| Build com paralelismo limitado | **Aprovado: [1/5] a [5/5], `Build complete`, código 0** |
| CSS e isolamento | Compilação verificada; tokens resolvidos; nenhum arquivo compartilhado de produto alterado |
| QA visual real | Pendente; não substituído por DOM/SSR |

Comparação TypeScript feita com `npx tsc --noEmit --incremental false` nos dois checkouts. Código 2 esperado pelos diagnósticos anteriores; não declarado como TypeScript limpo. Logs e comparação por multiconjunto acompanham o pacote.

O build completo foi executado isoladamente com `RAYON_NUM_THREADS=1`, `UV_THREADPOOL_SIZE=1`, CLI Vinext existente e keepalive do processo de validação, sem alterar scripts de produção. Cinco fases: referências de cliente, referências de servidor, RSC, cliente e SSR. A classificação estática parcial de rotas é uma limitação informada pelo próprio Vinext no log, sem impedir a conclusão.

Contraste calculado dos tokens opacos usados, sem presumir inspeção visual:

| Par | Claro | Escuro |
| --- | ---: | ---: |
| Texto / superfície | 13,69:1 | 12,48:1 |
| Texto secundário / superfície | 5,61:1 | 7,77:1 |
| Texto do primário / primário | 7,01:1 | 7,47:1 |
| Acerto / fundo de acerto | 5,76:1 | 7,54:1 |
| Atenção / fundo de atenção | 5,40:1 | 8,00:1 |
| Erro / fundo de erro | 5,99:1 | 7,55:1 |
| Borda de input / superfície | 4,21:1 | 4,91:1 |
| Foco / superfície | 6,83:1 | 7,60:1 |

Texto supera 4,5:1 e contornos/foco superam 3:1 nesses pares. Contraste real de todos os estados continua parte do QA em navegador.

## Prévia e QA pendente

`Banco_de_Questoes_P3_Simulados_Etapa5.html` contém 21 cenas capturadas dos componentes reais montados em DOM simulado, CSS do projeto compilado e figuras locais. Controles externos de laboratório permitem temas, 1440/1024/768/390/320px, estado visual da sidebar e texto a 200%. Controles do produto estão inativos, sem hidratação e sem conexão à API. Essas cenas não são teste de comportamento: este é coberto separadamente pelos testes DOM.

**QA visual em navegador real: PENDENTE.** No ambiente gerenciado, a skill Sites exige `$control-browser`, indisponível nesta sessão; nenhum servidor, navegador alternativo ou instalação foi iniciado. DOM/SSR/CSS compilado não comprovam pintura, overflow, legibilidade visual, contraste real sobre imagens ou alvos reais. A ampliação de fonte da prévia não equivale ao zoom real de 200%.

Antes de publicar, inspecionar todas as larguras acima em claro/escuro, zoom real 200%, sidebar expandida/recolhida, menu mobile, foco/Tab/Escape, rolagem/overlays, relógio, textos extensos, imagens largas, leitura 20px/Serifada/Amplo e histórico. Testar também em telefone real. Não publicar sem essa inspeção posterior.

## Riscos existentes documentados, sem correção de negócio

- O cronômetro não possui pausa. Preferências visuais não devem sugerir essa capacidade.
- Navegar externamente/recarregar perde seleção ainda não gravada; apenas respostas já persistidas e posição suportam recuperação. O redesign não acrescentou autosave global.
- Finalização manual usa `saving`; expiração também usa a ref original. O servidor é idempotente. Não foi introduzida uma nova trava ou engine para tratar possíveis eventos simultâneos.
- Falha na finalização automática permite nova tentativa pelo efeito original enquanto o prazo permanece esgotado. Política não alterada.
- Contagem de “respondidas” usa `answeredAt`, incluindo branco explicitamente salvo, como na base.
- Catálogo indisponível usa toast e termina o carregamento com configuração vazia, como antes. Sem novo tratamento de negócio.
- Transições e foco de Radix, consulta ao contêiner e tabela em Safari/leitores de tela dependem de QA real. Nenhuma aprovação visual é inferida dos testes.

## Produção e recuperação

Consulta somente leitura ao Site em 16/10/2026: status ativo, última versão **38**. Nenhum save, deploy, push remoto, gravação em banco ou operação sobre dados de produção foi executado.

Branch de entrega: `uiux/p3-simulations-step5`.

Tag de recuperação: `checkpoint/p3-simulations-step5-20261016`.

Bundle: `banco-p3-simulations-step5.bundle`, contendo explicitamente essa branch e essa tag, com histórico completo. O pacote inclui `CHECKPOINT.txt` com o SHA completo do commit e instruções. A recuperação é verificada com `git bundle verify`, listagem dos refs e clone em diretório separado, conferindo HEAD, tag, ancestralidade e árvore limpa.

Recuperação: `git clone --branch uiux/p3-simulations-step5 banco-p3-simulations-step5.bundle banco-etapa5`. Em seguida, conferir `git rev-parse HEAD` e `git rev-parse checkpoint/p3-simulations-step5-20261016`.

Próxima proposta: revisar a Etapa 5 e realizar QA visual real; somente depois, mediante nova autorização, iniciar a Etapa 6 prevista para Banco. Nenhuma parte da Etapa 6 foi executada.
