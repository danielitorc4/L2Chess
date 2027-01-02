//! Estadísticas de aperturas ya descargadas, para verlas sin conexión.

use rusqlite::{params, OptionalExtension};

use super::Store;
use crate::{CoachError, OpeningMove, StoredOpening};

impl Store {
    pub fn stored_opening(&self, query: &str) -> Result<Option<StoredOpening>, CoachError> {
        let row = self
            .connection()
            .query_row(
                "SELECT moves, fetched_at FROM explorer_cache WHERE query = ?1",
                [query],
                |r| Ok((r.get::<_, String>(0)?, r.get(1)?)),
            )
            .optional()?;
        row.map(|(moves, fetched_at)| {
            Ok(StoredOpening {
                moves: serde_json::from_str(&moves)?,
                fetched_at,
            })
        })
        .transpose()
    }

    /// Guarda una consulta. Si ya estaba, la sustituye y renueva la fecha.
    pub fn save_opening(&self, query: &str, moves: &[OpeningMove]) -> Result<(), CoachError> {
        self.connection().execute(
            "INSERT INTO explorer_cache (query, moves, fetched_at)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%SZ'))
             ON CONFLICT (query) DO UPDATE SET
               moves = excluded.moves, fetched_at = excluded.fetched_at",
            params![query, serde_json::to_string(moves)?],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::*;

    #[test]
    fn keeps_the_last_download_of_each_query() {
        let store = Store::new(Connection::open_in_memory().unwrap()).unwrap();
        assert_eq!(store.stored_opening("masters|start").unwrap(), None);

        let mut moves = vec![OpeningMove {
            san: "e4".into(),
            white: 3,
            draws: 4,
            black: 2,
        }];
        store.save_opening("masters|start", &moves).unwrap();
        moves[0].white = 5;
        store.save_opening("masters|start", &moves).unwrap();

        let stored = store.stored_opening("masters|start").unwrap().unwrap();
        assert_eq!(stored.moves, moves);
        assert!(stored.fetched_at.ends_with('Z'));
        assert_eq!(store.stored_opening("players|start").unwrap(), None);
    }
}
