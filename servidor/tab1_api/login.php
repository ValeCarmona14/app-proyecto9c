<?php
require __DIR__ . '/db.php';

$in = leerJson();

$email    = trim($in['email'] ?? '');
$password = $in['password'] ?? '';

if ($email === '' || $password === '') {
    echo json_encode(['ok' => false, 'error' => 'Escribe tu email y contraseña.']);
    exit;
}

// ---- buscar usuario ----
$stmt = $pdo->prepare('SELECT * FROM usuarios WHERE email = ?');
$stmt->execute([$email]);
$usuario = $stmt->fetch();

if (!$usuario || !password_verify($password, $usuario['password'])) {
    echo json_encode(['ok' => false, 'error' => 'Email o contraseña incorrectos.']);
    exit;
}

// nunca devolvemos el hash de la contraseña al cliente
unset($usuario['password']);

echo json_encode(['ok' => true, 'usuario' => $usuario]);
