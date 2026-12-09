import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { ErrorNotebook } from "@/components/notebook/error-notebook";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.notebook };
}

export default function ErrorNotebookPage() {
  return <ErrorNotebook />;
}
