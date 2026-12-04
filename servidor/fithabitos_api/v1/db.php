<?php
/**
 * Configuración común de la API REST de FitHábitos:
 *  - Cabeceras CORS (para que la app Ionic pueda llamar desde el navegador o el emulador)
 *  - Conexión PDO a MySQL
 *  - Funciones de ayuda para leer JSON y responder
 */

// ================== CABECERAS CORS ==================
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Accept, Authorization, X-Usuario-Id');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Content-Type: application/json; charset=utf-8');

// Preflight: el navegador manda OPTIONS antes de PUT/PATCH/DELETE/POST con JSON
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ================== CONEXIÓN A MYSQL ==================
$host   = 'localhost';
$port   = '3307';      // puerto de MySQL en tu XAMPP
$dbname = 'tab1_db';
$user   = 'root';
$pass   = '';

try {
    $pdo = new PDO(
        "mysql:host=$host;port=$port;dbname=$dbname;charset=utf8mb4",
        $user,
        $pass,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );
} catch (PDOException $e) {
    responder(500, ['ok' => false, 'error' => 'No se pudo conectar a MySQL: ' . $e->getMessage()]);
}

// ================== AYUDANTES ==================

/** Responde JSON con un código HTTP y termina. */
function responder(int $codigo, array $cuerpo): void
{
    http_response_code($codigo);
    echo json_encode($cuerpo, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Lee el cuerpo JSON de la petición. Si no es JSON válido responde 400. */
function leerJson(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) {
        return [];
    }
    $datos = json_decode($raw, true);
    if (!is_array($datos)) {
        responder(400, ['ok' => false, 'error' => 'El cuerpo de la petición no es un JSON válido.']);
    }
    return $datos;
}

/** Lee una cabecera HTTP sin importar mayúsculas/minúsculas. */
function cabecera(string $nombre): ?string
{
    $clave = 'HTTP_' . strtoupper(str_replace('-', '_', $nombre));
    if (!empty($_SERVER[$clave])) {
        return $_SERVER[$clave];
    }
    if (function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            if (strcasecmp($k, $nombre) === 0) {
                return $v;
            }
        }
    }
    return null;
}
