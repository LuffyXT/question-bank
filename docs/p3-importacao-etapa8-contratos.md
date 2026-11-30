# P3 — Etapa 8 — contratos auditados antes da edição de produto

Base: `441a19359a384f1fc34812d7c03addd2697b1915` (Etapa 7). Escopo: somente apresentação de `components/question-importer.tsx`, CSS local, testes e prévia. Nenhum endpoint, parser, serviço, API ou outra página será alterado.

## Entrada e extração

`/importar` renderiza QuestionImporter. Entrada aceita múltiplos TXT/PDF/DOCX e texto colado; não há drag-and-drop implementado. O input tem extensões/MIMEs desses formatos. `extractFile` também aceita qualquer MIME `text/*`, além das extensões previstas. Ler arquivos só ocorre ao submeter Preparar para revisão. Promise.allSettled extrai todos; qualquer rejeição interrompe o POST do lote. Arquivo vazio chega como texto vazio ao parser/servidor; não existe validação local nova.

TXT: decodificação UTF-8 fatal, sem substituição silenciosa. DOCX: Mammoth → DOMParser → texto de blocos; listas OL viram A/B/etc.; só figuras isoladas após delimitadores explícitos de questão/texto-base podem ser associadas automaticamente. Imagens em parágrafos mistos/alternativas exigem conferência manual. PDF: PDF.js, worker local, páginas com camada textual; detecta operadores de imagem, mas não extrai imagens para upload automático. PDF sem texto produz nota de OCR; nenhum OCR/IA é executado. SHA-256 usa crypto.subtle quando disponível; sem ele envia hash vazio. Todos esses comportamentos permanecerão intactos.

O parser estrutural do servidor separa delimitadores, conteúdo, alternativas, comentário, metadados e textos-base. Ele já normaliza BOM/controle/CRLF e possui regras anteriores de interpretação; o redesign não modifica nenhuma dessas regras. HTML/Markdown e código são literais nos campos reconhecidos. Metadados de uma questão não são herdados por outra fora das regras existentes.

## Operações e persistência

GET `/api/meta` e `/api/imports` na abertura. GET `/api/imports/{id}` carrega staging; `requestVersion` impede aceitar resposta antiga. POST `/api/imports` recebe `{items:[{name,type,size,hash,text,notes,hasVisual}]}`; texto colado acrescenta item `{text:pastedText.trim(),type:"text/plain",size:pastedText.length}`. O servidor limita a dez documentos e valida o lote completo antes de inserir staging. **Preparar cria registros de importação/staging, não questões definitivas.**

Após a preparação, figuras DOCX reconhecidas são associadas a candidato por detectedNumber ou base por número no título. Upload original usa FormData em `/api/media`, proprietários `candidate` e `importBaseText`, até quatro grupos concorrentes e ordem sequencial por grupo. Falhas viram aviso explícito de associação manual. Trocar a disposição visual não pode repetir esses uploads.

PATCH `/api/import-candidates/{id}` recebe `{...draft,action:"review",year:parseQuestionYear(yearText)}` ou `{action:"remove"}`. Salvar revisão altera staging, não cria questão definitiva. O servidor valida enunciado/opções/ano/gabarito/base e entidades. Pode salvar como Pendente se falta disciplina/entidades. Ano inválido é bloqueado localmente apenas no save individual; salvar em lote mantém validação no servidor.

PATCH `/api/imports/{id}/reviews` recebe `{candidates:[{id,draft}]}`. Lotes de **duas** via runImportBatches; retorna resultado por ID, estado e causa. Dirty IDs só são limpos nos sucessos. Falha ao atualizar a tela depois de salvar tem aviso próprio. Revisão em lote não implica confirmação.

PATCH `/api/imports/{id}` com `{action:"confirm",candidateIds:[...]}` é a gravação definitiva. Há dois caminhos já existentes: (a) salvar revisões selecionadas e importar as que retornam Revisada, diretamente na revisão; (b) continuar à conferência e finalizar as marcadas, sem salvar implicitamente dirty drafts. Não criar etapas nem exigências novas.

runImportBatches mantém sublotes de duas, em ordem. Somente HTTP 429 é repetido uma vez, por rejeição antes da rota. Falhas de transporte ambíguas nunca são reenviadas automaticamente: confirmSelected faz um GET para reconciliar por ID/confirmedQuestionId. Importadas/Descartadas são tratadas idempotentemente pelo servidor. A UI usa estados processing/saving para desabilitar ações; **não há ref de exclusão mútua nos handlers startImport/confirmSelected/save individual**. Não se promete proteção contra invocação programática concorrente além dos controles atuais; não adicionar mecanismo novo nesta etapa.

Resultado usa resultados reais por ID/estado e contadores do ImportDetail. Parcial mantém falhas e causa, sem forçar conclusão. Erro total/ambíguo orienta atualizar. Contagem “adicionadas nesta finalização” ao reabrir histórico usa fallback anterior confirmedCount, e pode não descrever somente a última ação: limitação anterior a documentar, sem fabricar dados.

PATCH action `apply-answer-key` envia `{text}`; relaciona gabarito separado no staging e limpa entrada só após sucesso. PATCH action `cancel` remove staging pendente, preserva questões definitivas/histórico e pode retornar `import:null,removed:true`. Há confirmação AlertDialog antes de descartar. Navegação final é link nativo `/banco`; Nova importação volta à entrada sem novo request de gravação.

## Estrutura de dados e revisão

ImportDetail reúne ImportSummary + extractedText/normalizedText + bases e candidatos. Candidato mantém detectedNumber/rawText/statement/options/answerKey/comment, IDs e nomes de catálogo, método/confiança/revisão, origem/status, conflitos/avisos/missingEntities, duplicatas/decisão, ano, imagens e confirmedQuestionId. Estados: Pendente, Revisada, Importada, Descartada, Removida; status do documento é recebido do servidor.

CandidateEditor usa draft e yearText separados. mergeCandidateDraft aplica somente campos alterados no servidor; mergeCandidateYearText preserva ano digitado se o servidor não mudou o ano. Recolher usa `hidden`, preservando o editor montado e o rascunho. Seleção, estágio e conferenceVisited persistem em sessionStorage por import ID; **os drafts não são persistidos nessa sessão**. F5/saída pode perder edição não salva; não há proteção de saída.

Campos editáveis: enunciado; alternativas 2–26 e gabarito/Anulada/não identificado; comentário/origem/revisão; disciplina; vínculo da base; origem; confiança; status; número; banca; órgão; ano; concurso; dificuldade; cargo; assunto; subassunto; correção de transcrição/OCR; decisão de duplicata. Banca/órgão/concurso/assunto/subassunto nesta rota são **inputs de texto reais**, não seletores de catálogo. Mantê-los, sem copiar o fluxo dos formulários da Etapa 7.

Disciplina é Select e limpa assunto/subassunto; mudar assunto textual limpa IDs/filho. O servidor resolve hierarquia. Criar e vincular recebe POST `/api/import-candidates/{id}/entities` `{kind,value,applyAll}`; pai é inferido no servidor do candidato; opção aplicar equivalentes do mesmo staging tem restrição de hierarquia. Não há novo cadastro antes da confirmação explícita desse diálogo. O botão fica bloqueado se metadados foram editados e ainda não salvos.

Alternativas mantêm IDs/ordem/labels; inclusão até Z; remoção explícita remapeia o gabarito para mesmo conteúdo, ou limpa se excluída a correta. Ausência/ANULADA são mantidas. Duplicata requer manter/descartar/substituir; servidor bloqueia substituição de oficial ou com histórico e revalida duplicatas no commit.

## Textos-base e imagens

Vínculo é `baseTextCandidateId` no staging, e `confirmedBaseTextId` na base de importação após confirmar. O parser identifica títulos/chaves/intervalos/referências; não misturar imports. O servidor confirma a base uma vez e reutiliza o ID nas questões relacionadas; mídias são transferidas do staging para os proprietários definitivos ao confirmar. Nenhuma base definitiva é criada ao apenas abrir/revisar a tela. Título/conteúdo da base não são editáveis no CandidateEditor atual. Preservar sem inventar editor.

MediaEditor/MediaGallery originais: upload explícito em staging, descrição, ordem, confirmação/exclusão/substituição, mesmos URLs/IDs/FormData. Bases já confirmadas/candidatos inativos usam galeria. Não reimplementar.

## Estados e riscos anteriores

Entrada vazia/arquivos escolhidos/texto, análise pendente/erro, histórico vazio/carregando/erro, revisão com zero/uma/muitas, avisos/erros/conflitos/duplicatas/visuais, pendências de entidades, edições não salvas, gabarito ausente/ANULADA, candidato recolhido/inativo, conferência integral, gravação com contagem real, sucesso parcial/total, cancelamento. Metadados/arquivo inválido têm causas reais. Não há progresso por porcentagem; somente mensagens de sublotes realmente processados. Ausência de questões não é sucesso de gravação.

Preservar backlog transversal das Etapas anteriores: Banco em 320px + texto 200% (378px/paginação); formulário seleção contextual/foco/sem proteção de saída/edição durante save; intermitência de testes; QA visual global pendente. Importação tem diálogos controlados sem Trigger e drafts não persistidos: verificar/documentar comportamento real antes/depois sem ampliar regras. `sessionStorage.setItem` não tem catch, como antes. Documentos com processamento podem sofrer cancelamento pelo contexto sem guarda de ref; não corrigir lógica silenciosamente.
