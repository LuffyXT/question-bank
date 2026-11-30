import type { Metadata } from "next";
import { Suspense } from "react";
import { QuestionSolver } from "@/components/question-solver";

export const metadata: Metadata = { title: "Resolver questões" };

export default function SolvePage() {
  return (
    <Suspense fallback={<p className="solver-loading" role="status">Preparando o Resolver…</p>}>
      <QuestionSolver />
    </Suspense>
  );
}
