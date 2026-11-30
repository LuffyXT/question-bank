import type { Metadata } from "next";
import { StatisticsDashboard } from "@/components/statistics-dashboard";

export const metadata: Metadata = { title: "Estatísticas" };

export default function StatisticsPage() {
  return <StatisticsDashboard />;
}
