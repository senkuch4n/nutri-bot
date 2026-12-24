# HU-030 · Política central de licencia

`getTenantAccess(tenantId, at)` consulta hechos verificados para un solo consultorio y devuelve acceso completo o de solo lectura. No consulta Mercado Pago y no reemplaza el gate de autorización del alta (HU-026).

## T2 · Hechos y política

| Hecho verificado | Cómo se usa |
| --- | --- |
| `authorizedAt` | Alguna suscripción autorizada, aunque esté cancelada, incorpora al consultorio a facturación (`enrolled`). Una fila sin autorizar no lo incorpora ni lo suspende. |
| `paidUntil` | Mantiene acceso hasta ese instante (excluido), aun con cancelación o con un nuevo checkout. Una devolución total puede reducir esa cobertura; una parcial no. |
| `trialEndsAt` | Mantiene acceso durante la prueba hasta ese instante (excluido), aun con cancelación o con un nuevo checkout (HU-029, D11). |
| `firstVerifiedRejectedAt` | Guarda la primera observación del rechazo en el cobro, bajo el lock de la suscripción. No se deduce de la fecha de débito y no se sobrescribe. |
| `renewalRejectedAt` | Resume el primer rechazo posterior al último débito aprobado y a la última aprobación verificada, también en el primer cobro si sigue a una prueba o a un período pagado. Permite 48 horas exactas de gracia; los reintentos y eventos fuera de orden no reinician el reloj. |
| Fin de la cobertura | Si la suscripción estaba autorizada en ese momento, da 24 horas de margen (`CHARGE_CONFIRMATION_MARGIN_MS`, la misma constante que asigna el período) para verificar el cobro siguiente. Cancelar corta el margen y la gracia, no la cobertura. |
| `coverageRevokedAt` | Última devolución total o contracargo que quitó cobertura vigente. Elimina el margen y fecha el aviso de suspensión. No es una columna: se calcula de los cobros. |

Las dos columnas nuevas son opcionales y no se rellenan con fechas históricas estimadas. Si el consultorio no está incorporado a facturación, la ausencia de suscripción no lo suspende. Una falla de lectura de la base no equivale a ausencia de suscripción.

## Verificar T2

- `npm test -- packages/db/domain/subscriptions.test.ts packages/core/src/tenant-license.test.ts`
- `bash packages/db/scripts/test-tenant-license-integration.sh` (requiere Docker local y `postgres:16-alpine`; crea y descarta su propia base, sin acceder a la base de desarrollo).

T3–T5 conectan esta política con panel, portal, API, bot y avisos. T2 no activa esos bloqueos por sí solo.
