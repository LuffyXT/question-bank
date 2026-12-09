# Banco de Questões — P3 Tinta Azul — Etapa 7

Data: 16/10/2026. Trabalho exclusivamente local, para revisão. Nenhuma versão hospedada foi salva ou publicada; Etapa 8 não iniciada.

## Base e isolamento

Base aprovada: `17209960a96c10b141b2574ab1bcf1947e0f394c`, branch `uiux/p3-bank-step6`, tag `checkpoint/p3-bank-step6-20261016`. Árvore limpa antes da criação da branch `uiux/p3-question-form-step7`. As referências P3 das Etapas 1–6, incluindo 5A, são ancestrais do novo checkpoint.

Arquivos de produto alterados: `components/question-form.tsx` e novo `components/question-form.css`. Os demais arquivos adicionados são testes, fixtures, gerador de prévia e este relatório. `tests/bank-design.test.ts` recebeu apenas o ajuste de escopo temporal descrito adiante.

AppShell, Banco, Resolver, Simulados, Dashboard, Configurações, Importador, Histórico, MediaEditor, MediaGallery, tokens globais, rotas, APIs, Worker, D1, R2, schema e migrations não foram modificados.

## Auditoria funcional anterior à implementação

`app/nova/page.tsx` usa `QuestionForm`; `app/questoes/[id]/editar/page.tsx` usa o mesmo componente com `editId`. Ambos permaneceram intactos. O formulário já continha todos os campos apresentados agora. Não há assistente em etapas, autosave, persistência de rascunho, cancelamento geral ou proteção contra saída com alterações não salvas. Somente o diálogo contextual possui Cancelar. Essas limitações foram preservadas.

Inicialização em paralelo: `GET /api/meta?includeInactive=1`, `GET /api/base-texts` e, na edição, `GET /api/questions/{id}`. O cache de metadados existente continua sendo invalidado nos mesmos pontos. Entidades inativas já selecionadas continuam disponíveis. As falhas são exibidas com a causa recebida, sem fingir carregamento ou sucesso.

Estado: textos e IDs de catálogo são strings; `classificationReviewRequired` e `transcriptionCorrected` são booleanos; alternativas são `QuestionOption[]` com identificação/conteúdo/posição e IDs existentes. Apenas `disciplineId` é convertido em número na montagem do payload, como antes. `fromQuestion`, defaults, estados, efeitos, funções e todos os callbacks existentes permanecem literalmente iguais ao checkpoint, com hashes AST verificados contra o Git de origem.

Padrões: quatro alternativas A–D vazias; classificação Manual/Alta, revisão falsa; origem Manual; status Ativa; dificuldade Média (ID do catálogo quando disponível); comentário Não informada/Não revisado; demais textos/IDs vazios; correção de transcrição falsa. Criação seleciona a primeira disciplina ativa.

## Antes / depois e mapeamento integral

Antes: conteúdo e alternativas em Cards na coluna principal, classificação/metadados em Cards laterais de 360px; revisão e origem dispersas. Depois: cinco seções sem Cards individuais, títulos editoriais, metadados compactos e conteúdo amplo. A ordem de Tab acompanha a nova ordem visual. Não foi criado novo fluxo de salvamento.

| Campos existentes | Grupo atual | Contrato preservado |
| --- | --- | --- |
| Tipo de origem, banca, órgão, concurso, cargo, ano, número original, fonte/arquivo | Identificação e origem | Mesmos catálogos, valores, setters e payloads; banca/órgão/concurso independentes |
| Disciplina, assunto, subassunto | Classificação | Dependência pai/filho e limpeza dos filhos incompatíveis |
| Método, confiança, revisão de classificação, status | Classificação | Valores e estado independentes da revisão do comentário |
| Vínculo, título e conteúdo do texto-base | Conteúdo da questão | `baseTextId`, texto literal e seleção existente/novo sem transformação |
| Enunciado e mídias da questão/texto-base | Conteúdo da questão | Mesmos Textareas, MediaEditor e associações |
| Alternativas, inclusão/remoção, gabarito e dificuldade | Alternativas e gabarito | Quantidade 2–26, IDs/conteúdo/ordem e regras existentes |
| Comentário, origem, revisão, correção de transcrição e observações | Comentário e revisão | Mesmos tipos e valores enviados |
| Salvar no cabeçalho e no final; Cancelar no diálogo contextual | Ações existentes | Mesmos handlers e destino `/banco`; sem nova política de cancelamento |

CSS local usa exclusivamente tokens P3 existentes. Grades dependem da largura útil do formulário: uma coluna em telas estreitas, campos em duas colunas a partir de 36rem e origem/classificação lado a lado a partir de 64rem. Alternativas mantêm campo amplo e movem o botão de remoção para outra linha em larguras pequenas. Textareas têm altura mínima, redimensionamento vertical e crescimento por conteúdo onde suportado, sem limite máximo de leitura. O navegador sem `field-sizing` mantém o redimensionamento nativo. Não há barra fixa nem animação nova.

## Catálogos e criação contextual

Disciplina → Assunto → Subassunto preserva os filtros reais. A troca de disciplina limpa os dois filhos; a troca de assunto limpa subassunto. A criação usa `POST /api/settings/entities` com `{kind,name,parentId}`; parentId é a disciplina para assunto e o assunto para subassunto. Confirmação do servidor precede atualização do catálogo, seleção prevista no handler e toast. Nenhum pedido é enviado só por abrir o diálogo.

Banca, órgão, concurso e cargo continuam independentes, cada qual com seu ID/nome. Ano permanece **entrada textual AAAA**, com `inputMode`, pattern `[1-9][0-9]{3}` e limite de quatro caracteres; não foi convertido em seletor. O backend mantém a inclusão do ano nos filtros após salvar.

**Achado anterior, reproduzido no DOM simulado no checkpoint e na versão atual:** após criar assunto/subassunto e atualizar as opções de um Select Radix dentro do formulário, a seleção pode retornar a “Não informado”, inclusive no payload subsequente. A entidade passa a existir no catálogo e a seleção manual funciona. O handler original contém a intenção de seleção automática; o efeito observado precisa de confirmação em navegador autorizado. Um teste diferencial registra o resultado idêntico antes/depois. Não foi corrigido silenciosamente nesta etapa de apresentação. Não se afirma que o vínculo automático passou em QA de navegador.

## Conteúdo, vínculo compartilhado e gabarito

O frontend envia enunciado, título, texto-base, alternativas e comentário literalmente, incluindo quebras de linha, espaços e HTML/Markdown como texto. Não há rich-text, conversão, normalização ou cópia de texto-base introduzida pela UI. O backend já possui sua própria limpeza de strings; isso não foi alterado e não é prometida preservação byte a byte do armazenamento além do contrato existente.

Selecionar texto-base existente mantém seu ID, título e conteúdo. Trocar para “Criar novo / sem vínculo” é explícito. As referências de mídia permanecem ligadas aos mesmos proprietários e IDs.

**Política já existente no backend:** POST reutiliza `baseTextId` válido; PATCH pode relinkar outro ID válido. Alterar conteúdo/título de uma base vinculada no editor de questão já provoca criação de outra base e cópia das referências de mídia pelo servidor, protegendo as outras questões; esvaziar conteúdo pode desvincular. Esta política não foi criada nem alterada aqui. Para alterar a base compartilhada para todas as questões, continua valendo o fluxo de Configurações do backend v37. A nova dica do formulário direciona a esse fluxo; Configurações ficou intacto. Não se promete edição compartilhada global pelo PATCH deste formulário.

Alternativas mantêm chave React e identificação existentes. Inclusão adiciona a próxima letra; limite de 26; remoção só até mínimo de duas. A remoção explícita relabela posições, remapeia o gabarito para o mesmo conteúdo e limpa o gabarito se a correta for excluída. Uma simples mudança de layout/tema/sidebar não troca letras ou IDs. Questão sem gabarito e valor especial `ANULADA` já carregado são preservados. O seletor existente não oferece `ANULADA` como nova escolha; não foi expandido o domínio.

## Salvamento, validação e falhas

Criação: `POST /api/questions`. Edição ou nova tentativa após gravação parcial: `PATCH /api/questions/{savedId}`. O payload continua o spread do mesmo FormState, convertendo apenas disciplina. O ref `savingGate` impede duplo envio e os dois botões de salvar ficam desabilitados durante a operação. Os demais campos continuam editáveis enquanto salva, como antes; não foi introduzido bloqueio geral.

Enunciado e conteúdo de cada alternativa têm `required` nativo; ano tem a validação nativa descrita. A disciplina possui indicação obrigatória e agora `aria-required`, mas mantém a validação real de catálogo no servidor. O servidor preserva validações de hierarquia, ano, alternativas e gabarito. Erros de API continuam no alerta com a causa integral; não existia mapeamento de erros do servidor por campo e ele não foi inventado. O navegador mantém seu feedback nativo para campos inválidos.

Correção de conteúdo oficial mantém 409 + confirmação nativa. Aceitar repete PATCH com `transcriptionCorrectionConfirmed:true`; cancelar conserva conteúdo e exibe a falha existente. O sucesso só aparece após resposta válida e conclusão das mídias; o destino permanece `/banco`. Resposta sem ID confirmado gera o aviso operacional original, sem upload nem falso sucesso.

## Mídia preservada

`components/media-editor.tsx` e `components/media-gallery.tsx` são idênticos à base. PNG/JPG/WEBP, indicação de 8 MB, endpoints, FormData, IDs, alt text, confirmação, ordem e substituição permanecem iguais. Nenhum arquivo foi enviado a produção.

Sem ID, arquivos ficam em memória como pendentes e usam object URLs revogadas no cleanup. Após salvar, o upload é sequencial: mídias da questão primeiro, do texto-base depois. O callback retira somente cada arquivo confirmado. Havendo falha parcial, a questão já gravada retém `savedId`, mantém os arquivos restantes e a próxima tentativa usa PATCH; não repete a criação nem o upload já confirmado. Texto-base sem conteúdo mantém o erro operacional antes de anexar a ele.

Com ID existente, adicionar imagem continua sendo upload imediato iniciado explicitamente pelo usuário. Descrição salva em blur; exclusão exige confirmação; ordem usa `/api/media/order`; substituição anexa a nova e só então exclui a antiga. Falha ao excluir a antiga mantém ambas visíveis com aviso. Nenhuma mudança cosmética dispara upload.

## Acessibilidade e compatibilidade

Rótulos continuam associados aos IDs; título e vínculo de texto-base receberam nomes próprios. Campos obrigatórios têm marcador textual/acessível. Cinco seções usam `aria-labelledby`; carregamento usa `role=status`; erro usa alerta e descrição do formulário; salvamento usa `aria-busy`. Os Selects/checkboxes/AlertDialog são os mesmos componentes Radix. Foco visível e reduced motion vêm da fundação P3 intacta.

Botões de ação/Selects e rótulos de upload têm altura mínima de toque 44px no tamanho padrão. Checkboxes mantêm sua geometria própria, com rótulo clicável; não há seletor genérico `button` impondo altura aos indicadores. Selects e portais locais permitem quebra de nomes longos e limite de largura do viewport. Os dois temas usam os tokens P3, com testes de contraste de texto >=4,5:1 e bordas/foco >=3:1 nas combinações verificadas.

Testes de interação usam React/Radix reais em JSDOM com API estritamente simulada. Confirmam fechamento/remoção de portais de seletor e diálogo, Escape do Select, preservação de campos/pending files ao alternar sidebar/tema/larguras, sem remontagem dos campos.

**Limite anterior de foco contextual:** o diálogo controlado de criação não possui AlertDialogTrigger no componente original; o DOM simulado não devolve foco ao botão que o abriu. A comparação antes/depois registra o mesmo resultado. A remoção do overlay e preservação de valores são testadas. Não se declara retorno de foco desse diálogo aprovado. Tab real, leitor de tela, foco/scroll no navegador e demais detalhes de portal precisam de QA autorizado. AppShell não foi modificado.

## Testes e escopo temporal

Baseline: 329 testes. Novos testes cobrem defaults e edição, POST/PATCH, hierarquia, catálogos independentes, ano/metadados, conteúdo literal, compartilhamento, alternativas 2–26 e gabarito, mídia pendente/existente, erros/carregamento, confirmação oficial, duplo envio, falha parcial, diálogos/seletores, preservação de estado, estrutura, tokens e contraste. Mutações são exclusivamente mocks isolados. Hashes de lógica e callbacks são comparados também com o arquivo real do Git, não apenas com fixture confiada.

O teste antigo da Etapa 6 congelava integralmente `question-form.tsx`. Para manter o significado da proteção da Etapa 6 durante a Etapa 7 autorizada, **apenas esse caminho** passou a verificar o arquivo do checkpoint aprovado da Etapa 6 contra a base anterior. Todos os demais caminhos continuam verificando a árvore atual. O teste não foi removido nem desabilitado. Os novos testes protegem a lógica atual do formulário e a integridade do Banco/Resolver/Simulados/backend.

Resultado final da suíte integral: **376/376 aprovados, zero skips, zero cancelamentos** (47 novos, além dos 329 anteriores). A execução final percorreu todos os arquivos da suíte Site em sequência (`--test-concurrency=1`), sem alterações no script de produção e mantendo a separação original da integração do Worker.

Transparência: a primeira execução via `npm test` terminou com falha de retorno de foco em um teste anterior de Simulados. Uma execução sequencial intermediária terminou prematuramente no arquivo anterior `app-shell-dom.test.ts`. Esses arquivos/testes não foram alterados; os logs dessas tentativas também são entregues. A execução integral final foi concluída com os 376 testes aprovados. Não se atribui causa definitiva a falhas intermitentes sem QA adicional.

Lint aprovado. `git diff --check` aprovado. TypeScript: **161 diagnósticos na base e 161 na versão atual; zero novos e zero removidos**, comparados como multiconjunto de arquivo/código/mensagem, normalizando somente coordenadas de linha/coluna. O comando TypeScript retorna 2 em ambas as bases por esses diagnósticos existentes. Build completo aprovado com paralelismo limitado (`RAYON_NUM_THREADS=1`, `UV_THREADPOOL_SIZE=1`), saída 0, cinco fases [1/5] a [5/5] e **Build complete**. Nenhum script de produção foi modificado. O aviso de classificação estática de rotas do Vinext permanece no log e não interrompeu o build.

## Prévia e QA visual

`examples/create-question-form-preview.ts` captura componentes reais, CSS Tailwind compilado e fixtures determinísticas. O HTML independente contém 16 cenas: antes, criação vazia, edição com mídias, texto/nome longo e oito alternativas, 26 alternativas, rascunho com upload pendente, diálogo contextual, criação contextual pendente/erro, campos nativamente inválidos, erro de classificação, salvamento pendente, falha parcial, questão não encontrada, catálogo indisponível e carregamento. A cena anterior usa o QuestionForm do checkpoint 6.

O laboratório oferece 1440/1024/768/390/320px, claro/escuro, sidebar recolhida e texto a 200%. Controles do laboratório ficam fora do produto; controles do produto são inertes, sem React hidratado e sem conexão com API. Textareas e inputs são serializados com os valores efetivos. Figuras são SVGs locais ilustrativos, sem carregar mídias do banco. O popup de validação nativa não é reproduzido por snapshot.

**QA visual real: PENDENTE.** Não há screenshots nem medidas de layout computadas desta etapa. JSDOM não pinta, não mede overflow e não simula Tab ou zoom nativo. Texto 200% é laboratório, não zoom real.

O skill [Sites](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md) determina: “If `$control-browser` is unavailable, skip browser QA”. Essa capacidade não está disponível; por isso não foi iniciado servidor nem improvisado outro navegador. O usuário autorizou prévia estática nessa condição. Inspeção visual/interativa posterior continua necessária antes de publicação.

## Backlog e riscos anteriores — sem correção fora do escopo

1. **Banco, 320px + texto 200% do laboratório:** revisão independente identificou documento de 378px por acomodação insuficiente dos controles de paginação. Reproduzido também na cena anterior 5A. Banco/paginação não foram modificados. Corrigir em refinamento transversal autorizado antes da publicação final. Simulação de texto não substitui zoom real.
2. Confirmar em navegador o comportamento de seleção automática após criação contextual descrito acima; reproduzido antes/depois em JSDOM, sem correção de negócio nesta etapa.
3. Retorno de foco do diálogo contextual não garantido pelo componente anterior; revisar em etapa autorizada de acessibilidade. Não confundir com o Select, cujo Escape/retorno foi verificado em DOM simulado.
4. Não há cancelamento geral/proteção de saída/rascunho persistente. Sair continua podendo perder dados não salvos; nenhuma política nova foi adicionada.
5. Estados iniciais com erro não bloqueiam o formulário após a falha. Se a API de detalhe retornar payload sem `question` e sem `error`, o componente anterior pode exibir defaults mesmo em edição. Apenas documentado.
6. Há edição permitida durante salvamento; os pedidos usam o snapshot do submit. Política existente, sem alteração.
7. Confirmação em navegador de largura útil, overflow, imagens extensas, safe areas, claro/escuro, todos os breakpoints e zoom real 200% permanece pendente.

## Recuperação e próximo passo

Branch: `uiux/p3-question-form-step7`. Tag do checkpoint: `checkpoint/p3-question-form-step7-20261016`. O pacote final informa SHA completo, bundle, refs verificados e instruções de recuperação. O bundle deve incluir a branch, a tag desta etapa, branch 6 e todas as tags P3 anteriores, com verificação em clone separado.

Próxima etapa sugerida, **sem executar**: revisão desta entrega e definição da Etapa 8 para importação/revisão de classificação, com autorização própria. O backlog transversal deve ser resolvido em escopo autorizado antes da publicação final. Produção permanece na v38.
