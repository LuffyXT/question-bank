import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { SimulationHistory } from "@/components/mock-exams/simulation-history";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.mockExamHistory };
}

export default function SimulationHistoryPage() {
  return <SimulationHistory />;
}
