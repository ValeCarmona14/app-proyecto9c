# Geolocalización en FitHábitos: "Guardar dónde entrenaste"

FitHábitos obtiene la ubicación real del teléfono con `@capacitor/geolocation`, la muestra en coordenadas y permite guardar **dónde entrenaste cada día**. Los lugares se dibujan en un mapa (Leaflet + OpenStreetMap). Además, la app te avisa si estás en uno de tus lugares de siempre o a qué distancia está el más cercano.

Cada lugar se guarda como un registro del día con tipo `ubicacion`, igual que los hábitos, el entreno y el diario. Por eso funciona sin internet y se sube a MySQL con `sync.php` en cuanto hay conexión.

```
Botón  ─►  UbicacionService  ─►  @capacitor/geolocation  ─►  GPS del teléfono
                │
                ▼
          DatosService (localStorage, "pendiente")  ─►  sync.php  ─►  MySQL registros_dia (tipo = 'ubicacion')
                │
                ▼
          LugaresPage: coordenadas + mapa Leaflet + historial
```

## Dónde está cada punto de la entrega

| Requisito | Dónde está |
|---|---|
| **Solicitud adecuada de permisos** | `services/ubicacion.service.ts`, en `obtenerConPermiso()`. Primero revisa el permiso (`checkPermissions`). Si falta, muestra una ventana propia que explica **para qué** se usa la ubicación y después pide el permiso del sistema (`requestPermissions`). El permiso solo se pide cuando tocas el botón, nunca al abrir la app. Los permisos están declarados en `android/app/src/main/AndroidManifest.xml` (`ACCESS_FINE_LOCATION` y `ACCESS_COARSE_LOCATION`) y en `ios/App/App/Info.plist`. **No** se pide ubicación en segundo plano. |
| **Obtención de latitud y longitud** | `obtenerPosicion()` llama a `Geolocation.getCurrentPosition()` con alta precisión (GPS) y un límite de 15 s. Si se agota el tiempo, por ejemplo dentro de un gimnasio, lo intenta otra vez con precisión baja (wifi/antenas). |
| **Visualización de coordenadas** | Pantalla **lugares** (`lugares/lugares.page.html`). Muestra latitud y longitud en decimal (6 decimales) y en grados/minutos/segundos, más la precisión en metros, la altitud y la hora de la lectura. También aparecen en la hoja del día, en el panel de Entrenamiento. |
| **Funcionalidad basada en ubicación** | **Guardar dónde entrené hoy:** guarda el punto en el día actual y no permite duplicados a menos de 150 m. **Mapa:** dibuja todos tus lugares (morado) y tu posición actual (azul, con su círculo de precisión). **Cercanía:** calcula la distancia con la fórmula de Haversine y te dice "¡Estás en uno de tus lugares de entreno!" o "Tu lugar más cercano está a 850 m". Si guardas un punto donde ya entrenaste antes, reutiliza el nombre de ese lugar. |
| **Manejo de errores / permisos rechazados** | `traducirError()` convierte los códigos del plugin (`OS-PLUG-GLOC-0003`, `0007`, `0010`…) y los del navegador (1, 2, 3) en mensajes en español. Hay ventanas distintas para el permiso rechazado (explica cómo activarlo en Ajustes), el GPS apagado y la falta de señal (estos dos con **Reintentar**). Además, la pantalla muestra una tarjeta roja con el error y una etiqueta con el estado del permiso. |
| **Sincronización con la API** | `DatosService`: métodos `lugares()`, `guardarLugares()` y `todosLosLugares()`. En `sync.php` se agregó `'ubicacion'` a `$tiposValidos` y una validación de coordenadas (latitud entre -90 y 90, longitud entre -180 y 180). |

## Archivos nuevos o modificados

```
NUEVOS
  src/app/services/ubicacion.service.ts     ← permisos, GPS, errores, distancia
  src/app/lugares/                          ← pantalla "lugares" (coordenadas + mapa + historial)
  php/tab1_api/sync.php                     ← copia actualizada para htdocs
  docs/GEOLOCALIZACION.md                   ← este documento

MODIFICADOS
  src/app/services/datos.service.ts         ← tipo de registro 'ubicacion'
  src/app/inicio/dia/dia.component.*        ← bloque "¿Dónde entrenaste?" en Entrenamiento
  src/app/inicio/inicio.page.*              ← botón del mapa en la barra y en el menú de cuenta
  src/app/app-routing.module.ts             ← ruta /lugares
  src/app/services/iconos.ts                ← iconos map, locate, navigate y warning
  android/app/src/main/AndroidManifest.xml  ← permisos de ubicación
  ios/App/App/Info.plist                    ← texto del permiso en iOS
  angular.json                              ← CSS de Leaflet
  package.json                              ← @capacitor/geolocation, leaflet, @types/leaflet
```

## Cómo instalarlo

1. En la carpeta del proyecto, ejecuta `npm install`. Se instalan `@capacitor/geolocation` y `leaflet`, que ya vienen en `package.json`.
2. Copia `php/tab1_api/sync.php` a `C:\xampp\htdocs\tab1_api\` y reemplaza el anterior. **Este paso es importante:** el `sync.php` viejo ignora el tipo `ubicacion` y los lugares nunca llegarían a MySQL. No hay que cambiar la tabla, porque `tipo` es `VARCHAR(20)`.
3. Ejecuta `ionic build` y luego `npx cap sync android`.
4. Ejecuta `npx cap open android` y en Android Studio presiona ▶ con tu celular conectado.

## Cómo comprobar que se guardó en la base

En phpMyAdmin, dentro de `tab1_db`:

```sql
SELECT fecha, tipo, contenido FROM registros_dia WHERE tipo = 'ubicacion' ORDER BY recibido DESC;
```

Debe aparecer algo así:

```json
[{"id":"152c…","lat":19.432608,"lng":-99.133209,"precision":14,"hora":1792696575773,"nota":"Gym Sport City"}]
```

## Errores que maneja la app

| Situación | Lo que ve el usuario |
|---|---|
| Primera vez (permiso sin pedir) | Ventana "¿Guardamos dónde entrenaste?" con **Ahora no** / **Permitir**, y luego la ventana de Android |
| Toca "Ahora no" | Tarjeta "No diste permiso" con **Reintentar** |
| Rechaza en la ventana de Android | Ventana "Permiso de ubicación desactivado" con los pasos para activarlo en Ajustes, y tarjeta roja |
| Lo rechazó una vez (Android deja volver a preguntar) | La explicación empieza con "Antes no diste permiso…" y se vuelve a pedir |
| Bloqueado para siempre | No se pide de nuevo (Android no lo permite) y se explica cómo activarlo en Ajustes |
| Solo da ubicación aproximada | Funciona, con el aviso "Solo diste ubicación aproximada…" y la etiqueta en amarillo |
| GPS apagado (`OS-PLUG-GLOC-0007`) | "La ubicación está apagada" con **Reintentar** |
| Sin señal o tiempo agotado (`OS-PLUG-GLOC-0010`) | Reintenta solo con precisión baja; si también falla, "No encontramos tu ubicación a tiempo" con **Reintentar** |
| Sin internet | Las coordenadas sí se obtienen (el GPS no usa internet) y el lugar se guarda como "pendiente". El mapa avisa que no puede dibujar el fondo, pero los puntos siguen ahí |

## Guion para el video desde el celular (2–3 min)

Graba con el grabador de pantalla de Android (panel rápido → **Grabar pantalla**).

Antes de grabar, **desinstala la app o borra sus permisos** (Ajustes → Apps → FitHábitos → Permisos → Ubicación → *Preguntar siempre*) para que se vea la primera solicitud.

1. **Permisos.** Abre la app y toca el icono del mapa 🗺️ arriba. Toca **Obtener mi ubicación**. Se ve la explicación propia; toca **Permitir** y luego, en la ventana de Android, *Mientras la app está en uso*. La etiqueta cambia a "Permitida (precisa)".
2. **Coordenadas.** Muestra la latitud, la longitud, la precisión y la hora. Camina unos pasos y toca **Actualizar mi ubicación** para que se vea que cambian.
3. **Funcionalidad.** Escribe el nombre del lugar (ej. "Gym" o "Parque") y toca **Guardar dónde entrené hoy**. Baja al **Mapa** y al **Historial**. Toca un lugar del historial y el mapa vuela hacia él.
4. **En el día.** Regresa al calendario, abre **hoy** → **Entrenamiento** y muestra el bloque "¿Dónde entrenaste?" con el lugar guardado.
5. **Lugar conocido.** Toca otra vez **Obtener mi ubicación** en el mismo sitio. Aparece "¡Estás en uno de tus lugares de entreno!".
6. **Errores.**
   - Apaga la ubicación desde el panel rápido y toca **Obtener mi ubicación**: sale "La ubicación está apagada" → enciéndela → **Reintentar**.
   - Ve a Ajustes → FitHábitos → Permisos → Ubicación → **No permitir**, vuelve a la app y toca el botón: sale la ventana de permiso desactivado y la tarjeta roja.
7. **Servidor (opcional, suma puntos).** Muestra en phpMyAdmin la fila con `tipo = 'ubicacion'`.

Capturas sugeridas: la explicación del permiso, la ventana de Android, las coordenadas, el mapa con puntos, el bloque en el día y la tarjeta de permiso rechazado.

## Probar en el emulador (si no tienes el cel a la mano)

En el emulador de Android Studio: **⋯ (Extended controls) → Location**. Escribe una latitud y longitud y presiona **Set location**. En el navegador (`ionic serve`): DevTools → **⋮ → More tools → Sensors → Location**.
