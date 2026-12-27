# Plan: pasar useCord a Rust

Dos partes independientes: una **app de escritorio nativa** (Windows y Mac, sin navegador dentro) y el **servidor**. Las dos conservan la API y la base de datos actuales, así que cada una se puede cambiar sin tocar la otra.

`[ ]` pendiente · `[~]` en curso · `[x]` hecho y probado · Tamaño: **S** pequeña, **M** media, **L** grande

## Reglas

- **La web sigue funcionando hasta la tarea R39.** Es lo que usan los teléfonos, Linux y la beta (tarea 32 de [PLAN.md](PLAN.md)), que no espera a este plan.
- **Primero los riesgos.** Si la etapa A no cumple sus límites, se para y se vuelve a la opción de Tauri 2.
- **Mientras dure, cada función nueva se hace dos veces** (web y Rust). Conviene no añadir funciones grandes durante las etapas C a E.

## Lo que ya se sabe (revisado en el código del SDK de LiveKit para Rust, 27 dic 2026)

| Necesidad | Estado en el SDK (`livekit` 0.15, aún anterior a 1.0) |
|---|---|
| Elegir qué pistas y qué calidad se reciben | Incluido |
| Micrófono, altavoz, cancelación de eco y ruido | Incluido |
| Capturar pantalla o ventana | Incluido, con ejemplo |
| Cámara | No está en el SDK; su ejemplo usa la biblioteca `nokhwa` |
| Sonido de la pantalla compartida | No encontrado: hay que hacerlo por sistema |
| Volumen por persona | No encontrado: hay que mezclar el audio en la app |
| Codificar con la tarjeta gráfica en Mac | Incluido (H.264 y H.265) |
| Codificar con la tarjeta gráfica en Windows | **No incluido:** usaría el procesador |

⚠️ **Lo de Windows afecta al objetivo.** Chrome sí puede usar la tarjeta gráfica, así que al compartir pantalla la app nativa podría gastar **más** que la web. Por eso R4 es la primera prueba en Rust. Hay un [PR abierto](https://github.com/livekit/rust-sdks/pull/1726) que añade la codificación solo para NVIDIA, sin probar en un PC real: no se cuenta con él.

Otros dos límites del SDK (rama principal, 27 dic 2026):

- **El video ya codificado no admite simulcast.** Por la vía de R4 no se puede publicar la copia de 720p que hoy envía la web a las conexiones lentas.
- **No hay volumen por pista.** El SDK trae audio de dispositivo con cancelación de eco, pero mezclar en la app (R23) puede obligar a montar el audio de otra forma.

## Etapa A. Comprobar que compensa

En orden de ejecución: primero lo que puede tumbar el plan.

- [~] **R1. Medir la web actual** (S). Memoria, procesador y fps en Chrome, en un Windows y un Mac normales del equipo: en reposo, en llamada con 6 y 15 cámaras, y compartiendo en las cuatro calidades (1440p15, 1080p30, 1080p60 y 1440p60).
  - Anotar modelo, memoria y tarjeta gráfica de cada equipo (en Windows: Intel, AMD o NVIDIA).
  - Anotar si Chrome codificó con la tarjeta gráfica o con el procesador.
  - Sumar la memoria y el procesador de todos los procesos de Chrome (`test/load.ts` no los mide).
  - Fijar las cámaras simuladas, el contenido compartido, el tamaño de ventana y la duración, y repetir cada medida varias veces. R3 y R4 usan las mismas condiciones.

  *Listo:* tabla con los números y las condiciones en este archivo. **Hecho en un Mac; falta Windows** (ver «Resultados»).
- [ ] **R4. Codificar con la tarjeta gráfica en Windows** (L). Media Foundation con H.264 ya codificado hacia LiveKit (`NativeVideoSource::new_encoded`), atendiendo las peticiones de fotograma clave y de cambio de tasa. Esta vía no admite simulcast: decidir entre publicar sin la copia de 720p, publicar una segunda pista y adaptar quién recibe cuál, o meter el codificador dentro del SDK. *Listo:* en las tarjetas gráficas que tenga la empresa, 1080p60 con como mucho un 10 % más de procesador que Chrome en R1, con los mismos fps y resolución recibidos; se ve bien si alguien entra a mitad de la emisión y si baja el ancho de banda; decisión sobre los 720p anotada.
- [~] **R3. Llamada mínima en Rust** (L). Entrar en una sala real con micrófono, cámara y pantalla, y ver 15 cámaras (6 mientras se comparte pantalla, como la web); en Windows y Mac. Incluir volumen por persona con mezcla propia y comprobar con altavoces que la cancelación de eco sigue funcionando. *Listo:* medido igual que R1, y sin eco al cambiar el volumen de alguien. **Programada en `spikes/llamada` y medida en parte en Mac** (ver «Resultados»).
- [ ] **R2. Elegir la biblioteca de interfaz** (M). La misma pantalla de chat en egui y en Slint: 1.000 mensajes, texto seleccionable, acentos y teclado de otros idiomas, emojis en color, lector de pantalla y 15 videos en movimiento a la vez. Revisar la licencia de Slint. *Listo:* elección anotada con sus motivos. Se parte de egui, porque el ejemplo de video de LiveKit ya lo usa.
- [ ] **R5. Decidir** (M). Antes, una prueba corta de Tauri 2 en Windows y Mac (memoria, procesador y si comparte pantalla), para no elegir la alternativa a ciegas. **Se sigue con Rust solo si**, frente a Chrome en R1:
  - usa como mucho la mitad de memoria en reposo;
  - en llamada con 6 y 15 cámaras gasta como mucho un 10 % más de procesador;
  - compartiendo en las cuatro calidades, en Windows y Mac, gasta como mucho un 10 % más de procesador, con los mismos fps y resolución recibidos;
  - no se corta en una hora.

  Si no, Tauri 2.

### Resultados (27 dic 2026)

**Equipo:** MacBook con Apple M5 (10 núcleos, GPU integrada), 24 GB, macOS 27.2.1, con batería (14–29 %). No es un equipo «normal» de la empresa. Chrome 159.0.8154.113, perfil limpio sin extensiones. Todo en local.

**Condiciones:** ventana de 1440×900; cámaras simuladas de LiveKit (`lk perf load-test`, VP8 con simulcast); 3 repeticiones de 30 s; se muestra la mediana. Memoria con `footprint`. CPU en % de un núcleo, sumando todos los procesos.

#### R1. Web en Chrome (Mac)

| Escenario | Memoria (MB) | CPU (%) | Lo que se vio |
|---|---|---|---|
| Reposo | 294 (224–296) | 0–1 | |
| Llamada, 6 cámaras | 378 | 27 | 320×180, 15 fps |
| Llamada, 15 cámaras | 382 | 41 | 320×180, 15 fps |
| Contenido de prueba solo, sin llamada | 431 | 38 (10–39) | referencia: muy variable |
| Compartiendo 1440p15 | 722 | 58 | llega a 2560×1440, 15 fps |
| Compartiendo 1080p30 | 673 | 60 | llega a 1920×1080, 30 fps |
| Compartiendo 1080p60 | 635 | 68 | llega a 1920×1080, 60 fps |
| Compartiendo 1440p60 | 660 | 78 | llega a 2560×1440, 60 fps |

- En llamada, la cámara propia es la simulada de Chrome, no una real.
- Lo compartido es una pestaña animada de Chrome, no una pantalla real. Su coste está incluido.
- El sistema decodifica y codifica video fuera de Chrome: sumó 0–2 % más.
- **Chrome codificó la pantalla con el procesador (OpenH264)**, no con la tarjeta gráfica. En una prueba aparte en este Mac, a 1080p60, el perfil H.264 `42e01f` usó OpenH264 y los perfiles `42001f` y `4d001f` usaron VideoToolbox. Conviene revisarlo en la web, con o sin Rust, y medir en Windows cuál usa.

Para repetir: `npm run livekit`, `npm run build` y `node --env-file=.env test/measure.ts`.

#### R3. Llamada mínima en Rust (Mac)

| Escenario | Memoria (MB) | CPU (%) | Web (MB / CPU) |
|---|---|---|---|
| Reposo (sola en una sala, sin audio ni cámara) | 162 | 10 | 294 / 0 |
| Llamada, 6 cámaras | 470 | 64 | 378 / 27 |
| Llamada, 15 cámaras | 570 | 70 | 382 / 41 |

**Tal como está no cumple los límites de R5**, pero es una prueba sin optimizar:

- La imagen propia se convierte varias veces y se dibuja a 720p y 30 fps. En una tanda en la que la cámara propia no llegó a arrancar, se gastó 24 % (6 cámaras) y 43 % (15).
- En reposo redibuja 30 veces por segundo.
- La app nativa dibuja a resolución Retina y la prueba web no.
- La cámara nativa es la real y la de Chrome es simulada.
- **La cámara (`nokhwa`) falló sin avisar** en una tanda completa de 3 repeticiones.

Comprobado: 6 y 15 cámaras a 15 fps, la cámara propia llega a otra copia de la app y el audio remoto llega a la mezcla. **Sin probar:** compartir pantalla (pide permiso y elegir en pantalla), oír el audio, el eco, el volumen por persona, silenciar y Windows.

Para repetir: en `spikes/llamada`, `cargo build --release` y `node --env-file=../../.env medir.ts`.

#### Lo que falta de la etapa A

- **R1 en Windows** y R3 en Windows.
- **R4:** necesita un PC con Windows.
- **R2:** sin empezar; según el orden, va después de R4.
- **R5:** no se puede decidir todavía. La prueba de Tauri 2 tampoco se ha hecho.

## Etapa B. Base común

- [ ] **R6. Proyecto Rust** (S). Carpeta `rust/` con tres partes: `shared` (contrato), `client` y `server`. Formato, `clippy` y pruebas con un comando.
- [ ] **R7. Contrato en Rust** (M). Pasar `shared/schema.ts`: tipos, eventos del WebSocket, límites y mensajes de error en español. *Listo:* lee respuestas reales grabadas del servidor actual.
- [ ] **R8. Pruebas de la API contra cualquier servidor** (M). `test/api-harness.ts` arranca hoy el servidor dentro de la prueba; debe poder apuntar a una dirección. *Listo:* pasan igual contra el servidor actual arrancado aparte.
- [ ] **R9. Conexión del cliente** (M). Peticiones, WebSocket con reconexión y subida de archivos con progreso. Enviar la cabecera `Origin`, que el servidor exige. *Listo:* al volver la red se recuperan los mensajes perdidos.
- [ ] **R10. Sesión guardada con seguridad** (S). En el Llavero de Mac y el Administrador de credenciales de Windows, nunca en un archivo.

## Etapa C. Chat y cuentas

- [ ] **R11. Diseño base** (M). Colores, fuente Onest, iconos, botones, campos, menús y diálogos de `src/styles.css`, navegables con teclado.
- [ ] **R12. Entrada** (M). Dirección del servidor, acceso, invitación, recuperación y dos pasos.
- [ ] **R13. Barra lateral** (M). Categorías, canales, privados, no leídos, quién está en cada sala, silenciado, ensordecido y estado de la sala.
- [ ] **R14. Conversación** (L). Historial por partes, enlaces, menciones, respuestas, reacciones, editar y borrar. *Listo:* 10.000 mensajes sin tirones.
- [ ] **R15. Escribir** (M). Autocompletar menciones, pegar imágenes, arrastrar archivos y conservar lo escrito si falla el envío.
- [ ] **R16. Archivos** (M). Imágenes en el chat, video y descargas. Decidir si el video se ve dentro o se abre fuera.
- [ ] **R17. Buscador** (S). Con salto al mensaje.
- [ ] **R18. Miembros y perfiles** (S). Lista, presencia, disponibilidad y mini perfil.
- [ ] **R19. Mi cuenta** (M). Foto con recorte, estado, contraseña, dos pasos con QR y sonidos.
- [ ] **R20. Administración** (L). Canales, categorías con orden arrastrando, equipos, roles, invitaciones, perfil del servidor y registro. Respetar lo que puede hacer quien lleva un equipo.

## Etapa D. Llamadas

- [ ] **R21. Entrar y salir de salas** (M). Reconexión, límite de personas, salas temporales y chat de la sala.
- [ ] **R22. Micrófono y altavoz** (M). Elegir dispositivo, cambiarlo en llamada, silenciar y ensordecer.
- [ ] **R23. Volumen por persona** (M). Mezcla propia, sin romper la cancelación de eco.
- [ ] **R24. Cámaras por páginas** (L). Pasar `src/layout.ts` con sus pruebas; dibujar en la tarjeta gráfica y pedir solo la calidad visible.
- [ ] **R25. Compartir pantalla o ventana** (L). Selector propio, las cuatro calidades actuales, permiso del servidor y permiso de grabación en Mac.
- [ ] **R26. Sonido de la pantalla** (L). WASAPI en Windows y ScreenCaptureKit en Mac, sin que se oigan las voces de la propia llamada.
- [ ] **R27. Ver pantallas** (M). Elegir entre varias, pantalla completa y ventana aparte.
- [ ] **R28. Moderación y llamadas privadas** (M). Silenciar, mover y sacar; llamada entrante con sonido.

## Etapa E. Escritorio

- [ ] **R29. Pulsar para hablar en segundo plano** (M). Con permiso de accesibilidad en Mac. *Listo:* soltar la tecla siempre cierra el micrófono.
- [ ] **R30. Avisos, bandeja e inicio con el sistema** (M). «No molestar» los calla.
- [ ] **R31. Sonidos** (S). Los tonos de `src/sounds.ts`.
- [ ] **R32. Accesibilidad** (M). NVDA en Windows y VoiceOver en Mac, contraste y uso completo con teclado.
- [ ] **R33. Instaladores firmados y actualizaciones** (L). Windows y Mac (Apple e Intel). Necesita certificados de pago.
- [ ] **R34. Pruebas de la app** (L). Equivalentes a `test/e2e.ts`: dos apps en una llamada real, en Windows y Mac.

## Etapa F. Servidor

No hace más ligera la app de cada persona: el ahorro es solo en el servidor. LiveKit no cambia; ya es un programa aparte, escrito en Go.

- [ ] **R35. Base de datos y cuentas** (L). La misma SQLite y las mismas migraciones; función `fold` del buscador, sesiones, contraseñas `scrypt` compatibles, dos pasos y límites de intentos. *Listo:* abre una copia real y todos entran con su contraseña de siempre.
- [ ] **R36. API y permisos** (L). Todas las rutas de `server/app.ts`, incluidos archivos de 200 MB y descargas por partes. *Listo:* pasan todas las pruebas de R8, en especial `permissions` y `leaders`.
- [ ] **R37. Tiempo real y LiveKit** (M). Presencia, eventos por permiso, tokens, turnos de pantalla y expulsión de quien pierde el acceso.
- [ ] **R38. Copias, monitor y cambio en producción** (M). Pasar `ops/` y el `Dockerfile`; `npm run test:deploy` debe pasar. Ensayar el cambio y la vuelta atrás con una copia.

## Etapa G. Cierre

- [ ] **R39. Decidir qué pasa con la web** (S). Retirarla deja sin acceso a los teléfonos, a Linux y a quien no pueda instalar programas. Recomendado: conservarla.
- [ ] **R40. Paso de la empresa** (M). Un equipo una semana, luego 30 personas y después todos, con la web como alternativa.

## Orden

```
A ─► B ─┬─► C ─► D ─► E ─┬─► G
        └─► F (servidor) ┘
```

La etapa F puede ir en paralelo con otra persona, o quedarse sin hacer.
