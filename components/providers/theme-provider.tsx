"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

/**
 * next-themes keeps the choice in localStorage, which the server-rendered login page
 * (site/auth.ts) cannot read. Mirror it in a "theme" cookie so /auth/login opens in the
 * same theme; without the cookie the login falls back to prefers-color-scheme.
 */
function ThemeCookieSync() {
  const { theme } = useTheme();
  React.useEffect(() => {
    if (theme !== "light" && theme !== "dark") return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }, [theme]);
  return null;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <ThemeCookieSync />
      {children}
    </NextThemesProvider>
  );
}
