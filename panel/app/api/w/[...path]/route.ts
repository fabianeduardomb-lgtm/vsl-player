import type { NextRequest } from "next/server";
import { workerApi } from "@/lib/worker";

// Forwards the panel's browser calls to the worker admin API, adding the secret token.
async function proxy(req: NextRequest, ctx: RouteContext<"/api/w/[...path]">) {
  const { path } = await ctx.params;
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();
  const res = await workerApi(`/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`, {
    method: req.method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body,
  });
  return new Response(res.body, { status: res.status, headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" } });
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
