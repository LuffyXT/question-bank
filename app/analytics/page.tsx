import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { StatisticsDashboard } from "@/components/analytics/statistics-dashboard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.analytics };
}

export default function StatisticsPage() {
  return <StatisticsDashboard />;
}
