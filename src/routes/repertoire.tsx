import { createFileRoute } from "@tanstack/react-router";
import { RepertoirePage } from "@/features/coach/openings/repertoire/RepertoirePage";

export const Route = createFileRoute("/repertoire")({
  component: RepertoirePage,
});
