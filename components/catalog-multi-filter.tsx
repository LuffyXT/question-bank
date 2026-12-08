"use client";

import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { FilterSearchInput } from "@/components/filter-search-input";
import { filterKeepingSelected } from "@/lib/settings-search";

/**
 * Filtro de múltipla escolha (Banco, Resolver e Simulados) com busca local que ignora acentos e
 * maiúsculas (filterBySearch). Itens marcados continuam visíveis mesmo fora da busca.
 */
export function CatalogMultiFilter({label,items,selected,onChange,empty}: {
  label:string;items:Array<{id:number;name:string}>;selected:number[];
  onChange:(ids:number[])=>void;empty?:string;
}) {
  const [search,setSearch]=useState("");
  const noun=label.toLocaleLowerCase("pt-BR");
  const {visible,matches}=useMemo(()=>filterKeepingSelected(items,search,(item)=>[item.name],selected),[items,search,selected]);
  return <details className="min-w-0 rounded-lg border p-3 text-sm" data-catalog-filter={label}>
    <summary className="cursor-pointer break-words font-medium">{label}{selected.length?` · ${selected.length} selecionado(s)`:""}</summary>
    <div className="mt-3 space-y-2">
      {items.length?<FilterSearchInput label={noun} value={search} onChange={setSearch} placeholder={`Buscar ${noun}`}/>:null}
      {items.length?<div className="max-h-44 space-y-2 overflow-y-auto">
        {visible.map((item)=><label key={item.id} className="flex min-w-0 items-center gap-2 break-words"><Checkbox checked={selected.includes(item.id)} onCheckedChange={(checked)=>onChange(checked===true?[...selected,item.id]:selected.filter((id)=>id!==item.id))}/><span className="min-w-0 break-words">{item.name}</span></label>)}
        {search.trim()&&!matches?<p className="text-muted-foreground" role="status">Nenhum resultado para “{search.trim()}”. A busca ignora acentos e maiúsculas.</p>:null}
      </div>:<p className="text-muted-foreground">{empty || (label==="Anos"?"Nenhum ano disponível.":`Nenhum(a) ${noun} cadastrado(a).`)}</p>}
      {selected.length?<Button type="button" size="sm" variant="ghost" onClick={()=>onChange([])}>Limpar {noun}</Button>:null}
    </div>
  </details>;
}
