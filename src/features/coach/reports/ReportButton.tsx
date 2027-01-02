import { Button, Popover, Text, Textarea } from "@mantine/core";
import { IconFlag, IconFlagFilled } from "@tabler/icons-react";
import { useAtom } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MAX_COMMENT, reportedTextsAtom, type ReportSubject, sendReport } from "./reports";

/** Marca un texto como dudoso y lo envía, con un comentario si se quiere. */
export function ReportButton({
  subject,
  reported,
  onReported,
}: {
  subject: ReportSubject;
  reported: boolean;
  onReported: (reported: boolean) => void;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [comment, setComment] = useState("");

  const send = () => {
    setOpened(false);
    setComment("");
    onReported(true);
    void sendReport(subject, comment);
  };

  return (
    <Popover opened={opened} onChange={setOpened} position="top-end" width={300} trapFocus>
      <Popover.Target>
        <Button
          size="compact-xs"
          variant="subtle"
          color="gray"
          leftSection={reported ? <IconFlagFilled size="0.875rem" /> : <IconFlag size="0.875rem" />}
          aria-pressed={reported}
          // Quitar la marca es solo de esta app: lo enviado ya se ha enviado.
          onClick={() => (reported ? onReported(false) : setOpened(!opened))}
        >
          {t(reported ? "Coach.Doubtful.Marked" : "Coach.Doubtful")}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Textarea
          label={t("Coach.Doubtful.Comment")}
          autosize
          minRows={2}
          maxRows={6}
          maxLength={MAX_COMMENT}
          value={comment}
          onChange={(event) => setComment(event.currentTarget.value)}
        />
        <Text size="xs" c="dimmed" my="xs">
          {t("Coach.Doubtful.Privacy")}
        </Text>
        <Button size="xs" fullWidth onClick={send}>
          {t("Coach.Doubtful.Send")}
        </Button>
      </Popover.Dropdown>
    </Popover>
  );
}

/** Para los textos de aperturas, que no están en `coach.db`. */
export function ReportText({ subject }: { subject: ReportSubject }) {
  const [reported, setReported] = useAtom(reportedTextsAtom);
  const { text } = subject;
  return (
    <ReportButton
      subject={subject}
      reported={reported.includes(text)}
      onReported={(marked) =>
        setReported(marked ? [...reported, text] : reported.filter((other) => other !== text))
      }
    />
  );
}
