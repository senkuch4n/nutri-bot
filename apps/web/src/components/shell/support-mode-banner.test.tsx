// 025d (9.3): franja del modo soporte y aviso de rechazo (?soporte=…).
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ value: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.value }));

import { SupportDeniedNotice } from "./support-denied-notice";
import { SupportModeBanner } from "./support-mode-banner";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("SupportModeBanner", () => {
  beforeEach(() => {
    params.value = new URLSearchParams();
  });

  it("solo lectura: role=status, ícono decorativo, nombre, registro y vencimiento", () => {
    const html = renderToStaticMarkup(<SupportModeBanner name="Lic. Daiana Ponce" until="01/12 09:05" mode="READ_ONLY" />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-hidden="true"');
    expect(text(html)).toBe(
      "Estás viendo el consultorio Lic. Daiana Ponce como soporte de Arzium. Cada acción queda registrada. Solo lectura · vence el 01/12 09:05",
    );
    expect(html).toContain("sticky top-0 z-40");
    expect(html).not.toContain("<button"); // no se puede cerrar
  });

  it("con permiso para editar y sin nombre", () => {
    const html = renderToStaticMarkup(<SupportModeBanner name={null} until="02/12 00:00" mode="READ_WRITE" />);
    expect(text(html)).toBe(
      "Estás viendo este consultorio como soporte de Arzium. Cada acción queda registrada. Con permiso para editar · vence el 02/12 00:00",
    );
  });
});

describe("SupportDeniedNotice", () => {
  it.each([
    ["solo-lectura", "En modo soporte de solo lectura no se pueden hacer cambios."],
    ["bloqueado", "Esta sección no está disponible en modo soporte."],
  ])("?soporte=%s → aviso", (value, message) => {
    params.value = new URLSearchParams({ soporte: value });
    expect(text(renderToStaticMarkup(<SupportDeniedNotice />))).toBe(message);
  });

  it.each(["", "otro", "<script>"])("?soporte=%j → nada", (value) => {
    params.value = new URLSearchParams(value ? { soporte: value } : {});
    expect(renderToStaticMarkup(<SupportDeniedNotice />)).toBe("");
  });
});
