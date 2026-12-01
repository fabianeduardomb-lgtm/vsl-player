import { deepMerge, displayProgress, withDefaults, type Cta, type Hook, type PlayerConfig, type PublicVideo, type Thumb } from "./config";
import { css } from "./styles";

// Origin that serves this script, config, video and the event collector.
const BASE = (() => {
  const src = (document.currentScript as HTMLScriptElement | null)?.src;
  return src ? new URL(src).origin : location.origin;
})();

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const QUALITY: Record<string, number> = { "360": 360, "720": 720, "1080": 1080 };

const icons = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  muted:
    '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z"/></svg>',
  volume:
    '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/><text x="12" y="16" font-size="6.5" text-anchor="middle" font-weight="700">10</text></svg>',
  fwd: '<svg viewBox="0 0 24 24"><path d="M12 5V1l5 5-5 5V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"/><text x="12" y="16" font-size="6.5" text-anchor="middle" font-weight="700">10</text></svg>',
  fullscreen: '<svg viewBox="0 0 24 24"><path d="M5 5h5V3H3v7h2zm9-2v2h5v5h2V3zM5 14H3v7h7v-2H5zm14 5h-5v2h7v-7h-2z"/></svg>',
  pip: '<svg viewBox="0 0 24 24"><path d="M19 11h-8v6h8v-6zm4 8V5a2 2 0 0 0-2-2H3a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h18a2 2 0 0 0 2-2zm-2 0H3V5h18v14z"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z"/></svg>',
  replay: '<svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/></svg>',
};

// ---------- small utilities ----------

function store<T>(key: string): T | null;
function store<T>(key: string, value: T | null): void;
function store<T>(key: string, value?: T | null) {
  try {
    if (value === undefined) {
      const raw = localStorage.getItem(key);
      return raw == null ? null : (JSON.parse(raw) as T);
    }
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return null;
  }
}

function randomId(len = 16) {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => abc[b % abc.length]).join("");
}

function visitorId() {
  let id = store<string>("vsl:u");
  if (!id) {
    id = randomId();
    store("vsl:u", id);
  }
  return id;
}

function fmt(t: number) {
  t = Math.max(0, Math.floor(t));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Only http(s) URLs are allowed in configured links and images. */
function safeUrl(u: string) {
  try {
    const url = new URL(u, location.href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

let hlsLoader: Promise<any> | null = null;
function loadHls(): Promise<any> {
  hlsLoader ??= new Promise((resolve, reject) => {
    if ((window as any).Hls) return resolve((window as any).Hls);
    const s = document.createElement("script");
    s.src = `${BASE}/hls.min.js`;
    s.async = true;
    s.onload = () => resolve((window as any).Hls);
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return hlsLoader;
}

type Last = { s: string; v: string; u: string; ts: number };

function send(path: string, payload: object) {
  const body = JSON.stringify(payload);
  const url = `${BASE}${path}`;
  if (!(navigator.sendBeacon && navigator.sendBeacon(url, body))) {
    fetch(url, { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
  }
}

// ---------- the element ----------

type Mode = "loading" | "preview" | "resume" | "idle" | "real";

class VslPlayer extends HTMLElement {
  private root!: ShadowRoot;
  private video!: HTMLVideoElement;
  private holder!: HTMLDivElement;
  private frame!: HTMLDivElement;
  private overlay!: HTMLDivElement;
  private hooksEl!: HTMLDivElement;
  private insideEl!: HTMLDivElement;
  private ctasEl!: HTMLDivElement;
  private headlineEl!: HTMLDivElement;
  private fill!: HTMLDivElement;
  private timeEl: HTMLElement | null = null;

  private data!: PublicVideo;
  private cfg!: PlayerConfig;
  private vid = "";
  private mediaId = "";
  private token = "";
  private duration = 0;
  private experimentId = "";
  private variantId = "";
  private session = randomId();
  private visitor = visitorId();
  private mode: Mode = "loading";
  private started = false;
  private maxT = 0;
  /** Furthest second reached by normal playback; forward seeks beyond it are undone. */
  private allowedT = 0;
  private lastT = 0;
  private lastHb = 0;
  private lastSave = 0;
  private shownCtas = new Set<string>();
  private firedPixels = new Set<string>();
  private hideTimer = 0;
  private autoPaused = false;
  private miniClosed = false;
  private pauseThumbShown = false;

  connectedCallback() {
    if (this.root) return;
    this.vid = (this.getAttribute("video") ?? "").trim();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${css}</style>
      <div class="headline" hidden></div>
      <div class="holder">
        <div class="frame" part="frame">
          <video playsinline webkit-playsinline preload="metadata"></video>
          <div class="hooks"></div>
          <div class="inside-ctas"></div>
          <div class="overlay"></div>
          <div class="chrome">
            <div class="controls"></div>
            <div class="bar"><div class="fill"></div></div>
          </div>
          <button class="mini-close" aria-label="Cerrar mini reproductor">${icons.close}</button>
        </div>
      </div>
      <div class="ctas"></div>`;
    this.holder = this.root.querySelector(".holder")!;
    this.frame = this.root.querySelector(".frame")!;
    this.video = this.root.querySelector("video")!;
    this.overlay = this.root.querySelector(".overlay")!;
    this.hooksEl = this.root.querySelector(".hooks")!;
    this.insideEl = this.root.querySelector(".inside-ctas")!;
    this.ctasEl = this.root.querySelector(".ctas")!;
    this.headlineEl = this.root.querySelector(".headline")!;
    this.fill = this.root.querySelector(".fill")!;
    this.init().catch((err) => {
      console.error("[vsl-player]", err);
      this.overlay.innerHTML = `<div class="error">No se pudo cargar el video</div>`;
    });
  }

  private async init() {
    const res = await fetch(`${BASE}/v/${encodeURIComponent(this.vid)}/config.json`, { credentials: "omit" });
    if (res.status === 403) {
      // Blocked domain or filtered traffic: render nothing.
      this.style.display = "none";
      return;
    }
    if (!res.ok) throw new Error(`config ${res.status}`);
    this.data = await res.json();

    // The panel passes unsaved settings for its live preview.
    const override = this.getAttribute("config");
    let base: unknown = override ? JSON.parse(override) : this.data.config;
    this.mediaId = this.data.id;
    this.token = this.data.token;
    this.duration = this.data.duration;
    let { width, height } = this.data;

    const exp = this.data.experiment;
    const forced = this.getAttribute("variant");
    if (exp && exp.variants.length) {
      const key = `vsl:x:${exp.id}`;
      let chosen = exp.variants.find((v) => v.id === (forced ?? store<string>(key)));
      if (!chosen) {
        let r = Math.random() * exp.variants.reduce((a, v) => a + v.weight, 0);
        chosen = exp.variants.find((v) => (r -= v.weight) <= 0) ?? exp.variants[0];
        store(key, chosen.id);
      }
      this.experimentId = exp.id;
      this.variantId = chosen.id;
      if (!override) base = deepMerge(base, chosen.patch);
      const m = chosen.videoId ? this.data.media[chosen.videoId] : undefined;
      if (chosen.videoId && m) {
        this.mediaId = chosen.videoId;
        this.token = m.token;
        this.duration = m.duration;
        width = m.width;
        height = m.height;
      }
    }
    this.cfg = withDefaults(base);

    if (width && height) this.style.setProperty("--ar", `${width} / ${height}`);
    this.style.setProperty("--accent", this.cfg.color);
    this.style.setProperty("--radius", `${this.cfg.style.radius}px`);
    this.frame.dataset.play = this.cfg.style.playButton;
    this.video.poster = `${BASE}/v/${this.mediaId}/poster.jpg`;
    this.frame.classList.toggle("no-progress", !this.cfg.controls.progress);
    this.renderHeadline();

    this.track("load");
    if (!this.hasAttribute("notrack")) store<Last>("vsl:last", { s: this.session, v: this.vid, u: this.visitor, ts: Date.now() });
    await this.attachSource();
    this.bindEvents();
    this.buildControls();
    this.restorePersistedCtas();
    this.setupMiniPlayer();

    const saved = store<number>(this.key("pos")) ?? 0;
    if (this.cfg.resume.enabled && saved > 5 && saved < this.duration - 5) this.showResume(saved);
    else if (this.cfg.autostart.enabled) this.showPreview();
    else this.showIdle();
  }

  /** Public: starts playing with sound at a second (used by the panel preview). */
  start(at = 0) {
    if (this.cfg) this.startReal(at);
  }

  private key(name: string) {
    return `vsl:${name}:${this.vid}`;
  }

  private async attachSource() {
    const src = `${BASE}/v/${this.mediaId}/master.m3u8?t=${encodeURIComponent(this.token)}`;
    if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
      this.video.src = src;
      return;
    }
    const Hls = await loadHls();
    if (!Hls?.isSupported()) throw new Error("HLS no soportado");
    const hls = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 20 });
    const q = QUALITY[this.cfg.style.startQuality];
    if (q) {
      hls.on(Hls.Events.MANIFEST_PARSED, (_: unknown, d: { levels: { height: number; width: number }[] }) => {
        const i = d.levels.findIndex((l) => Math.min(l.height, l.width) >= q);
        hls.startLevel = i >= 0 ? i : d.levels.length - 1;
      });
    }
    hls.loadSource(src);
    hls.attachMedia(this.video);
  }

  private seek(t: number) {
    if (this.video.readyState >= 1) this.video.currentTime = t;
    else this.video.addEventListener("loadedmetadata", () => (this.video.currentTime = t), { once: true });
  }

  private renderHeadline() {
    const h = this.cfg.headline;
    if (!h.enabled || !h.text) return;
    this.headlineEl.hidden = false;
    this.headlineEl.className = `headline ${h.size}`;
    this.headlineEl.style.color = h.fg;
    this.headlineEl.innerHTML = `<div class="h-text">${esc(h.text)}</div>${h.sub ? `<div class="h-sub">${esc(h.sub)}</div>` : ""}`;
  }

  // ---------- modes ----------

  private setMode(mode: Mode) {
    this.mode = mode;
    this.frame.dataset.mode = mode;
  }

  /** Muted autoplay with a "click to listen" overlay. */
  private showPreview() {
    this.setMode("preview");
    const a = this.cfg.autostart;
    this.overlay.innerHTML = a.image
      ? `<button class="autostart-img" aria-label="${esc(a.text)}"><img src="${esc(safeUrl(a.image))}" alt=""></button>`
      : `<button class="autostart" style="background:${esc(a.bg)};color:${esc(a.fg)}">
          <span class="as-icon">${icons.muted}</span>
          <span class="as-text">${esc(a.text)}</span>
          <span class="as-sub">${esc(a.subtext)}</span>
        </button>`;
    this.video.muted = true;
    this.video.loop = true;
    this.seek(a.previewStart);
    this.video.play().catch(() => {
      /* Low-power mode etc.: the overlay still invites the click. */
    });
    this.overlay.onclick = () => this.startReal(0);
  }

  private showResume(at: number) {
    this.setMode("resume");
    const r = this.cfg.resume;
    this.overlay.innerHTML = `
      <div class="resume" style="background:${esc(r.bg)};color:${esc(r.fg)}">
        <div class="r-title">${esc(r.title)}</div>
        <div class="r-actions">
          <button class="r-btn primary" data-act="continue">${icons.play}<span>${esc(r.continueText)}</span></button>
          <button class="r-btn" data-act="restart"><span>${esc(r.restartText)}</span></button>
        </div>
      </div>`;
    this.seek(at);
    this.overlay.onclick = (e) => {
      const act = (e.target as HTMLElement).closest("button")?.dataset.act;
      if (act === "continue") this.startReal(at);
      else if (act === "restart") this.startReal(0);
    };
  }

  private showIdle() {
    this.setMode("idle");
    const load = this.cfg.thumbs.load;
    if (load.enabled) {
      this.renderThumb(load, () => this.startReal(0));
      return;
    }
    this.overlay.innerHTML = `<button class="bigplay" aria-label="Reproducir">${icons.play}</button>`;
    this.overlay.onclick = () => this.startReal(0);
  }

  /** Full overlay with image, texts and a button. `onMain` runs when the button has no URL. */
  private renderThumb(t: Thumb, onMain: () => void) {
    const url = safeUrl(t.url);
    const btnStyle = `background:${esc(t.buttonBg)};color:${esc(t.buttonFg)}`;
    this.overlay.innerHTML = `
      <div class="thumb" style="background:${esc(t.bg)};color:${esc(t.fg)}">
        ${t.image ? `<img class="t-img" src="${esc(safeUrl(t.image))}" alt="">` : ""}
        <div class="t-body">
          ${t.title ? `<div class="t-title">${esc(t.title)}</div>` : ""}
          ${t.text ? `<div class="t-text">${esc(t.text)}</div>` : ""}
          ${
            t.buttonText
              ? url
                ? `<a class="t-btn" style="${btnStyle}">${esc(t.buttonText)}</a>`
                : `<button class="t-btn" data-act="main" style="${btnStyle}">${esc(t.buttonText)}</button>`
              : ""
          }
        </div>
      </div>`;
    const link = this.overlay.querySelector<HTMLAnchorElement>("a.t-btn");
    if (link) {
      link.href = this.decorate(url);
      link.addEventListener("click", () => this.onCtaClick());
    }
    this.overlay.onclick = (e) => {
      const target = e.target as HTMLElement;
      if (target.closest("a")) return;
      if (target.closest('[data-act="main"]') || !target.closest(".t-body")) onMain();
    };
  }

  private startReal(at: number) {
    this.setMode("real");
    this.clearOverlay();
    const v = this.video;
    v.loop = false;
    v.muted = false;
    // Our own jumps (resume, restart) are always allowed.
    this.allowedT = Math.max(this.allowedT, at);
    this.lastT = at;
    v.currentTime = at;
    v.playbackRate = this.cfg.speed;
    v.play().catch(() => {
      // Unmuted play refused: fall back to muted so the video at least runs.
      v.muted = true;
      v.play().catch(() => {});
    });
    if (!this.started) {
      this.started = true;
      this.maxT = at;
      this.track("play", at);
      this.pixel("play");
    }
    this.renderControls();
    this.poke();
  }

  private clearOverlay() {
    this.overlay.innerHTML = "";
    this.overlay.onclick = null;
    this.pauseThumbShown = false;
  }

  // ---------- controls ----------

  private buildControls() {
    const c = this.cfg.controls;
    const parts: string[] = [];
    if (c.skip) parts.push(`<button data-c="back" aria-label="Atrás 10s">${icons.back}</button>`);
    parts.push(`<button data-c="play" aria-label="Reproducir/Pausar">${icons.pause}</button>`);
    if (c.skip && !this.cfg.style.blockSeek) parts.push(`<button data-c="fwd" aria-label="Adelante 10s">${icons.fwd}</button>`);
    if (c.volume) parts.push(`<button data-c="mute" aria-label="Sonido">${icons.volume}</button>`);
    if (c.time) parts.push(`<span class="time"></span>`);
    parts.push(`<span class="spacer"></span>`);
    if (c.speed) parts.push(`<button data-c="speed" class="speed">1x</button>`);
    if (c.pip && document.pictureInPictureEnabled) parts.push(`<button data-c="pip" aria-label="Imagen en imagen">${icons.pip}</button>`);
    if (c.fullscreen) parts.push(`<button data-c="fs" aria-label="Pantalla completa">${icons.fullscreen}</button>`);
    const controls = this.root.querySelector(".controls") as HTMLDivElement;
    controls.innerHTML = parts.join("");
    this.timeEl = controls.querySelector(".time");
    controls.onclick = (e) => {
      e.stopPropagation();
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn) return;
      const v = this.video;
      switch (btn.dataset.c) {
        case "play":
          this.toggle();
          break;
        case "back":
          v.currentTime = Math.max(0, v.currentTime - 10);
          break;
        case "fwd":
          v.currentTime = Math.min(this.duration, v.currentTime + 10);
          break;
        case "mute":
          v.muted = !v.muted;
          break;
        case "speed": {
          const i = SPEEDS.indexOf(v.playbackRate);
          v.playbackRate = SPEEDS[(i + 1) % SPEEDS.length];
          break;
        }
        case "pip":
          if (document.pictureInPictureElement) document.exitPictureInPicture();
          else v.requestPictureInPicture?.().catch(() => {});
          break;
        case "fs":
          this.fullscreen();
          break;
      }
      this.renderControls();
      this.poke();
    };
    this.root.querySelector(".mini-close")!.addEventListener("click", (e) => {
      e.stopPropagation();
      this.miniClosed = true;
      this.setMini(false);
    });
  }

  private renderControls() {
    const v = this.video;
    const playBtn = this.root.querySelector('[data-c="play"]');
    if (playBtn) playBtn.innerHTML = v.paused ? icons.play : icons.pause;
    const muteBtn = this.root.querySelector('[data-c="mute"]');
    if (muteBtn) muteBtn.innerHTML = v.muted ? icons.muted : icons.volume;
    const speedBtn = this.root.querySelector('[data-c="speed"]');
    if (speedBtn) speedBtn.textContent = `${v.playbackRate}x`;
  }

  private toggle() {
    const v = this.video;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  private fullscreen() {
    const v = this.video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    if (document.fullscreenElement) document.exitFullscreen();
    else if (this.frame.requestFullscreen) this.frame.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
    else v.webkitEnterFullscreen?.();
  }

  /** Shows the controls and hides them again after a while of playing. */
  private poke() {
    this.frame.classList.add("active");
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      if (!this.video.paused) this.frame.classList.remove("active");
    }, 2500);
  }

  // ---------- mini player ----------

  private setupMiniPlayer() {
    if (!this.cfg.style.miniPlayer || !("IntersectionObserver" in window)) return;
    new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) this.miniClosed = false;
        this.setMini(!entry.isIntersecting && this.mode === "real" && !this.video.paused && !this.miniClosed);
      },
      { threshold: 0.25 },
    ).observe(this.holder);
  }

  private setMini(on: boolean) {
    this.frame.classList.toggle("mini", on);
  }

  // ---------- events ----------

  private bindEvents() {
    const v = this.video;
    v.addEventListener("click", () => {
      if (this.mode !== "real") return;
      this.toggle();
      this.poke();
    });
    this.frame.addEventListener("pointermove", () => this.mode === "real" && this.poke());
    v.addEventListener("play", () => {
      this.renderControls();
      if (this.pauseThumbShown) this.clearOverlay();
    });
    v.addEventListener("pause", () => {
      this.renderControls();
      this.frame.classList.add("active");
      if (this.mode !== "real" || v.ended) return;
      this.flush();
      if (!this.autoPaused) this.onUserPause();
    });
    v.addEventListener("timeupdate", () => this.onTime());
    // Covers every way of seeking: native iOS fullscreen controls, PiP, keyboard, dev tools.
    v.addEventListener("seeking", () => {
      if (this.mode !== "real" || !this.cfg.style.blockSeek) return;
      if (v.currentTime > this.allowedT + 1) v.currentTime = this.allowedT;
    });
    v.addEventListener("ended", () => this.onEnded());
    const flush = () => this.flush();
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flush();
        if (this.cfg.style.smartPause && this.mode === "real" && !v.paused && !document.pictureInPictureElement) {
          this.autoPaused = true;
          v.pause();
        }
      } else if (this.autoPaused) {
        this.autoPaused = false;
        v.play().catch(() => {});
      }
    });
  }

  private onUserPause() {
    const t = this.video.currentTime;
    const thumb = this.cfg.thumbs.pause.find((p) => p.enabled && t >= p.from && (p.to <= p.from || t < p.to));
    if (!thumb) return;
    this.pauseThumbShown = true;
    this.renderThumb(thumb, () => {
      this.clearOverlay();
      this.video.play().catch(() => {});
    });
  }

  private onEnded() {
    if (this.mode !== "real") return;
    this.maxT = this.duration;
    this.track("end", this.maxT);
    this.pixelProgress(this.duration);
    store(this.key("pos"), null);
    this.setMini(false);
    const end = this.cfg.thumbs.end;
    if (end.enabled) {
      this.renderThumb(end, () => this.startReal(0));
    } else if (this.cfg.style.restartOnEnd) {
      this.video.currentTime = 0;
      this.overlay.innerHTML = `<button class="bigplay" aria-label="Ver de nuevo">${icons.replay}</button>`;
      this.overlay.onclick = () => this.startReal(0);
    }
  }

  private onTime() {
    const v = this.video;
    if (this.mode !== "real") return;
    const t = v.currentTime;
    const d = this.duration || v.duration || 1;
    // Only steady playback extends the allowed range, never a jump.
    if (!v.seeking && t >= this.lastT && t - this.lastT < 3) this.allowedT = Math.max(this.allowedT, t);
    this.lastT = t;
    this.fill.style.width = `${displayProgress(t / d, this.cfg.progress) * 100}%`;
    if (this.timeEl) this.timeEl.textContent = `${fmt(t)} / ${fmt(d)}`;

    if (t > this.maxT) this.maxT = t;
    const now = Date.now();
    if (now - this.lastHb > 5000) {
      this.lastHb = now;
      this.track("hb", this.maxT);
    }
    if (now - this.lastSave > 2000 && !v.ended) {
      this.lastSave = now;
      store(this.key("pos"), t);
    }
    for (const cta of this.cfg.ctas) if (t >= cta.at && !this.shownCtas.has(cta.id)) this.showCta(cta, true);
    this.renderHooks(t);
    this.pixelProgress(this.maxT);
  }

  private flush() {
    if (this.started) this.track("hb", this.maxT);
  }

  // ---------- hooks ----------

  private renderHooks(t: number) {
    const active = this.cfg.hooks.filter((h) => t >= h.at && t < h.at + h.duration);
    const ids = active.map((h) => h.id).join(",");
    if (this.hooksEl.dataset.ids !== ids) {
      this.hooksEl.dataset.ids = ids;
      this.hooksEl.innerHTML = active.map((h) => this.hookHtml(h)).join("");
    }
    for (const h of active) {
      if (h.kind !== "countdown") continue;
      const el = this.hooksEl.querySelector<HTMLElement>(`[data-hook="${h.id}"] .hk-count`);
      const total = h.countdown || h.duration;
      if (el) el.textContent = fmt(Math.max(0, total - (t - h.at)));
    }
  }

  private hookHtml(h: Hook) {
    const style = `background:${esc(h.bg)};color:${esc(h.fg)}`;
    let inner = "";
    if (h.kind === "image" && h.image) inner = `<img src="${esc(safeUrl(h.image))}" alt="">${h.text ? `<span>${esc(h.text)}</span>` : ""}`;
    else if (h.kind === "countdown") inner = `<span>${esc(h.text)}</span><span class="hk-count"></span>`;
    else inner = `<span>${esc(h.text)}</span>`;
    const bare = h.kind === "image" && !h.text;
    return `<div class="hook ${h.position} ${h.kind}${bare ? " bare" : ""}" data-hook="${esc(h.id)}" style="${bare ? "" : style}">${inner}</div>`;
  }

  // ---------- CTAs ----------

  private restorePersistedCtas() {
    for (const cta of this.cfg.ctas) if (cta.persist && store(this.key(`cta:${cta.id}`))) this.showCta(cta, false);
  }

  /** Adds tracking references so payment platforms can report the sale back. */
  private decorate(url: string) {
    if (!url) return url;
    try {
      const u = new URL(url);
      const ref = `vsl_${this.session}`;
      if (/hotmart|kiwify/.test(u.hostname)) u.searchParams.set("sck", ref);
      else if (/stripe\.com$/.test(u.hostname)) u.searchParams.set("client_reference_id", ref);
      u.searchParams.set("vsl", this.session);
      return u.href;
    } catch {
      return url;
    }
  }

  private onCtaClick() {
    this.track("cta");
    this.pixel("cta");
  }

  private showCta(cta: Cta, animate: boolean) {
    this.shownCtas.add(cta.id);
    if (cta.persist && !this.hasAttribute("notrack")) store(this.key(`cta:${cta.id}`), 1);
    this.dispatchEvent(new CustomEvent("vsl:cta", { detail: { id: cta.id, at: cta.at }, bubbles: true, composed: true }));

    if (cta.kind === "reveal") {
      if (!cta.selector) return;
      let nodes: NodeListOf<HTMLElement>;
      try {
        nodes = document.querySelectorAll<HTMLElement>(cta.selector);
      } catch {
        return;
      }
      nodes.forEach((el) => {
        el.style.removeProperty("display");
        if (getComputedStyle(el).display === "none") el.style.display = "block";
        el.querySelectorAll("a, button").forEach((x) => x.addEventListener("click", () => this.onCtaClick(), { once: true }));
        el.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => (a.href = this.decorate(a.href)));
      });
      if (cta.scrollTo && animate && !this.hasAttribute("notrack") && nodes[0]) nodes[0].scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    let el: HTMLElement;
    if (cta.kind === "html") {
      // Written by the site owner in the panel, so it is trusted markup.
      el = document.createElement("div");
      el.className = "cta-html";
      el.innerHTML = cta.html;
      el.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => this.onCtaClick());
        if (a.href) a.href = this.decorate(a.href);
      });
    } else {
      const a = document.createElement("a");
      a.className = `cta ${cta.size}${cta.image ? " image" : ""}${cta.pulse ? " pulse" : ""}${cta.shadow ? " shadow" : ""}`;
      a.href = this.decorate(safeUrl(cta.url) || "#");
      if (cta.newTab) {
        a.target = "_blank";
        a.rel = "noopener";
      }
      if (cta.image) {
        const img = document.createElement("img");
        img.src = safeUrl(cta.image);
        img.alt = cta.text;
        a.appendChild(img);
      } else {
        a.textContent = cta.text;
        a.style.background = cta.bg;
        a.style.color = cta.fg;
      }
      a.addEventListener("click", () => this.onCtaClick());
      el = a;
    }
    if (animate) el.classList.add("in");
    (cta.position === "inside" ? this.insideEl : this.ctasEl).appendChild(el);
    // Not in the panel preview, where it would scroll the editor.
    if (cta.scrollTo && animate && cta.position === "below" && !this.hasAttribute("notrack")) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // ---------- pixels ----------

  private pixelsOn() {
    const p = this.cfg.pixels;
    return p.meta || p.google || p.tiktok || p.custom;
  }

  private pixelProgress(t: number) {
    if (!this.pixelsOn()) return;
    const p = this.cfg.pixels;
    const d = this.duration || 1;
    for (const pct of p.percents) if ((t / d) * 100 >= pct - 0.5) this.pixel(`${pct}pct`);
    for (const s of p.seconds) if (t >= s) this.pixel(`${s}s`);
  }

  private pixel(suffix: string) {
    if (!this.pixelsOn() || this.hasAttribute("notrack")) return;
    const name = `${this.cfg.pixels.prefix || "VSL"}_${suffix}`;
    if (this.firedPixels.has(name)) return;
    this.firedPixels.add(name);
    const params = { video_id: this.vid, video_title: this.data.title, variant: this.variantId || undefined };
    const w = window as any;
    const p = this.cfg.pixels;
    try {
      if (p.meta && typeof w.fbq === "function") w.fbq("trackCustom", name, params);
      if (p.google && typeof w.gtag === "function") w.gtag("event", name, params);
      if (p.tiktok && w.ttq?.track) w.ttq.track(name, params);
      if (p.custom) {
        (w.dataLayer ||= []).push({ event: name, ...params });
        this.dispatchEvent(new CustomEvent("vsl:event", { detail: { name, ...params }, bubbles: true, composed: true }));
      }
    } catch (err) {
      console.warn("[vsl-player] pixel", err);
    }
  }

  // ---------- tracking ----------

  private track(e: string, t = 0) {
    if (this.hasAttribute("notrack")) return;
    const payload: Record<string, unknown> = { v: this.vid, s: this.session, u: this.visitor, e, t: Math.round(t * 10) / 10 };
    if (e === "load" && this.experimentId) Object.assign(payload, { x: this.experimentId, va: this.variantId });
    send("/e", payload);
  }
}

if (!customElements.get("vsl-player")) customElements.define("vsl-player", VslPlayer);

// ---------- conversion pixel for the thank-you page ----------

type ConversionInput = { amount?: number; currency?: string; orderId?: string };

function vslConversion(input: ConversionInput = {}) {
  const last = store<Last>("vsl:last");
  // Attribute sales to a video seen in the last 30 days on this browser.
  if (!last || Date.now() - last.ts > 30 * 86400_000) return false;
  send("/c", { s: last.s, v: last.v, u: last.u, amount: input.amount ?? 0, currency: input.currency ?? "USD", order: input.orderId });
  return true;
}

const w = window as any;
w.vslConversion = vslConversion;
// Calls queued before the script loaded: window.vslq = [["conversion", {...}]]
for (const [cmd, arg] of (Array.isArray(w.vslq) ? w.vslq : []) as [string, ConversionInput][]) if (cmd === "conversion") vslConversion(arg);
w.vslq = { push: ([cmd, arg]: [string, ConversionInput]) => cmd === "conversion" && vslConversion(arg) };
