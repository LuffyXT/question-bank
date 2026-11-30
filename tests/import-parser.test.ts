import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyQuestionText,
  classificationRules,
  parseImportText,
  joinWrappedProse,
} from "../lib/import-parser.ts";
import { parseQuestionYear } from "../lib/year.ts";

const fourOptions = `
A) Alternativa A
B) Alternativa B
C) Alternativa C
D) Alternativa D`;

test("TXT preserva Unicode, parágrafos, Markdown, HTML, código e fórmulas literalmente", () => {
  const statement = 'Art. 1º — “Ação” 👩‍💻 α ≤ β.\n\nI - Inciso\na) alínea\n\n**ênfase** <b>literal</b>\n| A | B |\n| 1 | 2 |\n\\frac{1}{2} e x²\n```js\n  const __valor = 1;\n# QUESTÃO 999\n# TEXTO-BASE 999\nANO: inválido no código\n```';
  const parsed = parseImportText(`# QUESTÃO 1\nANO: 2035\nENUNCIADO:\n${statement}\nALTERNATIVAS:\nA) Primeira linha\n  continuação sem ponto\n\nparágrafo dois\nB) Outra\nGABARITO: A\nCOMENTÁRIO:\nLinha sem ponto\nsegunda linha\n\nBANCA: conteúdo literal`);
  assert.equal(parsed.candidates.length,1);
  const c = parsed.candidates[0];
  assert.equal(c.statement,statement);
  assert.equal(c.options[0].content,'Primeira linha\n  continuação sem ponto\n\nparágrafo dois');
  assert.equal(c.comment,'Linha sem ponto\nsegunda linha\n\nBANCA: conteúdo literal');
  assert.equal(c.board,null);
  assert.equal(c.year,2035);
  assert.equal(parsed.baseTexts.length,0);
});

test("ano valida o mesmo marcador que o parser consome e não interpreta conteúdo", () => {
  for (const marker of ['ANO: 20x6','**ANO: 20x6**','# ANO: 20x6','ANO - 20x6']) {
    assert.throws(()=>parseImportText(`# QUESTÃO 1\n${marker}\nEnunciado${fourOptions}`),/ano inválido/);
  }
  const parsed = parseImportText(`ANO: 2026\n# QUESTÃO 1\nANO:\nENUNCIADO:\nANO: nome de uma variável${fourOptions}`);
  assert.equal(parsed.candidates[0].year,null);
  assert.match(parsed.candidates[0].statement,/ANO: nome/);
  for (const value of [null,undefined,'','   ']) assert.equal(parseQuestionYear(value),null);
  for (const value of [[2026],{},true,'0000','0202','2026.0','2e03','20260']) assert.equal(parseQuestionYear(value),undefined);
  assert.equal(parseQuestionYear(' 2035 '),2035);
});

test("textos-base múltiplos não vazam nem propagam metadados de seu conteúdo",()=>{
  const result=parseImportText(`# TEXTO-BASE 1\nBANCA: trecho de legislação\nUma referência às questões 1 e 2 permanece.\n# QUESTÃO 1\nTEXTO-BASE: 1\nPrimeira${fourOptions}\nGABARITO: A\n# TEXTO-BASE 2\nTexto dois.\n# QUESTÃO 2\nTEXTO-BASE: 2\nSegunda${fourOptions}\nGABARITO: B\n# QUESTÃO 3\nTEXTO-BASE: 1\nTerceira${fourOptions}\nGABARITO: C`);
  assert.deepEqual(result.candidates.map((c)=>c.baseTextKey),['text-base-1','text-base-2','text-base-1']);
  assert.ok(result.candidates.every((c)=>c.board===null));
  assert.match(result.baseTexts[0].content,/referência às questões 1 e 2/);
  assert.equal(result.candidates[0].options.at(-1)?.content,'Alternativa D');
});

test("título inicial opcional preserva Unicode e não captura TÍTULO: do conteúdo",()=>{
  const title="UniRV • Assistente Administrativo • 2024 • Texto 01 — (A/B) º ª";
  const result=parseImportText(`# TEXTO-BASE 1\n\nTÍTULO:   ${title}   \n\nPrimeiro parágrafo.\n\nTÍTULO: este trecho é conteúdo\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 1\nQuestão A${fourOptions}\n# QUESTÃO 2\nTEXTO-BASE: TEXTO-BASE 1\nQuestão B${fourOptions}\n# TEXTO-BASE 2\nTÍTULO:  \n\nConteúdo B.\n# QUESTÃO 3\nTEXTO-BASE: TEXTO-BASE 2\nQuestão C${fourOptions}`);
  assert.equal(result.baseTexts.length,2);
  assert.equal(result.baseTexts[0].title,title);
  assert.equal(result.baseTexts[0].content,"Primeiro parágrafo.\n\nTÍTULO: este trecho é conteúdo");
  assert.equal(result.baseTexts[1].title,"TEXTO-BASE 2");
  assert.equal(result.baseTexts[1].content,"Conteúdo B.");
  assert.deepEqual(result.candidates.map((c)=>c.baseTextKey),["text-base-1","text-base-1","text-base-2"]);
  const old=parseImportText(`# TEXTO-BASE 1\nConteúdo antigo.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 1\nQuestão antiga${fourOptions}`);
  assert.equal(old.baseTexts[0].title,"TEXTO-BASE 1");
  assert.equal(old.baseTexts[0].content,"Conteúdo antigo.");
  const separate=parseImportText(`# TEXTO-BASE 1\nTÍTULO: Outra importação\nTexto separado.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 1\nQuestão separada${fourOptions}`);
  assert.equal(separate.baseTexts[0].title,"Outra importação");
  assert.equal(separate.baseTexts[0].key,"text-base-1");
});

test("numeração e rótulos duplicados têm erro claro antes do staging",()=>{
  assert.throws(()=>parseImportText(`# QUESTÃO 1\nUm${fourOptions}\n# QUESTÃO 1\nDois${fourOptions}`),/números de questão repetidos/);
  assert.throws(()=>parseImportText(`# TEXTO-BASE 1\nUm\n# QUESTÃO 1\nUm${fourOptions}\n# TEXTO-BASE 1\nDois\n# QUESTÃO 2\nDois${fourOptions}`),/texto-base repetidos/);
  assert.throws(()=>parseImportText('# QUESTÃO 1\nENUNCIADO:\nUm\nALTERNATIVAS:\nA) Um\nA) Dois'),/rótulos.*repetidos/);
});

test("hierarquia explícita não recebe assunto inferido de outra disciplina",()=>{
  const c=parseImportText(`# QUESTÃO 1\nDISCIPLINA: Legislação Local\nENUNCIADO:\nUma lei trata de porcentagem e juros.${fourOptions}`).candidates[0];
  assert.equal(c.suggestedDiscipline,'Legislação Local');
  assert.equal(c.suggestedTopic,null);assert.equal(c.suggestedSubtopic,null);
});

test("listas e Certo/Errado dentro do enunciado explícito não viram questões ou opções",()=>{
  const statement='Considere:\n1. Primeiro comando\na) alínea um\nb) alínea dois\n2. Segundo comando\nCERTO\nERRADO';
  const parsed=parseImportText(`# QUESTÃO 1\nENUNCIADO:\n${statement}\nALTERNATIVAS:\nA) Um\nB) Dois\nGABARITO: A`);
  assert.equal(parsed.candidates.length,1);assert.equal(parsed.candidates[0].statement,statement);assert.equal(parsed.candidates[0].options.length,2);
});

test("anulada prevalece entre status, gabarito inline e gabarito geral",()=>{
  for(const extra of ['STATUS: Anulada\n','']) {
    const parsed=parseImportText(`# QUESTÃO 1\n${extra}Enunciado${fourOptions}\nGABARITO: A\nGABARITO\n1 ANULADA`);
    assert.equal(parsed.candidates[0].answerKey,'ANULADA');assert.equal(parsed.candidates[0].status,'Anulada');
  }
  assert.equal(parseImportText(`# QUESTÃO 1\nSTATUS: Anulada\nEnunciado${fourOptions}\nGABARITO: A`).candidates[0].answerKey,'ANULADA');
});

test("importa questão sem comentário sem inventar conteúdo", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nEnunciado${fourOptions}\n**Gabarito: C**`);
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.candidates[0].comment, null);
  assert.equal(parsed.candidates[0].answerKey, "C");
});

test("proposições romanas permanecem no enunciado e comentário A-D permanece comentário", () => {
  const parsed = parseImportText(`# QUESTÃO 1
DISCIPLINA: Língua Portuguesa
ASSUNTO: Interpretação textual
SUBASSUNTO: Inferência
ORIGEM DO COMENTÁRIO: Elaborado pelo professor
STATUS DO COMENTÁRIO: Revisado
ENUNCIADO:
Considere as proposições:
I. A primeira proposição.
II. A segunda proposição.
III. A terceira proposição.
IV. A quarta proposição.
ALTERNATIVAS:
A) Somente I
B) Somente II
C) Somente III
D) I e IV
GABARITO: D
COMENTÁRIO:
A) Incorreta.
B) Incorreta.
C) Incorreta.
D) Correta.`);
  assert.equal(parsed.candidates.length, 1);
  const question = parsed.candidates[0];
  assert.equal(question.options.length, 4);
  assert.match(question.statement, /IV\. A quarta proposição/);
  assert.equal(question.answerKey, "D");
  assert.equal(question.explicitDiscipline, "Língua Portuguesa");
  assert.equal(question.explicitSubtopic, "Inferência");
  assert.equal(question.commentOrigin, "Elaborado pelo professor");
  assert.equal(question.commentReviewStatus, "Revisado");
  assert.match(question.comment || "", /D\) Correta/);
});

test("formato legado conserva numeração interna anterior às alternativas", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Julgue:
I. Primeiro item.
II. Segundo item.
A) Uma opção
B) Outra opção
GABARITO: B`);
  assert.equal(parsed.candidates[0].options.length, 2);
  assert.match(parsed.candidates[0].statement, /I\. Primeiro item/);
  assert.match(parsed.candidates[0].statement, /II\. Segundo item/);
});

test("união conservadora de quebras visuais conserva estruturas e hífens legítimos", () => {
  assert.equal(joinWrappedProse("A literatura exerce papel\nimportante na formação do\nindivíduo."),
    "A literatura exerce papel importante na formação do indivíduo.");
  assert.equal(joinWrappedProse("Primeiro parágrafo.\n\nSegundo parágrafo."), "Primeiro parágrafo.\n\nSegundo parágrafo.");
  assert.equal(joinWrappedProse("Considere:\nI. Primeiro\nII. Segundo"), "Considere:\nI. Primeiro\nII. Segundo");
  assert.equal(joinWrappedProse("guarda-\nchuva"), "guarda-chuva");
  assert.equal(joinWrappedProse("administra-\ntivo"), "administrativo");
  assert.equal(joinWrappedProse("Vento na noite\nLua sobre a serra\nSilêncio no campo\nVozes na água"),
    "Vento na noite\nLua sobre a serra\nSilêncio no campo\nVozes na água");
});

test("reconhece comentário e todas as variações de marcador", () => {
  const markers = [
    "COMENTÁRIO:",
    "comentário da questão:",
    "RESOLUÇÃO:",
    "resolução comentada:",
    "EXPLICAÇÃO:",
    "justificativa:",
  ];
  for (const marker of markers) {
    const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\n${marker}\nComentário detectado.`);
    assert.equal(parsed.candidates[0].comment, "Comentário detectado.", marker);
  }
});

test("preserva comentário de várias linhas", () => {
  const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: A\nCOMENTÁRIO:\nPrimeira linha.\nSegunda linha.\nTerceira linha.`);
  assert.equal(parsed.candidates[0].comment, "Primeira linha.\nSegunda linha.\nTerceira linha.");
});

test("separa duas questões consecutivas com comentários", () => {
  const parsed = parseImportText(`QUESTÃO 1\nPrimeira${fourOptions}\nGABARITO: A\nCOMENTÁRIO:\nComentário um.\n\nQUESTÃO 2\nSegunda${fourOptions}\nGABARITO: D\nCOMENTÁRIO:\nComentário dois.`);
  assert.equal(parsed.candidates.length, 2);
  assert.equal(parsed.candidates[0].comment, "Comentário um.");
  assert.equal(parsed.candidates[1].comment, "Comentário dois.");
});

test("mantém texto-base separado do comentário", () => {
  const parsed = parseImportText(`TEXTO-BASE\nTexto necessário para responder.\n\nQUESTÃO 1\nConsidere o texto.${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\nExplicação posterior.`);
  assert.equal(parsed.baseTexts.length, 1);
  assert.equal(parsed.baseTexts[0].content, "Texto necessário para responder.");
  assert.equal(parsed.candidates[0].baseTextKey, parsed.baseTexts[0].key);
  assert.equal(parsed.candidates[0].comment, "Explicação posterior.");
  assert.doesNotMatch(parsed.baseTexts[0].content, /Explicação posterior/);
});

test("aceita quatro ou cinco alternativas com comentário", () => {
  const four = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: C\nCOMENTÁRIO:\nQuatro alternativas.`);
  const five = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nE) Alternativa E\nGABARITO: E\nCOMENTÁRIO:\nCinco alternativas.`);
  assert.equal(four.candidates[0].options.length, 4);
  assert.equal(five.candidates[0].options.length, 5);
  assert.equal(five.candidates[0].answerKey, "E");
});

test("reconhece gabarito antes do comentário no padrão Markdown", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nEnunciado${fourOptions}\n\n**Gabarito: C**\n\n**Comentário:**\nResposta comentada.`);
  assert.equal(parsed.candidates[0].answerKey, "C");
  assert.equal(parsed.candidates[0].comment, "Resposta comentada.");
});

test("preserva gabarito geral compacto da Fase 2", () => {
  const parsed = parseImportText(`QUESTÃO 1\nPrimeira${fourOptions}\n\nQUESTÃO 2\nSegunda${fourOptions}\n\nGABARITO: 1 A, 2 D`);
  assert.equal(parsed.candidates.length, 2);
  assert.equal(parsed.candidates[0].answerKey, "A");
  assert.equal(parsed.candidates[1].answerKey, "D");
});

test("não transforma A), B), C), D) do comentário em alternativas", () => {
  const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\nA) está incorreta.\nB) está correta.\nC) está incorreta.\nD) está incorreta.`);
  assert.equal(parsed.candidates[0].options.length, 4);
  assert.match(parsed.candidates[0].comment || "", /A\) está incorreta/);
  assert.match(parsed.candidates[0].comment || "", /D\) está incorreta/);
});

test("não separa a palavra Questão no meio do comentário", () => {
  const parsed = parseImportText(`QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\nNesta questão, a concordância determina a resposta. A palavra Questão aparece novamente no meio do texto.`);
  assert.equal(parsed.candidates.length, 1);
  assert.match(parsed.candidates[0].comment || "", /palavra Questão aparece/);
});

test("limita a classificação automática às cinco disciplinas configuráveis iniciais", () => {
  assert.deepEqual(
    classificationRules.map((rule) => rule.discipline),
    ["Língua Portuguesa", "Matemática", "Informática", "Direito Administrativo", "Legislação Local"],
  );
  const parsed = parseImportText(`QUESTÃO 1\nSobre licenciamento de veículo, assinale.${fourOptions}\nGABARITO: A`);
  assert.equal(parsed.candidates[0].suggestedDiscipline, null);
  const excel = parseImportText(`QUESTÃO 1\nNo Excel, qual função soma valores?${fourOptions}\nGABARITO: A`);
  assert.equal(excel.candidates[0].suggestedDiscipline, "Informática");
});

test("não confunde a sigla PA com palavras comuns de Direito Administrativo", () => {
  const result = classifyQuestionText(
    "Em Direito Administrativo, assinale a alternativa sobre ato administrativo e contratos entre particulares.",
  );
  assert.equal(result.discipline, "Direito Administrativo");
  assert.equal(result.topic, "Atos administrativos");
});

test("consome delimitadores e metadados sem vazamento no conteúdo", () => {
  const parsed = parseImportText(`\uFEFF# TEXTO BASE 17\r\nTexto\u00a0compartilhado — com “aspas”.\r\n\r\n# QUESTAO 130\r\nDISCIPLINA: Língua Portuguesa\r\nASSUNTO: Interpretação textual\r\nSUBASSUNTO: Inferência\r\nBANCA: Cebraspe\r\nÓRGÃO: Órgão QA\r\nCONCURSO: Concurso QA\r\nCARGO: Cargo QA\r\nANO: 2025\r\nORIGEM: Oficial\r\nDIFICULDADE: Média\r\nSTATUS: Ativa\r\nTEXTO-BASE: TEXTO-BASE 17\r\nENUNCIADO:\r\nAssinale a opção correta.\r\nALTERNATIVAS:\r\nA) Primeira\r\nB) Segunda\r\n**Gabarito: B**\r\n**Comentário:**\r\nComentário final.`);
  const candidate = parsed.candidates[0];
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.baseTexts.length, 1);
  assert.equal(candidate.baseTextKey, "text-base-17");
  assert.equal(candidate.statement, "Assinale a opção correta.");
  assert.equal(candidate.options.length, 2);
  assert.equal(candidate.answerKey, "B");
  assert.equal(candidate.comment, "Comentário final.");
  assert.equal(candidate.explicitDiscipline, "Língua Portuguesa");
  assert.equal(candidate.explicitTopic, "Interpretação textual");
  assert.equal(candidate.explicitSubtopic, "Inferência");
  assert.equal(candidate.board, "Cebraspe");
  assert.equal(candidate.organization, "Órgão QA");
  assert.equal(candidate.contest, "Concurso QA");
  assert.equal(candidate.role, "Cargo QA");
  assert.equal(candidate.year, 2025);
  assert.equal(candidate.sourceType, "Oficial");
  assert.equal(candidate.difficulty, "Média");
  assert.equal(candidate.status, "Ativa");
  assert.equal(parsed.baseTexts[0].content, `Texto\u00a0compartilhado — com “aspas”.`);
  for (const value of [candidate.statement, candidate.comment, ...candidate.options.map((option) => option.content), parsed.baseTexts[0].content]) {
    assert.doesNotMatch(value || "", /#\s*(?:QUEST|TEXTO)|DISCIPLINA:|ENUNCIADO:|ALTERNATIVAS:/i);
  }
});

test("aceita 2, 4, 5 e mais de 5 alternativas sem limite A-E", () => {
  for (const count of [2, 4, 5, 7]) {
    const options = Array.from({ length: count }, (_, index) => `${String.fromCharCode(65 + index)}) Opção ${index + 1}`).join("\n");
    const answer = String.fromCharCode(64 + count);
    const parsed = parseImportText(`# QUESTÃO ${count}\nEnunciado\n${options}\nGABARITO: ${answer}`);
    assert.equal(parsed.candidates[0].options.length, count);
    assert.equal(parsed.candidates[0].answerKey, answer);
  }
});

test("converte Certo e Errado sem rótulos para alternativas genéricas", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nJulgue o item.\nCERTO\nERRADO\nGABARITO: A`);
  assert.deepEqual(parsed.candidates[0].options.map(({ label, content }) => ({ label, content })), [
    { label: "A", content: "Certo" },
    { label: "B", content: "Errado" },
  ]);
});

test("gabarito anulado prevalece sobre STATUS explícito", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nSTATUS: Ativa\nEnunciado${fourOptions}\nGABARITO: NULA`);
  assert.equal(parsed.candidates[0].answerKey, "ANULADA");
  assert.equal(parsed.candidates[0].status, "Anulada");
});

test("metadados explícitos conflitantes são preservados para revisão", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nANO: 2024\nANO: 2025\nORIGEM: Oficial\nORIGEM: Gerada por IA\nEnunciado${fourOptions}\nGABARITO: A`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.conflicts.length, 2);
  assert.equal(candidate.classificationReviewRequired, true);
  assert.ok(candidate.warnings.includes("CONFLITO DE METADADOS — REVISÃO NECESSÁRIA"));
});

test("várias questões podem referenciar o mesmo texto-base identificado", () => {
  const parsed = parseImportText(`# TEXTO-BASE 9\nTexto compartilhado.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 9\nPrimeira${fourOptions}\nGABARITO: A\n# QUESTÃO 2\nTEXTO-BASE: TEXTO-BASE 9\nSegunda${fourOptions}\nGABARITO: B`);
  assert.equal(parsed.baseTexts.length, 1);
  assert.equal(parsed.candidates[0].baseTextKey, "text-base-9");
  assert.equal(parsed.candidates[1].baseTextKey, "text-base-9");
});

test("origem e status desconhecidos exigem revisão sem inventar valores", () => {
  const parsed = parseImportText(`# QUESTÃO 1\nORIGEM: Fonte misteriosa\nSTATUS: Talvez\nEnunciado${fourOptions}\nGABARITO: A`);
  assert.equal(parsed.candidates[0].sourceType, "Fonte misteriosa");
  assert.equal(parsed.candidates[0].status, "Talvez");
  assert.match(parsed.candidates[0].warnings.join(" "), /Origem desconhecida/);
  assert.match(parsed.candidates[0].warnings.join(" "), /Status desconhecido/);
});

test("separa metadados da questão e do comentário", () => {
  const parsed = parseImportText(`# QUESTÃO 1
ORIGEM: Oficial
STATUS: Ativa
ENUNCIADO:
Sobre o texto, assinale a opção correta.
A) Primeira
B) Segunda
GABARITO: B
ORIGEM DO COMENTÁRIO: Elaborado pelo professor
STATUS DO COMENTÁRIO: Revisado
COMENTÁRIO:
A alternativa B está correta.`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.sourceType, "Oficial");
  assert.equal(candidate.status, "Ativa");
  assert.equal(candidate.commentOrigin, "Elaborado pelo professor");
  assert.equal(candidate.commentReviewStatus, "Revisado");
  assert.equal(candidate.comment, "A alternativa B está correta.");
  assert.doesNotMatch(candidate.comment || "", /ORIGEM DO COMENTÁRIO|STATUS DO COMENTÁRIO/i);
});

test("mantém os padrões do comentário em arquivos antigos", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Enunciado
A) Primeira
B) Segunda
GABARITO: A
COMENTÁRIO:
Comentário sem metadados específicos.`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.commentOrigin, "Não informada");
  assert.equal(candidate.commentReviewStatus, "Não revisado");
});

test("consome metadados do comentário mesmo após o texto comentado", () => {
  const parsed = parseImportText(`# QUESTÃO 1
Enunciado
A) Primeira
B) Segunda
GABARITO: A
COMENTÁRIO:
Explicação preservada.
origem do comentário: Manual
Status do comentário: Revisado`);
  const candidate = parsed.candidates[0];
  assert.equal(candidate.comment, "Explicação preservada.");
  assert.equal(candidate.commentOrigin, "Manual");
  assert.equal(candidate.commentReviewStatus, "Revisado");
});

test("texto-base inline não trunca a questão", () => {
  const result = parseImportText(`# QUESTÃO 1\nTEXTO-BASE:\nTexto de apoio.\nENUNCIADO:\nQual opção?\nA) Primeira\nB) Segunda\nGABARITO: B\nCOMENTÁRIO:\nExplicação.`);
  assert.equal(result.candidates[0].statement, "Qual opção?");
  assert.equal(result.candidates[0].options.length, 2);
  assert.equal(result.baseTexts[0].content, "Texto de apoio.");
});

test("listas numeradas no comentário não criam questões fantasmas", () => {
  const result = parseImportText(`# QUESTÃO 1\nEnunciado${fourOptions}\nGABARITO: B\nCOMENTÁRIO:\n1. Primeiro motivo.\n2. Segundo motivo.\n# QUESTÃO 2\nOutro enunciado${fourOptions}\nGABARITO: A`);
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0].comment, "1. Primeiro motivo.\n2. Segundo motivo.");
});

test("metadados de uma questão não são herdados pelas seguintes", () => {
  const result = parseImportText(`# QUESTÃO 1\nBANCA: Banca exclusiva\nANO: 2025\nEnunciado${fourOptions}\nGABARITO: A\n# QUESTÃO 2\nOutro enunciado${fourOptions}\nGABARITO: B`);
  assert.equal(result.candidates[0].board, "Banca exclusiva");
  assert.equal(result.candidates[1].board, null);
  assert.equal(result.candidates[1].year, null);
});

test("referência explícita inexistente não vincula outro texto-base", () => {
  const result = parseImportText(`# TEXTO-BASE 1\nTexto um.\n# QUESTÃO 1\nTEXTO-BASE: TEXTO-BASE 99\nEnunciado${fourOptions}\nGABARITO: A`);
  assert.equal(result.candidates[0].baseTextKey, null);
  assert.match(result.candidates[0].warnings.join(" "), /Texto-base.*não encontrado/);
});

test("preserva formato antigo numerado e arquivos com delimitadores mistos", () => {
  for(const first of ["1. Primeira", "# QUESTÃO 1\nPrimeira"]) {
    const result=parseImportText(`${first}${fourOptions}\nGABARITO: A\nCOMENTÁRIO:\n1. Motivo um.\n2. Motivo dois.\n2. Segunda questão${fourOptions}\nGABARITO: B`);
    assert.equal(result.candidates.length,2);
    assert.equal(result.candidates[0].comment,"1. Motivo um.\n2. Motivo dois.");
    assert.equal(result.candidates[1].statement,"Segunda questão");
  }
});
