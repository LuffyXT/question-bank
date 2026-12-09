import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { RecommendedReview } from "@/components/review/recommended-review";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.review };
}

export default function RecommendedReviewPage() {
  return <RecommendedReview />;
}
