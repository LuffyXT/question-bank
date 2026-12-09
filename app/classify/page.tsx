import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { ClassificationReview } from "@/components/classify/classification-review";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.classify };
}

export default function ClassificationReviewPage() {
  return <ClassificationReview />;
}
