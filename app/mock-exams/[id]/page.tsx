import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { SimulationRunner } from "@/components/mock-exams/simulation-runner";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.mockExam };
}

export default async function SimulationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SimulationRunner simulationId={Number(id)} />;
}
