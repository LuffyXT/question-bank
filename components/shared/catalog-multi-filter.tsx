"use client";

import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { FilterSearchInput } from "@/components/shared/filter-search-input";
import { intlLocale } from "@/lib/i18n/config";
import { useI18n } from "@/components/providers/i18n-provider";
import { filterKeepingSelected } from "@/lib/settings-search";

/**
 * Multiple-choice filter (Bank, Practice and Mock exams) with a local search that ignores accents
 * and case (filterBySearch). Checked items stay visible even when they do not match.
 */
export function CatalogMultiFilter({label,items,selected,onChange,empty}: {
  label:string;items:Array<{id:number;name:string}>;selected:number[];
  onChange:(ids:number[])=>void;empty?:string;
}) {
  const [search,setSearch]=useState("");
  const { t, locale } = useI18n();
  const noun=label.toLocaleLowerCase(intlLocale(locale));
  const {visible,matches}=useMemo(()=>filterKeepingSelected(items,search,(item)=>[item.name],selected),[items,search,selected]);
  return <details className="min-w-0 rounded-lg border p-3 text-sm" data-catalog-filter={label}>
    <summary className="cursor-pointer break-words font-medium">{label}{selected.length?t.filters.selectedSuffix(selected.length):""}</summary>
    <div className="mt-3 space-y-2">
      {items.length?<FilterSearchInput label={noun} value={search} onChange={setSearch} placeholder={t.search.label(noun)}/>:null}
      {items.length?<div className="max-h-44 space-y-2 overflow-y-auto">
        {visible.map((item)=><label key={item.id} className="flex min-w-0 items-center gap-2 break-words"><Checkbox checked={selected.includes(item.id)} onCheckedChange={(checked)=>onChange(checked===true?[...selected,item.id]:selected.filter((id)=>id!==item.id))}/><span className="min-w-0 break-words">{item.name}</span></label>)}
        {search.trim()&&!matches?<p className="text-muted-foreground" role="status">{t.search.noResults(search.trim())}</p>:null}
      </div>:<p className="text-muted-foreground">{empty || t.filters.noneRegistered(noun)}</p>}
      {selected.length?<Button type="button" size="sm" variant="ghost" onClick={()=>onChange([])}>{t.filters.clear(noun)}</Button>:null}
    </div>
  </details>;
}
