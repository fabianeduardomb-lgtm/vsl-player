import "server-only";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { jobs } from "./jobs";
import { patchVideo, workerApi } from "./worker";

export const TMP_DIR = path.join(process.cwd(), "tmp");

type Probe = { duration: number; width: number; height: number; hasAudio: boolean };

function run(cmd: string, args: string[], onStdout?: (chunk: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let out = "";
    let err = "";
    p.stdout.on("data", (d: Buffer) => {
      const s = d.toString();
      out += s;
      onStdout?.(s);
    });
    p.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-4000)));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} salió con código ${code}: ${err}`))));
  });
}

export async function probe(file: string): Promise<Probe> {
  const out = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  const info = JSON.parse(out) as {
    format: { duration?: string };
    streams: { codec_type: string; width?: number; height?: number; tags?: { rotate?: string }; side_data_list?: { rotation?: number }[] }[];
  };
  const v = info.streams.find((s) => s.codec_type === "video");
  if (!v?.width || !v.height) throw new Error("El archivo no tiene una pista de video válida");
  const rotation = Math.abs(Number(v.tags?.rotate ?? v.side_data_list?.find((d) => d.rotation != null)?.rotation ?? 0));
  const rotated = rotation === 90 || rotation === 270;
  return {
    duration: Number(info.format.duration) || 0,
    width: rotated ? v.height : v.width,
    height: rotated ? v.width : v.height,
    hasAudio: info.streams.some((s) => s.codec_type === "audio"),
  };
}

/** Renditions by the short side of the frame, capped at the source size. */
function renditions(p: Probe) {
  const short = Math.min(p.width, p.height);
  const ladder = [
    { size: 360, vbr: 800 },
    { size: 720, vbr: 2500 },
    { size: 1080, vbr: 5000 },
  ];
  const picked = ladder.filter((r) => r.size <= short);
  return picked.length ? picked : [{ size: short - (short % 2), vbr: 800 }];
}

async function transcode(id: string, input: string, outDir: string, p: Probe) {
  const rs = renditions(p);
  // FFmpeg writes these paths into master.m3u8, so they must use "/" even on Windows.
  const out = outDir.split(path.sep).join("/");

  // AES-128: the key is uploaded with the media but the worker only serves it with a valid token.
  // The URI is relative to each rendition playlist (v/<id>/<n>/index.m3u8 → v/<id>/key).
  await writeFile(path.join(outDir, "key.bin"), randomBytes(16));
  const keyInfo = path.join(path.dirname(outDir), "keyinfo.txt");
  await writeFile(keyInfo, ["../key", `${out}/key.bin`, ""].join("\n"));
  const portrait = p.height > p.width;
  const split = `[0:v]split=${rs.length}${rs.map((_, i) => `[s${i}]`).join("")}`;
  const scales = rs.map((r, i) => `[s${i}]scale=${portrait ? `${r.size}:-2` : `-2:${r.size}`}[v${i}]`);
  const args = ["-y", "-hide_banner", "-i", input, "-filter_complex", [split, ...scales].join(";")];

  rs.forEach((r, i) => {
    args.push("-map", `[v${i}]`, `-c:v:${i}`, "libx264", `-b:v:${i}`, `${r.vbr}k`, `-maxrate:v:${i}`, `${Math.round(r.vbr * 1.2)}k`, `-bufsize:v:${i}`, `${r.vbr * 2}k`);
    if (p.hasAudio) args.push("-map", "a:0", `-c:a:${i}`, "aac", `-b:a:${i}`, "128k", "-ac", "2");
  });
  args.push(
    "-preset", "veryfast",
    "-profile:v", "main",
    "-pix_fmt", "yuv420p",
    "-force_key_frames", "expr:gte(t,n_forced*4)",
    "-f", "hls",
    "-hls_time", "4",
    "-hls_playlist_type", "vod",
    "-hls_key_info_file", keyInfo.split(path.sep).join("/"),
    "-hls_segment_filename", `${out}/%v/seg_%04d.ts`,
    "-master_pl_name", "master.m3u8",
    "-var_stream_map", rs.map((_, i) => (p.hasAudio ? `v:${i},a:${i}` : `v:${i}`)).join(" "),
    "-progress", "pipe:1",
    "-nostats",
    `${out}/%v/index.m3u8`,
  );

  await run("ffmpeg", args, (chunk) => {
    const m = /out_time_us=(\d+)/.exec(chunk);
    const job = jobs.get(id);
    if (m && job && p.duration) job.progress = Math.min(1, Number(m[1]) / 1e6 / p.duration);
  });

  const at = Math.min(3, p.duration / 2).toFixed(2);
  await run("ffmpeg", ["-y", "-ss", at, "-i", input, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", path.join(outDir, "poster.jpg")]);
}

async function listFiles(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

async function publish(id: string, outDir: string) {
  // Playlists last, so the video only becomes playable once every segment is there.
  const files = (await listFiles(outDir)).sort((a, b) => Number(a.endsWith(".m3u8")) - Number(b.endsWith(".m3u8")));
  let done = 0;
  const queue = [...files];
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const body = await readFile(path.join(outDir, f));
      for (let attempt = 1; ; attempt++) {
        const res = await workerApi(`/videos/${id}/files/${f}`, { method: "PUT", body });
        if (res.ok) break;
        if (attempt >= 3) throw new Error(`Subida de ${f} falló: ${res.status}`);
      }
      done++;
      const job = jobs.get(id);
      if (job) job.progress = done / files.length;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

/** Full pipeline for an uploaded source file. Runs in the background. */
export async function processVideo(id: string, input: string) {
  const job = { id, stage: "transcoding" as const, progress: 0 };
  jobs.set(id, job);
  const outDir = path.join(TMP_DIR, id, "hls");
  try {
    const p = await probe(input);
    await rm(outDir, { recursive: true, force: true });
    await mkdir(outDir, { recursive: true });
    await transcode(id, input, outDir, p);
    jobs.set(id, { id, stage: "publishing", progress: 0 });
    await publish(id, outDir);
    await patchVideo(id, { status: "ready", duration: p.duration, width: p.width, height: p.height, error: null });
    jobs.set(id, { id, stage: "done", progress: 1 });
    await rm(path.join(TMP_DIR, id), { recursive: true, force: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[transcode ${id}]`, message);
    jobs.set(id, { id, stage: "error", progress: 0, error: message.slice(0, 500) });
    await patchVideo(id, { status: "error", error: message.slice(0, 500) }).catch(() => {});
  }
}

export async function sourcePath(id: string) {
  const dir = path.join(TMP_DIR, id);
  await mkdir(dir, { recursive: true });
  return path.join(dir, "source");
}

export async function fileSize(file: string) {
  return (await stat(file)).size;
}
