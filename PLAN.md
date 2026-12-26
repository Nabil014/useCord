# Plan: versión web para useTeam

Primero la web. El escritorio (Tauri 2) viene después y reutiliza la misma interfaz.

`[x]` hecho y probado en local · `[~]` programado, falta probarlo · `[ ]` pendiente

## Tecnologías

| Parte | Tecnología | Estado |
|---|---|---|
| Lenguaje | TypeScript | Migrar desde JavaScript |
| Interfaz | React + Vite, CSS propio | En uso |
| Arrastrar y ordenar | dnd-kit | Añadir |
| Menús y diálogos accesibles | Radix UI | Añadir |
| Servidor | Node + Express | En uso |
| Tiempo real (chat, presencia) | WebSocket (ws) | En uso |
| Voz, cámara y pantalla | LiveKit | En uso |
| Base de datos | SQLite | En uso |
| Búsqueda | SQLite FTS5 | Añadir |
| Validación de datos | Zod | Añadir |
| Notificaciones | Web Push | Añadir |
| Pruebas | node:test + Playwright | En uso |
| Publicación | Docker Compose + Caddy (HTTPS) | Añadir al final |
| Copias de seguridad | Litestream, y copia aparte de los archivos | Añadir al final |

SQLite basta para una empresa en un solo servidor. Se pasaría a PostgreSQL solo si hicieran falta varios servidores.

## Ya hecho
- [x] Cuentas por invitación, chat en vivo y archivos
- [x] Voz, cámara y pantalla compartida entre 2 usuarios simulados en Chrome
- [~] Crear y borrar canales, expulsar miembros, historial y no leídos

## Etapa 1. Base y video
- [ ] 1. Migrar a TypeScript y validar los datos con Zod
- [ ] 2. Cambios de base de datos versionados (migraciones)
- [ ] 3. Probar en el navegador lo marcado con `[~]`
- [ ] 4. Sala con 100 participantes simulados
- [ ] 5. Pantalla real en 1080p y 1440p a 60 fps
- [ ] 6. De 1 a 3 pantallas a la vez; medir CPU y ancho de banda
- [ ] 7. Probar en Edge, Firefox y Safari

**Listo cuando:** las llamadas son estables y sabemos qué servidor hace falta.

## Etapa 2. Canales y permisos
- [ ] 8. Categorías plegables con texto y voz mezclados
- [ ] 9. Cambiar nombres y ordenar arrastrando
- [ ] 10. Roles por equipo
- [ ] 11. Canales privados, protegidos en mensajes, archivos, avisos, presencia y llamadas
- [ ] 12. Pruebas automáticas de acceso a canales ajenos
- [ ] 13. Límite de personas y de pantallas por sala
- [ ] 14. Salas temporales

**Listo cuando:** la estructura de useTeam está replicada y nadie ve un canal ajeno.

## Etapa 3. Chat
- [ ] 15. Editar mensajes, respuestas y reacciones
- [ ] 16. Menciones y notificaciones
- [ ] 17. Búsqueda, respetando los permisos
- [ ] 18. Mensajes privados

## Etapa 4. Llamadas
- [ ] 19. Elegir micrófono, cámara y altavoz
- [ ] 20. Volumen por persona
- [ ] 21. Pulsar para hablar (con la pestaña activa)
- [ ] 22. Silenciar, mover o sacar a otros
- [ ] 23. Llamadas privadas

## Etapa 5. Cuentas y acabado
- [ ] 24. Perfil: foto, nombre y estado
- [ ] 25. Cambiar contraseña y enlace de recuperación creado por un administrador
- [ ] 26. Verificación en dos pasos
- [ ] 27. Registro de acciones de administradores
- [ ] 28. Diseño para móvil y accesibilidad

**Etapas 3 a 5 listas cuando:** un equipo puede trabajar un día entero sin Discord.

## Etapa 6. Publicar
- [ ] 29. Servidor, dominio, HTTPS, TURN y firewall
- [ ] 30. Copias de seguridad y prueba de restauración
- [ ] 31. Alertas de caídas, disco y ancho de banda
- [ ] 32. Beta con un equipo, luego 30 personas y después toda la empresa

## Después: escritorio
Tauri 2 con atajos globales, bandeja del sistema y notificaciones nativas. Queda por probar si comparte pantalla en Mac; si falla, esa parte se hace en Rust con el SDK de LiveKit. La firma va al final.

## Fuera de esta versión
Apps móviles, grabación, bots, varios servidores e importar el historial de Discord.
