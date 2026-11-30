export function questionMetadataError(body: Record<string, unknown>) {
  for (const [field, values, label] of [
    ["sourceType", ["Oficial", "Material externo", "Manual", "Gerada por IA"], "Origem da questão"],
    ["status", ["Ativa", "Anulada", "Desatualizada", "Sem gabarito", "Em revisão"], "Status da questão"],
    ["commentOrigin", ["Material original", "Elaborado pelo professor", "ChatGPT", "Manual", "Não informada"], "Origem do comentário"],
    ["commentReviewStatus", ["Revisado", "Não revisado"], "Status do comentário"],
  ] as const) {
    const value = body[field];
    if (value != null && value !== "" && (typeof value !== "string" || !values.some((allowed)=>allowed === value.trim()))) return `${label} inválido(a).`;
  }
  return null;
}

export function questionOptionsError(raw: unknown) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 26) return "Informe de 2 a 26 alternativas (A a Z).";
  const labels = new Set<string>();
  for (const option of raw) {
    if (!option || typeof option.label !== "string" || !/^[A-Z]$/i.test(option.label.trim()) || typeof option.content !== "string" || !option.content.trim()) return "Cada alternativa deve ter uma letra de A a Z e conteúdo não vazio.";
    const label = option.label.trim().toUpperCase();
    if (labels.has(label)) return "As alternativas devem ter rótulos diferentes.";
    labels.add(label);
  }
  return null;
}
