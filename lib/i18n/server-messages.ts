import type { Locale } from "@/lib/i18n/config";

/**
 * Messages the server returns to the user (errors, warnings, deletion impact).
 *
 * Server code keeps writing messages in Portuguese, which is how they are compared and
 * tested internally. On the way out, the Worker (worker/index.ts) runs the JSON response
 * through localizePayload with the locale from the x-locale header: in English, only known
 * messages are replaced, and only in message fields (MESSAGE_KEYS). Canonical values stored
 * in D1 (statuses, confidence, results) and user content (names, statements, passages)
 * never pass through here. tests/i18n-server-messages.test.ts checks that every Portuguese
 * server message has a translation.
 */
const EXACT: Array<[string, string]> = [
  // Generic and infrastructure
  ["Operação não encontrada.", "Operation not found."],
  ["Não encontrado.", "Not found."],
  ["A operação não pôde ser concluída. Tente novamente.", "The operation could not be completed. Please try again."],
  ["Acesso não autorizado.", "Unauthorized access."],
  ["Origem inválida.", "Invalid origin."],
  ["Informe um objeto JSON válido.", "Send a valid JSON object."],
  ["Ação inválida.", "Invalid action."],
  ["Página inválida.", "Invalid page."],
  ["Paginação inválida.", "Invalid pagination."],
  ["Status inválido.", "Invalid status."],
  ["Filtro inválido.", "Invalid filter."],
  ["Entidade inválida.", "Invalid entity."],
  ["Categoria inválida.", "Invalid category."],
  ["Entidade não encontrada.", "Entity not found."],
  ["Registro não encontrado.", "Record not found."],
  ["API não configurada.", "API is not configured."],
  ["Rota inválida.", "Invalid route."],
  ["Destino da API inválido.", "Invalid API target."],
  ["Service Binding da API ausente.", "API Service Binding is missing."],
  ["A autenticação entre Site e Worker falhou.", "Authentication between the Site and the API Worker failed."],
  ["O Worker demorou além do limite para responder. Confira o estado salvo antes de tentar novamente.", "The API Worker took too long to respond. Check the saved state before trying again."],
  ["A comunicação entre Site e Worker falhou. Confira o estado salvo antes de tentar novamente.", "Communication between the Site and the API Worker failed. Check the saved state before trying again."],
  ["Sessão expirada. Entre novamente.", "Your session expired. Please sign in again."],
  // Attempts and history
  ["Não foi possível carregar o histórico.", "Could not load your history."],
  ["Resposta inválida.", "Invalid answer."],
  ["Questão não encontrada.", "Question not found."],
  ["A alternativa não pertence a esta questão. Atualize a questão antes de responder.", "That option does not belong to this question. Refresh the question before answering."],
  ["Não foi possível registrar esta tentativa.", "Could not record this attempt."],
  ["Seleção inválida. Atualize o Histórico.", "Invalid selection. Refresh History."],
  ["Nenhum filtro ativo. Use Limpar todo o histórico para excluir todas.", "No active filter. Use Clear all history to delete everything."],
  ["Modo de exclusão inválido.", "Invalid deletion mode."],
  ["Confirme a quantidade de tentativas.", "Confirm the number of attempts."],
  ["O Histórico mudou e não corresponde à confirmação. Nenhuma tentativa foi excluída por esta solicitação. Atualize a página e confirme novamente.", "History changed and no longer matches your confirmation. No attempt was deleted by this request. Refresh the page and confirm again."],
  ["A exclusão falhou e foi revertida. Atualize o Histórico antes de confirmar novamente.", "The deletion failed and was rolled back. Refresh History before confirming again."],
  ["Não foi possível confirmar o resultado da exclusão. Atualize o Histórico e confira os registros antes de enviar novamente.", "Could not confirm the result of the deletion. Refresh History and check the records before sending again."],
  ["Não foi possível validar a exclusão. Nenhuma tentativa foi excluída por esta solicitação.", "Could not validate the deletion. No attempt was deleted by this request."],
  // Passages
  ["Texto-base inválido.", "Invalid passage."],
  ["Texto-base não encontrado.", "Passage not found."],
  ["Não foi possível carregar os textos-base.", "Could not load passages."],
  ["Informe o título ou o conteúdo do texto-base.", "Enter the passage title or content."],
  ["Informe o título do texto-base.", "Enter the passage title."],
  ["Informe o conteúdo do texto-base como texto.", "Enter the passage content as text."],
  ["O conteúdo do texto-base excede 200.000 caracteres.", "The passage content exceeds 200,000 characters."],
  ["Não foi possível salvar o texto-base.", "Could not save the passage."],
  ["Não foi possível excluir o texto-base.", "Could not delete the passage."],
  ["As imagens do texto-base não foram removidas, então ele não foi excluído nem desvinculado. Alguma imagem pode já ter sido removida; tente novamente.", "The passage images were not removed, so the passage was neither deleted nor unlinked. Some image may already have been removed; please try again."],
  ["Texto-base excluído.", "Passage deleted."],
  ["Não foi possível excluir o texto-base. Nenhuma questão foi desvinculada; tente novamente.", "Could not delete the passage. No question was unlinked; please try again."],
  // Classification
  ["Não foi possível carregar as classificações pendentes.", "Could not load pending classifications."],
  ["A classificação foi salva, mas houve falha ao preparar a resposta. Atualize a fila antes de enviar novamente.", "The classification was saved, but preparing the response failed. Refresh the queue before sending again."],
  ["A seleção ou o catálogo mudou durante a operação. Nenhuma alteração deste lote foi salva. Atualize a fila e revise os vínculos.", "The selection or the catalog changed during the operation. No change in this batch was saved. Refresh the queue and review the links."],
  ["Pré-condição ou integridade final alterada.", "Precondition or final integrity changed."],
  ["A gravação falhou e o lote foi revertido. Revise a classificação antes de tentar novamente.", "Saving failed and the batch was rolled back. Review the classification before trying again."],
  ["Não foi possível confirmar o resultado da gravação. Atualize a fila e confira os valores salvos antes de enviar novamente.", "Could not confirm the result of saving. Refresh the queue and check the saved values before sending again."],
  ["Não foi possível validar a classificação. Nenhuma gravação foi iniciada.", "Could not validate the classification. Nothing was saved."],
  ["A disciplina registrada não existe.", "The recorded subject does not exist."],
  ["O assunto não pertence à disciplina registrada.", "The topic does not belong to the recorded subject."],
  ["O subassunto não pertence ao assunto registrado.", "The subtopic does not belong to the recorded topic."],
  ["O subassunto não está vinculado ao nome canônico. Selecione ou crie o cadastro no editor da questão antes de confirmar.", "The subtopic is not linked to its canonical name. Select or create it in the question editor before confirming."],
  ["Ação de classificação inválida.", "Invalid classification action."],
  ["Há questões que não existem mais. Atualize a fila e revise a seleção.", "Some questions no longer exist. Refresh the queue and review the selection."],
  ["A seleção contém classificações não resolvidas. Regularize os vínculos no editor da questão antes de confirmar.", "The selection contains unresolved classifications. Fix the links in the question editor before confirming."],
  ["Informe disciplina e confiança válidas.", "Enter a valid subject and confidence."],
  ["Disciplina não encontrada.", "Subject not found."],
  ["Selecione uma disciplina ativa.", "Select an active subject."],
  ["Há assuntos homônimos na mesma disciplina. Regularize o catálogo em Configurações.", "There are topics with the same name in this subject. Fix the catalog in Settings."],
  ["O assunto está inativo. Reative o cadastro em Configurações ou selecione outro.", "The topic is inactive. Reactivate it in Settings or select another one."],
  ["Subassunto não encontrado, ambíguo ou inativo neste assunto. Selecione ou crie o subassunto no editor da questão antes de salvar.", "Subtopic not found, ambiguous or inactive in this topic. Select or create the subtopic in the question editor before saving."],
  ["Há uma hierarquia anterior inválida. Regularize a questão antes de reclassificar o conjunto.", "A previous hierarchy is invalid. Fix the question before reclassifying the set."],
  ["A sugestão não identifica uma disciplina ativa inequívoca.", "The suggestion does not identify a single active subject."],
  ["O assunto sugerido está ambíguo ou inativo.", "The suggested topic is ambiguous or inactive."],
  ["Subassunto sugerido sem vínculo ativo inequívoco. Use o editor da questão para selecionar ou criar o cadastro.", "The suggested subtopic has no single active match. Use the question editor to select or create it."],
  // Dashboard, analytics, notebook
  ["Não foi possível carregar seu resumo de estudo.", "Could not load your study summary."],
  ["Não foi possível calcular as estatísticas.", "Could not calculate analytics."],
  ["Não foi possível carregar o caderno de erros.", "Could not load the error notebook."],
  ["Não foi possível alterar a marcação de revisão.", "Could not change the review mark."],
  // Import: candidates and entities
  ["Candidato não encontrado.", "Candidate not found."],
  ["Este candidato não está mais em revisão.", "This candidate is no longer under review."],
  ["Esta pendência já foi resolvida. Atualize a revisão.", "This pending item was already resolved. Refresh the review."],
  ["Vincule primeiro a disciplina.", "Link the subject first."],
  ["Vincule primeiro o assunto.", "Link the topic first."],
  ["O assunto não pertence à disciplina desta questão.", "The topic does not belong to this question's subject."],
  ["Este cadastro está inativo. Reative-o nas configurações antes de vincular.", "This entry is inactive. Reactivate it in Settings before linking."],
  ["Selecione uma disciplina ativa antes de criar o assunto.", "Select an active subject before creating the topic."],
  ["Selecione um assunto ativo antes de criar o subassunto.", "Select an active topic before creating the subtopic."],
  ["A pendência mudou. Atualize a revisão antes de criar a entidade.", "The pending item changed. Refresh the review before creating the entry."],
  ["Não foi possível criar e vincular a entidade.", "Could not create and link the entry."],
  ["Esta importação foi cancelada.", "This import was canceled."],
  ["Esta candidata já foi importada, removida ou descartada e não pode ser revisada.", "This candidate was already imported, removed or discarded and cannot be reviewed."],
  ["Informe um ano válido com quatro dígitos (AAAA).", "Enter a valid four-digit year (YYYY)."],
  ["Informe o enunciado e pelo menos duas alternativas.", "Enter the question text and at least two options."],
  ["As alternativas devem ter rótulos diferentes.", "Options must have different labels."],
  ["O gabarito não corresponde a uma alternativa.", "The answer key does not match any option."],
  ["Decisão de duplicata inválida.", "Invalid duplicate decision."],
  ["Origem da questão inválida.", "Invalid question source."],
  ["Origem do comentário inválida.", "Invalid comment source."],
  ["Status do comentário inválido.", "Invalid comment status."],
  ["Escolha uma disciplina antes de concluir a revisão.", "Choose a subject before finishing the review."],
  ["Confiança da classificação inválida.", "Invalid classification confidence."],
  ["Gabarito não identificado.", "Answer key not identified."],
  ["Possível duplicata encontrada no banco.", "Possible duplicate found in the bank."],
  ["Crie e vincule as entidades ausentes antes de concluir a revisão.", "Create and link the missing entries before finishing the review."],
  ["Há entidades explícitas ainda não cadastradas. Use Criar e vincular.", "Some explicit entries are not registered yet. Use Create and link."],
  ["Escolha um status válido para a questão.", "Choose a valid status for the question."],
  ["Não foi possível salvar a revisão desta questão.", "Could not save this question's review."],
  ["Classificação automática requer revisão.", "Automatic classification needs review."],
  // Import: batches
  ["Não foi possível carregar as importações.", "Could not load imports."],
  ["Envie no máximo 10 documentos por vez. Nenhum documento deste lote foi processado.", "Send at most 10 documents at a time. No document in this batch was processed."],
  ["Envie pelo menos um arquivo ou um texto para importar.", "Send at least one file or text to import."],
  ["Nenhum texto pôde ser extraído. O documento pode estar escaneado e precisa de OCR/revisão manual.", "No text could be extracted. The document may be scanned and need OCR or manual review."],
  ["Falha ao analisar o conteúdo. O arquivo e o texto extraído foram preservados.", "Could not parse the content. The file and the extracted text were kept."],
  ["Não foi possível preparar a importação. Nenhuma questão foi adicionada ao banco definitivo.", "Could not prepare the import. No question was added to the bank."],
  ["Candidata não pertence a esta importação.", "This candidate does not belong to this import."],
  ["Revisão não salva.", "Review not saved."],
  ["Falha interna ao salvar a revisão; confira esta candidata.", "Internal error while saving the review; check this candidate."],
  ["Salve a revisão da questão antes de confirmá-la.", "Save the question review before confirming it."],
  ["Resolva as entidades pendentes antes de confirmar.", "Resolve the pending entries before confirming."],
  ["Ano inválido; informe quatro dígitos (AAAA).", "Invalid year; enter four digits (YYYY)."],
  ["Vincule o assunto existente ou use Criar e vincular antes da finalização.", "Link the existing topic or use Create and link before finishing."],
  ["Vincule o subassunto existente ou use Criar e vincular antes da finalização.", "Link the existing subtopic or use Create and link before finishing."],
  ["Há mais de uma possível duplicata. Escolha Manter ambas, Descartar a nova ou edite a questão desejada pelo Banco.", "There is more than one possible duplicate. Choose Keep both, Discard the new one, or edit the question you want in the Question Bank."],
  ["A questão indicada para substituição não existe mais.", "The question selected for replacement no longer exists."],
  ["A questão existente é oficial ou possui histórico. Escolha Manter ambas ou edite-a pelo Banco de questões.", "The existing question is official or has history. Choose Keep both or edit it in the Question Bank."],
  ["Importação não encontrada.", "Import not found."],
  ["Não foi possível carregar a revisão.", "Could not load the review."],
  ["Cole o gabarito antes de relacionar.", "Paste the answer key before matching."],
  ["Nenhuma resposta reconhecida no gabarito.", "No answer recognized in the answer key."],
  ["Selecione questões desta importação para confirmar. Nenhuma foi alterada.", "Select questions from this import to confirm. None were changed."],
  ["Salve a revisão e resolva as pendências antes de confirmar.", "Save the review and resolve the pending items before confirming."],
  ["Falha ao gravar a próxima questão.", "Could not save the next question."],
  ["Ação de importação inválida.", "Invalid import action."],
  ["Não foi possível atualizar a importação. Reabra a revisão para conferir o estado salvo antes de tentar novamente.", "Could not update the import. Reopen the review to check the saved state before trying again."],
  ["O assunto ou subassunto não pertence à hierarquia selecionada ou está inativo.", "The topic or subtopic does not belong to the selected hierarchy or is inactive."],
  // Import parser warnings (lib/import-parser.ts)
  ["Texto-base explícito não encontrado — revisão necessária.", "Explicit passage not found — needs review."],
  ["Enunciado não identificado.", "Question text not identified."],
  ["O gabarito não corresponde a uma alternativa — revisão necessária.", "The answer key does not match any option — needs review."],
  ["CONFLITO DE METADADOS — REVISÃO NECESSÁRIA", "METADATA CONFLICT — NEEDS REVIEW"],
  ["Origem desconhecida — revisão necessária.", "Unknown source — needs review."],
  ["Status desconhecido — revisão necessária.", "Unknown status — needs review."],
  ["Origem do comentário desconhecida — revisão necessária.", "Unknown comment source — needs review."],
  ["Status do comentário desconhecido — revisão necessária.", "Unknown comment status — needs review."],
  ["Nenhuma questão foi detectada no texto.", "No question was detected in the text."],
  ["Nenhum gabarito foi encontrado no documento.", "No answer key was found in the document."],
  ["Há números de questão repetidos no documento. Use um número único por questão.", "The document has repeated question numbers. Use a unique number for each question."],
  ["Há identificadores de texto-base repetidos. Use um identificador único por texto-base.", "The document has repeated passage identifiers. Use a unique identifier for each passage."],
  // Maintenance
  ["Registros técnicos removidos. O histórico de estudo foi preservado.", "Technical logs removed. Your study history was kept."],
  ["Importação temporária não encontrada.", "Temporary import not found."],
  ["Esta importação já possui questões efetivadas e não pode ser tratada como staging temporário.", "This import already has confirmed questions and cannot be treated as temporary staging."],
  ["Importação temporária e seus candidatos foram removidos.", "The temporary import and its candidates were removed."],
  ["Ação de manutenção inválida.", "Invalid maintenance action."],
  ["Não foi possível concluir a manutenção.", "Could not complete maintenance."],
  // Media
  ["A auditoria de mídia não pôde ser concluída. Nenhum dado foi alterado.", "The media audit could not be completed. No data was changed."],
  ["Seleção de imagens inválida.", "Invalid image selection."],
  ["A lista de imagens mudou. Atualize antes de ordenar.", "The image list changed. Refresh before reordering."],
  ["A seleção contém imagens de outro registro.", "The selection contains images from another record."],
  ["A ordem não foi alterada.", "The order was not changed."],
  ["Não foi possível listar as imagens.", "Could not list the images."],
  ["A imagem excede 8 MB.", "The image exceeds 8 MB."],
  ["Este registro não aceita novos anexos.", "This record does not accept new attachments."],
  ["Escolha um arquivo de imagem.", "Choose an image file."],
  ["Cada imagem deve ter no máximo 8 MB.", "Each image must be 8 MB or smaller."],
  ["O envio não pôde ser confirmado. A remoção preventiva foi solicitada; tente novamente.", "The upload could not be confirmed. A precautionary removal was requested; please try again."],
  ["O armazenamento não aceitou a imagem. Nada foi vinculado.", "Storage did not accept the image. Nothing was linked."],
  ["D1 não confirmou a gravação.", "D1 did not confirm the write."],
  ["O vínculo não foi salvo; o arquivo enviado foi removido. Tente novamente.", "The link was not saved; the uploaded file was removed. Please try again."],
  ["O vínculo não foi salvo e a remoção do arquivo não foi confirmada. Verifique a auditoria de mídia antes de repetir o envio.", "The link was not saved and the file removal was not confirmed. Check the media audit before uploading again."],
  ["Não foi possível enviar a imagem. Verifique o arquivo e tente novamente.", "Could not upload the image. Check the file and try again."],
  ["Imagem não encontrada.", "Image not found."],
  ["Imagem indisponível no armazenamento.", "Image unavailable in storage."],
  ["Não foi possível carregar a imagem.", "Could not load the image."],
  ["Informe descrição ou posição válida.", "Enter a valid description or position."],
  ["Não foi possível atualizar a imagem.", "Could not update the image."],
  ["A remoção da imagem falhou. Tente novamente; o conteúdo de estudo foi mantido.", "Removing the image failed. Please try again; your study content was kept."],
  ["R2 não confirmou a remoção.", "R2 did not confirm the removal."],
  ["A imagem não foi removida; tente novamente.", "The image was not removed; please try again."],
  ["Use uma imagem PNG, JPG, JPEG ou WEBP.", "Use a PNG, JPG, JPEG or WEBP image."],
  ["A imagem está vazia.", "The image is empty."],
  ["A extensão não corresponde ao formato da imagem.", "The file extension does not match the image format."],
  ["A assinatura do arquivo não corresponde ao formato informado.", "The file signature does not match the stated format."],
  ["Chave de mídia inválida.", "Invalid media key."],
  ["R2 indisponível.", "R2 is unavailable."],
  ["Imagem inválida.", "Invalid image."],
  ["Prefixo inválido.", "Invalid prefix."],
  ["Paginação do R2 incompleta.", "Incomplete R2 pagination."],
  ["Muitas imagens para uma única auditoria; execute em lotes.", "Too many images for a single audit; run it in batches."],
  ["Configuração do R2 inválida.", "Invalid R2 configuration."],
  ["Não foi possível consultar objetos no R2.", "Could not query objects in R2."],
  // Catalog and Settings
  ["Não foi possível carregar as configurações do banco agora.", "Could not load the bank settings right now."],
  ["Informe um nome válido para a disciplina.", "Enter a valid subject name."],
  ["Já existe uma entidade cadastrada com este nome.", "An entry with this name already exists."],
  ["Não foi possível criar a disciplina.", "Could not create the subject."],
  ["Selecione de 1 a 100 cadastros válidos, sem repetição.", "Select 1 to 100 valid entries, without repeats."],
  ["Disciplina em uso por questões, candidatas ou assuntos. Mescle-a com outra ou use a exclusão individual.", "This subject is used by questions, candidates or topics. Merge it into another one or delete it individually."],
  ["Não foi possível excluir. Atualize a lista e confira os vínculos.", "Could not delete. Refresh the list and check the links."],
  ["Não foi possível carregar as configurações.", "Could not load settings."],
  ["Informe um nome válido.", "Enter a valid name."],
  ["Selecione um assunto ativo da disciplina antes de criar o subassunto.", "Select an active topic of the subject before creating the subtopic."],
  ["Escolha a entidade superior.", "Choose the parent entry."],
  ["Não foi possível criar a entidade.", "Could not create the entry."],
  ["Escolha uma entidade de destino válida.", "Choose a valid target entry."],
  ["Informe um nome válido, com pelo menos 2 caracteres.", "Enter a valid name with at least 2 characters."],
  ["Selecione a disciplina do assunto.", "Select the topic's subject."],
  ["Selecione o assunto do subassunto.", "Select the subtopic's topic."],
  ["Selecione uma disciplina ativa para o assunto.", "Select an active subject for the topic."],
  ["Selecione um assunto ativo, de uma disciplina ativa, para o subassunto.", "Select an active topic, from an active subject, for the subtopic."],
  ["Já existe um assunto com este nome nesta disciplina.", "A topic with this name already exists in this subject."],
  ["Já existe um subassunto com este nome neste assunto.", "A subtopic with this name already exists in this topic."],
  ["Cadastro atualizado.", "Entry updated."],
  ["Não foi possível atualizar a entidade sem comprometer os relacionamentos.", "Could not update the entry without breaking its relationships."],
  ["Cadastro excluído.", "Entry deleted."],
  ["Confira os relacionamentos antes de excluir permanentemente.", "Review the relationships before deleting permanently."],
  ["A exclusão não foi concluída. Se havia imagens, consulte os relacionamentos antes de tentar novamente.", "The deletion was not completed. If there were images, review the relationships before trying again."],
  // Questions
  ["Seleção de questões inválida.", "Invalid question selection."],
  ["Selecione pelo menos uma questão.", "Select at least one question."],
  ["Selecione no máximo 500 questões por operação. Nenhuma questão foi alterada.", "Select at most 500 questions per operation. No question was changed."],
  ["Possui histórico ou vínculo de simulado; use a exclusão individual para avaliar o impacto.", "It has history or mock exam links; delete it individually to review the impact."],
  ["A exclusão não foi concluída. Recarregue a lista para verificar o estado antes de tentar novamente.", "The deletion was not completed. Reload the list to check the state before trying again."],
  ["Confira o estado da questão antes de tentar novamente.", "Check the question's state before trying again."],
  ["Uma questão selecionada não está mais disponível. Atualize a seleção; nada foi alterado.", "A selected question is no longer available. Refresh the selection; nothing was changed."],
  ["Disciplina não encontrada ou inativa.", "Subject not found or inactive."],
  ["Assunto não encontrado ou inativo.", "Topic not found or inactive."],
  ["Subassunto não encontrado ou inativo.", "Subtopic not found or inactive."],
  ["Ação em lote inválida.", "Invalid bulk action."],
  ["A ação em lote não foi concluída; nenhuma questão fora da seleção foi alterada.", "The bulk action was not completed; no question outside the selection was changed."],
  ["Filtros de catálogo inválidos.", "Invalid catalog filters."],
  ["Filtro de histórico inválido.", "Invalid attempt history filter."],
  ["Um filtro de catálogo está inativo ou não existe.", "A catalog filter is inactive or does not exist."],
  ["Filtros de disciplinas inválidos.", "Invalid subject filters."],
  ["Uma disciplina selecionada está inativa ou não existe.", "A selected subject is inactive or does not exist."],
  ["Um assunto não pertence às disciplinas selecionadas.", "A topic does not belong to the selected subjects."],
  ["Um subassunto não pertence aos filtros selecionados.", "A subtopic does not belong to the selected filters."],
  ["Sessão inválida.", "Invalid session."],
  ["Há menos questões disponíveis que a quantidade solicitada.", "There are fewer questions available than requested."],
  ["A disponibilidade mudou. Consulte novamente antes de iniciar.", "Availability changed. Check again before starting."],
  ["Não foi possível carregar o banco de questões.", "Could not load the question bank."],
  ["Informe disciplina, enunciado e pelo menos duas alternativas.", "Enter a subject, the question text and at least two options."],
  ["O gabarito deve corresponder a uma das alternativas.", "The answer key must match one of the options."],
  ["Selecione o assunto existente ou use Criar e selecionar.", "Select the existing topic or use Create and select."],
  ["Selecione o subassunto existente ou use Criar e selecionar.", "Select the existing subtopic or use Create and select."],
  ["Selecione primeiro um assunto para o subassunto.", "Select a topic for the subtopic first."],
  ["O subassunto não pertence ao assunto selecionado ou está inativo.", "The subtopic does not belong to the selected topic or is inactive."],
  ["Não foi possível salvar a questão. Seus dados foram preservados na tela.", "Could not save the question. Your data is still on the screen."],
  ["Não foi possível carregar a questão.", "Could not load the question."],
  ["ALTERAÇÃO DE QUESTÃO OFICIAL", "OFFICIAL QUESTION CHANGE"],
  ["Você está alterando o conteúdo original de uma questão oficial. Deseja registrar esta alteração como correção de transcrição?", "You are changing the original content of an official question. Record this change as a transcription correction?"],
  ["Não foi possível copiar imagem do texto-base.", "Could not copy the passage image."],
  ["Formato armazenado inválido.", "Invalid stored format."],
  ["A alteração não foi concluída. Confira o texto-base e as imagens; tente novamente.", "The change was not completed. Check the passage and images; please try again."],
  ["Não foi possível atualizar a questão.", "Could not update the question."],
  ["Questão inválida.", "Invalid question."],
  ["A questão possui histórico. Consulte os relacionamentos antes de confirmar a exclusão permanente.", "This question has history. Review the relationships before confirming permanent deletion."],
  ["A exclusão não foi concluída. Se havia imagens, alguma remoção pode ter sido realizada; consulte os relacionamentos e tente novamente.", "The deletion was not completed. If there were images, some may have been removed; review the relationships and try again."],
  ["Informe de 2 a 26 alternativas (A a Z).", "Enter 2 to 26 options (A to Z)."],
  ["Cada alternativa deve ter uma letra de A a Z e conteúdo não vazio.", "Each option needs a letter from A to Z and non-empty content."],
  // Mock exams
  ["Não foi possível carregar os simulados.", "Could not load mock exams."],
  ["Seleção de filtros inválida.", "Invalid filter selection."],
  ["Escolha apenas um filtro de histórico.", "Choose only one attempt history filter."],
  ["Seleção de disciplinas inválida.", "Invalid subject selection."],
  ["Modo de simulado inválido.", "Invalid mock exam mode."],
  ["Defina entre 1 e 100 questões distribuídas por disciplina.", "Set between 1 and 100 questions distributed by subject."],
  ["O subassunto não pertence ao assunto e à disciplina selecionados.", "The subtopic does not belong to the selected topic and subject."],
  ["O assunto não pertence à disciplina selecionada ou está inativo.", "The topic does not belong to the selected subject or is inactive."],
  ["Uma das disciplinas está inativa ou não existe.", "One of the subjects is inactive or does not exist."],
  ["Não há questões suficientes para a configuração escolhida.", "There are not enough questions for the chosen settings."],
  ["Nenhuma questão atende aos filtros informados.", "No question matches the selected filters."],
  ["Não foi possível criar o simulado.", "Could not create the mock exam."],
  ["Simulado não encontrado.", "Mock exam not found."],
  ["Não foi possível carregar o simulado.", "Could not load the mock exam."],
  ["Confirme a exclusão permanente do simulado.", "Confirm the permanent deletion of the mock exam."],
  ["Não foi possível excluir o simulado. Nenhum dado foi removido; tente novamente.", "Could not delete the mock exam. No data was removed; please try again."],
  ["Este simulado já foi finalizado.", "This mock exam is already finished."],
  ["Questão não pertence ao simulado.", "This question does not belong to the mock exam."],
  ["Alternativa inválida.", "Invalid option."],
  ["Ação de simulado inválida.", "Invalid mock exam action."],
  ["Não foi possível atualizar o simulado.", "Could not update the mock exam."],
  // Deletion impact (lib/server/deletion.ts): labels and consequences
  ["Questões vinculadas", "Linked questions"],
  ["Respostas salvas", "Saved answers"],
  ["Tentativas do simulado", "Mock exam attempts"],
  ["Tentativas de outros estudos", "Attempts from other study sessions"],
  ["Tentativas", "Attempts"],
  ["Vínculos de simulado", "Mock exam links"],
  ["Marcações de revisão", "Review marks"],
  ["Auditorias de transcrição", "Transcription audits"],
  ["Imagens", "Images"],
  ["Imagens de questões", "Question images"],
  ["Candidatas de importação", "Import candidates"],
  ["Texto-base vinculado", "Linked passage"],
  ["Registros técnicos", "Technical logs"],
  ["Questões", "Questions"],
  ["Assuntos", "Topics"],
  ["Subassuntos", "Subtopics"],
  ["Os vínculos e as respostas salvas serão removidos; as questões originais permanecerão no Banco.", "The links and saved answers will be removed; the original questions stay in the Question Bank."],
  ["Serão removidas com o simulado.", "They will be removed with the mock exam."],
  ["Serão removidas do Histórico e das estatísticas.", "They will be removed from History and Analytics."],
  ["Serão preservadas no Histórico, sem vínculo com este simulado.", "They will stay in History, no longer linked to this mock exam."],
  ["Serão excluídas do Histórico e das estatísticas.", "They will be deleted from History and Analytics."],
  ["A questão será retirada dos simulados; os demais itens permanecem e os resultados serão recalculados.", "The question will be removed from mock exams; the other items stay and the scores will be recalculated."],
  ["Serão excluídas.", "They will be deleted."],
  ["Serão excluídas com a questão.", "They will be deleted with the question."],
  ["As imagens exclusivas serão removidas do armazenamento e do banco.", "Images used only here will be removed from storage and the database."],
  ["As candidatas de origem e seus dados exclusivos serão removidos; outras candidatas da importação permanecem.", "The source candidates and their own data will be removed; other candidates in the import stay."],
  ["Será removido se nenhuma outra questão ou candidata o utilizar.", "It will be removed if no other question or candidate uses it."],
  ["Uma questão selecionada não existe mais. Atualize a página.", "A selected question no longer exists. Refresh the page."],
  ["Serão mantidas na importação e voltarão à revisão, sem o vínculo excluído.", "They will stay in the import and go back to review, without the deleted link."],
  ["Serão removidos automaticamente.", "They will be removed automatically."],
  ["Ficarão sem este assunto (e sem subassunto, quando for deste assunto) e serão marcadas para revisão de classificação. Nenhuma questão será apagada.", "They will lose this topic (and their subtopic, when it belongs to this topic) and be flagged for classification review. No question will be deleted."],
  ["Ficarão sem este subassunto (a disciplina e o assunto são mantidos) e serão marcadas para revisão de classificação. Nenhuma questão será apagada.", "They will lose this subtopic (subject and topic are kept) and be flagged for classification review. No question will be deleted."],
  ["Ficarão sem dificuldade cadastrada; o texto exibido volta ao padrão “Média”. Nenhuma questão será apagada.", "They will have no difficulty entry; the displayed value goes back to the default “Medium”. No question will be deleted."],
  ["Serão excluídos junto com o assunto; questões e candidatas vinculadas a eles ficarão sem subassunto.", "They will be deleted with the topic; questions and candidates linked to them will lose their subtopic."],
  ["A disciplina é obrigatória nas questões: elas serão excluídas permanentemente com suas tentativas, vínculos de simulado, auditorias e imagens. Para preservá-las, mescle esta disciplina com outra antes de excluir.", "A subject is required on every question: these questions will be permanently deleted with their attempts, mock exam links, audits and images. To keep them, merge this subject into another one before deleting."],
  ["Esses itens sairão dos simulados, que serão recalculados; os outros itens permanecem.", "These items will leave their mock exams, which will be recalculated; the other items stay."],
  ["Serão removidas do R2 e do D1.", "They will be removed from R2 and D1."],
  ["Serão removidos com esta disciplina.", "They will be removed with this subject."],
  ["Serão removidos com os assuntos desta disciplina.", "They will be removed with this subject's topics."],
  // Client-side import batches (lib/import-batch.ts)
  ["Falha não identificada.", "Unidentified failure."],
  ["A comunicação do sublote falhou; a gravação pode ter ocorrido. Atualize e confira antes de tentar novamente.", "The sub-batch request failed; it may have been saved. Refresh and check before trying again."],
  // Mensagens geradas no navegador (lib/client-file-extract.ts)
  ["PDF sem camada de texto detectável; pode ser necessário OCR e revisão manual.", "PDF without a detectable text layer; it may need OCR and manual review."],
];

const ENTITY_LABELS: Record<string, string> = {
  assunto: "a topic", banca: "an exam board", "órgão": "an institution", concurso: "an exam", cargo: "a role",
};
const FIELD_LABELS: Record<string, string> = {
  "Origem da questão": "Question source", "Status da questão": "Question status",
  "Origem do comentário": "Comment source", "Status do comentário": "Comment status",
};
const plural = (count: string, one: string, many: string) => (count === "1" ? one : many);

/** Messages with interpolated values: Portuguese pattern → English. */
const PATTERNS: Array<[RegExp, (...groups: string[]) => string]> = [
  [/^(\d+) de (\d+) selecionadas processadas\. ([\s\S]+)$/, (done, total, reason) => `${done} of ${total} selected processed. ${localizeMessage(reason, "en")}`],
  [/^A exclusão de (\d+) tentativa\(s\) foi gravada, mas houve falha ao preparar a resposta\. Atualize o Histórico antes de enviar novamente\.$/, (n) => `Deleting ${n} ${plural(n, "attempt", "attempts")} was saved, but preparing the response failed. Refresh History before sending again.`],
  [/^Texto-base excluído; (\d+) questão\(ões\) ficaram sem texto-base\.$/, (n) => `Passage deleted; ${n} ${plural(n, "question is", "questions are")} now without a passage.`],
  [/^Apenas (\d+) alternativa\(s\) detectada\(s\)\.$/, (n) => `Only ${n} ${plural(n, "option", "options")} detected.`],
  [/^Selecione de 1 a (\d+) candidatas válidas, sem repetição por requisição\.$/, (n) => `Select 1 to ${n} valid candidates per request, without repeats.`],
  [/^Questão (.+): revise o enunciado e as alternativas\.$/, (q) => `Question ${q}: review the question text and options.`],
  [/^Questão (.+): uma duplicata foi gravada desde a análise\. Revise a decisão antes de confirmar\.$/, (q) => `Question ${q}: a duplicate was saved since the analysis. Review the decision before confirming.`],
  [/^Questão (.+): escolha como tratar a possível duplicata\.$/, (q) => `Question ${q}: choose how to handle the possible duplicate.`],
  [/^Questão (.+): escolha uma disciplina\.$/, (q) => `Question ${q}: choose a subject.`],
  [/^Questão (.+): há rótulos de alternativas repetidos\. Use letras únicas de A a Z\.$/, (q) => `Question ${q}: option labels are repeated. Use unique letters from A to Z.`],
  [/^Questão (\d+): ano inválido\. Use quatro dígitos \(AAAA\), de 1000 a 9999, ou deixe vazio\.$/, (q) => `Question ${q}: invalid year. Use four digits (YYYY), from 1000 to 9999, or leave it empty.`],
  [/^Cabeçalho: ano inválido\. Use quatro dígitos \(AAAA\), de 1000 a 9999, ou deixe vazio\.$/, () => "Header: invalid year. Use four digits (YYYY), from 1000 to 9999, or leave it empty."],
  [/^Este lote tem (\d+) questões; envie no máximo (\d+) por vez\. Divida o arquivo e importe as partes separadamente\. Nenhum documento deste lote foi processado\.$/, (n, max) => `This batch has ${n} questions; send at most ${max} at a time. Split the file and import the parts separately. No document in this batch was processed.`],
  [/^Confirme no máximo (\d+) candidatas por requisição\.$/, (n) => `Confirm at most ${n} candidates per request.`],
  [/^Questão #(\d+) excluída permanentemente\.$/, (id) => `Question #${id} permanently deleted.`],
  [/^A ordem de exibição deve ser um número inteiro entre 0 e (\d+)\.$/, (n) => `Display order must be a whole number between 0 and ${n}.`],
  [/^Cadastro atualizado; (\d+) questão\(ões\) acompanharam a nova hierarquia\.$/, (n) => `Entry updated; ${n} ${plural(n, "question moved", "questions moved")} with the new hierarchy.`],
  [/^Cadastro excluído; (\d+) questão\(ões\) desvinculada\(s\), nenhuma apagada\.$/, (n) => `Entry deleted; ${n} ${plural(n, "question", "questions")} unlinked, none deleted.`],
  [/^Será preservado para outras (\d+) questão\(ões\)\.$/, (n) => `It will be kept for ${n} other ${plural(n, "question", "questions")}.`],
  [/^Ficarão sem (assunto|banca|órgão|concurso|cargo)\. Nenhuma questão será apagada\.$/, (label) => `They will no longer have ${ENTITY_LABELS[label]}. No question will be deleted.`],
  [/^O cadastro “([\s\S]*)” está inativo\. Reative-o nas configurações ou escolha outro\.$/, (name) => `The entry “${name}” is inactive. Reactivate it in Settings or choose another one.`],
  [/^(Origem da questão|Status da questão|Origem do comentário|Status do comentário) inválido\(a\)\.$/, (label) => `Invalid ${FIELD_LABELS[label].toLowerCase()}.`],
  [/^(\d+) aviso\(s\) durante a leitura do DOCX\.$/, (n) => `${n} ${plural(n, "warning", "warnings")} while reading the DOCX.`],
  [/^([\s\S]+): codificação inválida\. Salve o TXT em UTF-8 e tente novamente\.$/, (name) => `${name}: invalid encoding. Save the TXT as UTF-8 and try again.`],
  [/^([\s\S]+): formato não permitido\. Use TXT, PDF ou DOCX\.$/, (name) => `${name}: format not allowed. Use TXT, PDF or DOCX.`],
  [/^O sublote não retornou resultado \(HTTP (\d+)\)\. Verifique o estado salvo antes de tentar novamente\.$/, (status) => `The sub-batch returned no result (HTTP ${status}). Check the saved state before trying again.`],
];

/** Names generated by the server (not by the user) that can appear in the name field. */
const GENERATED_NAMES: Array<[RegExp, (...groups: string[]) => string]> = [
  [/^Simulado #(\d+)$/, (id) => `Mock exam #${id}`],
];

const exact = new Map(EXACT);

/** Fields that carry server messages. Never includes user content. */
export const MESSAGE_KEYS = new Set(["error", "message", "reason", "warning", "warnings", "label", "consequence", "notice", "detail", "issues"]);

export function hasServerTranslation(text: string) {
  return exact.has(text) || PATTERNS.some(([pattern]) => pattern.test(text));
}

/** Translates a known server message; unknown ones come back unchanged. */
export function localizeMessage(text: string, locale: Locale): string {
  if (locale !== "en" || !text) return text;
  const direct = exact.get(text);
  if (direct) return direct;
  for (const [pattern, render] of PATTERNS) {
    const match = pattern.exec(text);
    if (match) return render(...match.slice(1));
  }
  // Messages composed by the client ("Error X Detail Y"): translate each known sentence.
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/);
  if (sentences.length > 1) {
    const translated = sentences.map((sentence) => localizeMessage(sentence, locale));
    if (translated.some((sentence, index) => sentence !== sentences[index])) return translated.join(" ");
  }
  return text;
}

function localizeName(text: string) {
  for (const [pattern, render] of GENERATED_NAMES) {
    const match = pattern.exec(text);
    if (match) return render(...match.slice(1));
  }
  return text;
}

/** Walks a JSON value and translates only the known messages in message fields. */
export function localizePayload<T>(value: T, locale: Locale, key?: string): T {
  if (locale !== "en") return value;
  if (typeof value === "string") {
    if (key && MESSAGE_KEYS.has(key)) return localizeMessage(value, locale) as T;
    if (key === "name") return localizeName(value) as T;
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => localizePayload(item, locale, key)) as T;
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [entryKey, entry] of Object.entries(value as Record<string, unknown>)) result[entryKey] = localizePayload(entry, locale, entryKey);
    return result as T;
  }
  return value;
}
