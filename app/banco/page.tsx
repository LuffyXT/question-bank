import type { Metadata } from "next";
import { QuestionBank } from "@/components/question-bank";

export const metadata: Metadata = { title: "Banco de questões" };

export default function QuestionBankPage() {
  return <QuestionBank />;
}
