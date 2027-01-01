import { UnstyledButton } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useUpdate } from "./updates";

/** Solo aparece cuando hay una versión nueva. */
export function UpdateButton({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const { update, progress, install } = useUpdate();
  if (!update) return null;

  return (
    <UnstyledButton
      className={className}
      disabled={progress !== null}
      title={t("Coach.Update.Available", { version: update.version })}
      onClick={() => void install(update)}
    >
      <IconDownload size="1.5rem" stroke={1.5} color="var(--mantine-primary-color-filled)" />
      <span>
        {progress === null
          ? t("Coach.Update.Button")
          : (progress / 100).toLocaleString(i18n.language, { style: "percent" })}
      </span>
    </UnstyledButton>
  );
}
