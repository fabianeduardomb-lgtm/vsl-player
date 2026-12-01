import "server-only";

export type Job = {
  id: string;
  stage: "transcoding" | "publishing" | "done" | "error";
  /** 0..1 within the current stage */
  progress: number;
  error?: string;
};

// Kept on globalThis so dev-mode reloads don't lose running jobs.
const g = globalThis as unknown as { __vslJobs?: Map<string, Job> };
export const jobs = (g.__vslJobs ??= new Map());
