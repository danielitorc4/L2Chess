//! La cola de repaso y los errores que pasan a ejercicio.

use rusqlite::{params, OptionalExtension};

use super::{from_name, Store};
use crate::{CoachError, Exercise, GameWeights, StudyAnswer, StudyQueue, Verdict};

const MISTAKE: &str = "mistake";

/// Elementos nuevos al día, de cualquier clase.
const NEW_PER_DAY: u32 = 10;

/// Un ejercicio por posición, con el fallo más reciente. `weight` suma lo que
/// pesan las partidas donde se falló: con poco tiempo, un error suelto dice más
/// de la prisa que de lo que se sabe. Solo pasan los errores graves y los
/// repetidos que pesen bastante: uno grave en tres minutos basta, en uno no. Lo ya
/// practicado sigue aunque se repita el análisis.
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
      WHERE grade IN ('mistake', 'blunder')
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
        let connection = self.connection();
        let mut statement = connection.prepare(EXERCISES)?;
        let mut rows = statement.query(params![
            MISTAKE,
            serde_json::to_string(&weights.games)?,
            weights.other
        ])?;
        let (mut exercises, mut new) = (Vec::new(), Vec::new());
        let mut next_due = None;
        let mut late = false;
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

        // Ponerse al día no abre la puerta a nuevos hasta mañana.
        let (introduced, caught_up): (u32, bool) = connection.query_row(
            "SELECT count(*) FILTER (WHERE scheduled IS NULL),
                    coalesce(max(scheduled < day), 0)
             FROM study_log WHERE day = ?1",
            [today],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let room = if late || caught_up {
            0
        } else {
            NEW_PER_DAY.saturating_sub(introduced)
        };
        let waiting = new.split_off(new.len().min(room as usize)).len() as u16;
        exercises.append(&mut new);
        Ok(StudyQueue {
            exercises,
            waiting,
            next_due,
        })
    }

    /// Apunta el resultado de un ejercicio y cuándo vuelve.
    pub fn save_answer(&self, answer: &StudyAnswer) -> Result<(), CoachError> {
        let StudyAnswer {
            key,
            today,
            correct,
            card,
            due,
        } = answer;
        let mut connection = self.connection();
        let transaction = connection.transaction()?;
        let scheduled: Option<String> = transaction
            .query_row(
                "SELECT due FROM study_item WHERE kind = ?1 AND key = ?2",
                params![MISTAKE, key],
                |r| r.get(0),
            )
            .optional()?;
        transaction.execute(
            "INSERT INTO study_item (kind, key, card, due) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (kind, key) DO UPDATE SET card = excluded.card, due = excluded.due",
            params![MISTAKE, key, card, due],
        )?;
        transaction.execute(
            "INSERT INTO study_log (kind, key, day, scheduled, correct, due)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![MISTAKE, key, today, scheduled, correct, due],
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
        }
    }

    /// Partida con un solo fallo: 1.g4, o 1.g4 en la jugada `number`.
    fn game(key: &str, grade: Grade, number: usize) -> GameReview {
        let mut review = review(key);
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
        store.save_review(&game("a", Grade::Blunder, 1)).unwrap();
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
        store.save_review(&game("a", Grade::Mistake, 1)).unwrap();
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
        store.save_review(&game("a", Grade::Mistake, 1)).unwrap();
        store.save_review(&game("b", Grade::Inaccuracy, 1)).unwrap();
        assert!(store
            .study_queue(TODAY, &slow())
            .unwrap()
            .exercises
            .is_empty());
        // La misma posición, aunque en otra jugada.
        store.save_review(&game("c", Grade::Mistake, 5)).unwrap();
        let queue = store.study_queue(TODAY, &slow()).unwrap();
        assert_eq!(queue.exercises.len(), 1);
        assert_eq!(queue.exercises[0].times, 2);
    }

    #[test]
    fn short_games_weigh_less() {
        let store = store();
        let games = [("1 min", 0.129), ("3 min", 0.364), ("30 min", 2.0)];
        let weights = GameWeights {
            games: games.map(|(key, weight)| (key.to_owned(), weight)).into(),
            other: 0.129,
        };
        let keys = || -> Vec<String> {
            let queue = store.study_queue(TODAY, &weights).unwrap();
            queue.exercises.into_iter().map(|e| e.game_key).collect()
        };
        for (n, key) in ["1 min", "3 min", "30 min"].into_iter().enumerate() {
            let mut review = other_position(n);
            review.key = key.into();
            store.save_review(&review).unwrap();
        }
        assert_eq!(keys(), ["30 min", "3 min"]);
        // Repetido tres veces en un minuto, ya no es casualidad.
        for n in 0..2 {
            let mut review = other_position(0);
            review.key = format!("other {n}");
            store.save_review(&review).unwrap();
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
        store.save_review(&review).unwrap();
        assert_eq!(
            store.study_queue(TODAY, &slow()).unwrap().exercises[0].key,
            position
        );
    }

    #[test]
    fn new_exercises_are_limited_and_wait_for_late_reviews() {
        let store = store();
        for n in 0..13 {
            store.save_review(&other_position(n)).unwrap();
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
}
