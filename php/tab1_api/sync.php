<?php
// ============================================================
//  sync.php  — recibe los cambios del teléfono y le regresa
//  los que hizo en otros dispositivos.
//  Va en htdocs/tab1_api/ junto a login.php, register.php y db.php
//  Usa tu mismo db.php, así que NO hay que configurar nada.
//
//  CAMBIO (geocercas): se agregó el tipo 'geocercas' (fecha 'global'):
//  [{ id, nombre, color, nodos: [{lat, lng}, ...], activa, ... }].
//  CAMBIO (sensores): se agregó el tipo 'pasos' (contador con el
//  acelerómetro): { total, distancia, sesiones: [...] }.
//  CAMBIO (geolocalización): se agregó el tipo 'ubicacion' a la
//  lista de tipos válidos. Su contenido es un arreglo de lugares:
//  [{ "id": "...", "lat": 19.432608, "lng": -99.133209,
//     "precision": 14, "hora": 1792696575773, "nota": "Gym" }]
// ============================================================
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

require __DIR__ . '/db.php';   // aquí viene $pdo (la conexión)

$in        = json_decode(file_get_contents('php://input'), true) ?? [];
$uid       = isset($in['usuario_id']) ? (string)$in['usuario_id'] : '';
$desde     = isset($in['desde']) ? (int)$in['desde'] : 0;
$registros = isset($in['registros']) && is_array($in['registros']) ? $in['registros'] : [];

if ($uid === '') {
    echo json_encode(['ok' => false, 'error' => 'Falta usuario_id']);
    exit;
}

$ahora = (int) round(microtime(true) * 1000);

/** Valida que cada lugar tenga coordenadas reales antes de guardarlo. */
function lugaresValidos($lista): bool {
    if (!is_array($lista)) return false;
    foreach ($lista as $l) {
        $lat = $l['lat'] ?? null;
        $lng = $l['lng'] ?? null;
        if (!is_numeric($lat) || !is_numeric($lng)) return false;
        if ($lat < -90 || $lat > 90 || $lng < -180 || $lng > 180) return false;
    }
    return true;
}

try {
    // 1) Guardar lo que llega. Solo se sobreescribe si lo que llega es más reciente.
    //    (El orden importa: 'actualizado' va al final.)
    $stmt = $pdo->prepare(
        "INSERT INTO registros_dia (usuario_id, fecha, tipo, contenido, actualizado, recibido)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           contenido   = IF(VALUES(actualizado) > actualizado, VALUES(contenido), contenido),
           recibido    = IF(VALUES(actualizado) > actualizado, VALUES(recibido), recibido),
           actualizado = GREATEST(actualizado, VALUES(actualizado))"
    );
    $tiposValidos = ['habitos', 'entreno', 'diario', 'habitos_lista', 'ubicacion', 'pasos', 'geocercas'];

    foreach ($registros as $r) {
        $fecha = substr((string)($r['fecha'] ?? ''), 0, 10);
        $tipo  = (string)($r['tipo'] ?? '');
        if ($fecha === '' || !in_array($tipo, $tiposValidos, true)) continue;
        if ($tipo === 'ubicacion' && !lugaresValidos($r['contenido'] ?? null)) continue;
        $stmt->execute([
            $uid,
            $fecha,
            $tipo,
            json_encode($r['contenido'] ?? null, JSON_UNESCAPED_UNICODE),
            (int)($r['actualizado'] ?? 0),
            $ahora,
        ]);
    }

    // 2) Regresar lo que el servidor recibió después de la última sincronización
    $stmt = $pdo->prepare(
        'SELECT fecha, tipo, contenido, actualizado
         FROM registros_dia WHERE usuario_id = ? AND recibido > ?'
    );
    $stmt->execute([$uid, $desde]);

    $salida = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $fila) {
        $fila['contenido']   = json_decode($fila['contenido'], true);
        $fila['actualizado'] = (int)$fila['actualizado'];
        $salida[] = $fila;
    }

    echo json_encode(['ok' => true, 'ahora' => $ahora, 'registros' => $salida], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    echo json_encode(['ok' => false, 'error' => 'Error en el servidor: ' . $e->getMessage()]);
}
