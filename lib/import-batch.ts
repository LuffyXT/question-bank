// Keep an invocation below D1's 50-query Free-plan budget even when a
// candidate has all catalog fields, alternatives and an attached base text.
export const IMPORT_BATCH_SIZE = 2;

export type ImportBatchResult = {id:number;ok:boolean;state?:string;reason?:string};
export type ImportBatchResponse = {results?:Array<{id:number;ok?:boolean;state?:string;reason?:string}>;error?:string};

export function groupBatchFailures(results:ImportBatchResult[]) {
  const groups=new Map<string,number[]>();
  for(const item of results.filter((row)=>!row.ok)){
    const reason=item.reason||"Falha não identificada.";
    groups.set(reason,[...(groups.get(reason)??[]),item.id]);
  }
  return [...groups].map(([reason,ids])=>({reason,ids}));
}

/** Process independent batches in order; never turn an ambiguous transport
 * failure into an individual validation error or retry a possibly committed write. */
export async function runImportBatches<T extends {id:number}>(
  items:T[],
  send:(chunk:T[])=>Promise<{status:number;payload:ImportBatchResponse}>,
  onChunk?:(results:ImportBatchResult[])=>void,
):Promise<ImportBatchResult[]> {
  const collected:ImportBatchResult[]=[];
  for(let index=0;index<items.length;index+=IMPORT_BATCH_SIZE){
    const chunk=items.slice(index,index+IMPORT_BATCH_SIZE);
    let results:ImportBatchResult[];
    try {
      let response=await send(chunk);
      // 429 is a definite rejection before the route ran. One bounded retry.
      if(response.status===429)response=await send(chunk);
      const returned=new Map((response.payload.results??[]).map((row)=>[row.id,row]));
      results=chunk.map(({id})=>{
        const row=returned.get(id);
        if(row)return {id,ok:row.ok??!row.reason,state:row.state,reason:row.reason};
        return {id,ok:false,reason:response.payload.error||`O sublote não retornou resultado (HTTP ${response.status}). Verifique o estado salvo antes de tentar novamente.`};
      });
    } catch {
      results=chunk.map(({id})=>({id,ok:false,reason:"A comunicação do sublote falhou; a gravação pode ter ocorrido. Atualize e confira antes de tentar novamente."}));
    }
    collected.push(...results);
    onChunk?.(results);
  }
  return collected;
}
