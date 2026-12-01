import "server-only";

export const WORKER_URL = process.env.NEXT_PUBLIC_WORKER_URL ?? "http://localhost:8787";

/** Calls the worker's admin API with the secret token. Server-side only. */
export function workerApi(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${process.env.ADMIN_TOKEN}`);
  return fetch(`${WORKER_URL}/api${path}`, { ...init, headers, cache: "no-store" });
}

export async function patchVideo(id: string, body: Record<string, unknown>) {
  const res = await workerApi(`/videos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PATCH ${id}: ${res.status} ${await res.text()}`);
}
