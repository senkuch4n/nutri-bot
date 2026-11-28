#!/usr/bin/env bash
# HU-032a (SDD 13.3): migración document_designs + probe de dos consultorios
# (document-designs-per-tenant.integration.ts) + chequeo de drift.
# Solo Postgres descartable: contenedor y red propios, tmpfs, puerto 127.0.0.1 aleatorio, password aleatoria,
# copia del schema y de las migraciones fuera del repo. Nunca carga el .env del repo ni toca la base de desarrollo.
set -euo pipefail
umask 077

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
source_schema="$root/packages/db/prisma"
prisma_cli="$root/node_modules/.bin/prisma"
tsx_cli="$root/node_modules/.bin/tsx"
target=document_designs
[[ -x $prisma_cli && -x $tsx_cli ]] || { echo 'Local prisma and tsx CLIs are required (npm install).' >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo 'Docker is not available in this environment.' >&2; exit 3; }
docker image inspect postgres:16-alpine >/dev/null 2>&1 ||
  { echo 'Image postgres:16-alpine is not present locally (this probe never pulls).' >&2; exit 3; }
compgen -G "$source_schema/migrations/*_$target" >/dev/null || { echo "Migration $target not found." >&2; exit 2; }

scratch=$(mktemp -d "${TMPDIR:-/tmp}/hu032a-designs.XXXXXXXXXX")
name="hu032a-designs-$(openssl rand -hex 6)"
container= network=
cleanup() {
  if [[ -n $container ]]; then docker stop -t 1 "$container" >/dev/null 2>&1 || true; fi
  if [[ -n $network ]]; then docker network rm "$network" >/dev/null 2>&1 || true; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

mkdir -p "$scratch"/{home,tmp,full}
cp "$source_schema/schema.prisma" "$scratch/full/"
cp -R "$source_schema/migrations" "$scratch/full/"

network=$(docker network create --label "hu032a.designs=$name" "$name")
pass=$(openssl rand -hex 18)
container=$(docker run --pull never --rm -d --name "$name" --network "$network" --label "hu032a.designs=$name" \
  --tmpfs /var/lib/postgresql/data:rw -e POSTGRES_PASSWORD="$pass" -e POSTGRES_DB=dd_tenants \
  -p 127.0.0.1::5432 postgres:16-alpine)
for attempt in $(seq 1 60); do
  docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d dd_tenants >/dev/null 2>&1 && break
  [[ $attempt != 60 ]] || { echo 'Disposable PostgreSQL did not start.' >&2; exit 2; }
  sleep 0.2
done
binding=$(docker port "$container" 5432/tcp | head -n 1)
[[ $binding =~ ^127\.0\.0\.1:[0-9]+$ ]] || { echo 'Unexpected port binding.' >&2; exit 2; }
docker exec "$container" createdb -U postgres dd_shadow

unset DIRECT_URL SHADOW_DATABASE_URL
url() { echo "postgresql://postgres:$pass@$binding/$1"; }
for db in dd_tenants dd_shadow; do
  [[ $(url "$db") =~ ^postgresql://postgres:[a-f0-9]{36}@127\.0\.0\.1:[0-9]+/dd_[a-z_]+$ ]] || exit 2
done
run_env() { env -u NODE_OPTIONS HOME="$scratch/home" TMPDIR="$scratch/tmp" NO_UPDATE_NOTIFIER=1 PRISMA_HIDE_UPDATE_MESSAGE=1 "$@"; }
psql_db() { local db=$1; shift; docker exec -i "$container" psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }

echo '1/3 todas las migraciones en una base vacía + consultorios A y B'
DATABASE_URL=$(url dd_tenants) run_env "$prisma_cli" migrate deploy --schema "$scratch/full/schema.prisma" >/dev/null
psql_db dd_tenants <<'SQL'
INSERT INTO "Tenant" (id, name) VALUES ('dd-a', 'Consultorio A'), ('dd-b', 'Consultorio B');
INSERT INTO "Patient" (id, "tenantId", "whatsappJid", phone, name, "updatedAt") VALUES
  ('dd-a-patient', 'dd-a', '5490000003201@s.whatsapp.net', '5490000003201', 'Paciente A', now()),
  ('dd-b-patient', 'dd-b', '5490000003202@s.whatsapp.net', '5490000003202', 'Paciente B', now());
INSERT INTO "NutritionPlan" (id, "patientId", "tenantId", title, "pdfData", "pdfFileName", "pdfGeneratedAt", "updatedAt") VALUES
  ('dd-a-plan', 'dd-a-patient', 'dd-a', 'Plan A', '\x25504446'::bytea, 'plan-a.pdf', now(), now()),
  ('dd-b-plan', 'dd-b-patient', 'dd-b', 'Plan B', NULL, NULL, NULL, now());
SQL

echo '2/3 integración: aislamiento, restricciones, conflicto, cuota y borrado'
cd "$root/packages/db"
DESIGN_TENANTS_DISPOSABLE=1 DATABASE_URL=$(url dd_tenants) VITEST= NODE_ENV=test \
  env -u NODE_OPTIONS HOME="$scratch/home" TMPDIR="$scratch/tmp" \
  "$tsx_cli" --test "$root/packages/db/scripts/document-designs-per-tenant.integration.ts"

echo '3/3 drift: migraciones vs. schema.prisma (shadow descartable) + índice parcial y CHECK presentes'
DATABASE_URL=$(url dd_tenants) run_env "$prisma_cli" migrate diff \
  --from-migrations "$scratch/full/migrations" --to-schema-datamodel "$scratch/full/schema.prisma" \
  --shadow-database-url "$(url dd_shadow)" --script > "$scratch/diff.sql"
# Prisma 5 no compara índices parciales ni CHECK: el diff esperado es vacío.
if grep -vE '^\s*$|^-- This is an empty migration\.$' "$scratch/diff.sql" | grep -q .; then
  echo 'Drift entre las migraciones y schema.prisma:' >&2; cat "$scratch/diff.sql" >&2; exit 1
fi
[[ $(psql_db dd_tenants -c "SELECT indexdef FROM pg_indexes WHERE indexname = 'DocumentDesign_default_per_tenant_kind_key'") == *'WHERE "isDefault"'* ]] ||
  { echo 'Falta el índice parcial del predeterminado' >&2; exit 1; }
[[ $(psql_db dd_tenants -c "SELECT count(*) FROM pg_constraint WHERE conname IN ('DocumentDesign_name_check','DocumentDesign_archived_not_default_check','DocumentDesign_archived_at_check','DocumentDesign_revision_check','DocumentDesign_content_size_check','DocumentAsset_mime_check','DocumentAsset_size_check','DocumentAsset_dims_check','DocumentAsset_sha256_check','NutritionPlan_pdf_design_check')") == 10 ]] ||
  { echo 'Faltan CHECK de 032a' >&2; exit 1; }
echo 'test-document-designs-per-tenant: OK'
