"use client";

import { Search, X } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";

/**
 * Compact local search field (selects and filters): icon, clear button and Esc to clear.
 * Esc is consumed only when there is text, so it does not close dialogs or menus needlessly.
 */
export function FilterSearchInput({ id, label, value, onChange, placeholder, className = "" }: {
  id?: string; label: string; value: string; onChange: (value: string) => void; placeholder?: string; className?: string;
}) {
  const { t } = useI18n();
  return <div className={`relative min-w-0 ${className}`} data-filter-search="">
    <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input id={id} type="search" aria-label={t.search.label(label)} value={value} placeholder={placeholder ?? t.search.label(label)} autoComplete="off" spellCheck={false}
      className="h-9 w-full pr-9 pl-8 text-sm [&::-webkit-search-cancel-button]:hidden"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Escape" && value) { event.preventDefault(); event.stopPropagation(); onChange(""); } }} />
    {value ? <button type="button" aria-label={t.search.clear(label)} onClick={() => onChange("")}
      className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <X aria-hidden="true" className="size-4" />
    </button> : null}
  </div>;
}

/**
 * For onEscapeKeyDown of Radix dialogs: the dialog hears Esc before the field, so while the search
 * has text, Esc only clears it and the dialog stays open.
 */
export function keepEscapeForSearch(event: KeyboardEvent) {
  const target = event.target as HTMLInputElement | null;
  if (target?.tagName === "INPUT" && target.type === "search" && target.value) event.preventDefault();
}
