//! Estado de lectura y notas de los libros de la Biblioteca.

use rusqlite::params;

use super::{from_name, name, Store};
use crate::{CoachError, Reading};

impl Store {
    pub fn readings(&self) -> Result<Vec<Reading>, CoachError> {
        let connection = self.connection();
        let mut statement =
            connection.prepare("SELECT book, status, notes FROM reading ORDER BY book")?;
        let mut rows = statement.query([])?;
        let mut readings = Vec::new();
        while let Some(row) = rows.next()? {
            readings.push(Reading {
                book: row.get(0)?,
                status: row
                    .get::<_, Option<String>>(1)?
                    .map(from_name)
                    .transpose()?,
                notes: row.get(2)?,
            });
        }
        Ok(readings)
    }

    /// Guarda lo anotado de un libro. Sin estado ni notas no queda nada que guardar.
    pub fn save_reading(&self, reading: &Reading) -> Result<(), CoachError> {
        if reading.status.is_none() && reading.notes.is_empty() {
            self.connection()
                .execute("DELETE FROM reading WHERE book = ?1", [&reading.book])?;
            return Ok(());
        }
        self.connection().execute(
            "INSERT INTO reading (book, status, notes) VALUES (?1, ?2, ?3)
             ON CONFLICT (book) DO UPDATE SET status = excluded.status, notes = excluded.notes",
            params![
                reading.book,
                reading.status.as_ref().map(name).transpose()?,
                reading.notes
            ],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::*;
    use crate::ReadingStatus;

    #[test]
    fn keeps_the_last_status_and_notes_of_each_book() {
        let store = Store::new(Connection::open_in_memory().unwrap()).unwrap();
        let mut reading = Reading {
            book: "play-the-french".into(),
            status: Some(ReadingStatus::Pending),
            notes: String::new(),
        };
        store.save_reading(&reading).unwrap();
        reading.status = None;
        reading.notes = "Capítulo 3".into();
        store.save_reading(&reading).unwrap();
        assert_eq!(store.readings().unwrap(), [reading.clone()]);

        reading.notes.clear();
        store.save_reading(&reading).unwrap();
        assert_eq!(store.readings().unwrap(), []);
    }
}
