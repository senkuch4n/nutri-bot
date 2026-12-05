CREATE TABLE "AgendaAbsence" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "agendaId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,

    CONSTRAINT "AgendaAbsence_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AgendaAbsence_valid_range_check" CHECK ("startsOn" <= "endsOn")
);

CREATE INDEX "AgendaAbsence_tenantId_agendaId_startsOn_idx" ON "AgendaAbsence"("tenantId", "agendaId", "startsOn");

ALTER TABLE "AgendaAbsence" ADD CONSTRAINT "AgendaAbsence_agendaId_tenantId_fkey"
    FOREIGN KEY ("agendaId", "tenantId") REFERENCES "Agenda"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT;
