import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { SimulationBuilder } from "@/components/mock-exams/simulation-builder";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.mockExams };
}

export default function SimulationsPage() {
  return <SimulationBuilder />;
}
