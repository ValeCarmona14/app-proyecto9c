// ============================================================
//  Configuración de la conexión. Cambia aquí si tu XAMPP es distinto.
//  (También se puede con variables de entorno: DB_HOST, DB_PORT...)
// ============================================================
module.exports = {
  // MySQL / MariaDB de XAMPP (phpMyAdmin)
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3307), // tu phpMyAdmin dice "Servidor: 127.0.0.1:3307"
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',   // XAMPP viene sin contraseña
    database: process.env.DB_NAME || 'tab1_db',
  },
  // Puerto donde escucha el servidor GraphQL
  puerto: Number(process.env.PORT || 4000),
  // Producción: NODE_ENV=production → errores genéricos, sin GraphiQL y
  // CORS solo para los orígenes de CORS_ORIGENES (separados por coma).
  produccion: process.env.NODE_ENV === 'production',
  origenes: (process.env.CORS_ORIGENES || 'http://localhost,capacitor://localhost,http://localhost:8100')
    .split(',').map(o => o.trim()).filter(Boolean),
};
