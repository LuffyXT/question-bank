import type { Messages } from "@/lib/i18n/messages";

type EnumGroup = keyof Messages["enums"];

/**
 * Rótulo exibido de um valor canônico (status, certeza, resultado...). O valor gravado no D1
 * e enviado à API nunca muda; um valor desconhecido aparece como veio.
 */
export function enumLabel(t: Messages, group: EnumGroup, value: string | null | undefined): string {
  if (!value) return "";
  const labels = t.enums[group] as Record<string, string>;
  return Object.hasOwn(labels, value) ? labels[value] : value;
}

/** Nome de assunto vindo do servidor: os marcadores "sem assunto" e "todos os assuntos" são traduzidos; nomes do usuário não. */
export function topicLabel(t: Messages, name: string | null | undefined): string {
  if (!name) return "";
  if (name === "Assunto não informado") return t.catalog.unknownTopic;
  return name === "Todos os assuntos" ? t.catalog.allTopics : name;
}

/** Dificuldade exibida: o padrão gravado "Média" é traduzido; nomes cadastrados pelo usuário não. */
export function difficultyLabel(t: Messages, value: string | null | undefined): string {
  if (!value) return "";
  return value === "Média" ? t.enums.level["Média"] : value;
}
