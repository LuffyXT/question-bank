import type { Metadata } from "next";
import { ErrorNotebook } from "@/components/error-notebook";

export const metadata: Metadata = { title: "Caderno de erros" };

export default function ErrorNotebookPage() {
  return <ErrorNotebook />;
}
