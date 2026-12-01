# Reproductor de VSL — Especificación (reimplementación propia inspirada en vTurb)

> Fuente: solo la web pública de vturb.com/es (16-10-2026). No se usa código, textos,
> marcas (Smart Autoplay™, Turbo™, Headlines™, Mini-Gancho™…) ni diseño de vTurb.
> Todos los nombres de abajo son provisionales y propios.

> **Decisión (16-10-2026):** uso propio con fines comerciales (tus páginas de venta con tráfico pagado), sin revender
> la herramienta: sin cuentas de clientes, planes ni facturación. Alcance: paridad completa de funciones (fases MVP, v2 y v3
> de abajo implementadas). El panel corre en local (FFmpeg) y lo público vive en Cloudflare (Worker + R2 + D1).
> Ver README.md. La sección "Negocio" queda como referencia.

## 1. Qué es el producto

Un reproductor de video embebible para **videos de ventas** (VSL, webinars, CPL) cuyo
único objetivo es convertir más. Tres palancas:

1. **Play rate**: que más gente empiece el video.
2. **Retención/engagement**: que lo vean hasta la oferta.
3. **Clic al CTA**: que lleguen al checkout.

Se compone de: panel web (subir videos, configurar, ver métricas), pipeline de video
(transcodificación + CDN), script de embed (el reproductor) y un colector de eventos.

## 2. Funcionalidades (mapeo público → nombre propio)

| # | En vTurb | Nombre propio | Qué hace | Prioridad |
|---|---|---|---|---|
| 1 | Smart Autoplay | **Auto-Start** | Arranca en silencio con un overlay "Tu video ya empezó, haz clic para escuchar". Al clic, reinicia desde 0 con sonido. Overlay personalizable, fragmento de fondo elegible, variantes A/B. | MVP |
| 2 | Estilo | **Skins** | Color, mostrar/ocultar barra y duración, controles (volumen, fullscreen, ±10 s, velocidad). | MVP |
| 3 | Botones de Acción | **CTA sincronizado** | Botón (o mostrar elementos de la página por selector CSS) al llegar a un segundo del video, no al tiempo de carga. Tamaño, texto, color, posición. | MVP |
| 4 | Continuar Viendo | **Resume** | Recuerda el segundo (localStorage) y ofrece "continuar" o "empezar de nuevo". Texto y colores personalizables. | MVP |
| 5 | Analíticas | **Analytics** | Play rate, engagement, curva de retención por segundo, filtros por país, dispositivo y navegador, clics en CTA, conversiones. | MVP (básico) |
| 6 | Progreso Inteligente | **Barra acelerada** | Barra de progreso no lineal (avanza rápido al inicio y lento al final) para que el video parezca más corto. Curva configurable y testeable. | v2 |
| 7 | Miniatura de Recuperación | **Pausa-oferta** | Al pausar *después* del segundo del pitch, muestra una imagen o oferta (descuento o bono). | v2 |
| 8 | Mini-Gancho | **Ganchos** | Mensajes o GIF superpuestos en segundos concretos (puntos de abandono), con duración. | v2 |
| 9 | Pixel | **Pixels** | Dispara eventos a Meta, Google, TikTok, Taboola, etc. al ver el 25/50/75/100 % o un segundo X, para crear audiencias. | v2 |
| 10 | Headlines | **Titulares A/B** | Varios títulos sobre el video; reparte tráfico y converge al ganador automáticamente. | v3 |
| 11 | Turbo | **Velocidad A/B** | Prueba velocidades (1.0x/1.1x/1.2x…) y fija la que más engagement o conversión da. | v3 |
| 12 | Prueba A/B | **Experimentos** | Varios videos (o elementos) bajo un único embed, con medición de conversión por variante. | v3 |
| 13 | Seguridad | **Anti-descarga** | HLS segmentado + URLs firmadas + cifrado AES-128. Disuade, no es DRM real. | MVP (HLS) / v2 (firmado) |
| 14 | Carga rápida | **Embed ligero** | Script pequeño, póster inmediato, carga diferida del motor HLS. | MVP |

Fuera de alcance: app móvil, programa de premios o podcast, soporte por chat.

## 3. Arquitectura

```
 Panel (Next.js) ──► API (Next.js route handlers / Node) ──► Postgres (config, usuarios, videos, experimentos)
        │                         │
        │ upload directo (S3 presigned)
        ▼                         ▼
 Storage S3/R2  ◄── Worker FFmpeg (cola) ──► HLS multi-bitrate (240p…1080p) + póster + sprites
        │
        ▼
      CDN  ──►  player.js (embed en la landing del cliente)
                    │  config JSON cacheada en CDN
                    │  eventos (beacon) ──► Colector /e ──► tabla de eventos (Postgres → ClickHouse si escala)
                    ▼
            Postback de ventas (Stripe/Hotmart/Kiwify/webhook genérico) ──► conversiones por variante
```

### Piezas

- **player.js**: TypeScript + hls.js (Safari usa HLS nativo), sin framework, < 30 KB gzip
  sin hls.js. Se monta en `<div data-vid="...">` y usa Shadow DOM para no chocar con el CSS de la landing.
- **Config del video**: JSON público por `videoId` en el CDN (skin, overlays, CTAs, ganchos,
  experimentos activos). Se invalida al guardar en el panel.
- **Identidad del visitante**: id anónimo en localStorage. La asignación de variante es
  `hash(visitorId + experimentId)`: estable sin servidor.
- **Eventos**: `load`, `autostart_shown`, `play`, `progress` (cada 5 s o por segundo,
  agrupados), `pause`, `cta_shown`, `cta_click`, `end`. Se envían con `navigator.sendBeacon`.
  El servidor deriva país (GeoIP) y dispositivo/navegador (user-agent).
- **Retención**: por video y variante, cuántos visitantes llegaron al segundo *s*. Se
  precalcula en agregados por minuto u hora.
- **Experimentos (v3)**: multi-armed bandit (Thompson sampling) sobre la métrica elegida
  (play rate, retención hasta el pitch, clic CTA, venta). Al alcanzar confianza, fija el ganador.
- **Conversión real**: el CTA añade `?vid=&var=&visitor=` al link del checkout. La plataforma
  de pago devuelve la venta por webhook o postback, que se cruza con la variante.

## 4. Stack propuesto

- Next.js (App Router) + TypeScript + Tailwind para el panel y la API.
- Postgres (Supabase o Neon) + Drizzle ORM. Auth: Auth.js o Supabase Auth.
- Storage + CDN: Cloudflare R2 + Cloudflare CDN (sin coste de salida, clave para video).
- Transcodificación: worker FFmpeg propio (Docker en Fly.io o Railway) con cola (pg-boss o BullMQ).
  Alternativa sin infraestructura: Mux o Cloudflare Stream (más caro por minuto, cero mantenimiento).
- Pagos de tu SaaS: Stripe con planes por número de plays.

## 5. Fases

1. **MVP**: upload → HLS → embed con Auto-Start, Skins, CTA sincronizado, Resume;
   eventos y panel con play rate, curva de retención y filtros.
2. **v2**: Barra acelerada, Pausa-oferta, Ganchos, Pixels, URLs firmadas.
3. **v3**: Titulares A/B, Velocidad A/B, Experimentos multi-video con bandit y postbacks de venta.
4. **Negocio**: planes, facturación por plays, límites, onboarding.

## 6. Riesgos

- **Coste de video**: el ancho de banda domina el coste. Por eso R2 y la facturación por plays.
- **Autoplay**: los navegadores solo permiten autoplay en silencio. Auto-Start depende de eso (es lo esperado).
- **Volumen de analytics**: Postgres sirve hasta millones de eventos al día. Después, ClickHouse.
- **Legal**: nombres y diseño propios. No usar marcas, textos ni assets de vTurb.
