-- Las reseñas se buscan enteras por su clave: las jugadas van juntas en JSON.
CREATE TABLE game_review (
  key TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  opening TEXT,
  assisted INTEGER NOT NULL,
  engine TEXT NOT NULL,
  moves TEXT NOT NULL,
  rules_version INTEGER NOT NULL,
  reviewed_at TEXT NOT NULL
) STRICT;

-- Una fila por fallo, porque se consultan por separado al explicar.
CREATE TABLE mistake (
  game_key TEXT NOT NULL REFERENCES game_review (key) ON DELETE CASCADE,
  ply INTEGER NOT NULL,
  fen TEXT NOT NULL,
  move TEXT NOT NULL,
  grade TEXT NOT NULL,
  win_chance_best REAL NOT NULL,
  win_chance_played REAL NOT NULL,
  phase TEXT NOT NULL,
  clock REAL,
  missed_opportunity INTEGER NOT NULL,
  moment INTEGER NOT NULL,
  lines TEXT NOT NULL,
  facts TEXT NOT NULL,
  PRIMARY KEY (game_key, ply)
) STRICT;

CREATE INDEX mistake_position ON mistake (fen, move);

CREATE TABLE explanation (
  id INTEGER PRIMARY KEY,
  fen TEXT NOT NULL,
  move TEXT NOT NULL,
  level TEXT NOT NULL,
  language TEXT NOT NULL,
  rules_version INTEGER NOT NULL,
  explanation TEXT NOT NULL,
  reason_found INTEGER NOT NULL,
  doubtful INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (fen, move, level, language, rules_version)
) STRICT;
