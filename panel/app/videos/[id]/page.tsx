"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { newHook, type PlayerConfig } from "player/config";
import { PlayerPreview, type PreviewHandle } from "@/components/PlayerPreview";
import { TimeInput } from "@/components/editor/fields";
import { Appearance, Autostart, Ctas, Embed, Headline, Hooks, Pixels, Resume, SecurityTab, Thumbs } from "@/components/editor/sections";
import { api, fmtTime, type Security, type Video } from "@/lib/client";

type Tab = "appearance" | "headline" | "autostart" | "thumbs" | "hooks" | "ctas" | "resume" | "pixels" | "security" | "embed";

const TABS: { id: Tab; label: string }[] = [
  { id: "appearance", label: "Apariencia" },
  { id: "headline", label: "Título" },
  { id: "autostart", label: "Auto-Start" },
  { id: "ctas", label: "Botones (CTA)" },
  { id: "thumbs", label: "Miniaturas" },
  { id: "hooks", label: "Ganchos" },
  { id: "resume", label: "Continuar viendo" },
  { id: "pixels", label: "Píxeles" },
  { id: "security", label: "Seguridad" },
  { id: "embed", label: "Código y ventas" },
];

export default function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<Video | null>(null);
  const [title, setTitle] = useState("");
  const [cfg, setCfg] = useState<PlayerConfig | null>(null);
  const [security, setSecurity] = useState<Security>({ domains: [], blockVpn: false });
  const [saved, setSaved] = useState("");
  const [tab, setTab] = useState<Tab>("appearance");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [previewVersion, setPreviewVersion] = useState(0);
  const [debounced, setDebounced] = useState("");
  const [jumpTo, setJumpTo] = useState(0);
  const preview = useRef<PreviewHandle>(null);
  // Coming from analytics with "add a hook here". Read once: effects run twice in dev.
  const [hookAt] = useState(() => (typeof window === "undefined" ? 0 : Number(new URLSearchParams(location.search).get("hook")) || 0));

  useEffect(() => {
    api<Video>(`/videos/${id}`).then((v) => {
      let config = v.config;
      if (hookAt > 0) {
        config = { ...config, hooks: [...config.hooks, newHook({ at: hookAt })] };
        setTab("hooks");
        history.replaceState(null, "", location.pathname);
      }
      setVideo(v);
      setTitle(v.title);
      setCfg(config);
      setSecurity(v.security);
      setSaved(JSON.stringify({ t: v.title, c: v.config, s: v.security }));
    });
  }, [id, hookAt]);

  const json = useMemo(() => (cfg ? JSON.stringify(cfg) : ""), [cfg]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(json), 400);
    return () => clearTimeout(t);
  }, [json]);

  const current = JSON.stringify({ t: title, c: cfg, s: security });
  const dirty = cfg != null && current !== saved;

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", h);
    return () => removeEventListener("beforeunload", h);
  }, [dirty]);

  if (!video || !cfg) return <p className="text-muted">Cargando…</p>;

  const set = (patch: Partial<PlayerConfig>) => setCfg({ ...cfg, ...patch });
  const props = { cfg, set, videoId: id, duration: video.duration };

  async function save() {
    setSaving(true);
    setError("");
    try {
      await api(`/videos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, config: cfg, security }),
      });
      setSaved(current);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  function resetPreview() {
    try {
      for (const k of Object.keys(localStorage)) if (k.endsWith(`:${id}`)) localStorage.removeItem(k);
    } catch {}
    setPreviewVersion((n) => n + 1);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="text-sm text-muted hover:text-text">
          ← Videos
        </Link>
        <input className="input max-w-md flex-1 text-base font-medium" value={title} onChange={(e) => setTitle(e.target.value)} />
        <span className="text-sm text-muted">{fmtTime(video.duration)}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href={`/videos/${id}/tests`} className="btn-ghost">
            Pruebas A/B
          </Link>
          <Link href={`/videos/${id}/analytics`} className="btn-ghost">
            Analytics
          </Link>
          <button className="btn-primary" disabled={!dirty || saving} onClick={save}>
            {saving ? "Guardando…" : dirty ? "Guardar cambios" : "Guardado"}
          </button>
        </div>
      </div>
      {error && <p className="text-sm text-red-400">No se pudo guardar: {error}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-panel p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-sm ${tab === t.id ? "bg-panel-2 text-text" : "text-muted hover:text-text"}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="card space-y-4 p-5">
            {tab === "appearance" && <Appearance {...props} />}
            {tab === "headline" && <Headline {...props} />}
            {tab === "autostart" && <Autostart {...props} />}
            {tab === "ctas" && <Ctas {...props} />}
            {tab === "thumbs" && <Thumbs {...props} />}
            {tab === "hooks" && <Hooks {...props} />}
            {tab === "resume" && <Resume {...props} />}
            {tab === "pixels" && <Pixels {...props} />}
            {tab === "security" && <SecurityTab security={security} onChange={setSecurity} />}
            {tab === "embed" && <Embed videoId={id} />}
          </div>
        </div>

        <div className="space-y-2 lg:sticky lg:top-4 lg:self-start">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted">Vista previa (sin guardar, no cuenta visitas)</span>
            <button className="text-muted underline-offset-2 hover:text-text hover:underline" onClick={resetPreview}>
              Reiniciar vista previa
            </button>
          </div>
          <div className="rounded-xl border border-line bg-white p-4 text-black">
            <PlayerPreview ref={preview} id={id} config={debounced} version={previewVersion} />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Probar desde</span>
            <div className="w-24">
              <TimeInput value={jumpTo} max={video.duration} onChange={setJumpTo} />
            </div>
            <button className="btn-ghost" onClick={() => preview.current?.start(jumpTo)}>
              ▶ Reproducir
            </button>
            {cfg.pitchAt > 0 && (
              <button className="btn-ghost" onClick={() => preview.current?.start(Math.max(0, cfg.pitchAt - 3))}>
                Ir al pitch
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
