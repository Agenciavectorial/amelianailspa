-- Ahorro de los domingos activado por defecto (pedido de Erika): la semana se cierra de lunes a sábado y lo que le
-- queda al spa cada domingo se suma solo a la meta "Ahorro domingos". Empieza a contar desde el día en que se aplica.
-- Si ya estaba configurado (activo o apagado), no se toca.
INSERT INTO metas (nombre, tipo, objetivo)
  SELECT 'Ahorro domingos', 'ahorro', 10000000 WHERE NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'domingo_ahorro');
INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('domingo_meta_id', (SELECT MAX(id) FROM metas WHERE nombre = 'Ahorro domingos'));
INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('domingo_desde', date('now', '-5 hours'));
INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('domingo_ahorro', '1');
