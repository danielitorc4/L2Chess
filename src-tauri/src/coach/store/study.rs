//! La cola de repaso y los errores que pasan a ejercicio.

use std::collections::HashSet;

use rusqlite::{params, OptionalExtension};

use super::{from_name, name, Store};
use crate::{
    CoachError, Exercise, GameWeights, OpeningExercise, RepertoireMove, StudyAnswer, StudyKind,
    StudyQueue, Verdict,
};

/// Elementos nuevos al día, de cualquier clase.
const NEW_PER_DAY: u32 = 10;

/// Un ejercicio por posición, con el fallo más reciente. `weight` suma lo que
/// pesan las partidas donde se falló: con poco tiempo, un error suelto dice más
/// de la prisa que de lo que se sabe. Solo pasan los errores graves y los
/// repetidos que pesen bastante: uno grave en tres minutos basta, en uno no. Lo ya
/// practicado sigue aunque se repita el análisis.
///
/// De quién es una partida se lee en su clave, `blancas|negras|fecha`. Las de
/// `games` que no nombran a nadie conocido son de un PGN, y el bando lo eligió el
/// usuario; si el rival es del perfil, el análisis es de otro.
const EXERCISES: &str = "
    SELECT grade, win_chance_best, win_chance_played, lines, position, game_key, ply,
           fen, move, phase, times, card, due
    FROM (
      SELECT mistake.*, reviewed_at,
             count(*) OVER same AS times,
             round(sum(coalesce(pace.value, ?3)) OVER same, 3) AS weight,
             max(grade = 'blunder') OVER same AS serious,
             row_number() OVER (PARTITION BY position
                                ORDER BY reviewed_at DESC, game_key, ply) AS recency
      FROM mistake JOIN game_review ON game_review.key = game_key
      LEFT JOIN json_each(?2) AS pace ON pace.key = game_key
      WHERE grade IN ('mistake', 'blunder') AND CASE
        WHEN EXISTS (SELECT 1 FROM json_each(?4) AS own WHERE
                     CASE player WHEN 'white' THEN instr(game_key, own.value || '|') = 1
                     ELSE instr(game_key, '|' || own.value || '|') > 0 END) THEN 1
        WHEN EXISTS (SELECT 1 FROM json_each(?4) AS own WHERE
                     instr('|' || game_key, '|' || own.value || '|') > 0) THEN 0
        ELSE pace.key IS NOT NULL END
      WINDOW same AS (PARTITION BY position)
    )
    LEFT JOIN study_item ON kind = ?1 AND study_item.key = position
    WHERE recency = 1 AND (serious AND weight >= 0.35
                           OR times > 1 AND weight >= 0.7
                           OR due IS NOT NULL)
    ORDER BY due, weight DESC, reviewed_at DESC, game_key, ply";

impl Store {
    /// Lo que toca practicar `today`, un día local en formato `AAAA-MM-DD`:
    /// primero los repasos y después los nuevos que quepan, por orden de peso.
    pub fn study_queue(
        &self,
        today: &str,
        weights: &GameWeights,
    ) -> Result<StudyQueue, CoachError> {
        let chosen = self.repertoire(&weights.players)?;
        let connection = self.connection();
        let mut statement = connection.prepare(EXERCISES)?;
        let mut rows = statement.query(params![
            name(&StudyKind::Mistake)?,
            serde_json::to_string(&weights.games)?,
            weights.other,
            serde_json::to_string(&weights.players)?
        ])?;
        let (mut exercises, mut new) = (Vec::new(), Vec::new());
        let mut next_due = None;
        let mut late = false;
        let mut keys = HashSet::new();
        while let Some(row) = rows.next()? {
            let exercise = Exercise {
                verdict: Verdict {
                    grade: from_name(row.get(0)?)?,
                    win_chance_best: row.get(1)?,
                    win_chance_played: row.get(2)?,
                },
                lines: serde_json::from_str(&row.get::<_, String>(3)?)?,
                key: row.get(4)?,
                game_key: row.get(5)?,
                ply: row.get(6)?,
                fen: row.get(7)?,
                uci: row.get(8)?,
                phase: from_name(row.get(9)?)?,
                times: row.get(10)?,
                card: row.get(11)?,
            };
            keys.insert((name(&StudyKind::Mistake)?, exercise.key.clone()));
            match row.get::<_, Option<String>>(12)? {
                None => new.push(exercise),
                Some(due) if due.as_str() <= today => {
                    late |= due.as_str() < today;
                    exercises.push(exercise);
                }
                // Vienen ordenados por fecha: el primero es el más próximo.
                Some(due) => next_due = next_due.or(Some(due)),
            }
        }

        let (mut openings, mut new_openings) = (Vec::new(), Vec::new());
        let mut find_item =
            connection.prepare("SELECT card, due FROM study_item WHERE kind = ?1 AND key = ?2")?;
        for RepertoireMove {
            position,
            san,
            line,
        } in chosen
        {
            let key = format!("{position}|{san}");
            let item: Option<(String, String)> = find_item
                .query_row(params![name(&StudyKind::Opening)?, key], |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })
                .optional()?;
            keys.insert((name(&StudyKind::Opening)?, key.clone()));
            let (card, due) = item.unzip();
            let exercise = OpeningExercise {
                key,
                san,
                line,
                card,
            };
            match due {
                None => new_openings.push(exercise),
                Some(due) if due.as_str() <= today => {
                    late |= due.as_str() < today;
                    openings.push((due, exercise));
                }
                Some(due) => {
                    next_due = Some(next_due.map_or(due.clone(), |next: String| next.min(due)))
                }
            }
        }
        openings.sort_by(|(a, _), (b, _)| a.cmp(b));
        let mut openings: Vec<_> = openings.into_iter().map(|(_, exercise)| exercise).collect();

        // Lo practicado hoy con otro perfil no gasta del límite de este.
        let practised = connection
            .prepare("SELECT kind, key, scheduled FROM study_log WHERE day = ?1")?
            .query_map([today], |r| Ok(((r.get(0)?, r.get(1)?), r.get(2)?)))?
            .collect::<Result<Vec<((String, String), Option<String>)>, _>>()?
            .into_iter()
            .filter_map(|(key, scheduled)| keys.contains(&key).then_some(scheduled))
            .collect::<Vec<_>>();
        let introduced = practised.iter().filter(|day| day.is_none()).count() as u32;
        // Ponerse al día no abre la puerta a nuevos hasta mañana.
        let caught_up = practised.iter().flatten().any(|day| day.as_str() < today);
        let room = if late || caught_up {
            0
        } else {
            NEW_PER_DAY.saturating_sub(introduced) as usize
        };
        // A medias, para que una tanda de aperturas no deje sin sitio a los errores.
        let for_openings = room.div_ceil(2).max(room.saturating_sub(new.len()));
        let late_openings = new_openings.split_off(new_openings.len().min(for_openings));
        let for_mistakes = room - new_openings.len();
        let late_mistakes = new.split_off(new.len().min(for_mistakes));
        exercises.append(&mut new);
        openings.append(&mut new_openings);
        Ok(StudyQueue {
            exercises,
            openings,
            waiting: (late_openings.len() + late_mistakes.len()) as u16,
            next_due,
        })
    }

    /// Apunta el resultado de un ejercicio y cuándo vuelve.
    pub fn save_answer(&self, answer: &StudyAnswer) -> Result<(), CoachError> {
        let StudyAnswer {
            kind,
            key,
            today,
            correct,
            card,
            due,
        } = answer;
        let kind = name(kind)?;
        let mut connection = self.connection();
        let transaction = connection.transaction()?;
        let scheduled: Option<String> = transaction
            .query_row(
                "SELECT due FROM study_item WHERE kind = ?1 AND key = ?2",
                params![kind, key],
                |r| r.get(0),
            )
            .optional()?;
        transaction.execute(
            "INSERT INTO study_item (kind, key, card, due) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (kind, key) DO UPDATE SET card = excluded.card, due = excluded.due",
            params![kind, key, card, due],
        )?;
        transaction.execute(
            "INSERT INTO study_log (kind, key, day, scheduled, correct, due)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![kind, key, today, scheduled, correct, due],
        )?;
        transaction.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use rusqlite::Connection;

    use super::*;
    use crate::{store::tests::review, GameReview, Grade};

    fn store() -> Store {
        Store::new(Connection::open_in_memory().unwrap()).unwrap()
    }

    fn slow() -> GameWeights {
        GameWeights {
            games: HashMap::new(),
            other: 1.0,
            players: vec!["ana".into()],
        }
    }

    /// Partida con un solo fallo: 1.g4, o 1.g4 en la jugada `number`.
    fn game(key: &str, grade: Grade, number: usize) -> GameReview {
        let mut review = review(&format!("ana|luis|{key}"));
        review.mistakes.truncate(1);
        review.mistakes[0].verdict.grade = grade;
        review.mistakes[0].fen = START.replace("0 1", &format!("{} {number}", 2 * number));
        review
    }

    /// Como [`game`], en una posición distinta para cada `n`.
    fn other_position(n: usize) -> GameReview {
        let pawns: String = (0..7)
            .map(|file| if n >> file & 1 == 1 { '1' } else { 'P' })
            .collect();
        let mut review = game(&format!("game {n}"), Grade::Blunder, 1);
        review.mistakes[0].fen = START
            .replace("PPPPPPPP", &format!("{pawns}P"))
            .replace("KQkq", "-");
        review.mistakes[0].uci = "h2h3".into();
        review
    }

    fn answer(key: &str, today: &str, due: &str) -> StudyAnswer {
        StudyAnswer {
            kind: StudyKind::Mistake,
            key: key.into(),
            today: today.into(),
            correct: true,
            card: "{}".into(),
            due: due.into(),
        }
    }

    const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const TODAY: &str = "2027-01-01";

    #[test]
    fn a_mistake_comes_back_on_its_day() {
        let store = store();
        store.save(&game("a", Grade::Blunder, 1)).unwrap();
        let queue = store.study_queue(TODAY, &slow()).unwrap();
        let [exercise] = &queue.exercises[..] else {
            panic!("{queue:?}")
        };
        assert_eq!(exercise.card, None);
        assert_eq!(exercise.key, START.trim_end_matches(" 0 1"));

        store
            .save_answer(&answer(&exercise.key, TODAY, "2027-01-03"))
            .unwrap();
        // Repetir el análisis de la partida no pierde la fecha.
        store.save(&game("a", Grade::Mistake, 1)).unwrap();
        for day in [TODAY, "2027-01-02"] {
            let queue = store.study_queue(day, &slow()).unwrap();
            assert!(queue.exercises.is_empty());
            assert_eq!(queue.next_due.as_deref(), Some("2027-01-03"));
        }
        let queue = store.study_queue("2027-01-03", &slow()).unwrap();
        assert_eq!(queue.exercises[0].card.as_deref(), Some("{}"));
    }

    #[test]
    fn only_serious_or_repeated_mistakes_are_practised() {
        let store = store();
        store.save(&game("a", Grade::Mistake, 1)).unwrap();
        store.save(&game("b", Grade::Inaccuracy, 1)).unwrap();
        assert!(store
            .study_queue(TODAY, &slow())
            .unwrap()
            .exercises
            .is_empty());
        // La misma posición, aunque en otra jugada.
        store.save(&game("c", Grade::Mistake, 5)).unwrap();
        let queue = store.study_queue(TODAY, &slow()).unwrap();
        assert_eq!(queue.exercises.len(), 1);
        assert_eq!(queue.exercises[0].times, 2);
    }

    #[test]
    fn short_games_weigh_less() {
        let store = store();
        let games = [
            ("ana|luis|1 min", 0.129),
            ("ana|luis|3 min", 0.364),
            ("ana|luis|30 min", 2.0),
        ];
        let weights = GameWeights {
            games: games.map(|(key, weight)| (key.to_owned(), weight)).into(),
            other: 0.129,
            players: vec!["ana".into()],
        };
        let keys = || -> Vec<String> {
            let queue = store.study_queue(TODAY, &weights).unwrap();
            queue.exercises.into_iter().map(|e| e.game_key).collect()
        };
        for (n, (key, _)) in games.into_iter().enumerate() {
            let mut review = other_position(n);
            review.key = key.into();
            store.save(&review).unwrap();
        }
        assert_eq!(keys(), ["ana|luis|30 min", "ana|luis|3 min"]);
        // Repetido tres veces en un minuto, ya no es casualidad.
        for n in 0..2 {
            let mut review = other_position(0);
            review.key = format!("ana|luis|other {n}");
            store.save(&review).unwrap();
        }
        assert_eq!(keys().len(), 3);
    }

    #[test]
    fn en_passant_is_part_of_the_position() {
        let store = store();
        let mut review = game("a", Grade::Blunder, 1);
        let position = "rnbqkbnr/ppp1pppp/8/8/3pP3/7P/PPPP1PP1/RNBQKBNR b KQkq e3";
        review.mistakes[0].fen = format!("{position} 0 13");
        review.mistakes[0].uci = "d4e3".into();
        store.save(&review).unwrap();
        assert_eq!(
            store.study_queue(TODAY, &slow()).unwrap().exercises[0].key,
            position
        );
    }

    #[test]
    fn new_exercises_are_limited_and_wait_for_late_reviews() {
        let store = store();
        for n in 0..13 {
            store.save(&other_position(n)).unwrap();
        }
        let queue = store.study_queue(TODAY, &slow()).unwrap();
        assert_eq!((queue.exercises.len(), queue.waiting), (10, 3));

        let keys: Vec<&str> = queue.exercises.iter().map(|e| e.key.as_str()).collect();
        store
            .save_answer(&answer(keys[0], TODAY, "2027-01-02"))
            .unwrap();
        let queue = store.study_queue(TODAY, &slow()).unwrap();
        assert_eq!((queue.exercises.len(), queue.waiting), (9, 3));

        // El día previsto entran los nuevos detrás del repaso.
        let on_time = store.study_queue("2027-01-02", &slow()).unwrap();
        assert_eq!((on_time.exercises.len(), on_time.waiting), (11, 2));
        assert_eq!(on_time.exercises[0].key, keys[0]);

        // Con retraso solo queda el repaso, y hacerlo no trae nuevos ese día.
        let late = store.study_queue("2027-01-04", &slow()).unwrap();
        assert_eq!((late.exercises.len(), late.waiting), (1, 12));
        store
            .save_answer(&answer(keys[0], "2027-01-04", "2027-01-09"))
            .unwrap();
        let done = store.study_queue("2027-01-04", &slow()).unwrap();
        assert_eq!((done.exercises.len(), done.waiting), (0, 12));
    }

    #[test]
    fn each_profile_has_its_own_queue_and_daily_limit() {
        let store = store();
        // Diez fallos de Ana y uno de Eva, que juega con negras.
        for n in 0..11 {
            store.save(&other_position(n)).unwrap();
        }
        let mut black = other_position(11);
        black.key = "luis|eva|2027.01.01 10:00:00".into();
        black.player = crate::Side::Black;
        store.save(&black).unwrap();
        let profile = |name: &str| GameWeights {
            players: vec![name.into()],
            ..slow()
        };
        let count = |weights: &GameWeights| {
            let queue = store.study_queue(TODAY, weights).unwrap();
            (queue.exercises.len(), queue.waiting)
        };
        assert_eq!(count(&profile("ana")), (10, 1));
        assert_eq!(count(&profile("eva")), (1, 0));
        // El rival no es el dueño del análisis, ni aunque la partida esté en su lista.
        let mut rival = profile("luis");
        rival.games.insert(black.key.clone(), 1.0);
        assert_eq!(count(&rival), (0, 0));

        // Practicar con Ana no gasta los nuevos de Eva.
        for exercise in store.study_queue(TODAY, &profile("ana")).unwrap().exercises {
            store
                .save_answer(&answer(&exercise.key, TODAY, "2027-01-02"))
                .unwrap();
        }
        assert_eq!(count(&profile("ana")), (0, 1));
        assert_eq!(count(&profile("eva")), (1, 0));
    }

    #[test]
    fn a_listed_game_of_unknown_players_counts() {
        let store = store();
        let mut review = other_position(0);
        review.key = "blancas|negras|2027.01.01 10:00:00".into();
        store.save(&review).unwrap();
        let mut weights = slow();
        let count =
            |weights: &GameWeights| store.study_queue(TODAY, weights).unwrap().exercises.len();
        assert_eq!(count(&weights), 0);
        weights.games.insert(review.key.clone(), 1.0);
        assert_eq!(count(&weights), 1);
    }

    #[test]
    fn chosen_openings_share_the_queue_with_mistakes() {
        let store = store();
        let players = slow().players;
        let choose = |position: &str, san: &str| {
            let chosen = RepertoireMove {
                position: position.into(),
                san: san.into(),
                line: vec!["e4".into()],
            };
            store.save_repertoire_move(&players, &chosen).unwrap();
        };
        let counts = |day: &str| {
            let queue = store.study_queue(day, &slow()).unwrap();
            (queue.exercises.len(), queue.openings.len(), queue.waiting)
        };
        for n in 0..8 {
            choose(&format!("p{n}"), "c5");
        }
        // Sin errores que practicar, entran todas.
        assert_eq!(counts(TODAY), (0, 8, 0));
        for n in 0..8 {
            store.save(&other_position(n)).unwrap();
        }
        assert_eq!(counts(TODAY), (5, 5, 6));

        let opening = StudyAnswer {
            kind: StudyKind::Opening,
            ..answer("p0|c5", TODAY, "2027-01-02")
        };
        store.save_answer(&opening).unwrap();
        // Gasta uno de los nuevos del día.
        assert_eq!(counts(TODAY), (4, 5, 6));
        let tomorrow = store.study_queue("2027-01-02", &slow()).unwrap();
        assert_eq!(tomorrow.openings[0].key, "p0|c5");
        assert_eq!(tomorrow.openings[0].card.as_deref(), Some("{}"));
        // Con un repaso atrasado no entra nada nuevo.
        assert_eq!(counts("2027-01-03"), (0, 1, 15));

        // Otra respuesta para la misma posición empieza de cero.
        choose("p0", "e5");
        assert!(store
            .study_queue("2027-01-02", &slow())
            .unwrap()
            .openings
            .iter()
            .all(|exercise| exercise.card.is_none()));
    }
}
