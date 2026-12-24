#!/usr/bin/env bash
# Ensayo de backup.sh y de las restauraciones que explica deploy/README.md:  bash deploy/test-backup.sh
#
# Todo pasa en contenedores descartables: nunca lee el deploy/.env real ni toca la base de desarrollo, y el repositorio
# de restic es una carpeta en vez del bucket. backup.sh corre como en el VPS (root, Ubuntu 24.04, restic de apt; macOS
# no tiene flock) en un contenedor que usa el Docker de esta máquina por el socket. La base es el servicio `db` del
# compose.yml real, con todas las migraciones, en un proyecto de compose con nombre propio.
#
# Imágenes oficiales (se bajan si faltan): ubuntu:24.04 y postgres:16-alpine. Baja unos 95 MB de apt cada vez.
set -euo pipefail

# ---------- En esta máquina: levanta el "VPS" y, pase lo que pase, borra todo lo que creó ----------

outside() {
  local here file
  here="$(cd "$(dirname "$0")" && pwd -P)"
  docker info >/dev/null 2>&1 || { echo 'Docker no está disponible.' >&2; exit 3; }
  for file in deploy.sh backup.sh; do
    grep -q ' [89]>/tmp/nutribot-deploy.lock$' "$here/$file" || { echo "$file no usa el candado del deploy." >&2; exit 1; }
  done
  project="nutribot-ensayo-$(openssl rand -hex 4)"
  trap cleanup EXIT
  docker run --rm --init --name "$project-vps" -e "COMPOSE_PROJECT_NAME=$project" --tmpfs /repo:size=64m \
    -v /var/run/docker.sock:/var/run/docker.sock \
    --mount "type=bind,readonly,src=$here/backup.sh,dst=/opt/nutribot/deploy/backup.sh" \
    --mount "type=bind,readonly,src=$here/compose.yml,dst=/opt/nutribot/deploy/compose.yml" \
    --mount "type=bind,readonly,src=$here/test-backup.sh,dst=/test-backup.sh" \
    --mount "type=bind,readonly,src=${here%/*}/packages/db/prisma/migrations,dst=/migrations" \
    ubuntu:24.04 bash /test-backup.sh --inside
}

# shellcheck disable=SC2329  # la llama el trap
cleanup() {
  local name id
  docker rm -f "$project-vps" >/dev/null 2>&1 || true
  for name in "$project" "$project-nuevo"; do
    for id in $(docker ps -aq --filter "label=com.docker.compose.project=$name"); do docker rm -f "$id" >/dev/null; done
    for id in $(docker volume ls -q --filter "label=com.docker.compose.project=$name"); do docker volume rm "$id" >/dev/null; done
    for id in $(docker network ls -q --filter "label=com.docker.compose.project=$name"); do docker network rm "$id" >/dev/null; done
  done
}

# ---------- Adentro del contenedor ----------

fail() {
  echo "FALLÓ: $*" >&2
  [[ ! -s /work/last ]] || sed 's/^/    | /' /work/last >&2
  exit 1
}

# Corre backup.sh. Deja el código en $code y la salida en /work/last; /work/all las junta para buscar secretos al final.
run() {
  code=0
  timeout 120 "$script" "$@" > /work/last 2>&1 || code=$?
  cat /work/last >> /work/all
}

# restic sin pasar por backup.sh y con la contraseña tal cual: así se nota si el script la leyó cambiada.
direct() { RESTIC_REPOSITORY="$repo" RESTIC_PASSWORD="$password" restic --no-cache "$@"; }
dates() { direct snapshots --json --tag "$1" | grep -o '"time":"[0-9-]*' | cut -d '"' -f 4 | sort -r; }
snapshots() { ls "$repo/snapshots" 2>/dev/null || true; }
beats() { wc -l < /work/beats; }

no_leftovers() {
  local rest
  rest="$(find /tmp /var/tmp -mindepth 1 ! -name 'nutribot-*.lock')"
  [[ -z "$rest" ]] || fail "$1: quedaron temporales: $rest"
}

# must_fail <caso> <texto esperado> [argumentos]: código distinto de 0 y mensaje claro, sin subir nada ni avisar.
must_fail() {
  local name="$1" text="$2" before
  shift 2
  before="$(snapshots) $(beats)"
  run "$@"
  [[ $code -ne 0 ]] || fail "$name: terminó con código 0"
  grep -qF -- "$text" /work/last || fail "$name: la salida no dice «$text»"
  [[ "$(snapshots) $(beats)" == "$before" ]] || fail "$name: subió un respaldo o avisó al monitor"
  no_leftovers "$name"
  echo "   falla bien: $name"
}

# must_pass <caso> <avisos al monitor>: código 0, un snapshot nuevo y esa cantidad de avisos.
must_pass() {
  local before_snapshots before_beats
  before_snapshots="$(snapshots)" before_beats="$(beats)"
  run
  [[ $code -eq 0 ]] || fail "$1: terminó con código $code"
  [[ "$(snapshots)" != "$before_snapshots" ]] || fail "$1: no subió nada"
  [[ $(($(beats) - before_beats)) -eq $2 ]] || fail "$1: se esperaban $2 avisos al monitor"
  no_leftovers "$1"
  echo "   respalda: $1"
}

wait_for() {
  local i
  for ((i = 0; i < 300; i++)); do
    if "$@" >/dev/null 2>&1; then return; fi
    sleep 0.1
  done
  fail "no pasó a tiempo: $*"
}
deploy_lock_taken() { ! flock -n /tmp/nutribot-deploy.lock true; }

# conf_with VARIABLE=valor: la configuración buena con ese valor cambiado.
conf_with() { { grep -v "^${1%%=*}=" /work/good.conf; echo "$1"; } > "$conf"; }

db() { docker compose exec -T db "$@"; }
sql() { db psql -X -q -At -v ON_ERROR_STOP=1 -U nutri -d nutribot; }
start_db() {
  docker compose up -d --quiet-pull --wait db > /work/last 2>&1 || fail 'no levantó la base'
  wait_for db pg_isready -h 127.0.0.1 -U nutri -d nutribot
}
# Todo el esquema y todas las filas, en texto. Sin las líneas \restrict (llevan una clave al azar) y sin paréntesis
# (al restaurar, Postgres simplifica los de algunos CHECK).
db_text() { db pg_dump -U nutri nutribot | grep -vE '^\\(un)?restrict ' | tr -d '()'; }
# Cambia el pg_dump de la base descartable para que falle como podría fallar en producción.
# shellcheck disable=SC2016
fake_pg_dump() { db sh -c 'printf "#!/bin/sh\n%s\n" "$1" > /usr/local/bin/pg_dump' sh "$1"; }

# De una lista de días (del más nuevo al más viejo), los que conservan 14 diarios, 8 semanales y 12 mensuales.
policy() {
  local date week month last_week='' last_month='' days=0 weeks=0 months=0 keep
  while read -r date; do
    keep='' week="$(date -d "$date" +%G-%V)" month="${date%-*}"
    if [[ $days -lt 14 ]]; then days=$((days + 1)) keep=1; fi
    if [[ $weeks -lt 8 && "$week" != "$last_week" ]]; then weeks=$((weeks + 1)) last_week="$week" keep=1; fi
    if [[ $months -lt 12 && "$month" != "$last_month" ]]; then months=$((months + 1)) last_month="$month" keep=1; fi
    if [[ -n "$keep" ]]; then echo "$date"; fi
  done
}

inside() {
  local script=/opt/nutribot/deploy/backup.sh conf=/etc/nutribot/backup.conf repo=/repo/nutribot code=0
  # Secretos de mentira: al final se buscan en toda la salida. La contraseña tiene lo que rompería un `source` y
  # termina en "=", como las de `openssl rand -base64 32`.
  # shellcheck disable=SC2016
  local password='clave-2b7e $HOME `id` "x" \ =' real_dump='pg_dump.real "$@"'
  local wrong=otra-clave-91ac access_key=AKENSAYO77 secret_key=sk/ensayo+55= token=latido-c0de
  local db_password=pg-ensayo-3d1f token_key=dG9rZW4tZW5zYXlv= monitor=http://127.0.0.1:8080
  local project="$COMPOSE_PROJECT_NAME" pid before secret
  mkdir -p /work/old /etc/nutribot /www/cgi-bin
  : > /work/beats
  cd /opt/nutribot/deploy

  echo '1/7 Ubuntu 24.04 con los paquetes del VPS y la base con filas de muestra'
  # De Docker alcanza con el cliente: sus paquetes se extraen sin instalar (containerd, runc, etc. no hacen falta).
  { apt-get update && apt-get install -y --no-install-recommends restic curl busybox-static && cd /work &&
      apt-get download docker.io docker-compose-v2 && for deb in ./*.deb; do dpkg -x "$deb" /; done && cd - &&
      docker compose version; } > /work/last 2>&1 || fail 'no se pudieron instalar los paquetes'
  restic version
  # El monitor: /cgi-bin/latido responde 200 y anota el aviso; cualquier otra ruta da 404.
  printf '#!/bin/sh\necho x >> /work/beats\nprintf "Content-Type: text/plain\\r\\n\\r\\n"\n' > /www/cgi-bin/latido
  chmod +x /www/cgi-bin/latido
  busybox httpd -p 127.0.0.1:8080 -h /www
  printf '%s\n' DOMAIN=ensayo.example.test "POSTGRES_PASSWORD=$db_password" "INTEGRATION_TOKEN_KEY=$token_key" > .env
  start_db
  awk 1 /migrations/*/migration.sql | sql > /dev/null
  sql <<'SQL'
CREATE TABLE ensayo (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, nombre text NOT NULL, notas text,
  datos jsonb NOT NULL, foto bytea NOT NULL, monto numeric(12, 2) NOT NULL, creado timestamptz NOT NULL);
INSERT INTO ensayo (nombre, notas, datos, foto, monto, creado)
SELECT 'Paciente ñandú ' || n, CASE WHEN n % 3 > 0 THEN E'línea 1\nlínea 2\t\\fin' END, jsonb_build_object('n', n),
  (SELECT string_agg(decode(md5(random()::text || n || i), 'hex'), '') FROM generate_series(1, 64) i), n * 1.05,
  TIMESTAMPTZ '2026-01-01 03:00:00+00' + n * interval '1 hour'
FROM generate_series(1, 3000) n;
SQL
  db sh -c 'cd /usr/local/bin && mv pg_dump pg_dump.real && install -m 755 /dev/null pg_dump'
  fake_pg_dump "$real_dump"

  echo '2/7 configuración y primera vez'
  must_fail 'sin backup.conf' "Falta $conf"
  # Con comentario, línea vacía y sin salto de línea al final.
  printf '%s\n' '# comentario' '' "RESTIC_REPOSITORY=$repo" "AWS_ACCESS_KEY_ID=$access_key" \
    "AWS_SECRET_ACCESS_KEY=$secret_key" "HEARTBEAT_URL=$monitor/cgi-bin/latido?$token" "RESTIC_PASSWORD=$password" |
    head -c -1 > /work/good.conf
  install -m 644 /work/good.conf "$conf"
  must_fail 'backup.conf que puede leer cualquiera' 'chmod 600'
  chmod 600 "$conf"
  conf_with 'RESTIC_PASSWORD='
  must_fail 'backup.conf sin la contraseña' 'Falta RESTIC_PASSWORD'
  conf_with "RESTIC_PASSWORD=\"$password\""
  must_fail 'valor entre comillas' 'sin comillas'
  cp /work/good.conf "$conf"
  must_fail 'argumento desconocido' 'Uso:' respaldar
  must_fail 'repositorio sin crear' 'backup.sh init'
  [[ ! -e "$repo" ]] || fail 'el respaldo no puede crear el repositorio solo'
  run init
  [[ $code -eq 0 ]] || fail "init: terminó con código $code"
  direct cat config >/dev/null || fail 'el repositorio no abre con la contraseña tal como está en backup.conf'
  must_fail 'init por segunda vez' 'No se creó el repositorio' init

  echo '3/7 respaldo'
  must_pass 'todo bien, con aviso al monitor' 1
  [[ "$(direct ls latest --tag nutribot | grep '^/')" == $'/deploy.env\n/nutribot.dump' ]] || fail 'contenido inesperado'
  conf_with 'HEARTBEAT_URL='
  must_pass 'sin monitor configurado' 0
  conf_with "HEARTBEAT_URL=$monitor/no-existe?$token"
  must_pass 'el monitor no responde' 0
  grep -q 'no se pudo avisar al monitor' /work/last || fail 'no avisó que falló el monitor'
  cp /work/good.conf "$conf"

  echo '4/7 de a uno por vez, con un deploy en curso y cortado a la mitad'
  touch /work/deploying
  flock /tmp/nutribot-deploy.lock sh -c 'while [ -e /work/deploying ]; do sleep 0.1; done' &
  wait_for deploy_lock_taken
  "$script" > /work/first 2>&1 &
  pid=$!
  wait_for grep -q 'Hay un deploy en curso' /work/first
  # must_fail también comprueba que el primero no volcó nada mientras espera.
  must_fail 'un segundo respaldo mientras el primero espera al deploy' 'Ya hay un respaldo en curso'
  rm /work/deploying
  wait "$pid" || fail 'el primero tenía que terminar bien al soltarse el deploy'
  cat /work/first >> /work/all
  [[ $(beats) -eq 2 ]] || fail 'el primero tenía que avisar al monitor una vez'
  no_leftovers 'el primero'
  echo '   respalda: el primero, cuando termina el deploy'
  fake_pg_dump "$real_dump; while [ -e /tmp/pause ]; do sleep 0.1; done"
  db touch /tmp/pause
  "$script" > /work/first 2>&1 &
  pid=$!
  wait_for sh -c 'test -s /tmp/*/nutribot.dump'
  [[ "$(stat -c %a /tmp/*/ /tmp/*/*)" == $'700\n600\n600' ]] || fail 'los temporales tienen que ser privados'
  deploy_lock_taken || fail 'un deploy podría migrar en medio del dump'
  kill -TERM "$pid"
  if wait "$pid"; then fail 'cortado a la mitad: terminó con código 0'; fi
  cat /work/first >> /work/all
  grep -qF 'FALLIDO al volcar la base' /work/first || fail 'cortado a la mitad: la salida no lo dice'
  no_leftovers 'cortado a la mitad'
  [[ $(beats) -eq 2 ]] || fail 'cortado a la mitad: avisó al monitor'
  db rm /tmp/pause
  wait_for flock -n /tmp/nutribot-backup.lock true
  echo '   falla bien: cortado a la mitad (los temporales eran privados y se borraron)'

  echo '5/7 fallas'
  conf_with "RESTIC_PASSWORD=$wrong"
  must_fail 'contraseña equivocada' 'wrong password'
  cp /work/good.conf "$conf"
  fake_pg_dump 'exit 0'
  must_fail 'dump vacío' 'FALLIDO al validar el dump'
  fake_pg_dump 'echo esto no es un dump'
  must_fail 'dump dañado' 'FALLIDO al validar el dump'
  fake_pg_dump "$real_dump | head -c 2000000"
  must_fail 'dump cortado, con el índice entero' 'FALLIDO al validar el dump'
  fake_pg_dump "$real_dump --schema-only"
  must_fail 'dump sin datos' 'FALLIDO al validar el dump'
  fake_pg_dump "$real_dump; exit 1"
  must_fail 'pg_dump termina con error' 'FALLIDO al volcar la base'
  fake_pg_dump "$real_dump"
  docker compose stop db 2>/dev/null
  must_fail 'base caída' 'FALLIDO al volcar la base'
  start_db
  mv .env /work/env
  must_fail 'sin deploy/.env' 'Falta deploy/.env'
  mv /work/env .env
  # Quedan 100 KB libres: entran los candados de restic, pero no los datos.
  head -c "$((($(df -k --output=avail /repo | tail -n 1) - 100) * 1024))" /dev/zero > /repo/ballast
  must_fail 'subida que falla por la mitad' 'FALLIDO al subir el respaldo'
  rm /repo/ballast
  # Otro restic en curso: el respaldo sube, pero la retención no puede borrar, y entonces no se avisa al monitor.
  RESTIC_REPOSITORY="$repo" RESTIC_PASSWORD="$password" restic backup -q --no-cache --tag otra --stdin < <(sleep 600) &
  pid=$!
  wait_for sh -c "ls $repo/locks/*"
  before="$(beats)"
  run
  [[ $code -ne 0 ]] || fail 'retención que falla: terminó con código 0'
  grep -qF 'FALLIDO al aplicar la retención' /work/last || fail 'retención que falla: la salida no lo dice'
  [[ "$(beats)" == "$before" ]] || fail 'retención que falla: avisó al monitor'
  no_leftovers 'retención que falla'
  echo '   falla bien: retención que no puede borrar'
  kill -KILL "$pid"   # se corta sin sacar su candado del repositorio
  wait "$pid" 2>/dev/null || true
  must_pass 'después de las fallas, con un candado viejo en el repositorio' 1

  echo '6/7 retención: 14 diarios, 8 semanales y 12 mensuales, solo de los snapshots propios'
  { for i in {1..16}; do date -d "-$i days" +%F; done
    for i in {1..9}; do date -d "-$i weeks" +%F; done
    for i in {1..13}; do date -d "$(date +%Y-%m-15) -$i months" +%F; done; } | sort -ru > /work/dates
  # Cada uno con otra ruta y otro equipo, como quedarían después de cambiar de VPS.
  # shellcheck disable=SC2016
  { sed 's/$/ nutribot/' /work/dates; tail -n 3 /work/dates | sed 's/$/ otra/'; } |
    RESTIC_REPOSITORY="$repo" RESTIC_PASSWORD="$password" xargs -P 4 -L 1 sh -ec '
      mkdir -p "/work/old/$0-$1"; cd "/work/old/$0-$1"; echo "$0" > fecha
      restic backup -q --no-cache --no-lock --time "$0 06:30:00" --host "vps-$0" --tag "$1" fecha'
  must_pass 'con respaldos viejos en el repositorio' 1
  { date +%F; cat /work/dates; } | policy > /work/expected
  dates nutribot | diff /work/expected - > /work/last || fail 'no quedaron los respaldos que dice la política'
  dates otra | diff <(tail -n 3 /work/dates) - > /work/last || fail 'la retención tocó snapshots de otra etiqueta'
  echo "   de $(wc -l < /work/dates) días viejos quedaron $(($(wc -l < /work/expected) - 1)); de otra etiqueta, los 3 más viejos siguen"

  echo '7/7 restauraciones de la guía'
  db_text > /work/before
  cp .env /work/env
  docker compose stop db 2>/dev/null
  rm .env
  export COMPOSE_PROJECT_NAME="$project-nuevo"
  run restic restore latest --tag nutribot --target /root/restaurar
  [[ $code -eq 0 ]] || fail 'no se pudo bajar el respaldo'
  install -m 600 /root/restaurar/deploy.env .env
  cmp .env /work/env || fail 'el .env restaurado es distinto'
  start_db
  [[ -z "$(sql <<< "SELECT tablename FROM pg_tables WHERE schemaname = 'public'")" ]] || fail 'la base nueva no estaba vacía'
  db pg_restore -U nutri -d nutribot --single-transaction < /root/restaurar/nutribot.dump
  db_text | diff /work/before - > /work/last || fail 'la base restaurada es distinta'
  echo "   VPS nuevo: $(sql <<< 'SELECT count(*) FROM ensayo') filas de muestra; esquema y datos idénticos"
  # Volver atrás un deploy: después del dump cambiaron datos y otra migración agregó una tabla.
  sql <<< 'DELETE FROM ensayo WHERE id > 10; CREATE TABLE ensayo_nueva (id bigint REFERENCES ensayo (id));'
  db psql -q -U nutri -d postgres -c 'ALTER DATABASE nutribot RENAME TO nutribot_antes'
  db createdb -U nutri nutribot
  db pg_restore -U nutri -d nutribot --single-transaction < /root/restaurar/nutribot.dump
  db_text | diff /work/before - > /work/last || fail 'la base devuelta al dump es distinta'
  echo '   volver al dump de un deploy: esquema y datos idénticos, sin restos de lo posterior'

  for secret in "$password" "$wrong" "$access_key" "$secret_key" "$repo" "$token" "$db_password" "$token_key"; do
    if grep -nF -- "$secret" /work/all > /work/last; then fail 'la salida muestra un secreto'; fi
  done
  echo "   ningún secreto en las $(wc -l < /work/all) líneas de salida de backup.sh"
  echo 'test-backup: OK'
}

if [[ "${1:-}" == --inside ]]; then inside; else outside; fi; exit
