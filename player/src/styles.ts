export const css = /* css */ `
:host { display: block; width: 100%; --accent: #ef4444; --radius: 6px; --ar: 16 / 9; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
* { box-sizing: border-box; }
button { font: inherit; cursor: pointer; border: 0; background: none; color: inherit; padding: 0; }
svg { width: 100%; height: 100%; fill: currentColor; display: block; }
[hidden] { display: none !important; }

/* Headline above the video */
.headline { text-align: center; margin: 0 0 14px; line-height: 1.2; }
.h-text { font-weight: 800; }
.h-sub { margin-top: 6px; opacity: .8; font-weight: 500; }
.headline.sm .h-text { font-size: clamp(16px, 3vw, 22px); } .headline.sm .h-sub { font-size: 14px; }
.headline.md .h-text { font-size: clamp(20px, 4vw, 30px); } .headline.md .h-sub { font-size: 16px; }
.headline.lg .h-text { font-size: clamp(24px, 5.2vw, 40px); } .headline.lg .h-sub { font-size: 18px; }

/* The holder keeps the space in the page; the frame can float out of it (mini player). */
.holder { position: relative; width: 100%; aspect-ratio: var(--ar); }
.frame {
  position: absolute; inset: 0; background: #000; overflow: hidden; border-radius: var(--radius);
  container-type: inline-size; user-select: none; -webkit-tap-highlight-color: transparent;
}
.frame:fullscreen { border-radius: 0; }
.frame.mini {
  position: fixed; inset: auto 16px 16px auto; width: min(340px, 62vw); height: auto; aspect-ratio: var(--ar);
  z-index: 2147483000; box-shadow: 0 12px 40px rgba(0,0,0,.45); animation: miniIn .25s ease-out;
}
@keyframes miniIn { from { opacity: 0; transform: translateY(16px); } }
.mini-close { display: none; position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; padding: 5px; border-radius: 50%; background: rgba(0,0,0,.6); color: #fff; z-index: 6; }
.frame.mini .mini-close { display: block; }
video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }

.overlay { position: absolute; inset: 0; display: grid; place-items: center; z-index: 4; }
.overlay:empty { pointer-events: none; }
.frame[data-mode="preview"] .overlay, .frame[data-mode="idle"] .overlay { cursor: pointer; }
.frame[data-mode="resume"] .overlay { background: rgba(0,0,0,.35); }

/* Muted autoplay invitation */
.autostart {
  display: flex; flex-direction: column; align-items: center; gap: .35em; text-align: center;
  padding: 1em 1.6em; border-radius: 14px; font-size: clamp(13px, 3.6cqw, 26px); line-height: 1.15;
  box-shadow: 0 10px 30px rgba(0,0,0,.35); animation: pulse 1.6s ease-in-out infinite;
}
.as-icon { width: 2.4em; height: 2.4em; }
.as-text { font-weight: 800; font-size: 1.1em; }
.as-sub { font-weight: 600; font-size: .8em; opacity: .95; }
.autostart-img { width: 100%; height: 100%; display: grid; place-items: center; }
.autostart-img img { max-width: 70%; max-height: 70%; animation: pulse 1.6s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); } }

/* Resume prompt */
.resume {
  display: flex; flex-direction: column; align-items: center; gap: .9em; text-align: center;
  padding: 1.1em 1.4em; border-radius: 12px; font-size: clamp(13px, 3.2cqw, 22px); max-width: 90%;
}
.r-title { font-weight: 700; }
.r-actions { display: flex; gap: .6em; flex-wrap: wrap; justify-content: center; }
.r-btn {
  display: inline-flex; align-items: center; gap: .4em; padding: .55em 1em; border-radius: 999px;
  border: 2px solid currentColor; font-weight: 700; font-size: .85em;
}
.r-btn svg { width: 1.2em; height: 1.2em; }
.r-btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }

/* Big play button */
.bigplay {
  width: clamp(56px, 14cqw, 96px); height: clamp(56px, 14cqw, 96px); border-radius: 50%;
  background: var(--accent); color: #fff; padding: 20%; padding-left: 23%; box-shadow: 0 8px 24px rgba(0,0,0,.4);
}
.frame[data-play="sm"] .bigplay { width: clamp(40px, 9cqw, 64px); height: clamp(40px, 9cqw, 64px); }
.frame[data-play="lg"] .bigplay { width: clamp(72px, 20cqw, 140px); height: clamp(72px, 20cqw, 140px); }
.error { color: #fff; font-size: 14px; opacity: .8; }

/* Load / pause / end thumbnails */
.thumb {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2.5cqw; padding: 4cqw; text-align: center; cursor: default;
}
.t-img { max-width: 100%; max-height: 55%; object-fit: contain; border-radius: 8px; }
.thumb:has(.t-img:only-child), .thumb .t-img:only-child { max-height: 100%; }
.t-body { display: flex; flex-direction: column; align-items: center; gap: 1.6cqw; }
.t-title { font-weight: 800; font-size: clamp(16px, 4.4cqw, 34px); line-height: 1.15; }
.t-text { font-size: clamp(13px, 2.8cqw, 20px); opacity: .92; max-width: 90%; }
.t-btn {
  display: inline-block; padding: .7em 1.4em; border-radius: 10px; font-weight: 800; text-decoration: none;
  font-size: clamp(14px, 3cqw, 22px); box-shadow: 0 6px 18px rgba(0,0,0,.3); cursor: pointer; animation: pulse 1.6s ease-in-out infinite;
}

/* Hooks over the video */
.hooks { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
.hook {
  position: absolute; left: 50%; transform: translateX(-50%); max-width: 88%; display: flex; align-items: center; gap: .5em;
  padding: .55em 1em; border-radius: 10px; font-weight: 800; font-size: clamp(13px, 3.2cqw, 24px); line-height: 1.2;
  text-align: center; box-shadow: 0 6px 20px rgba(0,0,0,.3); animation: hookIn .35s ease-out;
}
.hook.top { top: 5%; } .hook.bottom { bottom: 14%; } .hook.center { top: 50%; transform: translate(-50%, -50%); }
.hook img { max-height: 22cqw; max-width: 100%; }
.hook.bare { background: none; box-shadow: none; padding: 0; }
.hook .hk-count { font-variant-numeric: tabular-nums; padding: .1em .45em; border-radius: 6px; background: rgba(0,0,0,.18); }
@keyframes hookIn { from { opacity: 0; } }

/* Controls */
.chrome { position: absolute; left: 0; right: 0; bottom: 0; pointer-events: none; z-index: 5; }
.frame:not([data-mode="real"]) .chrome { display: none; }
.controls {
  display: flex; align-items: center; gap: 4px; padding: 28px 8px 6px; color: #fff;
  background: linear-gradient(transparent, rgba(0,0,0,.65)); opacity: 0; transition: opacity .25s; pointer-events: none;
}
.frame.active .controls { opacity: 1; pointer-events: auto; }
.controls button { width: 36px; height: 36px; padding: 7px; border-radius: 6px; }
.controls button:hover { background: rgba(255,255,255,.15); }
.controls .speed { width: auto; padding: 0 8px; font-weight: 700; font-size: 14px; }
.controls .time { font-size: 13px; font-variant-numeric: tabular-nums; padding: 0 4px; }
.spacer { flex: 1; }
.bar { height: 5px; background: rgba(255,255,255,.25); }
.no-progress .bar { display: none; }
.fill { height: 100%; width: 0; background: var(--accent); transition: width .25s linear; }

/* Calls to action */
.ctas { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.ctas:not(:empty) { margin-top: 16px; }
.inside-ctas { position: absolute; left: 0; right: 0; bottom: 12%; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 0 4%; z-index: 3; }
.inside-ctas .cta { width: auto; }
.cta {
  display: block; width: 100%; text-align: center; text-decoration: none; font-weight: 800; border-radius: 10px;
  transition: transform .15s;
}
.cta:hover { transform: translateY(-2px); }
.cta.shadow { box-shadow: 0 6px 18px rgba(0,0,0,.25); }
.cta.sm { max-width: 320px; padding: 10px 16px; font-size: 15px; }
.cta.md { max-width: 440px; padding: 14px 20px; font-size: 18px; }
.cta.lg { max-width: 600px; padding: 18px 24px; font-size: 22px; }
.cta.image { padding: 0; background: none; }
.cta.image img { display: block; width: 100%; height: auto; border-radius: inherit; }
.cta.pulse { animation: ctaPulse 1.8s ease-in-out infinite; }
.cta.in { animation: ctaIn .5s ease-out; }
.cta.in.pulse { animation: ctaIn .5s ease-out, ctaPulse 1.8s ease-in-out .5s infinite; }
.cta-html { width: 100%; }
.cta-html.in { animation: ctaIn .5s ease-out; }
@keyframes ctaIn { from { opacity: 0; transform: translateY(12px); } }
@keyframes ctaPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.04); } }

@media (prefers-reduced-motion: reduce) {
  .autostart, .autostart-img img, .t-btn, .cta.pulse, .cta.in.pulse { animation: none; }
}
`;
