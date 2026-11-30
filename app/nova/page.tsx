import type { Metadata } from "next";
import { QuestionForm } from "@/components/question-form";

export const metadata: Metadata = { title: "Nova questão" };

export default function NewQuestionPage() {
  return <QuestionForm />;
}
