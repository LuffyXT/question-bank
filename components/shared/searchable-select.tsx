"use client";

import { useId, useMemo, useState, type ComponentProps } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { FilterSearchInput } from "@/components/shared/filter-search-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { filterBySearch, type SearchField } from "@/lib/settings-search";

export type SearchableOption = { id: number | string; name: string };

type Props<T extends SearchableOption> = {
  /** id do gatilho do Select (alvo do <Label htmlFor>). */
  id?: string;
  /** Nome do campo em minúsculas, usado na busca e nas mensagens ("banca", "disciplina"). */
  label: string;
  value: string;
  items: readonly T[];
  onChange: (value: string) => void;
  /** Rótulo da opção que limpa o campo (campos opcionais). Sem ele, o campo não pode ser limpo. */
  noneLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Campos pesquisados; padrão: o nome. */
  fields?: (item: T) => SearchField[];
  /** Texto exibido para cada item; padrão: o nome. */
  itemLabel?: (item: T) => string;
  searchId?: string;
  searchPlaceholder?: string;
  triggerProps?: Omit<ComponentProps<typeof SelectTrigger>, "id" | "children">;
  /** Atributos do menu (ex.: data-question-form-select), mantidos para estilos e testes. */
  contentProps?: Record<string, string>;
};

/**
 * Seletor com busca local (ignora acentos e maiúsculas via filterBySearch): um campo de busca
 * filtra as opções do Select do projeto, que mantém o comportamento de teclado e o visual.
 * O item selecionado continua sempre na lista, mesmo fora do filtro.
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
