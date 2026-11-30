import type { Metadata } from "next";
import { QuestionImporter } from "@/components/question-importer";

export const metadata: Metadata = { title: "Importar questões" };

export default function ImportQuestionsPage() {
  return <QuestionImporter />;
}
