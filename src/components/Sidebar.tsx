"use no memo";
import { AppShellSection, Stack } from "@mantine/core";
import {
  type Icon,
  IconBooks,
  IconChess,
  IconCpu,
  IconDatabase,
  IconFiles,
  IconListDetails,
  IconListTree,
  IconSettings,
  IconTarget,
  IconUser,
} from "@tabler/icons-react";
import { Link, useMatchRoute } from "@tanstack/react-router";
import cx from "clsx";
import { useTranslation } from "react-i18next";
import { ProfileMenu } from "@/features/coach/profiles/ProfileMenu";
import { UpdateButton } from "@/features/coach/updates/UpdateButton";
import classes from "./Sidebar.module.css";

interface NavbarLinkProps {
  icon: Icon;
  label: string;
  url: string;
  active?: boolean;
}

function NavbarLink({ url, icon: Icon, label }: NavbarLinkProps) {
  const match = useMatchRoute();
  return (
    <Link
      to={url}
      className={cx(classes.link, {
        [classes.active]: match({ to: url, fuzzy: true }) !== false,
      })}
    >
      <Icon size="1.5rem" stroke={1.5} />
      <span>{label}</span>
    </Link>
  );
}

const linksdata = [
  { icon: IconChess, label: "Board", url: "/" },
  { icon: IconListDetails, label: "Games", url: "/games" },
  { icon: IconTarget, label: "Mistakes", url: "/mistakes" },
  { icon: IconListTree, label: "Repertoire", url: "/repertoire" },
  { icon: IconUser, label: "User", url: "/accounts" },
  { icon: IconFiles, label: "Files", url: "/files" },
  {
    icon: IconDatabase,
    label: "Databases",
    url: "/databases",
  },
  { icon: IconCpu, label: "Engines", url: "/engines" },
  { icon: IconBooks, label: "Library", url: "/library" },
];

export function SideBar() {
  const { t } = useTranslation();

  const links = linksdata.map((link) => (
    <NavbarLink {...link} label={t(`SideBar.${link.label}`)} key={link.label} />
  ));

  return (
    <>
      <AppShellSection grow>
        <Stack justify="center" gap={0}>
          <ProfileMenu className={classes.link} />
          {links}
        </Stack>
      </AppShellSection>
      <AppShellSection>
        <Stack justify="center" gap={0}>
          <UpdateButton className={classes.link} />
          <NavbarLink icon={IconSettings} label={t("SideBar.Settings")} url="/settings" />
        </Stack>
      </AppShellSection>
    </>
  );
}
