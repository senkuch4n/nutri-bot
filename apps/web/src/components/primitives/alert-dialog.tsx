"use client"

import * as React from "react"
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { AnimatePresence, m, useReducedMotionConfig } from "motion/react"

import { buttonVariants } from "@/components/primitives/button"
import { fades, springs } from "@/lib/motion"
import { useControllableState } from "@/lib/use-controllable-state"
import { ExitFocusGuard, ModalScrim } from "@/components/primitives/modal-scrim"
import { preserveUserFocusOnClose } from "@/lib/overlay-focus"
import { useExitSnapshot } from "@/lib/use-exit-snapshot"
import { OverlayOpenInfoContext, useOverlayOpenInfo } from "@/lib/use-return-focus"
import { cn } from "@/lib/utils"

// Alerta con la forma de los cuadros de Numa: esquinas de 24 px, texto a la izquierda, acciones en píldora y acento en
// tinta. Usa el patrón Radix + Motion de dialog.tsx.
/** Forma de los botones de la alerta. */
const ALERT_PILL = "rounded-full max-md:h-11"

const AlertDialogOpenContext = React.createContext(false)

function AlertDialog({
  open: openProp,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  const [open, setOpen] = useControllableState({
    prop: openProp,
    defaultProp: defaultOpen ?? false,
    onChange: onOpenChange,
  })
  const openInfo = useOverlayOpenInfo(open)
  return (
    <AlertDialogOpenContext.Provider value={open}>
      <OverlayOpenInfoContext.Provider value={openInfo}>
        <AlertDialogPrimitive.Root open={open} onOpenChange={setOpen} {...props} />
      </OverlayOpenInfoContext.Provider>
    </AlertDialogOpenContext.Provider>
  )
}

const AlertDialogTrigger = AlertDialogPrimitive.Trigger

const AlertDialogPortal = AlertDialogPrimitive.Portal

/** Overlay suelto (API conservada). `AlertDialogContent` usa su propio scrim animado. */
const AlertDialogOverlay = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Overlay
    className={cn(
      "fixed inset-0 z-50 bg-scrim duration-scrim data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
    ref={ref}
  />
))
AlertDialogOverlay.displayName = AlertDialogPrimitive.Overlay.displayName

const AlertDialogContent = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>
>(({ className, children, style, onCloseAutoFocus, ...props }, ref) => {
  const open = React.useContext(AlertDialogOpenContext)
  const openInfo = React.useContext(OverlayOpenInfoContext)
  const content = useExitSnapshot(children, open)
  const reduced = useReducedMotionConfig()
  const hidden = reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }
  const panelRef = React.useRef<HTMLDivElement>(null)
  // Al reabrir durante la salida el contenido no se vuelve a montar y Radix no mueve el foco: sin esto queda en lo que
  // abrió la alerta, y Enter vuelve a preguntar. En una apertura normal el panel todavía no existe y se ocupa Radix.
  React.useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>("[data-alert-cancel]")?.focus({ preventScroll: true })
  }, [open])

  return (
    <AnimatePresence>
      {open ? (
        <AlertDialogPrimitive.Portal forceMount>
          {/* Un solo hijo: Radix abre un portal por hijo y, al reabrir durante la salida, el Overlay volvería encima del contenido. */}
          <>
            <ModalScrim overlay={<AlertDialogPrimitive.Overlay forceMount className="fixed inset-0 z-50" />} />
            <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
              <AlertDialogPrimitive.Content
                asChild
                ref={ref}
                {...props}
                onCloseAutoFocus={preserveUserFocusOnClose(onCloseAutoFocus, { returnTo: () => openInfo?.returnFocus.current ?? null })}
                forceMount
              >
                <m.div
                  ref={panelRef}
                  className={cn(
                    "ink-accent pointer-events-auto grid w-full max-w-[26rem] gap-6 rounded-[1.5rem] bg-background p-6 text-foreground shadow-modal outline-none data-[state=closed]:pointer-events-none",
                    className
                  )}
                  style={style}
                  initial={hidden}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={hidden}
                  transition={reduced ? fades.fast : springs.modal}
                >
                  {content}
                  <ExitFocusGuard />
                </m.div>
              </AlertDialogPrimitive.Content>
            </div>
          </>
        </AlertDialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  )
})
AlertDialogContent.displayName = AlertDialogPrimitive.Content.displayName

const AlertDialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("grid gap-2", className)} {...props} />
)
AlertDialogHeader.displayName = "AlertDialogHeader"

// A la derecha, con la acción al final. En el teléfono se apilan a lo ancho, con la acción arriba y Cancelar abajo.
const AlertDialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-wrap justify-end gap-2 max-md:flex-col-reverse max-md:items-stretch", className)}
    {...props}
  />
)
AlertDialogFooter.displayName = "AlertDialogFooter"

const AlertDialogTitle = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Title
    ref={ref}
    className={cn("text-balance text-lg font-semibold leading-6 [overflow-wrap:anywhere]", className)}
    {...props}
  />
))
AlertDialogTitle.displayName = AlertDialogPrimitive.Title.displayName

const AlertDialogDescription = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Description
    ref={ref}
    className={cn("text-pretty text-callout text-muted-foreground", className)}
    {...props}
  />
))
AlertDialogDescription.displayName =
  AlertDialogPrimitive.Description.displayName

const AlertDialogAction = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Action
    ref={ref}
    className={cn(buttonVariants(), ALERT_PILL, className)}
    {...props}
  />
))
AlertDialogAction.displayName = AlertDialogPrimitive.Action.displayName

const AlertDialogCancel = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Cancel>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Cancel
    ref={ref}
    data-alert-cancel=""
    className={cn(buttonVariants({ variant: "secondary" }), ALERT_PILL, className)}
    {...props}
  />
))
AlertDialogCancel.displayName = AlertDialogPrimitive.Cancel.displayName

export {
  ALERT_PILL,
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
}
