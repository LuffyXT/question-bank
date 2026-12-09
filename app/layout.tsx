import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { I18nProvider } from "@/components/providers/i18n-provider";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { messagesFor } from "@/lib/i18n/messages";
import { serverLocale } from "@/lib/i18n/server-locale";
import { isDemoSession } from "@/lib/server/session-user";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Locale from the cookie (or English): SSR already renders in the right language, with no flash of another one.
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
  // Role header set by the Site gate from the verified session cookie.
  const demoMode = await isDemoSession();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="antialiased">
        <I18nProvider initialLocale={locale}>
          <ThemeProvider>
            <AppShell demoMode={demoMode}>{children}</AppShell>
            <Toaster position="top-right" richColors />
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
