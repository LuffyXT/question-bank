import {
  BarChart3, BrainCircuit, BookCheck, ClipboardList, FileUp, Gauge,
  History, LibraryBig, ListChecks, Tags, PlusCircle, Settings,
} from "lucide-react";

// Presentation-only inventory. Keep native destinations stable.
export const navigationGroups = [
  { label: "Estudar", items: [
    { href: "/", label: "Dashboard", icon: Gauge },
    { href: "/resolver", label: "Resolver questões", icon: BookCheck },
    { href: "/simulados", label: "Simulados", icon: ClipboardList },
    { href: "/caderno", label: "Caderno de erros", icon: ListChecks },
    { href: "/revisao", label: "Revisão recomendada", icon: BrainCircuit },
  ]},
  { label: "Acervo", items: [
    { href: "/banco", label: "Banco de questões", icon: LibraryBig },
    { href: "/importar", label: "Importar questões", icon: FileUp },
    { href: "/nova", label: "Nova questão", icon: PlusCircle },
    { href: "/classificar", label: "Revisar classificação", icon: Tags },
  ]},
  { label: "Acompanhar", items: [
    { href: "/historico", label: "Histórico", icon: History },
    { href: "/estatisticas", label: "Estatísticas", icon: BarChart3 },
    { href: "/configuracoes", label: "Configurações", icon: Settings },
  ]},
] as const;

export function isNavigationActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/banco" && /^\/questoes\/[^/]+\/editar\/?$/.test(pathname)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function navigationContext(pathname: string) {
  const group = navigationGroups.find((group) => group.items.some((item) => isNavigationActive(item.href, pathname)));
  let detail: string | undefined;
  if (/^\/questoes\/[^/]+\/editar\/?$/.test(pathname)) detail = "Editar questão";
  else if (pathname === "/simulados/historico") detail = "Histórico de simulados";
  else if (/^\/simulados\/[^/]+\/?$/.test(pathname)) detail = "Simulados";
  return { section: group?.label ?? "Banco de Questões", detail };
}
