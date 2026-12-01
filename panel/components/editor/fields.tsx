"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtTime, parseTime, uploadImage } from "@/lib/client";

export function Row({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(140px,1fr))]">{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Section({ title, children, desc }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {desc && <p className="text-xs text-muted">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Text({ value, onChange, placeholder, mono }: { value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean }) {
  return <input className={`input ${mono ? "font-mono" : ""}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function Select<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <select
      className="input"
      value={String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        onChange((typeof value === "number" ? Number(raw) : raw) as T);
      }}
    >
      {options.map(([v, label]) => (
        <option key={String(v)} value={String(v)}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function NumberInput({ value, onChange, min, max, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <input
      type="number"
      className="input"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (!Number.isNaN(n)) onChange(n);
      }}
    />
  );
}

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const hex6 = /^#[0-9a-f]{6}/i.exec(value)?.[0] ?? "#000000";
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input
          type="color"
          className="h-9 w-10 shrink-0 cursor-pointer rounded border border-line bg-panel-2"
          value={hex6}
          onChange={(e) => onChange(e.target.value + value.slice(7))}
        />
        <input className="input font-mono" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  );
}

export function TimeInput({ value, max, onChange }: { value: number; max: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(fmtTime(value));
  useEffect(() => setText(fmtTime(value)), [value]);
  return (
    <input
      className="input font-mono"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const t = parseTime(text);
        if (t == null) setText(fmtTime(value));
        else onChange(Math.min(Math.max(0, t), Math.floor(max)));
      }}
    />
  );
}

/** URL field with an upload button that stores the image next to the video. */
export function ImageInput({ videoId, value, onChange }: { videoId: string; value: string; onChange: (v: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input className="input" placeholder="https://… o sube una imagen" value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn-ghost shrink-0" disabled={busy} onClick={() => file.current?.click()}>
          {busy ? "Subiendo…" : "Subir"}
        </button>
        {value && (
          <button type="button" className="btn-ghost shrink-0 text-muted" onClick={() => onChange("")}>
            Quitar
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setError("");
            try {
              onChange(await uploadImage(videoId, f));
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      {value && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className="max-h-28 rounded border border-line" />
      )}
    </div>
  );
}

export function ListItem({ title, onRemove, children }: { title: ReactNode; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-lg border border-line p-4">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 flex-wrap items-center gap-2">{title}</div>
        <button className="text-sm text-muted hover:text-red-400" onClick={onRemove}>
          Quitar
        </button>
      </div>
      {children}
    </div>
  );
}
