import type { CSSProperties } from "react";
import { cn } from "@/components/ui";
import { parseAssistantText } from "@/lib/assistant-text";

const WORD_MS = 22;
/** Una respuesta larga no hace esperar: desde acá, las palabras que faltan entran juntas. */
const MAX_DELAY_MS = 1100;

/** Lo que tarda en terminar de aparecer el texto: las tarjetas entran después. */
export const revealMs = (text: string) => Math.min(text.split(/\s+/).length * WORD_MS, MAX_DELAY_MS);

/** Texto de la respuesta; recién llegada (`fresh`), las palabras aparecen una tras otra. */
export function AnswerText({ text, fresh }: { text: string; fresh: boolean }) {
  let word = 0;
  return (
    <div className="space-y-2 text-body leading-relaxed">
      {parseAssistantText(text).map((block, i) => (
        <p key={i} className={cn(block.marker && "flex gap-2.5")}>
          {block.marker ? <span className="shrink-0 tabular-nums text-[var(--brand)]">{block.marker}</span> : null}
          <span className="min-w-0 break-words">
            {block.parts.map((part, j) => {
              const content = fresh
                ? part.text.split(/(\s+)/).map((piece, k) =>
                    piece.trim() === "" ? (
                      piece
                    ) : (
                      <span key={k} className="ai-word" style={{ "--d": `${Math.min(word++ * WORD_MS, MAX_DELAY_MS)}ms` } as CSSProperties}>
                        {piece}
                      </span>
                    ),
                  )
                : part.text;
              return part.bold ? (
                <strong key={j} className="font-semibold">
                  {content}
                </strong>
              ) : (
                <span key={j}>{content}</span>
              );
            })}
          </span>
        </p>
      ))}
    </div>
  );
}
