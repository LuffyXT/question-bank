import type { Metadata } from "next";
import { RecommendedReview } from "@/components/recommended-review";

export const metadata: Metadata = { title: "Revisão recomendada" };

export default function RecommendedReviewPage() {
  return <RecommendedReview />;
}
