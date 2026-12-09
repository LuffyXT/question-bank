# Banco de Questões — P3 Tinta Azul — Etapa 8

16/10/2026. Reformulação exclusivamente visual/organizacional do importador. **Não publicado; nenhuma versão hospedada salva; Etapa 9 não iniciada.**

## Base e auditoria

Base aprovada: `441a19359a384f1fc34812d7c03addd2697b1915`; branch `uiux/p3-question-form-step7`; tag `checkpoint/p3-question-form-step7-20261016`. HEAD, tag, árvore limpa e ancestralidade de todas as tags P3 anteriores foram conferidos antes de criar a branch `uiux/p3-import-step8`.

O inventário funcional foi registrado em `docs/archive/p3-08-import-contracts.md` **antes de alterar produto**. Ele documenta formatos, extração, staging, campos, hierarquia, base compartilhada, mídia, revisão, seleção, confirmação, sublotes, falhas e limitações anteriores. Esta entrega não presume comportamentos a partir de protótipos.

## Arquivos alterados e isolamento

Produto: `components/question-importer.tsx` e novo `components/question-importer.css`.

Suporte: `tests/fixtures/importer-engine.json`, `tests/fixtures/importer.ts`, `tests/helpers/importer-dom.ts`, `tests/importer-design.test.ts`, `tests/importer-extraction.test.ts`, `tests/importer-interactions.test.ts`, `examples/create-importer-preview.ts`, este relatório e o inventário de contratos.

Nenhum arquivo de teste anterior foi alterado. Nenhuma mudança em parsers, extração, seleção/lotes, serviços, APIs, backend/Worker, D1/R2, dados, schema ou migrations. Formulários da Etapa 7, Banco, Resolver, Simulados, Dashboard, AppShell, Histórico, Configurações e `/classificar` estão intactos. MediaEditor/MediaGallery e tokens globais permanecem idênticos. Os testes comparam bytes desses arquivos com o checkpoint; os corpos de lógica de QuestionImporter/CandidateEditor e todos os callbacks são verificados por AST/hash contra o arquivo de origem real no Git.

## Antes / depois

Antes: entrada em caixa tracejada, arquivos como badges, documento/seleção/resultado em Cards e etapas em badges; nomes de documentos/histórico truncados; texto-base sem título na leitura integral.

Depois: entrada em região editorial simples, lista de arquivos com quebra de nomes, histórico compacto, etapas reais em linha discreta com `aria-current=step`, cabeçalho de documento sem truncamento, seleção como barra administrativa em fluxo, candidatas como artigos e resultado como seção. O título da base agora aparece na revisão e na conferência integral. Não foi criado wizard, passo, contador, automação nem ação nova.

O único Card por candidata foi substituído por artigo delimitado; preserva o reconhecimento de cada registro em lotes extensos. Avisos, conflitos e decisões de duplicata continuam distinguíveis por título/texto, não apenas cor. Cores avulsas de falha e duplicata foram substituídas por tokens P3 locais. Conteúdo intelectual continua em campos de texto literal, sem editor rich-text.

## Inventário de regiões, estados e controles

| Região | Estados reais apresentados | Controles preservados |
| --- | --- | --- |
| Entrada | Sem arquivo, arquivo(s) escolhido(s), texto colado, análise pendente, erro de formato/leitura/preparação | Input múltiplo TXT/PDF/DOCX, Textarea, Preparar para revisão |
| Histórico | Vazio, carregado, falha, carregamento inicial | Abrir importação existente; gabaritos auxiliares continuam excluídos da lista |
| Documento e etapas | Revisão, Conferência, Conclusão; status e data recebidos | Atualizar, Nova importação, Continuar/Finalizar conforme etapa |
| Resumo | Prontas após revisão, com avisos, possíveis duplicatas, já importadas | Contagens existentes calculadas dos candidatos; não são progresso percentual |
| Seleção | Nenhuma, parcial, total; preparação e confirmação separadas | Checkbox, selecionar/desmarcar todas já existentes; salvar/confirmar selecionadas na revisão |
| Candidata | Pendente, Revisada, Importada, Descartada, Removida; recolhida/aberta; bloqueada | Seleção, recolhimento, campos originais, salvar revisão, remover candidato |
| Conteúdo | Enunciado, alternativas 2–26, comentário, base extensa e mídias | Edição dos mesmos campos; título/conteúdo da base continuam somente leitura |
| Taxonomia/metadados | Valores conhecidos/ausentes, classificação sugerida/confirmada, conflitos, entidades faltantes | Disciplina Select; assunto/subassunto e demais inputs textuais reais; Criar e vincular e aplicar equivalentes |
| Gabarito | Identificado, ausente, Anulada, separado | Select existente, edição e Relacionar gabarito separado |
| Duplicata | Possível duplicata, decisão ausente/selecionada | Manter ambas, descartar a nova, substituir, com regras originais do servidor |
| Conferência | Somente Revisadas; seleção deliberada, resumo e leitura completa | Ver questão completa, voltar/editar, Finalizar selecionadas |
| Processamento | Extração/preparação, salvamento/confirmação de sublotes | Mensagens reais de quantidade processada; botões desabilitados como antes |
| Resultado | Sucesso completo, parcial, falha total ou comunicação ambígua | Causas por questão, revisar pendentes, link nativo `/banco`, nova importação |
| Descarte | Confirmação explícita, erro ou resposta do servidor | Continuar revisando / Descartar pendentes; preservação de questões efetivadas |

## Extração preservada

TXT: UTF-8 com rejeição de bytes inválidos. DOCX: Mammoth e DOMParser, blocos/listas e figuras isoladas sob delimitadores explícitos. PDF: PDF.js, worker local e camada textual, com identificação de elementos visuais; PDF escaneado sem texto exige OCR/revisão externa. **Nenhum OCR ou IA foi acrescentado.**

O input conserva exatamente extensões/MIMEs anteriores; `extractFile` também aceita MIME `text/*`, comportamento anterior documentado. Arquivo vazio mantém o caminho de erro/aviso do parser/servidor; não foi criada uma interpretação alternativa. As regras anteriores de normalização/extrator continuam iguais. A promessa é ausência de transformação adicional pela UI, não reversão das regras de extração anteriores.

Ao preparar, os itens seguem como `{name,type,size,hash,text,notes,hasVisual}`. Texto colado mantém trim e cálculo de tamanho originais. Um erro de extração interrompe o POST de todo o lote; servidor limita a dez documentos e valida antes de inserir staging. Não foram instaladas bibliotecas.

Os testes usam o extrator real para TXT, o parser real e mocks determinísticos das bibliotecas DOCX/PDF para exercitar a integração existente. Esses testes não são homologação visual de todos os arquivos PDF/DOCX do mundo, nem usam documentos reais de produção.

## Integridade intelectual, textos-base e imagens

A apresentação não reescreve numeração, enunciado, alternativas, gabarito, comentário, título/conteúdo de base ou metadados. HTML/Markdown e código permanecem texto. Textareas serializadas na prévia contêm seus valores efetivos, não placeholders que simulam preenchimento. O backend mantém sua validação/limpeza anterior; nenhum contrato de armazenamento foi alterado.

IDs/letras/posições das alternativas são preservados. Somente inclusão/remoção explícita executa a regra anterior de rotulação/remapeamento do gabarito. Ausência não recebe resposta presumida. `ANULADA` permanece opção real da importação.

`baseTextCandidateId` vincula a candidata à base de staging; `confirmedBaseTextId` é reutilizado nas confirmações seguintes do mesmo texto. A UI mostra a base selecionada pelo ID original. Não cria nem edita base definitiva ao abrir/revisar a tela. O servidor continua promovendo a base uma vez e transferindo os vínculos de mídia no commit. Títulos/conteúdo da base não ganharam editor novo.

| Referência | Antes da confirmação | Após confirmação original do servidor |
| --- | --- | --- |
| Questão extraída | `ImportCandidate.id` | `confirmedQuestionId` |
| Texto-base | `ImportBaseText.id` + `baseTextCandidateId` | `confirmedBaseTextId` reutilizado |
| Figura da candidata | Proprietário `candidate`, ID de staging | Proprietário question, ID definitivo |
| Figura da base | Proprietário `importBaseText`, ID de staging | Proprietário baseText compartilhado |

Uploads automáticos DOCX já existentes só ocorrem depois de preparar staging, por associação explícita de número; até quatro grupos concorrentes, sequenciais por proprietário. Figuras não associadas ou falha de upload exigem associação manual, com aviso mantido. PDF não ganha upload de imagem fabricada. MediaEditor/MediaGallery preservam associação, descrição, ordenação, exclusão/substituição, URLs, FormData e confirmação. A prévia inclui figuras grandes ilustrativas e múltiplas figuras por questão/base; os testes verificam as referências e a ordem. Nenhum upload real foi realizado.

## Revisão, validação, confirmação e falhas

**Abrir, recolher, navegar entre revisão/conferência ou mudar tema/sidebar não confirma questões.** Preparar grava staging pelo POST existente; salvar revisão atualiza staging. Criar e vincular entidade continua sendo mutação explícita do cadastro, após o diálogo existente. Não se afirma que todo o fluxo de revisão seja somente leitura.

A candidata mantém disciplina → assunto → subassunto, com limpeza dos filhos incompatíveis. Banca/órgão/concurso permanecem independentes. A criação contextual manda `{kind,value,applyAll}` ao endpoint original; o servidor resolve o pai real e restringe equivalentes pela mesma hierarquia. A disposição dos controles não classifica nem cria vínculos sozinha.

Confirmação segue os dois caminhos existentes: salvar revisões selecionadas e confirmar apenas as que retornam Revisada; ou conferir as já revisadas e finalizar só as marcadas. Dirty drafts bloqueiam avançar/finalizar sem salvamento, conforme a regra anterior. Seleções deliberadamente excluídas continuam preservadas em atualizações e no retorno da conferência.

Todos os lotes continuam limitados a duas candidatas. Apenas rejeição HTTP 429 tem uma repetição limitada. Em falha de transporte ambígua não há reenvio cego; o GET final reconcilia por ID/estado/confirmedQuestionId. Resultado parcial mantém causas e registros pendentes, sem conclusão forçada. O resultado completo só aparece após resposta e reconciliação. O link final permanece `/banco`.

Os estados `processing`/`saving` e botões desabilitados bloqueiam cliques repetidos pela UI nos casos testados. **Não há ref de exclusão mútua nos handlers anteriores**, e essa garantia não é estendida a submissões programáticas concorrentes. Nenhuma nova lógica de duplicidade foi introduzida; as guardas/revalidações de servidor permanecem intactas.

## Acessibilidade e responsividade estrutural

CSS confinado a `[data-question-importer]`, portais `[data-import-dialog]`/`[data-import-select]` e classe local de loading. Seletores de ação usam `data-slot=button`, sem impor altura aos botões Radix de checkbox. Rótulos clicáveis preservam a área de seleção; título da candidata passou a se associar ao checkbox por ID. Altura mínima de controles/áreas de toque: token de 44px no tamanho padrão.

Seções e artigos têm títulos; etapas reais possuem `aria-current=step`; carregamento e mensagens de sublote usam status; formulário e ação conservam erros completos. Todos os nomes acessíveis e controles Radix permanecem. O loading deixou a Skeleton de altura fixa e passa a identificar a operação por texto. Não há overlay ou barra fixa nova.

Grades dependem da largura útil do container: uma coluna estreita; campos em duas a partir de 38rem e quatro quando há espaço a partir de 62rem; entrada/histórico em colunas somente com largura suficiente. Remoção de alternativa vai à linha seguinte no compacto. Textareas possuem altura mínima e resize vertical, crescimento por conteúdo onde suportado, sem limite máximo de texto. Nomes longos quebram linha em vez de desaparecer.

O resumo compacto na conferência continua limitado a três linhas; o `details` da questão completa mantém conteúdo integral, base/título, comentário e mídias, sem truncamento. Recolhimento da candidata mantém `hidden` e preserva o componente montado. Nenhum virtualizador/remount por breakpoint foi introduzido.

Contraste testado nos dois temas: texto normal >=4,5:1; bordas/foco >=3:1 nas combinações verificadas dos tokens. Foco visível e reduced motion herdam a fundação intacta. JSDOM comprova estrutura/handlers e Escape do Select com retorno de foco, não comportamento completo de teclado/Tab/leitor de tela.

## Testes e intermitência

Baseline: 376 testes. Resultado final: **441/441 testes aprovados**, zero skips, zero cancelamentos; **65 novos testes**, preservando os 376 anteriores. Comando normal `npm test` / `npm run test:site`, com a separação original da integração Worker inalterada. Os novos testes cobrem todos os contratos descritos, usando fixtures/mocks; nenhuma requisição mutável a produção.

A execução normal inicial passou em **440/440**, zero skips. Foi acrescentado um caso específico de múltiplas figuras/ordem, motivando a execução integral final. Nenhum teste anterior foi modificado para obter aprovação. Intermitência da Etapa 7 permanece no backlog. Nesta etapa, as duas execuções integrais normais terminaram aprovadas (440/440 e 441/441); **zero falhas observadas em duas tentativas**. Execução sequencial não foi necessária. Isso não prova ausência universal de intermitência.

TypeScript: **161 diagnósticos na base e 161 atuais, zero novos e zero removidos**, por multiconjunto das mensagens completas, normalizando somente coordenadas. O comando retorna 2 por esses erros anteriores em ambas as bases. **Lint, git diff --check e isolamento CSS aprovados**. Build final **aprovado**, saída 0, cinco fases completas e **Build complete**, com `RAYON_NUM_THREADS=1` e `UV_THREADPOOL_SIZE=2`. A primeira tentativa saiu 0 antes da conclusão; foi rejeitada como evidência de sucesso e seu log foi preservado. A repetição isolada concluiu. O aviso de classificação estática de rotas do Vinext permanece no log. Nenhum script de produção foi alterado.

## Prévia HTML e limites de QA

`examples/create-importer-preview.ts` captura React/Radix/MediaEditor reais em DOM simulado, CSS compilado e fixtures determinísticas. O HTML independente contém **23 cenas**: antes do checkpoint; entrada vazia; arquivos longos; texto colado; extração pendente; erro de leitura; questão aberta; classificação incompleta/conflitos/duplicata/visual; base e alternativas extensas; muitas candidatas; criar/vincular; gabarito separado; salvamento pendente; validação; conferência integral; confirmação pendente; parcial; ambígua; sucesso final; descarte; nenhuma questão; erro de metadados; carregamento.

Laboratório separado do produto: 1440/1024/768/390/320px, claro/escuro, sidebar expandida/recolhida e texto 200%. Produto inerte, sem hidratação, sem conexão à API. Links gravam o destino real como informação e ficam inativos. Todas as imagens são SVGs locais ilustrativos 1200×480, não mídias de produção. Nenhum pedido de rede é executado pela prévia.

**QA visual e interativo real: PENDENTE.** Não há screenshots nem medições computadas de layout/overflow desta etapa. Texto 200% é simulação de tamanho, não zoom real. JSDOM não faz layout, pintura ou Tab nativo. A estrutura foi verificada nos tamanhos solicitados; apresentação/contraste efetivamente pintado, overflow, foco/scroll/touch e zoom real exigem navegador.

O skill [Sites](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md) determina: “If `$control-browser` is unavailable, skip browser QA”. A capacidade oficial não está disponível. Por isso não foi iniciado servidor nem improvisado outro navegador. O usuário autorizou a prévia estática nessa condição; a publicação permanece proibida e depende de QA posterior.

## Backlog transversal preservado e dependências

1. Banco: 320px + texto 200% no laboratório gerou documento de 378px por paginação insuficientemente adaptativa; já reproduzido na cena anterior 5A. Banco/paginação intactos. Não equivale a zoom real.
2. Formulários: possível perda da seleção automática após criar assunto/subassunto; não corrigida aqui. Importação usa endpoint próprio de criar e vincular e refresh/merge de drafts; os mocks verificam pedido/resultado, sem homologar navegador/backend real.
3. Formulários: retorno de foco do diálogo contextual. Importação também usa diálogos controlados sem Trigger. O redesenho não corrige esse mecanismo. Fechamento e ausência de overlay são testados; foco real pós-diálogo requer inspeção e escopo autorizado.
4. Formulários/Importação: sem proteção para alterações não salvas. A importação persiste seleção/etapa em sessionStorage, **não o conteúdo dos drafts**. Mudanças de interface conservam o estado montado; saída/F5 pode perdê-lo. `sessionStorage.setItem` anterior não possui catch.
5. Formulários: edição permitida durante save. Importação conserva a própria política: operação global bloqueia candidatas por locked/processing; save individual usa saving para ações, sem tornar todo campo inativo. Não alterar silenciosamente.
6. Testes: falhas intermitentes de foco em Simulados e execução intermediária inconclusiva da Etapa 7 continuam registradas. Nenhum teste anterior foi ajustado nesta etapa. Frequência local e tentativas da Etapa 8 são anexadas abaixo.
7. QA visual/interativo completo permanece pendente, inclusive publicação final.
8. Importador: reabrir histórico na conclusão usa confirmedCount como fallback de “adicionadas nesta finalização”, sem dado separado da última finalização. Label/contagem são anteriores; não se inventou novo contador. Se resultado após erro não puder ser reconfirmado por GET, atualizar antes de repetir é a política existente.
9. Importador: não há trava por ref para handlers programáticos; UI usa estados/desabilitação e servidor reconcilia IDs. Não declarar garantia absoluta de exclusão mútua. Cancelar/abrir novos contextos durante operações segue os handlers anteriores; não foi alterado.

Os itens devem ser resolvidos ou receber decisão explícita em escopo autorizado antes da publicação final. Nenhum problema de negócio foi corrigido silenciosamente.

## Checkpoint e próxima etapa

Branch local: `uiux/p3-import-step8`. Tag: `checkpoint/p3-import-step8-20261016`. O pacote final registra SHA completo, bundle e recuperação em clone separado, preservando todas as referências P3 anteriores.

A consulta somente leitura da hospedagem em 16/10/2026 confirmou status ativo e versão 38. Nenhuma operação de salvar versão hospedada, publicar, sincronizar fonte remota ou gravar dados de produção foi realizada.

Próxima etapa proposta: **Etapa 9 — Revisão de Classificação (`/classificar`)**, mediante nova autorização, com auditoria dos contratos e redesign local próprio. Não executada. A Etapa 8 termina aqui para revisão.
