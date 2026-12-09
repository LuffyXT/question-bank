import type {MetaCatalog} from "@/lib/types";

const entries=new Map<string,{until:number;promise:Promise<MetaCatalog>}>();
const ttl=45_000;
// No imports (tests/client-meta.test.ts runs this file on its own): the locale comes from the
// <html lang> that I18nProvider maintains; outside the browser the original Portuguese applies.
function loadFailedMessage(){return typeof document!=="undefined"&&document.documentElement.lang==="en"?"Could not load the catalog entries.":"Não foi possível carregar os cadastros.";}
export function invalidateMeta(){entries.clear();}
if(typeof window!=="undefined")window.addEventListener("bank-meta-changed",invalidateMeta);

export function getMeta(includeInactive=false):Promise<MetaCatalog>{
  const key=includeInactive?"inactive":"active";
  const cached=entries.get(key);
  if(cached&&cached.until>Date.now())return cached.promise;
  const promise=fetch(`/api/meta${includeInactive?"?includeInactive=1":""}`,{cache:"no-store"}).then(async(response)=>{
    const payload=await response.json() as MetaCatalog & {error?:string};
    if(!response.ok||payload.error)throw new Error(payload.error||loadFailedMessage());
    return payload;
  }).catch((error)=>{if(entries.get(key)?.promise===promise)entries.delete(key);throw error;});
  entries.set(key,{until:Date.now()+ttl,promise});
  return promise;
}
