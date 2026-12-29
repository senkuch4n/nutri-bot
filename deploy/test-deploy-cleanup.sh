#!/usr/bin/env bash
# La limpieza final de deploy.sh nunca hace fallar el deploy:  bash deploy/test-deploy-cleanup.sh
#
# El bloque no está copiado acá: sale de deploy.sh, desde el comentario "# Limpieza:" hasta "Deploy OK", así el script y
# el ensayo no se separan. Se corre con un docker de mentira, que anota cada llamada y falla a pedido: no toca las
# imágenes ni la caché de esta máquina. Comprueba que se borren las imágenes sueltas, que la caché de build se recorte a
# 5 GB y que, falle lo que falle, el deploy termine bien, con un aviso por cada limpieza que no salió.
set -euo pipefail

fail() {
  echo "FALLÓ: $1" >&2
  exit 1
}

here="$(cd "$(dirname "$0")" && pwd -P)"
block="$(sed -n '/^  # Limpieza:/,/Deploy OK/p' "$here/deploy.sh")"
[[ -n "$block" ]] || fail 'deploy.sh no tiene el bloque que empieza en "# Limpieza:": no hay nada para probar.'

dir="$(mktemp -d)"
trap 'rm -rf -- "$dir"' EXIT
printf '%s\n' 'set -euo pipefail; sha=abcdef0123456789' "$block" > "$dir/block.sh"
printf '#!/bin/sh\necho "$*" >> "%s/calls"\ncase "$FAIL $1" in "image image"|"builder builder"|"both "*) exit 1 ;; esac\n' \
  "$dir" > "$dir/docker"
chmod +x "$dir/docker"

# qué limpieza falla:cuántos avisos tienen que salir
for spec in none:0 image:1 builder:1 both:2; do
  name="${spec%:*}"
  : > "$dir/calls"
  out="$(PATH="$dir:$PATH" FAIL="$name" bash "$dir/block.sh" 2> "$dir/err")" || fail "$name: el deploy terminó en error"
  [[ "$out" == '==> Deploy OK: abcdef0' ]] || fail "$name: la salida no es la de un deploy bien terminado: $out"
  [[ "$(cat "$dir/calls")" == $'image prune -f\nbuilder prune -f --max-used-space 5GB' ]] ||
    fail "$name: las llamadas a docker no son las esperadas: $(tr '\n' ';' < "$dir/calls")"
  [[ "$(grep -c '^Aviso:' "$dir/err" || true)" -eq "${spec#*:}" ]] || fail "$name: se esperaban ${spec#*:} avisos"
  echo "ok $name"
done
