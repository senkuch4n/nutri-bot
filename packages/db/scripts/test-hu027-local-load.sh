#!/usr/bin/env bash
# From the repository root: bash packages/db/scripts/test-hu027-local-load.sh
# Requires local Docker with cgroup v2, cached postgres:16-alpine, and build-only internet access.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/../../.." && pwd -P)
endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}' "$(docker context show)")
[[ $endpoint == unix:///* ]] || { echo 'A local Unix socket Docker context is required.' >&2; exit 2; }
local_docker() { env -i PATH="$PATH" docker --host "$endpoint" "$@"; }
pg_image=$(local_docker image inspect --format '{{.Id}}' postgres:16-alpine)
node_tag=node:22.22.2-bookworm@sha256:62e4daa6819762bbd3072af77cc282ab72c631c4aed30dd7980192babaf385b3
if ! local_docker image inspect "$node_tag" >/dev/null 2>&1; then local_docker pull "$node_tag"; fi
node_image=$(local_docker image inspect --format '{{.Id}}' "$node_tag")
[[ $pg_image =~ ^sha256:[0-9a-f]{64}$ && $node_image =~ ^sha256:[0-9a-f]{64}$ ]] || exit 2

nonce=$(openssl rand -hex 16)
db="hu027_load_$nonce"
bot="${db}_bot"
password=$(openssl rand -hex 24)
scratch=$(mktemp -d /tmp/hu027-local-load.XXXXXXXXXX)
pg_id=
bot_id=
cleanup() {
  local failed=0
  for id in "$bot_id" "$pg_id"; do
    if [[ -n $id ]] && local_docker container inspect "$id" >/dev/null 2>&1; then
      local_docker stop -t 1 "$id" >/dev/null || failed=1
    fi
  done
  env -i PATH="$PATH" node -e 'require("node:fs").rmSync(process.argv[1], { recursive: true, force: true })' "$scratch" || failed=1
  return "$failed"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Explicit manifest allowlist, followed by tracked source paths restricted to
# runtime trees and TypeScript/SQL. No host bind mounts during the build.
ctx="$scratch/build"
mkdir -p "$ctx"
copy() {
  mkdir -p "$ctx/$(dirname "$1")"
  [[ -f $root/$1 && ! -L $root/$1 ]] || return 2
  cp "$root/$1" "$ctx/$1"
}
for file in package.json package-lock.json tsconfig.base.json apps/{bot,web}/package.json \
  packages/{core,db}/package.json packages/db/index.ts packages/db/prisma/schema.prisma \
  apps/bot/scripts/test-hu027-local-load.ts; do copy "$file"; done
while IFS= read -r -d '' file; do
  case "$file" in
    */.*|*.test.ts|*.spec.ts) ;;
    *.ts|packages/db/prisma/migrations/*/migration.sql|packages/db/prisma/migrations/migration_lock.toml) copy "$file" ;;
  esac
done < <(git -C "$root" ls-files -z -- apps/bot/src packages/core/src packages/db/domain packages/db/media packages/db/prisma/migrations)
cat >"$ctx/Dockerfile" <<'DOCKERFILE'
FROM node:22.22.2-bookworm@sha256:62e4daa6819762bbd3072af77cc282ab72c631c4aed30dd7980192babaf385b3 AS build
WORKDIR /runtime
COPY . .
RUN git config --global url.https://github.com/.insteadOf ssh://git@github.com/ \
 && npm ci --no-audit --no-fund --fetch-retries=0 --fetch-timeout=30000 \
 && ./node_modules/.bin/prisma generate --schema packages/db/prisma/schema.prisma
FROM node:22.22.2-bookworm@sha256:62e4daa6819762bbd3072af77cc282ab72c631c4aed30dd7980192babaf385b3
WORKDIR /runtime
COPY --from=build /runtime /runtime
DOCKERFILE
printf 'Build-only Node base: %s (%s)\n' "$node_tag" "$node_image"
local_docker build --progress plain --load --iidfile "$scratch/runtime.iid" "$ctx"
runtime_image=$(<"$scratch/runtime.iid")
[[ $runtime_image =~ ^sha256:[0-9a-f]{64}$ ]]
printf 'Untagged local diagnostic image: %s\n' "$runtime_image"

# Shared network namespace with only a loopback interface. No host ports,
# bridge, DNS service or route to WhatsApp. Both runs share one bot cgroup.
pg_id=$(local_docker run --pull never --rm -d --name "$db" --network none \
  --cpus 0.5 --memory 256m --memory-swap 256m --pids-limit 128 \
  --tmpfs /var/lib/postgresql/data:rw,size=128m \
  -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB="$db" "$pg_image")
for ((attempt=0; attempt<60; attempt++)); do
  if local_docker exec "$pg_id" pg_isready -h 127.0.0.1 -U postgres -d "$db" >/dev/null; then break; fi
  sleep 0.25
done
((attempt < 60)) || { echo 'Disposable PostgreSQL did not start.' >&2; exit 2; }
version=$(local_docker exec "$pg_id" psql -XAt -v ON_ERROR_STOP=1 -U postgres -d "$db" -c 'SHOW server_version_num')
[[ $version =~ ^16[0-9]{4}$ ]]
pg_limits=$(local_docker inspect --format '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.NetworkMode}}' "$pg_id")
[[ $pg_limits == '500000000 268435456 268435456 none' ]]

bot_id=$(local_docker create --pull never --rm --name "$bot" --network "container:$pg_id" \
  --cpus 1 --memory 768m --memory-swap 768m --pids-limit 192 --init --read-only \
  --tmpfs /tmp:rw,size=64m \
  --workdir /runtime --env HOME=/tmp --env TMPDIR=/tmp --env NODE_ENV=test --env LOG_LEVEL=error \
  --env NO_UPDATE_NOTIFIER=1 --env PRISMA_HIDE_UPDATE_MESSAGE=1 --env BOT_POLL_INTERVAL_MS=100 \
  --env WHATSAPP_AUTH_DIR=/tmp/fake-auth --env "HU027_DISPOSABLE_NONCE=$nonce" \
  --env "DATABASE_URL=postgresql://postgres:$password@127.0.0.1:5432/$db?connection_limit=5&connect_timeout=3&socket_timeout=5" \
  "$runtime_image" timeout -k 2 80 sh -ec '
    printf "Bot cgroup: cpu.max=%s memory.max=%s memory.swap.max=%s\n" "$(head -n1 /sys/fs/cgroup/cpu.max)" "$(head -n1 /sys/fs/cgroup/memory.max)" "$(head -n1 /sys/fs/cgroup/memory.swap.max)"
    set -- $(head -n1 /sys/fs/cgroup/cpu.max)
    test "$#" -eq 2 && test "$1" -eq "$2"
    test "$(head -n1 /sys/fs/cgroup/memory.max)" = 805306368
    test "$(head -n1 /sys/fs/cgroup/memory.swap.max)" = 0
    ./node_modules/.bin/prisma migrate deploy --schema packages/db/prisma/schema.prisma
    exec node --import ./node_modules/tsx/dist/loader.mjs apps/bot/scripts/test-hu027-local-load.ts
  ')
bot_limits=$(local_docker inspect --format '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.NetworkMode}}' "$bot_id")
[[ $bot_limits == "1000000000 805306368 805306368 container:$pg_id" ]]
printf 'Docker inspect CPU(nano) RAM(bytes) RAM+swap(bytes) network: PostgreSQL %s: %s; bot: %s\n' "$version" "$pg_limits" "$bot_limits"
local_docker start -a "$bot_id"
