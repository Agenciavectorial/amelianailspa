-- Nómina del equipo: lo que gana cada chica, con bonos, descuentos y adelantos que Erika agrega o quita,
-- y los pagos que le hace (semana, quincena o mes). También permite corregir a mano la comisión de un cobro.

-- Bonos (suman), descuentos y adelantos/vales (restan). Siempre en pesos enteros y positivos; el tipo dice si suma o resta.
CREATE TABLE IF NOT EXISTS nomina_ajustes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  colaboradora_id INTEGER NOT NULL REFERENCES colaboradoras(id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,                     -- 'AAAA-MM-DD' (a qué día corresponde)
  tipo TEXT NOT NULL CHECK (tipo IN ('bono','descuento','adelanto')),
  concepto TEXT NOT NULL,
  monto INTEGER NOT NULL CHECK (monto > 0),
  registrado_por INTEGER,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nomina_ajustes ON nomina_ajustes(colaboradora_id, fecha);

-- Pagos hechos a cada chica por un periodo (desde–hasta). Con esto se ve qué está pagado y qué falta.
CREATE TABLE IF NOT EXISTS nomina_pagos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  colaboradora_id INTEGER NOT NULL REFERENCES colaboradoras(id) ON DELETE CASCADE,
  desde TEXT NOT NULL,
  hasta TEXT NOT NULL,
  fecha TEXT NOT NULL,                     -- día en que se pagó
  monto INTEGER NOT NULL CHECK (monto > 0),
  metodo TEXT NOT NULL DEFAULT 'efectivo',
  nota TEXT NOT NULL DEFAULT '',
  registrado_por INTEGER,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nomina_pagos ON nomina_pagos(colaboradora_id, hasta);

-- 1 = Erika puso la comisión a mano: "Recalcular" y los cambios de servicios de la cita no la tocan.
ALTER TABLE pagos ADD COLUMN comision_manual INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ventas ADD COLUMN comision_manual INTEGER NOT NULL DEFAULT 0;
