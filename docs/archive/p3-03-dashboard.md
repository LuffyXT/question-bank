# Fase 2 · Etapa 3 — Dashboard P3

Implementação local para revisão. **Não publicada. QA visual real pendente. Etapa 4 não iniciada.**

## Base e escopo

Base conferida com árvore limpa: `496b3608aedec713a489700005a70b232748ac7c`, tag `checkpoint/p3-shell-step2-20261015`. A branch de trabalho é `uiux/p3-dashboard-step3`; a tag final será `checkpoint/p3-dashboard-step3-20261016`. O bundle final inclui explicitamente **a branch e a tag**, além do histórico completo. O commit final é fornecido no handoff e no arquivo de recuperação do pacote, evitando uma referência circular neste documento.

As Etapas 1/2 foram preservadas. Somente a composição do Dashboard mudou no frontend; não mudaram AppShell, sidebar, tema, leitura, outras páginas, dependências, endpoints, serviços ou Worker. A diferença em `globals.css` consiste apenas no bloco de apresentação do Dashboard acrescentado ao fim. As cores continuam nos tokens P3 existentes, sem novo hexadecimal ou redefinição de token.

Foram reutilizadas as instruções oficiais já disponíveis de `emil-design-eng`, `apple-design`, `break-ui` e `review-animations`, com CATALOG/STANDARDS pertinentes. Não houve pesquisa estética reiniciada, nova instalação ou fonte externa.

## Decisões visuais

| Before | After | Why |
| --- | --- | --- |
| Abertura com “Qual será o próximo passo?” e texto genérico | Título “Resumo do estudo”, ação Resolver e acesso secundário Simulados | Hierarquia orientada a trabalho, sem promoção |
| Introdução extensa antes das métricas | Faixa com quatro indicadores sem Cards individuais | Menor altura antes dos dados úteis |
| Atividade em Card, enunciados truncados, bloco de alternativa e Badge | Lista ordenada contínua com enunciado completo, classificação e linha de resultado/certeza | Identificação sem depender de hover; resultado sem decoração |
| Ritmo de hoje repetia os percentuais da faixa | Desempenho geral, com período explícito e dados históricos já retornados | Diferenciar os dois períodos sem inventar indicador |
| Dois Cards de assuntos separados da revisão | Assunto para revisar e assunto mais forte junto da revisão | Proximidade semântica, preservando objetos e valores recebidos |
| Sequência de sete botões rápidos com ícones | Links complementares; ações principais distribuídas na abertura e nas seções | Nove destinos preservados, menor repetição |
| Skeleton pulsante e mensagem de erro em Card | Placeholders estáticos, status de carregamento e alerta sem dados de amostra | Nenhuma animação nova, estados distinguíveis |

O título usa o PageHeading editorial existente. Controles e informação usam system UI; números são tabulares. Não há gráficos ou animação de percentuais. O Dashboard usa container queries: quatro métricas a partir de 42rem de largura útil, duas abaixo disso, uma abaixo de 22rem; atividade e insights ficam lado a lado a partir de 54rem úteis. Isso considera a área restante após a sidebar, em vez de presumir que a largura da janela equivale à do conteúdo. Nenhum limite de largura foi acrescentado às páginas ou à leitura.

A apresentação dos enunciados completos pode produzir uma página mais longa. Essa é uma escolha deliberada para preservar identificação e conteúdo, sem clamp ou truncamento. Os links têm foco visível e alvos de toque de 44px em ponteiros coarse.

## Contrato investigado, sem execução remota

`app/api/dashboard/route.ts` encaminha a requisição para o Worker. Foram lidos `worker/domain/api/dashboard/route.ts`, `lib/types.ts`, `lib/server/statistics.ts` e `lib/study-metrics.ts`. Nenhum deles foi editado. Não foi feita chamada ao endpoint real para obter amostras: o handler chama `ensureDefaultDisciplines`, e os dados de QA ficaram restritos às fixtures locais.

Regras verificadas no código:

- `questionCount`: total de questões com `status != 'Anulada'`. O rótulo “Ativas ou em revisão” foi substituído por **“Exclui questões anuladas”**. Não existe nova contagem.
- Hoje: tentativas de questões não anuladas, com gabarito e `is_correct` definido, filtradas pelo dia em UTC−3 no backend. Brancos permanecem separados dos erros.
- `needsReview`: questões com ocorrência de erro/acerto com dúvida/acerto por chute **ou marcação manual**. O texto agora inclui marcação manual; não se afirma que todas estejam pendentes por um critério novo.
- Atividade recente: ordenação `answered_at DESC, id DESC`, limite atual de cinco no backend. O frontend não ordena, corta nem filtra o array.
- Assunto mais forte e assunto para revisar: seleção e scores calculados pelo serviço existente. O frontend apenas apresenta os objetos retornados; não cria recomendação nem filtra assuntos sem classificação.

### Mapeamento de dados

| Campo recebido | Apresentação anterior → nova | Preservação |
| --- | --- | --- |
| `questionCount` | Questões no banco → mesma métrica, descrição corrigida | Mesmo valor; separador pt-BR |
| `answeredToday` | Respondidas hoje → mesma métrica | Hoje; não confundido com todo o histórico |
| `correctToday`, `wrongToday` | Detalhe de respondidas → mesmo detalhe | Sem incluir brancos como erro |
| `today.blanks` | Detalhe da faixa → mesmo detalhe | Sem derivar por subtração |
| `today.grossPercent`, `today.considered` | Faixa e barra repetida → faixa de hoje | Nenhum recálculo/arredondamento |
| `today.masteryPercent`, `safeCorrect`, `doubts`, `guesses` | Faixa e barra repetida → faixa de hoje | Grau de certeza preservado |
| Demais campos de `today` | Payload já retornava `correct`, `errors`, `doubtCorrect`, `guessCorrect` → continuam no objeto, sem nova transformação | Não criamos exibição ou indicador a partir de zeros sentinela |
| `overallAttempts` | Recebido sem exibição → “Respostas consideradas” em Desempenho geral | Histórico; sem contagem de array |
| `grossAccuracy`, `masteryRate` | Recebidos sem exibição → Acerto bruto / Domínio ponderado em Desempenho geral | Valores históricos do backend |
| `needsReview` | Dois textos com contagem → seção Revisão | Mesmo número; descrição inclui marcações manuais |
| `recentAttempts` | Card/badges → lista sem truncamento | Quantidade, ordem, enunciado, disciplina, assunto, alternativa e resultado preservados; certeza agora explícita |
| `strongestTopic`, `reviewTopic` | Dois Cards → dois blocos contínuos na seção Revisão | Mesmo assunto, disciplina, domínio e número de respostas |

Ausência de `today`, que é opcional no tipo, agora aparece como “— / Detalhamento de hoje indisponível”, sem usar percentuais históricos ou inventar zero. Um `today` presente com zero permanece **0%**. Esse é um ajuste explícito de apresentação de informação ausente, não de fórmula. A tipagem local do JSON elimina dois diagnósticos TypeScript do componente, sem validação ou mudança de payload em runtime.

### Destinos preservados

| Recurso | Link nativo |
| --- | --- |
| Resolver | `/resolver` |
| Configurar sessão | `/resolver?quantity=20` |
| Simulados | `/simulados` |
| Banco | `/banco` |
| Nova questão | `/nova` |
| Caderno de erros | `/caderno` |
| Revisão recomendada | `/revisao` |
| Histórico | `/historico` |
| Importação | `/importar` |

O fluxo continua usando `<a href>`. A exceção local de lint para links HTML documenta esse contrato, como no AppShell, sem alterar a configuração global. Não há router novo, handler de link ou listener global novo no frontend.

## Estados e acessibilidade

| Estado | Tratamento |
| --- | --- |
| Carregando | `aria-busy`, status textual e quatro placeholders estáticos escondidos de leitores de tela |
| Erro HTTP/rede | `role=alert`, mensagem real/fallback existente; nenhum número demonstrativo |
| Dados zerados | Zero na faixa e no histórico; sem confundir com loading |
| Sem tentativas hoje | Nota específica; atividade histórica e percentuais gerais continuam disponíveis |
| Sem atividade recente | Mensagem local de ausência de tentativas, sem exigir cadastrar uma questão que já existe |
| Sem questões não anuladas | Nota e links para cadastro/importação, sem afirmar que anuladas não existam |
| Sem assuntos retornados | Estados independentes para recomendação e assunto mais forte |
| Sem revisão | Contagem 0 e texto explícito; nenhum “tudo dominado” ou recomendação fabricada |
| Texto/contagem longa | Quebra de linha, minmax(0,1fr), números formatados, sem altura fixa no texto |
| Resultado | Texto literal e cores semânticas: sucesso, aviso para acerto incerto, erro, neutro para branco |

A certeza vem do campo `confidence`, nunca inferida de uma cor. Se não houver enunciado, a identificação usa `questionId`. O conteúdo é renderizado como texto React: HTML e Markdown literais não são executados. Não foram criados links inventados para detalhes de questão.

## Testes e verificação

| Verificação | Resultado |
| --- | --- |
| Baseline da Etapa 2 | 190/190, zero falhas/skips |
| Suíte integral final | **209/209**, zero falhas/skips; 19 novos testes |
| Novos testes de contrato/SSR/CSS | 14 testes: valores, percentuais sentinela sem arredondar, rótulos, ordem/quantidade, literalidade, links, estados, dados difíceis, recomendações, CSS e contraste |
| DOM simulado | 5 testes com Dashboard real; fetch isolado, loading/HTTP/rede, cenários e integração com AppShell real |
| Contraste específico do Dashboard | **18/18** pares, claro/escuro; menor razão textual **5,18:1**, foco >= 3:1 |
| Lint | Passou |
| `git diff --check` | Passou |
| TypeScript | **163 → 161** diagnósticos; dois erros locais do Dashboard eliminados, nenhum novo |
| Build normal | Retorno 0 com log incompleto na fase 5; **inconclusivo** |
| Build com paralelismo limitado | As cinco fases e **Build complete**, retorno 0 |
| Browser real / telefone / zoom real de 200% | **PENDENTE** |

Na comparação TypeScript, as mensagens restantes são iguais após normalizar apenas a ordem de membros de union em duas mensagens do importador. Não foram corrigidos erros de outras telas para reduzir a contagem.

O build limitado usou o mesmo CLI instalado, `RAYON_NUM_THREADS=1`, `UV_THREADPOOL_SIZE=1`, um timer para manter o processo vivo até o encerramento do CLI e timeout de 55 segundos. Não mudou script, Vite config, versão ou ferramenta de produção. O problema do build normal é registrado separadamente; o resultado não demonstra sua causa nativa exata. O log conclusivo está em `p3-step3-build-single-thread.log`.

O teste integrado ao AppShell preserva a mesma instância do Dashboard/lista e uma única requisição ao recolher e simular larguras 1440/1024/768/390/320. Não comprova layout ou pintura. Testes de leitura e navegação anteriores permanecem na suíte integral.

## Prévia isolada e QA pendente

`Banco_de_Questoes_P3_Dashboard_Etapa3.html` contém CSS compilado e HTML SSR do **mesmo DashboardView e AppShell**, com dez cenários determinísticos. O gerador é `examples/create-dashboard-preview.ts`, fora do build de produção e excluído da análise TypeScript pelo diretório examples já existente. As fixtures vivem em testes; o componente publicado não as importa.

A prévia permite comparar tema claro/escuro, larguras 1440/1024/768/390/320, estado desktop expandido/recolhido e texto ampliado. Não faz fetch nem navega para APIs/Site. Os controles internos estão inativos: não há hidratação React. O controle externo de texto 200% **não equivale a browser zoom real**. O menu mobile, foco real e scroll devem ser verificados no aplicativo em navegador.

O ambiente gerenciado não disponibiliza `$control-browser`; o fluxo de Sites orienta não iniciar servidor de prévia nem instalar/improvisar outro navegador nessa condição. Portanto, não há screenshots ou aprovação visual declarada. A prévia é um artefato de revisão, não validação já executada.

### Stress test de código

| Gravidade | Campo/caso | Finding verificado no código | Tratamento e local |
| --- | --- | --- | --- |
| Fragile | Enunciado longo | `truncate` escondia identificação sem expansão | Texto completo e pre-wrap em `components/dashboard.tsx:93`, `app/globals.css:408` |
| Fragile | Zero hoje com histórico | Repetição de percentuais de hoje não apresentava os três campos históricos recebidos | Seção com período explícito em `components/dashboard.tsx:126` |
| Fragile | today ausente | Fallback visual 0 poderia sugerir informação efetivamente medida | Ausência explícita em `components/dashboard.tsx:73` |
| Fragile | Grande contagem/nome composto | Layout precisava ceder sem tirar dados ou ações | Fixtures de 1.234.567 / textos completos, containers e wrap em `app/globals.css:387` |

Os três primeiros achados são de código, não de screenshot; o último é risco estrutural mitigado e testado sem medição visual. Os cenários ficam no seletor externo da prévia, não no Site. Casos que se mantêm: ordem e quantidade do array, string literal, zero, erro e todos os destinos. Nenhuma decisão de negócio depende do toggle.

### Movimento

| Before | After | Why |
| --- | --- | --- |
| Loading pulsante com Skeleton | Placeholders estáticos | Sem movimento decorativo |
| Dois Progress de percentuais | Valores tipográficos com período explícito | Nenhuma animação de números/barras |

Veredito de código de movimento: **Approve**, sem animação nova ou transição de página. Isso não aprova a aparência visual nem o conforto em hardware real.

## Arquivos alterados

1. `components/dashboard.tsx` — único componente de produção modificado.
2. `app/globals.css` — bloco Dashboard, sem alterar o conteúdo anterior.
3. `tests/fixtures/dashboard.ts` — cenários determinísticos, sem importação pelo frontend.
4. `tests/dashboard.test.ts` — contrato, SSR, CSS e contraste.
5. `tests/dashboard-dom.test.ts` — estados assíncronos e integração com AppShell.
6. `examples/create-dashboard-preview.ts` — gerador estático isolado.
7. `docs/archive/p3-03-dashboard.md` — este relatório.

Nenhuma dependência acrescentada ou atualizada. Nenhum teste anterior removido, enfraquecido ou desabilitado.

## Riscos e continuidade

Pendências: medir overflow/hit testing real; balanceamento de colunas com enunciados extensos; densidade percebida; zoom de 200%; sidebar junto ao Dashboard em todas as larguras e temas; foco/scroll/teclado em navegador e telefone. Suporte a container queries deve ser conferido nos navegadores efetivamente usados; em browsers sem suporte, a composição base permanece em uma coluna e duas métricas, sem ocultar conteúdo.

Não houve novo problema de negócio corrigido silenciosamente. Observação de contrato: `today.doubtCorrect` e `today.guessCorrect` são zeros explícitos no handler atual, embora o tipo carregue esses campos. Não os reinterpretamos nem alteramos o backend.

A consulta somente de metadados confirmou versão hospedada 38, status ativo e URL esperada. Nenhuma versão foi salva/deployada; nenhum fetch ao endpoint real, migration, seed, write D1/R2 ou deploy de Worker ocorreu.

Próxima etapa sugerida: **Resolver**, aplicar a composição P3 à área de concentração, preservando largura v38, espaçamento v35, Ajustes de leitura, filtros e respostas. Depende de nova revisão; **não iniciada**. Publicação depende também de inspeção visual real e autorização expressa.
