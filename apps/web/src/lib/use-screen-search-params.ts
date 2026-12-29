"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isSettingsModalPath } from "./settings-route";

/** Los parámetros de una pantalla del panel. Con Ajustes abierto encima, la URL es la del modal: se conservan los de
 *  antes, así lo que se ve detrás no cambia de fecha ni pierde los filtros. */
export function useScreenSearchParams() {
  const current = useSearchParams();
  const covered = isSettingsModalPath(usePathname());
  const [own, setOwn] = useState(current);
  if (!covered && own.toString() !== current.toString()) setOwn(current);
  return covered ? own : current;
}
