# Producción en el VPS

Desde 2026-11-12 producción usa un VPS propio en vez de Vercel + Neon: Postgres, web, bot y Caddy en Docker Compose.
URL: https://numa.arzium.com.ar (desde 2026-11-17). La página pública sale del mismo servidor, en
https://numa.arzium.online: ver [Página pública](#página-pública-landing).

**El VPS original (`169.58.151.56`) dejó de responder** (verificado el 2026-12-22). El servidor nuevo es de DonWeb, con
Ubuntu 26.04, y **Numa todavía no está instalado ahí** (al 2026-12-29). Arranca con la base vacía: ver
[Instalar en un VPS nuevo](#instalar-en-un-vps-nuevo-base-vacía). La URL vieja `169-58-151-56.sslip.io` apuntaba a la IP
anterior y ya no sirve.

- Cada bloque de comandos se corre **en el servidor**, como `root`, salvo que diga **En tu computadora**.
- Código en `/opt/nutribot` (en `main`, lo maneja `deploy.sh`); este directorio es `/opt/nutribot/deploy`.
- Secretos en `/opt/nutribot/deploy/.env` (no versionado, `chmod 600`; plantilla en `.env.example`).
- Respaldos: `deploy.sh` deja un dump en el VPS antes de cada deploy y `backup.sh` sube uno cifrado a otro lugar todos los
  días (paso 7 de la instalación). Cómo volver atrás: [Restaurar](#restaurar).
- Solo Caddy publica puertos (80/443). ufw permite 22/80/443; Docker se saltea ufw en los puertos
  publicados, así que **no** publicar `db`, `web` ni `landing`.
- El dominio del panel sale de `DOMAIN` en `.env` (el de la página pública, de `LANDING_DOMAIN`). Para pasar a un dominio propio: registro A al VPS, cambiar
  `DOMAIN` y las URLs de Mercado Pago, `docker compose up -d`, y agregar el dominio en Google OAuth.

## Instalar en un VPS nuevo (base vacía)

El primer arranque es **a mano**: `deploy.sh` hace `pg_dump` contra el servicio `db` antes de levantar nada, así
que en un VPS vacío aborta.

Ensayado el 2026-12-22 contra un `postgres:16-alpine` descartable: las 51 migraciones aplican limpias sobre una
base vacía. **Sin ensayar:** el build de las imágenes Docker, Caddy/HTTPS, el arranque del bot y la carga de SARA 2
del paso 6.

**Antes de empezar:** `main` tiene que tener ya la versión a publicar, porque el paso 1 la clona. El deploy automático
que dispara ese merge **va a fallar, y es esperable** hasta el paso 9: los secrets todavía apuntan al servidor anterior,
que no responde, así que no cambia nada.

**0. Acceso por SSH, antes de instalar nada.** Se entra como `root`, solo con clave y por el puerto 22. La clave es la
personal de quien administra el servidor, no la del deploy (esa se crea en el paso 9).

Si el VPS es de DonWeb (el actual), primero en su panel:

- **Firewall:** DonWeb pone uno delante del servidor que bloquea todo lo que entra. Tienen que estar abiertos, para
  **cualquier IP**, TCP 22, 80 y 443, y UDP 443. Al instalar el sistema operativo se crean las reglas de 80, 443 y el
  puerto SSH propio del servidor: **falta la de TCP 22**
  ([ayuda](https://soporte.donweb.com/es/articles/16129648-cloud-iaas-configurar-el-firewall-del-cloud-server)).
- **No limitar el 22 a tu IP**, aunque la ayuda de DonWeb lo recomiende: el deploy automático entra desde los servidores
  de GitHub, que cambian de dirección, y dejaría de andar.
- **Puerto SSH propio:** DonWeb le da uno a cada servidor; se ve en Mis Servicios → Cloud & IaaS → Gestionar → Software y
  accesos → SSH ([ayuda](https://soporte.donweb.com/es/articles/16097993-cloud-iaas-acceder-a-tu-cloud-server-y-gestionar-las-credenciales)).
  La imagen actual escucha además en el 22, y esta guía usa ese: es el del deploy automático, y algunas redes de casa u
  oficina bloquean los puertos poco comunes.
- **La clave se puede cargar desde el panel**, al instalar el sistema operativo. En ese caso `root` no tiene contraseña y
  no se usa `ssh-copy-id`. Crear la clave (si no hay una) y mostrarla **en tu computadora**:

  ```bash
  [ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519; cat ~/.ssh/id_ed25519.pub
  ```

  En el panel se pega el contenido del archivo `.pub`: el renglón entero que empieza con `ssh-ed25519`. **No** la huella
  `SHA256:...` que muestra `ssh-keygen` al crear la clave. Después, en lugar del bloque que sigue, entrar con
  `ssh root@IP_DEL_VPS` (con la IP del VPS).

**Si la clave no se cargó en el panel**, **en tu computadora**: crearla (si no hay una), copiarla al VPS y entrar. Pide la
contraseña de `root` del servidor.

```bash
IP=
( : "${IP:?falta la IP del VPS}"
  [ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519
  ssh-copy-id -i ~/.ssh/id_ed25519.pub "root@$IP" && ssh "root@$IP" )
```

**En el servidor**, en esa sesión: dejar el ingreso solo con clave. El `00-` del nombre importa: sshd se queda con el
primer valor que lee.

```bash
printf '%s\n' 'PasswordAuthentication no' 'KbdInteractiveAuthentication no' \
  'PermitRootLogin prohibit-password' > /etc/ssh/sshd_config.d/00-numa.conf
sshd -t && systemctl restart ssh
sshd -T | grep -E '^(passwordauthentication|kbdinteractive|permitrootlogin)'
```

Tienen que salir estas tres líneas:

```text
permitrootlogin prohibit-password
passwordauthentication no
kbdinteractiveauthentication no
```

Si `permitrootlogin` sale como `without-password`, es lo mismo que `prohibit-password`.

**Sin cerrar esa sesión**, confirmar **en tu computadora**, desde otra terminal, que se puede entrar de nuevo (con la IP
del VPS en lugar de `IP_DEL_VPS`):

```bash
ssh root@IP_DEL_VPS
```

Si no entra, deshacer el cambio **en el servidor**, en la sesión que quedó abierta:

```bash
rm /etc/ssh/sshd_config.d/00-numa.conf && systemctl restart ssh
```

**1. Requisitos** (Ubuntu, como `root`). El build de la web usa hasta 3 GB de heap de Node: el VPS necesita más
memoria que eso. El servidor actual tiene 7,2 GiB de RAM, sin swap, y un disco de 26 GB (24 GB libres antes de instalar
nada). **26 GB es justo:** por eso los logs de los contenedores y la caché de build tienen tope. El de la caché lo aplica
`deploy.sh`, así que lo que deja el build a mano del paso 4 no se recorta hasta el primer deploy automático.

**Antes de pegar este bloque, tiene que andar el ingreso por el puerto 22** (paso 0). Desde que se activa, `ufw` bloquea
cualquier otro puerto SSH: quien entre por el puerto propio del proveedor se queda afuera.

En el servidor:

```bash
apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y git curl openssl ufw
command -v docker > /dev/null || curl -fsSL https://get.docker.com | sh      # Docker Engine + plugin compose
docker compose version
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443 && ufw --force enable
git clone --branch main https://github.com/senkuch4n/nutri-bot.git /opt/nutribot
```

**2. `deploy/.env`**, a partir de la plantilla. En el servidor:

```bash
cd /opt/nutribot/deploy && { [ -e .env ] || install -m 600 .env.example .env; }      # si ya existe no lo pisa
openssl rand -hex 24       # POSTGRES_PASSWORD (hex: va sin escapar dentro de DATABASE_URL)
openssl rand -base64 32    # una vez por clave: AUTH_SECRET, INTEGRATION_TOKEN_KEY, MERCADOPAGO_TOKEN_KEY
nano /opt/nutribot/deploy/.env
```

- `DOMAIN=numa.arzium.com.ar`, y las credenciales de Google, Mercado Pago e IA que pide la plantilla.
- `MERCADOPAGO_NOTIFICATION_URL=https://numa.arzium.com.ar/api/webhooks/mercadopago`. Vacía, el link de pago se crea sin
  `notification_url`: la seña se confirma igual, pero recién con la conciliación del bot (cada minuto).
- `MERCADOPAGO_RETURN_URL=https://numa.arzium.com.ar/portal`: adónde vuelve el paciente después de pagar. Vacía, el bot no
  puede crear el link de la seña y cancela la reserva. Va el portal porque es la página pública para pacientes; la raíz
  del sitio los manda al ingreso del panel.
- `MERCADOPAGO_WEBHOOK_SECRET`: la clave secreta de los webhooks de la aplicación "Numa". Vacía, el webhook responde 503 y
  descarta los avisos de pago.
- `BOT_AI_PROVIDER=deepseek` si la clave de IA es la de DeepSeek. Vacía, el bot usa Anthropic y, sin
  `API_KEY_IA_ANTHROPIC`, las preguntas con IA no se pueden activar.
- `INTEGRATION_TOKEN_KEY` y `MERCADOPAGO_TOKEN_KEY` **nuevas**, guardadas en el gestor de contraseñas: si se
  pierden, cada consultorio tiene que reconectar Google Calendar o Mercado Pago.
- `ARZIUM_SUBSCRIPTIONS_ENABLED=false`: con el cobro apagado, quien se registra entra directo al panel.
- `TZ=America/Argentina/Buenos_Aires` (agregarla si no está en la plantilla): los períodos de cobro se calculan en la hora
  local del servidor. En UTC, a un consultorio que se cobra tarde a la noche cerca de fin de mes el período le puede vencer
  un día antes y dejarlo en solo lectura (HU-030) hasta que se confirme el cobro. También pasa a hora argentina los crons
  diarios del bot (04:30, 05:20 y 06:00); el del respaldo es del VPS y no cambia.
- `NUTRIBOT_PUBLIC_ONBOARDING_ENABLED=true` (agregarla si no está en la plantilla). Sin el valor exacto `true`,
  quien entra sin membresía ve el aviso de "sin acceso" y no puede registrarse.

**3. DNS:** registro A de `numa.arzium.com.ar` a la IP nueva, **antes** de levantar Caddy (lo necesita para sacar
el certificado). Confirmar con `getent ahostsv4 numa.arzium.com.ar`. El dominio no cambia, así que las URLs
registradas en Google OAuth y en Mercado Pago siguen siendo las mismas. El registro A de `numa.arzium.online` (la
página pública) puede venir después: sin él solo esa página queda sin certificado, y Caddy reintenta solo.

**4. Primer arranque, a mano y en este orden.** En el servidor. Si algo falla se corta ahí: corregir y volver a pegar.

```bash
cd /opt/nutribot/deploy &&
  docker compose build --pull web bot landing &&
  docker compose up -d db &&
  docker compose run --rm migrate &&      # usa la imagen del bot: por eso el build va primero
  docker compose up -d
```

**No correr el seed** (`packages/db/prisma/seed.ts`): crea la profesional, la agenda y tres servicios de ejemplo en
`legacy-tenant`, y el registro normal no los necesita.

**5. Verificar**, en el servidor:

```bash
cd /opt/nutribot/deploy
docker compose ps                                                   # db, web, bot, landing y caddy corriendo
curl -fsS -o /dev/null -w '%{http_code}\n' https://numa.arzium.com.ar/login   # 200
docker compose exec -T db psql -U nutri -d nutribot -c 'SELECT id, name FROM "Tenant";'
docker compose exec -T db psql -U nutri -d nutribot -c 'SELECT mode, code, amount, "trialLength" FROM "SubscriptionPlan";'
docker compose logs --tail 50 bot
```

- `Tenant`: una sola fila, `legacy-tenant`, sin profesional ni agenda. La crean las migraciones; no borrarla.
- `SubscriptionPlan`: dos filas `mensual` (`LIVE` y `SANDBOX`), 60000.00 y 7 días.
- El bot repite `No se pudo verificar la sesión original de WhatsApp` en cada ciclo (4 s por defecto). Es esperable:
  `legacy-tenant` no tiene agenda. No frena las sesiones de los demás consultorios.

**6. Alimentos SARA 2.** La base nueva arranca **sin alimentos** (ni las migraciones ni el registro los cargan). La
carga es idempotente y no toca los alimentos propios. En el servidor:

```bash
cd /opt/nutribot/deploy
docker compose run --rm migrate npm run sara2:load:prod --workspace packages/db -- --dry-run
docker compose run --rm migrate npm run sara2:load:prod --workspace packages/db
```

**7. Respaldos fuera del VPS** (obligatorio **antes** de cargar datos reales). `deploy.sh` deja sus dumps en
`/root/backups`, en el mismo servidor: si se pierde el VPS, se pierden con él. `backup.sh` sube todos los días a un bucket,
cifrados con [restic](https://restic.net), un dump nuevo de la base y el `deploy/.env`. La sesión de WhatsApp no va: se
vuelve a escanear el QR.

1. **Bucket privado**, solo para esto, en Cloudflare R2 o Backblaze B2, y una **clave limitada a ese bucket** con lectura y
   escritura (la retención también borra). Con una clave de toda la cuenta, un bucket mal escrito no da error: `init` lo
   crea.

   | Proveedor | Clave | `RESTIC_REPOSITORY` |
   |---|---|---|
   | Cloudflare R2 | Token de API de R2, *Object Read & Write* | `s3:https://<ACCOUNT_ID>.r2.cloudflarestorage.com/<bucket>` |
   | Backblaze B2 | Application Key, *Read and Write* (la maestra no sirve) | `s3:https://s3.<región>.backblazeb2.com/<bucket>` |

   El endpoint exacto lo muestra cada proveedor (R2 al crear el token, B2 en el bucket). En B2, además, configurar el ciclo
   de vida del bucket en "Keep only the last version of the file": lo que borra la retención queda oculto y se sigue pagando.
2. **Monitor (heartbeat):** en [healthchecks.io](https://healthchecks.io), un check con período de 1 día y 2 horas de gracia.
   `backup.sh` llama a su URL solo si todo salió bien; si la llamada no llega, healthchecks.io manda un mail.
3. **Configuración:** en el servidor.

   ```bash
   DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends restic cron
   install -d -m 700 /etc/nutribot
   touch /etc/nutribot/backup.conf && chmod 600 /etc/nutribot/backup.conf
   openssl rand -base64 32      # RESTIC_PASSWORD
   nano /etc/nutribot/backup.conf
   ```

   Una `VARIABLE=valor` por línea, sin comillas: la URL de la tabla, la contraseña recién generada, las dos partes de la
   clave del bucket y la URL del check.

   ```bash
   RESTIC_REPOSITORY=
   RESTIC_PASSWORD=
   AWS_ACCESS_KEY_ID=
   AWS_SECRET_ACCESS_KEY=
   HEARTBEAT_URL=
   ```

   **`RESTIC_PASSWORD` va al gestor de contraseñas. Sin ella los respaldos no sirven: nadie los puede descifrar, tampoco
   el proveedor.** Guardar también `RESTIC_REPOSITORY` y el acceso a la cuenta del proveedor; las claves del bucket, en
   cambio, se pueden volver a crear.
4. **Crear el repositorio y primer respaldo**, en el servidor:

   ```bash
   /opt/nutribot/deploy/backup.sh init      # una sola vez; si la URL, el bucket o la clave están mal, falla acá
   /opt/nutribot/deploy/backup.sh           # termina en "==> Respaldo OK" y el check queda en verde
   /opt/nutribot/deploy/backup.sh restic snapshots
   ```

5. **Todos los días** a las 03:30 de Argentina (06:30 UTC; confirmar con `date` que el VPS esté en UTC). En el servidor:

   ```bash
   echo '30 6 * * * root /opt/nutribot/deploy/backup.sh >> /var/log/nutribot-backup.log 2>&1' > /etc/cron.d/nutribot-backup
   ```

   Quedan 14 respaldos diarios, 8 semanales y 12 mensuales. Si hay un deploy en curso, espera a que termine; un deploy que
   arranca justo durante el dump corta con "Ya hay un deploy en curso" y hay que relanzarlo. Si llega el mail del monitor:
   ver el log, corregir y correr `backup.sh` a mano. Si una corrida se corta mientras borra respaldos viejos (un reinicio
   del VPS), el repositorio queda bloqueado (`already locked`): el respaldo siguiente lo destraba solo, y a mano se hace con
   `backup.sh restic unlock`.
6. **Ensayar la restauración** ([Restaurar → Ensayo](#ensayo)). Recién después, seguir con el paso 8.

**8. Registro de la primera profesional** (Daiana, como cualquier clienta; no usa `legacy-tenant`):

1. Entra a https://numa.arzium.com.ar con Google y completa "Configurá tu consultorio" (nombre del consultorio,
   nombre profesional y zona horaria). Eso crea su consultorio, su membresía `OWNER`, su ficha y su agenda.
2. Desde el panel carga servicios y disponibilidad (arrancan vacíos) y conecta sus integraciones en Ajustes.
3. WhatsApp: `/ajustes/whatsapp` → "Vincular WhatsApp" → escanear el QR. Antes, confirmar que ningún otro proceso
   corra el bot con ese número. Su sesión queda en el volumen `whatsapp-auth-sessions` (`whatsapp-auth` es solo la
   de `legacy-tenant`).

`NUTRIBOT_PUBLIC_ONBOARDING_ENABLED` es global: mientras esté en `true`, cualquier cuenta de Google puede crear un
consultorio. Para cerrar el registro, ponerla en `false` y correr `docker compose up -d` desde `/opt/nutribot/deploy`;
los consultorios ya creados siguen entrando.

**9. Deploy automático:** cargar los secrets `VPS_HOST`, `VPS_KNOWN_HOSTS` y `VPS_SSH_KEY` del environment
`production` con los comandos de "Puesta en marcha" (sección siguiente; se corren en tu computadora) y la IP nueva. Desde
ahí, cada push a `main` despliega solo.

## Deploy automático (push a `main`)

`.github/workflows/deploy.yml`: cada push a `main` (el merge de `develop` → `main`) corre el CI y, si
pasa, entra por SSH al VPS y ejecuta `deploy/deploy.sh <sha>`:

1. Pone `/opt/nutribot` en ese commit (tiene que estar en `origin/main`).
2. `pg_dump` a `/root/backups/nutribot-<fecha>-<sha>.dump` (se guardan los últimos 14).
3. `docker compose build` (web, bot y landing), `caddy validate` del `Caddyfile`, `run --rm migrate` y `up -d`. Si
   falla el build, el `Caddyfile` o la migración, los contenedores viejos siguen corriendo.
4. Chequea que `https://$DOMAIN/login` responda, que todos los servicios activos del compose estén
   corriendo (db, web, bot y, si no están apagados, landing y caddy) y que la página pública responda dentro de su
   contenedor. No pide nada a `numa.arzium.online`: su DNS o su certificado no hacen fallar el deploy.
5. Si todo salió bien, borra las imágenes sueltas y recorta la caché de build de Docker a 5 GB: las capas recientes
   quedan y el build siguiente sigue siendo rápido. Si falla alguna de las dos limpiezas, solo avisa: el deploy queda OK.

Las variables nuevas de `.env` se cargan en el VPS **antes** de mergear a `main`: el deploy no las
agrega. También se puede relanzar desde Actions → Deploy → "Run workflow".

Puesta en marcha, una sola vez por VPS. **En tu computadora**, dentro del repo y con la IP del VPS en `IP`. Crea una
clave exclusiva para el deploy, la autoriza en el VPS para ejecutar solo `deploy.sh`, carga los secrets del environment
`production` y borra la clave. Si algo falla se corta ahí: corregir y volver a pegar.

```bash
IP=
( set -euo pipefail; : "${IP:?falta la IP del VPS}"
  dir="$(mktemp -d)"; trap 'rm -rf "$dir"' EXIT
  ssh-keygen -q -t ed25519 -N "" -C github-actions-deploy -f "$dir/key"
  echo "command=\"/opt/nutribot/deploy/deploy.sh\",restrict $(cat "$dir/key.pub")" \
    | ssh "root@$IP" 'cat >> ~/.ssh/authorized_keys'
  gh secret set VPS_SSH_KEY --env production < "$dir/key"
  gh secret set VPS_HOST --env production --body "$IP"
  ssh-keyscan -t ed25519 "$IP" | gh secret set VPS_KNOWN_HOSTS --env production )
```

## Deploy a mano

La punta de `origin/main`:

```bash
/opt/nutribot/deploy/deploy.sh
```

Un commit puntual de `main`, para volver atrás el código (`SHA`: el commit completo, de 40 caracteres):

```bash
/opt/nutribot/deploy/deploy.sh SHA
```

Para volver también la base, ver [Volver al dump de un deploy](#volver-al-dump-de-un-deploy).

## Restaurar

Cada bloque se pega entero. Si algo falla se corta ahí, sin tocar la base que está en uso: corregir y volver a pegar el
mismo bloque.

### En un VPS nuevo

Antes: los pasos 0 (acceso), 1 (requisitos) y 3 (DNS) de la instalación, y `/etc/nutribot/backup.conf` (paso 7.3) con la
misma contraseña y el mismo repositorio; la clave del bucket puede ser nueva. **No** correr `backup.sh init`. Se pierde
lo cargado después del último respaldo (hasta un día).

1. Bajar el último respaldo y levantar la base. Para usar uno anterior, su ID en lugar de `latest` (los lista
   `backup.sh restic snapshots`). Si el repositorio está bloqueado (`already locked`): `backup.sh restic unlock`.

   ```bash
   ( set -Eeuo pipefail; trap 'echo "==> CORTADO: corregir y volver a pegar este bloque."' ERR
     cd /opt/nutribot/deploy
     ./backup.sh restic restore latest --tag nutribot --target /root/restaurar
     [ ! -e .env ] || cmp /root/restaurar/deploy.env .env      # si ya hay uno distinto, no lo pisa
     install -m 600 /root/restaurar/deploy.env .env            # reemplaza al paso 2: trae las claves del VPS anterior
     docker compose build --pull web bot landing
     docker compose up -d --wait db
     echo '==> Listo para restaurar /root/restaurar/nutribot.dump' )
   ```

2. Los dos primeros bloques de [Restaurar un dump](#restaurar-un-dump), con `DUMP=/root/restaurar/nutribot.dump`.
3. Verificar (paso 5), volver a cargar el cron (paso 7.5) y los secrets del deploy (paso 9), y escanear el QR nuevo en
   `/ajustes/whatsapp`. Los pasos 6 y 8 no van: los alimentos y los consultorios vienen en la base.
4. El tercer bloque: borra también lo bajado, que está sin cifrar.

### Volver al dump de un deploy

El dump con la fecha y el commit de ese deploy (`ls -lt /root/backups`) tiene la base tal como estaba justo antes.

1. Si también vuelve el código, primero `deploy.sh` con el commit anterior ([Deploy a mano](#deploy-a-mano)). El código
   viejo corre un rato sobre la base que se va a descartar. Si el código queda, el paso 2 vuelve a aplicar sus
   migraciones sobre los datos restaurados.
2. [Restaurar un dump](#restaurar-un-dump), con ese archivo en `DUMP`.

### Restaurar un dump

Se restaura en una base aparte, con la web y el bot andando, y se llama `nutribot_nueva` recién cuando está completa. La
base en uso no cambia hasta el segundo bloque, y no se borra hasta el tercero.

**Primero, preparar `nutribot_nueva`**, con el archivo en `DUMP`:

```bash
DUMP=/root/backups/ARCHIVO.dump
( set -Eeuo pipefail; trap 'echo "==> CORTADO: la base en uso no se tocó."' ERR
  cd /opt/nutribot/deploy
  db() { docker compose exec -T db "$@"; }
  [ -z "$(db psql -U nutri -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = 'nutribot_antes'")" ] ||
    { echo 'Ya se restauró: hay una nutribot_antes. Borrarla o deshacer el cambio antes de restaurar otra vez.'; false; }
  db pg_restore -f - < "$DUMP" | grep -c '^COPY public."Tenant"' > /dev/null ||      # lo lee entero antes de empezar
    { echo 'El dump no está, está cortado o no tiene datos.'; false; }
  db dropdb -U nutri --if-exists nutribot_nueva
  db dropdb -U nutri --if-exists nutribot_a_medias
  db createdb -U nutri nutribot_a_medias
  db pg_restore -U nutri -d nutribot_a_medias --single-transaction < "$DUMP"
  docker compose run --rm migrate sh -c 'DATABASE_URL="${DATABASE_URL%/*}/nutribot_a_medias" \
    npx prisma migrate deploy --schema packages/db/prisma/schema.prisma'
  db psql -U nutri -d postgres -c 'ALTER DATABASE nutribot_a_medias RENAME TO nutribot_nueva;'
  for base in nutribot nutribot_nueva; do      # para comparar; en un VPS nuevo, nutribot está vacía y da error
    echo "$base:"
    db psql -U nutri -d "$base" -c 'SELECT (SELECT count(*) FROM "Tenant") consultorios, (SELECT count(*) FROM "Patient")
      pacientes, (SELECT count(*) FROM "Appointment") turnos, (SELECT count(*) FROM "Food") alimentos' || true
  done
  echo '==> Lista nutribot_nueva. Todavía no cambió nada.' )
```

Si al final no se va a usar, borrarla: `docker compose exec -T db dropdb -U nutri nutribot_nueva`.

**Después, ponerla en uso.** Frena la web y el bot unos segundos; si no se puede cambiar, vuelven a arrancar con la base
de antes:

```bash
ENTRA=nutribot_nueva SALE=nutribot_antes
( set -Eeuo pipefail; trap 'echo "==> CORTADO: la base en uso no cambió."' ERR
  cd /opt/nutribot/deploy
  db() { docker compose exec -T db "$@"; }
  [ "$(db psql -U nutri -d "$ENTRA" -Atc 'SELECT count(*) > 0 FROM "Tenant"')" = t ]      # existe y tiene consultorios
  trap 'docker compose start web bot' EXIT
  docker compose stop web bot
  db psql -U nutri -d postgres -c "ALTER DATABASE nutribot RENAME TO $SALE; ALTER DATABASE $ENTRA RENAME TO nutribot;"
  trap - ERR
  echo "==> En uso la base que era $ENTRA. La de antes quedó como $SALE."
  docker compose up -d )
```

Los dos cambios de nombre van juntos: se hacen los dos o ninguno. Para deshacerlo, el mismo bloque con
`ENTRA=nutribot_antes SALE=nutribot_nueva`. Al arrancar, el bot manda lo que estaba en la cola a la hora del dump: puede
repetir algún mensaje.

**Al final, borrar la base de antes**, cuando en el panel esté todo lo que tiene que estar. No borra nada si la web y el bot
no están usando la nueva, o sin la confirmación:

```bash
( set -Eeuo pipefail; trap 'echo "==> No se borró nada: falta verificar la base nueva."' ERR
  cd /opt/nutribot/deploy
  db() { docker compose exec -T db "$@" < /dev/null; }
  [ "$(docker compose ps --status running --services | grep -cxE 'web|bot')" = 2 ]
  [ "$(db psql -U nutri -d nutribot -Atc 'SELECT count(*) > 0 FROM "Tenant"')" = t ]
  [ "$(db psql -U nutri -d nutribot -Atc "SELECT count(*) > 0 FROM pg_stat_activity WHERE datname = 'nutribot' AND client_addr IS NOT NULL")" = t ]
  read -rp 'Si en el panel está todo lo que tiene que estar, escribir borrar: ' ok
  [ "$ok" = borrar ]
  db dropdb -U nutri nutribot_antes
  rm -rf /root/restaurar      # lo bajado en un VPS nuevo: la base y los secretos sin cifrar
  echo '==> Borrada nutribot_antes.' )
```

### Ensayo

Una vez antes de cargar datos reales y después cada dos o tres meses. Primero, que la contraseña **copiada del gestor**
(no del archivo) sea la que se usa: es la que va a hacer falta si se pierde el VPS.

```bash
read -rsp 'RESTIC_PASSWORD: ' p; grep -qxF "RESTIC_PASSWORD=$p" /etc/nutribot/backup.conf && echo coincide || echo 'NO COINCIDE'; unset p
```

Después, restaurar el último respaldo en una base aparte del mismo VPS, sin tocar la de producción. Limpia lo que creó
aunque falle:

```bash
( set -Eeuo pipefail; trap 'echo "==> Ensayo CORTADO: ver el error de arriba."' ERR
  cd /opt/nutribot/deploy
  db() { docker compose exec -T db "$@"; }
  trap 'rm -rf /root/ensayo; db dropdb -U nutri --if-exists nutribot_ensayo' EXIT
  ./backup.sh restic restore latest --tag nutribot --target /root/ensayo
  cmp /root/ensayo/deploy.env .env && echo '.env: igual' || echo '.env: cambió después del respaldo'
  db dropdb -U nutri --if-exists nutribot_ensayo
  db createdb -U nutri nutribot_ensayo
  db pg_restore -U nutri -d nutribot_ensayo --single-transaction < /root/ensayo/nutribot.dump
  for base in nutribot nutribot_ensayo; do
    echo "$base:"
    db psql -U nutri -d "$base" -c 'SELECT (SELECT count(*) FROM "Tenant") consultorios, (SELECT count(*) FROM "Patient")
      pacientes, (SELECT count(*) FROM "Appointment") turnos, (SELECT count(*) FROM "Food") alimentos'
  done
  echo '==> Ensayo OK. Si los números no son iguales, la diferencia es lo cargado después del respaldo.' )
```

`bash deploy/test-backup.sh` prueba `backup.sh` y pega los bloques de los pasos 2, 4 y 7 y los de esta sección en
contenedores descartables: también sin poner el archivo, con un dump cortado y dos veces. Salen de este archivo, no hay
copias. Reemplaza lo que no entra ahí: las imágenes de la web y del bot (y con ellas Prisma), el editor y el bucket.
Pasó el 2026-12-24. **Sin ensayar:** un bucket real, healthchecks.io, el cron en el VPS y los demás pasos.

`bash deploy/test-deploy-cleanup.sh` prueba la limpieza final de `deploy.sh` con un `docker` de mentira: que recorte la
caché de build a 5 GB y que, si falla, el deploy igual termine bien.

`bash deploy/test-deploy-landing.sh` comprueba que la página pública no pueda voltear la app: que en `compose.yml` arranque
después de todo lo demás y que el chequeo de `deploy.sh` tenga tope de tiempo. Necesita Docker Compose y node.

## Acceso al panel por membresía (HU-025)

Desde 025a-2 el panel no usa una lista de emails: entra quien tiene una membresía vigente (se lee en
cada request). Procedimiento completo de la migración (fases 0 a 4, y la 5 de soporte con 025d) en
[`Refactorizaciones/autenticacion-permisos-tenant.md`, sección 6.4](../Refactorizaciones/autenticacion-permisos-tenant.md#64-procedimiento-de-producción-daiana-owner-joel-solo-soporte).
Resumen de lo que se corre en el VPS:

```bash
cd /opt/nutribot/deploy
ta() { docker compose run --rm migrate npx --no-install tsx packages/db/scripts/tenant-access.ts "$@"; }
ta pending                                                   # identidades pendientes (sub enmascarado)
ta grant --email <email> --tenant legacy-tenant --role OWNER # dry-run; repetir con --apply
ta members --tenant legacy-tenant                            # verificar
ta forget-pending --email <cuenta de prueba> --apply         # borrar una identidad pendiente sin membresía
```

- **Orden:** deploy de 025a-1 → Daiana vuelve a entrar (queda pendiente) → `grant` OWNER → recién
  después el deploy de 025a-2. Si se publica 025a-2 sin la membresía cargada, nadie entra al panel.
- **Rollback:** `deploy.sh <sha de 025a-1>` (vuelve a entrar por la lista). Por eso la línea
  `ALLOWED_EMAILS` se deja en `deploy/.env` hasta que 025b-1 esté en producción y estable.

### Fase 5: acceso de soporte de Arzium (HU-033 / 025d)

Un operador de Arzium entra al panel de **un** consultorio solo con un permiso temporal (`SupportGrant`), creado
por script con motivo obligatorio, modo `read-only` (default) o `read-write`, y vencimiento de 1 a 168 horas
(24 por defecto). Mientras está vigente ve una franja fija "modo soporte"; cada request queda en la auditoría
append-only (ids, método, pathname sin query y resultado; nunca contenido). Nunca WhatsApp, firma, Mercado
Pago, Google Calendar ni Equipo. La responsable ve el permiso en Ajustes → Equipo. Detalle en
[`Refactorizaciones/autenticacion-permisos-tenant.md`, sección 16.7](../Refactorizaciones/autenticacion-permisos-tenant.md#167-cómo-se-crea-y-revoca-un-permiso-packagesdbscriptstenant-accessts).

```bash
cd /opt/nutribot/deploy
ta() { docker compose run --rm migrate npx --no-install tsx packages/db/scripts/tenant-access.ts "$@"; }
# 1. El operador entra con Google a https://numa.arzium.com.ar para que exista su User (sale en `ta pending`).
# 2. Darlo de alta como operador (no puede tener membresía en ningún consultorio):
ta operator-grant --email <operador>                         # dry-run; repetir con --apply
# 3. Permiso sobre un consultorio (un solo permiso vigente por operador):
ta support-grant --email <operador> --tenant legacy-tenant --mode read-only --reason "<motivo, sin datos de pacientes>"
ta support-grant --email <operador> --tenant legacy-tenant --mode read-only --reason "<motivo>" --hours 4 --apply
# 4. Verificar: el operador recarga y ve la franja; la auditoría lista sus requests.
ta support-list --tenant legacy-tenant
ta audit --tenant legacy-tenant --since 1h
# 5. Al terminar, revocar (o dejar que venza):
ta support-revoke --grant <id> --apply
# Quitar el rol de operador (revoca también sus permisos vigentes):
ta operator-revoke --email <operador> --apply
```

- Un permiso no se edita ni se borra (trigger en la base): para cambiar modo o vencimiento, revocarlo y crear otro.
- Si la base no puede registrar la auditoría, el request de soporte se corta con 503 (no afecta a la responsable).
- Un consultorio nuevo solo admite soporte con el alta completa y la suscripción operativa.

## Mercado Pago de señas por consultorio (HU-028a)

La migración `mercadopago_account_per_tenant` pasa `MercadoPagoAccount` a una fila por consultorio
(id generado, `tenantId` obligatorio, `userId` único) y ata el state del OAuth a la persona y al consultorio.
La fila de `legacy-tenant` conserva `id = 1` y sus tokens cifrados: no hay que reconectar.

- **Antes de mergear a `main`**, en producción (solo lectura):
  `SELECT id, "tenantId", "userId" IS NOT NULL AS connected, "liveMode" FROM "MercadoPagoAccount";`
  (esperado: `1 | legacy-tenant | t | t`) y `SELECT count(*) FROM "MercadoPagoAccount" WHERE "tenantId" IS NULL;` = 0.
  Si hay una fila sin `tenantId`, la migración aborta a propósito: resolverla a mano antes.
- **Durante el deploy** (entre `migrate` y `up -d`) el binario viejo sigue cobrando, conciliando y
  renovando; lo único que falla es *iniciar* una conexión de Mercado Pago. No conectar MP durante el
  deploy; un state en vuelo se pierde y hay que reintentar.
- **Después:** Ajustes → Mercado Pago de `legacy-tenant` sigue "Conectada" con la misma cuenta; la
  consulta de arriba da lo mismo; en los logs del bot la conciliación corre con `tenantId: "legacy-tenant"`
  y no aparecen `unknown_account` para pagos de la cuenta conectada.
- **Webhook:** la cuenta sale del `user_id` del cuerpo de la notificación. Si Mercado Pago mandara
  notificaciones sin `user_id`, se ignoran (`unknown_account`) y la conciliación del bot confirma la
  seña en ≤ 1 min: no se pierde ningún pago, solo se demora. Verificarlo con el primer pago real.
- **`ARZIUM_MERCADOPAGO_USER_ID`:** dejarla **vacía** en 028a. Si se setea con el `user_id` de la cuenta
  conectada hoy en `legacy-tenant`, no la desconecta, pero le impide reconectarla (decisión de HU-029).
- **Rollback:** código y base juntos, con el `pg_dump` del deploy. Volver solo el código con la base
  migrada deja andando cobro y conciliación de `legacy-tenant`, pero rompe "Conectar".
- Sin variables nuevas obligatorias.

## Google Calendar por consultorio (HU-028b)

La migración `google_calendar_account` crea `GoogleCalendarAccount` y `GoogleCalendarOAuthState`. El token del
login viejo (`Professional.googleRefreshToken`) se trasladó, cifrado, a `GoogleCalendarAccount` en el deploy de
028b (Daiana no reconectó). Desde 028b-2 el traslado ya no existe: `migrate` es solo `prisma migrate deploy`.

**Antes de mergear a `main` (028b, ya hecho):**
2. Generar la clave y cargarla en `deploy/.env`: `INTEGRATION_TOKEN_KEY=$(openssl rand -base64 32)`.
   **Sin esta clave el deploy corta en `migrate`** (a propósito) y siguen los contenedores viejos.
   Guardarla en el gestor de secretos: si se pierde, cada consultorio reconecta.
3. Google Cloud Console → Credenciales → cliente OAuth de Numa → agregar la redirect URI
   `https://numa.arzium.com.ar/api/google-calendar/oauth/callback` (y la de `localhost:3000` para desarrollo).
   La pantalla de consentimiento sigue declarando `calendar.events` (ahora lo pide Ajustes). Para la
   verificación en curso (D15), el video tiene que mostrar el flujo nuevo: login sin calendario → Ajustes →
   Conectar Google Calendar → consentimiento con `calendar.events` → turno confirmado que aparece en el calendario.

**Después del deploy** (Daiana no reconecta):
- Ajustes → Google Calendar de `legacy-tenant`: "Conectado", misma opción de calendario; con OWNER se ven
  Reconectar/Desconectar.
- Logs del bot: `Sync Google Calendar` con `tenantId: "legacy-tenant"` tras confirmar o mover un turno, y el
  evento aparece en el mismo calendario.
- Login: Google ya no pide permiso de calendario (probar con una sesión nueva).

**Rollback:** volver a 028a con `deploy.sh <sha>`: la base expandida es compatible; el código viejo lee
`Professional.googleRefreshToken`, que sigue ahí salvo que Daiana haya conectado o desconectado con el flujo
nuevo (entonces vuelve a quedar el login como "Conectar", como antes de 028b). Rollback de la base (a mano, con
el `pg_dump` del deploy): `DROP TABLE "GoogleCalendarOAuthState"; DROP TABLE "GoogleCalendarAccount";`.

### Contracción (HU-028b-2)

La migración `google_calendar_contraction` **borra** `Professional.googleRefreshToken/googleCalendarId/googleSyncError`
y `MercadoPagoOAuthState.sessionEmail`. Antes de borrar, un guard corta la migración (`HU-028b-2: hay tokens de
Google Calendar sin trasladar`) si algún `Professional` conserva token sin su fila en `GoogleCalendarAccount`.
Pasos de producción:
1. Solo lectura: `SELECT "tenantId", "refreshTokenEnc" IS NOT NULL, "syncError" IS NULL FROM "GoogleCalendarAccount";`
   (esperado `legacy-tenant | t | t`).
2. `deploy.sh` (hace `pg_dump` antes de migrar). Si el guard corta, no se borró nada: revisar, no reconectar a ciegas.
3. Después del deploy, borrar `GOOGLE_CALENDAR_OWNER_EMAIL` de `deploy/.env` del VPS (ya no lo lee nada).
4. Ventana entre `migrate` y `up -d`: el binario de 028b todavía tiene las columnas en su cliente Prisma; las
   lecturas de `Professional` llevan `select` explícito, así que no fallan.
5. Rollback: restaurar el `pg_dump` del deploy (las columnas borradas no vuelven solas).

## IA por consultorio (HU-028c)

La migración `ai_usage_per_tenant` agrega `BotAiQuestion.tenantId` (backfill desde el paciente, `NOT NULL`, FK
compuesta con `Patient(id, tenantId)`) y crea `TenantAiSettings` (topes del bot por consultorio, vacía) y
`PanelAiUsage` (consumo de la IA del panel). No borra ni cambia filas salvo el backfill. Orden real
(`deploy.sh`): `pg_dump` → `build web bot` → `docker compose run --rm migrate` (**con web y bot viejos
corriendo**) → `up -d`.

**Antes de mergear a `main`**, en producción y solo lectura:
- `SELECT count(*) FROM "BotAiQuestion" q JOIN "Patient" p ON p.id = q."patientId" WHERE p."tenantId" IS NULL;` → 0
  (si no, el `migrate` corta a propósito y siguen los contenedores viejos. Prisma muestra
  `current transaction is aborted`; el motivo `HU-028c: …` queda en el log de Postgres:
  `docker compose logs db --since 10m | grep HU-028c`).
- `SELECT p."tenantId", count(*) FROM "BotAiQuestion" q JOIN "Patient" p ON p.id = q."patientId" GROUP BY 1;` →
  solo `legacy-tenant` (anotar el número).
- `grep -E '^BOT_AI_DAILY_(PER_PATIENT|GLOBAL)=' deploy/.env` → anotar los valores: siguen siendo los topes de
  Daiana (no hace falta crear fila en `TenantAiSettings`).

**Ventana entre `migrate` y `up -d` (segundos):** el bot viejo inserta `BotAiQuestion` sin `tenantId` → el insert
falla (`NOT NULL`) y esa pregunta responde `AI_ERROR` (el paciente puede repetirla). Conteos, panel y el resto del
bot no se afectan. Deployar fuera del horario de consultas.

**Después del deploy:**
- `SELECT "tenantId", count(*) FROM "BotAiQuestion" GROUP BY 1;` = el número anotado, todo `legacy-tenant`.
- Una pregunta por WhatsApp (opción 5) responde igual que antes y su fila tiene `tenantId = 'legacy-tenant'`.
- Usar el asistente y `SELECT feature, outcome, "inputTokens" > 0 FROM "PanelAiUsage" ORDER BY "usedAt" DESC LIMIT 3;`
  → `ASSISTANT | OK | t`, `tenantId = 'legacy-tenant'`.
- `docker compose run --rm migrate npx --no-install tsx packages/db/scripts/ai-limits.ts show --tenant legacy-tenant`
  → nulls (= defaults del `.env`).

**Topes por consultorio (D10a):** `ai-limits` (dry-run por defecto, `--apply` escribe):
`docker compose run --rm migrate npx --no-install tsx packages/db/scripts/ai-limits.ts set --tenant <id> --per-tenant <n|default> [--per-patient <n|default>] --apply`.
`BOT_AI_DAILY_GLOBAL` pasa a ser el default del tope diario **por consultorio** (con un solo consultorio, mismo
efecto). Sin variables nuevas.

**Rollback:** código y base juntos con el `pg_dump` del deploy. Volver **solo el código** con la base migrada
rompe el registro de preguntas del bot viejo (`NOT NULL`): si hiciera falta, a mano
`ALTER TABLE "BotAiQuestion" ALTER COLUMN "tenantId" DROP NOT NULL;` (las tablas nuevas no molestan al código viejo).
Si el `migrate` cortó por el fail closed, Prisma deja la migración marcada como fallida: después de resolver los
datos, `prisma migrate resolve --rolled-back <carpeta>` antes de volver a deployar.
En producción, desde `/opt/nutribot/deploy`:
`docker compose run --rm migrate npx --no-install prisma migrate resolve --rolled-back 20261127190208_ai_usage_per_tenant --schema packages/db/prisma/schema.prisma`.

## Suscripción de Arzium con Mercado Pago (HU-029b)

La migración `tenant_subscriptions` es **aditiva**: crea `SubscriptionPlan`, `SubscriptionPlanOffer`,
`TenantSubscription` y `SubscriptionEvent` (seis enums nuevos, índices parciales y CHECK) y siembra el plan
mensual por defecto ($60.000 ARS, 7 días de prueba) en `LIVE` y `SANDBOX`. No toca tablas existentes: el
binario viejo sigue andando en la ventana `migrate` → `up -d`.

- **Variables:** agregar `ARZIUM_SUBSCRIPTIONS_ENABLED=false` (explícito) al `.env` de producción. El resto
  (`ARZIUM_MERCADOPAGO_MODE`, `ARZIUM_MERCADOPAGO_ACCESS_TOKEN`, `ARZIUM_MERCADOPAGO_WEBHOOK_SECRET`,
  `ARZIUM_SUBSCRIPTIONS_BACK_URL`) puede quedar vacío: con `ENABLED` distinto de `"true"` la pantalla muestra
  "todavía no está disponible" y el webhook nuevo responde 503 (sin secreto) o 200 ignorado.
- **`ARZIUM_MERCADOPAGO_USER_ID`:** **no** setearla en producción hasta que `legacy-tenant` esté conectado a la
  cuenta de MP de **Daiana** para señas (D2). Chequeo de solo lectura antes de setearla:
  `SELECT "tenantId", "userId" FROM "MercadoPagoAccount";` ≠ el `user_id` de Arzium. Con ella seteada, el
  webhook de señas ignora las notificaciones de esa cuenta.
- **HU-026 (onboarding):** al desplegar 029b el gate de onboarding deja de ser el stub `"pending"`. Con el
  cobro apagado (`not_required`), las titulares que estaban en "Suscripción pendiente" pasan a operativas
  (decisión del anexo de la SDD). **Avisar a Leo antes del deploy.**
- **Aplicación de MP de Arzium (D3a), cuando se habilite:** URL de notificaciones
  `https://numa.arzium.com.ar/api/webhooks/mercadopago-suscripciones`, tópicos de suscripciones y pagos
  (`subscription_preapproval`, `subscription_authorized_payment`, `payment`). Caddy sin cambios.
- **Dato personal nuevo:** `TenantSubscription.checkoutPayerEmail` (email de la cuenta de MP de la titular) solo
  vive mientras el checkout está sin autorizar; el CHECK `TenantSubscription_payer_email_transient` impide que
  quede en una suscripción autorizada o cancelada.
- **Después del deploy (solo lectura):**
  `SELECT code, mode, amount, "trialLength", "trialUnit", "isDefault" FROM "SubscriptionPlan";` → 2 filas
  (`mensual`, 60000.00, 7, DAYS, true) y
  `SELECT conname FROM pg_constraint WHERE conname LIKE 'TenantSubscription_payer_email%';` → 2 filas.
- **Habilitar cobros reales** (`ENABLED=true`, `MODE=live`) es de **HU-031**, con aprobación explícita.
- **Rollback:** código y base juntos con el `pg_dump` del deploy. Volver solo el código deja tablas nuevas sin
  uso (inocuo). A mano, solo con el dump: `DROP TABLE` de `SubscriptionEvent`, `TenantSubscription`,
  `SubscriptionPlanOffer`, `SubscriptionPlan` (en ese orden) y `DROP TYPE` de los seis enums.

### Cobros y período pagado (HU-029c)

La migración `subscription_charges` es **aditiva**: un enum (`SubscriptionChargeStatus`), la tabla
`SubscriptionCharge` (con tres CHECK de período) y una columna nullable `TenantSubscription.paidUntil` (sin
backfill: hasta ahora no había cobros, `NULL` es el valor correcto). Sin variables nuevas. Con
`ARZIUM_SUBSCRIPTIONS_ENABLED` apagado no corre nada nuevo; el binario viejo sigue andando en la ventana
`migrate` → `up -d`. El bot suma un cron diario a las 05:20 (`reconcileSubscriptionRefunds`: devoluciones y
contracargos de los últimos 180 días).

- **Cuando HU-031 habilite `live`:** mirar en los logs del bot `Conciliación de suscripciones` y, con el primer
  cobro real, que `paidUntil` avance una sola vez (solo lectura):
  `SELECT status, "paidUntil" FROM "TenantSubscription" WHERE id = '<id>';` y
  `SELECT status, "periodStart", "periodEnd" FROM "SubscriptionCharge" WHERE "subscriptionId" = '<id>' ORDER BY "createdAt";`.
- **Logs a vigilar:** `[subscriptions] unknown_charge_status` (un estado de cobro que el mapeo no conoce: los
  reintentos de MP no se pudieron verificar en sandbox, S11).
- **Rollback:** código y base juntos con el `pg_dump` del deploy. Volver solo el código deja la tabla y la
  columna sin uso (inocuo).

**Planes y ofertas (sin consola de Arzium):** script `subscription-plans` (lo corre Arzium, nunca un agente):
`docker compose run --rm migrate npx --no-install tsx packages/db/scripts/subscription-plans.ts <comando>`.
Comandos: `list [--mode live|sandbox]`, `create --mode <m> --code <c> --name <n> --amount <a> --frequency <f>
--unit days|months [--trial <n> --trial-unit days|months] [--private] [--default]`, `set-default`, `deactivate`,
`offer --tenant <id> --mode <m> --code <c> [--allow-trial] [--expires YYYY-MM-DD]`, `revoke-offer`. Los planes no
se editan (cambiar el precio = plan nuevo con otro `code` + `deactivate` del viejo). Importe entre $15 y
$2.000.000; `--cycles` (packs) da `cycles_not_supported` hasta que una corrida en sandbox confirme G4.
En desarrollo: `npm run subscription-plans --workspace packages/db -- <comando>`.

### Licencia y avisos al titular (HU-030)

Aplicar `tenant_renewal_rejection` y `tenant_license_notices` con el paso habitual de migración, después del respaldo. Son aditivas y no reconstruyen fechas históricas de rechazo. El panel funciona sin Resend; sin configuración de email, el bot no intenta enviarlos.

Para habilitar el email, configurá en el VPS `ARZIUM_RESEND_API_KEY` (clave con permiso de envío), `ARZIUM_LICENSE_NOTICE_FROM` (dirección en un dominio verificado de Resend) y `AUTH_URL` (origen HTTPS público del panel). No guardes la clave en el repositorio. El bot necesita poder llegar a `api.resend.com` por HTTPS. El enlace lleva a `/ajustes/suscripcion`.

El bot revisa avisos cada dos minutos sin depender de WhatsApp. Envía solo avisos todavía vigentes al titular actual; si se saltó un umbral, no acumula una ráfaga de emails viejos. La base deduplica cada aviso por consultorio, modo de facturación, titular, tipo y fecha efectiva. Los reintentos confirmados no exceden las 24 horas de idempotencia de Resend. Si un envío termina con un resultado desconocido y el proceso no lo registra, se prioriza no duplicarlo. La aceptación de Resend no confirma la entrega al buzón.

## Útiles

En el servidor. El segundo comando sigue los logs de la web, el bot y Caddy juntos (`Ctrl+C` para salir); para ver uno
solo, dejar solo su nombre. Cada contenedor guarda hasta 5 archivos de log de 10 MB (`logging` en `compose.yml`); lo
más viejo se descarta.

```bash
cd /opt/nutribot/deploy && docker compose ps
docker compose logs -f web bot caddy
```

## Página pública (landing)

`landing/` es un sitio estático (ver [`landing/README.md`](../landing/README.md)). En producción es el servicio `landing`
del compose: su imagen lo construye y lo sirve con un Caddy propio, sin puertos publicados. El Caddy de siempre lo
publica en https://numa.arzium.online con su propio certificado. `deploy.sh` lo construye y lo revisa con el resto, así
que un build de la página que falla corta el deploy entero (la app que está andando no se toca). La app no depende de
él: con la página caída, sin DNS o sin certificado, el panel sigue igual.

**DNS:** registro A de `numa.arzium.online` a la IP del servidor. Mientras no exista, Caddy no saca ese certificado y
reintenta solo, cada vez más espaciado; para que no espere, `docker compose restart caddy` (corta unos segundos también
el panel).

**Cambiar el dominio:** primero el registro A nuevo. Después `LANDING_DOMAIN=<dominio>` en `deploy/.env` (sin `https://`,
y distinto de `DOMAIN`) y, en el servidor, reconstruir (el dominio queda dentro de las páginas), validar y recrear:

```bash
cd /opt/nutribot/deploy &&
  docker compose build landing &&
  docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile &&
  docker compose up -d
```

**Cambiar el precio** o un texto: en el repo (`landing/src/config/site.ts`), por PR; sale con el deploy siguiente. El
número de la página es independiente del que cobra la app (`SubscriptionPlan`): cambiar los dos.

**Un cambio en `deploy/Caddyfile`** no lo toma solo un `up -d`: `docker compose up -d --force-recreate caddy`.

**Bajar la página sin tocar la app:** en el servidor, agregar a `deploy/compose.override.yml` (no versionado; si ya
existe, sumar solo las dos líneas bajo su `services:`) y borrar el contenedor:

```yaml
services:
  landing: { profiles: [apagado] }
```

```bash
cd /opt/nutribot/deploy && docker compose rm -sf landing
```

Con el perfil, los deploys la siguen construyendo pero no la levantan ni la revisan. Su dominio responde 502. Para
volver, sacar esas líneas y `docker compose up -d`.

**Si la página no arranca**, el deploy queda en rojo en Actions y **la app sigue andando**: en `compose.yml`, `landing`
arranca recién después de `web`, `bot` y `caddy`. El final de la salida dice qué pasó:

| Lo último que se ve | Qué pasó |
|---|---|
| `Error response from daemon: …`, después de `==> Contenedores` | El contenedor no pudo arrancar. |
| `El servicio landing no está corriendo.` y su log | Arranca y se cae. |
| `La página pública no responde.` y su log | Está andando pero no contesta (el chequeo espera 5 segundos). |
| Un error de build que nombra a `landing` | No se pudo construir. La app queda como estaba. |

En el servidor, confirmar que el panel responde y mirar la página:

```bash
cd /opt/nutribot/deploy
curl -fsS -o /dev/null -w '%{http_code}\n' https://numa.arzium.com.ar/login      # 200
docker compose ps -a
docker compose logs --tail 50 landing
```

El arreglo va por PR. Mientras tanto, para que los deploys de la app vuelvan a salir en verde, bajar la página como
arriba. Eso no sirve si lo que falla es el build (con el perfil se sigue construyendo): ahí hay que arreglarlo o
revertirlo en el repo. Un deploy que falla no hace la limpieza de imágenes y caché; la hace el siguiente que salga bien.

El primer deploy que trae la página corre todavía el `deploy.sh` anterior, que no le pregunta si responde: después de
ese, comprobarlo a mano.

```bash
cd /opt/nutribot/deploy && docker compose exec -T landing wget -T 5 -q -O /dev/null http://127.0.0.1/ && echo ok
```

## VPS compartido con Factum

**Solo aplica al VPS original.** En un VPS nuevo dedicado a Numa no hace falta el `compose.override.yml`: el `caddy`
de este compose atiende 80/443. En el VPS original la página pública no tendría quién la publique: su `caddy` está
apagado.

Desde el 2026-11-16 el VPS original también corría Factum (`/srv/factum`), y los puertos 80/443 los atendía el
Caddy de Factum para los dos sitios. En ese VPS había un `deploy/compose.override.yml` **no versionado**
que apagaba el `caddy` de acá (profile `sin-uso`) y sumaba `web` a la red `factum_web` con el alias
`numa-web`. El sitio de nutribot estaba en `/srv/factum/repo/deploy/cloud/caddy-sitios/numa.caddy`
(también no versionado): para cambiar el dominio se edita ese archivo y `DOMAIN` en `.env`, y se
recrea el Caddy de Factum (`/srv/factum/repo/deploy/cloud/scripts/compose.sh up -d --force-recreate caddy`,
como `deploy`). Sin cortar Factum alcanza con recargarlo en caliente:
`docker exec factum-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`
(antes, `caddy validate` con los mismos argumentos). Después de cambiar `DOMAIN`, `docker compose up -d`
acá y actualizar las URLs en Google OAuth y en la aplicación Numa de Mercado Pago.

## Sesión de WhatsApp

El QR de WhatsApp se escanea desde el panel (`/ajustes/whatsapp`). La sesión vive en el volumen
`whatsapp-auth`: ningún otro proceso puede correr el bot con el mismo número.
Si WhatsApp cierra la sesión (logout), el bot vacía el volumen solo y genera un QR nuevo: alcanza
con volver a escanear desde el panel. Para restaurar una sesión respaldada, parar el bot antes.
