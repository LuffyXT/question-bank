"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import { usePathname } from "next/navigation";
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
import { ThemeToggle } from "@/components/theme-toggle";
import { isNavigationActive, navigationContext, navigationGroups } from "@/components/app-navigation";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const context = navigationContext(pathname);
  useWebMcpTools();

  return (
    <SidebarProvider className="app-shell">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <Sidebar collapsible="icon" className="shell-sidebar">
        <SidebarHeader className="shell-sidebar-header">
          <a href="/" className="shell-brand control-focus" aria-label="Banco de Questões — início" title="Banco de Questões — início">
            <span className="shell-brand-mark" aria-hidden="true">bq</span>
            <span className="shell-brand-name">Banco de<br />Questões</span>
          </a>
        </SidebarHeader>
        <SidebarContent className="shell-navigation">
          <nav aria-label="Navegação principal">
          {navigationGroups.map((group, index) => <SidebarGroup key={group.label} className="shell-nav-group" role="group" aria-labelledby={`navigation-group-${index}`}>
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
        <div id="conteudo" tabIndex={-1} className="shell-content outline-none">
          <div className="mx-auto w-full min-w-0 max-w-[1280px] px-3 py-5 sm:px-4 sm:py-6 md:px-8 md:py-8">
            {children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
