import { createFileRoute } from "@tanstack/react-router";
import { getVersion } from "@tauri-apps/api/app";
import { z } from "zod";
import SettingsPage from "@/components/settings/SettingsPage";

const searchSchema = z.object({
  /** Pestaña con la que se abre. */
  tab: z.literal("resources").optional(),
});

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
  validateSearch: searchSchema,
  loader: async ({ context: { loadDirs } }) => ({
    dirs: await loadDirs(),
    version: await getVersion(),
  }),
});
