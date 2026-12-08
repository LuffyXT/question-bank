import type { ManagedEntity, MetaCatalog, Question } from "../../lib/types";
const entity = (id: number, kind: string, name: string, parentId?: number): ManagedEntity => ({ id, kind, name, normalizedName: name, active: true, sortOrder: 0, relatedCount: 1, parentId });
export const solverCatalog: MetaCatalog = {
  disciplines: [{ id: 1, name: "Língua Portuguesa", slug: "portugues" }, { id: 2, name: "Direito Constitucional", slug: "constitucional" }],
  topics: [{ id: 11, disciplineId: 1, name: "Concordância verbal" }, { id: 12, disciplineId: 1, name: "Regência" }, { id: 21, disciplineId: 2, name: "Direitos fundamentais" }],
  subtopics: [entity(111, "subtopic", "Sujeito composto", 11), entity(121, "subtopic", "Verbos transitivos", 12), entity(211, "subtopic", "Garantias individuais", 21)],
  boards: [entity(3,"board","Banca de referência"), entity(4,"board","Banca municipal")],
  organizations: [entity(5,"organization","Prefeitura Municipal"), entity(6,"organization","Ministério Público")],
  contests: [entity(7,"contest","Concurso de referência"), entity(8,"contest","Seleção regional")],
  years: [2026, 2023], roles: [], difficulties: [],
};
export const literalBase = "  Texto-base de demonstração — linha inicial.\n\nOutra linha com  espaços.\n<b>HTML literal</b> e **Markdown literal**.\nFim do texto-base.";
export const literalStatement = "Assinale a alternativa em que a concordância está correta.\n\n  Preserve a organização do enunciado. & <b>literal</b>";
export const literalComment = "Comentário local para conferência.\n\n  A alternativa B respeita a concordância.\n<script>conteúdo literal</script> **sem conversão**.";
export const solverQuestion: Question = {
  id: 401, statement: literalStatement, baseTextId: 91, baseTextTitle: "Texto para as questões 1 e 2", baseTextContent: literalBase,
  disciplineId: 1, disciplineName: "Língua Portuguesa", topicId: 11, topicName: "Concordância verbal", subtopicId: 111, subtopic: "Sujeito composto",
  classificationMethod: "Manual", classificationConfidence: "Alta", classificationReviewRequired: false,
  answerKey: "B", comment: literalComment, commentOrigin: "Oficial", commentReviewStatus: "Revisado", difficulty: "Média",
  board: "Banca de referência", organization: "Prefeitura Municipal", contest: "Concurso de referência", role: "Técnico administrativo", year: 2026, originalNumber: "12", sourceType: "Oficial", status: "Ativa", createdAt: "2026-10-16T10:00:00Z",
  options: [ { label: "A", content: "Fazem dois anos que o edital foi publicado.", position: 0 }, { label: "B", content: "Faz dois anos que o edital foi publicado.", position: 1 }, { label: "C", content: "Houveram dúvidas sobre o prazo.", position: 2 } ],
  images: [{ id: 901, originalName: "figura-questao.png", mimeType: "image/png", sizeBytes: 100, sortOrder: 0, altText: "Figura local da questão: distribuição de dados" }],
  baseTextImages: [{ id: 902, originalName: "figura-base.png", mimeType: "image/png", sizeBytes: 100, sortOrder: 0, altText: "Figura local do texto-base" }],
};
export const longSolverQuestion: Question = { ...solverQuestion,
  statement: ("Considere os princípios da Administração Pública e a preservação dos direitos dos administrados. ").repeat(12) + literalStatement,
  baseTextContent: literalBase.repeat(10),
  disciplineName: "Direito Administrativo e Constitucional aplicado à Administração Pública Municipal",
  topicName: "Controle jurisdicional, responsabilidade civil e garantias constitucionais dos administrados",
  board: "Comissão Municipal de Organização e Acompanhamento do Concurso Público", role: "Analista de políticas públicas e gestão administrativa",
  contest: "Concurso para provimento de cargos efetivos da Administração Pública Municipal",
  options: Array.from({length: 8}, (_, i) => ({ label: String.fromCharCode(65+i), content: i===1 ? ("Alternativa com várias linhas e fundamentação para leitura cuidadosa.\n  Conteúdo literal. ").repeat(6) : i===6 ? "Certo" : `Alternativa ${i+1}.`, position: i })),
};
/** Catálogo com cargos e dificuldades, para os filtros do Banco e do Resolver. */
export const rolesCatalog: MetaCatalog = {
  ...solverCatalog,
  roles: [entity(9, "role", "Técnico administrativo"), entity(14, "role", "Analista Judiciário")],
  difficulties: [entity(10, "difficulty", "Média"), entity(13, "difficulty", "Difícil")],
};
