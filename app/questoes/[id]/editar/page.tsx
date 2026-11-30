import type { Metadata } from "next";
import { QuestionForm } from "@/components/question-form";

export const metadata: Metadata = { title: "Editar questão" };

export default async function EditQuestionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <QuestionForm editId={Number(id)} />;
}
