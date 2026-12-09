import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { QuestionImporter } from "@/components/import/question-importer";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.import };
}

export default function ImportQuestionsPage() {
  return <QuestionImporter />;
}
