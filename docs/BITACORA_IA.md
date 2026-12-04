# Bitácora de desarrollo impulsado por IA · FitHábitos

**Herramienta:** Claude (Anthropic), en conversación, con acceso a una copia del proyecto.
**Forma de trabajo:** yo daba la instrucción de la tarea y el contexto real (carpetas,
puertos de XAMPP, tablas de MySQL, errores que me salían). La IA proponía código y
documentación. Yo lo copiaba a `C:\agente\Proyecto9c`, lo probaba en web (`ionic serve`)
y en el emulador, y regresaba los errores hasta que funcionaba.

**Regla que seguí:** ningún código de la IA se dio por bueno solo por leerlo. Se aceptó
cuando compilaba, pasaba sus pruebas y funcionaba en el emulador.

---

## Resumen por tarea

| # | Fecha | Tarea | Qué generó la IA | Cómo lo verifiqué | Problema encontrado y corrección |
| --- | --- | --- | --- | --- | --- |
| 0 | Sep 2026 | Proyecto base (login, hábitos, progreso, perfil, multimedia, BLE) |La gran mayoría fue contruida gracias a la Inteligencia Artifical, la parte que hice yo fue más que nada el diseño y algunos endpoints.
| 1 | 08 Oct | Cliente móvil conectado a servicio web | Análisis de la arquitectura, diseño REST (GET/POST/PUT/PATCH/DELETE), `FitHabitosApiService` con `HttpClient` e interceptor | Probar cada endpoint desde la app y revisar las respuestas JSON | En el APK `localhost` apunta al celular, no a XAMPP → URL configurable en **Origen de datos** + `cleartext` |
| 2 | 22 Oct – 04 Nov | Geolocalización real (Dónde entreno) | `lugares/`, `ubicacion.service.ts`, mapa Leaflet, guardar lugares con tipo `ubicacion` | Emulador: Extended controls → Location; permiso aceptado y negado | El mapa usaba tiles de CARTO y salía **"API KEY REQUIRED"** → se cambió a OpenStreetMap |
| 3 | Nov | SQLite + endpoint GraphQL | `base-local/`, `bd-local.service.ts`, `sync-graphql.service.ts`, servidor `api-graphql` | Crear, editar y borrar hábitos en SQLite y verlos en MySQL / GraphiQL | El ejemplo del profe usaba tablas de ventas y auditoría; se adaptó a mi tabla real `fh_habitos`. `sql.js 1.15` daba `LinkError` → se fijó `1.12.0` |
| 4 | 05 Nov | Versión 2.0 (documento) | Documento de la versión | Revisión de cada sección contra la app | — |
| 5 | 17 Nov | Sensor: acelerómetro | `movimiento/`, `movimiento.service.ts`, sesiones tipo `pasos` | Emulador: Virtual sensors, mover el teléfono y ver que cuenta | (No fue error de la IA) los cambios no aparecían en el emulador por el APK viejo instalado → desinstalar, Clean Project y volver a sincronizar |
| 6 | 21 Nov | Reglas según contexto | `reglas-contexto.ts` (función pura `decidir()`), `contexto.service.ts`, pantalla `contexto/`, aviso en Inicio | 7 pruebas unitarias + simulador de la pantalla + Playwright | El documento decía que R1 y R3 podían aplicar a la vez; en el código gana la primera → se corrigió el texto. Error de TypeScript en `decision` → `decision!:` |
| 7 | 22 Nov | Geocercas (prompt del profe) | `geocercas/`, `geocercas-geo.ts` (punto en polígono, área, perímetro), `geocercas.service.ts` | 7 pruebas unitarias + Playwright (crear, validar, desactivar, contexto) | Al tocar rápido el mapa hacía zoom en vez de poner nodos → se desactiva el zoom con doble toque mientras se dibuja |
| 8 | 26 Nov | Integración final y auditoría (v2.1) | Revisión de seguridad, actualización de dependencias, limpieza, pruebas de integración | Build, 14 pruebas, recorrido de 11 pantallas, `npm audit`, APK en emulador | Sugirió borrar `package-lock.json`; subieron 56 paquetes y se rompieron las gráficas de Progreso → se restauró el lockfile (ver abajo) |
| 9 | 03 Dic | Versión 3.0 | README técnico, diagrama de arquitectura, esta bitácora, script `npm run pruebas` | Revisar cada afirmación del README contra el código; build y pruebas | El README decía que el sensor pedía permiso en Android; solo lo pide iPhone → corregido |

---

## Prompts representativos

**Geocercas (prompt del profe, tal cual):**
> se implementa leafmap como motor de mapas conectado a la ubicación del móvil, requerimos una pantalla
> donde el usuario pueda crear relaciones de nodos conectados en el mapa para crear geofences, el panel
> debe de permitir crear la valla perimetral, darle una etiqueta y color, estas deben ser visibles sobre
> el mapa actual y poder activar y desactivar según la selección del usuario

**Reglas de contexto:**
> Crear reglas para que el comportamiento de la aplicación cambie dependiendo del contexto…

**Auditoría:**
> Realizar la integración final del sistema y auditar técnicamente el código desarrollado con apoyo de IA…

[Agrega aquí capturas de tus conversaciones si el profe las pide]

---

## El error más importante de la IA (v2.1)

Al actualizar Angular salió un conflicto `ERESOLVE`. La IA sugirió:

```bash
rm -rf node_modules package-lock.json
npm install
```

Compiló y las 14 pruebas pasaron, pero el recorrido de pantallas mostró que Progreso fallaba:

```text
ERROR TypeError: ...transition is not a function
```

Sin lockfile, npm subió **56 paquetes** que nadie pidió, entre ellos d3 7.9.2, que cambió
cómo se empaqueta `d3-transition`. Se restauró el lockfile original y solo se actualizaron
los 16 paquetes necesarios. Desde entonces instalo con `npm ci`.

**Aprendizaje:** las pruebas unitarias no lo detectaron; lo detectó probar la app completa.
Por eso cada entrega incluye recorrido de pantallas y prueba en emulador.

---

## Cómo verifiqué el código generado

1. **Compilar** en modo producción (`ionic build`): sin errores ni advertencias.
2. **Pruebas unitarias** de la lógica pura (`npm run pruebas`): reglas de contexto y geometría de geocercas.
3. **Pruebas de integración** con Playwright: cada pantalla abre sin errores de consola ni desborde.
4. **Emulador**: GPS simulado, sensores virtuales, modo avión para probar offline y reconexión.
5. **Base de datos**: revisar en phpMyAdmin que lo sincronizado llegó a MySQL.
6. **Revisión manual**: leer el código, buscar riesgos (`innerHTML`, `JSON.parse` sin `try`, suscripciones sin cerrar).
7. **`npm audit`** para dependencias con vulnerabilidades.

## Lo que la IA no sabía y tuve que darle

- La red del emulador (`10.0.2.2`) y los puertos de mi XAMPP (`8080`, MySQL `3307`).
- Mis tablas reales (`fh_habitos`, `registros_dia`) en lugar de las del ejemplo.
- Que yo trabajo en una sola carpeta (`Proyecto9c`) y entrego zips de `android`, `src` y `package.json`.
- Los errores de mi compu: `ECONNRESET` de npm (cambiar de red), Gradle "Could not move temporary workspace".

## Pendientes conscientes

- `sync.php` todavía confía en el `usuario_id` que manda la app. El token Bearer se diseñó en octubre pero no se implementó.
- `appId` sigue siendo el de la plantilla; cambiarlo crearía otra app en el teléfono.

## Reflexión

De este proyecto me llevo muchos aprendizajes, entedí la importancia de realizar las cosas bien desde el incio con una buena estrcutura, aún y cuando usamos IA, es necesario saber plasmar bien tus ideas en el prompt para optimar tiempo y tokens. Me agradó mucho trabjar en este proyecto.
