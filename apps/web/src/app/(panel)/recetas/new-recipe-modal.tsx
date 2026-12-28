"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { animateSingleValue, m, useMotionTemplate, useReducedMotionConfig, useTransform } from "motion/react";
import { useConfirm } from "@/components/confirm";
import { ModalScrim } from "@/components/primitives/modal-scrim";
import { useDismissDrag } from "@/components/primitives/use-dismiss-drag";
import { springs } from "@/lib/motion";
import { ignoreOutsideBeforeOpen } from "@/lib/overlay-focus";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { cycleTab, useFocusRing } from "./focus-ring";
import { createModalRoute, type ModalGuard } from "./modal-route";
import { NewRecipeContext, useNewRecipe, type NewRecipe, type RecipeFoods } from "./new-recipe-context";
import type { ButtonBox } from "./recipe-composer-frame";
import { CLOSE_MS, ComposerStageContext, createComposerStage, useComposerView, viewNow } from "./recipe-composer-stage";
import { RecipeForm } from "./recipe-form";
import { LEAVE_RECIPE } from "./recipe-form-state";
import { recipesHref } from "./recipes-href";

const NO_USAGE = { plans: 0, templates: 0 };
const NO_FOODS: RecipeFoods = { foods: [], measures: {} };
const PATH = "/recetas/nueva";
const TITLE = "Nueva receta";
/** Un doble clic en el botón: el segundo ya cae en el fondo del modal, y no es para cerrarlo. */
const DOUBLE_CLICK_MS = 400;

/** Lo que trae la ruta del modal: los alimentos para elegir. No se dibuja: el formulario lo pone el diálogo, y así sigue en su lugar
 *  aunque el Atrás del navegador ya haya cambiado de ruta. */
export function NewRecipeFoods({ foods, measures }: RecipeFoods) {
  const modal = useNewRecipe();
  useEffect(() => modal?.setFoods({ foods, measures }), [modal, foods, measures]);
  return null;
}

const newRecipeButton = () => document.querySelector<HTMLElement>("[data-new-recipe]");

/** El botón en la pantalla, y dónde empieza su texto: de ahí sale la píldora de la tarjeta. */
function buttonBox(): ButtonBox | null {
  const button = newRecipeButton();
  const box = button?.getBoundingClientRect();
  if (!button || !box || box.width === 0) return null;
  const text = button.querySelector("[data-morph-id]")?.getBoundingClientRect().left ?? box.left;
  return { x: box.left, y: box.top, width: box.width, height: box.height, text: text - box.left };
}

/** Con la lista de alimentos abierta, Escape la cierra a ella (Radix lo escucha antes que el campo). */
function keepWhilePicking(e: KeyboardEvent) {
  const el = document.activeElement;
  if (el?.getAttribute("role") === "combobox" && el.getAttribute("aria-expanded") === "true") e.preventDefault();
}

/** El foco entra al nombre. Con el dedo, al panel: que no se abra el teclado solo. */
function focusInside(e: Event) {
  e.preventDefault();
  const panel = e.currentTarget as HTMLElement | null;
  const name = window.matchMedia("(pointer: fine)").matches ? panel?.querySelector<HTMLElement>("#recipe-name") : null;
  (name ?? panel)?.focus({ preventScroll: true });
}

/**
 * La biblioteca con el modal de «Nueva receta», que nace de su botón. El diálogo vive acá y no en la ruta: así se abre en el acto y ya
 * se puede escribir el nombre; los alimentos llegan después. La segunda vez ya están.
 */
export function NewRecipeModal({ modal, children }: { modal: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const confirm = useConfirm();
  const there = usePathname() === PATH;
  const [view, setView] = useState({ open: false, mounted: false });
  // Hoja en el celular y diálogo en lo demás, con el mismo árbol: al girarlo o achicar la ventana cambia de forma y lo escrito sigue ahí.
  const screen = useComposerView();
  const { phone } = screen;
  const keyboard = useKeyboardInset(view.open && phone);
  const [stage] = useState(createComposerStage);
  const reduced = useReducedMotionConfig() ?? false;
  stage.setReduced(reduced);
  const [foods, setFoods] = useState<RecipeFoods | null>(null);
  const guard = useRef<ModalGuard>("clean");
  const savedId = useRef<string | null>(null);
  const openedAt = useRef(0);
  const ring = useFocusRing();
  const latest = useRef({ router, confirm });
  latest.current = { router, confirm };
  /** Con qué velocidad la soltó el dedo, si se la está bajando para cerrarla. */
  const flick = useRef(0);
  const drag = useDismissDrag({
    side: "bottom",
    enabled: view.open && phone,
    handleOnly: true,
    reducedMotion: reduced,
    onDismiss: (velocity) => {
      flick.current = velocity;
      void route.close();
      // Si pregunta o está guardando, vuelve a su lugar.
      requestAnimationFrame(() => {
        flick.current = 0;
        if (pulled.get() > 0) animateSingleValue(pulled, 0, springs.standard);
      });
    },
  });
  const pulled = drag.value;

  const [route] = useState(() => {
    /** El diálogo sigue en pantalla: abierto o yéndose. */
    let mounted = false;
    return createModalRoute({
      path: PATH,
      closeMs: () => CLOSE_MS,
      show: (open) => {
        if (open) {
          openedAt.current = performance.now();
          stage.open(buttonBox(), viewNow(), mounted);
          mounted = true;
          setView({ open, mounted });
          return;
        }
        ring.act();
        setView((v) => ({ ...v, open }));
        const gone = () => {
          mounted = false;
          setView((v) => ({ ...v, mounted }));
        };
        const by = pulled.get();
        pulled.jump(0);
        stage.close(buttonBox(), gone, { by, velocity: flick.current });
      },
      push: (href) => latest.current.router.push(href, { scroll: false }),
      replace: (href) => latest.current.router.replace(href, { scroll: false }),
      go: (delta) => window.history.go(delta),
      guard: () => guard.current,
      confirm: () => latest.current.confirm({ ...LEAVE_RECIPE, destructive: true }),
    });
  });
  useLayoutEffect(() => route.arrived(there), [route, there]);

  // El botón es la tarjeta mientras está abierta. La hoja del celular no nace de él.
  const away = view.mounted && !phone;
  useLayoutEffect(() => {
    const button = away ? newRecipeButton() : null;
    button?.style.setProperty("visibility", "hidden");
    return () => void button?.style.removeProperty("visibility");
  }, [away]);

  useLayoutEffect(() => {
    if (!view.open) return;
    stage.resize({ ...screen, keyboard });
    if (!screen.phone) pulled.jump(0);
    // Con el teclado abierto la hoja se achica: lo que se está escribiendo sigue a la vista.
    if (keyboard > 0) document.activeElement?.scrollIntoView({ block: "nearest" });
  }, [stage, view.open, screen, keyboard, pulled]);

  const context = useMemo<NewRecipe>(
    () => ({
      open: route.open,
      close: () => void route.close(),
      setGuard: (next) => {
        guard.current = next;
      },
      setFoods,
      saved: (id) => {
        savedId.current = id;
        route.leaveTo(recipesHref("publicadas", id));
      },
      takeSaved: (id) => {
        if (savedId.current !== id) return false;
        savedId.current = null;
        return true;
      },
    }),
    [route],
  );

  const onOpenChange = (open: boolean) => {
    if (!open) void route.close();
  };
  const content = {
    "aria-describedby": undefined,
    onOpenAutoFocus: focusInside,
    onEscapeKeyDown: keepWhilePicking,
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      if (document.activeElement === document.body) ring.move(newRecipeButton());
    },
    onPointerDownOutside: (e: CustomEvent<{ originalEvent: PointerEvent }>) => {
      if (performance.now() - openedAt.current < DOUBLE_CLICK_MS) e.preventDefault();
    },
  };
  /** Un clic afuera, o el segundo de un doble clic, no le saca el foco a lo que se está escribiendo. */
  const keepFocus = (e: ReactMouseEvent) => {
    if (e.target === e.currentTarget || performance.now() - openedAt.current < DOUBLE_CLICK_MS) e.preventDefault();
  };
  const { x, y, w, h, r, rb, dim, on, seen } = stage.pose;
  const shape = {
    x,
    y: useTransform([y, pulled], ([a = 0, b = 0]: number[]) => a + b),
    width: w,
    height: h,
    borderRadius: useMotionTemplate`${r}px ${r}px ${rb}px ${rb}px`,
  };
  // Al bajar la hoja con el dedo, lo de atrás se va aclarando.
  const scrim = useTransform([dim, pulled, h], ([a = 0, b = 0, c = 1]: number[]) => a * (1 - Math.min(1, Math.max(0, b / Math.max(1, c)))));
  const shadow = useTransform([on, seen], ([a = 0, b = 0]: number[]) => a * b);
  const inside = (
    <ComposerStageContext.Provider value={stage}>
      <RecipeForm recipe={null} {...(foods ?? NO_FOODS)} waiting={foods === null} usage={NO_USAGE} dialog />
    </ComposerStageContext.Provider>
  );

  return (
    <NewRecipeContext.Provider value={context}>
      {children}
      {modal}
      <DialogPrimitive.Root open={view.open} onOpenChange={onOpenChange}>
        {view.mounted ? (
          <DialogPrimitive.Portal forceMount>
            <ModalScrim opacity={scrim} overlay={view.open ? <DialogPrimitive.Overlay forceMount onMouseDown={keepFocus} className="fixed inset-0 z-50" /> : null} />
            <m.div aria-hidden style={{ ...shape, opacity: shadow }} className="pointer-events-none fixed left-0 top-0 z-50 shadow-modal" />
            <DialogPrimitive.Content asChild forceMount {...content} onPointerDownOutside={ignoreOutsideBeforeOpen(content.onPointerDownOutside, () => openedAt.current)}>
              <m.div
                style={{ ...shape, opacity: seen, ...drag.style }}
                inert={!view.open}
                {...drag.handlers}
                onMouseDown={(e) => (performance.now() - openedAt.current < DOUBLE_CLICK_MS ? keepFocus(e) : undefined)}
                onKeyDownCapture={cycleTab}
                className="ink-accent fixed left-0 top-0 z-50 overflow-clip bg-background text-foreground outline-none more-contrast:border more-contrast:border-input data-[state=closed]:pointer-events-none"
              >
                <DialogPrimitive.Title className="sr-only">{TITLE}</DialogPrimitive.Title>
                {inside}
              </m.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        ) : null}
      </DialogPrimitive.Root>
    </NewRecipeContext.Provider>
  );
}
