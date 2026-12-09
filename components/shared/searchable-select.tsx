"use client";

import { useId, useMemo, useState, type ComponentProps } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { FilterSearchInput } from "@/components/shared/filter-search-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { filterBySearch, type SearchField } from "@/lib/settings-search";

export type SearchableOption = { id: number | string; name: string };

type Props<T extends SearchableOption> = {
  /** id of the Select trigger (target of <Label htmlFor>). */
  id?: string;
  /** Lowercase field name used in the search and messages ("exam board", "discipline"). */
  label: string;
  value: string;
  items: readonly T[];
  onChange: (value: string) => void;
  /** Label of the option that clears the field (optional fields). Without it the field cannot be cleared. */
  noneLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Fields searched; defaults to the name. */
  fields?: (item: T) => SearchField[];
  /** Text shown for each item; defaults to the name. */
  itemLabel?: (item: T) => string;
  searchId?: string;
  searchPlaceholder?: string;
  triggerProps?: Omit<ComponentProps<typeof SelectTrigger>, "id" | "children">;
  /** Menu attributes (e.g. data-question-form-select), kept for styles and tests. */
  contentProps?: Record<string, string>;
};

/**
 * Select with a local search (ignores accents and case through filterBySearch): a search field
 * filters the options of the project's Select, which keeps its keyboard behaviour and look.
 * The selected item always stays in the list, even when it does not match.
 */
export function SearchableSelect<T extends SearchableOption>({ id, label, value, items, onChange, noneLabel, placeholder, disabled, fields, itemLabel, searchId, searchPlaceholder, triggerProps, contentProps }: Props<T>) {
  const [query, setQuery] = useState("");
  const generated = useId();
  const { visible, matches } = useMemo(() => {
    const found = filterBySearch(items, query, fields ?? ((item) => [item.name]));
    const current = items.find((item) => String(item.id) === value);
    return { visible: current && !found.includes(current) ? [current, ...found] : found, matches: found.length };
  }, [items, query, fields, value]);
  const text = itemLabel ?? ((item: T) => item.name);
  const { t } = useI18n();
  return <div className="flex min-w-0 flex-col gap-1.5" data-searchable-select="">
    {items.length ? <FilterSearchInput id={searchId ?? `${id ?? generated}-search`} label={label} value={query} onChange={setQuery} placeholder={searchPlaceholder ?? t.search.label(label)} /> : null}
    {query.trim() ? <p role="status" className="text-xs text-muted-foreground">{matches ? t.search.matches(matches, items.length) : t.search.noResults(query.trim())}</p> : null}
    <Select value={value || (noneLabel ? "none" : "")} onValueChange={(next) => onChange(next === "none" ? "" : next)} disabled={disabled}>
      <SelectTrigger id={id} className="w-full" {...triggerProps}><SelectValue placeholder={placeholder ?? t.common.select} /></SelectTrigger>
      <SelectContent {...contentProps}>
        {noneLabel ? <SelectItem value="none">{noneLabel}</SelectItem> : null}
        {visible.map((item) => <SelectItem key={item.id} value={String(item.id)}>{text(item)}</SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}
