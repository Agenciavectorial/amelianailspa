-- Préstamos a las chicas: se descuenta una cuota fija cada sábado de lo que se les paga, hasta completar el total.
-- Las cuotas no se guardan una por una: se calculan con el total, la cuota y el día de inicio (primer sábado desde `inicio`).
CREATE TABLE IF NOT EXISTS prestamos_equipo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  colaboradora_id INTEGER NOT NULL REFERENCES colaboradoras(id) ON DELETE CASCADE,
  concepto TEXT NOT NULL DEFAULT 'Préstamo',
  total INTEGER NOT NULL CHECK (total > 0),
  cuota INTEGER NOT NULL CHECK (cuota > 0),
  inicio TEXT NOT NULL,                    -- 'AAAA-MM-DD'; la primera cuota es el primer sábado desde esta fecha
  nota TEXT NOT NULL DEFAULT '',
  registrado_por INTEGER,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_prestamos_equipo ON prestamos_equipo(colaboradora_id);
