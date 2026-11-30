# P3 — Etapa 9 — Auditoria anterior à edição de produto

Base: `a77189b147bab7c417e71770616c3ef176f70095`; rota `/classificar`; componente real `components/classification-review.tsx`; proxy `/api/classifications`; Worker `worker/domain/api/classifications/route.ts`. Todos os serviços e backend serão preservados.

## Fonte e critérios

GET `/api/classifications` retorna `{questions}`. SQL: JOIN disciplines, LEFT JOIN topics; **somente classification_review_required=1**, `ORDER BY q.updated_at DESC, q.id DESC`, `LIMIT 500`. Nenhum parâmetro de filtro, paginação, cursor, total global ou sugestões paralelas. A UI recebe no máximo 500 registros e não conhece o total pendente do acervo. Uma disciplina ausente ou órfã é excluída pelo JOIN, não um estado de fila garantido. Não criar filtros/paginação/contadores globais nesta etapa.

A montagem faz GET `/api/classifications` + `getMeta()`/GET `/api/meta` (cache existente), em paralelo; active impede setState de resposta após unmount. Não há PATCH/POST na montagem nem classificação automática ao abrir. A ordem recebida é mantida, sem sort local. Erros do GET e de metadados caem no mesmo alerta. Metadados usam apenas ativos; disciplina inativa já selecionada pode não constar das opções. Não mudar para includeInactive sem autorização de lógica.

DTO ReviewQuestion: id, statement, disciplineId, disciplineName, topicName?, subtopic?, classificationMethod, classificationConfidence, classificationReviewRequired, commentReviewStatus, sourceType. **Não fornece topicId, subtopicId, baseTextId/título/conteúdo, opções, gabarito, imagens, total, datas ou classificação sugerida separada.** A classificação automática mostrada já está persistida, pendente de confirmação. Método, confiança e revisão de comentário são conceitos distintos. Ausência de assunto/subassunto não é automaticamente erro. Não fabricar esses campos ou imagens na prévia.

## Operações reais

PATCH `/api/classifications`, JSON e mesmo handler `patch(body,success)` para tudo:

- `{action:"update-one",ids:[id],disciplineId:Number(...),topicName,subtopic,classificationConfidence}`. Editor tem quatro estados locais inicializados da questão: disciplina string, assunto string ou vazio, subassunto string ou vazio, confiança string. Sem textarea de conteúdo e sem edição de metadados intelectuais.
- `{action:"confirm",ids:selected}`. Confirma os valores **persistidos**, não rascunhos dos editores nem campos do lote. Servidor altera método para Confirmada manualmente e flag para 0, excluindo método Manual no WHERE. Não substitui classificação por outro conjunto nem revisa comentários.
- `{action:"batch-apply",ids:selected,disciplineId:Number(...),topicName,subtopic,classificationConfidence}`. Campos globais têm defaults disciplina/assunto/subassunto vazios e confiança Alta. Botão bloqueado sem seleção e sem disciplina. Aplica exatamente IDs selecionados; sem selecionar tudo, sem seleção por página, sem expansão a toda busca e sem limite explícito de sublote neste componente/rota. Backend sanitiza IDs únicos inteiros positivos.
- `{action:"reclassify-automatic"}`. **Abrange todas as questões com método Automática**, inclusive fora da fila/seleção; não somente as 500 recebidas. Usa classificador existente com base/enunciado/opções no servidor. Não altera métodos Manual/Confirmada manualmente pelo WHERE. `updated` no retorno é quantidade real processada, não tamanho da fila.

Todas as ações aguardam response.ok, usam `{questions}` de retorno para substituir fila e limpam seleção após sucesso; toast é emitido depois da resposta, com `{n}` substituído por `updated ?? selected.length`. Erro preserva fila/seleção/rascunhos e mostra causa, sem confirmação falsa. Não há atualização otimista. A UI não valida a forma de um payload HTTP 200 vazio: ausência de questions vira []; limitação anterior. Não adicionar validação de protocolo silenciosamente.

Botões usam working; campos e checkboxes de registro podem continuar editáveis durante PATCH como antes. Não há ref/mutex contra invocação programática, confirmação adicional, progresso por porcentagem, sucesso parcial por ID, retry ou reconciliação nesta rota. Não copiar mecanismos do importador. Servidor retorna erro geral 4xx/5xx, não resultados por item; não inventar parcial.

## Hierarquia real e limitação preexistente

Disciplina é Select; **assunto/subassunto são inputs textuais** nesta tela. Não existe seletor de topicId/subtopicId, filtro local de filhos, nem limpeza local ao trocar pai. `setDisciplineId` e setters textuais são independentes. Backend `findOrCreateTopic(disciplineId,clean(topicName))` procura/cria assunto sob a disciplina enviada, no salvamento explícito. Subassunto é salvo como texto.

**Risco anterior encontrado na auditoria:** PATCH de classificação escreve discipline_id/topic_id/subtopic, mas não atualiza/limpa subtopic_id. Portanto esta rota não oferece garantia completa de consistência dos IDs hierárquicos já existentes. A Etapa 9 não deve alegar que implementou ou corrigiu isso; demanda escopo funcional próprio antes da publicação. Não enviar IDs inventados, transformar inputs em seletores ou introduzir limpeza/inferência por layout. Preservar valores e payloads exatamente.

## Cadastro contextual

Existe somente **criação de disciplina**, por form POST `/api/meta` `{name:newDiscipline}`. Servidor normaliza/slugifica, valida nome e duplicata; retorna `{discipline}`/201. UI insere em lista ordenada pt-BR, seleciona ID na disciplina global de lote, limpa nome, invalida cache, toast após resposta. Não classifica questões nem altera seleção de cada editor. Não há criação contextual de assunto/subassunto nem diálogo de criação/vínculo nesta rota. Comparar risco do Select da Etapa 7 com o componente real: aqui os Selects ficam fora do form da nova disciplina.

## Leitura, navegação e estado

Antes, cada questão tinha somente enunciado clamped em três linhas, origem/método/confiança/revisão do comentário e quatro campos. Não há painel de detalhe com request de questão completa. O redesign poderá oferecer `details` nativo com o **enunciado completo disponível**, além de link nativo para a rota já existente `/questoes/{id}/editar` (comprovada no Banco e no filesystem) para consultar o restante. Não adicionar GETs nem fabricar base/alternativas/imagens; o conteúdo completo desses itens é verificado no editor aprovado e fora do endpoint da fila.

Após PATCH, QuestionClassification com mesmo key mantém os quatro useStates iniciais; não há sincronização por effect com nova prop. Reclassificação pode alterar classificação persistida e deixar rascunho antigo visível — dependência anterior; novo texto de “registrada” e “edição local” deve distinguir, sem corrigir motor silenciosamente. Filtros, cancelar/reset de editor, avançar, rascunho persistente, proteção de saída e histórico de mudanças não existem. Navegação usa AppShell nativo. Sidebar/tema/viewport não devem remontar editores. Um link para editor pode abandonar rascunho; informar sem criar política de bloqueio.

## Superfície e limites para stress (break-ui)

| Valor | Fonte | Tipo/limite observado | Teste proposto |
| --- | --- | --- | --- |
| ID | question.id | inteiro/sem limite UI declarado | IDs distintos e zero itens |
| Enunciado | question.statement | string, sem limite nesta rota | Lei extensa, parágrafos/Unicode/HTML literal |
| Disciplina e opções | GET meta e question | strings, sem maxLength UI | Nome longo e disciplina não presente no meta |
| Assunto/subassunto | question + draft | strings opcionais, sem limite UI | Ausente/curto/extenso, manter texto e valor local |
| Método/origem/status comentário | question | string | Valores reais, nomes longos, conceitos separados |
| Confiança | question/Select | Alta, Média, Baixa | Todas; sem porcentagem inventada |
| Fila | questions | até 500; sem total global | Vazia, 1, várias, limite 500 |
| Seleção | selected IDs | array | 0/1/vários, não ampliar seleção |
| Nova disciplina | form | mínimo trim 2 no botão; sem max UI | Nome longo/duplicata/erro/pendente |
| Erro | payload.error | string, sem limite UI | Causa longa preservada; não confundir vazio/erro |

## Testes anteriores e escopo temporal

O teste de isolamento da Etapa 8 congela classification-review.tsx contra sua base. A Etapa 9 autorizada exige alterar esse arquivo. Ajustar **apenas esse caminho** para comparar o arquivo do checkpoint aprovado da Etapa 8 com a base da Etapa 8, preservando todos os outros caminhos na árvore atual e o teste antigo ativo. Acrescentar testes da lógica atual, estrutura, contratos e isolamento das Etapas 1–8. Explicar no relatório; não remover ou pular teste.

## Backlog preservado

Banco 320px/texto 200% (378px/paginação); Importador 320px/200% (+15px por mínimo da ação de confirmação, achado da revisão da Etapa 8); formulário seleção contextual e foco; diálogos foco; saída sem salvar; políticas de edição/duplicidade durante operações; intermitências antigas; QA visual/zoom nativo/hardware. Nada disso será corrigido silenciosamente nesta etapa. Registrar também os limites específicos de classificação identificados acima.
