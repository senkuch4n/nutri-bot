import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PatientDirectoryRow } from "@nutri-bot/core";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("./warm-patient-record", () => ({ warmPatientRecordWhenIdle: () => undefined }));
vi.mock("./name-contact-sheet", () => ({ NameContactSheet: () => null }));

import { PatientDirectory } from "./patient-directory";

const row = (id: string, stage: PatientDirectoryRow["stage"]) =>
  ({ id, name: `Paciente ${id}`, initials: `P${id}`, stage, statusLine: "Sin turno", phoneLabel: null }) as PatientDirectoryRow;
const NAMED = [row("a", "in_progress"), row("b", "dropped"), row("c", "dropped")];
const render = (props: Partial<Parameters<typeof PatientDirectory>[0]> = {}) =>
  renderToStaticMarkup(<PatientDirectory named={NAMED} unnamed={[]} {...props} />);

describe("PatientDirectory", () => {
  it("arranca con Total elegida y las tarjetas de etapa como filtros", () => {
    const html = render();
    const cards = [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*class="home-enter.*?<\/button>/g)];
    expect(cards.map((c) => [c[1], c[0].replace(/<[^>]+>/g, "")])).toEqual([
      ["true", "Total3"],
      ["false", "En proceso1"],
      ["false", "De baja2"],
    ]);
    expect(html.match(/brand-cloud/g)).toHaveLength(1);
  });

  it("Archivados es un link solo si hay alguna", () => {
    expect(render()).not.toContain("vista=archivadas");
    expect(render({ archivedCount: 2 })).toContain('href="/pacientes?vista=archivadas"');
  });

  it("cada tarjeta marca los elementos que viajan a la ficha", () => {
    const html = render({ named: [NAMED[0]!] });
    for (const id of ["avatar", "name", "stage"]) expect(html).toContain(`data-morph-id="${id}"`);
    expect(html).toContain('<span class="account-avatar-initials">Pa</span>');
  });

  it("muestra 15 por página; los totales y el contador siguen siendo de todos", () => {
    const named = Array.from({ length: 40 }, (_, i) => row(String(i), "dropped"));
    const html = render({ named });
    expect(html.match(/<li data-patient/g)).toHaveLength(15);
    expect(html).toContain("40 pacientes · Página 1 de 3");
    expect(html).toMatch(/aria-current="page"[^>]*aria-label="Página 1"/);
    for (const n of [2, 3]) expect(html).toContain(`aria-label="Página ${n}"`);
    expect(html).not.toContain('aria-label="Página 4"');
  });

  it("con una sola página no hay paginación", () => {
    const html = render({ named: Array.from({ length: 15 }, (_, i) => row(String(i), "dropped")) });
    expect(html.match(/<li data-patient/g)).toHaveLength(15);
    expect(html).not.toContain("aria-current");
    expect(html).not.toContain("Página");
  });
});
