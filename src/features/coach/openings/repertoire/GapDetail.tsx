import { Alert, Button, Loader } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { INITIAL_FEN } from "chessops/fen";
import { parseSan } from "chessops/san";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr/immutable";
import { commands } from "@/bindings";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import { positionFromFen } from "@/utils/chessops";
import { formatScore } from "@/utils/score";
import type { Side } from "../../contract";
import { coachLanguage } from "../../explain";
import { MistakeBoard } from "../../mistakes/MistakeBoard";
import { useMoveText } from "../../MoveChip";
import { findIdea } from "../ideas/catalog";
import { OpeningIdea } from "../ideas/OpeningIdea";
import { useOpeningName } from "../names/names";
import { fenAfter, type Gap } from "./gaps";
import { formatLine, formatMove } from "./line";
import type { Played } from "./played";
import type { Proposal, Reason } from "./proposals";
import classes from "./RepertoirePage.module.css";
import { useProposals } from "./useRepertoire";
import { useSituation } from "./useSituation";

/** El hueco en el tablero y las jugadas que se proponen. */
export function GapDetail({
  gap,
  side,
  played,
  onChoose,
}: {
  gap: Gap;
  side: Side;
  played: Played;
  onChoose: (san: string) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const openingName = useOpeningName();
  const situation = useSituation();
  const { proposals, error, hasEngine } = useProposals(gap, played);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [store] = useState(() => {
    const tree = createTreeStore();
    tree.getState().setFen(gap.fen);
    return tree;
  });
  const { data: name } = useSWR(["coach-gap-name", gap.position], async () => {
    const answer = await commands.getOpeningFromFens(fensOf(gap.line));
    return answer.status === "ok" ? answer.data : null;
  });

  const show = (san: string) => {
    const [position] = positionFromFen(gap.fen);
    const move = position && parseSan(position, san);
    if (!move) return;
    store.getState().goToStart();
    store.getState().makeMove({ payload: move });
    setShown(san);
  };
  const choose = async (san: string) => {
    setSaving(true);
    await onChoose(san);
    setSaving(false);
  };

  return (
    <section className={classes.detail}>
      <div className={classes.board}>
        <TreeStateContext.Provider value={store}>
          <MistakeBoard orientation={side} trying={null} onMove={null} />
        </TreeStateContext.Provider>
      </div>
      <div className={classes.proposals}>
        <h2>{openingName(name ?? "") || t("Coach.Opening.Unnamed")}</h2>
        <p>{formatLine(gap.line, moveText)}</p>
        <p>{situation(gap)}</p>
        <h3>{t("Coach.Repertoire.Proposals")}</h3>
        {!hasEngine ? (
          <p>
            {t("Coach.Opening.NoEngine")} <Link to="/engines">{t("Coach.NoEngine.Install")}</Link>
          </p>
        ) : error ? (
          <Alert color="red" title={t("Coach.Opening.EngineFailed")}>
            {error.message}
          </Alert>
        ) : !proposals ? (
          <Loader size="sm" />
        ) : (
          <>
            <ul>
              {proposals.moves.map((proposal) => (
                <ProposalItem
                  key={proposal.san}
                  proposal={proposal}
                  gap={gap}
                  active={shown === proposal.san}
                  disabled={saving}
                  onShow={() => show(proposal.san)}
                  onChoose={() => choose(proposal.san)}
                />
              ))}
            </ul>
            {!proposals.hasMasters && <p>{t("Coach.Repertoire.NoMasters")}</p>}
          </>
        )}
      </div>
    </section>
  );
}

function fensOf(line: string[]): string[] {
  const fens: string[] = [];
  let fen: string | null = INITIAL_FEN;
  for (const san of line) {
    fen = fenAfter(fen, san);
    if (!fen) break;
    fens.push(fen);
  }
  return fens;
}

function ProposalItem({
  proposal: { san, score, reasons },
  gap,
  active,
  disabled,
  onShow,
  onChoose,
}: {
  proposal: Proposal;
  gap: Gap;
  active: boolean;
  disabled: boolean;
  onShow: () => void;
  onChoose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const name = formatMove(gap.line.length, moveText(san));
  const after = fenAfter(gap.fen, san);
  const idea = after && findIdea(after);
  const reason = (item: Reason) => {
    if (item.type === "engine") return t("Coach.Repertoire.Reason.engine");
    if (item.type === "masters") {
      return t("Coach.Repertoire.Reason.masters", { share: Math.round(100 * item.share) });
    }
    return t(`Coach.Repertoire.Reason.${item.pawn ? "pawns" : "piece"}`, { count: item.games });
  };
  return (
    <li className={classes.proposal}>
      <div>
        <button
          type="button"
          aria-pressed={active}
          title={t("Coach.Repertoire.Show")}
          onClick={onShow}
        >
          <b>{name}</b> {formatScore(score, 1)}
        </button>
        <Button
          size="xs"
          disabled={disabled}
          aria-label={t("Coach.Repertoire.ChooseMove", { move: name })}
          onClick={onChoose}
        >
          {t("Coach.Repertoire.Choose")}
        </Button>
      </div>
      <ul>
        {reasons.map((item) => (
          <li key={item.type}>{reason(item)}</li>
        ))}
      </ul>
      {idea && <OpeningIdea idea={idea} fen={after} />}
    </li>
  );
}
