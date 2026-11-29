// 025d (C4): Ajustes → Equipo muestra los permisos de soporte vigentes, sin acciones.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/confirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/lib/notify", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));
vi.mock("./team-actions", () => ({ removeTeamMemberAction: vi.fn() }));

import { TeamSection, type TeamMemberView } from "./team-section";

const members: TeamMemberView[] = [
  { userId: "u-1", email: "owner@example.test", role: "OWNER", sinceLabel: "01/11/2026", isSelf: true },
];

describe("TeamSection · soporte de Arzium", () => {
  it("con permisos vigentes → grupo propio con una fila por permiso y el pie, sin botones extra", () => {
    const html = renderToStaticMarkup(
      <TeamSection members={members} supportGrants={[{ label: "Acceso de solo lectura hasta el 01/12 09:05" }]} />,
    );
    expect(html).toContain("Soporte de Arzium");
    expect(html).toContain("Acceso de solo lectura hasta el 01/12 09:05");
    expect(html).toContain("Arzium puede entrar a tu consultorio solo con un permiso temporal. Cada acción queda registrada.");
    // La única fila con acciones es la de miembros (la propia no tiene botón): ningún <button> en todo el bloque.
    expect(html).not.toContain("<button");
    expect(html).not.toMatch(/arzium\.test|op@|motivo/i);
  });

  it("sin permisos → no aparece el grupo", () => {
    const html = renderToStaticMarkup(<TeamSection members={members} />);
    expect(html).not.toContain("Soporte de Arzium");
    expect(html).toContain("owner@example.test");
  });
});
