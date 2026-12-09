# Banco de Questões — P3 Tinta Azul — Etapa 9

16/10/2026. Redesign local da Revisão de Classificação. **Nenhuma publicação, versão hospedada nova, sincronização remota ou alteração de dados de produção. Etapa 10 não iniciada.**

## Base e auditoria anterior à edição

Base: `a77189b147bab7c417e71770616c3ef176f70095`, branch `uiux/p3-import-step8`, tag `checkpoint/p3-import-step8-20261016`. HEAD/tag/árvore limpa e ancestralidade das tags P3 foram conferidos antes de criar `uiux/p3-classification-step9`.

`docs/archive/p3-09-classification-contracts.md` foi registrado antes de alterar produto. A auditoria leu o componente/rota reais, proxy, Worker de classificação, POST/GET meta, helper de assunto, contratos de questão e testes existentes. O arquivo detalha fontes, elegibilidade, ordenação, limite, seleção, operações e limites anteriores. Não houve reconstrução a partir da v38.

## Resultado e arquivos

Produto alterado: `components/classification-review.tsx` e novo `components/classification-review.css`.

Suporte adicionado: `tests/fixtures/classification-engine.json`, `tests/fixtures/classification.ts`, `tests/helpers/classification-dom.ts`, `tests/classification-design.test.ts`, `tests/classification-interactions.test.ts`, `examples/create-classification-preview.ts`, inventário e este relatório. Um ajuste temporal pontual em `tests/importer-design.test.ts` é explicado abaixo.

A fila usa artigos separados por linhas, sem Card por questão nem badges para todos os metadados. Os controles ficam na largura útil da página, sem coluna fixa de 360px. Registrado e rascunho aparecem separadamente. O enunciado completo é acessível em details nativo e existe link nativo para o editor real. Lote, novo cadastro e reclassificação global têm alcance identificado. Nenhuma nova operação de persistência, regra de classificação ou chamada de API foi acrescentada.

## Before / After / Why — revisão Emil

| Before | After | Why |
| --- | --- | --- |
| Cards por registro, badges por metadado, coluna lateral fixa | Artigos com divisores, contexto em lista descritiva e cadastro recolhível | Reduzir recipientes e preservar largura para curadoria; `classification-review.tsx`, seções classification-question/catalog |
| Enunciado sempre clamped, sem acesso integral nesta rota | Resumo compacto + details nativo com texto completo e link para editor | Distinguir triagem e leitura sem transformar o texto; classe classification-statement |
| Campos editados sem distinguir o valor registrado | Linha de classificação registrada + indicador de edição local não salva | Não apresentar alteração de controle como confirmação da API; classe classification-draft |
| Controles sem associação direta Label/ID | IDs estáveis e htmlFor em campos e checkbox/título | Melhorar nome/foco/área clicável; helper Field e classification-question-heading |
| Grade condicionada ao viewport e coluna de catálogo fixa | Container queries 36/62rem e minmax(0,1fr) | Adaptar à largura efetiva com sidebar aberta/recolhida; CSS local |
| Erro inicial também mostrava “nenhuma pendência” | Vazio só sem erro; loading com status textual | Distinguir ausência real de registros e falha de carregamento |
| Confirmação em lote sem explicitar diferença dos campos editados | Explicação do alcance: confirmar usa registros; aplicar lote usa campos globais | Evitar que rascunhos sejam confundidos com a ação confirmada |
| Reclassificar sem explicação do alcance | Nota de que abrange todas as questões automáticas, inclusive fora da fila | Não induzir que somente selecionadas ou as 500 recebidas serão afetadas |

Aplicação das skills: `emil-design-eng` orientou densidade, alinhamento e discrição; `apple-design`, previsibilidade e hierarquia/legibilidade, sem importar vidro/gestos estranhos à identidade aprovada; `break-ui`, fixtures plausíveis no mesmo boundary do GET e estados Demo/Worst case/vazio/um/500; `review-animations`, ausência de novas animações em revisão repetitiva; `mobile-native`, fontes de input 1rem, toque, zoom preservado e necessidade de hardware.

Foram lidos os cinco SKILL.md locais de `uiux-fase1b-20261015/reference/emil/`, além de `break-ui/CATALOG.md`. Nenhum deles autoriza alterar dados/negócio ou obriga publicar. A autorização de implementação do usuário prevalece sobre o fluxo genérico “report and stop” de break-ui.

## Contrato real e limites que não foram inventados

GET `/api/classifications` retorna `{questions}` com flag `classification_review_required=1`, ordem `updated_at DESC,id DESC`, até **500**. Não existem filtros, paginação, total global ou classificação sugerida separada. A interface mostra **registros recebidos**, sem chamar esse número de total do banco/pendências globais. O servidor não foi alterado para fornecer novos dados. Um estado “sem resultado após filtros” não foi fabricado onde não há filtros.

A classificação automática da lista já é **valor registrado**, pendente de revisão; não é um segundo conjunto de sugestões pronto para ser aplicado por montagem. Confiança Alta/Média/Baixa não é porcentagem ou diagnóstico automático de incorreção. Método, origem e revisão de comentário ficam identificados separadamente. Subassunto ausente não é marcado como inválido.

O GET não contém base/título, alternativas, imagens, gabarito, topicId/subtopicId ou datas. A Etapa 9 não acrescentou GET de detalhe nem simulou esses campos. O enunciado entregue é mostrado integralmente, preservando parágrafos, espaços, Unicode e HTML/Markdown como texto. O link `/questoes/{id}/editar` é o mesmo destino já usado no Banco e permite consultar o restante no formulário aprovado. **A presença/legibilidade de base, imagens e alternativas não foi homologada dentro da fila, pois esses dados não são parte do seu contrato.** As etapas anteriores permanecem intactas.

## Mapeamento dos controles e persistência

| Controle/ação | Fonte ou envio preservado | Alcance real |
| --- | --- | --- |
| Selecionar questão | Mesmo toggle de selected IDs | Só os IDs explicitamente marcados; sem selecionar tudo nem paginação |
| Disciplina individual | Select de `/api/meta`, estado local string | Envia Number(disciplineId) no save |
| Assunto/subassunto individual | Inputs textuais reais | Valores locais; não são selectors de IDs |
| Confiança individual | Select Alta/Média/Baixa | Envia classificationConfidence |
| Salvar classificação | PATCH `{action:"update-one",ids:[id],disciplineId,topicName,subtopic,classificationConfidence}` | Somente classificação dessa questão; sem enunciado/comentário/base/mídia no payload |
| Confirmar sugestões | PATCH `{action:"confirm",ids:selected}` | Confirma classificação **registrada**, ignorando drafts/valores do formulário de lote |
| Aplicar em lote | PATCH `{action:"batch-apply",ids:selected,disciplineId,topicName,subtopic,classificationConfidence}` | Somente selecionadas, com os quatro campos globais |
| Reclassificar questões automáticas | PATCH `{action:"reclassify-automatic"}` | Todas com método Automática; não só fila ou seleção |
| Nova disciplina | POST `/api/meta` `{name}` | Cadastro explícito, opção ordenada, ID do servidor selecionado no lote; não classifica questões |
| Ler enunciado completo | details nativo, sem handler de gravação | Apenas texto já recebido |
| Abrir questão no editor | Âncora nativa da rota existente | Navegação explícita; não salva drafts desta tela |

Campos globais mantêm defaults: disciplina/assunto/subassunto vazios, confiança Alta. Editor individual mantém os quatro useStates inicializados da questão. `working` desabilita ações como antes; não cria mutex/ref novo, não bloqueia toda edição nem navegação. Seleção pode mudar durante a operação, como antes.

`patch` só atualiza a fila/limpa seleção e emite toast após response.ok. Erro preserva os valores/seleção e a causa recebida. Não há atualização otimista. `updated` do servidor é usado no toast da reclassificação; teste com 721 atualizadas e apenas três recebidas impede confundir os dois números.

Não há sucesso parcial por ID ou limite de sublote explícito nessa rota. Erros são gerais. Não foram copiados mecanismos do importador. O método Manual é excluído do WHERE da confirmação; sua presença pendente pode continuar na resposta. A UI mostra a fila retornada, sem simular retirada. A montagem continua somente GET/GET; abrir enunciado, cadastro recolhível, mudar tema/sidebar ou digitar não faz PATCH/POST.

## Hierarquia e riscos anteriores — sem correção silenciosa

**Limitação anterior relevante:** nesta rota assunto/subassunto são texto, e trocar disciplina não limpa filhos locais. O backend procura/cria assunto pelo nome sob a disciplina enviada no salvamento explícito. Não há seletor de filhos por IDs nem envio de topicId/subtopicId. Os handlers e esse contrato são idênticos ao checkpoint. Um teste diferencial executa a base real e a versão atual para comprovar a preservação, sem alegar nova limpeza.

**Risco funcional encontrado:** PATCH de classificação escreve discipline_id/topic_id/subtopic, mas não limpa/atualiza subtopic_id. Portanto não se pode prometer integridade completa de IDs hierárquicos por esse endpoint anterior. Precisa de correção funcional própria e testes de backend, fora do escopo visual, antes da publicação ou de decisão explícita. Nada foi renomeado/recadastrado pela simples montagem/layout.

Não existe criação contextual de assunto/subassunto; somente disciplina. Não foi compartilhada a lógica de criação do formulário da Etapa 7. Nos testes reais React/Radix em DOM simulado, criar disciplina aqui manteve a seleção de cada editor e selecionou o ID novo no lote, sem reproduzir o reset observado na Etapa 7. Navegador real ainda precisa confirmar esse resultado.

Outros limites preservados: meta retorna somente ativos; disciplina inativa já vinculada pode não aparecer no Select. Estados locais de editores sobreviventes não se sincronizam automaticamente após reclassificar e podem conter o rascunho anterior; o novo indicador visual o distingue do registro atualizado, sem modificar a lógica. Payload HTTP 200 sem questions ainda vira fila vazia; o handler antigo não valida shape. Não se declara resolvido nenhum desses contratos.

## Conteúdo, navegação e estado

O novo details mostra o mesmo `question.statement`, sem replace/trim/interpretação. O resumo tem clamp apenas como resumo. A leitura integral não possui altura máxima nem limite de caracteres, usa white-space:pre-wrap, overflow-wrap:anywhere e largura útil da página, evitando restaurar a coluna estreita anterior. Imagens/alternativas/base do editor não são reimplementadas nem tocadas.

IDs/keys dos registros e opções existentes são preservados. Testes verificam identidade do input, valor local e seleção depois de alternar sidebar/tema/1440/1024/768/390/320. Não há router próprio, listener global, autosave, persistência de draft ou classificador em effect. Navegar para editor pode perder edição local; há informação textual e não foi introduzida proteção de saída diferente da aplicação anterior.

## Acessibilidade, mobile e movimento

Campos receberam IDs/htmlFor estáveis; título da questão é área clicável do checkbox. Ações/inputs/Selects e rótulo de seleção usam token de toque 44px no tamanho padrão. Checkboxes conservam geometria própria: não há seletor genérico button impondo altura. Os Selects Radix continuam os mesmos; portal local tem largura limitada e nomes que podem quebrar linha.

Carregamento e operação pendente têm role=status; erros conservam Alert; edição não salva tem texto próprio; contexto usa dl/dt/dd; artigos/seções possuem títulos. Foco visível/reduced motion herdam a fundação P3. O teste de Escape do Select remove portal e retorna foco ao trigger em DOM simulado. Não existe novo diálogo de classificação; a leitura/catálogo usa details nativo, sem overlay.

| Before | After | Why |
| --- | --- | --- |
| Spinner existente de operação | Spinner preservado com regra local estática em prefers-reduced-motion | Feedback sem acrescentar movimento vestibular |
| Seleção, salvar e fila sem animação específica | Permanecem imediatos, sem stagger, altura animada ou transition-all | Curadoria repetitiva/teclado deve responder sem esperas |
| Feedback/foco dos controles P3 compartilhados | Componentes e tokens intactos | Coesão sem duplicar curvas, dependências ou gestos |

**Veredito review-animations: Approve para o diff de código**, que não acrescenta animações de navegação/edição e respeita redução de movimento. Não é aprovação perceptual em navegador/hardware; essa parte permanece pendente.

## Stress — break-ui

A tabela de cada campo/fonte/limite está no inventário anterior. Os dados de stress entram pelo mesmo mock GET das fixtures normais, sem hand-edit de markup. A prévia permite alternar Demo data, Worst case, vazio, uma questão e 500 registros; todos são componentes reais. O limite testado é o limite real do endpoint, não 1.000 registros que ele não entrega.

| Severidade / evidência | Campo/caso plausível | Before | After / decisão |
| --- | --- | --- | --- |
| Funcional, verificado em código | Enunciado jurídico extenso com HTML literal e parágrafos | Clamp sem leitura integral | Resumo + details integral; não houve medição visual de pixels |
| Estrutural, inferido do CSS | Disciplina/assunto longos | Coluna fixa de 360px + quatro campos estreitos | Largura útil, grades 1/2/4 e quebra de valores; overflow real ainda pendente |
| Dados, verificado em DOM | Assunto/subassunto ausentes | Campo vazio sem erro próprio | Continua ausente; contexto identifica ausência sem inferir incorreção |
| Semântica, verificada em DOM | Erro inicial de API | Alerta junto de “nenhuma pendência” | Só o erro, sem falso vazio |
| Performance, não homologada | 500 registros, limite real | Todos montados | Mantido contrato; 500 artigos capturados no DOM. Não é benchmark de navegador |

Nenhuma falha de layout foi declarada medida/corrigida visualmente. É uma avaliação estrutural/inferida, com testes de conteúdo e estados no DOM. Não há mudança de schema para impor novos limites de strings.

## Testes, TypeScript e build

Baseline 441. Novos testes: **37**. Suíte integral normal: **478/478**, zero skips/cancelamentos. Comando `npm test` mantém o runner original do Site e a separação preexistente da integração Worker. Nenhuma mutação real; todos os POST/PATCH de teste usam mocks isolados e o fetch rejeita pedidos não previstos.

Cobertura: GETs/ordem/limite real; contagem recebida e ausência de paginação/filtros inventados; método/confiança/revisão de comentário; missing fields; leitura literal e links; draft versus persistido; update-one/confirm/batch-apply/reclassify; somente IDs marcados; bloqueios do botão; pending/erros; criação de disciplina e retorno de ID; não persistência por montagem; hierarquia anterior comparada à base; atualização de props versus draft; seleção/tema/sidebar; labels/Escape/contraste/isolamento; conteúdo das etapas anteriores.

**Ajuste temporal do teste anterior:** a Etapa 8 congelava integralmente classification-review.tsx. Somente esse caminho de `tests/importer-design.test.ts` agora verifica o arquivo do checkpoint aprovado da Etapa 8 contra a base daquela etapa. Os demais arquivos continuam comparados à árvore atual. O teste não foi removido, pulado nem desabilitado; os testes novos protegem a lógica atual e a integridade de todas as etapas anteriores. O diff desse ajuste é entregue.

Nesta etapa houve uma execução integral normal, aprovada: zero falhas observadas em uma tentativa. Não se declara eliminada a intermitência histórica da Etapa 7. Os logs e o número de tentativas são entregues.

TypeScript: **161 diagnósticos na base e 161 atuais**, sem novos/removidos, comparados por multiconjunto de mensagens completas com continuação, normalizando só coordenadas. O comando retorna 2 por esses diagnósticos anteriores. Lint e git diff --check aprovados. Contraste nos temas claro/escuro: combinações testadas de texto >=4,5:1 e foco/borda >=3:1. CSS estritamente local. Build **aprovado**, saída 0, cinco fases completas e **Build complete**, com `RAYON_NUM_THREADS=1`, `UV_THREADPOOL_SIZE=2`, sem alterar scripts de produção. O aviso estático de classificação de rotas Vinext permanece no log.

## Prévia e QA real

HTML independente gerado por `examples/create-classification-preview.ts`, com componentes reais, CSS compilado e mocks determinísticos. **20 cenas:** antes; Demo; Worst case; uma; seleção explícita; enunciado integral; edição local; save pendente; erro; resposta confirmada; reclassificação com draft antigo distinguido; catálogo; disciplina criada; criação pendente; criação com erro; vazio; erro fila; erro meta; loading; limite 500.

Controles do laboratório ficam fora da interface e oferecem 1440/1024/768/390/320px, claro/escuro, sidebar expandida/recolhida e texto 200%. Produto inerte, sem hidratação, todos os destinos nativos registrados porém inativos; nenhum fetch ou imagem de produção. Não há figuras fictícias para simular dados que o GET não fornece. A cena de 500 contém 500 artigos reais, conferidos pelo parser do HTML.

**QA visual/interativo em navegador: PENDENTE.** DOM simulado não comprova foco real, pintura, pixels, overflow, integração, zoom real ou hardware. Texto 200% do laboratório não é zoom nativo. Sem screenshots/medidas de layout desta etapa. Base/imagens/alternativas não pertencem ao DTO da fila; não são marcadas como homologadas nela.

O skill [Sites](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md) determina “If `$control-browser` is unavailable, skip browser QA”. A capacidade oficial não está disponível; não foi iniciado servidor nem improvisado outro navegador. O usuário autorizou prévia estática nessa condição. A skill [mobile-native](sandbox:/workspace/scratch/95efe234de74/uiux-fase1b-20261015/reference/emil/mobile-native/SKILL.md) exige “Test on hardware before calling it done”; nenhuma verificação em telefone foi alegada. Hardware, teclado virtual, safe areas e zoom permanecem pendentes. A publicação continua proibida.

## Backlog transversal preservado

- Banco: paginação em 320px/texto 200%, documento 378px, também reproduzido na cena 5A. Sem correção aqui.
- Importador: overflow de 15px na prévia 320px/200% por largura mínima da confirmação, achado da revisão da Etapa 8. Importador intacto.
- Formulários: seleção contextual após criar assunto/subassunto; retorno de foco de diálogos; drafts sem proteção de saída; edição permitida durante save.
- Operações: políticas atuais de edição/prevenção de duplicidade, sem novo mutex. Diálogos e foco das páginas anteriores não tocados.
- Testes: intermitências anteriores continuam documentadas, apesar da execução normal aprovada desta etapa.
- QA visual/interativo integral e zoom real 200% em todas as páginas e hardware.
- **Classificação:** consistência de subtopic_id ao trocar pai; inputs textuais sem limpeza/filtro hierárquico; inativos ausentes no meta; draft anterior após refresh; validação de shape de resposta; conteúdo completo fora do GET da fila. Achados anteriores desta auditoria, sem correção silenciosa.

Esses itens precisam de correção ou decisão explícita em escopo autorizado antes da publicação final. A entrega não equivale a resolver os riscos funcionais encontrados.

## Checkpoint e próximo passo

Branch `uiux/p3-classification-step9`; tag `checkpoint/p3-classification-step9-20261016`; SHA e bundle recuperável serão registrados na cópia final. Todas as referências P3 anteriores serão preservadas e verificadas em clone separado, com árvore limpa e fsck.

A consulta somente leitura em 16/10/2026 confirmou hospedagem ativa na **v38**. Nenhum save de versão hospedada/publicação/push/gravação de produção foi executado.

Próxima etapa proposta, sem execução: definir e autorizar o próximo escopo a partir da revisão desta entrega, priorizando os riscos de hierarquia da classificação e o backlog transversal antes da homologação/publicação final. Nenhuma implementação da Etapa 10 foi iniciada.
