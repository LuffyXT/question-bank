import type { Metadata } from "next";
import { HistoryTable } from "@/components/history-table";

export const metadata: Metadata = { title: "Histórico" };

export default function HistoryPage() {
  return <HistoryTable />;
}
