import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { Suspense } from "react";
import { QuestionSolver } from "@/components/practice/question-solver";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.practice };
}

export default async function SolvePage() {
  const t = messagesFor(await serverLocale());
  return (
    <Suspense fallback={<p className="solver-loading" role="status">{t.app.preparingPractice}</p>}>
      <QuestionSolver />
    </Suspense>
  );
}
