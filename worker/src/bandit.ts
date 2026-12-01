// Thompson sampling over Bernoulli metrics: decides the traffic split of an experiment
// and when one variant is clearly best.

export type ArmStats = {
  loads: number;
  plays: number;
  clicks: number;
  /** Plays that reached the pitch second. */
  pitch: number;
  conversions: number;
  revenue: number;
  avgWatch: number;
};

export type Metric = "play_rate" | "pitch" | "cta" | "conversion";

export function successes(a: ArmStats, metric: Metric) {
  switch (metric) {
    case "play_rate":
      return a.plays;
    case "pitch":
      return a.pitch;
    case "cta":
      return a.clicks;
    case "conversion":
      return a.conversions;
  }
}

// Marsaglia–Tsang gamma sampler (shape >= 1; we always add 1 to the counts).
function gaussian() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function gamma(shape: number): number {
  if (shape < 1) return gamma(shape + 1) * Math.pow(Math.random(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = gaussian();
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function beta(a: number, b: number) {
  const x = gamma(a);
  return x / (x + gamma(b));
}

const DRAWS = 4000;
/** Minimum share each variant keeps while the test runs, so none starves. */
const FLOOR = 0.05;
const CONFIDENCE = 0.95;

export function pickWinner(arms: Record<string, ArmStats>, metric: Metric, minSamples: number) {
  const ids = Object.keys(arms);
  const wins: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  for (let i = 0; i < DRAWS; i++) {
    let best = ids[0];
    let bestVal = -1;
    for (const id of ids) {
      const a = arms[id];
      const s = Math.min(successes(a, metric), a.loads);
      const val = beta(1 + s, 1 + a.loads - s);
      if (val > bestVal) {
        bestVal = val;
        best = id;
      }
    }
    wins[best]++;
  }
  const probabilities = Object.fromEntries(ids.map((id) => [id, wins[id] / DRAWS]));
  const leader = ids.reduce((a, b) => (probabilities[b] > probabilities[a] ? b : a), ids[0]);

  const raw = ids.map((id) => Math.max(FLOOR, probabilities[id]));
  const total = raw.reduce((a, b) => a + b, 0);
  const weights = Object.fromEntries(ids.map((id, i) => [id, raw[i] / total]));

  const enough = ids.every((id) => arms[id].loads >= minSamples);
  const winner = enough && probabilities[leader] >= CONFIDENCE ? leader : null;
  return { probabilities, weights, leader, winner };
}
