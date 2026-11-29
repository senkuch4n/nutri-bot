// HU-032a (SDD 7.6): un diseño que no se puede renderizar. Las tres primeras razones se detectan ANTES
// de llamar a react-pdf (que omite en silencio una imagen rota, P11). Sin datos: solo la razón.
export type DesignRenderErrorReason = "content_invalid" | "asset_missing" | "asset_unreadable" | "render_exception";

export class DesignRenderError extends Error {
  readonly reason: DesignRenderErrorReason;
  constructor(reason: DesignRenderErrorReason) {
    super(`design_render:${reason}`);
    this.name = "DesignRenderError";
    this.reason = reason;
  }
}
