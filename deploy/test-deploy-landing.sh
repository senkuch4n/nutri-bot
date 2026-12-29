#!/usr/bin/env bash
# La página pública no puede voltear la app:  bash deploy/test-deploy-landing.sh
#
# Comprueba dos cosas de las que depende eso:
#   1. En compose.yml, landing arranca después de toda la app y nada de la app depende de ella. Si no puede arrancar,
#      `up -d` falla, y para entonces lo demás ya está corriendo. Vale también para el deploy que estrena un commit,
#      que todavía corre el deploy.sh anterior. Y con caddy apagado por perfil el compose tiene que seguir siendo válido.
#   2. En deploy.sh, el chequeo de la página tiene tope de tiempo y, si no responde, el deploy termina en error.
#
# El bloque del chequeo no está copiado acá: sale de deploy.sh, el `for` que recorre los servicios. Se corre con un docker
# de mentira. El orden se lee con `docker compose config`, que no levanta nada ni lee el deploy/.env real.
# Necesita Docker Compose y node.
set -euo pipefail

fail() {
  echo "FALLÓ: $1" >&2
  exit 1
}

here="$(cd "$(dirname "$0")" && pwd -P)"
dir="$(mktemp -d)"
trap 'rm -rf -- "$dir"' EXIT

# ---------- El orden de arranque ----------

cp "$here/compose.yml" "$dir/compose.yml"
printf 'services:\n  web: { env_file: !reset [] }\n  bot: { env_file: !reset [] }\n' > "$dir/sin-env.yml"
printf 'services:\n  caddy: { profiles: [apagado] }\n' > "$dir/sin-caddy.yml"

config() {
  env -u COMPOSE_PROFILES -u LANDING_DOMAIN DOMAIN=ensayo.example.test POSTGRES_PASSWORD=ensayo \
    docker compose -p nutribot-ensayo-landing --project-directory "$dir" -f "$dir/compose.yml" -f "$dir/sin-env.yml" \
    "$@" config --format json
}

config > "$dir/config.json" || fail 'compose.yml no es válido'
node -e '
const { services } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const fail = (message) => { console.error("FALLÓ: " + message); process.exit(1); };
const deps = (name) => Object.keys(services[name]?.depends_on ?? {});
if (!services.landing) fail("compose.yml no tiene el servicio landing");
const before = new Set();
const walk = (name) => deps(name).forEach((dep) => { if (!before.has(dep)) { before.add(dep); walk(dep); } });
walk("landing");
const missing = Object.keys(services).filter((name) => name !== "landing" && !before.has(name));
if (missing.length) fail("landing no arranca al final: no espera a " + missing.join(", "));
const waiting = Object.keys(services).filter((name) => deps(name).includes("landing"));
if (waiting.length) fail("la app no puede depender de landing, y dependen: " + waiting.join(", "));
for (const [name, dep] of Object.entries(services.landing.depends_on)) {
  if (dep.condition !== "service_started") fail("landing solo tiene que esperar a que " + name + " arranque");
}
' "$dir/config.json"
echo 'ok landing arranca al final'

config -f "$dir/sin-caddy.yml" > /dev/null || fail 'con caddy apagado por perfil, compose.yml deja de ser válido'
echo 'ok con caddy apagado'

# ---------- El chequeo de deploy.sh ----------

block="$(sed -n '/^  for svc in /,/^  done$/p' "$here/deploy.sh")"
[[ -n "$block" ]] || fail 'deploy.sh no tiene el `for` que revisa los servicios: no hay nada para probar.'
printf '%s\n' 'set -euo pipefail' "running=\$'web\nbot\nlanding'" "$block" 'echo revisados' > "$dir/block.sh"
printf '#!/bin/sh\necho "$*" >> "%s/calls"\ncase "$*" in\n  "compose config --services") printf "web\\nbot\\nlanding\\n" ;;\n  "compose exec "*) exit "$WGET" ;;\nesac\n' \
  "$dir" > "$dir/docker"
chmod +x "$dir/docker"

# qué devuelve el wget de la página
for wget in 0 1; do
  : > "$dir/calls"
  code=0
  out="$(PATH="$dir:$PATH" WGET="$wget" bash "$dir/block.sh" 2> "$dir/err")" || code=$?
  grep -qE '^compose exec -T landing wget (.* )?-T [1-9][0-9]? ' "$dir/calls" ||
    fail "el chequeo de la página no tiene tope de tiempo (wget -T): $(grep wget "$dir/calls" || echo 'no llama a wget')"
  if [[ "$wget" == 0 ]]; then
    [[ $code -eq 0 && "$out" == revisados ]] || fail 'la página responde y el chequeo no pasa'
    echo 'ok la página responde'
  else
    [[ $code -ne 0 ]] || fail 'la página no responde y el deploy sigue como si nada'
    grep -qx 'La página pública no responde.' "$dir/err" || fail 'la página no responde y el deploy no lo dice'
    echo 'ok la página no responde, con tope de tiempo'
  fi
done
