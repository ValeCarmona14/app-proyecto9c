# FitHábitos · API GraphQL (Node.js)

Endpoint GraphQL que se conecta a la base **tab1_db** de phpMyAdmin (XAMPP) y trabaja con las tablas **fh_habitos** y **auditoria**. La app FitHábitos lo usa para subir a MySQL los cambios que hizo en SQLite, también los que se hicieron sin internet.

## Instalación (aparte de la app)

1. Enciende **MySQL** en XAMPP.
2. En phpMyAdmin → `tab1_db` → pestaña **SQL**, pega el contenido de `sql/auditoria.sql` y presiona **Continuar**. Si se te olvida, el servidor crea la tabla solo al arrancar.
3. En esta carpeta ejecuta:
   ```
   npm install
   npm start
   ```
4. Abre `http://localhost:4000/graphql` en el navegador. Se abre **GraphiQL**, donde puedes probar consultas.

Si tu MySQL no usa el puerto 3307 o tiene contraseña, cámbialo en `src/config.js`.

## Esquema

| Operación | Tipo | Qué hace |
|---|---|---|
| `ping` | Query | Responde `pong` si el servidor y MySQL están vivos |
| `habitos(pagina, por_pagina, usuario_id)` | Query | Hábitos paginados |
| `todosLosHabitos` | Query | Todos los hábitos (la app los usa para actualizar SQLite) |
| `habito(id)` | Query | Un hábito |
| `auditoria(pagina, por_pagina, registro_id)` | Query | Bitácora de cambios, del más reciente al más antiguo |
| `crearHabito(datos)` | Mutation | INSERT + registro en auditoría (en una transacción) |
| `actualizarHabito(id, datos)` | Mutation | UPDATE + auditoría |
| `eliminarHabito(id)` | Mutation | DELETE + auditoría |
| `sincronizar(operaciones)` | Mutation | Aplica en orden los cambios que el teléfono guardó sin internet |

Cada cambio va en una **transacción** junto con su fila en `auditoria`: si algo falla, no se guarda ninguno de los dos.

## Consultas de ejemplo (pégalas en GraphiQL)

```graphql
{
  habitos(pagina: 1, por_pagina: 3) {
    total
    total_paginas
    items { id nombre categoria meta_diaria unidad usuario_id }
  }
}
```

```graphql
mutation {
  crearHabito(datos: { usuario_id: "7", nombre: "Leer", categoria: mental, meta_diaria: 20, unidad: "minutos" }) {
    id nombre creado_en
  }
}
```

```graphql
{
  auditoria(por_pagina: 5) {
    items { id registro_id accion origen dispositivo fecha }
  }
}
```

## SQLite con el paquete `sqlite3`

```
npm run probar-sqlite
```

Toma `sql/fh_habitos.sql` (exportado de phpMyAdmin) y lo usa como **primera carga** de una base SQLite (`datos-local.sqlite`) con el paquete `sqlite3`. Es la misma conversión que hace la app en el celular.

## Desde el celular

Al arrancar, el servidor muestra la IP de tu compu, por ejemplo `http://192.168.1.50:4000/graphql`. En la app, esa IP se toma de **Origen de datos** y el puerto (4000) se cambia con el engrane de la pantalla *Base local*. Si el celular no conecta, permite Node.js en el **Firewall de Windows**.

## Modo producción (auditoría v2.1)

Por defecto el servidor arranca en **modo clase**: GraphiQL abierto, CORS `*` y errores reales.
Para un despliegue real:

```bash
NODE_ENV=production CORS_ORIGENES="capacitor://localhost,http://localhost" npm start
```

En Windows PowerShell: `$env:NODE_ENV="production"; npm start`

Así se apaga GraphiQL, solo los orígenes de la lista pueden llamar y los errores
se muestran como "Unexpected error." (no se filtran nombres de tablas ni SQL).
