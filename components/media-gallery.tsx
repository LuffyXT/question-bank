import type { MediaAsset } from "@/lib/types";
import { useI18n } from "@/components/i18n-provider";

export function MediaGallery({images,label}:{images?:MediaAsset[];label?:string}){
  const { t } = useI18n();
  if(!images?.length)return null;
  return <section aria-label={label ?? t.media.images} className="flex max-w-full flex-wrap gap-3">
    {images.map((image)=><a key={image.id} href={`/api/media/${image.id}`} target="_blank" rel="noopener noreferrer" className="block max-w-full rounded-lg border bg-card p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label={t.media.zoom(image.altText||t.media.noDescription)}>
      {/* O otimizador remoto não pode buscar um endpoint privado sem a sessão do navegador. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/media/${image.id}`} alt={image.altText} loading="lazy" className="block max-h-80 max-w-full rounded object-contain" style={{minHeight:"5rem"}} />
    </a>)}
  </section>;
}
