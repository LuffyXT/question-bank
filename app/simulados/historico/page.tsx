import type { Metadata } from "next";
import { SimulationHistory } from "@/components/simulation-history";

export const metadata: Metadata = { title: "Histórico de simulados" };

export default function SimulationHistoryPage() {
  return <SimulationHistory />;
}
