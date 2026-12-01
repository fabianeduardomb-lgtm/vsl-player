import type { PlayerConfig } from "player/config";

export const WORKER_URL = process.env.NEXT_PUBLIC_WORKER_URL ?? "http://localhost:8787";

export type Security = { domains: string[]; blockVpn: boolean };

export type Video = {
  id: string;
  title: string;
  status: "processing" | "ready" | "error";
  duration: number;
  width: number;
  height: number;
  config: PlayerConfig;
  security: Security;
  error: string | null;
  created_at: number;
};

/** Browser-side call to the worker admin API through the panel proxy. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/w${path}`, init);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

export function fmtTime(t: number) {
  t = Math.max(0, Math.round(t));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** "1:30" → 90, "45" → 45, "1:02:03" → 3723 */
export function parseTime(v: string) {
  const parts = v.trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

export function pct(n: number, digits = 1) {
  return `${(n * 100).toFixed(digits)}%`;
}

/** Uploads an image for a video and returns its public URL. */
export async function uploadImage(videoId: string, file: File) {
  const res = await fetch(`/api/assets/${videoId}`, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) throw new Error(data.error ?? `Error ${res.status}`);
  return data.url;
}

export function money(n: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("es", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n)} ${currency}`;
  }
}
