import type { Metadata } from "next";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { SettingsPanel } from "@/components/settings/settings-panel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: messagesFor(await serverLocale()).titles.settings };
}

export default function SettingsPage() {
  return <SettingsPanel />;
}
