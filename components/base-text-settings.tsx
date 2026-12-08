"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { prepareBaseTextEdit } from "@/lib/base-text-edit";
import { MediaEditor } from "@/components/media-editor";
import { MediaGallery } from "@/components/media-gallery";
import type { MediaAsset } from "@/lib/types";
import { SettingsSearchEmpty } from "@/components/settings-search";
import { matchesSearch, searchHaystack, searchTerms } from "@/lib/settings-search";

type BaseTextSummary={id:number;title:string|null;questionCount:number;imageCount?:number};
type BaseTextDetail=BaseTextSummary&{content:string;images?:MediaAsset[]};
type EditDraft={original:BaseTextDetail;title:string;content:string};
type SearchIndexState="idle"|"loading"|"ready"|"error";

/** Limite da listagem completa existente em GET /api/base-texts (usada só para a busca no conteúdo). */
const SEARCH_INDEX_LIMIT=500;
const baseTextFields=(item:BaseTextSummary&{content?:string})=>[item.title||"Sem título",item.content,item.id,`#${item.id}`];

export function BaseTextSettings({query="",onClearQuery}:{query?:string;onClearQuery?:()=>void}={}){
  const [page,setPage]=useState(1);
  const [items,setItems]=useState<BaseTextSummary[]>([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true);
  const [opening,setOpening]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const [error,setError]=useState("");
  const [editing,setEditing]=useState<EditDraft|null>(null);
  const [confirmContent,setConfirmContent]=useState(false);
  const [viewing,setViewing]=useState<BaseTextDetail|null>(null);
  // Imagens salvas durante a edição (o upload/remoção no R2 é imediato, independente do botão Salvar).
  const [editImages,setEditImages]=useState<MediaAsset[]|null>(null);
  const [searchIndex,setSearchIndex]=useState<BaseTextDetail[]>([]);
  const [indexState,setIndexState]=useState<SearchIndexState>("idle");
  const [deleteTarget,setDeleteTarget]=useState<BaseTextSummary|null>(null);
  const [deleteError,setDeleteError]=useState("");
  const deleting=useRef(false);
  const terms=useMemo(()=>searchTerms(query),[query]);
  const searching=terms.length>0;

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const response=await fetch(`/api/base-texts?summary=1&page=${page}`,{cache:"no-store"});
      const payload=await response.json() as {baseTexts?:BaseTextSummary[];total?:number;error?:string};
      if(!response.ok)throw new Error(payload.error||"Não foi possível carregar os textos-base.");
      setItems(payload.baseTexts||[]);setTotal(payload.total||0);
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível carregar os textos-base.");}
    finally{setLoading(false);}
  },[page]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  },[load]);

  // A listagem paginada traz só título e ID; o conteúdo é carregado uma única vez, na primeira busca.
  const loadSearchIndex=useCallback(async()=>{
    setIndexState("loading");
    try{
      const response=await fetch("/api/base-texts",{cache:"no-store"});
      const payload=await response.json() as {baseTexts?:BaseTextDetail[];error?:string};
      if(!response.ok)throw new Error(payload.error||"Não foi possível carregar os conteúdos para a busca.");
      setSearchIndex(payload.baseTexts||[]);setIndexState("ready");
    }catch{setIndexState("error");}
  },[]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(searching&&indexState==="idle")void loadSearchIndex();
  },[searching,indexState,loadSearchIndex]);
  const indexedHaystacks=useMemo(()=>searchIndex.map((item)=>({item:item as BaseTextSummary,haystack:searchHaystack(baseTextFields(item))})),[searchIndex]);
  const results=useMemo(()=>{
    if(!searching)return items;
    // Enquanto o conteúdo não chega (ou se falhar), filtra a página atual por título e ID.
    const pool=indexState==="ready"?indexedHaystacks:items.map((item)=>({item,haystack:searchHaystack(baseTextFields(item))}));
    // O texto em edição continua visível mesmo que deixe de corresponder à busca.
    return pool.filter(({item,haystack})=>item.id===editing?.original.id||matchesSearch(haystack,terms)).map(({item})=>item);
  },[searching,items,indexState,indexedHaystacks,terms,editing]);

  async function detail(id:number){
    const response=await fetch(`/api/base-texts?id=${id}`,{cache:"no-store"});
    const payload=await response.json() as {baseText?:BaseTextDetail;error?:string};
    if(!response.ok||!payload.baseText)throw new Error(payload.error||"Texto-base não encontrado.");
    return payload.baseText;
  }

  async function view(id:number){
    if(viewing?.id===id){setViewing(null);return;}
    setError("");setOpening(id);
    try{setViewing(await detail(id));}
    catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível visualizar o conteúdo.");}
    finally{setOpening(null);}
  }

  async function edit(id:number){
    setError("");setOpening(id);
    try{
      const original=await detail(id);
      setViewing(null);setConfirmContent(false);setEditImages(null);
      setEditing({original,title:original.title||"",content:original.content});
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível abrir o editor.");}
    finally{setOpening(null);}
  }

  async function save(){
    if(!editing||saving.current)return;
    const {original,content}=editing;
    const title=editing.title.trim();
    const change=prepareBaseTextEdit(original,editing);
    if(!title&&title!==(original.title||"")){setError("Informe o título do texto-base.");return;}
    if(change.contentChanged&&!content.trim()){setError("Informe o conteúdo do texto-base.");return;}
    if(!change.hasChanges)return;
    if(change.contentChanged&&!confirmContent){setConfirmContent(true);return;}
    saving.current=true;setBusy(true);setError("");
    try{
      const response=await fetch("/api/base-texts",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify(change.payload)});
      const payload=await response.json() as {error?:string;title?:string;content?:string};
      if(!response.ok)throw new Error(payload.error||"Não foi possível salvar o texto-base.");
      setItems((current)=>current.map((item)=>item.id===original.id?{...item,title:payload.title??title}:item));
      setSearchIndex((current)=>current.map((item)=>item.id===original.id?{...item,title:payload.title??title,content:payload.content??item.content}:item));
      setViewing({ ...original,title:payload.title??title,content:payload.content??content,images:editImages??original.images });
      setEditing(null);setConfirmContent(false);setEditImages(null);
      toast.success("Texto-base atualizado.");
      window.dispatchEvent(new Event("bank-base-texts-changed"));
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar o texto-base.");}
    finally{saving.current=false;setBusy(false);}
  }

  function imagesChanged(id:number,images:MediaAsset[]){
    setEditImages(images);
    setItems((current)=>current.map((item)=>item.id===id?{...item,imageCount:images.length}:item));
    window.dispatchEvent(new Event("bank-base-texts-changed"));
  }

  async function confirmDelete(){
    if(!deleteTarget||deleting.current)return;
    const target=deleteTarget;
    deleting.current=true;setBusy(true);setDeleteError("");
    try{
      const response=await fetch(`/api/base-texts?id=${target.id}`,{method:"DELETE"});
      const payload=await response.json().catch(()=>({})) as {error?:string;message?:string};
      if(!response.ok)throw new Error(payload.error||"Não foi possível excluir o texto-base.");
      const remaining=items.filter((item)=>item.id!==target.id);
      setItems(remaining);
      setSearchIndex((current)=>current.filter((item)=>item.id!==target.id));
      setTotal((current)=>Math.max(0,current-1));
      if(!remaining.length&&page>1)setPage(page-1);
      if(viewing?.id===target.id)setViewing(null);
      if(editing?.original.id===target.id){setEditing(null);setConfirmContent(false);}
      setDeleteTarget(null);
      toast.success(payload.message||"Texto-base excluído.");
      window.dispatchEvent(new Event("bank-base-texts-changed"));
    }catch(reason){setDeleteError(reason instanceof Error?reason.message:"Não foi possível excluir o texto-base.");}
    finally{deleting.current=false;setBusy(false);}
  }

  return <Card><CardHeader><CardTitle className="text-lg">Textos-base</CardTitle></CardHeader><CardContent className="space-y-3">
    <p className="text-sm text-muted-foreground">Gerencie o título e o conteúdo dos textos-base definitivos. As questões continuam vinculadas pelo mesmo ID.</p>
    {error?<Alert variant="destructive"><AlertDescription>{error} {!editing?<Button size="sm" variant="ghost" onClick={()=>void load()}>Atualizar</Button>:null}</AlertDescription></Alert>:null}
    {searching&&indexState==="loading"?<p role="status" className="text-xs text-muted-foreground">Carregando os conteúdos para a busca; por enquanto, só título e ID desta página são considerados.</p>:null}
    {searching&&indexState==="error"?<p role="status" className="text-xs text-muted-foreground">Não foi possível carregar os conteúdos para a busca; só título e ID desta página são considerados. <Button size="sm" variant="ghost" onClick={()=>setIndexState("idle")}>Tentar novamente</Button></p>:null}
    {searching&&indexState==="ready"?<p role="status" className="text-xs text-muted-foreground">{results.length} texto(s)-base encontrado(s){total>SEARCH_INDEX_LIMIT?` entre os ${SEARCH_INDEX_LIMIT} mais recentes`:""}.</p>:null}
    {loading?<Skeleton className="h-28 w-full"/>:results.length?results.map((item)=><div key={item.id} className="rounded-xl border p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1"><strong className="block break-words">{item.title||"Sem título"} <span className="font-normal text-muted-foreground">#{item.id}</span></strong><p className="mt-1 text-xs text-muted-foreground">{item.questionCount} questão(ões) vinculada(s){item.imageCount?` · ${item.imageCount} imagem(ns)`:""}</p></div>
        <Button size="sm" variant="outline" disabled={busy||opening!==null||editing!==null} onClick={()=>void view(item.id)}><Eye/> {viewing?.id===item.id?"Ocultar conteúdo":"Visualizar conteúdo"}</Button>
        <Button size="sm" variant="outline" disabled={busy||opening!==null||editing!==null} onClick={()=>void edit(item.id)}><Pencil/> Editar</Button>
        <Button size="sm" variant="ghost" className="settings-danger" aria-label={`Excluir ${item.title||"Sem título"} #${item.id}`} disabled={busy||opening!==null||editing!==null} onClick={()=>{setDeleteError("");setDeleteTarget(item);}}><Trash2 aria-hidden="true"/> Excluir</Button>
      </div>
      {editing?.original.id===item.id?<div className="mt-4 space-y-4 border-t pt-4">
        <div className="space-y-2"><Label htmlFor={`base-title-${item.id}`}>Título</Label><Input id={`base-title-${item.id}`} value={editing.title} onChange={(event)=>{setEditing((current)=>current?{...current,title:event.target.value}:null);setConfirmContent(false);}} disabled={busy} autoFocus /></div>
        <div className="space-y-2"><Label htmlFor={`base-content-${item.id}`}>Conteúdo (texto puro)</Label><Textarea id={`base-content-${item.id}`} value={editing.content} onChange={(event)=>{setEditing((current)=>current?{...current,content:event.target.value}:null);setConfirmContent(false);}} disabled={busy} className="min-h-72 max-h-[70vh] resize-y overflow-y-auto whitespace-pre-wrap break-words font-mono text-sm leading-relaxed" /></div>
        <MediaEditor owner="baseText" id={item.id} initialImages={editing.original.images} onImagesChange={(images)=>imagesChanged(item.id,images)} />
        <p className="text-xs text-muted-foreground">As imagens são enviadas, ordenadas e removidas na hora, sem depender do botão Salvar. {editing.content!==editing.original.content||editing.title.trim()!==(editing.original.title||"")?"Alterações não salvas. ":""}Este texto-base está vinculado a {editing.original.questionCount} questão(ões). O ID e os vínculos não serão alterados.</p>
        {confirmContent?<div role="group" aria-label="Confirmar alteração do conteúdo" className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm"><p>Você está alterando o conteúdo de um texto-base utilizado por {editing.original.questionCount} questão(ões). Esta alteração será refletida em todas elas. Deseja continuar?</p><div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={()=>void save()}>{busy?"Salvando…":"Salvar alterações"}</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>setConfirmContent(false)}>Cancelar confirmação</Button></div></div>:<div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy||(!editing.title.trim()&&!!editing.original.title)||(!editing.content.trim()&&editing.content!==editing.original.content)||(editing.title.trim()===(editing.original.title||"")&&editing.content===editing.original.content)} onClick={()=>void save()}>Salvar</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setEditing(null);setEditImages(null);setError("");}}>Cancelar edição</Button></div>}
      </div>:null}
      {viewing?.id===item.id?<div className="mt-4 space-y-3 border-t pt-4"><p className="study-prose">{viewing.content}</p><MediaGallery images={viewing.images} label="Imagens do texto-base"/></div>:null}
    </div>):searching&&items.length?<SettingsSearchEmpty query={query} noun="texto-base" onClear={()=>onClearQuery?.()}/>:<p className="text-sm text-muted-foreground">Nenhum texto-base definitivo disponível.</p>}
    {total>50&&!searching?<div className="flex items-center justify-between gap-3 pt-2 text-sm"><span>Página {page} de {Math.ceil(total/50)} · {total} texto(s)-base</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={loading||busy||opening!==null||editing!==null||page===1} onClick={()=>{setViewing(null);setPage(page-1);}}>Anterior</Button><Button size="sm" variant="outline" disabled={loading||busy||opening!==null||editing!==null||page>=Math.ceil(total/50)} onClick={()=>{setViewing(null);setPage(page+1);}}>Próxima</Button></div></div>:null}
    <AlertDialog open={!!deleteTarget} onOpenChange={(open)=>{if(!open&&!busy){setDeleteTarget(null);setDeleteError("");}}}><AlertDialogContent data-settings-dialog="">
      <AlertDialogHeader><AlertDialogTitle>Excluir “{deleteTarget?.title||"Sem título"}” #{deleteTarget?.id}?</AlertDialogTitle>
      <AlertDialogDescription>{deleteTarget?.questionCount?"Confira o impacto antes de confirmar.":"Tem certeza que deseja excluir permanentemente este texto-base? Esta ação não poderá ser desfeita."}</AlertDialogDescription></AlertDialogHeader>
      {deleteTarget?.questionCount?<p className="settings-delete-warning" role="note">Este texto-base está vinculado a {deleteTarget.questionCount} questão(ões). Se você continuar, o texto-base será excluído permanentemente e essas questões ficarão sem texto-base (as questões e seu histórico não serão apagados). Tem certeza que deseja excluir?</p>:null}
      <p className="settings-delete-note">Imagens anexadas a este texto-base, se houver, também serão removidas.</p>
      {deleteError?<Alert variant="destructive" role="alert"><AlertDescription>{deleteError}</AlertDescription></Alert>:null}
      <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event)=>{event.preventDefault();void confirmDelete();}} className="bg-[var(--error)] text-[var(--error-bg)]">{busy?"Excluindo…":"Excluir permanentemente"}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </CardContent></Card>;
}
