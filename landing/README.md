# Landing de Numa

La página pública del producto: una película que se recorre con el scroll y un hero que se puede
probar (elegís un horario en el chat y el turno cae en la agenda). Astro estático + Tailwind CSS v4 +
TypeScript, sin framework de interfaz ni librerías de animación.

## Comandos

Necesita Node 22.23.4 o más nuevo. Desde `landing/`:

```bash
npm ci
npm run dev       # desarrollo en :4321
npm run build     # sitio estático en dist/
npm run preview   # sirve dist/
npm run check     # tipos (astro check)
npm test          # lógica pura (vitest)
```

## Precio, links y dominio

- El precio y los links salen de `src/config/site.ts`. El precio se escribe una sola vez, como número.
- `PUBLIC_APP_URL`: el panel al que llevan "Creá tu cuenta", "Ingresar" y "Privacidad". Por defecto,
  `https://numa.arzium.com.ar`.
- `PUBLIC_SITE_URL`: el dominio de esta página, para el canonical y la imagen de Open Graph. No tiene
  valor por defecto: **hay que definirla al publicar**; sin ella, esas etiquetas no se generan.

Las dos se leen al construir.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| `src/components/scenes` | El texto de cada escena |
| `src/components/objects` | Lo que se mueve: celular, pantallas del panel, píldora |
| `src/components/shared` | Piezas comunes: placa, barra lateral, avatar, íconos |
| `src/data` | Los datos de muestra que se ven en las pantallas (personas inventadas) |
| `src/scripts` | La película. `timeline`, `geometry`, `token-path`, `slot`, `hero-clock` y `statement-motion` son cuentas puras con tests; `stage/` pinta |
| `src/scripts/poses` | Dónde está cada objeto en cada escena, para escritorio y celular |
| `src/styles` | Tokens del sistema de diseño (`global.css`), escenario, materiales y luz de los textos |

Los textos se enfocan y se encienden palabra por palabra: los tiempos están en `statement-motion.ts` y la
luz en `src/styles/statement.css`. Los acentos (`accent: true` en cada escena)
llevan un degradé verde que cruza la frase entera y se mueve apenas: sus colores y su ritmo son las variables
`--accent-*` de ese mismo archivo.

El cierre (`SiteFooter.astro`, `src/scripts/closing`, `src/styles/closing.css`) firma con Arzium: los puntos salen
de los píxeles de `src/assets/arzium-wordmark.webp`. Sus textos están en `src/data/closing.ts`.

Los colores son los temas del panel (`src/data/themes.ts`). El verde de Numa es el de siempre; en la escena
"Elegí tu color" el scroll recorre los demás, y el que se toca queda puesto en toda la página. Para que un
tono acompañe al tema se escribe con `--hue`, `--chroma` y `--glow`, no con un color fijo.

La letra manuscrita del editor de diseños es Caveat, con licencia OFL (`src/assets/fonts`).

Con movimiento reducido, cada escena es un cuadro quieto. Sin JavaScript, queda el hero posado y el
resto como texto.

## Por qué no es un workspace

Astro pide Node 22 y las imágenes de producción del panel usan Node 20. Por eso `landing/` tiene su
propio `package.json` y su propio lockfile, y no entra en el `npm install` de la raíz.
