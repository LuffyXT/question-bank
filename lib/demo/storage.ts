// Local storage of the demo workspace, only in the visitor's browser.
//
// IndexedDB rather than localStorage: the state (questions, attempts, mock
// exams, imports) easily grows past a few MB, and uploaded images are binary
// Blobs. localStorage holds about 5 MB per origin, stores only strings (Base64
// inflates images by 33%) and is synchronous, blocking the page on every write.
// IndexedDB stores structured objects and Blobs natively, asynchronously, with
// a quota proportional to the disk.
//
// Database "banco-demo-workspace", two stores:
//   state  key "workspace" → DemoState (structured JSON)
//   blobs  key = media id → Blob of an image uploaded by the visitor
// When IndexedDB is missing or fails to open (restricted private mode, browser
// policy), it falls back to memory: the demo works but is lost on reload.

import type { DemoBlobStore } from "./workspace-core.ts";

export const DEMO_DB_NAME = "banco-demo-workspace";
const DB_VERSION = 1;
const STATE_STORE = "state";
const BLOB_STORE = "blobs";
const STATE_KEY = "workspace";

export interface DemoStorage {
  readonly kind: "indexeddb" | "memory";
  loadState(): Promise<unknown | null>;
  saveState(state: unknown): Promise<void>;
  readonly blobs: DemoBlobStore;
  /** Deletes the whole workspace (state and every image). */
  clear(): Promise<void>;
}

export function createMemoryStorage(): DemoStorage {
  let state: unknown | null = null;
  const blobs = new Map<number, Blob>();
  return {
    kind: "memory",
    async loadState() { return state === null ? null : structuredClone(state); },
    async saveState(next) { state = structuredClone(next); },
    blobs: {
      async get(id) { return blobs.get(id) ?? null; },
      async put(id, blob) { blobs.set(id, blob); },
      async delete(id) { blobs.delete(id); },
    },
    async clear() { state = null; blobs.clear(); },
  };
}

const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const finished = (transaction: IDBTransaction) => new Promise<void>((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  transaction.onerror = () => reject(transaction.error);
  transaction.onabort = () => reject(transaction.error ?? new Error("indexeddb_aborted"));
});

function openDatabase(factory: IDBFactory, name: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(name, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STATE_STORE)) db.createObjectStore(STATE_STORE);
      if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("indexeddb_blocked"));
  });
}

export async function createIndexedDbStorage(factory: IDBFactory, name = DEMO_DB_NAME): Promise<DemoStorage> {
  const db = await openDatabase(factory, name);
  // Another tab deleting or upgrading the database (Reset demo) closes this connection cleanly.
  db.onversionchange = () => db.close();
  const read = async <T>(store: string, key: IDBValidKey) => (await done(db.transaction(store, "readonly").objectStore(store).get(key)) as T | undefined) ?? null;
  const write = async (store: string, action: (objects: IDBObjectStore) => void) => {
    const transaction = db.transaction(store, "readwrite");
    action(transaction.objectStore(store));
    await finished(transaction);
  };
  return {
    kind: "indexeddb",
    loadState: () => read<unknown>(STATE_STORE, STATE_KEY),
    saveState: (state) => write(STATE_STORE, (objects) => { objects.put(state, STATE_KEY); }),
    blobs: {
      get: (id) => read<Blob>(BLOB_STORE, id),
      put: (id, blob) => write(BLOB_STORE, (objects) => { objects.put(blob, id); }),
      delete: (id) => write(BLOB_STORE, (objects) => { objects.delete(id); }),
    },
    async clear() {
      const transaction = db.transaction([STATE_STORE, BLOB_STORE], "readwrite");
      transaction.objectStore(STATE_STORE).clear();
      transaction.objectStore(BLOB_STORE).clear();
      await finished(transaction);
    },
  };
}

/** IndexedDB when the browser offers it, memory otherwise. */
export async function openDemoStorage(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<DemoStorage> {
  if (!factory) return createMemoryStorage();
  try {
    return await createIndexedDbStorage(factory);
  } catch {
    return createMemoryStorage();
  }
}
