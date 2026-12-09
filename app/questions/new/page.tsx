import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { QuestionForm } from "@/components/questions/question-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.newQuestion };
}

export default function NewQuestionPage() {
  return <QuestionForm />;
}
