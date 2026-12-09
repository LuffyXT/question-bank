// Address of an image for <img src> and for the enlarge link.
//
// Outside the demo it is always /api/media/:id (the browser fetches it from the
// server with the session cookie). In the demo, images live in the visitor's
// IndexedDB, and an <img> does not go through the intercepted fetch: DemoRuntime
// registers a resolver that reads the binary through the local workspace, and
// each image becomes an Object URL (blob:) cached here. Media IDs are never
// reused, so the per-ID cache never goes stale.

export const mediaPath = (id: number) => `/api/media/${id}`;

type Resolver = (id: number) => Promise<Blob | null>;
let resolver: Resolver | null = null;
const urls = new Map<number, string>();
const pending = new Set<number>();
const failed = new Set<number>();
const listeners = new Set<() => void>();
const notify = () => { for (const listener of listeners) listener(); };

export function setDemoMediaResolver(next: Resolver | null) {
  resolver = next;
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear(); pending.clear(); failed.clear();
  notify();
}

export function subscribeMedia(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Current src for an image: the server path outside the demo, a blob: URL in the
 * demo once it is loaded, and "" while it loads (or when it no longer exists).
 */
export function mediaSrc(id: number): string {
  if (!resolver) return mediaPath(id);
  const known = urls.get(id);
  if (known) return known;
  if (!pending.has(id) && !failed.has(id)) {
    pending.add(id);
    const current = resolver;
    current(id).then((blob) => {
      if (resolver !== current) return;
      if (blob) urls.set(id, URL.createObjectURL(blob)); else failed.add(id);
    }, () => { if (resolver === current) failed.add(id); }).finally(() => { pending.delete(id); notify(); });
  }
  return "";
}
