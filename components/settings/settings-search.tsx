"use client";

import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/providers/i18n-provider";

/** Campo de busca local das abas de Organização do banco (Configurações). */
export function SettingsSearch({query,onQueryChange,label,placeholder,summary}:{query:string;onQueryChange:(value:string)=>void;label:string;placeholder:string;summary?:string}){
  const { t } = useI18n();
  return <div className="settings-search" role="search">
    <Label htmlFor="settings-search" className="sr-only">{t.settingsSearch.label(label)}</Label>
    <div className="settings-search-field">
      <Search aria-hidden="true" className="settings-search-icon" />
      <Input id="settings-search" type="search" value={query} onChange={(event)=>onQueryChange(event.target.value)} onKeyDown={(event)=>{if(event.key==="Escape"&&query){event.preventDefault();onQueryChange("");}}} placeholder={placeholder} autoComplete="off" spellCheck={false} />
      {query?<Button type="button" size="icon" variant="ghost" className="settings-search-clear" aria-label={t.settingsSearch.clear} onClick={()=>onQueryChange("")}><X aria-hidden="true" /></Button>:null}
    </div>
    {summary?<p className="settings-search-summary" role="status">{summary}</p>:null}
  </div>;
}

/** Estado vazio da busca: diferente de "nenhum cadastro", oferece limpar o filtro. */
export function SettingsSearchEmpty({query,onClear,noun}:{query:string;onClear:()=>void;noun?:string}){
  const { t } = useI18n();
  return <div className="settings-empty settings-search-empty" role="status"><p>{t.settingsSearch.empty(noun ?? t.settingsSearch.defaultNoun, query.trim())}</p><Button type="button" size="sm" variant="outline" onClick={onClear}><X aria-hidden="true" /> {t.settingsSearch.clear}</Button></div>;
}
