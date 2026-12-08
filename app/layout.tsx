import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { I18nProvider } from "@/components/i18n-provider";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Idioma do cookie (ou inglês): o SSR já sai no idioma certo, sem "flash" de outro idioma.
export async function generateMetadata(): Promise<Metadata> {
  const t = messagesFor(await serverLocale());
  return {
    title: {
      default: t.app.name,
      template: `%s · ${t.app.name}`,
    },
    description: t.app.description,
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await serverLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="antialiased">
        <I18nProvider initialLocale={locale}>
          <ThemeProvider>
            <AppShell>{children}</AppShell>
            <Toaster position="top-right" richColors />
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
