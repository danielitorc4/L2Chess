-- La posición sin los contadores de jugadas, para reconocerla en otra partida.
ALTER TABLE mistake ADD COLUMN position TEXT GENERATED ALWAYS AS (
  rtrim(rtrim(rtrim(rtrim(fen, '0123456789'), ' '), '0123456789'), ' ')
) VIRTUAL;

-- La cola de repaso. Una fila por elemento ya practicado: los nuevos salen de
-- su origen. `kind` separa los errores de lo que venga después.
CREATE TABLE study_item (
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  card TEXT NOT NULL,
  due TEXT NOT NULL,
  PRIMARY KEY (kind, key)
) STRICT;

-- `scheduled` es el día en que tocaba; nulo la primera vez.
CREATE TABLE study_log (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  scheduled TEXT,
  correct INTEGER NOT NULL,
  due TEXT NOT NULL,
  FOREIGN KEY (kind, key) REFERENCES study_item (kind, key)
) STRICT;

CREATE INDEX study_log_day ON study_log (day);
