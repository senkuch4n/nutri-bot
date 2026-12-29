#!/usr/bin/env bash
# Respaldo diario fuera del VPS: sube a un bucket S3 (Cloudflare R2, Backblaze B2, etc.), cifrado con restic, un
# pg_dump nuevo y el deploy/.env, que tiene las claves que descifran los tokens de las integraciones. Las sesiones de
# WhatsApp no van: alcanza con volver a escanear el QR. Puesta en marcha y restauración: deploy/README.md.
#
#   /opt/nutribot/deploy/backup.sh                 # respaldar (lo corre cron todos los días)
#   /opt/nutribot/deploy/backup.sh init            # crear el repositorio: una sola vez y a mano
#   /opt/nutribot/deploy/backup.sh restic <args>   # restic tal cual, con esta configuración: snapshots, restore, etc.
#
# La configuración sale de /etc/nutribot/backup.conf (de root, chmod 600): una VARIABLE=valor por línea y sin comillas.
# Son RESTIC_REPOSITORY, RESTIC_PASSWORD, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY y, opcional, HEARTBEAT_URL. Otras
# AWS_* o RESTIC_* (por ejemplo AWS_DEFAULT_REGION) también le llegan a restic.
#
# Si algo falla, termina con código distinto de 0 y no llama a HEARTBEAT_URL: el monitor avisa por mail porque esa
# llamada no llegó.
#
# Todo va dentro de main() por lo mismo que en deploy.sh: un deploy puede reescribir este archivo mientras corre.

step=""   # el paso en curso; vacío cuando no hay nada a medias
tmp=""

die() {
  echo "$1" >&2
  exit 1
}

# Corre siempre al salir, también si algo corta el script.
# shellcheck disable=SC2329  # la llama el trap
finish() {
  [[ -z "$tmp" ]] || rm -rf -- "$tmp"
  [[ -z "$step" ]] || echo "==> Respaldo FALLIDO al $step." >&2
}

# restic para lo que queda en el log: sin la URL del repositorio, que viene en casi todos sus errores, y con un tope de
# tiempo de sobra, para que un servidor que no contesta no frene también los respaldos siguientes.
run_restic() {
  local code=0
  timeout --foreground -k 1m 4h restic "$@" 2>&1 | while IFS= read -r line; do
    echo "    ${line//"${RESTIC_REPOSITORY#*:}"/<repositorio>}"
  done || code=$?
  [[ $code -ne 124 ]] || echo "    restic no terminó en 4 horas y se cortó."
  return "$code"
}

main() {
  set -euo pipefail
  umask 077
  local conf=/etc/nutribot/backup.conf
  local line name

  [[ -f "$conf" ]] || die "Falta $conf (ver \"Respaldos fuera del VPS\" en deploy/README.md)."
  [[ "$(stat -Lc '%U %a' "$conf")" == "root 600" ]] || die "$conf tiene que ser de root y con chmod 600."
  # Se lee como texto y no con `source`: el valor queda tal cual y un error de sintaxis no termina mostrando una clave.
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^(RESTIC|AWS|HEARTBEAT)_[A-Z_]+= ]] || continue
    [[ "${line#*=}" != [\"\']* ]] || die "En $conf los valores van sin comillas."
    export "${line?}"
  done < "$conf"
  for name in RESTIC_REPOSITORY RESTIC_PASSWORD AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
    [[ -n "${!name:-}" ]] || die "Falta $name en $conf."
  done

  case "${1:-}" in
    "") ;;
    init)
      run_restic init || die "No se creó el repositorio: revisar en $conf la URL, el bucket y la clave."
      return ;;
    restic)
      shift
      exec restic "$@" ;;
    *) die "Uso: backup.sh [init | restic <args>]" ;;
  esac

  exec 9>/tmp/nutribot-backup.lock
  flock -n 9 || die "Ya hay un respaldo en curso."
  trap finish EXIT
  rm -rf /tmp/nutribot-respaldo.*   # lo que haya dejado una corrida cortada con SIGKILL
  echo "==> Respaldo del $(date '+%F %T %Z')"

  step="volcar la base"
  # El candado de deploy.sh: así el dump no agarra una migración a medias ni un contenedor que se está reemplazando.
  # Se suelta con el dump ya validado, antes de subirlo.
  exec 8>/tmp/nutribot-deploy.lock
  if ! flock -n 8; then
    echo "    Hay un deploy en curso: se espera a que termine."
    flock -w 3600 8 || die "El deploy no terminó en una hora."
  fi
  cd /opt/nutribot/deploy
  [[ -s .env ]] || die "Falta deploy/.env"
  tmp="$(mktemp -d /tmp/nutribot-respaldo.XXXXXX)"
  cp .env "$tmp/deploy.env"
  docker compose exec -T db pg_dump -U nutri -Fc nutribot > "$tmp/nutribot.dump"

  step="validar el dump"
  # --list lee solo el índice, que está al principio; -f /dev/null recorre también los datos y detecta un dump cortado.
  [[ -s "$tmp/nutribot.dump" ]] || die "El dump salió vacío."
  docker compose exec -T db pg_restore --list < "$tmp/nutribot.dump" | grep -c ' TABLE DATA ' > /dev/null ||
    die "El dump no se puede leer o no tiene datos."
  docker compose exec -T db pg_restore -f /dev/null < "$tmp/nutribot.dump" || die "El dump está dañado."
  exec 8>&-

  step="subir el respaldo (si es la primera vez, falta \`backup.sh init\`)"
  cd "$tmp"   # con rutas relativas, en el respaldo quedan /nutribot.dump y /deploy.env
  run_restic unlock --quiet   # solo candados vencidos, de una corrida que se cortó
  run_restic backup --tag nutribot nutribot.dump deploy.env

  step="aplicar la retención"
  # Sin --group-by '' restic agrupa por equipo y ruta; la ruta temporal cambia siempre y no borraría nunca nada.
  run_restic forget --quiet --prune --tag nutribot --group-by '' --keep-daily 14 --keep-weekly 8 --keep-monthly 12
  step=""

  if [[ -z "${HEARTBEAT_URL:-}" ]]; then
    echo "Aviso: falta HEARTBEAT_URL en $conf. Si el respaldo deja de correr, nadie se entera." >&2
  elif ! curl -fsS -m 10 --retry 5 -o /dev/null "$HEARTBEAT_URL" 2>/dev/null; then
    echo "Aviso: el respaldo está bien, pero no se pudo avisar al monitor (HEARTBEAT_URL)." >&2
  fi
  echo "==> Respaldo OK"
}

main "$@"
exit
