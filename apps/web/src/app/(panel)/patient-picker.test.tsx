import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { AppointmentPatientOption } from "./actions";
import { PatientIdentity, PatientPicker, PatientSearch } from "./patient-picker";

function option(id: string, name: string, phone: string, extra: Partial<AppointmentPatientOption> = {}): AppointmentPatientOption {
  return {
    id,
    name,
    contactKind: "phone",
    phoneLabel: `+54 9 351 000-${phone}`,
    phoneDigits: `549351000${phone}`,
    searchName: name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
    statusLine: "Sin turno",
    stage: "in_progress",
    initials: "RF",
    ageYears: null,
    ...extra,
  };
}

const rows = [
  option("a", "Rocío Fernández", "0142", { ageYears: 34 }),
  option("b", "Rocío Fernández", "0387"),
  option("c", "Rocío Medina", "0219", { ageYears: 27 }),
];

function search(query: string) {
  const html = renderToStaticMarkup(
    <PatientSearch options={rows} loadError={false} onRetry={vi.fn()} initialQuery={query} onChange={vi.fn()} />,
  );
  return html.split('role="option"').slice(1);
}

describe("PatientSearch", () => {
  it("con el nombre repetido muestra la edad y el final del teléfono, con el medio desenfocado", () => {
    const [a, b, c] = search("rocio");
    expect(a).toContain("34 años · ");
    expect(a).toMatch(/blur-\[4px\][^>]*>[^<]*000-<\/span>0142/);
    expect(b).toMatch(/blur-\[4px\][^>]*>[^<]*000-<\/span>0387/);
    expect(b).not.toContain("años");
    // Sin repetir, la edad no hace falta.
    expect(c).not.toContain("27 años");
    expect(c).toContain("blur-[4px]");
  });

  it("muestra la edad aunque la búsqueda deje una sola de las repetidas", () => {
    const found = search("0142");
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("34 años · ");
  });
});

describe("PatientPicker", () => {
  it("la paciente elegida lleva el medio del teléfono desenfocado", () => {
    const html = renderToStaticMarkup(
      <PatientPicker
        options={rows}
        loadError={false}
        onRetry={vi.fn()}
        choice={{ kind: "existing", option: rows[0]! }}
        onChange={vi.fn()}
        showErrors={false}
      />,
    );
    expect(html).toContain("34 años · ");
    expect(html).toMatch(/blur-\[4px\][^>]*>[^<]*000-<\/span>0142/);
  });
});

describe("PatientIdentity", () => {
  it("sin teléfono visible lo dice", () => {
    expect(renderToStaticMarkup(<PatientIdentity option={{ ageYears: 1, phoneLabel: null }} />)).toMatch(/^1 año · \S/);
  });
});
