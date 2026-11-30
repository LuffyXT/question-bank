/** Keep the answer attached to its content when the remaining labels move. */
export function removeQuestionOption<T extends { label: string; position: number }>(
  options: T[], index: number, answerKey: string | null,
) {
  const remaining = options.filter((_, position) => position !== index);
  const answerPosition = remaining.findIndex((option) => option.label === answerKey);
  return {
    options: remaining.map((option, position) => ({ ...option, label: String.fromCharCode(65 + position), position })),
    answerKey: answerKey === "ANULADA" ? answerKey : answerPosition < 0 ? null : String.fromCharCode(65 + answerPosition),
  };
}
