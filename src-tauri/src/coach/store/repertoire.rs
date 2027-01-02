//! Las respuestas que el usuario elige para sus aperturas.

use rusqlite::params;

use super::Store;
use crate::{CoachError, RepertoireMove};

impl Store {
    /// Lo elegido por un perfil. `players` son sus nombres, en minúsculas.
    pub fn repertoire(&self, players: &[String]) -> Result<Vec<RepertoireMove>, CoachError> {
        let connection = self.connection();
        // Dos cuentas recién agrupadas pueden no coincidir: vale lo último elegido.
        let mut statement = connection.prepare(
            "SELECT position, san, line, max(rowid) FROM repertoire
             WHERE player IN (SELECT value FROM json_each(?1))
             GROUP BY position ORDER BY max(rowid)",
        )?;
        let mut rows = statement.query([serde_json::to_string(players)?])?;
        let mut moves = Vec::new();
        while let Some(row) = rows.next()? {
            moves.push(RepertoireMove {
                position: row.get(0)?,
                san: row.get(1)?,
                line: serde_json::from_str(&row.get::<_, String>(2)?)?,
            });
        }
        Ok(moves)
    }

    /// Guarda una respuesta. Si la posición ya tenía otra, la sustituye.
    pub fn save_repertoire_move(
        &self,
        players: &[String],
        chosen: &RepertoireMove,
    ) -> Result<(), CoachError> {
        let mut connection = self.connection();
        let transaction = connection.transaction()?;
        for player in players {
            transaction.execute(
                "INSERT OR REPLACE INTO repertoire (player, position, san, line)
                 VALUES (?1, ?2, ?3, ?4)",
                params![
                    player,
                    chosen.position,
                    chosen.san,
                    serde_json::to_string(&chosen.line)?
                ],
            )?;
        }
        transaction.commit()?;
        Ok(())
    }

    /// Quita una respuesta. Lo practicado se conserva, por si se vuelve a elegir.
    pub fn remove_repertoire_move(
        &self,
        players: &[String],
        position: &str,
    ) -> Result<(), CoachError> {
        self.connection().execute(
            "DELETE FROM repertoire
             WHERE position = ?2 AND player IN (SELECT value FROM json_each(?1))",
            params![serde_json::to_string(players)?, position],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::*;

    fn chosen(position: &str, san: &str) -> RepertoireMove {
        RepertoireMove {
            position: position.into(),
            san: san.into(),
            line: vec!["e4".into(), "c5".into()],
        }
    }

    #[test]
    fn each_profile_has_one_answer_for_each_position() {
        let store = Store::new(Connection::open_in_memory().unwrap()).unwrap();
        let ana = ["ana".to_owned(), "ana2".to_owned()];
        let eva = ["eva".to_owned()];
        store
            .save_repertoire_move(&ana, &chosen("p", "Nf3"))
            .unwrap();
        store
            .save_repertoire_move(&ana, &chosen("q", "d4"))
            .unwrap();
        store
            .save_repertoire_move(&eva, &chosen("p", "c3"))
            .unwrap();
        store
            .save_repertoire_move(&ana, &chosen("p", "Nc3"))
            .unwrap();

        let expected = [chosen("q", "d4"), chosen("p", "Nc3")];
        assert_eq!(store.repertoire(&ana).unwrap(), expected);
        // Con una sola de sus cuentas sigue todo.
        assert_eq!(store.repertoire(&ana[1..]).unwrap(), expected);

        store.remove_repertoire_move(&ana, "p").unwrap();
        assert_eq!(store.repertoire(&ana).unwrap(), expected[..1]);
        assert_eq!(store.repertoire(&eva).unwrap(), [chosen("p", "c3")]);
    }
}
