import { createFileRoute } from "@tanstack/react-router";
import { GamesPage } from "@/features/coach/GamesPage";

export const Route = createFileRoute("/games")({
  component: GamesPage,
});
