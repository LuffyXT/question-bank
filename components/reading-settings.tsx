"use client";

import { useSyncExternalStore } from "react";
import { Check, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  defaultReadingPreferences,
  readingPreferencesStore,
  readingSizes,
  type ReadingFont,
  type ReadingSpacing,
} from "@/lib/reading-preferences";

export function useReadingPreferences() {
  return useSyncExternalStore(
    readingPreferencesStore.subscribe,
    readingPreferencesStore.getSnapshot,
    () => defaultReadingPreferences,
  );
}

export function ReadingSettings() {
  const preferences = useReadingPreferences();
  const fontOptions: { value: ReadingFont; label: string }[] = [
    { value: "comfortable", label: "Confortável" },
    { value: "serif", label: "Serifada" },
  ];
  const spacingOptions: { value: ReadingSpacing; label: string }[] = [
    { value: "compact", label: "Compacto" },
    { value: "comfortable", label: "Confortável" },
    { value: "wide", label: "Amplo" },
  ];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" aria-label="Ajustes de leitura" title="Ajustes de leitura" className="min-h-10 gap-2">
          <Type className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Leitura</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} aria-label="Ajustes de leitura" className="w-[min(19rem,calc(100vw-2rem))] max-h-[min(32rem,calc(100dvh-2rem))] overflow-y-auto">
        <div className="mb-4 flex items-center gap-2">
          <Type className="size-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Ajustes de leitura</h2>
        </div>
        <div className="space-y-5">
          <div role="group" aria-label="Tamanho do texto">
            <div className="mb-2 flex items-center justify-between text-xs font-medium">
              <span>Tamanho do texto</span><output aria-live="polite">{readingSizes[preferences.size]} px</output>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" className="min-h-10" aria-label="Diminuir tamanho do texto" disabled={preferences.size === 0} onClick={() => readingPreferencesStore.update({ size: (preferences.size - 1) as 0 | 1 | 2 | 3 })}>A−</Button>
              <Button variant={preferences.size === 1 ? "secondary" : "outline"} className="min-h-10" aria-label="Restaurar tamanho padrão" onClick={() => readingPreferencesStore.update({ size: 1 })}>A</Button>
              <Button variant="outline" className="min-h-10" aria-label="Aumentar tamanho do texto" disabled={preferences.size === 3} onClick={() => readingPreferencesStore.update({ size: (preferences.size + 1) as 0 | 1 | 2 | 3 })}>A+</Button>
            </div>
          </div>
          <fieldset>
            <legend className="mb-2 text-xs font-medium">Fonte de leitura</legend>
            <div className="grid grid-cols-2 gap-2">
              {fontOptions.map(({ value, label }) => <Button key={value} variant={preferences.font === value ? "secondary" : "outline"} aria-pressed={preferences.font === value} className="min-h-10 min-w-0 px-2 text-xs" onClick={() => readingPreferencesStore.update({ font: value })}>
                {label}{preferences.font === value ? <Check className="size-3.5" aria-hidden="true" /> : null}
              </Button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-xs font-medium">Espaçamento entre linhas</legend>
            <div className="grid grid-cols-3 gap-1.5">
              {spacingOptions.map(({ value, label }) => <Button key={value} variant={preferences.spacing === value ? "secondary" : "outline"} aria-pressed={preferences.spacing === value} className="min-h-10 min-w-0 gap-1 px-1.5 text-[11px]" onClick={() => readingPreferencesStore.update({ spacing: value })}>
                {label}{preferences.spacing === value ? <Check className="size-3" aria-hidden="true" /> : null}
              </Button>)}
            </div>
          </fieldset>
          <Button variant="ghost" size="sm" className="w-full border-t pt-3 text-xs" onClick={readingPreferencesStore.reset}>Restaurar padrão</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
