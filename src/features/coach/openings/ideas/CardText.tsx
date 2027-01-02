import { useTranslation } from "react-i18next";
import type { Language } from "../../contract";
import { useMoveText } from "../../MoveChip";
import type { Text } from "./card";

/** Escribe las piezas `[Bb5]` y las jugadas `{Bb5}` en el idioma del texto. */
export function CardText({ text, language }: { text: Text; language: Language }) {
  const { t } = useTranslation();
  const moveText = useMoveText(language);
  return text[language].split(/(\[.*?\]|\{.*?\})/).map((part, i) => {
    if (part.startsWith("{")) return <b key={i}>{moveText(part.slice(1, -1))}</b>;
    if (!part.startsWith("[")) return part;
    const piece = part.length === 5 ? part[1] : "P";
    return t(`Coach.Opening.Piece.${piece}`, { square: part.slice(-3, -1) });
  });
}
