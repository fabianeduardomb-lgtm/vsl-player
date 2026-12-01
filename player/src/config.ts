// Shared between the player, the worker and the panel.

export type Size = "sm" | "md" | "lg";

export interface Cta {
  id: string;
  /** Second of the video at which it appears. */
  at: number;
  /**
   * "button": a button (text or image). "html": custom HTML.
   * "reveal": shows elements of the host page that start hidden.
   */
  kind: "button" | "html" | "reveal";
  /** Where a button/html CTA is drawn. */
  position: "below" | "inside";
  text: string;
  url: string;
  bg: string;
  fg: string;
  size: Size;
  /** Optional image used as the button instead of text. */
  image: string;
  pulse: boolean;
  shadow: boolean;
  newTab: boolean;
  html: string;
  /** CSS selector of page elements to show (kind = "reveal"). They should start with display:none. */
  selector: string;
  /** Scroll the page to the CTA (or revealed elements) when it appears. */
  scrollTo: boolean;
  /** Once reached, show it immediately on later visits of the same visitor. */
  persist: boolean;
}

/** Overlay shown on load, on pause or at the end. */
export interface Thumb {
  id: string;
  enabled: boolean;
  /** Pause thumbs only: active when the pause happens between these seconds. */
  from: number;
  to: number;
  image: string;
  title: string;
  text: string;
  buttonText: string;
  /** Empty: the button resumes the video. */
  url: string;
  bg: string;
  fg: string;
  buttonBg: string;
  buttonFg: string;
}

/** Message shown over the video at a given second, to fight drop-off. */
export interface Hook {
  id: string;
  at: number;
  duration: number;
  kind: "text" | "image" | "countdown";
  text: string;
  image: string;
  /** Countdown: seconds counted down while visible (defaults to duration). */
  countdown: number;
  position: "top" | "center" | "bottom";
  bg: string;
  fg: string;
}

export interface PlayerConfig {
  color: string;
  /** Default playback rate. */
  speed: number;
  /** Second where the offer is presented. Used by the funnel and pause thumbs. */
  pitchAt: number;
  controls: {
    progress: boolean;
    time: boolean;
    volume: boolean;
    fullscreen: boolean;
    skip: boolean;
    speed: boolean;
    pip: boolean;
  };
  style: {
    playButton: Size;
    /** Pause when the tab is hidden and resume when it comes back. */
    smartPause: boolean;
    /** Floating mini player when the video scrolls out of view while playing. */
    miniPlayer: boolean;
    /** At the end: go back to the start (paused) unless an end thumb is shown. */
    restartOnEnd: boolean;
    startQuality: "auto" | "360" | "720" | "1080";
    radius: number;
    /** Forbid jumping past the furthest point already watched (rewinding stays allowed). */
    blockSeek: boolean;
  };
  progress: {
    /** "smart": moves fast at first and slows down so the video feels shorter. */
    mode: "linear" | "smart";
    /** 1 = linear … 4 = very front-loaded. */
    strength: number;
  };
  headline: {
    enabled: boolean;
    text: string;
    sub: string;
    fg: string;
    size: Size;
  };
  autostart: {
    enabled: boolean;
    text: string;
    subtext: string;
    bg: string;
    fg: string;
    /** Custom image replacing the default box. */
    image: string;
    /** Second where the muted preview starts. */
    previewStart: number;
  };
  resume: {
    enabled: boolean;
    title: string;
    continueText: string;
    restartText: string;
    bg: string;
    fg: string;
  };
  thumbs: {
    /** Shown before playing when Auto-Start is off. */
    load: Thumb;
    pause: Thumb[];
    end: Thumb;
  };
  hooks: Hook[];
  ctas: Cta[];
  pixels: {
    meta: boolean;
    google: boolean;
    tiktok: boolean;
    /** Also push to window.dataLayer and dispatch DOM events. */
    custom: boolean;
    /** Percentages of the video that fire an event. */
    percents: number[];
    /** Extra seconds that fire an event. */
    seconds: number[];
    /** Event name prefix, e.g. "VSL" → "VSL_50". */
    prefix: string;
  };
}

export interface Variant {
  id: string;
  name: string;
  /** Deep-merged over the base config. */
  patch: Partial<PlayerConfig>;
  /** Video test: play this other video's media. */
  videoId?: string;
}

export interface PublicExperiment {
  id: string;
  variants: (Variant & { weight: number })[];
}

/** What the player fetches from /v/:id/config.json */
export interface PublicVideo {
  id: string;
  title: string;
  duration: number;
  width: number;
  height: number;
  config: PlayerConfig;
  /** Signed access token appended to media URLs. */
  token: string;
  experiment: PublicExperiment | null;
  /** Durations/sizes of other videos referenced by a video experiment. */
  media: Record<string, { duration: number; width: number; height: number; token: string }>;
}

const rid = () => Math.random().toString(36).slice(2, 10);

export function newThumb(patch: Partial<Thumb> = {}): Thumb {
  return {
    id: rid(),
    enabled: false,
    from: 0,
    to: 0,
    image: "",
    title: "",
    text: "",
    buttonText: "Continuar viendo",
    url: "",
    bg: "#000000d9",
    fg: "#ffffff",
    buttonBg: "#16a34a",
    buttonFg: "#ffffff",
    ...patch,
  };
}

export function newHook(patch: Partial<Hook> = {}): Hook {
  return {
    id: rid(),
    at: 30,
    duration: 6,
    kind: "text",
    text: "No te vayas: lo más importante viene ahora 👇",
    image: "",
    countdown: 0,
    position: "top",
    bg: "#facc15",
    fg: "#111111",
    ...patch,
  };
}

export function newCta(patch: Partial<Cta> = {}): Cta {
  return {
    id: rid(),
    at: 60,
    kind: "button",
    position: "below",
    text: "QUIERO COMPRAR AHORA",
    url: "https://",
    bg: "#16a34a",
    fg: "#ffffff",
    size: "lg",
    image: "",
    pulse: true,
    shadow: true,
    newTab: false,
    html: "",
    selector: "",
    scrollTo: false,
    persist: true,
    ...patch,
  };
}

export const defaultConfig: PlayerConfig = {
  color: "#ef4444",
  speed: 1,
  pitchAt: 0,
  controls: { progress: true, time: false, volume: false, fullscreen: true, skip: false, speed: false, pip: false },
  style: { playButton: "md", smartPause: false, miniPlayer: false, restartOnEnd: false, startQuality: "auto", radius: 6, blockSeek: true },
  progress: { mode: "linear", strength: 2 },
  headline: { enabled: false, text: "", sub: "", fg: "#111111", size: "md" },
  autostart: {
    enabled: true,
    text: "Tu video ya comenzó",
    subtext: "Haz clic para escuchar",
    bg: "#ef4444",
    fg: "#ffffff",
    image: "",
    previewStart: 0,
  },
  resume: {
    enabled: true,
    title: "Ya empezaste a ver este video",
    continueText: "Continuar viendo",
    restartText: "Empezar de nuevo",
    bg: "#000000cc",
    fg: "#ffffff",
  },
  thumbs: {
    load: newThumb({ id: "load", buttonText: "Ver video" }),
    pause: [],
    end: newThumb({ id: "end", buttonText: "Quiero aprovechar la oferta" }),
  },
  hooks: [],
  ctas: [],
  pixels: { meta: false, google: false, tiktok: false, custom: false, percents: [25, 50, 75, 100], seconds: [], prefix: "VSL" },
};

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

/** Deep merge for plain objects; arrays and scalars from `patch` replace. */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (!isObj(base) || !isObj(patch)) return (patch === undefined ? base : (patch as T));
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = k in base ? deepMerge((base as Record<string, unknown>)[k], v) : v;
  return out as T;
}

/** Fills missing keys so configs saved by older versions keep working. */
export function withDefaults(c: unknown): PlayerConfig {
  const merged = deepMerge(defaultConfig, isObj(c) ? c : {});
  return {
    ...merged,
    thumbs: {
      load: newThumb({ ...defaultConfig.thumbs.load, ...merged.thumbs.load }),
      end: newThumb({ ...defaultConfig.thumbs.end, ...merged.thumbs.end }),
      pause: (merged.thumbs.pause ?? []).map((t) => newThumb(t)),
    },
    hooks: (merged.hooks ?? []).map((h) => newHook(h)),
    ctas: (merged.ctas ?? []).map((x) => newCta(x)),
  };
}

/** Maps real progress (0..1) to the displayed progress of the bar. */
export function displayProgress(x: number, p: PlayerConfig["progress"]) {
  x = Math.min(1, Math.max(0, x));
  if (p.mode !== "smart") return x;
  const k = Math.max(1, p.strength);
  return 1 - Math.pow(1 - x, k);
}
