// Values the panel UI needs to build snippets (the admin token never leaves the server).
export function GET() {
  return Response.json({ webhookKey: process.env.WEBHOOK_KEY ?? "" });
}
