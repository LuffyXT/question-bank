# Auditoria do importador — revisão v24

Base auditada: v23, commit `1f4db3b04ec5c778e7e48d28833be462b03c5617`.

## Problemas comprovados e correções

| Problema | Correção | Regressão |
| --- | --- | --- |
| Aspas, travessões, caracteres Unicode e marcadores no conteúdo eram reescritos/removidos. | Limpeza limitada a BOM, finais de linha e controles; conteúdo original preservado. | Parser: Unicode, Markdown, HTML, fórmulas, código. |
| Junção de linhas e descarte de vazias removiam parágrafos e indentação. | Preservação de linhas internas em enunciado, alternativas, comentário e texto-base. | Parser e exemplo completo persistido. |
| Linhas de conteúdo eram interpretadas como metadados; validação de ano usava regex diferente do parser. | Estrutura explícita separa conteúdo; validação de ano compartilhada e lote validado antes de staging. | Anos marcados em Markdown, ano inválido, vazio, conteúdo com ANO e lote sem escrita parcial. |
| Delimitadores dentro de código, listas numeradas e Certo/Errado dentro do enunciado geravam estrutura falsa. | Cercas protegidas; listas anteriores a ALTERNATIVAS não iniciam candidatas; julgamento literal respeita seção. | Novos casos do parser e formatos legados existentes. |
| Números de questão/texto-base repetidos criavam vínculos ambíguos. | Erro explícito antes de gravar staging. | Duplicidade de identificadores e múltiplos textos-base. |
| Sugestão automática podia preencher assunto de outra disciplina quando a hierarquia era explícita. | Classificação explícita conserva somente os níveis informados. | Caso de disciplina explícita com palavras-chave de outra. |
| Nome editado podia manter ID antigo; pendências não eram recalculadas; dificuldade não tinha edição no staging. | Resolver nomes novamente pelo catálogo/pai, limpar IDs e atualizar pendências; dificuldade editável. | Persistência de edição, limpeza e mudança de pai. |
| Criar e vincular podia usar pai ainda não salvo, liberar confirmação com outras edições pendentes e reutilizar cadastro inativo. | Exigir salvar alteração da entidade antes do vínculo; preservar indicador de alterações locais; validar cadastros ativos. | Hierarquia, aplicação em lote e resolução de entidades. |
| Atualização de mídia/entidade apagava ano ainda digitado. | Sincronizar ano somente quando o valor do servidor muda. | Teste específico de preservação de ano. |
| Validações divergentes descartavam alternativas vazias e aceitavam metadados inválidos em criação manual/edição. | Validador compartilhado, sem perda silenciosa; 2–26 opções com letras únicas. | Mesmos casos em criação, edição e staging. |
| UI limitava adição a oito alternativas, embora o parser aceitasse mais. | Limite coerente A–Z nos editores. | Parser variável, validador e revisão de interface. |
| Status Anulada podia conservar letra e divergir de gabarito geral/inline. | Anulação prevalece; registro definitivo sem letra correta ativa. | Parser, três fluxos de gravação e Worker. |
| Imagens promovidas desapareciam visualmente na revisão; texto-base confirmado mostrava editor incapaz de aceitar anexos. | Consulta inclui vínculos definitivos; texto-base promovido fica em galeria. | Persistência e upload/leitura R2 do exemplo. |
| Enunciados com mesmo número sem contexto provocavam falsos alertas; nova duplicata podia aparecer depois do staging. | Coincidência de número requer banca/ano; checagem exata atualizada na confirmação; substituição múltipla não escolhe alvo implicitamente. | Reimportação preparada antes da primeira confirmação. |
| TXT não UTF-8 era decodificado com caracteres de substituição. | Decodificação UTF-8 estrita e erro claro antes de enviar lote. | Arquivo com bytes Latin-1 inválidos. |
| Alternativas multilinha eram exibidas como linha única; tokens longos podiam transbordar. | CSS preserva espaços/quebras e permite quebra de tokens em telas estreitas. | Inspeção dos caminhos Banco, Resolver e Simulados; QA de navegador permanece pendente. |

## Decisões preservadas

Ano continua metadado numérico simples; filtros derivam anos das questões, com ordenação/multiseleção. Nenhuma relação Ano↔Concurso/Órgão/Banca. Banca, Órgão, Concurso, Cargo e Dificuldade independentes. Disciplina→Assunto→Subassunto é a hierarquia real. Nenhum schema, migration, seed ou limpeza de dados de produção. Rotas protegidas, backend externo e bindings preservados.

## API

- Rotas e envelope principal permanecem. `PATCH /v1/import-candidates/:id` aceita adicionalmente `action: "review"`, salvando `Pendente` quando faltarem entidades/disciplina e `Revisada` quando resolvidas; retorna `state` e `missingEntities`.
- Criação/edição de questão e revisão rejeitam opções/metadados inválidos com 400, em vez de descartar/normalizar silenciosamente valores inválidos. Anulada prevalece sobre a letra.
- Upload de importação valida a estrutura de todo o lote antes de escrita e responde 400 para formato/ano ambíguos ou inválidos.
- Confirmação responde 409 e mantém pendência se uma duplicata exata aparecer depois da análise. Repetição de confirmação não duplica questões.
- Consulta de staging inclui imagens já promovidas. Nenhum endpoint público, segredo ou acesso SQL genérico foi introduzido.

## QA e limites de evidência

Resultado final: **117/117 testes aprovados**, sem falhas/cancelamentos/skip; **16 novos testes** em relação aos 101 da v23. Lint aprovado. Build do Site aprovado pelo helper oficial Sites. Build do Worker aprovado durante a integração. Wrangler 4.92.0 `deploy --dry-run --keep-vars` aprovado, com `DB=banco-questoes-db` e `MEDIA=banco-questoes-imagens`. `git diff --check` aprovado; nenhuma alteração em `db/` ou `drizzle/`.

Testes locais abrangem criação/edição, metadados, ano livre e inválido, filtros únicos/múltiplos/combinados com Disciplina/Banca, Resolver, Simulados, comentários, variantes legadas, anuladas, hierarquias, duplicatas, seleção, transações/rollback e mídia. Um lote de 130 candidatas é exercitado. O exemplo de seis questões e dois textos-base percorre o Worker compilado com D1/R2 efêmeros: upload, resolução/criação de entidades, revisão, confirmação, imagens PNG válidas e leitura final dos campos e vínculos. Não há escrita de QA em produção.

Testes unitários e integração não substituem QA interativo desktop/mobile. A infraestrutura de navegador prevista pelo perfil Sites não está disponível nesta sessão; o login de produção também não estava disponível na etapa anterior. Foram revisados os componentes/CSS, mas não se declara aprovação de um QA visual real do Site.

Worker requer implantação manual: a verificação disponível informou ausência de autenticação Cloudflare. Não houve tentativas repetidas de login/deploy. O Site depende do Worker v24; deve ficar salvo e preparado, sem cutover parcial. A publicação v23 permanece ativa até a implantação do Worker e posterior publicação do Site correspondente.

## Limitações deliberadas

- Markdown/HTML/LaTeX são literais, sem renderizador rico, realce de código ou execução.
- Tabelas são textuais; espaços não garantem alinhamento tipográfico/mobile.
- TXT não embute imagens. Anexo manual em candidata/texto-base, PNG/JPEG/WEBP até 8 MiB. Sem anexos inline de alternativas/comentários.
- DOCX só associa automaticamente figuras isoladas de blocos explícitos; PDF não extrai anexos nem executa OCR. Extração visual exige conferência.
- Conteúdo de texto-base não tem editor no staging; corrigir a fonte antes de confirmar. Imagens já promovidas são alteradas no registro definitivo.
- Formatos antigos continuam heurísticos. Arquivos novos devem usar delimitadores e seções explícitas; cercas protegem marcadores literais.
- Máximo de 10 documentos por envio. Importações grandes dependem dos limites normais da plataforma.
- Detecção aproximada de duplicatas analisa até 10.000 questões e apresenta até 10 correspondências. Verificação exata adicional na confirmação não equivale a deduplicação semântica nem trava global contra requisições simultâneas independentes.
- Confirmação de lote é transacional por candidata, não pelo lote inteiro; falha mantém sucessos anteriores e o restante no staging.

## Principais arquivos

Parser/validação: `lib/import-parser.ts`, `lib/year.ts`, `lib/question-validation.ts`, `lib/client-file-extract.ts`.

Revisão/persistência: `lib/server/import-entities.ts`, `lib/server/imports.ts`, `lib/import-selection.ts`, rotas de imports, import-candidates, entities e questions em `worker/domain/api/`.

UI: `components/question-importer.tsx`, `components/question-form.tsx`, `components/question-bank.tsx`, `app/globals.css`.

Regressões: `tests/import-parser.test.ts`, `tests/import-selection.test.ts`, `tests/docx-media.test.ts`, `tests/persistence.test.ts`, `tests/worker-integration.test.ts`.

Documentação: este relatório, `docs/import-prompt.md`, `docs/import-example.txt`, `docs/archive/worker-readme-v25.md`.
