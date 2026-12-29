// HU-032a: fixtures sintéticos de los tests del contrato (sin datos reales).
import { blankPlanDesign, createBlock } from "./catalog";
import type { DocumentDesignV1 } from "./contract";

export const ASSET_A = "ckasset0000000000000000a";

/** Un diseño con cada tipo de bloque, en su zona válida. */
export function designWithEveryBlock(): DocumentDesignV1 {
  const doc = blankPlanDesign();
  doc.header.blocks = [createBlock("logo", "hdr-logo-1") as never, createBlock("professional", "hdr-prof-1") as never, createBlock("text", "hdr-text-1") as never];
  doc.footer.blocks = [createBlock("footerText", "ftr-text-1") as never, createBlock("pageNumber", "ftr-page-1") as never];
  doc.body.blocks = [
    "planTitle", "patientName", "issueDate", "meals", "planSections", "planNotes", "signature",
    "text", "divider", "spacer", "logo", "professional", "planHeading", "patientData",
  ].map((t, i) => createBlock(t as never, `body-blk-${i}`) as never);
  doc.body.blocks.push(createBlock("image", "body-image1", { assetId: ASSET_A }) as never);
  return doc;
}
