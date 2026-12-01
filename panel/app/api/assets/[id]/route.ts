import type { NextRequest } from "next/server";
import { workerApi } from "@/lib/worker";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };

// Uploads an image (thumbnail, button, hook GIF) next to the video and returns its public URL.
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/assets/[id]">) {
  const { id } = await ctx.params;
  const ext = TYPES[req.headers.get("content-type") ?? ""];
  if (!ext) return Response.json({ error: "Formato no soportado (usa JPG, PNG, GIF o WEBP)" }, { status: 400 });
  const body = await req.arrayBuffer();
  if (body.byteLength > 8 * 1024 * 1024) return Response.json({ error: "La imagen supera 8 MB" }, { status: 400 });
  const name = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const res = await workerApi(`/videos/${id}/files/assets/${name}`, { method: "PUT", body });
  return new Response(res.body, { status: res.status, headers: { "Content-Type": "application/json" } });
}
