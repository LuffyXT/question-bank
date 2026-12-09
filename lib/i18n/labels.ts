import type { Messages } from "@/lib/i18n/messages";

type EnumGroup = keyof Messages["enums"];

/**
 * Displayed label of a canonical value (status, confidence, result...). The value stored in D1
 * and sent to the API never changes; an unknown value is shown as it came.
 */
export function enumLabel(t: Messages, group: EnumGroup, value: string | null | undefined): string {
  if (!value) return "";
  const labels = t.enums[group] as Record<string, string>;
  return Object.hasOwn(labels, value) ? labels[value] : value;
}

/** Topic name from the server: the "no topic" and "all topics" markers are translated; user names are not. */
export function topicLabel(t: Messages, name: string | null | undefined): string {
  if (!name) return "";
  if (name === "Assunto não informado") return t.catalog.unknownTopic;
  return name === "Todos os assuntos" ? t.catalog.allTopics : name;
}

/** Displayed difficulty: the stored default "Média" is translated; names the user created are not. */
export function difficultyLabel(t: Messages, value: string | null | undefined): string {
  if (!value) return "";
  return value === "Média" ? t.enums.level["Média"] : value;
}
