import type { Metadata } from "next";
import { SimulationRunner } from "@/components/simulation-runner";

export const metadata: Metadata = { title: "Executar simulado" };

export default async function SimulationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SimulationRunner simulationId={Number(id)} />;
}
