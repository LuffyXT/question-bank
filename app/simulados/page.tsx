import type { Metadata } from "next";
import { SimulationBuilder } from "@/components/simulation-builder";

export const metadata: Metadata = { title: "Simulados" };

export default function SimulationsPage() {
  return <SimulationBuilder />;
}
