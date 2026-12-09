"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useWebMcpTools } from "@/hooks/use-webmcp-tools";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { useI18n } from "@/components/providers/i18n-provider";
import { DemoModeContext } from "@/components/demo/demo-mode-context";
import { DemoResetButton, DemoRuntime } from "@/components/demo/demo-runtime";
import { isNavigationActive, navigationContext, navigationFor, pageTitleFor } from "@/components/shell/app-navigation";

/** `demoMode` comes from the verified session (SSR, app/layout.tsx), never from the client. */
export function AppShell({ children, demoMode = false }: { children: React.ReactNode; demoMode?: boolean }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const context = navigationContext(pathname, t);
  const navigationGroups = navigationFor(t);
  useWebMcpTools();
  // When the locale changes without a reload, the browser tab follows (SSR already uses the cookie's locale).
  useEffect(() => {
    const title = pageTitleFor(pathname, t);
    document.title = title ? `${title} · ${t.app.name}` : t.app.name;
  }, [pathname, t]);

  return (
    <SidebarProvider className="app-shell">
      <a href="#conteudo" className="skip-link">{t.shell.skipToContent}</a>
      <Sidebar collapsible="icon" className="shell-sidebar">
        <SidebarHeader className="shell-sidebar-header">
          <a href="/" className="shell-brand control-focus" aria-label={t.app.home} title={t.app.home}>
            <span className="shell-brand-mark" aria-hidden="true">bq</span>
            <span className="shell-brand-name">{t.app.name}</span>
          </a>
        </SidebarHeader>
        <SidebarContent className="shell-navigation">
          <nav aria-label={t.nav.main}>
          {navigationGroups.map((group, index) => <SidebarGroup key={group.key} className="shell-nav-group" role="group" aria-labelledby={`navigation-group-${index}`}>
            <SidebarGroupLabel id={`navigation-group-${index}`}>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = isNavigationActive(item.href, pathname);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={{ children: item.label, className: "shell-nav-tooltip" }}>
                        <a href={item.href} aria-label={item.label} title={item.label} aria-current={active ? "page" : undefined}>
                          <item.icon aria-hidden="true" />
                          <span className="shell-nav-label">{item.label}</span>
                        </a>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>)}
          </nav>
        </SidebarContent>
        <SidebarFooter className="shell-sidebar-footer">
          <ThemeToggle />
          <LanguageToggle />
          {/* Plain form POST: the Site Worker clears the session and redirects to the login page. */}
          <form method="post" action="/auth/logout">
            <Button
              type="submit"
              variant="ghost"
              className="shell-logout w-full justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              aria-label={t.shell.signOutLabel}
              title={t.shell.signOutLabel}
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span className="shell-logout-label">{t.shell.signOut}</span>
            </Button>
          </form>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0 max-w-full">
        <header className="shell-topbar">
          <SidebarTrigger />
          <div className="shell-context">
            <span>{context.section}</span>
            {context.detail ? <span className="shell-context-detail">{context.detail}</span> : null}
          </div>
        </header>
        {demoMode ? (
          <div className="shell-demo-banner" role="status" data-demo-banner>
            {/* Answers /api/* from this browser's IndexedDB; rendered only for demo sessions. */}
            <DemoRuntime />
            <p>{t.shell.demoBanner}</p>
            <div className="shell-demo-actions">
              <DemoResetButton />
              {/* Same logout as "Sign out": clears the demo session and returns to the sign-in page. */}
              <form method="post" action="/auth/logout">
                <Button type="submit" size="sm" variant="outline" aria-label={t.shell.exitDemoLabel}>{t.shell.exitDemo}</Button>
              </form>
            </div>
          </div>
        ) : null}
        <div id="conteudo" tabIndex={-1} className="shell-content outline-none">
          <div className="mx-auto w-full min-w-0 max-w-[1280px] px-3 py-5 sm:px-4 sm:py-6 md:px-8 md:py-8">
            <DemoModeContext.Provider value={demoMode}>{children}</DemoModeContext.Provider>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
