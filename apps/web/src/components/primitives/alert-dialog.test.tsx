import { Children, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AlertDialog, AlertDialogContent } from "./alert-dialog";

// Sin DOM: un Portal que, como el de Radix, envuelve cada hijo por separado, y las piezas como marcas simples.
vi.mock("@radix-ui/react-alert-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@radix-ui/react-alert-dialog")>()),
  Portal: ({ children }: { children: ReactNode }) => Children.map(children, (child) => <section>{child}</section>),
  Overlay: () => <i data-overlay="" />,
  Content: ({ children }: { children: ReactNode }) => children,
}));

it("el Overlay y el contenido van en el mismo portal: al reabrir durante la salida, el Overlay vuelve debajo del contenido", () => {
  const html = renderToStaticMarkup(
    <AlertDialog open>
      <AlertDialogContent>
        <button>Cancelar</button>
      </AlertDialogContent>
    </AlertDialog>,
  );
  expect(html.match(/<section>/g)).toHaveLength(1);
  expect(html).toMatch(/data-overlay=.*<button>Cancelar/);
});
