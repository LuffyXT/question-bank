"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaGallery } from "@/components/shared/media-gallery";
import { DEFAULT_LOCALE } from "@/lib/i18n/default-locale";
import { messagesFor, type Messages } from "@/lib/i18n/messages";
import { useI18n } from "@/components/providers/i18n-provider";
import type { MediaAsset } from "@/lib/types";

export type PendingImage={file:File;altText:string};

function PendingPreview({file,altText}:{file:File;altText:string}){
  const [url,setUrl]=useState("");
  useEffect(()=>{
    const preview=URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(preview);
    return ()=>URL.revokeObjectURL(preview);
  },[file]);
  if(!url)return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={altText} className="max-h-32 max-w-full rounded border object-contain" />;
}

type Props={owner:"question"|"baseText"|"candidate"|"importBaseText";id?:number|null;initialImages?:MediaAsset[];pending?:PendingImage[];onPendingChange?:(images:PendingImage[])=>void;onChanged?:()=>void;onImagesChange?:(images:MediaAsset[])=>void};

export async function uploadPendingImages(owner:Props["owner"],id:number,pending:PendingImage[],onUploaded?:(item:PendingImage)=>void,t:Messages=messagesFor(DEFAULT_LOCALE)){
  let uploaded=0;
  for(const item of pending){
    const data=new FormData();data.set("owner",owner);data.set("id",String(id));data.set("altText",item.altText);data.set("file",item.file);
    const response=await fetch("/api/media",{method:"POST",body:data});
    const payload=await response.json() as {error?:string};
    if(!response.ok)throw new Error(t.mediaEditor.partial(uploaded,pending.length,payload.error||t.mediaEditor.uploadFailed));
    uploaded++;
    onUploaded?.(item);
  }
  return uploaded;
}

export function MediaEditor({owner,id,initialImages,pending,onPendingChange,onChanged,onImagesChange}:Props){
  const { t } = useI18n();
  const M = t.mediaEditor;
  const [images,setImages]=useState<MediaAsset[]>(initialImages??[]);
  const [previousInitialImages,setPreviousInitialImages]=useState(initialImages);
  if(previousInitialImages!==initialImages){setPreviousInitialImages(initialImages);if(initialImages)setImages(initialImages);}
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(initialImages||!id)return;
    let active=true;
    fetch(`/api/media?owner=${owner}&id=${id}`,{cache:"no-store"}).then(async(response)=>{
      const payload=await response.json() as {images?:MediaAsset[]};
      if(response.ok&&active)setImages(payload.images??[]);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[initialImages,id,owner]);

  async function load(){
    if(!id)return;
    const response=await fetch(`/api/media?owner=${owner}&id=${id}`,{cache:"no-store"});
    const payload=await response.json() as {images?:MediaAsset[];error?:string};
    if(!response.ok)throw new Error(payload.error||M.refreshFailed);
    setImages(payload.images??[]);onChanged?.();onImagesChange?.(payload.images??[]);
  }

  async function add(files:FileList|null){
    if(!files?.length)return;
    const entries=Array.from(files).map((file)=>({file,altText:""}));
    if(!id){onPendingChange?.([...(pending??[]),...entries]);return;}
    setBusy(true);setError("");
    try{const count=await uploadPendingImages(owner,id,entries,undefined,t);await load();toast.success(M.attached(count));}
    catch(reason){setError(reason instanceof Error?reason.message:M.sendIncomplete);await load().catch(()=>{});}
    finally{setBusy(false);}
  }

  async function updateAlt(image:MediaAsset,altText:string){
    if(!id||image.altText===altText)return;
    setBusy(true);setError("");
    try{const response=await fetch(`/api/media/${image.id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({altText})});if(!response.ok)throw new Error(M.altFailed);await load();}
    catch(reason){setError(reason instanceof Error?reason.message:M.altFailedShort);}
    finally{setBusy(false);}
  }

  async function remove(image:MediaAsset){
    if(!window.confirm(M.confirmRemove))return;
    setBusy(true);setError("");
    try{const response=await fetch(`/api/media/${image.id}`,{method:"DELETE"});if(!response.ok)throw new Error(M.removeFailed);await load();toast.success(M.removed);}
    catch(reason){setError(reason instanceof Error?reason.message:M.removeFailedShort);}
    finally{setBusy(false);}
  }

  async function move(index:number,direction:-1|1){
    if(!id)return;
    const next=[...images];const target=index+direction;
    if(target<0||target>=next.length)return;
    [next[index],next[target]]=[next[target],next[index]];
    setBusy(true);setError("");
    try{const response=await fetch("/api/media/order",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({owner,id,ids:next.map((image)=>image.id)})});if(!response.ok)throw new Error(M.orderFailed);await load();}
    catch(reason){setError(reason instanceof Error?reason.message:M.orderFailedShort);}
    finally{setBusy(false);}
  }

  async function replace(image:MediaAsset,file:File|null){
    if(!id||!file)return;
    setBusy(true);setError("");
    try{
      await uploadPendingImages(owner,id,[{file,altText:image.altText}],undefined,t);
      const response=await fetch(`/api/media/${image.id}`,{method:"DELETE"});
      if(!response.ok)throw new Error(M.replaceFailed);
      await load();toast.success(M.replaced);
    }catch(reason){setError(reason instanceof Error?reason.message:M.replaceIncomplete);await load().catch(()=>{});}
    finally{setBusy(false);}
  }

  return <section className="min-w-0 space-y-3 rounded-lg border p-4" aria-label={M.sectionLabel(owner)}>
    <h3 className="font-medium">{owner==="baseText"||owner==="importBaseText"?M.passageImages:M.questionImages}</h3>
    <p className="text-sm text-muted-foreground">{M.hint}</p>
    {id?<MediaGallery images={images}/>:null}
    {id?images.map((image,index)=><div key={image.id} className="grid min-w-0 gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <div className="min-w-0"><Label htmlFor={`alt-${image.id}`}>{M.altLabel(index+1)}</Label><Input id={`alt-${image.id}`} defaultValue={image.altText} key={`${image.id}-${image.altText}`} onBlur={(event)=>void updateAlt(image,event.target.value)} maxLength={500} placeholder={M.altPlaceholder} className="mt-1 max-w-full"/><p className="mt-1 truncate text-xs text-muted-foreground">{image.originalName}</p></div>
      <div className="flex flex-wrap gap-1"><Button type="button" size="icon" variant="outline" disabled={busy||!index} onClick={()=>void move(index,-1)} aria-label={M.moveUp}><ArrowUp/></Button><Button type="button" size="icon" variant="outline" disabled={busy||index===images.length-1} onClick={()=>void move(index,1)} aria-label={M.moveDown}><ArrowDown/></Button><label className="inline-flex min-h-9 cursor-pointer items-center rounded-md border px-2 text-sm">{M.replace}<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(event)=>{void replace(image,event.target.files?.[0]??null);event.target.value="";}}/></label><Button type="button" size="icon" variant="ghost" disabled={busy} onClick={()=>void remove(image)} aria-label={M.remove}><Trash2/></Button></div>
    </div>):null}
    {(pending??[]).map((item,index)=><div key={`${item.file.name}-${index}`} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border p-2"><PendingPreview file={item.file} altText={item.altText}/><span className="min-w-0 break-all text-sm">{item.file.name} · {M.pendingNote}</span><Input aria-label={M.pendingAlt(item.file.name)} value={item.altText} onChange={(event)=>onPendingChange?.((pending??[]).map((entry,position)=>position===index?{...entry,altText:event.target.value}:entry))} className="min-w-0 flex-1"/><Button type="button" size="icon" variant="outline" disabled={!index} aria-label={M.moveUp} onClick={()=>{const next=[...(pending??[])];[next[index-1],next[index]]=[next[index],next[index-1]];onPendingChange?.(next);}}><ArrowUp/></Button><Button type="button" size="icon" variant="outline" disabled={index===(pending??[]).length-1} aria-label={M.moveDown} onClick={()=>{const next=[...(pending??[])];[next[index+1],next[index]]=[next[index],next[index+1]];onPendingChange?.(next);}}><ArrowDown/></Button><Button type="button" size="sm" variant="ghost" onClick={()=>onPendingChange?.((pending??[]).filter((_,position)=>position!==index))}>{M.removePending}</Button></div>)}
    <label className="inline-flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm focus-within:outline-2 focus-within:outline-primary"><ImagePlus className="size-4 shrink-0"/>{M.add}<input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(event)=>{void add(event.target.files);event.target.value="";}}/></label>
    {error?<p role="alert" className="text-sm text-destructive">{error}</p>:null}
  </section>;
}
