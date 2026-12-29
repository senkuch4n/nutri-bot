import { links, studio } from "../config/site.ts";

/** El cierre de la página: quién hace Numa. */
export const closing = {
  title: `Numa es un producto de ${studio.name}.`,
  text: "Creamos software que da gusto usar.",
  cta: `Conocé ${studio.name}`,
  /** Un comentario de código, en la voz de Arzium. */
  comment: "// este logo es código, punto por punto",
  links: [
    { label: "Privacidad", href: links.privacy },
    { label: "Ingresar", href: links.logIn },
    { label: studio.email, href: `mailto:${studio.email}` },
  ],
};
