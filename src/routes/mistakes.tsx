import { createFileRoute } from "@tanstack/react-router";
import { MistakesPage } from "@/features/coach/mistakes/MistakesPage";

export const Route = createFileRoute("/mistakes")({
  component: MistakesPage,
});
