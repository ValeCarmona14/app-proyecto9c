-- ============================================================
--  Tabla para la API REST de hábitos (FitHábitos)
--  Importar en phpMyAdmin dentro de la base  tab1_db
--  (pestaña "SQL" -> pegar -> Continuar).
-- ============================================================

USE tab1_db;

CREATE TABLE IF NOT EXISTS fh_habitos (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id     VARCHAR(150) NOT NULL,          -- id (o correo) del usuario que inició sesión
    nombre         VARCHAR(80)  NOT NULL,
    descripcion    VARCHAR(255) NOT NULL DEFAULT '',
    categoria      ENUM('hidratacion','ejercicio','alimentacion','mental','sueno') NOT NULL,
    meta_diaria    INT          NOT NULL DEFAULT 1,
    unidad         VARCHAR(30)  NOT NULL DEFAULT 'veces',
    icono          VARCHAR(40)  NOT NULL DEFAULT 'sparkles-outline',
    color          CHAR(7)      NOT NULL DEFAULT '#7b5ea7',
    activo         TINYINT(1)   NOT NULL DEFAULT 1,
    creado_en      TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_usuario (usuario_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
