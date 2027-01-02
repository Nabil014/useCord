# Plan: versión web para useTeam

Primero la web. El escritorio (Tauri 2) viene después y reutiliza la misma interfaz.

`[x]` hecho y probado en local · `[~]` programado, falta probarlo · `[ ]` pendiente

## Tecnologías

| Parte | Tecnología | Estado |
|---|---|---|
| Lenguaje | TypeScript | En uso |
| Interfaz | React + Vite, Tailwind CSS | En uso |
| Menús accesibles | Base UI | En uso |
| Iconos y avisos | Lucide y Sonner | En uso |
| Pizarra | Excalidraw | En uso |
| Servidor | Node + Express | En uso |
| Tiempo real (chat, presencia) | WebSocket (ws) | En uso |
| Voz, cámara y pantalla | LiveKit | En uso |
| Base de datos | SQLite | En uso |
| Búsqueda | SQLite FTS5 | Añadir |
| Validación de datos | Zod | En uso |
| Notificaciones | Web Push | En uso |
| Pruebas | node:test + Playwright | En uso |
| Publicación | Docker Compose + Caddy (HTTPS) | Añadir al final |
| Copias de seguridad | Litestream, y copia aparte de los archivos | Añadir al final |

SQLite basta para una empresa en un solo servidor. Se pasaría a PostgreSQL solo si hicieran falta varios servidores.

## Ya hecho
- [x] Cuentas por invitación, chat en vivo y archivos
- [x] Voz, cámara y pantalla compartida entre 2 usuarios simulados en Chrome
- [x] Crear y borrar canales, expulsar miembros, historial y no leídos

- [x] Editar el nombre y la foto del servidor (recorte, posición y zoom) con permisos de administración y actualización en vivo

## Etapa 1. Base y video
- [x] 1. Migrar a TypeScript y validar los datos con Zod
- [x] 2. Cambios de base de datos versionados (migraciones)
- [x] 3. Probar en el navegador canales, expulsión, historial y no leídos
- [x] 4. Sala con 100 participantes simulados
- [~] 5. 1080p y 1440p a 60 fps: logrado compartiendo una pestaña animada; falta una pantalla real
- [x] 6. De 1 a 3 pantallas a la vez; medir CPU y ancho de banda
- [ ] 7. Probar en Edge, Firefox y Safari (no están instalados o falta permitir su automatización)

### Resultados (26 dic 2026, MacBook con Apple M5, todo en local, Chrome sin ventana)
| Prueba | Resultado |
|---|---|
| 100 personas, 98 con cámara | Las 7 páginas cargan; cada espectador descarga 15 cámaras, 2,4 Mbps |
| Juegos (1080p60) y Máxima (1440p60), movimiento suave | 60 fps, 1,7 a 1,9 Mbps |
| Imagen de ruido (peor caso) | Cae a 7–17 fps: la codificación fue por software (OpenH264) |
| Texto (1440p15) | 15 fps, 0,2 Mbps |
| 3 pantallas con 96 espectadores simulados | 451 Mbps (mínimo, no todos piden calidad completa); LiveKit usa cerca de 1 núcleo |

**Servidor:** el inicial (8 núcleos, 32 GB, 1 Gbps) alcanza para el uso normal. El límite es la red, no el procesador: 100 personas viendo una pantalla al máximo de 1080p60 serían unos 900 Mbps.

Para repetir: `npm run test:load -- crowd`, `quality` o `screens` (requiere Docker y `npm run livekit`).

## Etapa 2. Canales y permisos
- [x] 8. Categorías plegables con texto y voz mezclados
- [x] 9. Cambiar nombres y ordenar arrastrando
- [x] 10. Roles por equipo
- [x] 11. Canales privados, protegidos en mensajes, archivos, avisos, presencia y llamadas
- [x] 12. Pruebas automáticas de acceso a canales ajenos
- [x] 13. Límite de personas y de pantallas por sala
- [x] 14. Salas temporales

**Listo cuando:** la estructura de useTeam está replicada y nadie ve un canal ajeno.

## Etapa 3. Chat
- [x] 15. Editar mensajes, respuestas y reacciones
- [x] Reaccionar con cualquier emoji, con buscador en español
- [x] Superreacciones, con animación para quien ve el mensaje
- [x] 16. Menciones y notificaciones
- [~] Avisos de menciones y mensajes privados con la app cerrada (Web Push). Probado en Chrome para Mac, con entrega real; faltan teléfonos y los demás navegadores.
- [ ] Avisos de llamadas privadas con la app cerrada
- [x] 17. Búsqueda, respetando los permisos
- [x] 18. Mensajes privados
- [x] Reenviar mensajes a otro canal o a una persona
- [x] Fijar mensajes, con barra y lista en cada chat
- [x] Mensajes largos, de hasta 20 000 caracteres, plegados a partir de 4000
- [x] Pizarra compartida por canal con Excalidraw, con imágenes

## Etapa 4. Llamadas
- [x] En la sala de voz, mostrar la barra superior y los controles al pasar el puntero y ocultarlos con un fundido al salir
- [x] Cuadrícula con personas y pantallas compartidas, y foco al pulsar cualquiera
- [x] Acciones sobre cada persona en la llamada: dejar de oírla, ocultar su video, enviarle un mensaje y ver su perfil
- [x] Pausar en la cuadrícula las pantallas ajenas a los 30 segundos para ahorrar ancho de banda
- [x] Elegir resolución y fps antes de compartir pantalla desde la sala o la barra lateral (720p, 1080p y 1440p)
- [x] Elegir si entrar silenciado o ensordecido desde el perfil
- [x] 19. Elegir micrófono, cámara y altavoz
- [x] 20. Volumen por persona
- [x] 21. Pulsar para hablar (con la pestaña activa)
- [x] 22. Silenciar, mover o sacar a otros
- [x] 23. Llamadas privadas
- [x] Panel de sonidos, con sonidos propios y del equipo
- [x] Reloj con el tiempo que cada sala lleva con gente

## Etapa 5. Cuentas y acabado
- [x] 24. Perfil: foto con recorte y zoom, nombre y estado
- [x] Foto de perfil animada en GIF o WebP, con vista previa y movimiento reducido
- [x] Banner y dos colores en la tarjeta de perfil
- [x] Editor de perfil con vista previa, once banners, estilo del nombre, marco de la foto y perfil completo
- [x] Temas del servidor: seis propios con su banner y seis de VS Code
- [x] 25. Cambiar contraseña y enlace de recuperación creado por un administrador
- [x] 26. Verificación en dos pasos
- [x] Registro con correo privado e inicio con nombre o correo y contraseña
- [~] Google por invitación con dos pasos opcionales. Probado con identidad simulada en Chrome. Falta probar con un cliente real de Google.
- [x] 27. Registro de acciones de administradores
- [x] 28. Diseño para móvil y accesibilidad

**Etapas 3 a 5 listas cuando:** un equipo puede trabajar un día entero sin Discord.

## Etapa 6. Publicar
- [~] 29. Servidor, dominio, HTTPS, TURN y firewall: preparado y probado en local; falta instalarlo en un servidor real
- [~] 30. Copias de seguridad y prueba de restauración: automático y probado en local; falta en el servidor y sacar las copias fuera
- [~] 31. Alertas de caídas, disco y ancho de banda: probado en local; falta el webhook y la revisión externa
- [ ] 32. Beta con un equipo, luego 30 personas y después toda la empresa (ver `deploy/BETA.md`)

## Etapa 7. Versión 2 (issue #62)
El diseño y las funciones del prototipo ([PROTOTIPO.md](PROTOTIPO.md)) en la app.
- [x] Código por módulos, Tailwind y diseño nuevo en todas las pantallas
- [x] Pedidos, pendientes, «Mi día», concentración, reporte y «Mi equipo»
- [x] Comunicados con «Enterado», `@todos` y llamar a todos
- [x] Llamar con un motivo y tocar la puerta
- [x] Reuniones: plantillas, herramientas, ficha y decisiones
- [x] Portada, invitación con nombre y primeros pasos
- [ ] Integraciones, que necesitan claves: Google Calendar, GitHub, Telegram y OpenProject
- [ ] Envío de correos: código al registrarse y recuperar la contraseña sin un administrador
- [ ] Varias empresas en una instalación, y cobro

## Después: escritorio
Alternativa en estudio: una app nativa y el servidor en Rust, con sus tareas en [PLAN-RUST.md](PLAN-RUST.md). La etapa A decide entre esa opción y la de abajo.

Tauri 2 con atajos globales, bandeja del sistema y notificaciones nativas. Queda por probar si comparte pantalla en Mac; si falla, esa parte se hace en Rust con el SDK de LiveKit. La firma va al final.

## Fuera de esta versión
Apps móviles, grabación, bots, varios servidores e importar el historial de Discord.
