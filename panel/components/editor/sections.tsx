"use client";

import { useEffect, useState } from "react";
import { newCta, newHook, newThumb, type Cta, type Hook, type PlayerConfig, type Thumb } from "player/config";
import { WORKER_URL, type Security } from "@/lib/client";
import { Color, Field, ImageInput, ListItem, NumberInput, Row, Section, Select, Text, TimeInput, Toggle } from "./fields";

export type SectionProps = {
  cfg: PlayerConfig;
  set: (patch: Partial<PlayerConfig>) => void;
  videoId: string;
  duration: number;
};

const SIZES: ["sm" | "md" | "lg", string][] = [
  ["sm", "Pequeño"],
  ["md", "Mediano"],
  ["lg", "Grande"],
];

// ---------- appearance ----------

export function Appearance({ cfg, set, duration }: SectionProps) {
  const st = cfg.style;
  return (
    <div className="space-y-6">
      <Section title="Marca">
        <Row>
          <Color label="Color principal" value={cfg.color} onChange={(color) => set({ color })} />
          <Field label="Bordes redondeados (px)">
            <NumberInput value={st.radius} min={0} max={32} onChange={(radius) => set({ style: { ...st, radius } })} />
          </Field>
          <Field label="Botón de play">
            <Select value={st.playButton} options={SIZES} onChange={(playButton) => set({ style: { ...st, playButton } })} />
          </Field>
        </Row>
      </Section>

      <Section title="Pitch" desc="Segundo en que presentas la oferta. Lo usan el embudo de analytics y las miniaturas de pausa.">
        <div className="w-40">
          <TimeInput value={cfg.pitchAt} max={duration} onChange={(pitchAt) => set({ pitchAt })} />
        </div>
      </Section>

      <Section title="Velocidad (Turbo)" desc="Velocidad con la que arranca el video. Para encontrar la mejor automáticamente, crea una prueba A/B de velocidad.">
        <div className="w-40">
          <Select
            value={cfg.speed}
            options={[1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5].map((s) => [s, `${s}x`] as [number, string])}
            onChange={(speed) => set({ speed })}
          />
        </div>
      </Section>

      <Section title="Barra de progreso">
        <Row>
          <Field label="Tipo">
            <Select
              value={cfg.progress.mode}
              options={[
                ["linear", "Normal"],
                ["smart", "Inteligente (avanza rápido al inicio)"],
              ]}
              onChange={(mode) => set({ progress: { ...cfg.progress, mode } })}
            />
          </Field>
          {cfg.progress.mode === "smart" && (
            <Field label={`Intensidad: ${cfg.progress.strength.toFixed(1)}`} hint={`A la mitad del video la barra marca ${Math.round((1 - Math.pow(0.5, cfg.progress.strength)) * 100)}%`}>
              <input
                type="range"
                min={1.2}
                max={4}
                step={0.1}
                className="w-full accent-[var(--accent)]"
                value={cfg.progress.strength}
                onChange={(e) => set({ progress: { ...cfg.progress, strength: Number(e.target.value) } })}
              />
            </Field>
          )}
        </Row>
      </Section>

      <Section title="Controles visibles" desc="En videos de ventas suele convenir ocultar el tiempo total y no permitir adelantar.">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ["progress", "Barra de progreso"],
              ["time", "Tiempo transcurrido / total"],
              ["volume", "Botón de sonido"],
              ["fullscreen", "Pantalla completa"],
              ["skip", st.blockSeek ? "Retroceder 10s" : "Retroceder / avanzar 10s"],
              ["speed", "Cambiar velocidad (0.5x–2x)"],
              ["pip", "Imagen en imagen (PiP)"],
            ] as const
          ).map(([k, label]) => (
            <Toggle key={k} label={label} checked={cfg.controls[k]} onChange={(v) => set({ controls: { ...cfg.controls, [k]: v } })} />
          ))}
        </div>
      </Section>

      <Section title="Comportamiento">
        <div className="space-y-2">
          <Toggle
            label="Bloquear adelantar: solo se puede retroceder hasta lo ya visto (también en pantalla completa de iPhone)"
            checked={st.blockSeek}
            onChange={(blockSeek) => set({ style: { ...st, blockSeek } })}
          />
          <Toggle label="Mini reproductor flotante al hacer scroll" checked={st.miniPlayer} onChange={(miniPlayer) => set({ style: { ...st, miniPlayer } })} />
          <Toggle label="Pausa inteligente: pausar al cambiar de pestaña y seguir al volver" checked={st.smartPause} onChange={(smartPause) => set({ style: { ...st, smartPause } })} />
          <Toggle label="Volver al inicio al terminar (si no hay miniatura final)" checked={st.restartOnEnd} onChange={(restartOnEnd) => set({ style: { ...st, restartOnEnd } })} />
        </div>
        <div className="w-56">
          <Field label="Calidad inicial">
            <Select
              value={st.startQuality}
              options={[
                ["auto", "Automática"],
                ["360", "360p (carga más rápida)"],
                ["720", "720p"],
                ["1080", "1080p"],
              ]}
              onChange={(startQuality) => set({ style: { ...st, startQuality } })}
            />
          </Field>
        </div>
      </Section>
    </div>
  );
}

// ---------- headline ----------

export function Headline({ cfg, set }: SectionProps) {
  const h = cfg.headline;
  const up = (p: Partial<typeof h>) => set({ headline: { ...h, ...p } });
  return (
    <div className="space-y-4">
      <Toggle label="Mostrar un título encima del video" checked={h.enabled} onChange={(enabled) => up({ enabled })} />
      <Field label="Título">
        <Text value={h.text} onChange={(text) => up({ text })} placeholder="Descubre el método que…" />
      </Field>
      <Field label="Subtítulo (opcional)">
        <Text value={h.sub} onChange={(sub) => up({ sub })} />
      </Field>
      <Row>
        <Color label="Color del texto" value={h.fg} onChange={(fg) => up({ fg })} />
        <Field label="Tamaño">
          <Select value={h.size} options={SIZES} onChange={(size) => up({ size })} />
        </Field>
      </Row>
      <p className="text-xs text-muted">Para encontrar el título que más plays genera, crea una prueba A/B de títulos en la sección Pruebas A/B.</p>
    </div>
  );
}

// ---------- autostart ----------

export function Autostart({ cfg, set, videoId, duration }: SectionProps) {
  const a = cfg.autostart;
  const up = (p: Partial<typeof a>) => set({ autostart: { ...a, ...p } });
  return (
    <div className="space-y-4">
      <Toggle label="Activar Auto-Start (el video arranca en silencio con un aviso para escuchar)" checked={a.enabled} onChange={(enabled) => up({ enabled })} />
      <Row>
        <Field label="Texto principal">
          <Text value={a.text} onChange={(text) => up({ text })} />
        </Field>
        <Field label="Texto secundario">
          <Text value={a.subtext} onChange={(subtext) => up({ subtext })} />
        </Field>
      </Row>
      <Row>
        <Color label="Fondo del aviso" value={a.bg} onChange={(bg) => up({ bg })} />
        <Color label="Color del texto" value={a.fg} onChange={(fg) => up({ fg })} />
      </Row>
      <Field label="Diseño propio (imagen en lugar del aviso)">
        <ImageInput videoId={videoId} value={a.image} onChange={(image) => up({ image })} />
      </Field>
      <Field label="Fragmento de fondo: empieza en (mm:ss)" hint="Elige un momento llamativo. Al hacer clic, el video empieza desde el principio con sonido.">
        <div className="w-40">
          <TimeInput value={a.previewStart} max={duration} onChange={(previewStart) => up({ previewStart })} />
        </div>
      </Field>
    </div>
  );
}

// ---------- thumbnails ----------

function ThumbFields({ t, onChange, videoId, duration, range }: { t: Thumb; onChange: (t: Thumb) => void; videoId: string; duration: number; range?: boolean }) {
  const up = (p: Partial<Thumb>) => onChange({ ...t, ...p });
  return (
    <div className="space-y-3">
      {range && (
        <Row>
          <Field label="Al pausar desde">
            <TimeInput value={t.from} max={duration} onChange={(from) => up({ from })} />
          </Field>
          <Field label="Hasta (0:00 = hasta el final)">
            <TimeInput value={t.to} max={duration} onChange={(to) => up({ to })} />
          </Field>
        </Row>
      )}
      <Field label="Imagen">
        <ImageInput videoId={videoId} value={t.image} onChange={(image) => up({ image })} />
      </Field>
      <Row>
        <Field label="Título">
          <Text value={t.title} onChange={(title) => up({ title })} />
        </Field>
        <Field label="Texto">
          <Text value={t.text} onChange={(text) => up({ text })} />
        </Field>
      </Row>
      <Row>
        <Field label="Texto del botón">
          <Text value={t.buttonText} onChange={(buttonText) => up({ buttonText })} />
        </Field>
        <Field label="Enlace del botón (vacío = seguir viendo)">
          <Text value={t.url} onChange={(url) => up({ url })} placeholder="https://pay.hotmart.com/…" />
        </Field>
      </Row>
      <Row>
        <Color label="Fondo" value={t.bg} onChange={(bg) => up({ bg })} />
        <Color label="Texto" value={t.fg} onChange={(fg) => up({ fg })} />
        <Color label="Fondo botón" value={t.buttonBg} onChange={(buttonBg) => up({ buttonBg })} />
        <Color label="Texto botón" value={t.buttonFg} onChange={(buttonFg) => up({ buttonFg })} />
      </Row>
    </div>
  );
}

export function Thumbs({ cfg, set, videoId, duration }: SectionProps) {
  const th = cfg.thumbs;
  return (
    <div className="space-y-6">
      <Section title="Al pausar (recuperación)" desc="Si alguien pausa después del pitch y no compró, muéstrale un descuento o bono: es tu última oportunidad de venta.">
        {th.pause.map((p, i) => (
          <ListItem
            key={p.id}
            title={<Toggle label={`Miniatura de pausa ${i + 1} activa`} checked={p.enabled} onChange={(enabled) => set({ thumbs: { ...th, pause: th.pause.map((x, j) => (j === i ? { ...x, enabled } : x)) } })} />}
            onRemove={() => set({ thumbs: { ...th, pause: th.pause.filter((_, j) => j !== i) } })}
          >
            <ThumbFields t={p} range videoId={videoId} duration={duration} onChange={(t) => set({ thumbs: { ...th, pause: th.pause.map((x, j) => (j === i ? t : x)) } })} />
          </ListItem>
        ))}
        <button
          className="btn-ghost"
          onClick={() =>
            set({
              thumbs: {
                ...th,
                pause: [
                  ...th.pause,
                  newThumb({ enabled: true, from: cfg.pitchAt, title: "¡Espera! Tengo algo especial para ti", text: "Solo por hoy: 20% de descuento", buttonText: "Quiero mi descuento" }),
                ],
              },
            })
          }
        >
          + Añadir miniatura de pausa
        </button>
      </Section>

      <Section title="Al terminar" desc="Lo que ve la persona cuando el video acaba.">
        <Toggle label="Mostrar miniatura final" checked={th.end.enabled} onChange={(enabled) => set({ thumbs: { ...th, end: { ...th.end, enabled } } })} />
        {th.end.enabled && <ThumbFields t={th.end} videoId={videoId} duration={duration} onChange={(end) => set({ thumbs: { ...th, end } })} />}
      </Section>

      <Section title="Al cargar" desc="Portada con botón de play. Solo se ve cuando Auto-Start está desactivado.">
        <Toggle label="Usar miniatura de carga personalizada" checked={th.load.enabled} onChange={(enabled) => set({ thumbs: { ...th, load: { ...th.load, enabled } } })} />
        {th.load.enabled && <ThumbFields t={th.load} videoId={videoId} duration={duration} onChange={(load) => set({ thumbs: { ...th, load } })} />}
      </Section>
    </div>
  );
}

// ---------- hooks ----------

export function Hooks({ cfg, set, videoId, duration }: SectionProps) {
  const update = (i: number, p: Partial<Hook>) => set({ hooks: cfg.hooks.map((h, j) => (j === i ? { ...h, ...p } : h)) });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Mensajes de curiosidad, GIFs o cuentas regresivas en los puntos donde más gente abandona. En Analytics verás esos puntos con un botón para añadir un gancho ahí.</p>
      {cfg.hooks.map((h, i) => (
        <ListItem
          key={h.id}
          onRemove={() => set({ hooks: cfg.hooks.filter((_, j) => j !== i) })}
          title={
            <>
              <div className="w-40">
                <Select
                  value={h.kind}
                  options={[
                    ["text", "Mensaje"],
                    ["image", "Imagen / GIF"],
                    ["countdown", "Cuenta regresiva"],
                  ]}
                  onChange={(kind) => update(i, { kind })}
                />
              </div>
              <span className="text-sm text-muted">en</span>
              <div className="w-24">
                <TimeInput value={h.at} max={duration} onChange={(at) => update(i, { at })} />
              </div>
              <span className="text-sm text-muted">durante</span>
              <div className="w-20">
                <NumberInput value={h.duration} min={1} max={600} onChange={(d) => update(i, { duration: d })} />
              </div>
              <span className="text-sm text-muted">s</span>
            </>
          }
        >
          <Field label={h.kind === "countdown" ? "Texto antes del contador" : "Texto"}>
            <Text value={h.text} onChange={(text) => update(i, { text })} />
          </Field>
          {h.kind === "image" && (
            <Field label="Imagen o GIF">
              <ImageInput videoId={videoId} value={h.image} onChange={(image) => update(i, { image })} />
            </Field>
          )}
          <Row>
            {h.kind === "countdown" && (
              <Field label="Contar desde (s)" hint="0 = la duración del gancho">
                <NumberInput value={h.countdown} min={0} onChange={(countdown) => update(i, { countdown })} />
              </Field>
            )}
            <Field label="Posición">
              <Select
                value={h.position}
                options={[
                  ["top", "Arriba"],
                  ["center", "Centro"],
                  ["bottom", "Abajo"],
                ]}
                onChange={(position) => update(i, { position })}
              />
            </Field>
            <Color label="Fondo" value={h.bg} onChange={(bg) => update(i, { bg })} />
            <Color label="Texto" value={h.fg} onChange={(fg) => update(i, { fg })} />
          </Row>
        </ListItem>
      ))}
      <button className="btn-ghost" onClick={() => set({ hooks: [...cfg.hooks, newHook({ at: Math.min(30, Math.floor(duration / 3)) })] })}>
        + Añadir gancho
      </button>
    </div>
  );
}

// ---------- CTAs ----------

export function Ctas({ cfg, set, videoId, duration }: SectionProps) {
  const update = (i: number, p: Partial<Cta>) => set({ ctas: cfg.ctas.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Muestra el botón de compra (o partes de tu página) justo en el pitch, según el tiempo del video y no el de carga de la página. Los enlaces de Hotmart, Kiwify y Stripe
        llevan automáticamente el código para atribuir la venta.
      </p>
      {cfg.ctas.map((c, i) => (
        <ListItem
          key={c.id}
          onRemove={() => set({ ctas: cfg.ctas.filter((_, j) => j !== i) })}
          title={
            <>
              <div className="w-56">
                <Select
                  value={c.kind}
                  options={[
                    ["button", "Botón"],
                    ["html", "HTML personalizado"],
                    ["reveal", "Mostrar elementos de mi página"],
                  ]}
                  onChange={(kind) => update(i, { kind })}
                />
              </div>
              <span className="text-sm text-muted">en</span>
              <div className="w-24">
                <TimeInput value={c.at} max={duration} onChange={(at) => update(i, { at })} />
              </div>
            </>
          }
        >
          {c.kind === "reveal" ? (
            <Field label="Selector CSS de los elementos" hint='Ponles style="display:none" en tu página. Ejemplo: .oferta, #precios'>
              <Text value={c.selector} onChange={(selector) => update(i, { selector })} placeholder=".oferta" mono />
            </Field>
          ) : (
            <Field label="Posición">
              <Select
                value={c.position}
                options={[
                  ["below", "Debajo del video"],
                  ["inside", "Dentro del video"],
                ]}
                onChange={(position) => update(i, { position })}
              />
            </Field>
          )}

          {c.kind === "button" && (
            <>
              <Row>
                <Field label="Texto del botón">
                  <Text value={c.text} onChange={(text) => update(i, { text })} />
                </Field>
                <Field label="Enlace (checkout)">
                  <Text value={c.url} onChange={(url) => update(i, { url })} />
                </Field>
              </Row>
              <Field label="Imagen como botón (opcional)">
                <ImageInput videoId={videoId} value={c.image} onChange={(image) => update(i, { image })} />
              </Field>
              <Row>
                <Color label="Fondo" value={c.bg} onChange={(bg) => update(i, { bg })} />
                <Color label="Texto" value={c.fg} onChange={(fg) => update(i, { fg })} />
                <Field label="Tamaño">
                  <Select value={c.size} options={SIZES} onChange={(size) => update(i, { size })} />
                </Field>
              </Row>
              <div className="grid gap-2 sm:grid-cols-2">
                <Toggle label="Efecto pulse" checked={c.pulse} onChange={(pulse) => update(i, { pulse })} />
                <Toggle label="Sombra" checked={c.shadow} onChange={(shadow) => update(i, { shadow })} />
                <Toggle label="Abrir en una pestaña nueva" checked={c.newTab} onChange={(newTab) => update(i, { newTab })} />
              </div>
            </>
          )}

          {c.kind === "html" && (
            <Field label="HTML" hint="Tu propio bloque: botones, imágenes, precios… Los enlaces se rastrean como clic en CTA.">
              <textarea className="input min-h-32 font-mono text-xs" value={c.html} onChange={(e) => update(i, { html: e.target.value })} />
            </Field>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle label="Hacer scroll automático hasta aquí al aparecer" checked={c.scrollTo} onChange={(scrollTo) => update(i, { scrollTo })} />
            <Toggle label="Si la persona vuelve, mostrarlo desde el inicio" checked={c.persist} onChange={(persist) => update(i, { persist })} />
          </div>
        </ListItem>
      ))}
      <button className="btn-ghost" onClick={() => set({ ctas: [...cfg.ctas, newCta({ at: cfg.pitchAt || Math.min(60, Math.floor(duration / 2)) })] })}>
        + Añadir CTA
      </button>
    </div>
  );
}

// ---------- resume ----------

export function Resume({ cfg, set }: SectionProps) {
  const r = cfg.resume;
  const up = (p: Partial<typeof r>) => set({ resume: { ...r, ...p } });
  return (
    <div className="space-y-4">
      <Toggle label="Ofrecer continuar donde se quedó la persona" checked={r.enabled} onChange={(enabled) => up({ enabled })} />
      <Field label="Mensaje">
        <Text value={r.title} onChange={(title) => up({ title })} />
      </Field>
      <Row>
        <Field label="Botón continuar">
          <Text value={r.continueText} onChange={(continueText) => up({ continueText })} />
        </Field>
        <Field label="Botón reiniciar">
          <Text value={r.restartText} onChange={(restartText) => up({ restartText })} />
        </Field>
      </Row>
      <Row>
        <Color label="Fondo" value={r.bg} onChange={(bg) => up({ bg })} />
        <Color label="Texto" value={r.fg} onChange={(fg) => up({ fg })} />
      </Row>
      <p className="text-xs text-muted">Para probarlo: reproduce unos segundos en la vista previa y recarga la página. “Reiniciar vista previa” borra la posición guardada.</p>
    </div>
  );
}

// ---------- pixels ----------

function NumberList({ value, onChange, suffix }: { value: number[]; onChange: (v: number[]) => void; suffix: string }) {
  const [text, setText] = useState(value.join(", "));
  useEffect(() => setText(value.join(", ")), [value]);
  return (
    <input
      className="input font-mono"
      value={text}
      placeholder={`ej. 10, 30, 60 (${suffix})`}
      onChange={(e) => setText(e.target.value)}
      onBlur={() =>
        onChange(
          [...new Set(text.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => a - b),
        )
      }
    />
  );
}

export function Pixels({ cfg, set }: SectionProps) {
  const p = cfg.pixels;
  const up = (patch: Partial<typeof p>) => set({ pixels: { ...p, ...patch } });
  const prefix = p.prefix || "VSL";
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Envía eventos a los píxeles que ya tienes instalados en tu página, para crear audiencias de quienes vieron cada parte del video y hacer remarketing.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle label="Meta / Facebook (fbq)" checked={p.meta} onChange={(meta) => up({ meta })} />
        <Toggle label="Google Ads / GA4 (gtag)" checked={p.google} onChange={(google) => up({ google })} />
        <Toggle label="TikTok (ttq)" checked={p.tiktok} onChange={(tiktok) => up({ tiktok })} />
        <Toggle label="Otros: dataLayer (GTM) y evento vsl:event" checked={p.custom} onChange={(custom) => up({ custom })} />
      </div>
      <Row>
        <Field label="Porcentajes vistos">
          <NumberList value={p.percents} suffix="%" onChange={(percents) => up({ percents: percents.filter((n) => n <= 100) })} />
        </Field>
        <Field label="Segundos vistos">
          <NumberList value={p.seconds} suffix="segundos" onChange={(seconds) => up({ seconds })} />
        </Field>
        <Field label="Prefijo de los eventos">
          <Text value={p.prefix} onChange={(v) => up({ prefix: v.replace(/[^A-Za-z0-9_]/g, "") })} mono />
        </Field>
      </Row>
      <div className="rounded-lg bg-panel-2 p-3 text-xs text-muted">
        Eventos que se envían: <code>{prefix}_play</code>, <code>{prefix}_cta</code>
        {p.percents.map((n) => (
          <span key={`p${n}`}>
            , <code>{`${prefix}_${n}pct`}</code>
          </span>
        ))}
        {p.seconds.map((n) => (
          <span key={`s${n}`}>
            , <code>{`${prefix}_${n}s`}</code>
          </span>
        ))}
        . Cada uno se envía una vez por visita.
      </div>
    </div>
  );
}

// ---------- security ----------

export function SecurityTab({ security, onChange }: { security: Security; onChange: (s: Security) => void }) {
  const [text, setText] = useState(security.domains.join("\n"));
  useEffect(() => setText(security.domains.join("\n")), [security.domains]);
  return (
    <div className="space-y-5">
      <div className="rounded-lg bg-panel-2 p-3 text-sm text-muted">
        Siempre activo: video cifrado (AES-128), enlaces firmados que caducan a las 12 horas y la clave de cifrado solo se entrega al reproductor. Dificulta mucho la
        descarga, aunque ninguna protección web es absoluta.
      </div>
      <Field label="Dominios permitidos (uno por línea)" hint="Vacío = cualquier página. Incluye los subdominios. Ejemplo: misitio.com">
        <textarea
          className="input min-h-24 font-mono"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => onChange({ ...security, domains: text.split(/\s+/).map((d) => d.trim()).filter(Boolean) })}
        />
      </Field>
      <Toggle
        label="Bloquear tráfico de VPN, proxies y centros de datos (no se muestra el video)"
        checked={security.blockVpn}
        onChange={(blockVpn) => onChange({ ...security, blockVpn })}
      />
      <p className="text-xs text-muted">Aunque no lo bloquees, ese tráfico se excluye de las analytics por defecto. Los bots conocidos nunca se cuentan.</p>
    </div>
  );
}

// ---------- embed and conversions ----------

function Snippet({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg border border-line bg-panel-2 p-3 pr-20 font-mono text-xs">{code}</pre>
      <button
        className="btn-ghost absolute right-2 top-2 px-2 py-1 text-xs"
        onClick={() => {
          navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function Embed({ videoId }: { videoId: string }) {
  const [webhookKey, setWebhookKey] = useState("");
  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((s) => setWebhookKey(s.webhookKey ?? ""));
  }, []);
  const embed = `<vsl-player video="${videoId}"></vsl-player>\n<script src="${WORKER_URL}/player.js" async></script>`;
  const thanks = `<script>\n  window.vslq = window.vslq || [];\n  vslq.push(["conversion", { amount: 97, currency: "USD", orderId: "" }]);\n</script>\n<script src="${WORKER_URL}/player.js" async></script>`;
  const hook = (p: string) => `${WORKER_URL}/hooks/${p}?key=${webhookKey || "<WEBHOOK_KEY>"}`;
  return (
    <div className="space-y-6">
      <Section title="Código del video" desc="Pégalo en tu página de ventas donde quieras el video. La página usa la configuración guardada.">
        <Snippet code={embed} />
        <a className="btn-ghost" href={`${WORKER_URL}/p/${videoId}`} target="_blank" rel="noreferrer">
          Abrir página de prueba
        </a>
      </Section>

      <Section title="Ventas: página de gracias" desc="Funciona con cualquier checkout que vuelva a una página tuya. Cambia el importe y la moneda.">
        <Snippet code={thanks} />
      </Section>

      <Section title="Ventas: webhooks" desc="Más fiable: la plataforma avisa de cada venta aprobada. Configura la URL en tu plataforma de pago.">
        <div className="space-y-3 text-sm">
          <div>
            <div className="mb-1 font-medium">Hotmart (Webhook / Postback, evento “Compra aprobada”)</div>
            <Snippet code={hook("hotmart")} />
          </div>
          <div>
            <div className="mb-1 font-medium">Kiwify (Webhooks, evento “Compra aprobada”)</div>
            <Snippet code={hook("kiwify")} />
          </div>
          <div>
            <div className="mb-1 font-medium">Stripe (Payment Links + webhook checkout.session.completed)</div>
            <Snippet code={hook("stripe")} />
          </div>
          <div>
            <div className="mb-1 font-medium">Cualquier otra (POST JSON con session, amount, currency, order_id)</div>
            <Snippet code={hook("generic")} />
          </div>
          <p className="text-xs text-muted">
            El reproductor añade <code>sck=vsl_…</code> (Hotmart/Kiwify), <code>client_reference_id</code> (Stripe) y <code>vsl=…</code> a los enlaces de tus CTA para saber de qué
            visita vino cada venta.
          </p>
        </div>
      </Section>
      {!webhookKey && <p className="text-xs text-amber-300">Define WEBHOOK_KEY en panel/.env.local para ver las URLs completas.</p>}
      <p className="text-xs text-muted">Mientras uses el Worker local ({WORKER_URL}), estos códigos solo funcionan en este equipo.</p>
    </div>
  );
}
