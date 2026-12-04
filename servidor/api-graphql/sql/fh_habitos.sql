-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Servidor: 127.0.0.1:3307
-- Tiempo de generación: 06-11-2026 a las 00:35:13
-- Versión del servidor: 10.4.32-MariaDB
-- Versión de PHP: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Base de datos: `tab1_db`
--

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `fh_habitos`
--

CREATE TABLE `fh_habitos` (
  `id` int(11) NOT NULL,
  `usuario_id` varchar(150) NOT NULL,
  `nombre` varchar(80) NOT NULL,
  `descripcion` varchar(255) NOT NULL DEFAULT '',
  `categoria` enum('hidratacion','ejercicio','alimentacion','mental','sueno') NOT NULL,
  `meta_diaria` int(11) NOT NULL DEFAULT 1,
  `unidad` varchar(30) NOT NULL DEFAULT 'veces',
  `icono` varchar(40) NOT NULL DEFAULT 'sparkles-outline',
  `color` char(7) NOT NULL DEFAULT '#7b5ea7',
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `creado_en` timestamp NOT NULL DEFAULT current_timestamp(),
  `actualizado_en` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Volcado de datos para la tabla `fh_habitos`
--

INSERT INTO `fh_habitos` (`id`, `usuario_id`, `nombre`, `descripcion`, `categoria`, `meta_diaria`, `unidad`, `icono`, `color`, `activo`, `creado_en`, `actualizado_en`) VALUES
(2, '6', 'Tomar agua', 'Hidratación 8 vasos', 'hidratacion', 2, 'vasos', 'water-outline', '#3a86ff', 1, '2026-10-12 18:33:17', '2026-10-12 18:33:17'),
(4, '6', 'Entrenar', 'Subir volumen de carga', 'ejercicio', 10, 'minutos', 'barbell-outline', '#610f7f', 1, '2026-10-12 19:02:26', '2026-10-12 19:49:28'),
(5, '7', 'Tomar agua', 'Un vaso cada hora', 'hidratacion', 8, 'vasos', 'water-outline', '#2a9d8f', 1, '2026-10-17 00:34:55', '2026-10-17 00:34:55'),
(6, '7', 'Caminar', 'Caminar 10 mil pasos', 'hidratacion', 8, 'vasos', 'water-outline', '#3a86ff', 1, '2026-10-17 01:05:28', '2026-10-17 01:05:28'),
(7, '7', 'Ahorrar dinero', 'Ahorrar 50 pesos diarios', 'mental', 8, 'minutos', 'sparkles-outline', '#ab7295', 1, '2026-10-17 01:06:39', '2026-10-17 01:06:39');

--
-- Índices para tablas volcadas
--

--
-- Indices de la tabla `fh_habitos`
--
ALTER TABLE `fh_habitos`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_usuario` (`usuario_id`);

--
-- AUTO_INCREMENT de las tablas volcadas
--

--
-- AUTO_INCREMENT de la tabla `fh_habitos`
--
ALTER TABLE `fh_habitos`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
