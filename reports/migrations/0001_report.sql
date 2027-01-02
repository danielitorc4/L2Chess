-- El reporte va entero en JSON: se agrupa y se revisa fuera de aquí.
CREATE TABLE report (
  id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL,
  body TEXT NOT NULL
) STRICT;

CREATE INDEX report_received ON report (received_at);
