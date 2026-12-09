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
import { MediaEditor } from "@/components/shared/media-editor";
import { MediaGallery } from "@/components/shared/media-gallery";
import type { MediaAsset } from "@/lib/types";
import { SettingsSearchEmpty } from "@/components/settings/settings-search";
import { useI18n } from "@/components/providers/i18n-provider";
import { matchesSearch, searchHaystack, searchTerms } from "@/lib/settings-search";
import { StudyText } from "@/components/shared/study-text";

type BaseTextSummary={id:number;title:string|null;questionCount:number;imageCount?:number};
type BaseTextDetail=BaseTextSummary&{content:string;images?:MediaAsset[]};
type EditDraft={original:BaseTextDetail;title:string;content:string};
type SearchIndexState="idle"|"loading"|"ready"|"error";

/** Cap of the full listing in GET /api/base-texts (used only for searching inside the content). */
const SEARCH_INDEX_LIMIT=500;
const baseTextFields=(item:BaseTextSummary&{content?:string},untitled:string)=>[item.title||untitled,item.content,item.id,`#${item.id}`];

export function BaseTextSettings({query="",onClearQuery}:{query?:string;onClearQuery?:()=>void}={}){
  const { t } = useI18n();
  const T = t.baseTexts;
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
  // Images saved while editing (R2 upload and removal happen immediately, regardless of the Save button).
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
      if(!response.ok)throw new Error(payload.error||T.loadFailed);
      setItems(payload.baseTexts||[]);setTotal(payload.total||0);
    }catch(reason){setError(reason instanceof Error?reason.message:T.loadFailed);}
    finally{setLoading(false);}
  },[page,T]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  },[load]);

  // The paginated listing carries only title and ID; the content is loaded once, on the first search.
  const loadSearchIndex=useCallback(async()=>{
    setIndexState("loading");
    try{
      const response=await fetch("/api/base-texts",{cache:"no-store"});
      const payload=await response.json() as {baseTexts?:BaseTextDetail[];error?:string};
      if(!response.ok)throw new Error(payload.error||T.indexFailed);
      setSearchIndex(payload.baseTexts||[]);setIndexState("ready");
    }catch{setIndexState("error");}
  },[T]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(searching&&indexState==="idle")void loadSearchIndex();
  },[searching,indexState,loadSearchIndex]);
  const indexedHaystacks=useMemo(()=>searchIndex.map((item)=>({item:item as BaseTextSummary,haystack:searchHaystack(baseTextFields(item,T.untitled))})),[searchIndex,T]);
  const results=useMemo(()=>{
    if(!searching)return items;
    // Until the content arrives (or if it fails), filter the current page by title and ID.
    const pool=indexState==="ready"?indexedHaystacks:items.map((item)=>({item,haystack:searchHaystack(baseTextFields(item,T.untitled))}));
    // The passage being edited stays visible even if it no longer matches the search.
    return pool.filter(({item,haystack})=>item.id===editing?.original.id||matchesSearch(haystack,terms)).map(({item})=>item);
  },[searching,items,indexState,indexedHaystacks,terms,editing,T]);

  async function detail(id:number){
    const response=await fetch(`/api/base-texts?id=${id}`,{cache:"no-store"});
    const payload=await response.json() as {baseText?:BaseTextDetail;error?:string};
    if(!response.ok||!payload.baseText)throw new Error(payload.error||T.notFound);
    return payload.baseText;
  }

  async function view(id:number){
    if(viewing?.id===id){setViewing(null);return;}
    setError("");setOpening(id);
    try{setViewing(await detail(id));}
    catch(reason){setError(reason instanceof Error?reason.message:T.viewFailed);}
    finally{setOpening(null);}
  }

  async function edit(id:number){
    setError("");setOpening(id);
    try{
      const original=await detail(id);
      setViewing(null);setConfirmContent(false);setEditImages(null);
      setEditing({original,title:original.title||"",content:original.content});
    }catch(reason){setError(reason instanceof Error?reason.message:T.editFailed);}
    finally{setOpening(null);}
  }

  async function save(){
    if(!editing||saving.current)return;
    const {original,content}=editing;
    const title=editing.title.trim();
    const change=prepareBaseTextEdit(original,editing);
    if(!title&&title!==(original.title||"")){setError(T.titleRequired);return;}
    if(change.contentChanged&&!content.trim()){setError(T.contentRequired);return;}
    if(!change.hasChanges)return;
    if(change.contentChanged&&!confirmContent){setConfirmContent(true);return;}
    saving.current=true;setBusy(true);setError("");
    try{
      const response=await fetch("/api/base-texts",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify(change.payload)});
      const payload=await response.json() as {error?:string;title?:string;content?:string};
      if(!response.ok)throw new Error(payload.error||T.saveFailed);
      setItems((current)=>current.map((item)=>item.id===original.id?{...item,title:payload.title??title}:item));
      setSearchIndex((current)=>current.map((item)=>item.id===original.id?{...item,title:payload.title??title,content:payload.content??item.content}:item));
      setViewing({ ...original,title:payload.title??title,content:payload.content??content,images:editImages??original.images });
      setEditing(null);setConfirmContent(false);setEditImages(null);
      toast.success(T.updated);
      window.dispatchEvent(new Event("bank-base-texts-changed"));
    }catch(reason){setError(reason instanceof Error?reason.message:T.saveFailed);}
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
      if(!response.ok)throw new Error(payload.error||T.deleteFailed);
      const remaining=items.filter((item)=>item.id!==target.id);
      setItems(remaining);
      setSearchIndex((current)=>current.filter((item)=>item.id!==target.id));
      setTotal((current)=>Math.max(0,current-1));
      if(!remaining.length&&page>1)setPage(page-1);
      if(viewing?.id===target.id)setViewing(null);
      if(editing?.original.id===target.id){setEditing(null);setConfirmContent(false);}
      setDeleteTarget(null);
      toast.success(payload.message||T.deleted);
      window.dispatchEvent(new Event("bank-base-texts-changed"));
    }catch(reason){setDeleteError(reason instanceof Error?reason.message:T.deleteFailed);}
    finally{deleting.current=false;setBusy(false);}
  }

  return <Card><CardHeader><CardTitle className="text-lg">{T.heading}</CardTitle></CardHeader><CardContent className="space-y-3">
    <p className="text-sm text-muted-foreground">{T.intro}</p>
    {error?<Alert variant="destructive"><AlertDescription>{error} {!editing?<Button size="sm" variant="ghost" onClick={()=>void load()}>{T.refresh}</Button>:null}</AlertDescription></Alert>:null}
    {searching&&indexState==="loading"?<p role="status" className="text-xs text-muted-foreground">{T.indexLoading}</p>:null}
    {searching&&indexState==="error"?<p role="status" className="text-xs text-muted-foreground">{T.indexError} <Button size="sm" variant="ghost" onClick={()=>setIndexState("idle")}>{T.retry}</Button></p>:null}
    {searching&&indexState==="ready"?<p role="status" className="text-xs text-muted-foreground">{T.found(results.length,total,SEARCH_INDEX_LIMIT)}</p>:null}
    {loading?<Skeleton className="h-28 w-full"/>:results.length?results.map((item)=><div key={item.id} className="rounded-xl border p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1"><strong className="block break-words">{item.title||T.untitled} <span className="font-normal text-muted-foreground">#{item.id}</span></strong><p className="mt-1 text-xs text-muted-foreground">{T.linked(item.questionCount)}{item.imageCount?T.images(item.imageCount):""}</p></div>
        <Button size="sm" variant="outline" disabled={busy||opening!==null||editing!==null} onClick={()=>void view(item.id)}><Eye/> {viewing?.id===item.id?T.hideContent:T.viewContent}</Button>
        <Button size="sm" variant="outline" disabled={busy||opening!==null||editing!==null} onClick={()=>void edit(item.id)}><Pencil/> {T.edit}</Button>
        <Button size="sm" variant="ghost" className="settings-danger" aria-label={T.deleteLabel(item.title||T.untitled,item.id)} disabled={busy||opening!==null||editing!==null} onClick={()=>{setDeleteError("");setDeleteTarget(item);}}><Trash2 aria-hidden="true"/> {T.delete}</Button>
      </div>
      {editing?.original.id===item.id?<div className="mt-4 space-y-4 border-t pt-4">
        <div className="space-y-2"><Label htmlFor={`base-title-${item.id}`}>{T.title}</Label><Input id={`base-title-${item.id}`} value={editing.title} onChange={(event)=>{setEditing((current)=>current?{...current,title:event.target.value}:null);setConfirmContent(false);}} disabled={busy} autoFocus /></div>
        <div className="space-y-2"><Label htmlFor={`base-content-${item.id}`}>{T.content}</Label><Textarea id={`base-content-${item.id}`} value={editing.content} onChange={(event)=>{setEditing((current)=>current?{...current,content:event.target.value}:null);setConfirmContent(false);}} disabled={busy} className="min-h-72 max-h-[70vh] resize-y overflow-y-auto whitespace-pre-wrap break-words font-mono text-sm leading-relaxed" /></div>
        <MediaEditor owner="baseText" id={item.id} initialImages={editing.original.images} onImagesChange={(images)=>imagesChanged(item.id,images)} />
        <p className="text-xs text-muted-foreground">{T.imagesHint}{editing.content!==editing.original.content||editing.title.trim()!==(editing.original.title||"")?T.unsaved:""}{T.linkedHint(editing.original.questionCount)}</p>
        {confirmContent?<div role="group" aria-label={T.confirmGroup} className="space-y-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] p-4 text-sm"><p>{T.confirmContent(editing.original.questionCount)}</p><div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={()=>void save()}>{busy?T.saving:T.saveChanges}</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>setConfirmContent(false)}>{T.cancelConfirm}</Button></div></div>:<div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy||(!editing.title.trim()&&!!editing.original.title)||(!editing.content.trim()&&editing.content!==editing.original.content)||(editing.title.trim()===(editing.original.title||"")&&editing.content===editing.original.content)} onClick={()=>void save()}>{T.save}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setEditing(null);setEditImages(null);setError("");}}>{T.cancelEdit}</Button></div>}
      </div>:null}
      {viewing?.id===item.id?<div className="mt-4 space-y-3 border-t pt-4"><StudyText className="study-prose" text={viewing.content} /><MediaGallery images={viewing.images} label={T.passageImages}/></div>:null}
    </div>):searching&&items.length?<SettingsSearchEmpty query={query} noun={T.noun} onClear={()=>onClearQuery?.()}/>:<p className="text-sm text-muted-foreground">{T.empty}</p>}
    {total>50&&!searching?<div className="flex items-center justify-between gap-3 pt-2 text-sm"><span>{T.pageOf(page,Math.ceil(total/50),total)}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={loading||busy||opening!==null||editing!==null||page===1} onClick={()=>{setViewing(null);setPage(page-1);}}>{T.previous}</Button><Button size="sm" variant="outline" disabled={loading||busy||opening!==null||editing!==null||page>=Math.ceil(total/50)} onClick={()=>{setViewing(null);setPage(page+1);}}>{T.next}</Button></div></div>:null}
    <AlertDialog open={!!deleteTarget} onOpenChange={(open)=>{if(!open&&!busy){setDeleteTarget(null);setDeleteError("");}}}><AlertDialogContent data-settings-dialog="">
      <AlertDialogHeader><AlertDialogTitle>{T.deleteTitle(deleteTarget?.title||T.untitled,deleteTarget?.id??0)}</AlertDialogTitle>
      <AlertDialogDescription>{deleteTarget?.questionCount?T.reviewImpact:T.confirmDelete}</AlertDialogDescription></AlertDialogHeader>
      {deleteTarget?.questionCount?<p className="settings-delete-warning" role="note">{T.linkedWarning(deleteTarget.questionCount)}</p>:null}
      <p className="settings-delete-note">{T.imagesNote}</p>
      {deleteError?<Alert variant="destructive" role="alert"><AlertDescription>{deleteError}</AlertDescription></Alert>:null}
      <AlertDialogFooter className="flex-wrap"><AlertDialogCancel disabled={busy}>{T.cancel}</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event)=>{event.preventDefault();void confirmDelete();}} className="bg-[var(--error)] text-[var(--error-bg)]">{busy?T.deleting:T.deletePermanently}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </CardContent></Card>;
}
