# useCord

La oficina de un equipo en una pantalla: salas de voz y video por equipo, canales de texto, pedidos de ayuda, y reuniones que dejan escrito lo que se decidió y lo que le toca a cada quien. Acceso solo por invitación. Cada instalación sirve a una empresa.

Esta guía es para personas y para agentes de IA que continúen el desarrollo.

## Estado (2 ene 2027)

- **Funciona:**
  - *El día:* «Mi día», pedidos de ayuda, pendientes, reporte, «Mi equipo» y modo de concentración.
  - *Reuniones:* plantillas, notas, tablero, votación, pizarra, temporizador, transcripción y ficha de cada reunión.
  - *Llamadas:* voz, cámara y pantalla compartida, llamar con un motivo, tocar la puerta y llamar a todos.
  - *Chat:* canales públicos, privados y de comunicados, mensajes privados y grupos, archivos (200 MB), búsqueda, reacciones y menciones.
  - *Administración:* equipos, roles, categorías, límites por sala, registro de acciones y verificación en dos pasos.
- **Aún no existe:** integraciones (Google Calendar, GitHub, Telegram, OpenProject), agenda, envío de correos, varias empresas en una instalación y cobro.
- **Etapa 6, publicar:** preparada y probada en local ([deploy/README.md](deploy/README.md)). **Todavía no está instalada en ningún servidor**; faltan servidor, dominios y la [beta](deploy/BETA.md).
- **Sin probar:** pantalla real a 60 fps, Edge, Firefox, Safari, teléfonos reales, lectores de pantalla, avisos en iPhone, Android, Safari, Edge y Firefox, micrófonos y altavoces reales, una aplicación de autenticación real, uso por internet y el modo `dev`.

Lista completa de tareas y resultados de las pruebas: [PLAN.md](PLAN.md). El seguimiento diario está en la base «📋 Tareas» de la página useCord en Notion. No se sincronizan solos: al terminar una tarea, actualiza los dos.

## Arrancar

Requisitos: Node 24 o superior, Docker y Google Chrome (para las pruebas de navegador).

```bash
npm ci
npm run setup      # crea .env con claves locales; no sobrescribe uno existente
npm run livekit    # servidor de voz y video en Docker
npm run build
npm start          # http://localhost:3000
```

En el primer arranque la terminal muestra una invitación. Entra en la web, elige «Tengo una invitación» y úsala: esa cuenta es la administradora. Después pone nombre a la oficina, elige los equipos (cada uno recibe una sala) y copia el enlace para los demás; con «Ahora no» se salta.

Para que otras personas lo prueben sin servidor, con Tailscale: [deploy/TAILSCALE.md](deploy/TAILSCALE.md).

Para desarrollar con recarga automática, en dos terminales: `npm run dev:server` y `npm run dev:web` (http://localhost:5173).

Cada persona tiene su propia base de datos en `data/` y su propio `.env`. Ninguno de los dos se sube al repositorio.

## Pruebas

| Comando | Qué comprueba | Necesita |
|---|---|---|
| `npm run typecheck` | Tipos de TypeScript | Nada |
| `npm test` | Las dos siguientes | Nada |
| `npm run test:unit` | Piezas sueltas: textos, borradores, migraciones, distribución de cámaras | Nada |
| `npm run test:api` | El servidor completo, por tema | Nada |
| `npm run build && npm run test:e2e` | Funciones completas en Chrome | LiveKit, `.env` |
| `npm run test:e2e -- chat call` | Solo esas pruebas de navegador | LiveKit, `.env` |
| `npm run test:deploy` | La configuración de producción completa | Docker, puertos 443 y 8443 |
| `npm run test:load -- crowd` | 100 personas en una sala | LiveKit, Docker |
| `npm run test:load -- quality` | Resolución y fps reales de la pantalla | LiveKit |
| `npm run test:load -- screens` | 1 y 3 pantallas, hasta 96 espectadores | LiveKit, Docker |

Variables opcionales: `SHOTS=<carpeta>` guarda capturas, `HEADED=1` muestra el navegador, `JOBS=1` pasa las de navegador de una en una (por defecto, tres a la vez), `GPU=1` intenta usar la tarjeta gráfica en `test:load`.

Las pruebas usan bases de datos temporales y no tocan `data/`. `test:e2e` prueba lo compilado en `dist/`, así que compila antes.

Dónde va una prueba nueva:

| Qué prueba | Dónde |
|---|---|
| Una sola pieza | Junto a su código, con el mismo nombre: `src/features/chat/drafts.ts` y `src/features/chat/drafts.test.ts` |
| El servidor completo | `test/api/`, un archivo por tema |
| La app en Chrome | `test/browser/`, un archivo por función |
| Carga y mediciones | `test/performance/` |
| Lo que comparten | `test/support/` |

Cada archivo de `test/browser/` arranca su propio servidor y crea sus datos, así que no depende de los demás. Los intentos sin permiso van todos juntos en `test/api/permissions.test.ts`.

## Arquitectura

```
Navegador ──HTTP /api──► Node + Express ──► SQLite (data/usecord.db) y data/files/
   │     └──WebSocket /ws──┘      │
   └────── WebRTC ──────► LiveKit ◄┘ (tokens y expulsiones)
```

| Ruta | Contenido |
|---|---|
| `shared/schema.ts`, `shared/schema/` | Contrato cliente-servidor: validaciones Zod y tipos, un archivo por tema |
| `server/app.ts` | Une el servidor: cabeceras, rutas públicas, sesión obligatoria y el resto de rutas |
| `server/core/` | Lo que comparten las rutas: `context.ts` (lo reúne), `access.ts` (quién ve qué), `sessions.ts`, `realtime.ts` y `socket.ts` (WebSocket), `rooms.ts` (LiveKit), `http.ts` (validación y errores) |
| `server/core/db.ts` | Conexión y migraciones |
| `server/modules/` | Una carpeta por tema (`auth`, `channels`, `messages`, `voice`…): sus rutas en `routes.ts` y, si otros la usan, su lógica aparte |
| `server/index.ts` | Arranque y variables de entorno |
| `src/app/` | Lo que une la web: sesión, conexión en vivo, diálogos y lo que va en el centro |
| `src/layout/` | El menú, la barra superior y el panel de personas |
| `src/features/` | Una carpeta por función: `chat`, `call`, `channels`, `profile`, `transcription`… |
| `src/store/` | El estado compartido: los datos (`store.ts`), lo que se calcula de ellos (`selectors.ts`) y lo que los cambia (`actions.ts`) |
| `src/ui/` | Piezas que se repiten: botón, campo, menú, diálogo, avatar, iconos |
| `src/lib/` | Utilidades sin pantalla: peticiones, fechas, sonidos |
| `src/styles/` | La configuración de Tailwind, los colores de cada tema y el CSS que Tailwind no cubre |
| `public/sw.js`, `server/core/push.ts`, `server/core/notify.ts` | Avisos, también con la app cerrada |
| `server/modules/auth/totp.ts` | Códigos de verificación |
| `server/modules/auth/google-token.ts` | Validación de la identidad de Google con `node:crypto` |
| `test/` | Pruebas del servidor, de navegador y de carga (ver [Pruebas](#pruebas)) |
| `deploy/livekit.yaml`, `compose.yml` | LiveKit local, solo accesible desde tu máquina |
| `compose.prod.yml`, `Dockerfile`, `deploy/` | Producción |
| `ops/` | Copias, restauración y alertas |

### Estructura de la web

Cada carpeta de `src/` solo usa las que están antes en esta lista: `lib`, `ui`, `store`, `features`, `layout`, `app`. Una función usa otra solo por su `index.ts`, nunca por un archivo de dentro. Lo comprueba `src/structure.test.ts`, que se ejecuta con `npm test`.

- **Una función nueva** tiene su carpeta en `src/features/`, con sus pruebas al lado, y exporta en `index.ts` lo que usan las demás.
- **El estado que solo usa una pieza** se queda en ella. Va a `src/store/` cuando lo necesitan varias.
- **Un componente** se mueve a `src/ui/` cuando lo usan dos funciones y no sabe nada de ninguna.

**Estilos.** Lo nuevo se escribe con Tailwind en el propio componente, con los colores del tema (`bg-surface`, `text-dim`, `border-line`…) que define `src/styles/tailwind.css`. El CSS propio queda para lo que Tailwind no dice bien: los temas, el reparto de la llamada, los perfiles y algunas animaciones. Está en una capa de menos prioridad (`own`): cualquier clase de Tailwind le gana, salvo en `call.css` y `board.css`, que van sin capa. Para botones, campos, ventanas y textos usa las piezas de `src/ui/` (`Button`, `Field`, `Dialog`, `Text`…); un `button` o un `input` sueltos no traen estilo. Los iconos son de Lucide (`src/ui/Icon.tsx`) y los menús, de Base UI.

**Direcciones.** `/` es «Mi día», lo que se ve al entrar; `/equipo`, «Mi equipo»; y `/personas`, quién puede hablar ahora. Cada conversación tiene la suya (`/c/<id>`, y `/mensajes` para los mensajes privados), así que funcionan «atrás», «adelante» y recargar. Las lleva `useAddress`, en `src/app/effects.ts`.

Variables del servidor: `PORT`, `HOST` (por defecto `127.0.0.1`), `DATA_DIR`, `MAX_UPLOAD_MB`, `PUBLIC_HTTPS=1` (cookie segura detrás de un proxy), `PUSH_CONTACT` (dirección `https:` o `mailto:` para los servicios de avisos; en producción y con Tailscale se pone sola) y las `LIVEKIT_*` que genera `npm run setup`.

## Reglas al programar

- **TypeScript sin compilación en el servidor:** Node ejecuta los `.ts` directamente. Importa con la extensión `.ts`, usa `import type` y no uses `enum` ni propiedades en el constructor.
- **Toda entrada se valida** con un esquema de `shared/schema.ts`.
- **Rutas nuevas:** ponlas en la carpeta de su tema en `server/modules/` y, si es un archivo nuevo, añádelo a la lista de `server/app.ts` que va después de la sesión. Comprueba el permiso en el servidor. Ocultar un botón no es un permiso.
- **Archivos subidos:** solo imágenes y videos de la lista `INLINE` se muestran en el navegador; el resto se descarga.
- **Textos de la interfaz y errores en español.**
- **Pruebas de navegador:** buscan botones y campos por su nombre accesible. Si cambias un texto o `aria-label`, actualiza las pruebas.

## Base de datos

SQLite, incluido en Node. Para cambiar el esquema, añade un paso **al final** de `migrations` en `server/core/db.ts`. Nunca edites uno ya publicado.

⚠️ Las migraciones se numeran por posición. Si dos ramas añaden una a la vez, una base local puede saltarse un cambio. Coordina quién añade migraciones hasta que se registren por nombre.

## Perfil del servidor

Un administrador puede abrir el menú junto al nombre del equipo y pulsar «Editar servidor» para cambiar el nombre o elegir y quitar la foto. Al guardar, todos ven el cambio en vivo. Al elegir una foto o pulsar «Ajustar foto», puedes cambiar el zoom y mover la imagen arrastrándola o con las flechas. Solo se guarda el recorte de 256 × 256 píxeles. Para recuperar las partes descartadas, vuelve a elegir el original.

En el mismo diálogo se elige el **tema**, que cambia los colores de toda la app para todo el equipo. El de entrada es «Oficina»: marco oscuro y páginas claras. Hay además seis de useCord (Clásico, Trasnoche, Órbita, Abisal, Cordillera y Cancha) y seis sacados de VS Code (Dark Modern, One Dark, Dracula, Monokai, Night Owl y Solarized). Al pulsar uno se ve puesto en tu pantalla; los demás no lo ven hasta que guardas, y «Cancelar» deja el que había. Sobre los canales, los de useCord menos Oficina y Clásico muestran su banner, quieto salvo al pasar el puntero, y los de VS Code unas líneas de código con los colores de su sintaxis. La pantalla de entrada no cambia.

Los temas están en `THEMES` (`shared/schema.ts`), agrupados en `src/features/server/Theme.tsx`, y sus colores en `src/styles/themes.css`, bajo `[data-theme]`. Los de useCord se llaman como su GIF de `public/banners/`; los de VS Code definen además los colores `--code-…`. Un tema nuevo tiene que ser oscuro. Oficina es el único claro: pone el color de cada persona más oscuro en los nombres (`--person-text`) y mantiene oscuros el menú (`.on-shell`) y la llamada; `npm run test:e2e` mide el contraste de todos. Por eso algunos grises de VS Code son más claros que los originales.

## Transcripción de llamadas

Pasa a texto lo que se habla en una sala de voz o en una llamada privada, con [tinyasr](https://github.com/dkaraush/tinyasr) (Apache 2.0), sin pagar por uso. Se instala una vez en el servidor:

```sh
npm run transcripcion
```

Descarga el motor y el modelo de español (unos 36 MB) de una versión fija, comprueba sus huellas y los deja en `vendor/tinyasr`, fuera de git. Sin eso no aparece el botón y todo lo demás funciona igual. La imagen de Docker todavía no los incluye.

- **Quién la empieza y la termina:** cualquiera que esté en la llamada, con el botón «Transcribir».
- **Mientras dura:** un aviso con el tiempo y una onda que se mueve con tu voz, subtítulos sobre la llamada y un panel «En vivo» con todo lo dicho, para quien entra tarde o se despista. Solo lo reciben quienes están en la llamada.
- **Marcar momento:** cualquiera señala que algo es importante; sale destacado y al principio de la transcripción.
- **Consentimiento:** todos ven un aviso mientras dura, y de cada persona solo se anota si pulsa «Anotarme». Quien la empieza acepta al pulsar «Transcribir».
- **Privacidad:** cada navegador transcribe su propio micrófono y envía solo el texto; no se guarda ni se envía audio para transcribir. Con el micrófono silenciado no se anota nada.
- **Resultado:** al terminar, o al quedarse la sala vacía, queda un mensaje en ese chat, a nombre de quien la empezó, con sus primeras líneas, «Ver transcripción» y «Descargar». A quien pulsa «Terminar» se le abre el chat mientras se prepara. Lo ven quienes ven el chat y se borra como cualquier mensaje.
- **Resumen:** lo escribe el modelo que trae Chrome (Gemini Nano), gratis y sin que el texto salga de la computadora. El navegador de quien pulsa «Terminar» lo hace solo y, una vez guardado, todos los que ven el chat tienen «Ver resumen» (decisiones, tareas y pendientes), desde cualquier navegador. Si no se hizo, quien tenga un Chrome compatible ve «Crear resumen». Hace falta Chrome de escritorio (Windows, macOS 13+, Linux o Chromebook Plus), unos 22 GB libres y 16 GB de RAM o más de 4 GB de memoria gráfica. Queda el primero que se guarda, y se borra con su mensaje.
- **Teléfonos:** ven el aviso y el texto, y pueden marcar momentos, pero lo que dicen no se anota.
- **Errores:** los nombres propios y la jerga fallan a menudo. No sirve para citar a nadie palabra por palabra.

El código está en `src/features/transcription/` (motor, micrófono e interfaz), `server/modules/transcription/transcripts.ts` y `shared/transcription.ts`. Las palabras que el motor debe esperar están en `src/features/transcription/words.ts`.

## Permisos

Un canal privado lo ven los administradores y los miembros de sus equipos. Todo pasa por `visible` y `channelFor` en `server/core/access.ts`: la lista, los mensajes, los archivos, los eventos en vivo, la presencia y las llamadas. Lo que no puedes ver responde 404, igual que si no existiera.

Un mensaje privado es un canal con `direct = 1`: solo lo ven sus dos personas, **ni siquiera los administradores**.

Un grupo privado es lo mismo entre tres o más (`grouped = 1`); tampoco lo ven los administradores que no estén dentro. Se crea con «+» en «Mensajes». Cualquiera de sus miembros puede ponerle nombre, añadir gente (quien entra lee todo lo anterior) y salir. No tiene límite de personas, salvo que quien lo creó le ponga uno; si se va, eso pasa al miembro más antiguo. Cuando sale el último, el grupo se borra con sus mensajes y archivos. No se puede sacar a otra persona y todavía no tiene llamadas.

**Si añades una ruta o un evento sobre un canal**, pásalo por esas funciones y añade el intento sin permiso en `test/api/permissions.test.ts`.

- Al perder el acceso se saca a la persona de la llamada. Como un token ya entregado sigue valiendo un rato, una revisión cada 10 segundos la vuelve a sacar si regresa.
- Compartir pantalla necesita permiso del servidor (`POST /api/voice/:id/screen`), que respeta el límite de la sala.
- Silenciar, mover y sacar es de administradores. No es un veto: la persona puede volver a activar el micrófono o entrar.
- Las llamadas privadas usan la conversación `direct` como sala. No tienen moderador.
- Solo un administrador puede abrir una sala temporal (pública); se borra tras un minuto vacía.

## Cámaras

- **Vista previa:** se abre al encender la cámara, o desde la flecha junto a su botón («Vista previa de la cámara»). Deja elegir cámara y fondo (sin desenfoque, suave o fuerte), y nada se envía hasta confirmar.
- **Desenfocar el fondo:** en la vista previa o en el menú de la flecha; se recuerda en ese navegador. Se procesa en el equipo de cada persona (`src/features/call/blur.ts`), y el motor y el modelo (`public/mediapipe/`) salen de nuestro servidor, no de un CDN. Si el navegador no lo soporta, la opción no aparece. Si falla al encender la cámara, la cámara no se publica.
- **Cuadrícula y foco:** la cuadrícula muestra a las personas y las pantallas compartidas. Pulsa un recuadro para verlo en grande, tenga o no la cámara encendida; los demás quedan en una tira. Cuando alguien comparte pantalla, aparece como un recuadro más; no pasa al foco sola. Para volver, pulsa otra vez lo que tienes en foco (salvo en pantalla completa) o «Ver cuadrícula». Solo cambia tu vista.
- **Acciones sobre cada persona:** al pasar el puntero por su recuadro (sin puntero, al tenerla en foco) puedes dejar de oírla, ocultar su video, enviarle un mensaje o ver su perfil. Dejar de oír y ocultar el video solo te afectan a ti y se recuerdan en ese navegador; al ocultarlo, su cámara deja de descargarse. Mover su volumen en «Personas» vuelve a oírla.
- **Qué se descarga:** en la cuadrícula, las cámaras y pantallas de esa página. Con algo en foco, las demás pantallas solo muestran su nombre. Se oye una sola pantalla: la última que enfocaste.
- **Pausa en la cuadrícula:** a los 30 segundos, la pantalla de otra persona se congela en su última imagen, oscurecida, con «En pausa · Pulsa para ver», y deja de descargarse; el audio sigue. Pulsarla la abre en grande y en vivo, y al volver a la cuadrícula empiezan otros 30 segundos. Tu propia pantalla y la que tengas en foco no se pausan.
- La lista de canales muestra quién tiene la cámara encendida.

## Chat de las salas

Cada sala de voz tiene su propio chat, con los mismos permisos que la sala. Se abre con el botón de chat de arriba, o desde el menú para leerlo sin entrar. Una sala temporal borra su chat al borrarse.

## Pizarra

Cada canal, sala de voz y mensaje privado tiene una pizarra compartida, hecha con [Excalidraw](https://github.com/excalidraw/excalidraw). Se abre con el botón «Pizarra» de arriba y ocupa el lugar del chat; si estás en una llamada, sigue abajo a la izquierda. Quien ve el canal puede dibujar en su pizarra, y se borra con él.

- **En vivo:** los cambios y los punteros de los demás se ven al momento. Si se corta la conexión puedes seguir dibujando: se guarda al volver, mientras no cierres la página.
- **Dos personas cambian lo mismo:** queda la versión más nueva de cada elemento (`replaces` en `shared/schema.ts`, la misma regla que Excalidraw).
- **Imágenes:** PNG, JPEG, WebP o GIF de hasta 4 MB. Otros formatos, como SVG, se guardan como PNG. Van en `data/files/`, así que entran en las copias.
- **Límites:** 5000 elementos, 10 MB de dibujo y 200 imágenes por pizarra. Lo borrado se elimina del servidor al día siguiente, al abrir la pizarra.
- **Páginas web incrustadas:** no se admiten, porque se abrirían en la pantalla de todos.
- **Sin servicios externos:** las fuentes salen de nuestro servidor (`/excalidraw/fonts`). Solo el buscador de bibliotecas y los enlaces de ayuda llevan a la web de Excalidraw, si los pulsas. La biblioteca de cada persona no se guarda.

`overrides` en `package.json` sube dependencias de Excalidraw con fallos de seguridad conocidos. Al actualizar Excalidraw, comprueba con `npm audit` si siguen haciendo falta.

## Mensajes largos

Un mensaje admite hasta 20 000 caracteres (`MAX_MESSAGE` en `shared/schema.ts`). Cerca del límite se ve cuántos quedan; si te pasas, el texto pegado no se corta, pero no se puede enviar hasta acortarlo. Los de más de 4000 se muestran plegados, con «Ver mensaje completo». Al llegar desde el buscador se abren solos.

## Archivos

Un mensaje lleva hasta 10 archivos, cada uno con el límite de tamaño de `MAX_UPLOAD_MB`. Se eligen con «+», arrastrándolos al chat o pegándolos; antes de enviar se ve cada uno y se quita por separado. Si uno falla al subir, no se envía nada y vuelven todos, con el texto. Borrar o reenviar el mensaje se aplica a todos.

## Formato de los mensajes

| Se escribe | Se ve |
| --- | --- |
| `**negrita**` | negrita |
| `*cursiva*` o `_cursiva_` | cursiva |
| `~~tachado~~` | tachado |
| `- algo` o `1. algo` al empezar la línea | lista |
| `> algo` al empezar la línea | cita |

No hace falta escribir los signos:

- Al seleccionar texto en la caja aparece una barra con negrita, cursiva, tachado, código, lista, lista numerada y cita.
- El botón «Aa» la deja abierta para redactar: Enter baja de línea y se envía con el botón o con ⌘Enter (Ctrl+Enter). Se recuerda en cada dispositivo.
- Atajos: ⌘B negrita, ⌘I cursiva, ⌘⇧X tachado y ⌘E código (Ctrl en Windows y Linux). También al editar un mensaje.
- Dentro de una lista o una cita, Shift+Enter pone la siguiente marca; en una vacía, sale.

Shift+Enter escribe una línea nueva sin enviar. Dentro del código y de los enlaces no se aplica nada, y el HTML se muestra como texto. No hay listas dentro de listas. El código está en `src/features/chat/format.ts` (mostrar) y `src/features/chat/compose.ts` (escribir).

## Silenciar un canal

La campana junto a cada canal (aparece al pasar el puntero; en el teléfono, en el canal abierto) apaga sus sonidos y notificaciones, también con la app cerrada, aunque te mencionen. La elección es personal y vale en todos tus dispositivos. El canal se ve apagado y con la campana tachada, y sigue contando lo no leído; pulsa otra vez para volver a avisar.

## «Está escribiendo»

Mientras alguien escribe en un canal, chat de sala o mensaje privado, los demás ven «Ana está escribiendo…» sobre la caja. Desaparece al enviar, al vaciar la caja, al salir del chat o tras unos segundos sin teclear. Se avisa como mucho una vez cada 3 segundos, solo a quien ve el chat, y no se guarda (`src/features/chat/typing.ts`).

Si el chat no está abierto, el panel izquierdo lo marca con tres puntos: junto al nombre del canal, sobre el avatar en los mensajes privados y, si estás en los canales, en el botón «Mensajes». Al pasar el ratón dice quién es.

## Borradores

Lo que escribes sin enviar se guarda por conversación en ese navegador: sigue ahí al cambiar de canal, abrir la pizarra o recargar (`src/features/chat/drafts.ts`). Se borra al enviarlo y al cerrar sesión, para que no lo vea otra persona en el mismo equipo. Los archivos adjuntos no se guardan.

## Mensajes fijados

Al pasar por un mensaje, la chincheta lo fija o lo quita. Mientras haya alguno, una barra sobre el chat muestra cuántos son y el último; al pulsarla sale la lista, y desde ella se salta al mensaje. En los canales y salas los fija quien los gestiona (`canManage`): los administradores y, en los de su equipo, su líder; queda en el «Registro». En un mensaje privado o un grupo, cualquiera de quienes están, sin registro. Todos los ven. Caben 50 por chat (`MAX_PINS`).

## Reenviar mensajes

El botón «Reenviar» de un mensaje lo envía a cualquier chat que veas: canales, salas y mensajes privados, o a alguien del equipo con quien aún no hayas hablado. Se puede enviar a varios sin cerrar la lista.

- **Desde cualquier origen,** también canales privados y mensajes privados. La copia dice «Reenviado de» y quién lo escribió, nunca de dónde salió. Reenviar una copia conserva ese autor.
- **Es una copia:** editar o borrar el original no la cambia. El archivo se enlaza en `data/files/`, así que no ocupa el doble en disco (una copia de seguridad sí lo guarda dos veces).
- **No se puede editar,** para que no cambie un texto que lleva el nombre de otra persona. La puede borrar quien la reenvió o un administrador, como cualquier mensaje.
- Las menciones del original no avisan otra vez.

## Reacciones

Al reaccionar salen ocho emojis a mano, y «Más emojis» abre la lista completa: por grupos, con buscador en español y tono de piel, que se recuerda en ese navegador. Intro elige el primer resultado. Un mensaje admite hasta 20 emojis distintos (`MAX_REACTIONS`).

El servidor acepta cualquier emoji estándar, y solo uno (`isEmoji` en `shared/schema.ts`). La lista está en `src/features/chat/emoji/emojiData.ts`, generada con `npm run emojis` desde emojibase-data (MIT); no la edites a mano. Llega hasta Emoji 16, porque Node 24 no conoce los posteriores. Cada sistema los dibuja a su manera, y Windows muestra las banderas como letras.

## Superreacciones

Al reaccionar a un mensaje, el botón de la estrella convierte la reacción en superreacción: el emoji estalla en la pantalla de quien esté viendo ese mensaje, y queda con un borde de dos colores. Cualquiera puede usarlas, sin límite. Cada persona tiene una reacción por emoji, normal o súper: elegir la otra la cambia, y repetirla o pulsarla bajo el mensaje la quita. Solo estalla al ponerla, no al volver a abrir el chat. Quien tenga activado «reducir movimiento» en su sistema ve el borde, sin animación (`src/features/chat/burst.ts`).

## Código en el chat

Entre comillas invertidas se muestra como código: `` `así` `` en la línea, o entre ``` ``` ``` en un bloque con botón «Copiar» (opcionalmente con el lenguaje, por ejemplo ```` ```ts ````). Dentro de un bloque sin cerrar, Intro añade una línea en vez de enviar. En el código no hay enlaces ni menciones (`shared/code.ts`).

## Panel de sonidos

En una sala o llamada privada, «Herramientas» → «Sonidos» abre un panel: al pulsar uno lo oye quien esté dentro y no haya elegido «No oír a nadie», y, mientras suena, quien lo puso lleva su emoji sobre la cámara y el punto verde de quien habla. Hay diez sonidos fijos y cualquiera puede añadir los suyos para todo el equipo: MP3, WAV u OGG de hasta 5 segundos y 512 KB, con un máximo de 48. Cada persona borra los suyos y un administrador, cualquiera. Los audios se guardan en la base de datos.

Cada persona puede poner un sonido por segundo. El volumen del panel es solo para ti (0 % lo calla) y se suma al que hayas elegido para esa persona. El audio no pasa por LiveKit: el servidor avisa por el WebSocket y cada app lo reproduce. El servidor no comprueba la duración; cada app corta a los 5 segundos.

## Controles de la llamada

- **Abajo:** micrófono, cámara, compartir, «Reaccionar», «Herramientas», «Personas» y «Salir». La flecha junto al micrófono, la cámara y la pantalla abre sus opciones: qué aparato usar, «No oír a nadie», pulsar para hablar, desenfocar el fondo, cuántas cámaras a la vez o la resolución. No hay una ventana aparte de dispositivos.
- **No oír a nadie** apaga también tu micrófono. Mientras dura, un aviso en la llamada ofrece «Volver a oír».
- **Mientras miras otra cosa,** la barra lateral muestra «Llamada en curso»: volver, el micrófono, apagar la cámara o la pantalla si están puestas, y salir. Con la llamada a la vista no sale, para no repetir botones.
- **Antes de entrar** a una sala vacía eliges si el micrófono empieza apagado. Si ya hay gente, empieza apagado siempre.
- En el ordenador, la barra superior y los controles solo se ven con el puntero encima, al usar el teclado o con un menú abierto. Bajo tu nombre se lee en qué sala estás; al pasar el puntero, tu nombre de usuario.

La lista de canales muestra quién tiene el micrófono o el sonido apagado, también a quien no está en la sala (y puede verla). Cada app informa de su estado por el WebSocket. Con pulsar para hablar no se cuenta como silenciado.

## Reloj de las salas

Junto a cada sala de voz ocupada, la lista de canales muestra cuánto lleva con gente. Empieza al entrar la primera persona y se borra cuando sale la última. Vive en memoria: se reinicia con el servidor, o si la única persona que hay pierde la conexión o recarga.

## Mi día

Lo primero que se ve al entrar: quién te espera, lo que pediste y tus pendientes. El número del menú cuenta los pedidos en los que te toca hacer algo.

- **«Avisar» y «Mi reporte»:** siempre a mano, arriba en el menú, en «Mi día» y, en el teléfono, con el megáfono de la cabecera (en un privado hace lo mismo «Hablar»). Comparten ventana, y al pasar de una a otra no se pierde lo escrito. Salen primero las personas que pueden atender ahora; con ellas también se puede «Enviar y hablar». Con más de ocho personas hay buscador (Intro elige a la primera) y filtro por equipo, y al elegir la lista se recoge. Una duda, un bloqueo o una revisión van a una persona, con un enlace si hace falta. Quien administra algún canal ve además «Reunión ahora» (ver «Llamar a todos») y, si hay un canal de comunicados, «Comunicado». El turno pasa de una a otra: responder, pedir cambios o aprobar se lo da a quien pidió, y volver a escribir se lo devuelve. Cualquiera de las dos puede darlo por resuelto.
- **En 15 min:** lo deja para luego. Cuando pasan, avisa otra vez; lo revisa el servidor cada 10 segundos, así que funciona con la página cerrada.
- **Pendientes:** cada persona ve los suyos. Quien le apunta uno a otra puede cambiarlo o borrarlo. Los terminados se ven tachados hasta el día siguiente.
- **Quién lo ve:** un pedido, solo sus dos personas; un pendiente, su dueño y quien lo apuntó, hasta el día que vence. Los administradores tampoco. Lo comprueba `test/api/requests.test.ts`.

- **Concentrarme 1 hora:** nada suena ni avisa, salvo un bloqueo, que suena una vez. Los demás ven «En concentración». Termina sola, o antes si se pulsa otra vez.
- **Reporte del día:** se arma con los pendientes terminados y los pedidos atendidos ese día; se quita lo que sobre y se añade qué sigue y qué bloquea. Se puede corregir. De lunes a viernes, desde las 17:30, un aviso lo recuerda una vez si falta.
- **Mi equipo** (`/equipo`): los reportes de cada día, quién espera a quién y qué vence. Lo ve cualquiera del servidor, y se puede filtrar por equipo. De un pedido solo se ve quién espera, a quién y de qué tipo es, **nunca el texto**. De un pendiente se ve el texto solo cuando vence.

El código está en `src/features/day/`, `server/modules/requests/`, `server/modules/tasks/` y `server/modules/reports/`. «No molestar» calla todos estos avisos.

## Hablar con alguien

Desde «Personas» (`/personas`), su perfil, su conversación o un pedido. Siempre se escribe para qué, y eso queda como pedido en su «Mi día» hasta que alguien diga que está resuelto. Lo que se puede hacer depende de dónde esté cada uno:

| La otra persona | Qué se ofrece |
| --- | --- |
| En tu misma sala | Nada que elegir: enciende tu micrófono |
| Disponible | Llamar; si estás en una sala, traerla a ella o hablar aparte, con un botón para volver después |
| En una sala que puedes ver | Entrar a su sala |
| En una sala privada de otro equipo | Tocar la puerta |
| En otra llamada, o tú en una | En 15 min o dejar aviso |
| En concentración | Dejar aviso. Un bloqueo puede sonar una vez |
| En «No molestar», ausente o sin conexión | Dejar aviso |

- Suena 30 segundos. Quien recibe la llamada puede hablar, dejarlo para dentro de 15 minutos, responder por escrito o ignorarla. Si ya está en otra llamada, el aviso es discreto.
- Al pulsar una sala se ve quién está y de qué hablan, sin entrar. Si hay gente, se entra con el micrófono apagado.
- **Puerta de una sala privada:** el nombre de la sala no se dice; solo que esa persona está «en una sala privada». Todos los que están dentro ven quién toca y el motivo, y cualquiera puede abrir. Quien entra así solo oye y habla: no ve el chat, la pizarra ni lo transcrito antes, y no puede traer a nadie. Si se está transcribiendo, lo ve y su voz también se anota. Su permiso vive en memoria y termina 30 segundos después de salir, o al reiniciar el servidor. Lo comprueba `test/api/talk.test.ts`.

El código está en `server/modules/talk/`, `src/features/talk/`, `src/store/talk.ts` (la llamada) y `src/store/where.ts` (dónde está cada uno). En el servidor, lo escrito pasa por `channelFor` y la llamada por `hears` o `enter`, que también dejan pasar a quien le abrieron.

## Reuniones

Lo que pasa en una sala desde que hay dos personas, o alguien usa una plantilla o herramienta, hasta que sale la última. El código está en `server/modules/meetings/` y `src/features/meeting/`. Las llamadas privadas no tienen nada de esto, salvo las reacciones.

- **En la sala:** «Herramientas» abre notas, tablero, votación, pizarra, temporizador y plantillas, además de transcribir y los sonidos. «Ver completo» da a las notas, el tablero o la votación todo el ancho de la llamada, sin las personas; los controles siguen abajo y no se descarga ninguna cámara. «Reaccionar» lanza emojis con tu nombre. Lo abierto queda como pestaña arriba.
- **Plantillas:** sus temas, minutos y herramientas están en `TEMPLATES` (`shared/schema/meetings.ts`). Al usar una se empieza a transcribir, si el servidor puede; cada persona decide si se anota lo suyo.
- **Notas:** cada cambio se guarda solo. Si dos personas escriben a la vez, `shared/mergeText.ts` une los dos textos.
- **Votación:** la opción ganadora se guarda como decisión. Con empate no se guarda nada.
- **Al terminar:** sale la última persona (se esperan 10 segundos) o quien administra la sala la termina para todos. Solo queda ficha si se usó una plantilla, se transcribió o se escribió algo.
- **La ficha:** resumen, pendientes, decisiones y transcripción, con una copia de las notas y de la pizarra, que también siguen en la sala. La lee quien ve la sala y la corrige quien estuvo o la administra.
- **Pendientes del resumen:** van a la lista de alguien solo si se nombra a una única persona que estuvo (`shared/owner.ts`). Los demás esperan a que se les ponga responsable.
- **Después:** las reuniones salen en «Mi día» («Reuniones de hoy» y «Qué me perdí») y al asomarse a la sala.
- **Si se borra la sala**, se borra lo que quedó. Una sala temporal que se cierra sola deja la ficha a quienes estuvieron, sin la pizarra.

## Comunicados y llamar a todos

Al crear o editar un canal de texto se escribe para qué sirve, que sale bajo su nombre, y quién puede escribir en él:

- **Todos.**
- **Solo quien lo administra:** los administradores y, en un canal privado, quien lidere todos sus equipos. Los demás leen y reaccionan.
- **Comunicados:** igual, y además cada mensaje avisa a todos, muestra «Visto por 8 de 11» y se queda en «Mi día» hasta pulsar «Enterado» (como mucho un mes). «Visto» sale de lo que cada persona ha leído (`reads`); «Enterado», de la tabla `acks`. A quien entra después no le llegan los anteriores.

**Llamar a todos** («Avisar» → «Reunión ahora», o el botón de «Personas») pide un motivo y lo puede hacer quien administra el canal. Desde un canal de texto abre una sala temporal con las mismas personas; desde una sala, llama a esa sala. Suena 30 segundos a quien está disponible y deja un aviso a quien está en otra llamada. «Es urgente» suena también en concentración; «No molestar», nunca. El mensaje se queda en el canal con «Unirme» mientras haya alguien. El código está en `server/modules/messages/announcements.ts`, `src/features/chat/Announcement.tsx` y `src/features/day/AskDialog.tsx`.

## Estados

Cada persona elige en «Mi perfil» (al pulsar su nombre, abajo) si está disponible, ausente, ocupada o en «No molestar», y escribe un mensaje en el globo que sale de su foto (Intro lo guarda). También se puede en «Mi cuenta», donde además se cambia el nombre. «No molestar» calla los avisos de menciones, mensajes privados y llamadas; los contadores siguen.

Quien está dentro de una sala de voz puede ponerle un estado (`PUT /api/voice/:id/status`), que ve quien puede ver la sala. Vive en memoria: se borra cuando la sala queda vacía o se reinicia el servidor.

## Avisos

Las menciones, los mensajes privados, los pedidos, los comunicados y las llamadas avisan también con useCord cerrado, mediante Web Push. Cada persona lo activa en cada dispositivo, con «Activar avisos» en la barra lateral o en «Mi cuenta» → «Avisos», donde además puede ocultar el texto del mensaje, enviarse una prueba o desactivarlos. Por defecto el texto se ve, también en la pantalla bloqueada. 

- **Quién avisa:** si la página está a la vista, ella misma; si está oculta o cerrada, el servidor. Se decide por dispositivo: tener el portátil abierto no calla el teléfono.
- **Dónde llegan:** Android; iPhone y iPad desde iOS 16.4, solo si se añade a la pantalla de inicio (hay que volver a iniciar sesión ahí); y en un ordenador, mientras el navegador siga en segundo plano. Hace falta HTTPS, salvo en `localhost`.
- **Sesión:** la suscripción se borra con ella: al salir, al cambiar la contraseña desde otro dispositivo, al ser expulsado o al caducar a los 30 días. Después hay que volver a entrar para recibir avisos.
- **Servicios externos:** los entregan Google, Apple, Mozilla o Microsoft, según el navegador. El contenido va cifrado, pero saben cuándo se avisa a cada dispositivo. El servidor solo llama a esos servicios (`PUSH_HOSTS` en `shared/schema.ts`).
- **Claves:** se crean solas y se guardan en la base de datos, así que entran en las copias. Si se pierden, cada dispositivo se suscribe de nuevo al abrir useCord.
- Borrar un mensaje no retira un aviso ya entregado. Leerlo lo retira solo en ese dispositivo.

Los iconos de la app instalada los dibuja `scripts/icons.ts`.

## Sonidos

`npm run sounds` descarga a `public/sounds/` los sonidos de Discord: ocho avisos y seis del panel. Ejecútalo en cada instalación antes de `npm run build`. Son de Discord, así que la carpeta no se sube al repositorio. Si falta alguno, la app usa un tono propio en su lugar.

`src/lib/sounds.ts` suena al entrar y salir, compartir pantalla, silenciar, recibir menciones o mensajes privados y en una llamada entrante. Se apagan en «Mi cuenta».

## Roles dentro de un equipo

Un administrador crea roles (por ejemplo «Team Leader») y los asigna en cada equipo: una persona puede llevar uno y ser miembro sin más en otro. En el código se llaman `positions`; `roles` son los equipos.

Con «Gestiona el equipo», esa persona puede, **solo para los equipos donde tiene el rol**:
- añadir y quitar miembros (no a otro líder);
- crear y editar canales y salas privados (no borrarlos, abrirlos al público ni compartirlos con un equipo que no lleva);
- silenciar, mover y sacar en esas salas (nunca a un administrador).

Un canal compartido entre varios equipos solo lo gestiona quien lleva todos. Añadir a alguien a un equipo le da acceso también a los canales compartidos de ese equipo. Todo queda en el «Registro». El permiso se comprueba con `canManage` en `server/core/access.ts`.

## Portada y entrada

Sin sesión, `/` es la portada (`src/features/landing/`); también es adonde llevan «Cerrar sesión» y el logo de la página de entrada. Con sesión, `/` es «Mi día», adonde lleva el logo del menú, y la portada se ve en `/portada`. Si la sesión caduca mirando un canal, se pide entrar ahí mismo y se vuelve a él. Las demás direcciones son `/entrar`, `/invitacion` y `/empezar` (los primeros pasos, solo para quien administra).

- La portada solo promete lo que la app ya hace. Si quitas o cambias una función, revísala.
- Sus dos imágenes salen de la app, con personas inventadas: `npm run build && npm run portada`. Rehazlas si cambia lo que se ve en ellas.
- Un enlace de invitación dice quién invita y a qué oficina. Quien lo tenga puede ver esos dos nombres sin sesión.
- La portada, los primeros pasos y la app se descargan por separado: quien solo mira la portada no baja la app entera.

## Cuentas

El alta requiere invitación. Con contraseña se pide nombre y correo. Se comprueba el formato del correo, sin enviar un mensaje de confirmación. Para entrar sirven tanto el nombre como el correo. Las cuentas anteriores conservan el acceso con su nombre. El correo solo se muestra en «Mi cuenta», donde también está «Cerrar sesión», al final.

### Acceso opcional con Google

1. Crea un cliente OAuth de tipo aplicación web y añade los orígenes de JavaScript autorizados según la [guía de Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). En local añade `http://localhost` y `http://localhost:3000` (también `http://localhost:5173` si usas Vite). En producción añade el origen HTTPS del servidor.
2. Define `GOOGLE_CLIENT_ID` en el entorno del servidor o en su `.env` y reinícialo. Solo hace falta el ID público. Sin él, el botón queda oculto.
3. Abre la invitación, pulsa «Continuar con Google» y elige tu nombre. Para volver basta el botón de Google y, si activaste los dos pasos, el código de autenticación o uno de respaldo.

Se guarda el identificador de Google y el correo verificado al registrarse. El servidor valida la firma, el emisor, el destinatario, la vigencia y el código asociado al navegador. El acceso usa el identificador de Google. No se vinculan cuentas por coincidencia de correo. Usar un enlace de recuperación de administrador convierte la cuenta de Google en una cuenta con contraseña y conserva la verificación en dos pasos.

En «Mi cuenta» → «Verificación en dos pasos» pulsa «Configurar» y confirma con tu contraseña o con la misma cuenta de Google. Añade la clave a tu aplicación de autenticación, introduce el código y guarda los ocho códigos de respaldo.

### Perfil

Quien no tiene foto ve una cara dibujada, siempre la misma, sobre su color (`src/lib/faces.ts`). «Elegir avatar», en «Mi perfil» y en «Mi cuenta», ofrece otras; la elegida se guarda como foto.

Pulsa tu foto en «Mi perfil» para cambiarla. En «Mi cuenta» también puedes ajustar la actual o quitarla. Para una foto fija, arrastra la imagen o usa las flechas y ajusta el zoom en la vista circular. «Guardar» sube solo el recorte y «Cancelar» conserva la foto anterior.

Para una **foto animada**, elige un GIF o WebP animado de hasta 5 MB. Revisa la vista previa circular y pulsa «Guardar». Se sube el archivo completo y se muestra centrado, sin zoom ni ajuste manual. Quien haya activado la opción de reducir movimiento en su sistema verá solo el primer fotograma.

«Personalizar perfil», en «Mi cuenta» y en «Mi perfil», abre el editor de tu tarjeta. A la izquierda se ve como la verá el equipo; nada cambia hasta pulsar «Guardar perfil». Puedes elegir:

- **Banner:** uno de los once propios, que traen sus dos colores, o «Subir el tuyo». De una imagen fija se guarda un recorte de 960 × 320 píxeles; un GIF o WebP animado, de hasta 10 MB, se guarda entero, se muestra centrado y no se puede ajustar. Se guarda en `data/avatars/`, junto a las fotos.
- **Estilo del nombre:** Normal, Píxel, Gótica, Neón, Cómic o Cartel.
- **Marco de la foto:** Ninguno, Cordón, Órbita o Píxel.
- **Colores:** dos, que tiñen la tarjeta. «Usar los del banner» los toma de la imagen.

«Mezclar» propone una combinación al azar. Nada de esto cambia tu nombre en el chat ni en las llamadas, donde su color sirve para distinguir a las personas. Quien pide menos movimiento en su sistema ve los banners y los marcos quietos.

Al pulsar el nombre de alguien sale su tarjeta. «Ver perfil completo» la amplía, con «Llamar» y, si está en una sala que puedes ver, «Unirse».

Los banners están en `public/banners/`. `scripts/pixel-banners.ts` dibuja los cinco de píxeles y `scripts/banners.ts` los otros seis; para añadir otro, dibújalo en uno de los dos y ponle nombre y colores en `src/features/profile/banners.ts`. Los estilos y los marcos están en `LETTERINGS` y `FRAMES` (`shared/schema.ts`), y se dibujan en `src/features/profile/Identity.tsx` y `src/styles/profile.css`. Las letras son de Fontsource, con licencia OFL.

- **Dos pasos:** códigos TOTP (`server/modules/auth/totp.ts`) y ocho códigos de respaldo de un solo uso. La clave se guarda sin cifrar en la base de datos, así que protege `data/` y sus copias.
- **Recuperación:** un administrador crea un enlace de un uso, válido 24 horas. No salta los dos pasos; si alguien pierde el teléfono, el administrador puede quitarlos.
- **Aviso:** con esos dos poderes, un administrador puede entrar en la cuenta de otra persona y leer sus mensajes privados. Queda en el «Registro», y la persona nota que su contraseña ya no funciona.
- Toda acción de administración nueva se anota con `log(...)` (`server/core/directory.ts`), sin contraseñas, códigos ni texto de mensajes.

`test/support/a11y.ts` revisa nombres de controles, contraste, tamaño táctil y desbordes. Pásalo por las pantallas nuevas.

## Trabajo en equipo

1. Toma una tarea en Notion, márcala «In progress» y asígnatela.
2. Crea una rama según Gitflow, `feature/...` o `bugfix/...` desde `main`. Los nombres de ramas, commits y pull requests están en [AGENTS.md](AGENTS.md#ramas-gitflow).
3. Antes del pull request: `npm run typecheck`, `npm test` y, si tocas la interfaz o las llamadas, `npm run test:e2e`.
4. Otra persona revisa antes de unir.

Pendiente de montar: revisión automática con GitHub Actions y datos de ejemplo.

## Para agentes de IA

- Lee esta guía y [PLAN.md](PLAN.md) antes de cambiar código.
- Revisa `git status` primero: puede haber trabajo sin commitear de otra persona. No lo descartes ni lo incluyas en tus commits sin permiso.
- No hagas commit, push ni escribas en GitHub o Notion sin que te lo pidan.
- No borres ni modifiques `data/` o `.env`, y no detengas servidores que no hayas iniciado.
- Informa qué probaste y qué no.

## Lo que viene después

Instalar en el servidor y hacer la beta; luego, app de escritorio con Tauri 2. Para producción usa `compose.prod.yml`: **no expongas `compose.yml` a internet**.
