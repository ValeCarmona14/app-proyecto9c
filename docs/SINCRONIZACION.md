# Sincronización local y remota — FitHábitos

La app sigue la estrategia **"primero local, luego el servidor"** (*offline first*): todo se guarda primero en el teléfono, y el servidor se actualiza cuando hay conexión.

![Diagrama del proceso de sincronización](Diagrama_sincronizacion.png)

## Requisitos y dónde se cumplen

| Requisito | Implementación |
|---|---|
| Persistencia local | `localStorage`: `fh_habitos_api_<usuario>` (copia de los hábitos) y `fh_habitos_cola_<usuario>` (cola de cambios). El calendario usa `fh_datos_<usuario>`. |
| Consulta remota | `GET /habitos` en `HabitosRepositorio.consultarRemoto()`. Al entrar se muestra lo local al instante y luego se actualiza con el servidor. |
| Sincronización | `HabitosRepositorio.sincronizar()`: manda la cola en orden (POST, PUT, PATCH, DELETE) y luego vuelve a consultar. El calendario sincroniza con `sync.php`. |
| Pérdida de internet | `ConexionService` escucha el evento `offline`. Los cambios se siguen guardando en el teléfono y quedan en la cola. |
| Recuperación de conexión | Evento `online` del sistema + ping al servidor (`GET /ping`). Si el servidor no responde, reintenta solo a los 5, 10, 20 y 30 s. Al recuperar, emite `recuperada$` y se sube la cola automáticamente. |
| Estado visual offline/online | Banda superior en toda la app (roja: sin internet; ámbar: servidor no responde; verde: conexión recuperada), tarjeta de estado en Mis hábitos y etiqueta "Por subir" en cada hábito pendiente. |
| Diagrama | `docs/Diagrama_sincronizacion.png` |

## Estados de conexión

| Estado | Cuándo | Qué ve el usuario |
|---|---|---|
| En línea | Hay red y el servidor responde | Sin banda; tarjeta verde "En línea · Sincronizado" |
| Sin internet | El teléfono no tiene red (modo avión) | Banda roja "Sin conexión · modo offline" con los cambios guardados |
| Servidor no disponible | Hay red, pero XAMPP no responde | Banda ámbar con la cuenta regresiva del reintento y el botón "Reintentar" |
| Conexión recuperada | Se pasa a "en línea" | Banda verde "Subiendo N cambio(s)…" y luego "Todo sincronizado" |

## Decisiones importantes

- **Ids temporales:** un hábito creado sin internet recibe un id negativo (`-1791864...`). Cuando el POST responde, se reemplaza por el id real de MySQL.
- **Compactación de la cola:** si creas un hábito sin internet y luego lo editas, solo se manda un POST con los datos finales. Si lo borras antes de subirlo, nunca llega al servidor.
- **Errores:** sin respuesta o error 5xx detiene la sincronización y se reintenta después. Un 400 o 404 significa que el servidor rechazó ese cambio, así que se descarta y se avisa al usuario para no atorar la cola.
- **Conflictos:** gana el último cambio que llega al servidor. Al consultar, se respetan los cambios locales que aún están en la cola.

## Archivos

| Archivo | Función |
|---|---|
| `services/conexion.service.ts` | Estado de la conexión, ping y reintentos automáticos |
| `services/habitos-repo.service.ts` | Copia local, cola de cambios y sincronización de hábitos |
| `compartido/aviso-conexion.component.*` | Banda de estado visible en toda la app |
| `services/datos.service.ts` | Sincronización del calendario (ahora también al recuperar la conexión) |
| `habitos/habitos.page.*` | Pantalla con tarjeta de estado y marcas "Por subir" |
| `fithabitos_api/v1/index.php` | Nueva ruta `GET /ping` |
