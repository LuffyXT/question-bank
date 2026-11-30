export type AttemptClassification = {
  result: "ACERTO" | "ERRO" | "ACERTO COM DÚVIDA" | "ACERTO POR CHUTE" | "BRANCO" | "SEM GABARITO";
  isCorrect: number | null;
};

export function classifyAttempt(
  selectedOption: string | null,
  answerKey: string | null | undefined,
  confidence: string,
): AttemptClassification {
  if (!answerKey || answerKey.toUpperCase() === "ANULADA") {
    return { result: "SEM GABARITO", isCorrect: null };
  }
  if (!selectedOption) return { result: "BRANCO", isCorrect: 0 };
  if (selectedOption !== answerKey.toUpperCase()) return { result: "ERRO", isCorrect: 0 };
  if (confidence === "Dúvida") return { result: "ACERTO COM DÚVIDA", isCorrect: 1 };
  if (confidence === "Chute") return { result: "ACERTO POR CHUTE", isCorrect: 1 };
  return { result: "ACERTO", isCorrect: 1 };
}
