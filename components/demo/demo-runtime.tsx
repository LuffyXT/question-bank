"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useI18n } from "@/components/providers/i18n-provider";
import { createDemoClient, installDemoInterceptor, type DemoClient } from "@/lib/demo/client";
import { createMemoryStorage, openDemoStorage } from "@/lib/demo/storage";
import { setDemoMediaResolver } from "@/lib/media-url";

// The interceptor must exist before any child component's effect calls fetch("/api/..."),
// and child effects run before parent effects. So it is installed synchronously, the first
// time this module renders in the browser, and the IndexedDB connection opens behind it:
// requests made meanwhile wait for the same promise. Only demo sessions render this
// component (AppShell, from the verified SSR session), so owner sessions are never patched.
let runtime: DemoClient | null = null;

function ensureDemoRuntime(): DemoClient | null {
  if (typeof window === "undefined") return null;
  if (runtime) return runtime;
  const client = openDemoStorage(window.indexedDB).catch(() => createMemoryStorage()).then((storage) => createDemoClient({ storage }));
  runtime = {
    handle: (request) => client.then((ready) => ready.handle(request)),
    reset: () => client.then((ready) => ready.reset()),
  };
  installDemoInterceptor(runtime, window);
  setDemoMediaResolver(async (id) => {
    const response = await runtime!.handle(new Request(new URL(`/api/media/${id}`, window.location.href)));
    return response.ok ? response.blob() : null;
  });
  return runtime;
}

/** Installs the local demo workspace. Renders nothing. */
export function DemoRuntime() {
  ensureDemoRuntime();
  return null;
}

/** "Reset demo": confirms, deletes this browser's workspace, seeds a clean one and reloads. */
export function DemoResetButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const reset = async () => {
    const client = ensureDemoRuntime();
    if (!client) return;
    setBusy(true);
    try {
      await client.reset();
      window.location.reload();
    } catch {
      setBusy(false);
    }
  };
  return (
    <>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label={t.shell.resetDemoLabel} data-demo-reset>
        <RotateCcw aria-hidden="true" />
        <span>{t.shell.resetDemo}</span>
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.shell.resetDemoTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.shell.resetDemoDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap">
            <AlertDialogCancel disabled={busy}>{t.shell.resetDemoCancel}</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void reset(); }} data-demo-reset-confirm>
              {busy ? t.shell.resetDemoBusy : t.shell.resetDemoConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
