// 025d (C2): en modo soporte la sección de firma muestra un texto en lugar de la imagen y no deja cambiarla.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./signature-actions", () => ({ uploadSignatureAction: vi.fn(), removeSignatureAction: vi.fn() }));
vi.mock("@/components/confirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/lib/notify", () => ({ useActionToast: () => {} }));

import { SignatureForm } from "./signature-form";

const lines = { nameLine: "Lic. Daiana Ponce", licenseLine: "MP 123" };

describe("SignatureForm", () => {
  it("hiddenInSupport → texto de soporte, sin <img> a /api/professional/signature ni controles", () => {
    const html = renderToStaticMarkup(<SignatureForm hasSignature version={1} lines={lines} hiddenInSupport />);
    expect(html).toContain("La firma no se muestra en modo soporte.");
    expect(html).not.toContain("/api/professional/signature");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<input");
  });

  it("miembro con firma → vista previa desde /api/professional/signature", () => {
    const html = renderToStaticMarkup(<SignatureForm hasSignature version={7} lines={lines} />);
    expect(html).toContain("/api/professional/signature?v=7");
    expect(html).not.toContain("La firma no se muestra en modo soporte.");
  });
});
