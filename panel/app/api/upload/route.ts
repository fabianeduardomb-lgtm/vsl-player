import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { NextRequest } from "next/server";
import { fileSize, processVideo, sourcePath } from "@/lib/transcode";
import { workerApi } from "@/lib/worker";

// The raw file is the request body (no multipart), so it streams to disk without buffering.
export async function PUT(req: NextRequest) {
  if (!req.body) return Response.json({ error: "Falta el archivo" }, { status: 400 });
  const title = req.nextUrl.searchParams.get("title") || "Sin título";

  const created = await workerApi("/videos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!created.ok) return Response.json({ error: `Worker: ${created.status}` }, { status: 502 });
  const { id } = (await created.json()) as { id: string };

  const file = await sourcePath(id);
  await pipeline(Readable.fromWeb(req.body as import("node:stream/web").ReadableStream), createWriteStream(file));
  if ((await fileSize(file)) === 0) return Response.json({ error: "Archivo vacío" }, { status: 400 });

  void processVideo(id, file);
  return Response.json({ id });
}
