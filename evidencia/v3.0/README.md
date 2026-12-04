# Evidencias de pruebas · FitHábitos 3.0 (3 dic 2026)

| Prueba | Cómo se corre | Resultado | Archivo |
| --- | --- | --- | --- |
| 14 pruebas unitarias (reglas de contexto y geocercas) | `npm run pruebas` | 14/14 ✔ | `resultado_unitarias.txt` |
| Compilación de producción | `ionic build` | ✔ sin advertencias · 843 kB inicial | — |
| Integración: login obligatorio, 12 pantallas, ruta inexistente, modo offline | `node pruebas/e2e/integracion.js` | 15/15 ✔ · 0 errores de consola · 0 desbordes | `resultado_integracion.json`, `pantallas/` |
| Geocercas: crear, validar mínimo 3 nodos, desactivar, efecto en contexto, guardado | `node pruebas/e2e/geocercas.js` | ✔ | `geocercas/` |
| Reglas de contexto: R1, R2, R3 y normal | `node pruebas/e2e/contexto.js` | ✔ | `contexto/` |
| Offline + recuperación de conexión: guardar sin red, reconectar, subir a sync.php | `node pruebas/e2e/reconexion.js` | ✔ la geocerca llegó a sync.php, 0 pendientes | `resultado_reconexion.txt`, `reconexion/` |
| Pruebas manuales en emulador: GPS, acelerómetro, cámara, permisos | Android Studio | [Llenar con tus capturas] | [tus capturas] |

El aviso naranja "El servidor no responde" en las capturas de `pantallas/` es esperado:
durante esa prueba no había servidor PHP encendido. En la prueba de reconexión el servidor
se simuló para comprobar qué envía la app.
