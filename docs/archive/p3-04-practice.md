# Fase 2 · Etapa 4 — Resolver P3

Implementação local para revisão. **Não publicada, sem nova versão hospedada. Etapa 5 não iniciada. QA visual em navegador real pendente.**

## Base e escopo

- Base confirmada com árvore limpa: `cc4e6129846af5ed92f8ac49a5b19d9a42d20f06`, branch anterior `uiux/p3-dashboard-step3`, tag `checkpoint/p3-dashboard-step3-20261016`.
- Branch desta etapa: `uiux/p3-resolver-step4`. Tag final: `checkpoint/p3-resolver-step4-20261016`. O commit e as instruções de recuperação acompanham o pacote final.
- O bundle inclui explicitamente branch, tag e histórico completo. A recuperação em pasta nova será verificada antes da entrega.
- Fontes de design reutilizadas: `emil-design-eng`, `apple-design`, `break-ui`, `review-animations` e CATALOG/STANDARDS já carregados das fases anteriores. Sem nova pesquisa estética, fonte externa ou dependência.

Foram lidos o Resolver, a rota, MediaGallery, CatalogMultiFilter, ReadingSettings, preferências, classificador de tentativas e o handler de resposta. Nenhum endpoint real foi chamado. Filtros e sessões foram exercitados exclusivamente com fetch local substituído por fixtures; não houve escrita em produção.

## Composição

| Before | After | Why |
| --- | --- | --- |
| Configuração em Card de até 48rem, ícone e filtros em sequência | Conteúdo → restrições opcionais → preferências → disponibilidade/início, na largura útil da página | Agrupar a decisão sem alongar toda a configuração |
| Catálogos e restrições sempre competiam com conteúdo principal | `details` nativo recolhível, com indicação de seleção e rolagem interna das listas | Acesso preservado com menor ruído inicial |
| Muitos badges na identificação | Taxonomia e contexto de prova em texto, com uma hierarquia consistente nos dois fluxos | Legibilidade e nomes extensos, sem decoração por metadado |
| Sessão limitada pelo container `study-page` de 58rem | Escopo exclusivo do Resolver usando a largura disponível | Não recriar faixa vazia nem limitar a 68ch |
| Cabeçalho/rodapé com preenchimento e raios maiores | Superfície contínua, divisórias funcionais e ações claras | Prioridade ao conteúdo intelectual |
| Correção verde/vermelha para todos os resultados | Acerto seguro em sucesso; dúvida/chute em aviso; erro em erro; branco/sem gabarito neutros | Resultado textual e certeza separados da marca azul |
| Skeletons altos e pulsantes | Loading textual e placeholders estáticos; Suspense com texto de preparação | Sem nova animação ou altura fixa de leitura |

A configuração usa container queries em 38rem/58rem de largura útil; mantém uma coluna como base. Disciplinas continuam com seleção de todas/limpar, assuntos e subassuntos com rolagem. Bancas, órgãos, concursos e anos conservam seus componentes existentes, inclusive busca para catálogos longos. A seção opcional permanece montada: abrir/fechar não apaga estado, e o resumo indica quando há filtros ativos.

A sessão conserva dois fluxos: uma questão por vez e lista contínua. O novo `SolverMetadata` é somente apresentação, sem estado ou requisição. Além dos dados antes mostrados, apresenta organização, concurso e subassunto quando já vêm no payload. Não inventa metadados nem adiciona vínculos entre entidades.

## Garantia de preservação funcional

`tests/fixtures/solver-engine.json` registra hashes extraídos do checkpoint anterior, não da implementação nova. Os testes conferem:

1. Todo o bloco entre a primeira leitura de preferências e o primeiro retorno de configuração: estados, efeitos, filtros, construção de fila, carregamento, POST, navegação, reset, totais e progresso **idênticos byte a byte**.
2. Estado e handler de resposta da lista contínua **idênticos byte a byte**, incluindo `savingGate` e callbacks.
3. Todas as expressões de `onChange`, `onCheckedChange`, `onValueChange`, `onAnswered` e `onReset` iguais às da base, independentemente de sua nova posição visual.
4. Todo o CSS anterior recuperável exatamente após retirar o bloco novo do Resolver. O bloco foi inserido antes do Dashboard, que permanece intacto e no fim do arquivo; nenhum teste anterior precisou ser editado.
5. O aproveitamento final continua `Math.round((correct / answered) * 100)`, com fallback 0 para zero respostas.

Continuam iguais: URLSearchParams, `random`, quantidade, fila de IDs, exclusões, batch/paginação contínua, autostart, tipos Estudo/Caderno/Revisão recomendada, horários de gravação, confiança, respostas em branco e finalização. O contador mostra o total recebido da API; o frontend não o recalcula para substituir a regra de elegibilidade.

Apenas os rótulos de apresentação foram refinados: plural de questões disponíveis; texto da seleção de revisão sem promessa de prioridade nova; conclusão remete às tentativas registradas, inclusive quando a fila terminou sem questão. O comportamento permanece o anterior.

### Filtros preservados

| Controle | Comportamento mantido |
| --- | --- |
| Disciplinas | Todas/customizadas, seleção múltipla, selecionar todas e limpar |
| Assuntos | Limitados às disciplinas selecionadas; filhos incompatíveis removidos |
| Subassuntos | Limitados aos assuntos; remoção ao desmarcar pai |
| Bancas/órgãos/concursos | Arrays independentes, multisseleção; nenhum vínculo artificial |
| Anos | Catálogo dinâmico retornado em meta |
| Comentários | all/with/without, mesmos parâmetros |
| Apenas oficiais | Mesmo `sourceType=Oficial` |
| Já erradas, dúvidas e chutes | Mesmo `review=1` |
| Visualização/quantidade | single/continuous, mesmos limites e validação |
| Disponibilidade | `total` da API, nulo diferente de zero; estados disabled preservados |

## Leitura e conteúdo

- Preservados literalmente texto-base, enunciado, alternativas e comentário; sem parser novo, normalização ou alteração de quebras. HTML/Markdown são tratados como antes pelo React.
- MediaGallery não foi editado. Mesmos arrays, ordem, IDs, alt text, links de ampliação e endpoint de mídia.
- Mantida a regra `.question-reading .study-prose { max-width: 100%; }` e a classe original `study-page question-reading`, inclusive para os testes de largura anteriores.
- Escopo novo usa `data-solver-session`; não alcança Simulados. Mantido o padding inicial de 1rem no conteúdo que começa com texto-base e removida a borda/padding superior desse primeiro bloco, como na v35.
- Sem altura fixa em texto-base, enunciado, alternativas ou comentário. Somente listas administrativas de filtros possuem altura máxima e rolagem.
- ReadingSettings/store não foram editados. Mesma chave `banco-questoes:reading:v1`, 14/16/18/20px, Confortável/Serifada, Compacto/Confortável/Amplo, restauração e persistência. As variáveis ficam na área de leitura; controles mantêm sua tipografia.

### Estados das alternativas e correção

| Estado | Apresentação | Guarda preservada |
| --- | --- | --- |
| Normal | Borda funcional e superfície P3 | Nenhuma informação sobre gabarito |
| Hover | Fundo discreto em ponteiro fino | Apenas alternativa normal, não confirmada |
| Foco | Outline visível no rádio/cartão | Primitives Radix, sem atalho global novo |
| Selecionada | Seleção azul P3 | Só escolha do usuário |
| Salvando | Confirmação disabled; no contínuo, rádios também disabled | Mesma regra anterior de cada fluxo |
| Confirmada | Radios bloqueados, realces corretivo/incorreto | Depende de `result`, nunca de `question.answerKey` antes do POST |
| Correta | Verde semântico e texto “Correta” | `result.answerKey` após resposta |
| Incorreta selecionada | Vermelho semântico e texto “Sua resposta” | Mesmo cálculo anterior |

Marcador e rádio permanecem alinhados ao topo em grid com coluna de texto `minmax(0,1fr)`. Número variável de alternativas e textos literais preservados. O comentário permanece fechado inicialmente e só existe na interface após o resultado autorizado; a ação Ver/Ocultar comentário mantém o estado local anterior.

Resultado da resposta usa o texto retornado e mostra o grau de certeza. Anulação não é inventada como novo resultado: o classificador existente devolve `SEM GABARITO` para `answerKey=ANULADA`, e a apresentação após confirmação mostra esse resultado e o gabarito literal. Esse é um cenário defensivo local; não altera a elegibilidade das filas. Há também tratamento visual defensivo para um eventual texto de resultado ANULADA.

## Testes e QA

| Verificação | Resultado |
| --- | --- |
| Baseline | 209/209, zero falhas/skips |
| Suíte integral final | **234/234**, zero falhas/skips |
| Novos testes DOM | 20 com React/Radix, filtros, sessão e leitura reais; somente host/fetch/toasts substituídos |
| Novos testes de contrato/CSS | 5, incluindo hashes da base, guardas e contraste claro/escuro |
| Contraste | **26/26 pares** (22 na suíte + quatro conferências adicionais de foco); mínimo textual **4,90:1** |
| Lint | Passou, sem erros/warnings ESLint |
| `git diff --check` | Passou |
| TypeScript | **161 → 161**, nenhum novo diagnóstico |
| Build normal | Código 0 com fase SSR incompleta: inconclusivo |
| Build final | Passou em execução isolada com paralelismo limitado: cinco fases e `Build complete` |
| Browser real/mobile/zoom 200% | **PENDENTE** |

O build final usou o mesmo CLI instalado com `RAYON_NUM_THREADS=1`, `UV_THREADPOOL_SIZE=1`, um timer para manter o processo até o encerramento do CLI e timeout de 55 segundos. Uma tentativa com o mesmo limite enquanto havia outras validações também deixou log incompleto; a execução isolada final comprovou a conclusão. A causa ambiental exata não foi demonstrada. Não se modificaram scripts, ferramentas, configuração ou dependências para esconder a falha. Log conclusivo: `p3-step4-build-serial-final.log`; logs inconclusivos preservados separadamente.

A comparação TypeScript normaliza apenas a ordem de membros de union em duas mensagens do importador e a localização das mensagens do Resolver, que mudou com os imports. Os mesmos diagnósticos permanecem; a lógica naquelas linhas é idêntica à base.

Cobertura nova: multisseleção hierárquica e limpeza, independência de órgão/concurso, anos, parâmetros e quantidade, preconfirmação sem gabarito/comentário/POST, payload exato de resposta, acerto/dúvida/chute/erro/branco, erro de gravação sem feedback falso, literalidade e mídias, 20px/Serifada/Amplo e restauração por controles reais, mesma instância/seleção ao recolher e redimensionar, opções numerosas/longas, fila vazia/loading, batch contínuo, bloqueio de POST duplicado no contínuo, autostart por IDs e teclado nas alternativas.

Nenhum teste anterior foi removido, alterado ou desabilitado. O helper novo acrescenta as classes HTML ausentes no ambiente JSDOM para executar o Select real; não substitui primitives ou event handlers.

### Prévia

`Banco_de_Questoes_P3_Resolver_Etapa4.html` contém 17 snapshots capturados montando **QuestionSolver e AppShell reais** em DOM simulado, com CSS compilado do projeto. O artefato final é estático, sem hidratação React, POST ou acesso à API real. Links, botões e campos internos estão inativos; os `details` nativos permitem inspecionar seções. As imagens do banco foram substituídas somente nas fixtures da prévia por SVGs locais identificados como demonstração, sem chamada a mídia real.

Cenários: configuração padrão, multisseleção, 14 bancas selecionadas, disponibilidade zero, erro de contagem, loading da sessão, antes da resposta, seleção sem correção, acerto seguro/dúvida/chute, erro com comentário aberto, branco, gabarito anulado defensivo, textos extensos/20px/Serifada/Amplo, lista contínua e conclusão.

Controles externos comparam 1440/1024/768/390/320px, claro/escuro, sidebar desktop expandida/recolhida e texto ampliado. Texto 200% não equivale a zoom real de navegador. Menu mobile interativo, foco, hit testing, layout e scroll real não foram aprovados por screenshots: o ambiente não disponibiliza `$control-browser`, e o fluxo de Sites não permite improvisar outro browser ou servidor de prévia nessa condição.

### Stress e movimento

| Gravidade | Caso | Antes | Depois |
| --- | --- | --- | --- |
| Fragile | Nomes de prova longos | Badges/metadados comprimidos | Texto com wrap, taxonomia e contexto separados |
| Fragile | 320px / 20px / alternativas extensas | Risco de compressão do texto e dos controles | Grid flexível, leitura ampla, certeza em coluna no mobile |
| Fragile | Filtros extensos | Fluxo único longo e listas concorrentes | Conteúdo prioritário e restrições nativas recolhíveis |
| Fragile | Branco / sem gabarito | Mesmo tom de erro em toda não correção | Tons neutros e resultado literal após confirmação |

Achados verificados no código e DOM; proporções e overflow percebido continuam pendentes. Não há novo schema ou limite de conteúdo. As fixtures e seletor de stress vivem fora do aplicativo de produção.

| Before | After | Why |
| --- | --- | --- |
| Transição global de alternativa de 140ms | `transition:none` só no Resolver | Resposta imediata ao teclado e seleção |
| Progress com transição | Atualização imediata no Resolver | Sem animação nova de métricas |
| Skeleton pulsante | Placeholders estáticos e status | Sem carregamento decorativo |

Veredito de movimento por código: **Approve**, sem animação nova. Não equivale a aprovação visual em hardware.

## Arquivos alterados

1. `components/question-solver.tsx` — composição, classes, nomes acessíveis, metadados e feedback visual; engine intacta.
2. `app/globals.css` — bloco exclusivo do Resolver, sem alterar as regras anteriores.
3. `app/resolver/page.tsx` — fallback visual do Suspense, mantendo o componente e boundary existentes.
4. `tests/fixtures/solver.ts` — catálogo/questões determinísticos locais.
5. `tests/fixtures/solver-engine.json` — hashes do checkpoint anterior.
6. `tests/helpers/solver-dom.ts` — driver offline com APIs reais de React/Radix.
7. `tests/solver-dom.test.ts` — vinte regressões funcionais em DOM simulado.
8. `tests/solver-design.test.ts` — preservação, CSS e contraste.
9. `examples/create-solver-preview.ts` — captura/geração estática, fora do build de produção.
10. `docs/archive/p3-04-practice.md` — este relatório.

Sem dependência nova, atualização de pacote, edição de endpoint, serviço, Worker, schema ou dado. AppShell, Dashboard, Simulados e preferências permaneceram intactos.

## Limitações e comportamentos preexistentes

- O contador local `wrong` inclui todo resultado não verdadeiro, inclusive branco e ausência de gabarito; a barra continua com o rótulo anterior “erros”. Não alteramos sua fórmula nem criamos uma contagem separada neste redesign. O feedback individual agora distingue explicitamente os resultados.
- No modo uma questão por vez, alternativas não são bloqueadas durante o POST, somente após resultado; o modo contínuo também bloqueia durante salvamento. Essa diferença já existia e foi preservada, inclusive nos handlers. O efeito de trocar escolha durante uma requisição lenta merece revisão funcional separada.
- Não foi reescrito o tratamento de falha em meta/contagem, retry, fila, reset ou scroll automático. Estados e permissões dependem das mesmas respostas da aplicação.
- Precisam de QA real: viewport compacto, safe areas, zoom, fontes, contraste percebido, mídias largas, teclado mobile, detalhes longos, scroll da lista contínua e mudança de sidebar durante leitura.

A consulta somente de metadados confirmou Site ativo na versão 38 e URL esperada. Nenhuma versão hospedada foi salva/publicada. Não houve deploy de Worker, D1/R2, migrations ou seeds.

Próxima etapa sugerida: **Simulados**, aplicar a composição visual às telas de configuração, execução e resultado, preservando cronômetro, respostas, pontuação e leitura. Depende de nova revisão; **não iniciada**.
