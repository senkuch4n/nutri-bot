#!/usr/bin/env bash
# Opt in: bash packages/db/scripts/test-tenant-license-integration.sh
# Requires local Prisma/tsx, a local Docker engine and a cached postgres:16-alpine image.
set -euo pipefail
umask 077
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
[[ $# == 0 ]] || { echo 'This probe accepts no database or other arguments.' >&2; exit 2; }
prisma="$root/node_modules/.bin/prisma"
tsx="$root/node_modules/.bin/tsx"
[[ -x $prisma && -x $tsx ]] || { echo 'Local Prisma and tsx are required.' >&2; exit 2; }
context=$(docker context show)
endpoint=$(docker context inspect "$context" --format '{{.Endpoints.docker.Host}}')
[[ -z ${DOCKER_HOST:-} && $endpoint == unix:///* ]] || { echo 'A local Unix-socket Docker context is required.' >&2; exit 2; }
docker() { command docker --context "$context" "$@"; }
docker image inspect postgres:16-alpine >/dev/null
suffix=$(openssl rand -hex 12)
password=$(openssl rand -hex 18)
db="hu030_$suffix"
# tsx opens a Unix socket below TMPDIR; keep its path below macOS's limit.
scratch=$(mktemp -d /tmp/hu030-license.XXXXXXXXXX)
container=
cleanup() {
  local result=0
  if [[ -n $container ]]; then docker stop -t 5 "$container" >/dev/null || result=1; fi
  # Only the directory returned by mktemp above (including the disposable DB dump).
  rm -rf -- "$scratch" || result=1
  return "$result"
}
trap 'result=$?; cleanup || result=1; exit "$result"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo "Probe scratch: $scratch"
mkdir "$scratch/home" "$scratch/tmp" "$scratch/schema"
cp "$root/packages/db/prisma/schema.prisma" "$scratch/schema/"
cp -R "$root/packages/db/prisma/migrations" "$scratch/schema/"
container=$(docker run --pull never --rm -d --name "$db" --tmpfs /var/lib/postgresql/data:rw \
  -e "POSTGRES_PASSWORD=$password" -e "POSTGRES_DB=$db" -p 127.0.0.1::5432 postgres:16-alpine)
for ((attempt=1; attempt<=60; attempt++)); do
  if docker exec -e "PGPASSWORD=$password" "$container" psql -h 127.0.0.1 -U postgres -d "$db" -Atqc 'SELECT 1' >/dev/null 2>&1; then break; fi
  [[ $attempt != 60 ]] || { echo 'Disposable PostgreSQL did not become ready.' >&2; exit 1; }
  sleep 0.5
done
binding=$(docker port "$container" 5432/tcp)
[[ $binding =~ ^127\.0\.0\.1:[0-9]+$ ]] || { echo 'Unexpected PostgreSQL binding.' >&2; exit 2; }
docker exec "$container" pg_dump -Fc -U postgres -d "$db" > "$scratch/pre-migration.dump"
[[ -s "$scratch/pre-migration.dump" ]]
cd "$scratch"
run_probe() {
  env -i PATH="$PATH" HOME="$scratch/home" TMPDIR="$scratch/tmp" NODE_ENV=test \
    NO_UPDATE_NOTIFIER=1 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 \
    DATABASE_URL="postgresql://postgres:$password@$binding/$db" LICENSE_PROBE_DB="$db" "$@"
}
run_probe "$prisma" migrate deploy --schema "$scratch/schema/schema.prisma"
probe="$root/packages/db/scripts/tenant-license.integration.ts"
run_probe "$tsx" "$probe" write
run_probe "$tsx" "$probe" restart
