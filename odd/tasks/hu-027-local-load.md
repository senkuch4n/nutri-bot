# HU-027 — Local load and recovery
Disposable local exercise; not VPS or live WhatsApp capacity evidence.

## Specs
- S1: “Levantar el bot y un PostgreSQL descartable, con dos consultorios ficticios y WhatsApp simulado.”
- S2: “Comparar una sesión contra dos con los mismos límites de CPU y RAM, midiendo consumo y demora de la cola.”
- S3: “Cortar una sesión mientras la otra sigue trabajando y después reiniciar el bot. Verificar que ambas se recuperen sin cruzar mensajes ni duplicar envíos durante la prueba.”

## Tasks
- T1 [S1–S3] Build and run a local diagnostic harness against isolated fixtures, no production code or migrations changed — delegated, verified S1–S3 in Docker after recovery; diagnostic-only work unit `9971beb` (454 authored additions including notes; separate from migration).

## Log
- L1: “vamos con eso enteonces”, approving S1–S3.
- L2: Existing focused simulation passed 76 tests but did not measure resource usage against PostgreSQL. Staged BotStatus rename remains outside this task. Docker daemon responds locally; only new isolated containers/volumes and synthetic fixtures are in scope.
- L3: Native diagnostic exit 0 with real session reconciler/outbox and disposable PostgreSQL 16, fake transport, and 16 synthetic messages sent exactly once in this run, no tenant crossover. During A outage its pending message had zero attempts while B delivered. After restarting under a new PID both opened and drained. The kill occurred after a committed delivery, not inside the ambiguous send/commit window.
- L4: Native baseline: 4 sends in 7.028 s, 366.6 ms process CPU, 268.41 MiB peak RSS, queue delays 711–5,005 ms. Two sessions: 8 sends in 7.027 s, 394.0 ms CPU, 250.31 MiB peak RSS, queue delays 674–4,951 ms. Comparable native guards, not hard CPU-rate/total RAM caps.
- L5: Hard-capped launcher could not run: image export canceled after successful Linux dependency/Prisma build, then PostgreSQL and Node image inspections errored on containerd blob I/O. Removed two stopped scratch DB clusters owned by this session; free space rose from 626 MiB to 2.3 GiB but read-only PostgreSQL image inspection still failed. No Docker repair or unrelated deletion; no test processes/containers left by worker. Shell syntax and staged whitespace checks passed. Diagnostic scripts left uncommitted; staged migration untouched.
- L6: After user-authorized disk cleanup, 20 GiB were available. Docker still failed to inspect the cached PostgreSQL image. A separate pull of `postgres:16-bookworm` failed before the test with an I/O error writing containerd `meta.db` (job-13). No alternative local VM runtime found; no Docker restart, repair, prune or changes to existing DB containers or volumes.
- L7: After the user restarted Docker, the image inspection returned its local ID and the capped diagnostic exited 0 (job-14). Docker inspect and cgroups confirmed bot 1 CPU / 768 MiB / no swap and DB 0.5 CPU / 256 MiB / no swap. One session: 4 sends, 7.039 s, 346.5 ms process CPU, 255.92 MiB peak RSS, 4.936 s max queue delay. Two sessions: 8 sends, 7.032 s, 369.382 ms process CPU, 245.21 MiB peak RSS, 4.955 s max queue delay. During A's cut B sent; after new PID both sessions recovered and A's pending send drained. 16 total synthetic sends, zero duplicates or crossover. Launcher shell syntax and staged/unstaged whitespace checks passed; no diagnostic containers left. Only a local synthetic sample, not evidence of live WhatsApp, VPS capacity or exactly-once guarantees.
