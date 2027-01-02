import { Button, Menu } from "@mantine/core";
import { IconCheck, IconUserCircle } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { activeProfileAtom, profilesAtom } from ".";
import classes from "./ProfileMenu.module.css";

/** El perfil en uso, en la barra lateral. Con uno solo no hay nada que elegir. */
export function ProfileMenu({ className }: { className: string }) {
  const { t } = useTranslation();
  const profiles = useAtomValue(profilesAtom);
  const [active, setActive] = useAtom(activeProfileAtom);
  if (!active || profiles.length < 2) return null;
  return (
    <Menu position="right-start" withArrow>
      <Menu.Target>
        <button
          type="button"
          className={`${className} ${classes.target}`}
          title={active.name}
          aria-label={t("Coach.Profile.Current", { name: active.name })}
        >
          <IconUserCircle size="1.5rem" stroke={1.5} />
          <span>{active.name}</span>
        </button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{t("Coach.Profile.Choose")}</Menu.Label>
        {profiles.map(({ name }) => (
          <Menu.Item
            key={name}
            aria-current={name === active.name}
            leftSection={
              <IconCheck size="1rem" visibility={name === active.name ? "visible" : "hidden"} />
            }
            onClick={() => setActive(name)}
          >
            {name}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

/** Junto al nombre de cada perfil, en Usuario. */
export function UseProfileButton({ name }: { name: string }) {
  const { t } = useTranslation();
  const profiles = useAtomValue(profilesAtom);
  const [active, setActive] = useAtom(activeProfileAtom);
  if (profiles.length < 2) return null;
  const inUse = active?.name === name;
  return (
    <Button
      size="compact-xs"
      variant={inUse ? "light" : "default"}
      leftSection={inUse && <IconCheck size="0.875rem" />}
      aria-pressed={inUse}
      onClick={() => setActive(name)}
    >
      {inUse ? t("Coach.Profile.InUse") : t("Coach.Profile.Use")}
    </Button>
  );
}
