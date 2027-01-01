import { createFileRoute } from "@tanstack/react-router";
import { LibraryPage } from "@/features/coach/books/LibraryPage";

export const Route = createFileRoute("/library")({
  component: LibraryPage,
});
