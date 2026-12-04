-- ============================================================
--  Tabla de auditoría: guarda cada cambio que se hace a fh_habitos
--  desde el servidor GraphQL (quién, qué, cuándo y si fue en línea
--  o sincronizado después de estar sin internet).
--  Pégalo en phpMyAdmin → tab1_db → pestaña SQL → Continuar.
--  (El servidor también la crea solo si no existe.)
-- ============================================================
CREATE TABLE IF NOT EXISTS `auditoria` (
  `id`            INT(11)      NOT NULL AUTO_INCREMENT,
  `tabla`         VARCHAR(50)  NOT NULL,
  `registro_id`   INT(11)      NULL,
  `accion`        ENUM('CREAR','ACTUALIZAR','ELIMINAR') NOT NULL,
  `datos_antes`   LONGTEXT     NULL,      -- JSON del registro antes del cambio
  `datos_despues` LONGTEXT     NULL,      -- JSON del registro después del cambio
  `origen`        ENUM('online','offline') NOT NULL DEFAULT 'online',
  `dispositivo`   VARCHAR(100) NULL,
  `usuario_id`    VARCHAR(150) NULL,
  `fecha`         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tabla_registro` (`tabla`, `registro_id`),
  KEY `idx_fecha` (`fecha`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
