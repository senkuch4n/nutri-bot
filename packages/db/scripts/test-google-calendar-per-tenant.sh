#!/usr/bin/env bash
# HU-028b / 028b-2 (§B10.5, §B12): migración google_calendar_account con datos tipo producción, guard y
# contracción (google_calendar_contraction: corta si hay tokens sin trasladar, borra las columnas viejas),
# probe de dos consultorios (google-calendar-per-tenant.integration.ts) y chequeo de drift.
# Solo Postgres descartable: contenedor y red propios, tmpfs, puerto 127.0.0.1 aleatorio, password aleatoria,
# copia del schema y de las migraciones fuera del repo. Nunca carga el .env del repo ni toca la base de desarrollo.
# Nunca hay red real hacia Google: el OAuth usa deps.fetch falso y la sync, deps.events falso.
set -euo pipefail
umask 077

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
source_schema="$root/packages/db/prisma"
prisma_cli="$root/node_modules/.bin/prisma"
tsx_cli="$root/node_modules/.bin/tsx"
contraction=google_calendar_contraction
target=google_calendar_account
[[ -x $prisma_cli && -x $tsx_cli ]] || { echo 'Local prisma and tsx CLIs are required (npm install).' >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo 'Docker is not available in this environment.' >&2; exit 3; }
docker image inspect postgres:16-alpine >/dev/null 2>&1 ||
  { echo 'Image postgres:16-alpine is not present locally (this probe never pulls).' >&2; exit 3; }
compgen -G "$source_schema/migrations/*_$target" >/dev/null || { echo "Migration $target not found." >&2; exit 2; }
compgen -G "$source_schema/migrations/*_$contraction" >/dev/null || { echo "Migration $contraction not found." >&2; exit 2; }

scratch=$(mktemp -d "${TMPDIR:-/tmp}/hu028b-gcal-tenants.XXXXXXXXXX")
name="hu028b-gcal-tenants-$(openssl rand -hex 6)"
container= network=
cleanup() {
  if [[ -n $container ]]; then docker stop -t 1 "$container" >/dev/null 2>&1 || true; fi
  if [[ -n $network ]]; then docker network rm "$network" >/dev/null 2>&1 || true; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

# Tres copias: anteriores a la de 028b (pre/), hasta antes de la contracción (mid/) y todas (full/).
mkdir -p "$scratch"/{home,tmp,pre/migrations,mid/migrations,full}
cp "$source_schema/schema.prisma" "$scratch/pre/"
cp "$source_schema/migrations/migration_lock.toml" "$scratch/pre/migrations/"
for path in "$source_schema"/migrations/*/; do
  migration=$(basename "$path")
  [[ $migration == *_"$target" ]] && break
  cp -R "${path%/}" "$scratch/pre/migrations/"
done
cp "$source_schema/schema.prisma" "$scratch/mid/"
cp "$source_schema/migrations/migration_lock.toml" "$scratch/mid/migrations/"
for path in "$source_schema"/migrations/*/; do
  migration=$(basename "$path")
  [[ $migration == *_"$contraction" ]] && break
  cp -R "${path%/}" "$scratch/mid/migrations/"
done
cp "$source_schema/schema.prisma" "$scratch/full/"
cp -R "$source_schema/migrations" "$scratch/full/"

network=$(docker network create --label "hu028b.gcal-tenants=$name" "$name")
pass=$(openssl rand -hex 18)
container=$(docker run --pull never --rm -d --name "$name" --network "$network" --label "hu028b.gcal-tenants=$name" \
  --tmpfs /var/lib/postgresql/data:rw -e POSTGRES_PASSWORD="$pass" -e POSTGRES_DB=gc_tenants \
  -p 127.0.0.1::5432 postgres:16-alpine)
for attempt in $(seq 1 60); do
  docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d gc_tenants >/dev/null 2>&1 && break
  [[ $attempt != 60 ]] || { echo 'Disposable PostgreSQL did not start.' >&2; exit 2; }
  sleep 0.2
done
binding=$(docker port "$container" 5432/tcp | head -n 1)
[[ $binding =~ ^127\.0\.0\.1:[0-9]+$ ]] || { echo 'Unexpected port binding.' >&2; exit 2; }
docker exec "$container" createdb -U postgres gc_fresh
docker exec "$container" createdb -U postgres gc_guard

unset DIRECT_URL SHADOW_DATABASE_URL INTEGRATION_TOKEN_KEY GOOGLE_CALENDAR_OWNER_EMAIL
url() { echo "postgresql://postgres:$pass@$binding/$1"; }
# Toda escritura exige una URL descartable de este probe.
for db in gc_tenants gc_fresh gc_guard; do
  [[ $(url "$db") =~ ^postgresql://postgres:[a-f0-9]{36}@127\.0\.0\.1:[0-9]+/gc_[a-z_]+$ ]] || exit 2
done
run_env() { env -u NODE_OPTIONS -u INTEGRATION_TOKEN_KEY -u GOOGLE_CALENDAR_OWNER_EMAIL HOME="$scratch/home" TMPDIR="$scratch/tmp" NO_UPDATE_NOTIFIER=1 PRISMA_HIDE_UPDATE_MESSAGE=1 "$@"; }
deploy() { DATABASE_URL=$(url "$1") run_env "$prisma_cli" migrate deploy --schema "$scratch/$2/schema.prisma" >/dev/null; }
psql_db() { local db=$1; shift; docker exec -i "$container" psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }

fixture() {
  psql_db "$1" <<'SQL'
INSERT INTO "Professional" (id, "tenantId", name, email, timezone, "phoneJid", "googleRefreshToken", "googleCalendarId", "updatedAt")
VALUES (1, 'legacy-tenant', 'Prof', 'pro@example.test', 'America/Argentina/Buenos_Aires', 'pro@s.whatsapp.net', 'rt-legacy', 'cal-x', now());
SQL
}

echo '1/7 guard de la contracción: token sin trasladar => la migración corta y no borra nada'
deploy gc_guard pre
fixture gc_guard
deploy gc_guard mid
if DATABASE_URL=$(url gc_guard) run_env "$prisma_cli" migrate deploy --schema "$scratch/full/schema.prisma" >/dev/null 2>"$scratch/guard.err"; then
  echo 'El guard tenía que cortar la contracción' >&2; exit 1
fi
grep -q 'hay tokens de Google Calendar sin trasladar' "$scratch/guard.err" || { echo 'Mensaje del guard inesperado' >&2; cat "$scratch/guard.err" >&2; exit 1; }
[[ $(psql_db gc_guard -c 'SELECT "googleRefreshToken" FROM "Professional" WHERE id = 1') == rt-legacy ]] ||
  { echo 'El guard cortó pero el token cambió' >&2; exit 1; }
echo '   OK'

echo '2/7 instalación tipo producción: migraciones previas + fixture + traslado ya hecho + contracción'
deploy gc_tenants pre
fixture gc_tenants
psql_db gc_tenants <<'SQL'
INSERT INTO "Agenda" (id, "tenantId", "professionalId", "isPrimary") VALUES ('legacy-agenda', 'legacy-tenant', 1, true);
INSERT INTO "User" (id, email, "googleSubject") VALUES ('gc-owner-a', 'Owner.A@Example.test', 'sub-owner-a');
INSERT INTO "TenantMembership" ("tenantId", "userId", role) VALUES ('legacy-tenant', 'gc-owner-a', 'OWNER');
INSERT INTO "Patient" (id, "tenantId", "whatsappJid", phone, name, "updatedAt")
VALUES ('gc-a-patient', 'legacy-tenant', '5490000000808@s.whatsapp.net', '5490000000808', 'Paciente A', now());
INSERT INTO "Service" (id, "tenantId", name, price, "durationMin", "updatedAt")
VALUES ('gc-a-service', 'legacy-tenant', 'Consulta A', 1000, 30, now());
INSERT INTO "Appointment" (id, "tenantId", "agendaId", "patientId", "serviceId", "createdBy", "priceSnapshot", "startsAt", "endsAt", status,
  "googleEventId", "needsGoogleSync", "updatedAt")
VALUES
  ('gc-a-future-new', 'legacy-tenant', 'legacy-agenda', 'gc-a-patient', 'gc-a-service', 'PATIENT', 1000,
   date_trunc('hour', now()) + interval '3 days 13 hours', date_trunc('hour', now()) + interval '3 days 13 hours 30 minutes', 'CONFIRMED', NULL, true, now()),
  ('gc-a-future-synced', 'legacy-tenant', 'legacy-agenda', 'gc-a-patient', 'gc-a-service', 'PATIENT', 1000,
   date_trunc('hour', now()) + interval '4 days 13 hours', date_trunc('hour', now()) + interval '4 days 13 hours 30 minutes', 'CONFIRMED', 'evt-legacy', false, now()),
  ('gc-a-past', 'legacy-tenant', 'legacy-agenda', 'gc-a-patient', 'gc-a-service', 'PATIENT', 1000,
   date_trunc('hour', now()) - interval '3 days', date_trunc('hour', now()) - interval '3 days' + interval '30 minutes', 'CONFIRMED', 'evt-past', false, now());
SQL
deploy gc_tenants mid
token_key=$(openssl rand -base64 32)
# El traslado de 028b ya corrió en producción: se deja la fila cifrada de A como la dejó ese traslado.
cat > "$scratch/seed.ts" <<TS
import { GOOGLE_SECRET_AAD, sealSecret } from "$root/packages/db/domain/secretBox";
import { prisma } from "$root/packages/db/index";
const key = Buffer.from(process.env.PROBE_TOKEN_KEY!, "base64");
(async () => {
await prisma.googleCalendarAccount.create({ data: {
  tenantId: "legacy-tenant", refreshTokenEnc: sealSecret("rt-legacy", key, GOOGLE_SECRET_AAD.refreshToken("legacy-tenant")),
  calendarId: "cal-x", googleEmail: "owner.a@example.test", googleSubject: "sub-owner-a", connectedAt: new Date(), scope: null,
} });
await prisma.\$disconnect();
})();
TS
DATABASE_URL=$(url gc_tenants) PROBE_TOKEN_KEY=$token_key run_env "$tsx_cli" "$scratch/seed.ts"
deploy gc_tenants full
[[ $(psql_db gc_tenants -c "SELECT count(*) FROM information_schema.columns WHERE (table_name = 'Professional' AND column_name IN ('googleRefreshToken','googleCalendarId','googleSyncError')) OR (table_name = 'MercadoPagoOAuthState' AND column_name = 'sessionEmail')") == 0 ]] ||
  { echo 'La contracción no borró las columnas' >&2; exit 1; }
[[ $(psql_db gc_tenants -c 'SELECT count(*) FROM "Professional" WHERE id = 1') == 1 ]] || { echo 'La contracción tocó filas de Professional' >&2; exit 1; }
deploy gc_fresh full
echo '   guard + contracción sobre datos tipo producción y instalación desde cero (todas las migraciones): OK'

echo '3/7 la fila trasladada de A descifra con el AAD de su consultorio'
cat > "$scratch/open.ts" <<TS
import { GOOGLE_SECRET_AAD, openSecret } from "$root/packages/db/domain/secretBox";
const key = Buffer.from(process.env.PROBE_TOKEN_KEY!, "base64");
if (openSecret(process.argv[2]!, key, GOOGLE_SECRET_AAD.refreshToken("legacy-tenant")) !== "rt-legacy") throw new Error("no descifra");
TS
enc=$(psql_db gc_tenants -c 'SELECT "refreshTokenEnc" FROM "GoogleCalendarAccount"')
[[ $enc == v1.* && $enc != *rt-legacy* ]] || { echo 'El token no quedó cifrado' >&2; exit 1; }
PROBE_TOKEN_KEY=$token_key run_env "$tsx_cli" "$scratch/open.ts" "$enc"

echo '4/7 a 6/7 integración: consultorios A (trasladado) y B'
cd "$root/packages/db"
GCAL_TENANTS_DISPOSABLE=1 DATABASE_URL=$(url gc_tenants) PROBE_TOKEN_KEY="$token_key" VITEST= NODE_ENV=test \
  env -u NODE_OPTIONS HOME="$scratch/home" TMPDIR="$scratch/tmp" \
  "$tsx_cli" --test "$root/packages/db/scripts/google-calendar-per-tenant.integration.ts"

echo '7/7 drift: schema.prisma vs. las bases migradas (solo el contenedor descartable)'
for db in gc_tenants gc_fresh; do
  DATABASE_URL=$(url "$db") run_env "$prisma_cli" migrate diff --from-url "$(url "$db")" \
    --to-schema-datamodel "$scratch/full/schema.prisma" --exit-code >/dev/null ||
    { echo "Drift entre schema.prisma y la base migrada ($db)" >&2; exit 1; }
done
echo 'test-google-calendar-per-tenant: OK'
