import { useTranslation } from "react-i18next";
import { coachLanguage } from "../../explain";
import { useMoveText } from "../../MoveChip";
import type { Gap } from "./gaps";

/** Por qué es un hueco. */
export function useSituation() {
    const { t, i18n } = useTranslation();
    const moveText = useMoveText(coachLanguage(i18n.language));
    return ({ played, error }: Gap) => {
        if (error) return t("Coach.Repertoire.Error", { move: moveText(error.san) });
        if (played.length === 0) return t("Coach.Repertoire.Never");
        return t("Coach.Repertoire.Varied", {
            count: played.reduce((total, { games }) => total + games, 0),
            moves: new Intl.ListFormat(i18n.language).format(
                played.map(({ san, games }) => `${moveText(san)} (${games})`),
            ),
        });
    };
}
