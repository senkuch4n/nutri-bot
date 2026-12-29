#!/usr/bin/env bash
# Ensayo de backup.sh y de los bloques de deploy/README.md:  bash deploy/test-backup.sh
#
# Los bloques no están copiados acá: salen de la guía y se pegan en una consola, así el texto y el ensayo no se separan.
# Todo pasa en contenedores descartables: nunca lee el deploy/.env real ni toca la base de desarrollo.
#
# El "VPS" es un ubuntu:24.04 (macOS no tiene flock) que usa el Docker de esta máquina por el socket, con el
# compose.yml real en un proyecto con nombre propio. Se reemplaza solo lo que no entra en un contenedor: las imágenes de
# la web y del bot (ver stand_ins), el editor y el bucket, que es una carpeta.
#
# Imágenes oficiales (se bajan si faltan): ubuntu:24.04 y postgres:16-alpine. Baja unos 95 MB de apt cada vez.
set -euo pipefail

# ---------- En esta máquina: levanta el "VPS" y, pase lo que pase, borra todo lo que creó ----------

outside() {
  local here file mounts=()
  here="$(cd "$(dirname "$0")" && pwd -P)"
  docker info >/dev/null 2>&1 || { echo 'Docker no está disponible.' >&2; exit 3; }
  for file in deploy.sh backup.sh; do
    grep -q ' [89]>/tmp/nutribot-deploy.lock$' "$here/$file" || { echo "$file no usa el candado del deploy." >&2; exit 1; }
  done
  for file in backup.sh deploy.sh compose.yml; do
    mounts+=(--mount "type=bind,readonly,src=$here/$file,dst=/opt/nutribot/deploy/$file")
  done
  project="nutribot-ensayo-$(openssl rand -hex 4)"
  trap cleanup EXIT
  docker run --rm --init --name "$project-vps" --tmpfs /repo:size=64m -v /var/run/docker.sock:/var/run/docker.sock \
    -e "COMPOSE_PROJECT_NAME=$project" -e "MIGRATIONS=${here%/*}/packages/db/prisma/migrations" "${mounts[@]}" \
    --mount "type=bind,readonly,src=$here/README.md,dst=/guide.md" \
    --mount "type=bind,readonly,src=$here/test-backup.sh,dst=/test-backup.sh" \
    ubuntu:24.04 bash /test-backup.sh --inside
}

# shellcheck disable=SC2329  # la llama el trap
cleanup() {
  local name id label
  docker rm -f "$project-vps" >/dev/null 2>&1 || true
  for name in "$project" "$project-nuevo"; do
    label="label=com.docker.compose.project=$name"
    for id in $(docker ps -aq --filter "$label"); do docker rm -f "$id" >/dev/null; done
    for id in $(docker volume ls -q --filter "$label"); do docker volume rm "$id" >/dev/null; done
    for id in $(docker network ls -q --filter "$label"); do docker network rm "$id" >/dev/null; done
  done
}

# ---------- Adentro del contenedor ----------

script=/opt/nutribot/deploy/backup.sh
conf=/etc/nutribot/backup.conf
repo=/repo/nutribot
# Secretos de mentira: al final se buscan en toda la salida. La contraseña tiene lo que rompería un `source` y termina
# en "=", como las de `openssl rand -base64 32`.
# shellcheck disable=SC2016
password='clave-2b7e $HOME `id` "x" \ ='
wrong=otra-clave-91ac access_key=AKENSAYO77 secret_key=sk/ensayo+55= token=latido-c0de
db_password=pg-ensayo-3d1f token_key=dG9rZW4tZW5zYXlv= bucket=127.0.0.1:9/bucket-ensayo silent=127.0.0.1:9999/bucket-mudo
monitor=http://127.0.0.1:8080
# shellcheck disable=SC2016
real_dump='pg_dump.real "$@"'

fail() {
  echo "FALLÓ: $*" >&2
  [[ ! -s /work/last ]] || sed 's/^/    | /' /work/last | cut -c 1-160 | tail -n 25 >&2
  exit 1
}

wait_for() {
  local i
  for ((i = 0; i < 1200; i++)); do
    if "$@" >/dev/null 2>&1; then return; fi
    sleep 0.1
  done
  fail "no pasó a tiempo: $*"
}

# --- backup.sh ---

# Corre backup.sh. Deja el código en $code y la salida en /work/last; /work/all las junta para buscar secretos al final.
run() {
  code=0
  timeout 600 "$script" "$@" > /work/last 2>&1 || code=$?
  cat /work/last >> /work/all
}

# restic sin pasar por backup.sh y con la contraseña tal cual: así se nota si el script la leyó cambiada.
direct() { RESTIC_REPOSITORY="$repo" RESTIC_PASSWORD="$password" restic --no-cache "$@"; }
dates() { direct snapshots --json --tag "$1" | grep -o '"time":"[0-9-]*' | cut -d '"' -f 4 | sort -r; }
snapshots() { ls "$repo/snapshots" 2>/dev/null || true; }
beats() { wc -l < /work/beats; }
deploy_lock_taken() { ! flock -n /tmp/nutribot-deploy.lock true; }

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

# conf_with VARIABLE=valor: la configuración buena con ese valor cambiado.
conf_with() { { grep -v "^${1%%=*}=" /work/good.conf; echo "$1"; } > "$conf"; }

# --- La base ---

db() { docker compose exec -T db "$@"; }
sql() { db psql -X -q -At -v ON_ERROR_STOP=1 -U nutri -d nutribot; }
# Todo el esquema y todas las filas, en texto. Sin las líneas \restrict (llevan una clave al azar) y sin paréntesis
# (al restaurar, Postgres simplifica los de algunos CHECK).
db_text() { db pg_dump -U nutri "$1" 2>&1 | grep -vE '^\\(un)?restrict ' | tr -d '()'; }
# same <base> <archivo> <mensaje>: la base tiene exactamente el contenido guardado con db_text.
same() { db_text "$1" | diff "$2" - > /work/last || fail "$3"; }
databases() { db psql -XAt -U nutri -d postgres -c "SELECT datname FROM pg_database WHERE datname LIKE 'nutribot%' ORDER BY 1" | tr '\n' ' '; }
running() { docker compose ps --status running --services | sort | tr '\n' ' '; }
# shellcheck disable=SC2329  # la llama wait_for
session_open() { [[ "$(sql <<< "SELECT count(*) FROM pg_stat_activity WHERE query = 'SELECT pg_sleep(3600)'")" == 1 ]]; }
# shellcheck disable=SC2329  # la llama wait_for
app_connected() { [[ "$(sql <<< "SELECT count(*) FROM pg_stat_activity WHERE datname = 'nutribot' AND client_addr IS NOT NULL")" == 2 ]]; }
# Cambia el pg_dump de la base descartable para que falle como podría fallar en producción.
# shellcheck disable=SC2016
fake_pg_dump() { db sh -c 'printf "#!/bin/sh\n%s\n" "$1" > /usr/local/bin/pg_dump' sh "$1"; }

# --- La guía ---

# guide <texto> [n]: deja en /work/block el n-ésimo bloque de código que sigue a la primera línea de la guía con ese
# texto; sin n, todos los que hay hasta el próximo título. Sin la sangría que llevan adentro de una lista.
guide() {
  awk -v title="$1" -v n="${2:-0}" '
    !found { found = index($0, title); next }
    /^ *```/ { open = !open; if (open) { k++; from = index($0, "`") }; next }
    open && (!n || k == n) { print substr($0, from); some = 1 }
    !open && ((n && k == n) || /^#/) { exit }
    END { exit !some }' /guide.md > /work/block || fail "la guía no tiene ese bloque: $1 ${2:-}"
}

# Pega /work/block en una terminal de verdad (hay errores que bash da solo ahí) y espera a que vuelva la consola, que
# sigue con el resto del texto aunque algo falle. Por defecto pega como las terminales de hoy, que le entregan a bash el
# texto entero; "crudo" es renglón por renglón, y un comando que lee la terminal se come lo que sigue. Lo que se
# contesta si un bloque pregunta algo va por la entrada. Deja en /work/last lo que se vio.
paste() {
  local answer terminal i asked=0
  answer="$(cat)"
  rm -f /work/keys /work/tty
  mkfifo /work/keys
  PS1='LISTO> ' TERM=xterm LC_ALL=C.UTF-8 script -qfc 'bash --norc -i' /work/tty < /work/keys > /dev/null 2>&1 &
  terminal=$!
  exec 7> /work/keys
  wait_for tty_ends_with 'LISTO> '
  if [[ "${1:-}" == crudo ]]; then cat /work/block >&7; else printf '\e[200~%s\e[201~\n' "$(cat /work/block)" >&7; fi
  sleep 0.5
  for ((i = 0; i < 600 && asked < 3; i++)); do
    if tty_quiet; then
      if tty_ends_with 'LISTO> '; then break; fi
      if tty_ends_with ': '; then asked=$((asked + 1)); printf '%s\n' "$answer" >&7; fi
    fi
  done
  printf 'exit\n' >&7
  exec 7>&-
  sed 's/\x1b\[[0-9;?]*[a-zA-Z]//g; s/\r//g' /work/tty > /work/last
  [[ $i -lt 600 && $asked -lt 3 ]] || fail 'el bloque pegado no termina o se queda preguntando'
  wait "$terminal" || true
  if grep -E 'bash: .*(syntax error|unexpected EOF)' /work/last; then fail 'bash no entiende el bloque pegado en una terminal'; fi
}
tty_ends_with() { [[ "$(tail -c "${#1}" /work/tty 2>/dev/null)" == "$1" ]]; }
tty_quiet() { local size; size="$(stat -c %s /work/tty)"; sleep 0.5; [[ "$(stat -c %s /work/tty)" == "$size" ]]; }
# said <comienzo de una línea> <mensaje>: solo desde el comienzo, porque la terminal muestra también el texto pegado.
said() { grep -q "^$1" /work/last || fail "$2"; }

# Lo que reemplaza a las imágenes que no se pueden construir acá. compose.yml no se toca.
stand_ins() {
  cat > compose.override.yml <<'YAML'
x-app: &app   # la web y el bot: una conexión abierta a su base, que es lo que importa para restaurar
  image: postgres:16-alpine
  stop_grace_period: 0s
  command: ["sh", "-c", "while :; do echo 'SELECT count(*) FROM \"Tenant\" \\watch 1' | psql -qX \"$$DATABASE_URL\" >/dev/null 2>&1; sleep 1; done"]
services:
  web: { <<: *app, build: !reset null }
  bot: { <<: *app, build: !reset null }
  caddy: { profiles: [apagado] }
  landing: { profiles: [apagado], build: !reset null }
  migrate:   # npx hace lo que `prisma migrate deploy`: aplica en orden las migraciones que esa base no tiene
    image: postgres:16-alpine
    environment: { EXTRA: "${EXTRA:-}", PGOPTIONS: "-c client_min_messages=error" }
    volumes: ["${MIGRATIONS}:/migrations:ro"]
    entrypoint:
      - sh
      - -c
      - |
        cat > /usr/local/bin/npx <<'NPX'
        #!/bin/sh
        table='"_prisma_migrations"'
        applied="$$(psql -qXAt "$$DATABASE_URL" -c "CREATE TABLE IF NOT EXISTS $$table (name text PRIMARY KEY)" -c "SELECT name FROM $$table")" || exit 1
        mkdir /tmp/99999999999999_ensayo && echo "$$EXTRA" > /tmp/99999999999999_ensayo/migration.sql
        for dir in /migrations/*/ $${EXTRA:+/tmp/99999999999999_ensayo/}; do
          name="$$(basename "$$dir")"
          case "$$applied" in *"$$name"*) continue ;; esac
          echo 'BEGIN;'; cat "$$dir/migration.sql"; echo; echo "INSERT INTO $$table VALUES ('$$name'); COMMIT;"
        done | psql -qX -v ON_ERROR_STOP=1 "$$DATABASE_URL" > /dev/null
        NPX
        chmod +x /usr/local/bin/npx
        exec "$$@"
      - sh
YAML
}

# ---------- Las fases ----------

install_vps() {
  echo '1/8 instalación: pasos 2 y 4 de la guía'
  mkdir -p /work/old /work/nano /www/cgi-bin
  : > /work/beats
  cd /opt/nutribot/deploy
  # De Docker alcanza con el cliente: sus paquetes se extraen sin instalar (containerd, runc, etc. no hacen falta).
  { apt-get update && apt-get install -y --no-install-recommends curl openssl busybox-static && cd /work &&
      apt-get download docker.io docker-compose-v2 && for deb in ./*.deb; do dpkg -x "$deb" /; done && cd - &&
      docker compose version; } > /work/last 2>&1 || fail 'no se pudieron instalar los paquetes'
  # El editor: deja lo que haya preparado en /work/nano para ese archivo, o nada.
  cat > /usr/local/bin/nano <<'FIN'
#!/bin/sh
file="/work/nano/$(basename "$1")"
[ ! -e "$file" ] || cat "$file" > "$1"
FIN
  # Los topes de horas de backup.sh, en segundos.
  cat > /usr/local/bin/timeout <<'FIN'
#!/bin/bash
args=()
for arg; do [[ "$arg" =~ ^[0-9]+h$ ]] && arg=8s; args+=("$arg"); done
exec /usr/bin/timeout "${args[@]}"
FIN
  # El monitor: /cgi-bin/latido responde 200 y anota el aviso; cualquier otra ruta da 404.
  printf '#!/bin/sh\necho x >> /work/beats\nprintf "Content-Type: text/plain\\r\\n\\r\\n"\n' > /www/cgi-bin/latido
  chmod +x /usr/local/bin/nano /usr/local/bin/timeout /www/cgi-bin/latido
  busybox httpd -p 127.0.0.1:8080 -h /www
  stand_ins

  echo 'POSTGRES_PASSWORD=' > .env.example
  printf '%s\n' DOMAIN=ensayo.example.test "POSTGRES_PASSWORD=$db_password" "INTEGRATION_TOKEN_KEY=$token_key" > /work/nano/.env
  # shellcheck disable=SC2016
  guide '**2. `deploy/.env`**' 1
  paste
  cmp .env /work/nano/.env || fail 'el paso 2 no dejó el .env'
  [[ "$(stat -c %a .env)" == 600 ]] || fail 'el .env tiene que ser privado'
  mv /work/nano/.env /work/env
  paste
  cmp .env /work/env > /work/last || fail 'el paso 2 pegado otra vez pisa el .env, que tiene las claves de producción'
  echo '   paso 2: deja el .env privado, y pegado otra vez no lo pisa'

  guide '**4. Primer arranque' 1
  EXTRA='esto no es sql;' paste
  [[ "$(running)" == 'db ' ]] || fail "si falla la migración no tiene que arrancar la app, y quedó corriendo: $(running)"
  paste
  [[ "$(running)" == 'bot db web ' ]] || fail "el primer arranque dejó corriendo solo: $(running)"
  echo '   paso 4: si falla la migración no arranca la app; pegado otra vez, arranca'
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
}

configure() {
  echo '2/8 configuración y primer respaldo: paso 7 de la guía'
  must_fail 'sin backup.conf' "Falta $conf"
  guide '3. **Configuración:**' 1
  paste
  [[ "$(stat -c %a /etc/nutribot "$conf")" == $'700\n600' ]] || fail 'la configuración tiene que ser privada'
  guide '3. **Configuración:**' 2
  cp /work/block "$conf"
  must_fail 'backup.conf como viene en la guía, sin completar' 'Falta RESTIC_REPOSITORY'
  # Con comentario, línea vacía y sin salto de línea al final.
  printf '%s\n' '# comentario' '' "RESTIC_REPOSITORY=$repo" "AWS_ACCESS_KEY_ID=$access_key" \
    "AWS_SECRET_ACCESS_KEY=$secret_key" "HEARTBEAT_URL=$monitor/cgi-bin/latido?$token" "RESTIC_PASSWORD=$password" |
    head -c -1 > /work/good.conf
  cp /work/good.conf "$conf"
  chmod 644 "$conf"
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
  guide '4. **Crear el repositorio' 1
  paste
  said '==> Respaldo OK' 'el paso 7.4 no terminó en un respaldo'
  direct cat config >/dev/null || fail 'el repositorio no abre con la contraseña tal como está en backup.conf'
  [[ "$(direct ls latest --tag nutribot | grep '^/')" == $'/deploy.env\n/nutribot.dump' ]] || fail 'contenido inesperado'
  must_fail 'init por segunda vez' 'No se creó el repositorio' init
}

back_up() {
  local theirs ours command
  echo '3/8 respaldo'
  must_pass 'todo bien, con aviso al monitor' 1
  conf_with 'HEARTBEAT_URL='
  must_pass 'sin monitor configurado' 0
  said 'Aviso: falta HEARTBEAT_URL' 'sin monitor, tiene que avisar que nadie se entera de una falla'
  conf_with "HEARTBEAT_URL=$monitor/no-existe?$token"
  must_pass 'el monitor no responde' 0
  said 'Aviso: el respaldo está bien, pero' 'no avisó que falló el monitor'
  cp /work/good.conf "$conf"
  # `backup.sh restic` es restic: mismos bytes y mismo código.
  "$script" restic dump latest /nutribot.dump > /work/theirs 2>/dev/null
  direct dump latest /nutribot.dump > /work/ours
  cmp /work/theirs /work/ours > /work/last || fail 'backup.sh restic dump cambia los bytes'
  theirs=0 ours=0
  "$script" restic snapshots no-existe >/dev/null 2>&1 || theirs=$?
  direct snapshots no-existe >/dev/null 2>&1 || ours=$?
  [[ $theirs -eq $ours ]] || fail "backup.sh restic termina con $theirs y restic con $ours"
  echo '   backup.sh restic: la salida y el código de restic, sin cambios'
  # La línea del cron, con el entorno mínimo que da cron.
  guide '5. **Todos los días**' 1
  paste
  read -r _ _ _ _ _ _ command < /etc/cron.d/nutribot-backup
  env -i HOME=/root PATH=/usr/bin:/bin COMPOSE_PROJECT_NAME="$COMPOSE_PROJECT_NAME" MIGRATIONS="$MIGRATIONS" sh -c "$command"
  tail -n 1 /var/log/nutribot-backup.log | grep -q '==> Respaldo OK' || fail 'la línea del cron no respalda'
  echo '   respalda: la línea del cron, con su entorno'
}

# Corta un respaldo con esa señal en medio del dump, con los temporales en el disco.
interrupt() {
  local pid
  fake_pg_dump "$real_dump; while [ -e /tmp/pause ]; do sleep 0.1; done"
  db touch /tmp/pause
  "$script" > /work/first 2>&1 &
  pid=$!
  wait_for sh -c 'test -s /tmp/*/nutribot.dump'
  [[ "$(stat -c %a /tmp/*/ /tmp/*/*)" == $'700\n600\n600' ]] || fail 'los temporales tienen que ser privados'
  deploy_lock_taken || fail 'un deploy podría migrar en medio del dump'
  kill "-$1" "$pid"
  if wait "$pid" 2>/dev/null; then fail "cortado con $1: terminó con código 0"; fi
  cat /work/first >> /work/all
}
resume() {
  db rm /tmp/pause
  wait_for flock -n /tmp/nutribot-backup.lock true
  fake_pg_dump "$real_dump"
}

one_at_a_time() {
  local pid before
  echo '4/8 de a uno por vez, con un deploy en curso y cortado a la mitad'
  before="$(beats)"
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
  [[ $(($(beats) - before)) -eq 1 ]] || fail 'el primero tenía que avisar al monitor una vez'
  no_leftovers 'el primero'
  echo '   respalda: el primero, cuando termina el deploy'
  before="$(beats)"
  interrupt TERM
  grep -qF 'FALLIDO al volcar la base' /work/first || fail 'cortado a la mitad: la salida no lo dice'
  no_leftovers 'cortado a la mitad'
  resume
  echo '   falla bien: cortado a la mitad (los temporales eran privados y se borraron)'
  interrupt KILL   # acá no hay trap que valga: los borra el respaldo siguiente
  resume
  compgen -G '/tmp/*/nutribot.dump' >/dev/null || fail 'el SIGKILL tenía que dejar los temporales'
  [[ "$(beats)" == "$before" ]] || fail 'cortado a la mitad: avisó al monitor'
  must_pass 'después de un SIGKILL, y borra lo que había quedado' 1
}

failures() {
  local pid before
  echo '5/8 fallas'
  conf_with "RESTIC_PASSWORD=$wrong"
  must_fail 'contraseña equivocada' 'wrong password'
  conf_with "RESTIC_REPOSITORY=s3:http://$bucket"
  must_fail 'bucket que rechaza la conexión' 'connection refused'
  perl -MIO::Socket::INET -e '$s = IO::Socket::INET->new(LocalAddr => $ARGV[0], Listen => 5) or die; sleep' "${silent%/*}" &
  conf_with "RESTIC_REPOSITORY=s3:http://$silent"
  must_fail 'bucket que no contesta nunca' 'se cortó'
  kill $!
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
  docker compose up -d --wait db 2>/dev/null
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
  said '==> Respaldo FALLIDO al aplicar la retención' 'retención que falla: la salida no lo dice'
  [[ "$(beats)" == "$before" ]] || fail 'retención que falla: avisó al monitor'
  no_leftovers 'retención que falla'
  echo '   falla bien: retención que no puede borrar'
  kill -KILL "$pid"   # se corta sin sacar su candado del repositorio
  wait "$pid" 2>/dev/null || true
  must_pass 'después de las fallas, con un candado viejo en el repositorio' 1
}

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

retention() {
  echo '6/8 retención: 14 diarios, 8 semanales y 12 mensuales, solo de los snapshots propios'
  { for i in {1..16}; do date -d "-$i days" +%F; done
    for i in {1..9}; do date -d "-$i weeks" +%F; done
    for i in {1..13}; do date -d "$(date +%Y-%m-15) -$i months" +%F; done; } | sort -ru > /work/dates
  # Cada uno con otra ruta y otro equipo, como quedarían después de cambiar de VPS. De a uno: en paralelo, restic se
  # traba con los candados de los demás.
  # shellcheck disable=SC2016
  { sed 's/$/ nutribot/' /work/dates; tail -n 3 /work/dates | sed 's/$/ otra/'; } |
    RESTIC_REPOSITORY="$repo" RESTIC_PASSWORD="$password" xargs -L 1 sh -ec '
      mkdir -p "/work/old/$0-$1"; cd "/work/old/$0-$1"; echo "$0" > fecha
      restic backup -q --no-cache --time "$0 06:30:00" --host "vps-$0" --tag "$1" fecha'
  must_pass 'con respaldos viejos en el repositorio' 1
  { date +%F; cat /work/dates; } | policy > /work/expected
  dates nutribot | diff /work/expected - > /work/last || fail 'no quedaron los respaldos que dice la política'
  dates otra | diff <(tail -n 3 /work/dates) - > /work/last || fail 'la retención tocó snapshots de otra etiqueta'
  echo "   de $(wc -l < /work/dates) días viejos quedaron $(($(wc -l < /work/expected) - 1)); de otra etiqueta, los 3 más viejos siguen"
}

drill() {
  echo '7/8 "Ensayo" de la guía'
  guide '### Ensayo' 1
  paste <<< "$password"
  said 'RESTIC_PASSWORD: coincide' 'la contraseña del gestor es la misma y no lo reconoce'
  paste <<< "$wrong"
  said 'RESTIC_PASSWORD: NO COINCIDE' 'la contraseña del gestor es otra y no lo avisa'
  db_text nutribot > /work/original
  guide '### Ensayo' 2
  paste
  paste   # dos veces seguidas
  said '==> Ensayo OK' 'el ensayo de la guía no termina bien'
  conf_with "RESTIC_PASSWORD=$wrong"
  paste
  said '==> Ensayo CORTADO' 'con un respaldo que no se puede bajar, el ensayo tiene que avisarlo'
  cp /work/good.conf "$conf"
  [[ ! -e /root/ensayo && "$(databases)" == 'nutribot ' ]] || fail "el ensayo dejó restos: $(databases)"
  untouched 'ensayo, dos veces y con un respaldo que no baja'
}

# La base en uso, la web y el bot, como si no se hubiera pegado nada.
untouched() {
  same nutribot /work/original "$1: la base en uso ya no es la que era ($(databases))"
  [[ "$(running)" == 'bot db web ' ]] || fail "$1: quedó corriendo solo: $(running)"
  echo "   no toca lo que está en uso: $1"
}

# restore_blocks [dump]: todos los bloques para restaurar un dump, con ese archivo o sin poner ninguno.
restore_blocks() {
  guide '### Restaurar un dump' "${2:-}"
  [[ -z "${1:-}" ]] || sed -i "s#^DUMP=.*#DUMP=$1#" /work/block
}

deploy_dump() {
  # shellcheck disable=SC2034  # lo usa el renglón de deploy.sh
  local dump=/root/backups/nutribot-20261224-063000-0123456.dump how base
  echo '8/8 "Restaurar" de la guía: volver al dump de un deploy'
  mkdir -p /root/backups
  eval "$(grep -E '^ *docker compose exec -T db pg_dump ' deploy.sh)"
  db_text nutribot > /work/at-dump
  head -c 2000000 "$dump" > /root/backups/cortado.dump
  db pg_dump -U nutri -Fc --schema-only nutribot > /root/backups/sin-datos.dump
  # Después de ese dump cambiaron datos y otra migración agregó una tabla.
  sql <<< 'DELETE FROM ensayo WHERE id > 10; CREATE TABLE ensayo_nueva (id bigint REFERENCES ensayo (id));'
  db_text nutribot > /work/original
  for how in junto crudo; do
    restore_blocks
    paste "$how"
    untouched "todo pegado sin poner el archivo ($how)"
    restore_blocks /root/backups/cortado.dump
    paste "$how"
    untouched "todo pegado con un dump cortado ($how)"
  done
  restore_blocks /root/backups/sin-datos.dump
  paste
  untouched 'todo pegado con un dump sin datos'
  [[ "$(databases)" == 'nutribot ' ]] || fail "empezó a restaurar un dump que no sirve: $(databases)"
  restore_blocks "$dump"
  EXTRA='esto no es sql;' paste
  untouched 'todo pegado y falla una migración sobre la base restaurada'
  # Con otra sesión abierta (un psql, el respaldo de la noche) Postgres no deja cambiarle el nombre a esa base: falla el
  # primer cambio o el segundo, cuando la web y el bot ya están frenados.
  for base in nutribot nutribot_nueva; do
    restore_blocks "$dump" 1
    paste
    db psql -U nutri -d "$base" -c 'SELECT pg_sleep(3600)' > /dev/null 2>&1 &
    wait_for session_open
    restore_blocks '' 2
    paste
    said 'ERROR:  database .* is being accessed by other users' 'el cambio de nombre tenía que fallar'
    untouched "falla el cambio de base por una sesión abierta en $base"
    sql <<< "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query = 'SELECT pg_sleep(3600)'" > /dev/null
  done

  restore_blocks "$dump"
  paste
  paste
  same nutribot /work/at-dump 'todo pegado dos veces: la base en uso no es la del dump'
  same nutribot_antes /work/original 'todo pegado dos veces: se perdió la base original'
  [[ "$(running)" == 'bot db web ' ]] || fail "quedó corriendo solo: $(running)"
  [[ "$(databases)" == 'nutribot nutribot_antes ' ]] || fail "todo pegado dos veces dejó restos: $(databases)"
  echo '   todo pegado dos veces: en uso la del dump, y la original sigue en nutribot_antes'

  undo="$(grep -om 1 'ENTRA=nutribot_antes SALE=nutribot_nueva' /guide.md)" || fail 'la guía no dice cómo deshacer el cambio'
  restore_blocks '' 2
  sed -i "s/^ENTRA=.*/$undo/" /work/block
  paste
  same nutribot /work/original 'deshacer el cambio no volvió a la base original'
  echo '   deshacer el cambio: vuelve la base original'
  restore_blocks '' 2
  paste
  same nutribot /work/at-dump 'el cambio no se puede repetir después de deshacerlo'

  restore_blocks '' 3
  paste <<< ''
  said '==> No se borró nada' 'sin confirmar, tiene que decir que no borró nada'
  docker compose stop web 2>/dev/null
  paste <<< borrar
  said '==> No se borró nada' 'con la web frenada, tiene que decir que no borró nada'
  same nutribot_antes /work/original 'la copia anterior se borró sin verificar la nueva'
  docker compose start web 2>/dev/null
  wait_for app_connected
  paste <<< borrar
  [[ "$(databases)" == 'nutribot ' ]] || fail "verificada y confirmada, no borró la copia anterior: $(databases)"
  same nutribot /work/at-dump 'al borrar la copia anterior cambió la que está en uso'
  echo '   la copia anterior se borra solo con la nueva en uso y confirmando'
}

new_vps() {
  echo '    "Restaurar" de la guía: en un VPS nuevo'
  must_pass 'el último respaldo del VPS viejo' 1
  db_text nutribot > /work/backed-up
  docker compose stop 2>/dev/null
  mv .env /work/env
  export COMPOSE_PROJECT_NAME="$COMPOSE_PROJECT_NAME-nuevo"
  export EXTRA='ALTER TABLE ensayo ADD COLUMN posterior int;'   # una migración de main posterior al respaldo

  guide '### En un VPS nuevo' 1
  paste
  cmp .env /work/env || fail 'no trajo el .env del VPS viejo'
  [[ "$(running)" == 'db ' ]] || fail "antes de restaurar solo tiene que correr la base: $(running)"
  truncate -s -100000 /root/restaurar/nutribot.dump
  restore_blocks /root/restaurar/nutribot.dump
  paste
  [[ "$(running)" == 'db ' ]] || fail "no se pudo restaurar y arrancó la app con la base vacía: $(running)"
  [[ -s /root/restaurar/nutribot.dump ]] || fail 'no se pudo restaurar y borró lo bajado'
  echo '   si no se puede restaurar, no arranca la app con la base vacía ni borra lo bajado'
  echo OTRA=1 >> .env
  cp .env /work/env.other
  guide '### En un VPS nuevo' 1
  paste
  cmp .env /work/env.other || fail 'pisó un .env distinto'
  cp /work/env .env

  guide '### En un VPS nuevo' 1
  paste   # el reintento: los mismos bloques
  restore_blocks /root/restaurar/nutribot.dump
  paste
  [[ "$(running)" == 'bot db web ' ]] || fail "quedó corriendo solo: $(running)"
  sql <<< 'ALTER TABLE ensayo DROP COLUMN posterior' || fail 'no aplicó las migraciones posteriores al respaldo'
  sql <<< "DELETE FROM \"_prisma_migrations\" WHERE name = '99999999999999_ensayo'"
  same nutribot /work/backed-up 'la base restaurada es distinta de la respaldada'
  echo "   reintento: $(sql <<< 'SELECT count(*) FROM ensayo') filas de muestra; mismo esquema, mismos datos y la migración posterior aplicada"
  restore_blocks '' 2
  sed -i "s/^ENTRA=.*/$undo/" /work/block
  paste
  same nutribot /work/backed-up 'deshacer el cambio en un VPS nuevo puso en uso la base vacía'
  restore_blocks '' 3
  wait_for app_connected
  paste <<< borrar
  [[ "$(databases)" == 'nutribot ' && ! -e /root/restaurar ]] || fail 'quedaron restos de la restauración'
  echo '   la limpieza se lleva la base vacía y lo bajado, que está sin cifrar'
}

no_secrets() {
  local secret
  for secret in "$password" "$wrong" "$access_key" "$secret_key" "$repo" "$token" "$db_password" "$token_key" "$bucket" "$silent"; do
    if grep -nF -- "$secret" /work/all > /work/last; then fail 'la salida muestra un secreto'; fi
  done
  echo "Ningún secreto en las $(wc -l < /work/all) líneas de salida de backup.sh"
}

inside() {
  install_vps
  configure
  back_up
  one_at_a_time
  failures
  retention
  drill
  deploy_dump
  new_vps
  no_secrets
  echo 'test-backup: OK'
}

if [[ "${1:-}" == --inside ]]; then inside; else outside; fi; exit
