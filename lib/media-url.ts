// Endereço de uma imagem para <img src> e para o link de ampliar.
//
// Fora da demo é sempre /api/media/:id (o navegador busca no servidor com o
// cookie da sessão). Na demo, as imagens moram no IndexedDB do visitante, e um
// <img> não passa pelo fetch interceptado: o DemoRuntime registra um resolvedor
// que lê o binário pelo workspace local, e cada imagem vira um Object URL
// (blob:) guardado aqui. IDs de mídia nunca são reaproveitados, então o cache
// por ID não fica desatualizado.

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

export const hasDemoMediaResolver = () => resolver !== null;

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
