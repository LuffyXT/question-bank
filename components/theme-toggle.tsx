"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const isDark = theme === "dark";

  function toggleTheme() {
    const nextDark = !isDark;
    const nextTheme = nextDark ? "dark" : "light";
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(nextTheme);
    setTheme(nextTheme);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      className="shell-theme-toggle w-full justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      onClick={toggleTheme}
      aria-label={mounted ? (isDark ? "Usar tema claro" : "Usar tema escuro") : "Alterar tema"}
      title={mounted ? (isDark ? "Usar tema claro" : "Usar tema escuro") : "Alterar tema"}
    >
      {mounted && isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      <span className="shell-theme-label">
        {mounted && isDark ? "Tema claro" : "Tema escuro"}
      </span>
    </Button>
  );
}
