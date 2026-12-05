-- HU-028b-2: el token de Google Calendar ya vive cifrado en GoogleCalendarAccount (traslado de 028b).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Professional" p
    WHERE p."googleRefreshToken" IS NOT NULL
      AND (p."tenantId" IS NULL
           OR NOT EXISTS (SELECT 1 FROM "GoogleCalendarAccount" g WHERE g."tenantId" = p."tenantId"))
  ) THEN
    RAISE EXCEPTION 'HU-028b-2: hay tokens de Google Calendar sin trasladar; correr el traslado antes';
  END IF;
END $$;

-- AlterTable
ALTER TABLE "Professional" DROP COLUMN "googleRefreshToken",
  DROP COLUMN "googleCalendarId",
  DROP COLUMN "googleSyncError";

-- AlterTable
ALTER TABLE "MercadoPagoOAuthState" DROP COLUMN "sessionEmail";
