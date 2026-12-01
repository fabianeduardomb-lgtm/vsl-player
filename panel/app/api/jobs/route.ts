import { jobs } from "@/lib/jobs";

export function GET() {
  return Response.json([...jobs.values()]);
}
