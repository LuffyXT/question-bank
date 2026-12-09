"use client";

import { useSyncExternalStore } from "react";
import type { MediaAsset } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemoMode } from "@/components/demo/demo-mode-context";
import { mediaPath, mediaSrc, subscribeMedia } from "@/lib/media-url";

/**
 * Image src: /api/media/:id outside the demo; in the demo, a blob: URL read from this
 * browser's workspace (an <img> does not go through the intercepted fetch). During SSR
 * and hydration in the demo it stays empty, so the browser never asks the server for an
 * image that only exists locally.
 */
function useMediaSrc(id: number) {
  const demo = useDemoMode();
  return useSyncExternalStore(subscribeMedia, () => (demo ? mediaSrc(id) : mediaPath(id)), () => (demo ? "" : mediaPath(id)));
}

function GalleryImage({ image }: { image: MediaAsset }) {
  const { t } = useI18n();
  const src = useMediaSrc(image.id);
  const label = t.media.zoom(image.altText || t.media.noDescription);
  const className = "block max-w-full rounded-lg border bg-card p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
  if (!src) return <span className={className} aria-label={label} role="img" style={{ minHeight: "5rem", minWidth: "5rem" }} aria-busy="true" />;
  return <a href={src} target="_blank" rel="noopener noreferrer" className={className} aria-label={label}>
    {/* The remote image optimiser cannot fetch a private endpoint without the browser session. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img data-figure-paper src={src} alt={image.altText} loading="lazy" className="block max-h-80 max-w-full rounded object-contain" style={{ minHeight: "5rem" }} />
  </a>;
}

export function MediaGallery({ images, label }: { images?: MediaAsset[]; label?: string }) {
  const { t } = useI18n();
  if (!images?.length) return null;
  return <section aria-label={label ?? t.media.images} className="flex max-w-full flex-wrap gap-3">
    {images.map((image) => <GalleryImage key={image.id} image={image} />)}
  </section>;
}
