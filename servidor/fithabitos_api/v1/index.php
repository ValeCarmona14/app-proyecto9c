<?php
/**
 * API REST de FitHábitos — recurso /habitos
 *
 *   GET    index.php/habitos          -> lista los hábitos del usuario
 *   GET    index.php/habitos/{id}     -> un hábito
 *   POST   index.php/habitos          -> crea un hábito              (201)
 *   PUT    index.php/habitos/{id}     -> reemplaza el hábito completo
 *   PATCH  index.php/habitos/{id}     -> cambia solo algunos campos (ej. activo)
 *   DELETE index.php/habitos/{id}     -> elimina el hábito
 *   GET    index.php/ping             -> responde si el servidor está vivo (no pide usuario)
 *
 * El usuario se identifica con la cabecera  X-Usuario-Id  (la manda la app).
 * Todas las respuestas usan el sobre  { ok, data, error }.
 *
 * Extra para la demo: ?demora=N hace que el servidor tarde N segundos (máx. 3)
 * y así se aprecia el "loading" en el video.
 */
require __DIR__ . '/db.php';

// ---------- Ruta ----------
// Funciona con  index.php/habitos/5  (PATH_INFO)  o con  index.php?ruta=habitos/5
$ruta = $_SERVER['PATH_INFO'] ?? ($_GET['ruta'] ?? '');
$partes = array_values(array_filter(explode('/', trim($ruta, '/')), 'strlen'));
$recurso = $partes[0] ?? '';
$id = isset($partes[1]) ? $partes[1] : null;

// GET /ping -> la app lo usa para saber si el servidor está disponible
if ($recurso === 'ping') {
    responder(200, ['ok' => true, 'data' => ['servidor' => 'FitHábitos API', 'hora' => date('c')]]);
}

if ($recurso !== 'habitos') {
    responder(404, ['ok' => false, 'error' => "No existe el recurso '/$recurso'. Usa /habitos."]);
}
if ($id !== null && !ctype_digit($id)) {
    responder(400, ['ok' => false, 'error' => 'El id debe ser un número.']);
}
$id = $id !== null ? (int) $id : null;

// ---------- Usuario ----------
$usuarioId = trim((string) cabecera('X-Usuario-Id'));
if ($usuarioId === '') {
    responder(401, ['ok' => false, 'error' => 'Falta la cabecera X-Usuario-Id. Inicia sesión otra vez.']);
}

// ---------- Demora opcional (solo demo) ----------
if (isset($_GET['demora'])) {
    sleep(max(0, min(3, (int) $_GET['demora'])));
}

// ---------- Validación ----------
const CATEGORIAS = ['hidratacion', 'ejercicio', 'alimentacion', 'mental', 'sueno'];

/**
 * Valida los campos de un hábito.
 * $parcial = true (PATCH): solo valida los campos que vienen.
 * Devuelve el arreglo limpio listo para la BD.
 */
function validarHabito(array $in, bool $parcial): array
{
    $limpio = [];
    $errores = [];

    if (!$parcial || array_key_exists('nombre', $in)) {
        $nombre = trim((string) ($in['nombre'] ?? ''));
        if ($nombre === '' || mb_strlen($nombre) > 80) {
            $errores[] = 'El nombre es obligatorio (máx. 80 caracteres).';
        }
        $limpio['nombre'] = $nombre;
    }
    if (!$parcial || array_key_exists('descripcion', $in)) {
        $limpio['descripcion'] = mb_substr(trim((string) ($in['descripcion'] ?? '')), 0, 255);
    }
    if (!$parcial || array_key_exists('categoria', $in)) {
        $cat = (string) ($in['categoria'] ?? '');
        if (!in_array($cat, CATEGORIAS, true)) {
            $errores[] = 'La categoría debe ser: ' . implode(', ', CATEGORIAS) . '.';
        }
        $limpio['categoria'] = $cat;
    }
    if (!$parcial || array_key_exists('metaDiaria', $in)) {
        $meta = $in['metaDiaria'] ?? null;
        if (!is_numeric($meta) || (int) $meta < 1 || (int) $meta > 10000) {
            $errores[] = 'La meta diaria debe ser un número entre 1 y 10000.';
        }
        $limpio['meta_diaria'] = (int) $meta;
    }
    if (!$parcial || array_key_exists('unidad', $in)) {
        $limpio['unidad'] = mb_substr(trim((string) ($in['unidad'] ?? 'veces')), 0, 30) ?: 'veces';
    }
    if (!$parcial || array_key_exists('icono', $in)) {
        $limpio['icono'] = preg_replace('/[^a-z0-9-]/', '', (string) ($in['icono'] ?? 'sparkles-outline')) ?: 'sparkles-outline';
    }
    if (!$parcial || array_key_exists('color', $in)) {
        $color = (string) ($in['color'] ?? '#7b5ea7');
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
            $errores[] = 'El color debe tener el formato #RRGGBB.';
        }
        $limpio['color'] = $color;
    }
    if (!$parcial || array_key_exists('activo', $in)) {
        $limpio['activo'] = !empty($in['activo']) ? 1 : 0;
    }

    if ($parcial && !$limpio) {
        $errores[] = 'No mandaste ningún campo para actualizar.';
    }
    if ($errores) {
        responder(400, ['ok' => false, 'error' => implode(' ', $errores)]);
    }
    return $limpio;
}

/** Convierte una fila de MySQL al formato JSON de la app. */
function aJson(array $f): array
{
    return [
        'id'          => (int) $f['id'],
        'nombre'      => $f['nombre'],
        'descripcion' => $f['descripcion'],
        'categoria'   => $f['categoria'],
        'metaDiaria'  => (int) $f['meta_diaria'],
        'unidad'      => $f['unidad'],
        'icono'       => $f['icono'],
        'color'       => $f['color'],
        'activo'      => (bool) $f['activo'],
        'actualizado' => $f['actualizado_en'],
    ];
}

/** Busca un hábito del usuario o responde 404. */
function buscar(PDO $pdo, int $id, string $usuarioId): array
{
    $st = $pdo->prepare('SELECT * FROM fh_habitos WHERE id = ? AND usuario_id = ?');
    $st->execute([$id, $usuarioId]);
    $fila = $st->fetch();
    if (!$fila) {
        responder(404, ['ok' => false, 'error' => "No existe el hábito con id $id."]);
    }
    return $fila;
}

// ---------- Rutas por método ----------
try {
    switch ($_SERVER['REQUEST_METHOD']) {

        case 'GET':
            if ($id) {
                responder(200, ['ok' => true, 'data' => aJson(buscar($pdo, $id, $usuarioId))]);
            }
            $st = $pdo->prepare('SELECT * FROM fh_habitos WHERE usuario_id = ? ORDER BY activo DESC, id DESC');
            $st->execute([$usuarioId]);
            responder(200, ['ok' => true, 'data' => array_map('aJson', $st->fetchAll())]);

        case 'POST':
            if ($id) {
                responder(405, ['ok' => false, 'error' => 'Para crear usa POST /habitos (sin id).']);
            }
            $h = validarHabito(leerJson(), false);
            $st = $pdo->prepare(
                'INSERT INTO fh_habitos (usuario_id, nombre, descripcion, categoria, meta_diaria, unidad, icono, color, activo)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $st->execute([$usuarioId, $h['nombre'], $h['descripcion'], $h['categoria'], $h['meta_diaria'],
                          $h['unidad'], $h['icono'], $h['color'], $h['activo']]);
            $nuevo = buscar($pdo, (int) $pdo->lastInsertId(), $usuarioId);
            responder(201, ['ok' => true, 'data' => aJson($nuevo)]);

        case 'PUT':
        case 'PATCH':
            if (!$id) {
                responder(400, ['ok' => false, 'error' => 'Falta el id: usa /habitos/{id}.']);
            }
            buscar($pdo, $id, $usuarioId); // 404 si no existe
            $h = validarHabito(leerJson(), $_SERVER['REQUEST_METHOD'] === 'PATCH');
            $sets = implode(', ', array_map(fn($c) => "$c = ?", array_keys($h)));
            $st = $pdo->prepare("UPDATE fh_habitos SET $sets WHERE id = ? AND usuario_id = ?");
            $st->execute([...array_values($h), $id, $usuarioId]);
            responder(200, ['ok' => true, 'data' => aJson(buscar($pdo, $id, $usuarioId))]);

        case 'DELETE':
            if (!$id) {
                responder(400, ['ok' => false, 'error' => 'Falta el id: usa /habitos/{id}.']);
            }
            buscar($pdo, $id, $usuarioId);
            $st = $pdo->prepare('DELETE FROM fh_habitos WHERE id = ? AND usuario_id = ?');
            $st->execute([$id, $usuarioId]);
            responder(200, ['ok' => true, 'data' => ['id' => $id]]);

        default:
            responder(405, ['ok' => false, 'error' => 'Método no permitido.']);
    }
} catch (PDOException $e) {
    // Error de MySQL (por ejemplo, no se ha creado la tabla fh_habitos)
    responder(500, ['ok' => false, 'error' => 'Error de base de datos: ' . $e->getMessage()]);
}
