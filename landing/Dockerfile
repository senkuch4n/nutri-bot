# La página pública: Astro la construye a archivos estáticos y los sirve un Caddy chico, el mismo que ya usa el proxy.
# Las dos URLs quedan dentro de las páginas: para cambiarlas hay que volver a construir.

# --- build ---
# Astro pide Node 22.23.4 o más nuevo (package.json); el panel y el bot siguen en Node 20.
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV ASTRO_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG PUBLIC_SITE_URL=https://numa.arzium.online
ARG PUBLIC_APP_URL=https://numa.arzium.com.ar
ENV PUBLIC_SITE_URL=$PUBLIC_SITE_URL PUBLIC_APP_URL=$PUBLIC_APP_URL
RUN npm run build

# --- run ---
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
