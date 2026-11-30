import type { Metadata } from "next";
import { ClassificationReview } from "@/components/classification-review";

export const metadata: Metadata = { title: "Revisar classificação" };

export default function ClassificationReviewPage() {
  return <ClassificationReview />;
}
