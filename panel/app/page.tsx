"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtTime, money, pct, WORKER_URL, type Video } from "@/lib/client";

type Job = { id: string; stage: "transcoding" | "publishing" | "done" | "error"; progress: number; error?: string };
type Overview = Record<string, { loads: number; plays: number; clicks: number; conversions: number; revenue: number; currency?: string }>;
type Sort = "recent" | "revenue" | "plays" | "conversion";
type Upload = { key: number; name: string; progress: number; error?: string };

const STAGE: Record<Job["stage"], string> = {
  transcoding: "Convirtiendo",
  publishing: "Publicando",
  done: "Listo",
  error: "Error",
};

export default function Home() {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [overview, setOverview] = useState<Overview>({});
  const [sort, setSort] = useState<Sort>("recent");
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setVideos(await api<Video[]>("/videos"));
      setOverview((await api<{ videos: Overview }>(`/overview?from=${Date.now() - 7 * 86400_000}`)).videos);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Poll transcoding jobs while any video is processing.
  const processing = videos?.some((v) => v.status === "processing") ?? false;
  useEffect(() => {
    if (!processing) return;
    const tick = async () => {
      const list: Job[] = await fetch("/api/jobs").then((r) => r.json());
      setJobs(Object.fromEntries(list.map((j) => [j.id, j])));
      if (list.some((j) => j.stage === "done" || j.stage === "error")) refresh();
    };
    tick();
    const t = setInterval(tick, 1500);
    return () => clearInterval(t);
  }, [processing, refresh]);

  function upload(file: File) {
    const key = Date.now() + Math.random();
    setUploads((u) => [...u, { key, name: file.name, progress: 0 }]);
    const update = (patch: Partial<Upload>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    const title = file.name.replace(/\.[^.]+$/, "");
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/upload?title=${encodeURIComponent(title)}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && update({ progress: e.loaded / e.total });
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploads((u) => u.filter((x) => x.key !== key));
        refresh();
      } else update({ error: xhr.responseText || `Error ${xhr.status}` });
    };
    xhr.onerror = () => update({ error: "Fallo de red" });
    xhr.send(file);
  }

  function onFiles(files: FileList | null) {
    for (const f of Array.from(files ?? [])) if (f.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|m4v)$/i.test(f.name)) upload(f);
  }

  const sorted = [...(videos ?? [])].sort((a, b) => {
    const A = overview[a.id];
    const B = overview[b.id];
    if (sort === "revenue") return (B?.revenue ?? 0) - (A?.revenue ?? 0);
    if (sort === "plays") return (B?.plays ?? 0) - (A?.plays ?? 0);
    if (sort === "conversion") return (B && B.loads ? B.conversions / B.loads : 0) - (A && A.loads ? A.conversions / A.loads : 0);
    return b.created_at - a.created_at;
  });

  async function remove(v: Video) {
    if (!confirm(`¿Eliminar "${v.title}"? Se borran el video y sus estadísticas.`)) return;
    await api(`/videos/${v.id}`, { method: "DELETE" });
    refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Videos</h1>
          <p className="text-sm text-muted">Sube un video, configúralo y pega el código en tu página. Métricas de los últimos 7 días.</p>
        </div>
        <button className="btn-primary" onClick={() => input.current?.click()}>
          Subir video
        </button>
        <input ref={input} type="file" accept="video/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFiles(e.dataTransfer.files);
        }}
        onClick={() => input.current?.click()}
        className={`card cursor-pointer border-dashed p-6 text-center text-sm text-muted transition-colors ${dragging ? "border-accent bg-panel-2" : ""}`}
      >
        Arrastra aquí tus videos (MP4, MOV, MKV, WEBM) o haz clic para elegirlos
      </div>

      {uploads.map((u) => (
        <div key={u.key} className="card p-4">
          <div className="mb-2 flex justify-between text-sm">
            <span className="truncate">{u.name}</span>
            <span className="text-muted">{u.error ? "Error" : `Subiendo ${Math.round(u.progress * 100)}%`}</span>
          </div>
          {u.error ? <p className="text-sm text-red-400">{u.error}</p> : <Progress value={u.progress} />}
        </div>
      ))}

      {loadError && (
        <div className="card border-red-900 p-4 text-sm text-red-300">
          No se pudo conectar con el Worker en {WORKER_URL}. ¿Está corriendo <code>pnpm dev:worker</code>?
          <div className="mt-1 text-xs text-muted">{loadError}</div>
        </div>
      )}

      {videos && videos.length === 0 && <p className="py-10 text-center text-muted">Todavía no hay videos.</p>}

      {videos && videos.length > 1 && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted">Ordenar por</span>
          <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="recent">Más recientes</option>
            <option value="revenue">Ingresos (7 días)</option>
            <option value="plays">Plays (7 días)</option>
            <option value="conversion">Tasa de conversión (7 días)</option>
          </select>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((v) => {
          const job = jobs[v.id];
          const o = overview[v.id];
          return (
            <div key={v.id} className="card overflow-hidden">
              <div className="relative aspect-video bg-black">
                {v.status === "ready" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${WORKER_URL}/v/${v.id}/poster.jpg`} alt="" className="h-full w-full object-contain" />
                )}
                {v.status === "processing" && (
                  <div className="absolute inset-0 grid place-items-center p-6">
                    <div className="w-full space-y-2 text-center text-sm">
                      <div>{job ? `${STAGE[job.stage]} ${Math.round(job.progress * 100)}%` : "Procesando…"}</div>
                      <Progress value={job?.progress ?? 0} />
                    </div>
                  </div>
                )}
                {v.status === "error" && (
                  <div className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-red-300">{v.error ?? "Error al procesar"}</div>
                )}
                {v.status === "ready" && (
                  <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-xs">{fmtTime(v.duration)}</span>
                )}
              </div>
              <div className="space-y-3 p-4">
                <div className="truncate font-medium" title={v.title}>
                  {v.title}
                </div>
                {v.status === "ready" && (
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      ["Plays", (o?.plays ?? 0).toLocaleString("es")],
                      ["Play rate", o?.loads ? pct(o.plays / o.loads, 0) : "—"],
                      ["Ventas", (o?.conversions ?? 0).toLocaleString("es")],
                      ["Ingresos", money(o?.revenue ?? 0, o?.currency ?? "USD")],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-md bg-panel-2 px-1 py-1.5">
                        <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
                        <div className="text-[11px] text-muted">{label}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Link href={`/videos/${v.id}`} className={`btn-ghost ${v.status !== "ready" ? "pointer-events-none opacity-50" : ""}`}>
                    Configurar
                  </Link>
                  <Link href={`/videos/${v.id}/analytics`} className={`btn-ghost ${v.status !== "ready" ? "pointer-events-none opacity-50" : ""}`}>
                    Analytics
                  </Link>
                  <Link href={`/videos/${v.id}/tests`} className={`btn-ghost ${v.status !== "ready" ? "pointer-events-none opacity-50" : ""}`}>
                    A/B
                  </Link>
                  <button className="btn-ghost ml-auto text-muted" onClick={() => remove(v)} aria-label="Eliminar">
                    Eliminar
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Progress({ value }: { value: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-line">
      <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}
