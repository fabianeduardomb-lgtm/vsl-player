# VSL Player

Reproductor y hosting de video para páginas de venta (VSL, webinars, CPL), pensado para convertir:
que más gente dé play, que llegue al pitch y que haga clic en la oferta. Uso propio en tus páginas.

## Funciones

| Área | Qué incluye |
|---|---|
| Auto-Start | Arranque en silencio con aviso "haz clic para escuchar" (texto, colores o imagen propia), fragmento de fondo elegible, reinicio desde 0 con sonido |
| Título | Titular y subtítulo encima del video |
| Velocidad (Turbo) | Velocidad por defecto + pruebas A/B de velocidad |
| Barra inteligente | Avanza rápido al inicio y lento al final; intensidad configurable y testeable |
| CTA | Botón debajo o dentro del video, imagen como botón, HTML propio, revelar secciones ocultas de la página, scroll automático, pulse, sombra, persistencia para quien vuelve |
| Miniaturas | Al cargar, al pausar (por rango de tiempo, p. ej. después del pitch con un descuento) y al terminar |
| Ganchos | Mensajes, imágenes/GIF y cuentas regresivas en segundos concretos; Analytics sugiere los puntos de mayor abandono |
| Continuar viendo | Ofrece seguir donde se quedó o empezar de nuevo |
| Estilo | Color, bordes, tamaño del botón de play, controles (progreso, tiempo, volumen, ±10 s, velocidad 0.5–2x, PiP, pantalla completa), mini reproductor flotante al hacer scroll, pausa inteligente al cambiar de pestaña, calidad inicial, volver al inicio al terminar |
| Píxeles | Meta, Google (gtag), TikTok y dataLayer/GTM: play, CTA, % visto y segundos vistos |
| Pruebas A/B | Títulos, Auto-Start, velocidad, barra, miniatura, videos distintos o JSON libre. Reparto automático (Thompson sampling), probabilidad de ser la mejor, ganador automático al 95% y aplicación automática |
| Ventas | Webhooks de Hotmart, Kiwify, Stripe y genérico + píxel de página de gracias. Los enlaces de CTA llevan el código de la visita (`sck`, `client_reference_id`, `vsl`) |
| Analytics | Play rate, engagement, llegada al pitch, CTA, ventas, ingresos, ingreso por carga, embudo, curva de retención con marcadores, por día, por país/dispositivo/navegador, últimas ventas, ranking de videos |
| Seguridad | HLS cifrado AES-128, URLs firmadas que caducan, dominios permitidos, filtro y bloqueo opcional de VPN/centros de datos, bots excluidos |
| App móvil | Panel de métricas instalable en el celular (PWA) en `https://<tu-worker>/app/` |

## Piezas

| Carpeta | Qué es | Dónde corre |
|---|---|---|
| `player/` | El reproductor embebible (`player.js`, ~10 KB gzip + hls.js bajo demanda) | En tu página de ventas |
| `worker/` | Cloudflare Worker: video (R2), config, eventos, ventas, pruebas A/B y estadísticas (D1). También sirve la app móvil | Cloudflare |
| `panel/` | Panel Next.js: subir y convertir videos (FFmpeg), editor con vista previa, A/B, analytics | Tu PC (localhost) |

## Requisitos

- Node 20+ y pnpm
- FFmpeg y ffprobe en el PATH

## Uso en local

```bash
pnpm install
```

Copia las plantillas de configuración y pon en ambas el mismo `ADMIN_TOKEN` y el mismo `WEBHOOK_KEY`:
`worker/.dev.vars.example` → `worker/.dev.vars` y `panel/.env.example` → `panel/.env.local`.

```bash
pnpm build:player
```

En dos terminales:

```bash
pnpm dev:worker
```

```bash
pnpm dev:panel
```

Abre http://localhost:3000. La página de prueba de cada video está en `http://localhost:8787/p/<id>`
y la app móvil en `http://localhost:8787/app/`. Si cambias `player/src`, vuelve a ejecutar `pnpm build:player`.

## Publicar en Cloudflare

1. Crea una cuenta en Cloudflare e inicia sesión desde `worker/`: `npx wrangler login`
2. Crea el bucket y la base de datos: `npx wrangler r2 bucket create vsl-videos` y `npx wrangler d1 create vsl`.
   Copia el `database_id` que imprime el segundo comando en `worker/wrangler.jsonc`.
3. Define los secretos (valores largos y aleatorios, distintos entre sí):
   `npx wrangler secret put ADMIN_TOKEN`, `npx wrangler secret put WEBHOOK_KEY` y `npx wrangler secret put SIGNING_SECRET`
4. Publica (aplica las migraciones y despliega): `pnpm --filter worker deploy`.
   Obtienes `https://vsl-player.<tu-cuenta>.workers.dev`; puedes asignarle tu dominio desde Cloudflare.
5. En `panel/.env.local` pon esa URL en `NEXT_PUBLIC_WORKER_URL`, y los mismos `ADMIN_TOKEN` y `WEBHOOK_KEY`.
   Reinicia el panel. Los videos subidos en local no se migran: súbelos de nuevo.

Costes orientativos: el plan gratuito de Workers admite 100 000 peticiones al día. Cada visita hace varias
(config, segmentos de video, eventos), así que con tráfico pagado real conviene el plan Workers Paid (5 USD/mes).
R2 no cobra la salida de datos; cobra el almacenamiento por encima de 10 GB.

## Insertar en tu página

El panel (pestaña **Código y ventas**) te da:

```html
<vsl-player video="abc123xyz0"></vsl-player>
<script src="https://vsl-player.tu-cuenta.workers.dev/player.js" async></script>
```

Para revelar secciones de la página en el pitch, ocúltalas con `style="display:none"` y pon su selector en un CTA
de tipo "Mostrar elementos de mi página".

## Registrar ventas

- **Webhook (recomendado)**: copia la URL de tu plataforma desde el panel. Hotmart y Kiwify reciben el código de
  la visita en `sck`; Stripe Payment Links en `client_reference_id`. El reproductor los añade solos a los enlaces de tus CTA.
- **Página de gracias**: pega el fragmento del panel con el importe. Atribuye la venta al último video que vio ese navegador (30 días).

Los formatos de Hotmart y Kiwify se interpretan según su documentación pública: haz una compra de prueba
y comprueba que aparezca en "Últimas ventas" antes de lanzar tráfico.

## Notas

- La protección contra descargas (cifrado + enlaces firmados + dominios) dificulta mucho la descarga, pero ninguna protección web es absoluta.
- Los navegadores solo permiten autoplay en silencio; por eso Auto-Start muestra el aviso para activar el sonido.
- "Play" cuenta cuando la persona activa el sonido, no la vista previa silenciada.
- Las pruebas A/B necesitan tráfico: con pocas visitas por variante el ganador puede ser casualidad.
