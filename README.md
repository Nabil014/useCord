# useCord

App web privada de comunicación para un equipo, parecida a Discord: canales de texto, salas de voz y video de hasta 100 personas, cámaras por páginas y pantalla compartida hasta 1440p a 60 fps. Acceso solo por invitación.

Esta guía es para personas y para agentes de IA que continúen el desarrollo.

## Estado (26 dic 2026)

- **Funciona:** cuentas por invitación, chat en vivo, archivos (200 MB), canales, expulsar miembros, no leídos, voz, cámara y pantalla compartida.
- **Sigue:** etapa 2, canales y permisos (tareas 8 a 14).
- **Sin probar:** pantalla real a 60 fps, Edge, Firefox, Safari, uso por internet y el modo `dev`.
- **En curso:** hay un rediseño de la interfaz (`src/Icon.tsx`, `src/Person.tsx`, `src/assets/`, estilos). Al escribir esta guía no estaba commiteado ni se había verificado. Coordina antes de tocar `src/`.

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

En el primer arranque la terminal muestra una invitación. Entra en la web, elige «Tengo una invitación» y úsala: esa cuenta es la administradora.

Para desarrollar con recarga automática, en dos terminales: `npm run dev:server` y `npm run dev:web` (http://localhost:5173).

Cada persona tiene su propia base de datos en `data/` y su propio `.env`. Ninguno de los dos se sube al repositorio.

## Pruebas

| Comando | Qué comprueba | Necesita |
|---|---|---|
| `npm run typecheck` | Tipos de TypeScript | Nada |
| `npm test` | Servidor, migraciones y distribución de cámaras | Nada |
| `npm run build && npm run test:e2e` | Funciones completas en Chrome | LiveKit, `.env` |
| `npm run test:load -- crowd` | 100 personas en una sala | LiveKit, Docker |
| `npm run test:load -- quality` | Resolución y fps reales de la pantalla | LiveKit |
| `npm run test:load -- screens` | 1 y 3 pantallas, hasta 96 espectadores | LiveKit, Docker |

Variables opcionales: `SHOTS=<carpeta>` guarda capturas, `HEADED=1` muestra el navegador, `GPU=1` intenta usar la tarjeta gráfica en `test:load`.

Las pruebas usan bases de datos temporales y no tocan `data/`. `test:e2e` prueba lo compilado en `dist/`, así que compila antes.

## Arquitectura

```
Navegador ──HTTP /api──► Node + Express ──► SQLite (data/usecord.db) y data/files/
   │     └──WebSocket /ws──┘      │
   └────── WebRTC ──────► LiveKit ◄┘ (tokens y expulsiones)
```

| Ruta | Contenido |
|---|---|
| `shared/schema.ts` | Contrato cliente-servidor: validaciones Zod y tipos |
| `server/app.ts` | API, WebSocket, sesiones, permisos y archivos |
| `server/db.ts` | Conexión y migraciones |
| `server/index.ts` | Arranque y variables de entorno |
| `src/App.tsx` | Canales, miembros y conexión en vivo |
| `src/Chat.tsx` | Mensajes y archivos |
| `src/Call.tsx` | Llamada, cámaras y pantalla compartida |
| `src/layout.ts` | Qué cámaras se ven y en qué orden |
| `test/` | Pruebas; `harness.ts` es la base de las de navegador |
| `deploy/livekit.yaml`, `compose.yml` | LiveKit local, solo accesible desde tu máquina |

Variables del servidor: `PORT`, `HOST` (por defecto `127.0.0.1`), `DATA_DIR`, `MAX_UPLOAD_MB`, `PUBLIC_HTTPS=1` (cookie segura detrás de un proxy) y las `LIVEKIT_*` que genera `npm run setup`.

## Reglas al programar

- **TypeScript sin compilación en el servidor:** Node ejecuta los `.ts` directamente. Importa con la extensión `.ts`, usa `import type` y no uses `enum` ni propiedades en el constructor.
- **Toda entrada se valida** con un esquema de `shared/schema.ts`.
- **Rutas nuevas:** regístralas después del middleware de sesión en `server/app.ts`, y comprueba el permiso en el servidor. Ocultar un botón no es un permiso.
- **Archivos subidos:** solo imágenes y videos de la lista `INLINE` se muestran en el navegador; el resto se descarga.
- **Textos de la interfaz y errores en español.**
- **Pruebas de navegador:** buscan botones y campos por su nombre accesible. Si cambias un texto o `aria-label`, actualiza las pruebas.

## Base de datos

SQLite, incluido en Node. Para cambiar el esquema, añade un paso **al final** de `migrations` en `server/db.ts`. Nunca edites uno ya publicado.

⚠️ Las migraciones se numeran por posición. Si dos ramas añaden una a la vez, una base local puede saltarse un cambio. Coordina quién añade migraciones hasta que se registren por nombre.

## Antes de la etapa 2 (canales privados)

Hoy cualquier miembro con sesión puede ver todo. Para que un canal sea privado hay que filtrar **todos** estos puntos en el servidor:

1. Lista de canales (`GET /api/me` y el evento `channels`).
2. Leer, enviar y borrar mensajes.
3. El evento en vivo de mensajes: `broadcast` envía a todos.
4. La presencia: indica quién está en cada sala.
5. Descargar archivos: `GET /api/files/:id` solo exige sesión.
6. El token de LiveKit (`POST /api/voice/:id/token`), y sacar de la sala a quien pierda el acceso.

Añade pruebas que intenten acceder sin permiso a cada uno.

## Trabajo en equipo

1. Toma una tarea en Notion, márcala «In progress» y asígnatela.
2. Crea una rama desde `main`: `feat/...` o `fix/...`.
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

Publicación (servidor dedicado, HTTPS, TURN, copias de seguridad) y app de escritorio con Tauri 2. Todavía no hay `Dockerfile` de la app ni configuración de producción: **no expongas `compose.yml` a internet**.
