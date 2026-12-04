# FitHábitos 3.0

App móvil **context-aware** para registrar hábitos, entrenamientos y diario personal.
Funciona sin internet, sincroniza con un servidor propio al reconectar y cambia su
comportamiento según **dónde estás** (GPS y geocercas), **si hay conexión** y **la hora**.

Proyecto del curso, iniciado en septiembre de 2026 y desarrollado en versiones (1.0 → 2.0 → 2.1 → 3.0).

![Arquitectura](docs/arquitectura.png)

---

## 1. Tecnologías

| Capa | Tecnología | Versión |
| --- | --- | --- |
| Interfaz | Ionic Framework (`@ionic/angular`) | 9 |
| Framework | Angular (NgModules, zoneless) + TypeScript | 22.3 |
| Nativo | Capacitor (Android) | 8.6.3 |
| Mapas | Leaflet + tiles de OpenStreetMap | 1.9 |
| Gráficas | d3 | 7.9 |
| BD local | `@capacitor-community/sqlite` + `sql.js` (web) | 8.1 / 1.12.0 |
| API REST | PHP 8 en XAMPP (Apache, puerto 8080) | — |
| API GraphQL | Node.js + GraphQL Yoga (puerto 4000) | — |
| BD remota | MySQL (puerto 3307, base `tab1_db`) | — |
| Pruebas | `node --test` (unitarias), Playwright (integración) | — |

## 2. Cómo cumple cada requisito

| Requisito | Dónde está |
| --- | --- |
| Ionic + Angular + TypeScript | Todo `src/app` |
| Navegación | `app-routing.module.ts` (12 rutas, carga diferida) + `guards/` (sin sesión → `/login`) |
| Persistencia local | `services/datos.service.ts` (localStorage), `services/bd-local.service.ts` (SQLite), `photo.service.ts` (Filesystem + Preferences) |
| CRUD | Pantalla **Hábitos** → `services/habitos-repo.service.ts` → `GET/POST/PUT/PATCH/DELETE /habitos`; geocercas y lugares también se crean, editan y borran |
| Arquitectura cliente-servidor | App Android ⇄ PHP/Node en la PC ⇄ MySQL (diagrama arriba) |
| API REST | `fithabitos_api/v1` (ver `docs/API_REST.md`) y `tab1_api` (login, registro, perfil, sync) |
| Base de datos remota | MySQL: `fh_habitos`, `registros_dia`, `auditoria`, usuarios |
| Trabajo offline | `DatosService`: todo se guarda primero en el teléfono y queda "pendiente" |
| Recuperación de conexión | `services/conexion.service.ts`: escucha `online`/Network y reintenta solo (5, 10, 20, 30 s); al volver, `sync.php` sube los pendientes |
| Multimedia | Cámara y galería para la foto de perfil, editor de fotos (`editor-foto/`), sonidos y vibración (`sonidos.service.ts`, Haptics) |
| Geolocalización | **Dónde entreno** (`lugares/`, `ubicacion.service.ts`): GPS real + mapa Leaflet |
| Sensor | **Contador de pasos** (`movimiento/`): acelerómetro con `@capacitor/motion` |
| Comportamiento según contexto | **Modo según contexto** (`contexto/`, `services/reglas-contexto.ts`): reglas R1–R3 con zona, red y hora; **Geocercas** (`geocercas/`) definen la zona |
| Manejo de permisos | Ubicación (`ubicacion.service.ts`: revisa, explica, pide; si se niega lleva a Ajustes y ofrece Reintentar), cámara/fotos, Bluetooth y movimiento (este último solo lo pide iPhone) |
| Manejo de errores | Interceptores HTTP (`api.interceptor.ts`) con `timeout` y `catchError`, avisos de servidor caído, validaciones con mensajes, `JSON.parse` dentro de `try` |
| Pruebas | `pruebas/*.test.ts` (14 unitarias) + evidencias en `evidencia/` |
| Bitácora de IA | `docs/BITACORA_IA.md` |

## 3. Estructura del proyecto

```
src/app/
├── login/  inicio/  habitos/  progreso/  perfil/  editor-foto/   ← pantallas base
├── lugares/        geolocalización + mapa
├── geocercas/      editor de vallas sobre el mapa
├── movimiento/     acelerómetro (pasos)
├── contexto/       modo según contexto
├── base-local/     SQLite + GraphQL
├── origen-datos/   IP y puertos del servidor
├── guards/         protección de rutas
├── compartido/     avisos de conexión y ventanas de error de peticiones
└── services/       lógica: datos, conexión, reglas, geocercas, sensores, API
pruebas/            pruebas unitarias (node --test)
php/tab1_api/       sync.php (y el resto de la API PHP en servidor/)
docs/               arquitectura, API REST, sincronización, bitácora de IA
android/            proyecto nativo (Android Studio)
```

## 4. Instalación y ejecución

**Requisitos:** Node 22.22+ · Ionic CLI (`npm i -g @ionic/cli`) · Android Studio · XAMPP.

### Servidor
1. Copia las carpetas `tab1_api` y `fithabitos_api` a `C:\xampp\htdocs\`.
2. En phpMyAdmin importa los `.sql` en la base `tab1_db` (puerto 3307).
3. Enciende **Apache** y **MySQL** en XAMPP.
4. (Opcional) GraphQL: `cd api-graphql && npm install && npm start` → `http://localhost:4000/graphql`.

### App
```bash
npm ci                    # instala las versiones exactas del lockfile
ionic serve               # en el navegador
npm run pruebas           # 14 pruebas unitarias
ionic build
npx cap sync android
npx cap open android      # Build → Generate APKs
```

En el login, campo **Servidor**: `10.0.2.2:8080` en el emulador o `IP-de-tu-PC:8080` en un celular.
El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`.

## 5. Reglas de contexto

Se revisan en orden y gana la primera que se cumple:

| Regla | Condición | Qué cambia en la app |
| --- | --- | --- |
| R1 · Gimnasio en línea | En zona de entreno + con internet | Modo gimnasio, check-in que sincroniza al momento |
| R2 · Gimnasio sin conexión | En zona de entreno + sin internet | Modo gimnasio, el check-in queda pendiente |
| R3 · Descanso | Noche (21:00–5:59) | Silencia sonidos y sugiere descansar |
| — · Normal | Ninguna | Comportamiento normal |

"Zona de entreno" = dentro de una geocerca **activa** o a menos de 150 m de un lugar guardado.

## 6. Seguridad (auditoría v2.1)

- Dependencias de producción sin vulnerabilidades conocidas (`npm audit --omit=dev` → 0).
- `allowBackup="false"` en Android.
- GraphQL con `NODE_ENV=production`: errores enmascarados, CORS limitado y GraphiQL apagado.
- Pendiente recomendado: token de sesión en `sync.php`.

## 7. Desarrollo con IA

Parte del código se generó con Claude (Anthropic) y se verificó con pruebas,
ejecución en el emulador y revisión manual. Detalle por tarea, errores de la IA y cómo
se corrigieron: [`docs/BITACORA_IA.md`](docs/BITACORA_IA.md).

## Autora

Valeria Carmona Quijada · 9C · Programacion para Moviles II · Fued Alejandro Majul Ramirez
