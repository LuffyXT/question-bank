import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { HistoryTable } from "@/components/history/history-table";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.history };
}

export default function HistoryPage() {
  return <HistoryTable />;
}
