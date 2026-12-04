<?php
// ============================================================
//  perfil.php — leer y editar los datos del usuario.
//  Va en htdocs/tab1_api/ junto a login.php, register.php y db.php.
//  Usa el mismo db.php (CORS + conexión), así que la app lo llama
//  con la IP y el puerto que tengas en "Origen de datos".
//
//  Petición (POST, JSON):
//    { "accion": "obtener",    "id": 5 }
//    { "accion": "actualizar", "id": 5, "email": "...", "fname": "...",
//      "lname": "...", "phone": "...", "address": "...",
//      "twitter": "...", "facebook": "...", "gplus": "...",
//      "password_actual": "...", "password_nueva": "...",   (opcional)
//      "foto": "perfil/foto_usuario_5.jpg" | null,          (opcional)
//      "foto_meta": { ...resumen EXIF... } | null }          (opcional)
//
//  La FOTO se guarda en el teléfono. Aquí solo guardamos el nombre
//  del archivo y un resumen de su metadata (leída con exifr).
// ============================================================
require __DIR__ . '/db.php';

$in     = leerJson();
$accion = (string)($in['accion'] ?? 'obtener');
$id     = (int)($in['id'] ?? 0);

if ($id <= 0) {
    echo json_encode(['ok' => false, 'error' => 'Falta el id del usuario.']);
    exit;
}

/** Busca al usuario y lo regresa sin la contraseña. */
function usuarioPorId(PDO $pdo, int $id): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM usuarios WHERE id = ?');
    $stmt->execute([$id]);
    $u = $stmt->fetch();
    if (!$u) return null;
    unset($u['password']);
    if (isset($u['foto_meta']) && is_string($u['foto_meta'])) {
        $u['foto_meta'] = json_decode($u['foto_meta'], true);
    }
    return $u;
}

/** Texto limpio y con un largo máximo. */
function texto($valor, int $max = 255): string
{
    return mb_substr(trim((string)($valor ?? '')), 0, $max);
}

try {
    // ¿Ya se corrió perfil_usuarios.sql? (agrega las columnas de la foto)
    $columnas = array_column($pdo->query('SHOW COLUMNS FROM usuarios')->fetchAll(), 'Field');
    $conFoto  = in_array('foto', $columnas, true) && in_array('foto_meta', $columnas, true);

    // ---------------- OBTENER ----------------
    if ($accion === 'obtener') {
        $u = usuarioPorId($pdo, $id);
        if (!$u) {
            echo json_encode(['ok' => false, 'error' => 'Ese usuario no existe.']);
            exit;
        }
        echo json_encode(['ok' => true, 'usuario' => $u], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // ---------------- ACTUALIZAR ----------------
    if ($accion !== 'actualizar') {
        echo json_encode(['ok' => false, 'error' => 'Acción no válida. Usa "obtener" o "actualizar".']);
        exit;
    }

    $stmt = $pdo->prepare('SELECT * FROM usuarios WHERE id = ?');
    $stmt->execute([$id]);
    $actual = $stmt->fetch();
    if (!$actual) {
        echo json_encode(['ok' => false, 'error' => 'Ese usuario no existe.']);
        exit;
    }

    // ---- email: obligatorio, válido y que no sea de otra cuenta ----
    $email = strtolower(texto($in['email'] ?? $actual['email']));
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        echo json_encode(['ok' => false, 'error' => 'El email no es válido.']);
        exit;
    }
    $stmt = $pdo->prepare('SELECT id FROM usuarios WHERE email = ? AND id <> ?');
    $stmt->execute([$email, $id]);
    if ($stmt->fetch()) {
        echo json_encode(['ok' => false, 'error' => 'Ese email ya lo usa otra cuenta.']);
        exit;
    }

    $sets   = ['email = ?'];
    $params = [$email];

    // ---- datos personales (los mismos campos que register.php) ----
    foreach (['fname', 'lname', 'phone', 'address', 'twitter', 'facebook', 'gplus'] as $campo) {
        if (array_key_exists($campo, $in)) {
            $sets[]   = "$campo = ?";
            $params[] = texto($in[$campo]);
        }
    }

    // ---- contraseña: solo si escribió una nueva, y pidiendo la actual ----
    $nueva = (string)($in['password_nueva'] ?? '');
    if ($nueva !== '') {
        if (!password_verify((string)($in['password_actual'] ?? ''), $actual['password'])) {
            echo json_encode(['ok' => false, 'error' => 'La contraseña actual no es correcta.']);
            exit;
        }
        if (mb_strlen($nueva) < 6) {
            echo json_encode(['ok' => false, 'error' => 'La contraseña nueva debe tener mínimo 6 caracteres.']);
            exit;
        }
        $sets[]   = 'password = ?';
        $params[] = password_hash($nueva, PASSWORD_DEFAULT);
    }

    // ---- foto (vive en el teléfono; aquí solo su nombre y su metadata) ----
    if ($conFoto && array_key_exists('foto', $in)) {
        $foto = $in['foto'] ? texto(basename((string)$in['foto'])) : null;
        $meta = ($foto && isset($in['foto_meta']) && is_array($in['foto_meta']))
            ? json_encode($in['foto_meta'], JSON_UNESCAPED_UNICODE)
            : null;
        $sets[]   = 'foto = ?';
        $params[] = $foto;
        $sets[]   = 'foto_meta = ?';
        $params[] = $meta;
    }

    $params[] = $id;
    $pdo->prepare('UPDATE usuarios SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($params);

    echo json_encode([
        'ok'      => true,
        'usuario' => usuarioPorId($pdo, $id),
        'aviso'   => $conFoto ? null : 'Faltan las columnas de la foto: corre perfil_usuarios.sql en phpMyAdmin.',
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Error en el servidor: ' . $e->getMessage()]);
}
