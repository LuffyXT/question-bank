export function compareMediaKeys(databaseKeys:string[],storageKeys:string[]){
  const db=new Set(databaseKeys),r2=new Set(storageKeys);
  return {
    objectsWithoutMetadata:[...r2].filter((key)=>!db.has(key)),
    metadataWithoutObject:[...db].filter((key)=>!r2.has(key)),
  };
}
