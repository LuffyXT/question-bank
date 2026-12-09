import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { QuestionBank } from "@/components/bank/question-bank";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.bank };
}

export default function QuestionBankPage() {
  return <QuestionBank />;
}
