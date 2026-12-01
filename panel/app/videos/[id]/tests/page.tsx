"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { deepMerge, type PlayerConfig, type Variant } from "player/config";
import { Color, Field, ImageInput, NumberInput, Row, Select, Text, Toggle } from "@/components/editor/fields";
import { PlayerPreview } from "@/components/PlayerPreview";
import { api, fmtTime, money, pct, type Video } from "@/lib/client";

type Metric = "play_rate" | "pitch" | "cta" | "conversion";
type Type = "headline" | "autostart" | "speed" | "progress" | "thumb" | "video" | "custom";
type Arm = { loads: number; plays: number; clicks: number; pitch: number; conversions: number; revenue: number; avgWatch: number };
type Experiment = {
  id: string;
  name: string;
  type: Type;
  metric: Metric;
  variants: Variant[];
  status: "running" | "paused" | "done";
  winner: string | null;
  auto_apply: boolean;
  min_samples: number;
  created_at: number;
  ended_at: number | null;
  arms: Record<string, Arm>;
  probabilities: Record<string, number>;
  leader: string;
};

const METRICS: [Metric, string][] = [
  ["conversion", "Ventas (necesita webhook o página de gracias)"],
  ["cta", "Clics en el CTA"],
  ["pitch", "Llegar al pitch"],
  ["play_rate", "Play rate"],
];

const TYPES: [Type, string, string][] = [
  ["headline", "Títulos", "Prueba títulos encima del video. Métrica habitual: play rate."],
  ["autostart", "Auto-Start", "Prueba textos, colores o imágenes del aviso de autoplay. Métrica habitual: play rate."],
  ["speed", "Velocidad (Turbo)", "Prueba velocidades de reproducción. Métrica habitual: llegar al pitch o ventas."],
  ["progress", "Barra de progreso", "Prueba la barra normal contra la inteligente con distintas intensidades."],
  ["thumb", "Miniatura de carga", "Prueba portadas (solo se ven con Auto-Start desactivado)."],
  ["video", "Videos distintos", "Prueba versiones diferentes del VSL con un único código de inserción. Métrica habitual: ventas."],
  ["custom", "Personalizada (JSON)", "Cualquier combinación de ajustes del reproductor."],
];

const METRIC_LABEL: Record<Metric, string> = { conversion: "ventas", cta: "clics en CTA", pitch: "llegar al pitch", play_rate: "play rate" };

function success(a: Arm, m: Metric) {
  return m === "play_rate" ? a.plays : m === "pitch" ? a.pitch : m === "cta" ? a.clicks : a.conversions;
}

/** Fields each test type edits on a variant. */
function defaults(type: Type, base: PlayerConfig, i: number): Partial<PlayerConfig> {
  switch (type) {
    case "headline":
      return { headline: { ...base.headline, enabled: true, text: i ? "" : base.headline.text } };
    case "autostart":
      return { autostart: { ...base.autostart, enabled: true } };
    case "speed":
      return { speed: [1, 1.15, 1.25, 1.35][i] ?? 1.1 };
    case "progress":
      return { progress: i ? { mode: "smart", strength: 1.5 + i * 0.5 } : { mode: "linear", strength: 2 } };
    case "thumb":
      return { autostart: { ...base.autostart, enabled: false }, thumbs: { ...base.thumbs, load: { ...base.thumbs.load, enabled: true } } };
    default:
      return {};
  }
}

export default function TestsPage() {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<Video | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [experiments, setExperiments] = useState<Experiment[] | null>(null);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(() => {
    api<Experiment[]>(`/videos/${id}/experiments`).then(setExperiments);
  }, [id]);

  useEffect(() => {
    api<Video>(`/videos/${id}`).then(setVideo);
    api<Video[]>("/videos").then((vs) => setVideos(vs.filter((v) => v.status === "ready")));
    refresh();
  }, [id, refresh]);

  if (!video || !experiments) return <p className="text-muted">Cargando…</p>;
  const running = experiments.find((e) => e.status === "running");

  async function act(exp: Experiment, body: object) {
    await api(`/experiments/${exp.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    refresh();
    api<Video>(`/videos/${id}`).then(setVideo);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="text-sm text-muted hover:text-text">
          ← Videos
        </Link>
        <h1 className="text-xl font-semibold">Pruebas A/B · {video.title}</h1>
        <div className="ml-auto flex gap-2">
          <Link href={`/videos/${id}/analytics`} className="btn-ghost">
            Analytics
          </Link>
          <Link href={`/videos/${id}`} className="btn-ghost">
            Configurar
          </Link>
        </div>
      </div>

      <p className="max-w-3xl text-sm text-muted">
        El tráfico se reparte solo: las variantes que van ganando reciben más visitas (Thompson sampling). Cuando una supera el 95% de probabilidad de ser la mejor y todas
        tienen el mínimo de cargas, se declara ganadora y, si lo eliges, se aplica automáticamente. Solo corre una prueba por video a la vez.
      </p>

      {!creating && (
        <button className="btn-primary" onClick={() => setCreating(true)}>
          {running ? "Nueva prueba (detiene la actual)" : "Nueva prueba"}
        </button>
      )}
      {creating && (
        <NewTest
          video={video}
          videos={videos}
          onCancel={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            refresh();
          }}
        />
      )}

      {experiments.length === 0 && !creating && <p className="py-8 text-center text-muted">Todavía no hay pruebas.</p>}

      {experiments.map((e) => (
        <ExperimentCard key={e.id} exp={e} onAction={(b) => act(e, b)} onDelete={async () => {
          if (!confirm("¿Borrar esta prueba? Las visitas siguen en analytics.")) return;
          await api(`/experiments/${e.id}`, { method: "DELETE" });
          refresh();
        }} />
      ))}
    </div>
  );
}

function ExperimentCard({ exp, onAction, onDelete }: { exp: Experiment; onAction: (b: object) => void; onDelete: () => void }) {
  const totalLoads = Object.values(exp.arms).reduce((a, x) => a + x.loads, 0);
  const statusLabel = exp.status === "running" ? "En curso" : exp.winner ? "Terminada con ganadora" : "Detenida";
  return (
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <div className="font-medium">{exp.name}</div>
          <div className="text-xs text-muted">
            {TYPES.find((t) => t[0] === exp.type)?.[1]} · objetivo: {METRIC_LABEL[exp.metric]} · mínimo {exp.min_samples} cargas por variante ·{" "}
            {new Date(exp.created_at).toLocaleDateString("es")}
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${exp.status === "running" ? "bg-blue-500/15 text-blue-300" : exp.winner ? "bg-green-500/15 text-green-300" : "bg-panel-2 text-muted"}`}
        >
          {exp.status === "running" ? "● " : exp.winner ? "✓ " : ""}
          {statusLabel}
        </span>
        <div className="ml-auto flex gap-2">
          {exp.status === "running" && (
            <button className="btn-ghost" onClick={() => onAction({ action: "stop" })}>
              Detener
            </button>
          )}
          <button className="btn-ghost text-muted" onClick={onDelete}>
            Borrar
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="pb-2 font-normal">Variante</th>
              <th className="pb-2 text-right font-normal">Cargas</th>
              <th className="pb-2 text-right font-normal">Play rate</th>
              <th className="pb-2 text-right font-normal">Al pitch</th>
              <th className="pb-2 text-right font-normal">CTA</th>
              <th className="pb-2 text-right font-normal">Ventas</th>
              <th className="pb-2 text-right font-normal">Ingresos</th>
              <th className="pb-2 text-right font-normal">Tasa objetivo</th>
              <th className="pb-2 text-right font-normal">Prob. de ser la mejor</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {exp.variants.map((v) => {
              const a = exp.arms[v.id];
              const prob = exp.probabilities[v.id] ?? 0;
              const isWinner = exp.winner === v.id;
              return (
                <tr key={v.id} className="border-t border-line">
                  <td className="py-2 pr-2">
                    <div className="font-medium">
                      {isWinner && "🏆 "}
                      {v.name}
                    </div>
                  </td>
                  <td className="py-2 text-right tabular-nums">{a.loads.toLocaleString("es")}</td>
                  <td className="py-2 text-right tabular-nums">{a.loads ? pct(a.plays / a.loads) : "—"}</td>
                  <td className="py-2 text-right tabular-nums">{a.loads ? pct(a.pitch / a.loads) : "—"}</td>
                  <td className="py-2 text-right tabular-nums">{a.clicks.toLocaleString("es")}</td>
                  <td className="py-2 text-right tabular-nums">{a.conversions.toLocaleString("es")}</td>
                  <td className="py-2 text-right tabular-nums">{money(a.revenue)}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{a.loads ? pct(success(a, exp.metric) / a.loads, 2) : "—"}</td>
                  <td className="py-2 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="h-1.5 w-20 rounded-full bg-line">
                        <div className="h-full rounded-full bg-[#3987e5]" style={{ width: `${prob * 100}%` }} />
                      </div>
                      <span className="w-12 tabular-nums">{pct(prob, 0)}</span>
                    </div>
                  </td>
                  <td className="py-2 pl-2 text-right">
                    {exp.status === "running" && (
                      <button className="text-xs text-muted hover:text-text" onClick={() => confirm(`¿Elegir "${v.name}" como ganadora y aplicarla?`) && onAction({ action: "winner", winner: v.id })}>
                        Elegir ganadora
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {exp.status === "running" && totalLoads < exp.min_samples * exp.variants.length && (
        <p className="text-xs text-muted">
          Faltan datos: {totalLoads.toLocaleString("es")} de {(exp.min_samples * exp.variants.length).toLocaleString("es")} cargas mínimas. Mientras tanto, no saques conclusiones.
        </p>
      )}
    </div>
  );
}

// ---------- creation ----------

type Draft = { id: string; name: string; patch: Partial<PlayerConfig>; videoId?: string; json?: string };

function NewTest({ video, videos, onCancel, onCreated }: { video: Video; videos: Video[]; onCancel: () => void; onCreated: () => void }) {
  const base = video.config;
  const [type, setType] = useState<Type>("headline");
  const [metric, setMetric] = useState<Metric>("play_rate");
  const [name, setName] = useState("");
  const [minSamples, setMinSamples] = useState(300);
  const [autoApply, setAutoApply] = useState(true);
  const [variants, setVariants] = useState<Draft[]>([]);
  const [preview, setPreview] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const make = (i: number): Draft => ({
      id: `v${i}`,
      name: i === 0 ? "Original" : `Variante ${String.fromCharCode(65 + i - 1)}`,
      patch: defaults(type, base, i),
      videoId: type === "video" ? (i === 0 ? video.id : "") : undefined,
      json: "{}",
    });
    setVariants([make(0), make(1)]);
    setMetric(type === "headline" || type === "autostart" || type === "thumb" ? "play_rate" : type === "speed" || type === "progress" ? "pitch" : "conversion");
    setName(TYPES.find((t) => t[0] === type)![1]);
    setPreview(0);
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (i: number, d: Partial<Draft>) => setVariants(variants.map((v, j) => (j === i ? { ...v, ...d } : v)));
  const patch = (i: number, p: Partial<PlayerConfig>) => update(i, { patch: { ...variants[i].patch, ...p } });

  async function create() {
    setError("");
    const out: Variant[] = [];
    for (const v of variants) {
      let p = v.patch;
      if (type === "custom") {
        try {
          p = JSON.parse(v.json || "{}");
        } catch {
          setError(`El JSON de "${v.name}" no es válido`);
          return;
        }
      }
      if (type === "video" && !v.videoId) {
        setError(`Elige un video para "${v.name}"`);
        return;
      }
      out.push({ id: v.id, name: v.name, patch: p, videoId: type === "video" ? v.videoId : undefined });
    }
    setSaving(true);
    try {
      await api(`/videos/${video.id}/experiments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, type, metric, variants: out, auto_apply: autoApply, min_samples: minSamples }),
      });
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const pv = variants[preview];
  const previewCfg = pv && type !== "video" ? JSON.stringify(deepMerge(base, type === "custom" ? safeJson(pv.json) : pv.patch)) : "";

  return (
    <div className="card space-y-5 p-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Field label="Qué quieres probar" hint={TYPES.find((t) => t[0] === type)?.[2]}>
            <Select value={type} options={TYPES.map(([v, l]) => [v, l] as [Type, string])} onChange={setType} />
          </Field>
          <Row>
            <Field label="Nombre">
              <Text value={name} onChange={setName} />
            </Field>
            <Field label="Objetivo (métrica)">
              <Select value={metric} options={METRICS} onChange={setMetric} />
            </Field>
          </Row>
          <Row>
            <Field label="Mínimo de cargas por variante" hint="Con poco tráfico, el ganador puede ser casualidad.">
              <NumberInput value={minSamples} min={50} step={50} onChange={setMinSamples} />
            </Field>
          </Row>
          <Toggle label="Aplicar automáticamente la ganadora al terminar" checked={autoApply} onChange={setAutoApply} />
        </div>
        {type !== "video" && pv && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">Vista previa de</span>
              {variants.map((v, i) => (
                <button key={v.id} onClick={() => setPreview(i)} className={`rounded-md px-2 py-1 ${i === preview ? "bg-panel-2 text-text" : "text-muted"}`}>
                  {v.name}
                </button>
              ))}
            </div>
            <div className="rounded-xl border border-line bg-white p-4 text-black">
              <PlayerPreview id={video.id} config={previewCfg} version={preview} />
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {variants.map((v, i) => (
          <div key={v.id} className="space-y-3 rounded-lg border border-line p-4">
            <div className="flex items-center gap-2">
              <div className="w-56">
                <Text value={v.name} onChange={(n) => update(i, { name: n })} />
              </div>
              {i === 0 && <span className="text-xs text-muted">Control: la configuración actual</span>}
              {i > 1 && (
                <button className="ml-auto text-sm text-muted hover:text-red-400" onClick={() => setVariants(variants.filter((_, j) => j !== i))}>
                  Quitar
                </button>
              )}
            </div>
            <VariantFields type={type} i={i} draft={v} base={base} video={video} videos={videos} patch={(p) => patch(i, p)} update={(d) => update(i, d)} />
          </div>
        ))}
        {variants.length < 6 && (
          <button
            className="btn-ghost"
            onClick={() => {
              const i = variants.length;
              setVariants([...variants, { id: `v${i}`, name: `Variante ${String.fromCharCode(65 + i - 1)}`, patch: defaults(type, base, i), videoId: type === "video" ? "" : undefined, json: "{}" }]);
            }}
          >
            + Añadir variante
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={saving} onClick={create}>
          {saving ? "Creando…" : "Iniciar prueba"}
        </button>
        <button className="btn-ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function VariantFields({
  type,
  i,
  draft,
  base,
  video,
  videos,
  patch,
  update,
}: {
  type: Type;
  i: number;
  draft: Draft;
  base: PlayerConfig;
  video: Video;
  videos: Video[];
  patch: (p: Partial<PlayerConfig>) => void;
  update: (d: Partial<Draft>) => void;
}) {
  const p = draft.patch;
  switch (type) {
    case "headline": {
      const h = { ...base.headline, ...p.headline };
      return (
        <Row>
          <Field label="Título">
            <Text value={h.text} onChange={(text) => patch({ headline: { ...h, text, enabled: !!text } })} placeholder={i === 0 ? "(vacío = sin título)" : ""} />
          </Field>
          <Field label="Subtítulo">
            <Text value={h.sub} onChange={(sub) => patch({ headline: { ...h, sub } })} />
          </Field>
        </Row>
      );
    }
    case "autostart": {
      const a = { ...base.autostart, ...p.autostart };
      return (
        <div className="space-y-3">
          <Row>
            <Field label="Texto">
              <Text value={a.text} onChange={(text) => patch({ autostart: { ...a, text } })} />
            </Field>
            <Field label="Texto secundario">
              <Text value={a.subtext} onChange={(subtext) => patch({ autostart: { ...a, subtext } })} />
            </Field>
          </Row>
          <Row>
            <Color label="Fondo" value={a.bg} onChange={(bg) => patch({ autostart: { ...a, bg } })} />
            <Color label="Texto" value={a.fg} onChange={(fg) => patch({ autostart: { ...a, fg } })} />
          </Row>
          <Field label="Imagen propia (opcional)">
            <ImageInput videoId={video.id} value={a.image} onChange={(image) => patch({ autostart: { ...a, image } })} />
          </Field>
        </div>
      );
    }
    case "speed":
      return (
        <div className="w-40">
          <Select
            value={p.speed ?? base.speed}
            options={[1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5].map((s) => [s, `${s}x`] as [number, string])}
            onChange={(speed) => patch({ speed })}
          />
        </div>
      );
    case "progress": {
      const pr = { ...base.progress, ...p.progress };
      return (
        <Row>
          <Field label="Tipo">
            <Select
              value={pr.mode}
              options={[
                ["linear", "Normal"],
                ["smart", "Inteligente"],
              ]}
              onChange={(mode) => patch({ progress: { ...pr, mode } })}
            />
          </Field>
          {pr.mode === "smart" && (
            <Field label={`Intensidad ${pr.strength.toFixed(1)}`}>
              <input type="range" min={1.2} max={4} step={0.1} className="w-full" value={pr.strength} onChange={(e) => patch({ progress: { ...pr, strength: Number(e.target.value) } })} />
            </Field>
          )}
        </Row>
      );
    }
    case "thumb": {
      const th = { ...base.thumbs, ...p.thumbs };
      const load = th.load;
      const set = (q: Partial<typeof load>) => patch({ thumbs: { ...th, load: { ...load, ...q, enabled: true } } });
      return (
        <div className="space-y-3">
          <Field label="Imagen de portada">
            <ImageInput videoId={video.id} value={load.image} onChange={(image) => set({ image })} />
          </Field>
          <Row>
            <Field label="Título">
              <Text value={load.title} onChange={(title) => set({ title })} />
            </Field>
            <Field label="Botón">
              <Text value={load.buttonText} onChange={(buttonText) => set({ buttonText })} />
            </Field>
          </Row>
        </div>
      );
    }
    case "video":
      return (
        <Field label="Video">
          <select className="input" value={draft.videoId ?? ""} onChange={(e) => update({ videoId: e.target.value })}>
            <option value="">Elige un video…</option>
            {videos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.title} ({fmtTime(v.duration)}){v.id === video.id ? " · este video" : ""}
              </option>
            ))}
          </select>
        </Field>
      );
    case "custom":
      return (
        <Field label="Ajustes a cambiar (JSON parcial de la configuración)" hint='Ejemplo: {"speed": 1.2, "progress": {"mode": "smart"}}'>
          <textarea className="input min-h-24 font-mono text-xs" value={draft.json} onChange={(e) => update({ json: e.target.value })} />
        </Field>
      );
  }
}

function safeJson(s?: string) {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
}
