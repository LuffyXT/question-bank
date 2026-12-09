import { getD1 } from "@/db";
import { CLOSED_CANDIDATE_STATES, isOneOf } from "@/lib/canonical-values";
import type { MediaAsset, Question } from "@/lib/types";

export type MediaOwner = "question" | "baseText" | "candidate" | "importBaseText";
const ownerColumns: Record<MediaOwner, {column:string;table:string}> = {
  question:{column:"question_id",table:"questions"},
  baseText:{column:"base_text_id",table:"base_texts"},
  candidate:{column:"candidate_id",table:"import_candidates"},
  importBaseText:{column:"import_base_text_id",table:"import_base_texts"},
};

export function mediaOwner(value: unknown): MediaOwner | null {
  return typeof value === "string" && Object.hasOwn(ownerColumns,value) ? value as MediaOwner : null;
}

export async function assertOwner(owner: MediaOwner, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return false;
  const {table} = ownerColumns[owner];
  const row=await getD1().prepare(`SELECT id FROM ${table} WHERE id=?`).bind(id).first();
  return !!row;
}

export async function canUploadToOwner(owner:MediaOwner,id:number){
  if(!await assertOwner(owner,id))return false;
  if(owner==="candidate"){
    const row=await getD1().prepare("SELECT c.review_state AS state,i.is_finalized AS finalized FROM import_candidates c JOIN imports i ON i.id=c.import_id WHERE c.id=?").bind(id).first<{state:string;finalized:number}>();
    return !!row && !row.finalized && !isOneOf(CLOSED_CANDIDATE_STATES, row.state);
  }
  if(owner==="importBaseText"){
    const row=await getD1().prepare("SELECT b.confirmed_base_text_id AS confirmed,i.is_finalized AS finalized FROM import_base_texts b JOIN imports i ON i.id=b.import_id WHERE b.id=?").bind(id).first<{confirmed:number|null;finalized:number}>();
    return !!row && !row.confirmed && !row.finalized;
  }
  return true;
}

export async function listOwnerMedia(owner: MediaOwner, id: number): Promise<MediaAsset[]> {
  const {column} = ownerColumns[owner];
  const response = await getD1().prepare(`SELECT id, original_name AS originalName, mime_type AS mimeType, size_bytes AS sizeBytes, sort_order AS sortOrder, alt_text AS altText FROM media_assets WHERE ${column}=? AND state='active' ORDER BY sort_order,id`).bind(id).all<MediaAsset>();
  return response.results ?? [];
}

export async function attachQuestionImages<T extends Question>(questions: T[]): Promise<T[]> {
  if (!questions.length) return questions;
  const ids=questions.map((item)=>item.id);
  const baseIds=[...new Set(questions.map((item)=>item.baseTextId).filter((id):id is number=>typeof id==="number"))];
  const response=await getD1().prepare(`SELECT id, question_id AS questionId, base_text_id AS baseTextId, original_name AS originalName, mime_type AS mimeType, size_bytes AS sizeBytes, sort_order AS sortOrder, alt_text AS altText FROM media_assets WHERE state='active' AND (question_id IN (SELECT value FROM json_each(?)) OR base_text_id IN (SELECT value FROM json_each(?))) ORDER BY sort_order,id`).bind(JSON.stringify(ids),JSON.stringify(baseIds)).all<MediaAsset & {questionId:number|null;baseTextId:number|null}>();
  const rows=response.results??[];
  return questions.map((item)=>({
    ...item,
    images:rows.filter((media)=>media.questionId===item.id),
    baseTextImages:rows.filter((media)=>media.baseTextId!=null && media.baseTextId===item.baseTextId),
  }));
}

export async function deleteMediaAsset(id: number): Promise<boolean> {
  const db=getD1();
  const record=await db.prepare("SELECT object_key AS objectKey FROM media_assets WHERE id=? AND state IN ('active','deleting')").bind(id).first<{objectKey:string}>();
  if(!record)return false;
  await db.prepare("UPDATE media_assets SET state='deleting',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
  try {
    const { requestMediaObject }=await import("@/lib/server/r2-media");
    const response=await requestMediaObject(record.objectKey,"DELETE");
    if(!response.ok && response.status!==404)throw new Error("R2 não confirmou a remoção.");
  } catch {
    await db.prepare("UPDATE media_assets SET state='active' WHERE id=?").bind(id).run();
    throw new Error("A imagem não foi removida; tente novamente.");
  }
  await db.prepare("DELETE FROM media_assets WHERE id=? AND state='deleting'").bind(id).run();
  return true;
}

export async function removeOwnerMedia(owner:MediaOwner,id:number){
  const {column}=ownerColumns[owner];
  const response=await getD1().prepare(`SELECT id FROM media_assets WHERE ${column}=? ORDER BY id`).bind(id).all<{id:number}>();
  for(const item of response.results??[])await deleteMediaAsset(item.id);
}

export async function removeImportMedia(importId:number){
  const response=await getD1().prepare(`SELECT m.id FROM media_assets m WHERE m.candidate_id IN (SELECT id FROM import_candidates WHERE import_id=?) OR m.import_base_text_id IN (SELECT id FROM import_base_texts WHERE import_id=?) ORDER BY m.id`).bind(importId,importId).all<{id:number}>();
  for(const item of response.results??[])await deleteMediaAsset(item.id);
}
