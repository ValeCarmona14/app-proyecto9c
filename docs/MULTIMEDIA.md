# Elemento multimedia: temporizador de descanso y celebración de logros

## Qué se agregó

| Elemento | Dónde está en la app | Tipo de multimedia |
|---|---|---|
| **Temporizador de descanso entre series** | Calendario → *Abrir mi día* → *Entrenamiento* (abajo de la lista de ejercicios) | Componente visual interactivo, animación SVG, audio y vibración |
| **Celebración al completar el día** | Calendario → *Abrir mi día* → *Hábitos* (al marcar el último hábito) | Animación en canvas (confeti), audio y vibración |
| **"Pop" al marcar cada hábito** | Lista de hábitos | Microanimación CSS y sonido corto |
| **Medalla "¡Día completo!"** | Tarjeta *Hábitos* de la hoja del día | Animación CSS |
| **Botón de silencio** | Encabezado de la hoja del día (ícono de bocina) | Control de audio (se recuerda al cerrar la app) |

### Temporizador de descanso
- Duraciones rápidas de **30 s, 1 min, 1.5 min y 2 min**, además de **+15 s**, **pausa/seguir** y **reiniciar**.
- El anillo es un `<circle>` SVG. Se "vacía" cambiando `stroke-dashoffset` según el tiempo restante.
- En los **últimos 3 segundos** el anillo se pone rosa, brilla y el número late. Se escucha un pitido por segundo y el teléfono vibra.
- Al terminar, el reloj se sacude, aparece **"¡A darle!"**, suenan dos tonos y hay una vibración de notificación.
- El tiempo se calcula con la hora real (`Date.now()`) y no contando "tics", para que no se atrase si el teléfono se pone lento.

### Celebración
- Al marcar el último hábito pendiente se lanza una **lluvia de confeti** desde las dos esquinas, dibujada en `<canvas>` con `requestAnimationFrame`. Cada papelito tiene gravedad, resistencia del aire y un efecto de "voltearse".
- Suena una **fanfarria** (arpegio Do-Mi-Sol-Do) y el teléfono hace una vibración de éxito.
- La barra de progreso al 100 % muestra un brillo dorado que la recorre.

### Detalles técnicos
- **Audio sin archivos:** todos los sonidos se generan con la **Web Audio API** (osciladores y envolvente de volumen). No hay `.mp3`, así que no aumenta el peso del APK y funciona **sin internet**.
- **Vibración:** plugin `@capacitor/haptics`, que ya estaba en el proyecto. En el navegador no vibra, pero tampoco marca error.
- **Accesibilidad:** se respeta `prefers-reduced-motion`. Si el teléfono tiene las animaciones reducidas, no se lanza el confeti ni las animaciones repetitivas. Los botones tienen `aria-label` y el reloj usa `aria-live`.
- **Rendimiento:** la animación del confeti corre fuera de Angular (`NgZone.runOutsideAngular`), así que no se revisan cambios 60 veces por segundo.

## Archivos

| Archivo | Cambio |
|---|---|
| `src/app/services/sonidos.service.ts` | **Nuevo.** Sonidos (Web Audio), vibración (Haptics) y preferencia de silencio |
| `src/app/inicio/temporizador/temporizador.component.ts/.html/.scss` | **Nuevo.** Temporizador de descanso |
| `src/app/inicio/confeti/confeti.component.ts` | **Nuevo.** Confeti en canvas |
| `src/app/inicio/dia/dia.component.ts/.html/.scss` | Se integraron el temporizador, el confeti, el "pop", la medalla y el botón de silencio |
| `src/app/inicio/inicio.module.ts` | Se declararon los dos componentes nuevos |
| `src/app/services/iconos.ts` | Iconos nuevos: `play`, `pause`, `trophy-outline`, `volume-high-outline`, `volume-mute-outline` |

## Cómo probarlo

```bash
npm install
ionic serve              # en el navegador (el sonido sí funciona; la vibración no)

# En Android (sonido y vibración):
ionic build
npx cap sync android
npx cap open android     # Run ▶ en el emulador o el teléfono
```

> La vibración se nota mejor en un teléfono físico. En el emulador de Android no se siente, pero el sonido sí funciona.

## Guion sugerido para el video (1 a 2 min)
1. Abrir la app, tocar **Abrir mi día** y mostrar las tarjetas.
2. Entrar a **Hábitos** y marcarlos uno por uno (se ven y se oyen los "pops").
3. Marcar el último: **confeti, fanfarria y aviso de logro**. Regresar y mostrar la medalla *¡Día completo!*.
4. Entrar a **Entrenamiento**, agregar un ejercicio, elegir **30 s** e **Iniciar**.
5. Mostrar **pausa**, **+15 s** y dejar correr los últimos 3 segundos (pitidos y anillo rosa) hasta **"¡A darle!"**.
6. Tocar la **bocina** para silenciar y mostrar que ya no suena.

---

## Registro del proceso con IA

**Herramienta:** Claude (Anthropic) · **Fecha:** 19/10/2026

| # | Prompt (resumen) | Respuesta de la IA | Qué se hizo con eso |
|---|---|---|---|
| 1 | Se compartió la tarea ("agregar un elemento multimedia o interacción gráfica") y se preguntó si lo que ya tenía la app contaba o si convenía agregar animaciones. | Recomendó no conformarse con la gráfica que ya existía, porque la tarea pide **agregar** algo nuevo. Propuso fotos de progreso con cámara y animaciones. | Se aceptó la idea y se compartió el proyecto completo en .zip. |
| 2 | Se envió el proyecto para que lo revisara. | Al revisar el código encontró que la app **ya tenía** cámara, galería, editor de fotos y gráficas d3, así que las fotos de progreso serían repetir. Cambió la propuesta a **audio, animación y un componente interactivo**: temporizador de descanso y celebración con confeti. | Se aceptó el cambio porque cubre varios tipos de multimedia y tiene sentido en una app de fitness. |
| 3 | Implementar la propuesta respetando el estilo del proyecto (módulos no standalone, colores `--fh-*`, iconos registrados en `iconos.ts`). | Generó `SonidosService` (Web Audio y Haptics), `TemporizadorComponent` (anillo SVG) y `ConfetiComponent` (canvas), y los integró en la hoja del día. | `[Completa: qué revisaste o cambiaste tú, p. ej. colores, duraciones o textos]` |
| 4 | Verificar que funcionara. | Compiló el proyecto (`ng build`) sin errores y lo probó en un navegador a tamaño de celular: marcó todos los hábitos (salió el confeti) y corrió el temporizador de 30 s hasta el final. | `[Completa: prueba en tu emulador o teléfono]` |

**Decisiones que vale la pena explicar:**
- *¿Por qué Web Audio y no archivos de sonido?* Porque no ocupa espacio, no hay que buscar audios con licencia y funciona sin internet, igual que el resto de la app.
- *¿Por qué calcular el tiempo con `Date.now()`?* Porque `setInterval` puede atrasarse cuando el teléfono está ocupado. Con la hora real el temporizador siempre es exacto.
- *¿Por qué `runOutsideAngular` en el confeti?* Para que la animación a 60 fps no haga que Angular revise toda la pantalla en cada cuadro.

**Aprendizaje:** `[Completa con tus palabras, p. ej. cómo funciona stroke-dashoffset para animar un círculo, o cómo se genera un sonido con un oscilador]`
