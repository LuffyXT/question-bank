import { parseQuestionYear } from "./year.ts";

export type ParsedOption = {
  label: string;
  content: string;
  position: number;
};

export type ParsedBaseText = {
  key: string;
  title: string;
  content: string;
  questionRange: string | null;
  questionNumbers: number[];
};

export type ParsedCandidate = {
  detectedNumber: string;
  rawText: string;
  statement: string;
  options: ParsedOption[];
  answerKey: string | null;
  comment: string | null;
  commentOrigin: string;
  commentReviewStatus: string;
  baseTextKey: string | null;
  board: string | null;
  organization: string | null;
  contest: string | null;
  role: string | null;
  year: number | null;
  explicitDiscipline: string | null;
  explicitTopic: string | null;
  explicitSubtopic: string | null;
  sourceType: string | null;
  difficulty: string | null;
  status: string | null;
  metadata: Record<string, string | null>;
  conflicts: Array<{ field: string; values: string[] }>;
  suggestedDiscipline: string | null;
  suggestedTopic: string | null;
  suggestedSubtopic: string | null;
  classificationMethod: "Automática" | "Metadado explícito";
  classificationConfidence: "Alta" | "Média" | "Baixa";
  classificationReviewRequired: boolean;
  confidence: number;
  warnings: string[];
};

export type ParsedImport = {
  normalizedText: string;
  candidates: ParsedCandidate[];
  baseTexts: ParsedBaseText[];
  answerKeyCount: number;
  warnings: string[];
};

const questionPatterns = [
  /^\s*(?:QUEST(?:Ã|A)O|Q\.?)\s*[º°#-]*(\d{1,6})\s*[:.)-]?\s*(.*)$/i,
  /^\s*(\d{1,4})\s*[.)-]\s+(.+)$/,
];
const optionPattern = /^\s*(?:\(([A-Z])\)|([A-Z])[).:-])\s*(.*)$/i;
const bareTrueFalsePattern = /^\s*(CERTO|ERRADO)\s*$/i;
const baseTextPattern = /^\s*(TEXTO\s*-?\s*BASE(?:\s+\d{1,6})?|TEXTO\s+PARA\s+AS\s+QUEST(?:ÕES|OES).*)\s*[:.-]?\s*$/i;
const answerHeadingPattern = /^\s*(GABARITO|RESPOSTAS?)\s*[:.-]?\s*$/i;
const answerHeadingStartPattern = /^\s*(GABARITO|RESPOSTAS?)\s*[:.-]?\s*(.*)$/i;
const inlineAnswerPattern = /^\s*GABARITO\s*:\s*([A-Z]|ANULAD[AO]?|NULA)\s*$/i;
const commentMarkerPattern = /^\s*(COMENT(?:Á|A)RIO(?:\s+DA\s+QUEST(?:Ã|A)O)?|RESOLU(?:ÇÃ|CA)O(?:\s+COMENTADA)?|EXPLICA(?:ÇÃ|CA)O|JUSTIFICATIVA)\s*[:.-]\s*(.*)$/i;

function markerLine(line: string) {
  return line
    .trim()
    .replace(/^#{1,6}\s*/, "")
    .replace(/^(?:\*\*|__)(.*?)(?:\*\*|__)$/, "$1")
    .trim();
}

function isStandaloneAnswerHeading(line: string) {
  const normalized = markerLine(line);
  if (answerHeadingPattern.test(normalized)) return true;
  const heading = normalized.match(answerHeadingStartPattern);
  return Boolean(heading?.[2] && /(?:^|\s)\d{1,4}\s*[-.:)]?\s*(?:[A-Z]|ANULAD[AO]?|NULA)(?=\s|[,;|]|$)/i.test(heading[2]));
}

function cleanLines(text: string) {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

export class ImportFormatError extends Error {}

// Code fences are literal text: their contents must never become delimiters.
function structuralLines(lines: string[]) {
  let fence = "";
  return lines.map((line) => {
    const marker = line.trim().match(/^(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = "";
      return "";
    }
    return fence ? "" : markerLine(line);
  });
}

function importYear(value: string | null, context: string) {
  const year = parseQuestionYear(value);
  if (year === undefined) throw new ImportFormatError(`${context}: ano inválido. Use quatro dígitos (AAAA), de 1000 a 9999, ou deixe vazio.`);
  return year;
}

// The extractors share the structural parser. Join only apparent visual wraps
// after fields have been separated, so headings and alternatives remain intact.
export function joinWrappedProse(text: string) {
  const structural = /^(?:[-•]\s|\d+[.)]\s|[IVXLCDM]+[.)]\s|[A-Za-z][.)]\s|#{1,6}\s|(?:QUEST(?:Ã|A)O|TEXTO[- ]BASE|GABARITO|COMENT(?:Á|A)RIO|ALTERNATIVAS|ENUNCIADO)\s*:)/i;
  return text.split(/(\n\s*\n)/).map((paragraph) => {
    if (/^\n\s*\n$/.test(paragraph)) return paragraph;
    const lines = paragraph.split("\n");
    // Short lines with a repeated verse-like shape are ambiguous: retain them.
    if (lines.length >= 4 && lines.every((line) => line.length < 45 && !/[.!?]$/.test(line.trim()))) return paragraph;
    const joined: string[] = [];
    for (const line of lines) {
      const previous = joined.at(-1);
      const current = line.trim();
      if (!previous || !current || structural.test(current) || structural.test(previous) ||
          (!/[.!?\-]$/.test(previous) && /^[A-ZÁÉÍÓÚÀÂÊÔÃÕ]/.test(current))) {
        joined.push(line);
        continue;
      }
      const hyphenated = /[\p{L}]{4,}-$/u.test(previous) && /^(?:tiv[oa]s?|mente|ções?|dad[ea]s?)\b/iu.test(current);
      if (hyphenated) joined[joined.length - 1] = previous.slice(0,-1) + current;
      else if (previous.endsWith("-") && /^\p{Ll}/u.test(current)) joined[joined.length - 1] = previous + current;
      else if (!/[.!?]$/.test(previous) || /^\p{Ll}/u.test(current)) joined[joined.length - 1] = previous + " " + current;
      else joined.push(line);
    }
    return joined.join("\n");
  }).join("");
}

function questionMatch(line: string) {
  const normalized = markerLine(line);
  for (const pattern of questionPatterns) {
    const match = normalized.match(pattern);
    if (match) return { number: match[1], tail: match[2]?.trim() ?? "" };
  }
  return null;
}

function parseAnswerKey(lines: string[]) {
  const answers = new Map<number, string>();
  let inAnswerSection = false;
  for (const originalLine of lines) {
    const line = markerLine(originalLine);
    const heading = line.match(answerHeadingStartPattern);
    let answerLine = line;
    if (heading) {
      inAnswerSection = true;
      answerLine = heading[2] || "";
    }
    const compactMatches = inAnswerSection
      ? [...answerLine.matchAll(/(?:^|[\s,;|])(\d{1,4})\s*[-.:)]?\s*([A-Z]|ANULAD[AO]|NULA)(?=[\s,;|]|$)/gi)]
      : [];
    for (const match of compactMatches) {
      const value = match[2].toUpperCase();
      answers.set(Number(match[1]), /ANULAD|NULA/.test(value) ? "ANULADA" : value);
    }
  }
  return answers;
}

function readMetadata(text: string) {
  const value = (label: string) => {
    const match = text.match(new RegExp(`^\\s*${label}\\s*[:.-]\\s*(.+)$`, "im"));
    return match?.[1]?.trim() || null;
  };
  const yearRaw = value("ANO");
  return {
    board: value("BANCA"),
    organization: value("(?:ÓRGÃO|ORGAO)"),
    contest: value("(?:CONCURSO|PROVA)"),
    role: value("CARGO"),
    year: importYear(yearRaw, "Cabeçalho"),
  };
}

function rangeNumbers(value: string) {
  const match = value.match(/QUEST(?:ÕES|OES)\s*(\d{1,4})\s*(?:A|ATÉ|ATE|-)\s*(\d{1,4})/i);
  if (!match) return [];
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!start || !end || end < start || end - start > 100) return [];
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function isBaseBlock(line: string, index: number, firstQuestion: number) {
  if (!baseTextPattern.test(markerLine(line))) return false;
  // A blank TEXTO-BASE: inside a question starts inline content, not a new block.
  return !(index > firstQuestion && /^TEXTO\s*-?\s*BASE\s*:\s*$/i.test(markerLine(line)));
}

function detectBaseTexts(lines: string[], questionStarts: Array<{ index: number; number: number }>) {
  const headers = structuralLines(lines)
    .map((line, index) => (isBaseBlock(line, index, questionStarts[0]?.index ?? Infinity) ? { line: markerLine(line), index } : null))
    .filter((value): value is { line: string; index: number } => Boolean(value));

  return headers
    .map((header, position): ParsedBaseText | null => {
      const nextQuestion = questionStarts.find((question) => question.index > header.index);
      const nextHeader = headers[position + 1];
      const end = Math.min(nextQuestion?.index ?? lines.length, nextHeader?.index ?? lines.length);
      const body = lines.slice(header.index + 1, end);
      const rangeLine = body.find((line) => /^QUEST(?:ÕES|OES)\s*\d+\s*(?:A|ATÉ|ATE|-)\s*\d+\s*$/i.test(markerLine(line)));
      let numbers = rangeNumbers(header.line);
      if (!numbers.length && rangeLine) numbers = rangeNumbers(markerLine(rangeLine));
      if (!numbers.length && nextQuestion) numbers = [nextQuestion.number];
      // Only the first nonblank line may name a base text. A later TÍTULO:
      // belongs to the original content, including in legacy files.
      const firstLine = body.findIndex((line) => line.trim());
      const titleMatch = firstLine >= 0 ? body[firstLine].match(/^\s*T[ÍI]TULO\s*:\s*(.*)$/i) : null;
      const content = body.filter((line,index) => index !== (titleMatch ? firstLine : -1) && line !== rangeLine).join("\n").trim();
      if (!content) return null;
      return {
        key: `text-base-${header.line.match(/\d{1,6}/)?.[0] || position + 1}`,
        title: titleMatch?.[1]?.trim() || header.line.replace(/[:.-]+$/, "").trim(),
        content,
        questionRange: rangeLine?.trim() || null,
        questionNumbers: numbers,
      };
    })
    .filter((value): value is ParsedBaseText => Boolean(value));
}

export const classificationRules = [
  {
    discipline: "Língua Portuguesa",
    areas: [
      { topic: "Interpretação textual", keywords: ["interpretação textual", "interpretação", "compreensão", "tipologia textual"] },
      { topic: "Coesão e coerência", keywords: ["coesão", "coerência"] },
      { topic: "Ortografia e pontuação", keywords: ["ortografia", "pontuação"] },
      { topic: "Concordância", keywords: ["concordância verbal", "concordância nominal", "concordância"] },
      { topic: "Regência", keywords: ["regência verbal", "regência nominal", "regência"] },
      { topic: "Morfossintaxe", keywords: ["pronomes", "pronome", "sintaxe"] },
      { topic: "Semântica", keywords: ["semântica"] },
    ],
  },
  {
    discipline: "Matemática",
    areas: [
      { topic: "Conjuntos numéricos", keywords: ["conjuntos numéricos", "conjunto numérico"] },
      { topic: "Razão e proporção", keywords: ["razão", "proporção", "regra de três"] },
      { topic: "Porcentagem e juros", keywords: ["porcentagem", "juros"] },
      { topic: "Funções", keywords: ["funções", "função"] },
      { topic: "Progressões", keywords: ["progressão aritmética", "progressão geométrica", "pa", "pg"] },
      { topic: "Geometria e medidas", keywords: ["geometria", "sistema métrico"] },
      { topic: "Análise combinatória", keywords: ["análise combinatória", "combinação", "arranjo", "permutação"] },
      { topic: "Probabilidade e estatística", keywords: ["probabilidade", "estatística"] },
      { topic: "Raciocínio lógico", keywords: ["lógica", "raciocínio lógico"] },
    ],
  },
  {
    discipline: "Informática",
    areas: [
      { topic: "Hardware e software", keywords: ["hardware", "software"] },
      { topic: "Sistemas operacionais", keywords: ["windows", "sistemas operacionais", "sistema operacional"] },
      { topic: "Redes e Internet", keywords: ["redes", "rede", "internet", "correio eletrônico", "e-mail", "email"] },
      { topic: "Segurança da informação", keywords: ["segurança da informação", "malware", "phishing", "antivírus"] },
      { topic: "Aplicativos de escritório", keywords: ["word", "excel", "powerpoint", "planilha", "apresentação de slides"] },
    ],
  },
  {
    discipline: "Direito Administrativo",
    areas: [
      { topic: "Princípios administrativos", keywords: ["princípios administrativos", "princípio administrativo"] },
      { topic: "Administração Pública", keywords: ["administração pública"] },
      { topic: "Atos administrativos", keywords: ["atos administrativos", "ato administrativo"] },
      { topic: "Poderes administrativos", keywords: ["poderes administrativos", "poder administrativo"] },
      { topic: "Agentes públicos", keywords: ["agentes públicos", "agente público", "servidor público"] },
      { topic: "Responsabilidade civil do Estado", keywords: ["responsabilidade civil do estado"] },
      { topic: "Serviços públicos", keywords: ["serviços públicos", "serviço público"] },
      { topic: "Licitações e contratos", keywords: ["licitações", "licitação", "contratos administrativos", "contrato administrativo"] },
      { topic: "Processo administrativo", keywords: ["processo administrativo"] },
    ],
  },
  {
    discipline: "Legislação Local",
    areas: [
      { topic: "Lei Orgânica de Rio Verde", keywords: ["lei orgânica de rio verde", "lei orgânica"] },
      { topic: "Regimento Interno da Câmara", keywords: ["regimento interno da câmara", "regimento interno"] },
      { topic: "Estatuto dos Servidores", keywords: ["estatuto dos servidores"] },
      { topic: "Plano de Cargos", keywords: ["plano de cargos", "pccr"] },
      { topic: "Estrutura Organizacional", keywords: ["estrutura organizacional"] },
      { topic: "Legislação municipal de Rio Verde", keywords: ["legislação municipal de rio verde", "rio verde"] },
    ],
  },
] as const;

const classificationBoostTopics = new Set([
  "excel", "word", "powerpoint", "windows", "correio eletrônico",
  "lei orgânica de rio verde", "regimento interno da câmara",
  "estatuto dos servidores", "legislação municipal de rio verde",
]);

export type RuleClassification = {
  discipline: string | null;
  topic: string | null;
  subtopic: string | null;
  confidence: "Alta" | "Média" | "Baixa";
  reviewRequired: boolean;
  matchedTerms: string[];
};

function normalizeRuleText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function displayTerm(value: string) {
  return value ? `${value.charAt(0).toLocaleUpperCase("pt-BR")}${value.slice(1)}` : value;
}

function includesRuleTerm(content: string, term: string) {
  const escaped = normalizeRuleText(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(content);
}

export function classifyQuestionText(content: string): RuleClassification {
  const normalized = normalizeRuleText(content);
  const ranked = classificationRules
    .map((rule) => {
      const areas = rule.areas.map((area) => {
        const matches = area.keywords.filter((keyword) => includesRuleTerm(normalized, keyword));
        const boosted = matches.filter((keyword) =>
          classificationBoostTopics.has(keyword),
        ).length;
        return { ...area, matches, score: matches.length * 10 + boosted * 5 };
      });
      const bestArea = [...areas].sort((left, right) => right.score - left.score)[0];
      const matchedTerms = areas.flatMap((area) => area.matches);
      return {
        discipline: rule.discipline,
        bestArea,
        matchedTerms,
        score: areas.reduce((total, area) => total + area.score, 0),
      };
    })
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score === 0 || !best.bestArea?.matches.length) {
    return {
      discipline: null,
      topic: null,
      subtopic: null,
      confidence: "Baixa",
      reviewRequired: true,
      matchedTerms: [],
    };
  }
  const tied = ranked[1]?.score === best.score;
  const boosted = best.matchedTerms.some((term) => classificationBoostTopics.has(term));
  const confidence: RuleClassification["confidence"] = tied
    ? "Baixa"
    : best.matchedTerms.length >= 2 || boosted
      ? "Alta"
      : "Média";
  const mostSpecificTerm = [...best.bestArea.matches].sort((left, right) => right.length - left.length)[0];
  const subtopic = normalizeRuleText(mostSpecificTerm) === normalizeRuleText(best.bestArea.topic)
    ? null
    : displayTerm(mostSpecificTerm);
  return {
    discipline: best.discipline,
    topic: best.bestArea.topic,
    subtopic,
    confidence,
    reviewRequired: confidence !== "Alta",
    matchedTerms: best.matchedTerms,
  };
}

export function parseImportText(input: string): ParsedImport {
  const normalizedText = cleanLines(input);
  const lines = normalizedText.split("\n");
  const structure = structuralLines(lines);
  const possibleStarts = structure.map((line, index) => {
    const match = questionMatch(line);
    return match ? { index, number: Number(match.number), match } : null;
  }).filter((value): value is { index:number; number:number; match:{number:string;tail:string} } => Boolean(value));
  const allStarts = possibleStarts.filter((start, position) => {
    if (questionPatterns[0].test(markerLine(lines[start.index]))) return true;
    const preceding = possibleStarts.slice(0,position).findLast((item)=>questionPatterns[0].test(structure[item.index]));
    if (preceding) {
      const explicitOptions = structure.findIndex((line,index)=>index>preceding.index && /^ALTERNATIVAS\s*:\s*$/i.test(line));
      const nextExplicit = possibleStarts.slice(position+1).find((item)=>questionPatterns[0].test(structure[item.index]));
      if (explicitOptions > start.index && explicitOptions < (nextExplicit?.index ?? Infinity)) return false;
    }
    // Keep legacy numbered questions, including mixed files. A numbered list
    // inside a comment is not a question unless it has its own alternatives.
    const end = possibleStarts[position + 1]?.index ?? lines.length;
    const ownOptions = structure.slice(start.index + 1, end).filter((line) => optionPattern.test(line) || bareTrueFalsePattern.test(line));
    return ownOptions.length >= 2 || (position === 0 && possibleStarts.length === 1);
  });
  const lastQuestionStart = allStarts.at(-1)?.index ?? -1;
  const answerHeadingIndex = structure.findIndex((line,index) => index > lastQuestionStart && isStandaloneAnswerHeading(line));
  const scanEnd = answerHeadingIndex >= 0 ? answerHeadingIndex : lines.length;
  const starts = allStarts.filter((start) => start.index < scanEnd);
  if (new Set(starts.map((start) => start.number)).size !== starts.length) throw new ImportFormatError("Há números de questão repetidos no documento. Use um número único por questão.");
  const answers = answerHeadingIndex >= 0 ? parseAnswerKey(lines.slice(answerHeadingIndex)) : new Map<number,string>();
  const baseTexts = detectBaseTexts(lines.slice(0,scanEnd), starts.map(({index,number})=>({index,number})));
  if (new Set(baseTexts.map((base) => base.key)).size !== baseTexts.length) throw new ImportFormatError("Há identificadores de texto-base repetidos. Use um identificador único por texto-base.");
  const baseHeaders = new Set(structure.map((line,index)=>isBaseBlock(line,index,starts[0]?.index ?? Infinity)?index:-1).filter((index)=>index>=0));
  const documentMetadata = readMetadata(structure.slice(0, Math.min(starts[0]?.index ?? 0, ...baseHeaders)).join("\n"));
  const labels: Record<string,string> = {
    DISCIPLINA:"discipline", ASSUNTO:"topic", SUBASSUNTO:"subtopic", BANCA:"board",
    ORGAO:"organization", CONCURSO:"contest", PROVA:"contest", CARGO:"role", ANO:"year",
    ORIGEM:"sourceType", DIFICULDADE:"difficulty", STATUS:"status", TEXTOBASE:"baseText",
    ORIGEMDOCOMENTARIO:"commentOrigin", STATUSDOCOMENTARIO:"commentReviewStatus",
  };
  const originNames: Record<string,string> = { oficial:"Oficial", "material externo":"Material externo", manual:"Manual", "gerada por ia":"Gerada por IA" };
  const statusNames: Record<string,string> = { ativa:"Ativa", anulada:"Anulada", desatualizada:"Desatualizada", "sem gabarito":"Sem gabarito", "em revisao":"Em revisão" };
  const commentOriginNames: Record<string,string> = {
    "material original":"Material original",
    chatgpt:"ChatGPT",
    manual:"Manual",
    "nao informada":"Não informada",
    "elaborado pelo professor":"Elaborado pelo professor",
  };
  const commentStatusNames: Record<string,string> = {
    "nao revisado":"Não revisado",
    revisado:"Revisado",
  };

  const candidates = starts.map((start,position): ParsedCandidate => {
    const nextStart = starts[position+1]?.index ?? scanEnd;
    const interveningBase = [...baseHeaders].find((index)=>index>start.index&&index<nextStart);
    const blockLines = lines.slice(start.index, interveningBase ?? nextStart);
    const blockStructure = structure.slice(start.index, interveningBase ?? nextStart);
    const metadataIndexes = new Set<number>();
    const values = new Map<string,string[]>();
    let literalContent = false;
    let inComment = false;
    for (let index = 1; index < blockLines.length; index++) {
      const line = blockStructure[index];
      if (/^(?:ENUNCIADO|ALTERNATIVAS|TEXTO\s*-?\s*BASE)\s*:\s*$/i.test(line)) literalContent = true;
      if (inlineAnswerPattern.test(line)) literalContent = false;
      if (commentMarkerPattern.test(line)) inComment = true;
      const match = line.match(/^([^:]+)\s*:\s*(.*)$/) ?? line.match(/^([\p{L}\s-]+)\s*[.-]\s*(.*)$/u);
      if (!match) continue;
      const rawLabel = match[1].normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[\s-]/g,"").toUpperCase();
      const key = labels[rawLabel];
      if (!key || ((literalContent || inComment) && !["commentOrigin", "commentReviewStatus"].includes(key))) continue;
      const value = match[2].trim();
      metadataIndexes.add(index);
      if (key === "year") importYear(value, `Questão ${start.number}`);
      values.set(key,[...(values.get(key)??[]),value]);
    }
    const metadata: Record<string,string|null> = {};
    const conflicts: Array<{field:string;values:string[]}> = [];
    for (const key of Object.values(labels)) {
      const unique = [...new Map((values.get(key)??[]).map((value)=>[normalizeComparableText(value),value])).values()];
      metadata[key] = unique.length===1 ? unique[0] : null;
      if (unique.length>1) conflicts.push({field:key,values:unique});
    }
    const commentIndex = blockStructure.findIndex((line,index)=>index>0&&commentMarkerPattern.test(line));
    const contentEnd = commentIndex>=0?commentIndex:blockLines.length;
    const hasExplicitAlternatives = blockStructure.slice(1,contentEnd).some((line)=>/^ALTERNATIVAS\s*[:.-]?\s*$/i.test(line));
    const legacyOptionStart = blockStructure.findIndex((line,index)=> index>0 && index<contentEnd &&
      /^\s*(?:\(A\)|A[).:-])\s+.+$/.test(markerLine(line)) &&
      blockStructure.slice(index+1,contentEnd).some((next)=>/^\s*(?:\(B\)|B[).:-])\s+.+$/.test(next)));
    const comment = commentIndex>=0 ? (()=>{
      const marker=markerLine(blockLines[commentIndex]).match(commentMarkerPattern);
      return [marker?.[2]?.trim()||"",...blockLines.slice(commentIndex+1).filter((_, index)=>!metadataIndexes.has(commentIndex + 1 + index))].join("\n").trim()||null;
    })() : null;
    const statementLines: string[] = start.match.tail?[start.match.tail]:[];
    const inlineBaseLines: string[] = [];
    const options: ParsedOption[] = [];
    let currentOption: ParsedOption|null=null;
    let inlineAnswer:string|null=null;
    let mode:"statement"|"base"|"options"="statement";
    for (const [offset, originalLine] of blockLines.slice(1,contentEnd).entries()) {
      const line=blockStructure[offset+1];
      const inlineMatch=line.match(inlineAnswerPattern);
      if(inlineMatch){const value=inlineMatch[1].toUpperCase();inlineAnswer=/ANULAD|NULA/.test(value)?"ANULADA":value;continue;}
      if(/^ENUNCIADO\s*[:.-]?\s*$/i.test(line)){mode="statement";currentOption=null;continue;}
      if(/^ALTERNATIVAS\s*[:.-]?\s*$/i.test(line)){mode="options";currentOption=null;continue;}
      if(/^TEXTO\s*-?\s*BASE\s*:\s*$/i.test(line)){mode="base";currentOption=null;continue;}
      if(metadataIndexes.has(offset+1)||answerHeadingPattern.test(line)) continue;
      const optionMatch=line.match(optionPattern);
      const trueFalse=line.match(bareTrueFalsePattern);
      const recognizedOption = optionMatch && (mode==="options" || (!hasExplicitAlternatives && legacyOptionStart>=0 && offset+1>=legacyOptionStart &&
        /^[A-Z]$/.test(optionMatch[1]||optionMatch[2]) && (optionMatch[1]||optionMatch[2]).toUpperCase()===String.fromCharCode(65+options.length)));
      if(recognizedOption||(trueFalse && (mode==="options" || !hasExplicitAlternatives))){
        const label=optionMatch?(optionMatch[1]||optionMatch[2]).toUpperCase():String.fromCharCode(65+options.length);
        const content=optionMatch?(optionMatch[3]?.trim()??""):trueFalse![1][0].toUpperCase()+trueFalse![1].slice(1).toLowerCase();
        currentOption={label,content,position:options.length};options.push(currentOption);mode="options";continue;
      }
      if(currentOption&&mode==="options") currentOption.content += `\n${originalLine}`;
      else if(mode==="base") inlineBaseLines.push(originalLine);
      else statementLines.push(originalLine);
    }
    let baseText=baseTexts.find((base)=>base.questionNumbers.includes(start.number));
    const reference=metadata.baseText ? `text-base-${metadata.baseText.match(/\d{1,6}/)?.[0]||""}` : null;
    if(reference) baseText=baseTexts.find((base)=>base.key===reference);
    if(inlineBaseLines.length){
      const key=`inline-base-${start.number}`;
      const created={key,title:`Texto-base ${start.number}`,content:inlineBaseLines.join("\n").trim(),questionRange:null,questionNumbers:[start.number]};
      baseTexts.push(created);baseText=created;
    }
    const statement=statementLines.join("\n").trim();
    for(const option of options) option.content=option.content.trim();
    const answerKey=inlineAnswer==="ANULADA" || answers.get(start.number)==="ANULADA" || normalizeComparableText(metadata.status || "")==="anulada"
      ? "ANULADA" : inlineAnswer??answers.get(start.number)??null;
    if(answerKey) answers.set(start.number,answerKey);
    const warnings:string[]=[];let confidence=100;
    if(reference&&!baseText){warnings.push("Texto-base explícito não encontrado — revisão necessária.");confidence-=25;}
    if(!statement){warnings.push("Enunciado não identificado.");confidence-=45;}
    if(options.length<2){warnings.push(`Apenas ${options.length} alternativa(s) detectada(s).`);confidence-=35;}
    if(!answerKey){warnings.push("Gabarito não identificado.");confidence-=15;}
    if(new Set(options.map((option)=>option.label)).size!==options.length) throw new ImportFormatError(`Questão ${start.number}: há rótulos de alternativas repetidos. Use letras únicas de A a Z.`);
    if(answerKey && answerKey !== "ANULADA" && !options.some((option)=>option.label === answerKey)) {warnings.push("O gabarito não corresponde a uma alternativa — revisão necessária.");confidence-=25;}
    if(conflicts.length){warnings.push("CONFLITO DE METADADOS — REVISÃO NECESSÁRIA");confidence-=25;}
    const sourceType=metadata.sourceType ? originNames[normalizeComparableText(metadata.sourceType)] ?? metadata.sourceType : null;
    const explicitStatus=metadata.status ? statusNames[normalizeComparableText(metadata.status)] ?? metadata.status : null;
    const commentOrigin=metadata.commentOrigin ? commentOriginNames[normalizeComparableText(metadata.commentOrigin)] ?? metadata.commentOrigin : "Não informada";
    const commentReviewStatus=metadata.commentReviewStatus ? commentStatusNames[normalizeComparableText(metadata.commentReviewStatus)] ?? metadata.commentReviewStatus : "Não revisado";
    if(metadata.sourceType&&!originNames[normalizeComparableText(metadata.sourceType)]){warnings.push("Origem desconhecida — revisão necessária.");confidence-=10;}
    if(metadata.status&&!statusNames[normalizeComparableText(metadata.status)]){warnings.push("Status desconhecido — revisão necessária.");confidence-=10;}
    if(metadata.commentOrigin&&!commentOriginNames[normalizeComparableText(metadata.commentOrigin)]){warnings.push("Origem do comentário desconhecida — revisão necessária.");confidence-=10;}
    if(metadata.commentReviewStatus&&!commentStatusNames[normalizeComparableText(metadata.commentReviewStatus)]){warnings.push("Status do comentário desconhecido — revisão necessária.");confidence-=10;}
    const classification=classifyQuestionText(`${baseText?.content||""}\n${statement}\n${options.map((option)=>option.content).join("\n")}`);
    const explicitDiscipline=metadata.discipline;
    const explicitTopic=metadata.topic;
    const explicitSubtopic=metadata.subtopic;
    const hasExplicit=Boolean(explicitDiscipline||explicitTopic||explicitSubtopic);
    return {
      detectedNumber:String(start.number),rawText:blockLines.join("\n").trim(),statement,options,answerKey,comment,
      commentOrigin,commentReviewStatus,baseTextKey:baseText?.key??null,
      board:metadata.board??documentMetadata.board,organization:metadata.organization??documentMetadata.organization,
      contest:metadata.contest??documentMetadata.contest,role:metadata.role??documentMetadata.role,
      year:values.has("year") ? importYear(metadata.year, `Questão ${start.number}`) : documentMetadata.year,
      explicitDiscipline,explicitTopic,explicitSubtopic,sourceType,difficulty:metadata.difficulty,
      status:answerKey==="ANULADA"?"Anulada":explicitStatus,metadata,conflicts,
      suggestedDiscipline:hasExplicit?explicitDiscipline:classification.discipline,
      suggestedTopic:hasExplicit?explicitTopic:classification.topic,
      suggestedSubtopic:hasExplicit?explicitSubtopic:classification.subtopic,
      classificationMethod:hasExplicit?"Metadado explícito":"Automática",
      classificationConfidence:hasExplicit?"Alta":classification.confidence,
      classificationReviewRequired:conflicts.length>0||(!hasExplicit&&classification.reviewRequired),
      confidence:Math.max(0,confidence),warnings,
    };
  });

  const warnings: string[] = [];
  if (!candidates.length) warnings.push("Nenhuma questão foi detectada no texto.");
  if (!answers.size) warnings.push("Nenhum gabarito foi encontrado no documento.");

  return {
    normalizedText,
    candidates,
    baseTexts,
    answerKeyCount: answers.size,
    warnings,
  };
}

export function parseStandaloneAnswerKey(input: string) {
  const normalized = cleanLines(input);
  const lines = normalized.split("\n");
  const withHeading = lines.some((line) => answerHeadingPattern.test(markerLine(line)))
    ? lines
    : ["GABARITO", ...lines];
  return parseAnswerKey(withHeading);
}

export function normalizeComparableText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
