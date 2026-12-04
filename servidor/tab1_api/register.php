<?php
require __DIR__ . '/db.php';

$in = leerJson();

// ---- validaciones básicas ----
$email    = trim($in['email'] ?? '');
$password = $in['password'] ?? '';

if ($email === '' || $password === '') {
    echo json_encode(['ok' => false, 'error' => 'El email y la contraseña son obligatorios.']);
    exit;
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    echo json_encode(['ok' => false, 'error' => 'El email no es válido.']);
    exit;
}

// ---- ¿ya existe el email? ----
$stmt = $pdo->prepare('SELECT id FROM usuarios WHERE email = ?');
$stmt->execute([$email]);
if ($stmt->fetch()) {
    echo json_encode(['ok' => false, 'error' => 'Ese email ya está registrado.']);
    exit;
}

// ---- hash seguro de la contraseña ----
$hash = password_hash($password, PASSWORD_DEFAULT);

// ---- insertar ----
$sql = 'INSERT INTO usuarios
        (email, password, twitter, facebook, gplus, fname, lname, phone, address)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';

$stmt = $pdo->prepare($sql);
$stmt->execute([
    $email,
    $hash,
    trim($in['twitter']  ?? ''),
    trim($in['facebook'] ?? ''),
    trim($in['gplus']    ?? ''),
    trim($in['fname'] ?? $in['nombre'] ?? ''),
    trim($in['lname']    ?? ''),
    trim($in['phone']    ?? ''),
    trim($in['address']  ?? ''),
]);

echo json_encode(['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
