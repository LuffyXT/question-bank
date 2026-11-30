"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function CatalogMultiFilter({label,items,selected,onChange,empty}: {
  label:string;items:Array<{id:number;name:string}>;selected:number[];
  onChange:(ids:number[])=>void;empty?:string;
}) {
  const [search,setSearch]=useState("");
  const visible=items.filter((item)=>item.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  return <details className="min-w-0 rounded-lg border p-3 text-sm">
    <summary className="cursor-pointer break-words font-medium">{label}{selected.length?` · ${selected.length} selecionado(s)`:""}</summary>
    <div className="mt-3 space-y-2">
      {items.length>8?<Input aria-label={`Buscar ${label.toLowerCase()}`} value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="Buscar no catálogo"/>:null}
      {items.length?<div className="max-h-44 space-y-2 overflow-y-auto">{visible.map((item)=><label key={item.id} className="flex min-w-0 items-center gap-2 break-words"><Checkbox checked={selected.includes(item.id)} onCheckedChange={(checked)=>onChange(checked===true?[...selected,item.id]:selected.filter((id)=>id!==item.id))}/><span className="min-w-0 break-words">{item.name}</span></label>)}{!visible.length?<p className="text-muted-foreground">Nenhum resultado.</p>:null}</div>:<p className="text-muted-foreground">{empty || (label==="Anos"?"Nenhum ano disponível.":`Nenhum(a) ${label.toLowerCase()} cadastrado(a).`)}</p>}
      {selected.length?<Button type="button" size="sm" variant="ghost" onClick={()=>onChange([])}>Limpar {label.toLowerCase()}</Button>:null}
    </div>
  </details>;
}
