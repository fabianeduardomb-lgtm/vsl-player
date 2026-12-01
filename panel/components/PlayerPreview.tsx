"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { WORKER_URL } from "@/lib/client";

let loader: Promise<void> | null = null;
function loadPlayer() {
  loader ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${WORKER_URL}/player.js`;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("No se pudo cargar player.js"));
    document.head.appendChild(s);
  });
  return loader;
}

export type PreviewHandle = { start: (at: number) => void };

/** Live preview of the real embed, with unsaved settings and tracking disabled. */
export const PlayerPreview = forwardRef<PreviewHandle, { id: string; config: string; version: number; variant?: string }>(function PlayerPreview(
  { id, config, version, variant },
  ref,
) {
  const [ready, setReady] = useState(false);
  const el = useRef<HTMLElement & { start?: (at: number) => void }>(null);
  useImperativeHandle(ref, () => ({ start: (at) => el.current?.start?.(at) }), []);
  useEffect(() => {
    loadPlayer().then(() => setReady(true));
  }, []);
  if (!ready) return <div className="aspect-video rounded-md bg-black" />;
  // Remounting on every change restarts the player with the new settings.
  return <vsl-player ref={el} key={`${config}:${version}:${variant}`} video={id} config={config || undefined} variant={variant} notrack="" />;
});
