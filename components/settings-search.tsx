"use client";

import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Campo de busca local das abas de Organização do banco (Configurações). */
export function SettingsSearch({query,onQueryChange,label,placeholder,summary}:{query:string;onQueryChange:(value:string)=>void;label:string;placeholder:string;summary?:string}){
  return <div className="settings-search" role="search">
    <Label htmlFor="settings-search" className="sr-only">Buscar em {label}</Label>
    <div className="settings-search-field">
      <Search aria-hidden="true" className="settings-search-icon" />
      <Input id="settings-search" type="search" value={query} onChange={(event)=>onQueryChange(event.target.value)} onKeyDown={(event)=>{if(event.key==="Escape"&&query){event.preventDefault();onQueryChange("");}}} placeholder={placeholder} autoComplete="off" spellCheck={false} />
      {query?<Button type="button" size="icon" variant="ghost" className="settings-search-clear" aria-label="Limpar busca" onClick={()=>onQueryChange("")}><X aria-hidden="true" /></Button>:null}
    </div>
    {summary?<p className="settings-search-summary" role="status">{summary}</p>:null}
  </div>;
}

/** Estado vazio da busca: diferente de "nenhum cadastro", oferece limpar o filtro. */
export function SettingsSearchEmpty({query,onClear,noun="cadastro"}:{query:string;onClear:()=>void;noun?:string}){
  return <div className="settings-empty settings-search-empty" role="status"><p>Nenhum {noun} encontrado para “{query.trim()}”. A busca ignora acentos e maiúsculas.</p><Button type="button" size="sm" variant="outline" onClick={onClear}><X aria-hidden="true" /> Limpar busca</Button></div>;
}
