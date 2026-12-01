"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, fmtTime, money, pct, type Video } from "@/lib/client";

type Row = { key: string; loads: number; plays: number; clicks: number };
type Stats = {
  duration: number;
  pitchAt: number;
  summary: {
    loads: number;
    plays: number;
    clicks: number;
    ends: number;
    visitors: number;
    pitch: number;
    avg_watch: number | null;
    conversions: number;
    revenue: number;
    currency: string | null;
  };
  retention: { t: number; pct: number }[];
  drops: { t: number; drop: number }[];
  countries: Row[];
  devices: Row[];
  browsers: Row[];
  daily: { day: string; loads: number; plays: number; conversions: number; revenue: number }[];
};
type Sale = { id: string; amount: number; currency: string; platform: string; created_at: number };

const SERIES = "#3987e5"; // validated against the panel surface (dark)

const RANGES = [
  { id: "1", label: "Hoy", days: 1 },
  { id: "7", label: "7 días", days: 7 },
  { id: "30", label: "30 días", days: 30 },
  { id: "90", label: "90 días", days: 90 },
];

const DEVICE: Record<string, string> = { desktop: "Computadora", mobile: "Móvil", tablet: "Tablet" };

export default function AnalyticsPage() {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<Video | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("30");
  const [filters, setFilters] = useState({ country: "", device: "", browser: "" });
  const [includeVpn, setIncludeVpn] = useState(false);
  // Options come from the unfiltered breakdown so choosing one filter doesn't empty the others.
  const [options, setOptions] = useState<{ country: string[]; device: string[]; browser: string[] }>({ country: [], device: [], browser: [] });

  useEffect(() => {
    api<Video>(`/videos/${id}`).then(setVideo);
    api<Sale[]>(`/videos/${id}/conversions`).then(setSales);
  }, [id]);

  useEffect(() => {
    const days = RANGES.find((r) => r.id === range)!.days;
    const from = days === 1 ? new Date().setHours(0, 0, 0, 0) : Date.now() - days * 86400_000;
    const q = new URLSearchParams({ from: String(from), to: String(Date.now()) });
    for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v);
    if (includeVpn) q.set("vpn", "1");
    setLoading(true);
    api<Stats>(`/videos/${id}/stats?${q}`)
      .then((s) => {
        setStats(s);
        if (!filters.country && !filters.device && !filters.browser)
          setOptions({ country: s.countries.map((r) => r.key), device: s.devices.map((r) => r.key), browser: s.browsers.map((r) => r.key) });
      })
      .finally(() => setLoading(false));
  }, [id, range, filters, includeVpn]);

  const markers = useMemo(() => {
    const m: { t: number; label: string }[] = [];
    if (stats?.pitchAt) m.push({ t: stats.pitchAt, label: "Pitch" });
    for (const c of video?.config.ctas ?? []) if (c.at !== stats?.pitchAt) m.push({ t: c.at, label: "CTA" });
    return m;
  }, [stats, video]);

  const s = stats?.summary;
  const currency = s?.currency ?? sales[0]?.currency ?? "USD";
  const playRate = s && s.loads ? s.plays / s.loads : 0;
  const engagement = s && stats && s.avg_watch != null ? s.avg_watch / stats.duration : 0;
  const ctr = s && s.plays ? s.clicks / s.plays : 0;
  const convRate = s && s.loads ? s.conversions / s.loads : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="text-sm text-muted hover:text-text">
          ← Videos
        </Link>
        <h1 className="text-xl font-semibold">{video?.title ?? "…"}</h1>
        <div className="ml-auto flex gap-2">
          <Link href={`/videos/${id}/tests`} className="btn-ghost">
            Pruebas A/B
          </Link>
          <Link href={`/videos/${id}`} className="btn-ghost">
            Configurar
          </Link>
        </div>
      </div>

      {/* Filters: one row, scoping everything below */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line bg-panel p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              className={`rounded-md px-3 py-1.5 text-sm ${range === r.id ? "bg-panel-2 font-medium text-text" : "text-muted hover:text-text"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Filter label="País" value={filters.country} options={options.country} onChange={(country) => setFilters({ ...filters, country })} />
        <Filter
          label="Dispositivo"
          value={filters.device}
          options={options.device}
          format={(k) => DEVICE[k] ?? k}
          onChange={(device) => setFilters({ ...filters, device })}
        />
        <Filter label="Navegador" value={filters.browser} options={options.browser} onChange={(browser) => setFilters({ ...filters, browser })} />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" className="accent-[var(--accent)]" checked={includeVpn} onChange={(e) => setIncludeVpn(e.target.checked)} />
          Incluir VPN / centros de datos
        </label>
      </div>

      {!stats || !s ? (
        <p className="text-muted">Cargando…</p>
      ) : (
        <div className={`space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Cargas" value={s.loads.toLocaleString("es")} hint={`${s.visitors.toLocaleString("es")} visitantes únicos`} />
            <Stat label="Play rate" value={pct(playRate)} hint={`${s.plays.toLocaleString("es")} plays con sonido`} />
            <Stat label="Engagement" value={pct(engagement)} hint={`Promedio ${fmtTime(s.avg_watch ?? 0)} vistos`} />
            <Stat
              label="Vieron el pitch"
              value={s.plays && stats.pitchAt ? pct(s.pitch / s.plays) : "—"}
              hint={stats.pitchAt ? `de los plays, en ${fmtTime(stats.pitchAt)}` : "Define el segundo del pitch en Apariencia"}
            />
            <Stat label="Clics en CTA" value={s.clicks.toLocaleString("es")} hint={`${pct(ctr)} de los plays`} />
            <Stat label="Ventas" value={s.conversions.toLocaleString("es")} hint={`${pct(convRate, 2)} de las cargas`} />
            <Stat label="Ingresos" value={money(s.revenue, currency)} hint={s.conversions ? `Ticket medio ${money(s.revenue / s.conversions, currency)}` : "Sin ventas"} />
            <Stat label="Ingreso por carga" value={s.loads ? `${(s.revenue / s.loads).toFixed(2)} ${currency}` : "—"} hint="Ingresos / cargas del video" />
          </div>

          <div className="card p-5">
            <h2 className="mb-3 font-medium">Embudo</h2>
            <Funnel
              steps={[
                { label: "Cargaron el video", n: s.loads },
                { label: "Dieron play", n: s.plays },
                ...(stats.pitchAt ? [{ label: `Llegaron al pitch (${fmtTime(stats.pitchAt)})`, n: s.pitch }] : []),
                { label: "Clic en el CTA", n: s.clicks },
                { label: "Compraron", n: s.conversions },
              ]}
            />
          </div>

          <div className="card p-5">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-medium">Retención</h2>
              <span className="text-xs text-muted">% de quienes dieron play que siguen viendo en cada momento</span>
            </div>
            {s.plays ? (
              <>
                <RetentionChart data={stats.retention} duration={stats.duration} markers={markers} />
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  {[0.25, 0.5, 0.75, 1].map((q) => {
                    const t = Math.floor(stats.duration * q * 0.999);
                    const point = stats.retention.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), stats.retention[0]);
                    return (
                      <div key={q} className="rounded-lg bg-panel-2 px-3 py-2">
                        <div className="text-muted">
                          Al {q * 100}% ({fmtTime(t)})
                        </div>
                        <div className="font-semibold tabular-nums">{pct(point.pct)}</div>
                      </div>
                    );
                  })}
                </div>
                {stats.drops.length > 0 && (
                  <div className="mt-4">
                    <div className="mb-2 text-sm font-medium">Mayores puntos de abandono</div>
                    <div className="flex flex-wrap gap-2">
                      {stats.drops.map((d) => (
                        <Link key={d.t} href={`/videos/${id}?hook=${d.t}`} className="btn-ghost text-xs">
                          {fmtTime(d.t)} · pierde {pct(d.drop)} → Añadir gancho
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <Empty />
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="mb-3 font-medium">Plays por día</h2>
              {stats.daily.length ? (
                <DailyChart data={stats.daily.map((d) => ({ day: d.day, value: d.plays, sub: `${d.loads.toLocaleString("es")} cargas` }))} unit="plays" />
              ) : (
                <Empty />
              )}
            </div>
            <div className="card p-5">
              <h2 className="mb-3 font-medium">Ventas por día</h2>
              {s.conversions ? (
                <DailyChart data={stats.daily.map((d) => ({ day: d.day, value: d.conversions, sub: money(d.revenue, currency) }))} unit="ventas" />
              ) : (
                <p className="py-10 text-center text-sm text-muted">Aún no hay ventas. Configura el webhook o el código de la página de gracias en “Código y ventas”.</p>
              )}
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Breakdown title="Países" rows={stats.countries} />
            <Breakdown title="Dispositivos" rows={stats.devices} format={(k) => DEVICE[k] ?? k} />
            <Breakdown title="Navegadores" rows={stats.browsers} />
          </div>

          {sales.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-3 font-medium">Últimas ventas</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-2 font-normal">Fecha</th>
                    <th className="pb-2 font-normal">Origen</th>
                    <th className="pb-2 text-right font-normal">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.slice(0, 20).map((x) => (
                    <tr key={x.id} className="border-t border-line">
                      <td className="py-2">{new Date(x.created_at).toLocaleString("es")}</td>
                      <td className="py-2 capitalize text-muted">{x.platform}</td>
                      <td className="py-2 text-right tabular-nums">{money(x.amount, x.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Filter({
  label,
  value,
  options,
  onChange,
  format = (k) => k,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  format?: (k: string) => string;
}) {
  return (
    <select className="input w-auto" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      <option value="">{label}: todos</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {format(o)}
        </option>
      ))}
    </select>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs text-muted">{hint}</div>
    </div>
  );
}

function Empty() {
  return <p className="py-10 text-center text-sm text-muted">Sin datos en este periodo.</p>;
}

function Funnel({ steps }: { steps: { label: string; n: number }[] }) {
  const top = steps[0]?.n || 1;
  return (
    <div className="space-y-3">
      {steps.map((st, i) => {
        const prev = i ? steps[i - 1].n : st.n;
        return (
          <div key={st.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[200px_minmax(0,1fr)_200px]">
            <div className="text-sm">{st.label}</div>
            <div className="order-3 col-span-2 h-5 rounded bg-line sm:order-none sm:col-span-1">
              <div className="h-full rounded" style={{ width: `${Math.max(0.5, (st.n / top) * 100)}%`, background: SERIES }} />
            </div>
            <div className="text-right text-sm tabular-nums">
              <span className="font-semibold">{st.n.toLocaleString("es")}</span>
              <span className="ml-2 text-muted">{pct(st.n / top)}</span>
              {i > 0 && <span className="ml-2 text-xs text-muted">({pct(prev ? st.n / prev : 0)} del anterior)</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- retention: area with crosshair ----------

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function RetentionChart({ data, duration, markers }: { data: { t: number; pct: number }[]; duration: number; markers: { t: number; label: string }[] }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 260;
  const m = { l: 40, r: 12, t: 16, b: 26 };
  const iw = Math.max(10, width - m.l - m.r);
  const ih = H - m.t - m.b;
  const x = (t: number) => m.l + (t / Math.max(1, duration)) * iw;
  const y = (p: number) => m.t + (1 - p) * ih;

  const path = data.map((d, i) => `${i ? "L" : "M"}${x(d.t).toFixed(1)},${y(d.pct).toFixed(1)}`).join("");
  const area = `${path}L${x(data[data.length - 1].t)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = niceTimeTicks(duration, Math.max(2, Math.floor(iw / 90)));
  const point = hover != null ? data[hover] : null;

  return (
    <div ref={ref} className="relative">
      <svg
        width={width}
        height={H}
        className="block touch-none select-none"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const t = ((e.clientX - rect.left - m.l) / iw) * duration;
          if (t < 0 || t > duration) return setHover(null);
          let best = 0;
          for (let i = 1; i < data.length; i++) if (Math.abs(data[i].t - t) < Math.abs(data[best].t - t)) best = i;
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <g key={p}>
            <line x1={m.l} x2={m.l + iw} y1={y(p)} y2={y(p)} stroke="var(--line)" strokeWidth={1} />
            <text x={m.l - 8} y={y(p)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)">
              {p * 100}%
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
            {fmtTime(t)}
          </text>
        ))}
        <path d={area} fill={SERIES} fillOpacity={0.18} />
        <path d={path} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" />
        {markers.map((mk, i) => (
          <g key={i}>
            <line x1={x(mk.t)} x2={x(mk.t)} y1={m.t} y2={m.t + ih} stroke="var(--muted)" strokeDasharray="3 3" strokeWidth={1} />
            <text x={x(mk.t) + 4} y={m.t - 4} fontSize={10} fill="var(--muted)">
              {mk.label}
            </text>
          </g>
        ))}
        {point && (
          <g>
            <line x1={x(point.t)} x2={x(point.t)} y1={m.t} y2={m.t + ih} stroke="var(--text)" strokeOpacity={0.5} strokeWidth={1} />
            <circle cx={x(point.t)} cy={y(point.pct)} r={4.5} fill={SERIES} stroke="var(--panel)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {point && (
        <div
          className="pointer-events-none absolute top-2 rounded-lg border border-line bg-panel-2 px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(x(point.t) + 12, width - 150) }}
        >
          <div className="text-sm font-semibold tabular-nums">{pct(point.pct)}</div>
          <div className="text-muted">siguen viendo en {fmtTime(point.t)}</div>
        </div>
      )}
    </div>
  );
}

function niceTimeTicks(duration: number, count: number) {
  const steps = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  const step = steps.find((s) => duration / s <= count) ?? 3600;
  const out: number[] = [];
  for (let t = 0; t <= duration; t += step) out.push(t);
  return out;
}

// ---------- daily bars ----------

function DailyChart({ data, unit }: { data: { day: string; value: number; sub: string }[]; unit: string }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 180;
  const m = { l: 40, r: 8, t: 8, b: 24 };
  const iw = Math.max(10, width - m.l - m.r);
  const ih = H - m.t - m.b;
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = iw / data.length;
  const bw = Math.max(2, Math.min(36, slot - 2));
  const y = (v: number) => m.t + (1 - v / max) * ih;
  const every = Math.ceil(data.length / Math.max(1, Math.floor(iw / 60)));
  const label = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es", { day: "numeric", month: "short" });

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={H} className="block">
        {[0, 0.5, 1].map((p) => (
          <g key={p}>
            <line x1={m.l} x2={m.l + iw} y1={y(max * p)} y2={y(max * p)} stroke="var(--line)" />
            <text x={m.l - 8} y={y(max * p)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)">
              {Math.round(max * p)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = m.l + slot * i + slot / 2;
          const h = Math.max(0, y(0) - y(d.value));
          const r = Math.min(4, bw / 2, h);
          // Rounded top only, anchored to the baseline.
          const x0 = cx - bw / 2;
          const top = y(d.value);
          const dPath = h ? `M${x0},${y(0)}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + bw - r}Q${x0 + bw},${top} ${x0 + bw},${top + r}V${y(0)}Z` : "";
          return (
            <g key={d.day} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={m.l + slot * i} y={m.t} width={slot} height={ih} fill="transparent" />
              {dPath && <path d={dPath} fill={SERIES} opacity={hover == null || hover === i ? 1 : 0.55} />}
              {i % every === 0 && (
                <text x={cx} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                  {label(d.day)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-panel-2 px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(m.l + slot * hover + slot / 2 + 10, width - 150) }}
        >
          <div className="text-sm font-semibold tabular-nums">
            {data[hover].value.toLocaleString("es")} {unit}
          </div>
          <div className="text-muted">
            {data[hover].sub} · {label(data[hover].day)}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- breakdown tables ----------

function Breakdown({ title, rows, format = (k) => k }: { title: string; rows: Row[]; format?: (k: string) => string }) {
  const total = rows.reduce((a, r) => a + r.loads, 0) || 1;
  return (
    <div className="card p-5">
      <h2 className="mb-3 font-medium">{title}</h2>
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="pb-2 font-normal" />
              <th className="pb-2 text-right font-normal">Cargas</th>
              <th className="pb-2 text-right font-normal">Play rate</th>
              <th className="pb-2 text-right font-normal">CTA</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-line">
                <td className="py-2 pr-2">
                  <div>{format(r.key)}</div>
                  <div className="mt-1 h-1 rounded-full bg-line">
                    <div className="h-full rounded-full" style={{ width: `${(r.loads / total) * 100}%`, background: SERIES }} />
                  </div>
                </td>
                <td className="py-2 text-right tabular-nums">{r.loads.toLocaleString("es")}</td>
                <td className="py-2 text-right tabular-nums">{r.loads ? pct(r.plays / r.loads) : "—"}</td>
                <td className="py-2 text-right tabular-nums">{r.clicks.toLocaleString("es")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
