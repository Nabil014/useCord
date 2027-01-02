# Instrucciones para agentes

useCord es una app web privada de equipo parecida a Discord. Antes de cambiar nada, lee [README.md](README.md) (en especial «Reglas al programar» y «Para agentes de IA») y [PLAN.md](PLAN.md).

## Contexto rápido

- **Piezas:** React 19 y Vite (`src/`), Node 24 con Express y WebSocket (`server/`), SQLite, LiveKit en Docker. `shared/schema.ts` es el contrato entre cliente y servidor, con un archivo por tema en `shared/schema/`.
- **TypeScript:** Node ejecuta los `.ts` sin compilar: importa con `.ts`, usa `import type` y no uses `enum`.
- **Servidor por módulos:** cada tema tiene sus rutas en `server/modules/`, lo común está en `server/core/` y `server/app.ts` solo los une.
- **Web por funciones:** cada función está en `src/features/` y usa otra solo por su `index.ts`; lo compartido, en `src/store/`, `src/ui/` y `src/lib/`. Ver «Estructura de la web» en el README.
- **Idioma:** interfaz, errores, documentación, commits, issues y PR en español.
- **Permisos:** se comprueban en el servidor. Una ruta o un evento sobre un canal pasa por `visible` o `channelFor` y lleva su prueba en `test/api/permissions.test.ts`.
- **Pruebas:** las de una pieza van junto a su código (`drafts.test.ts`); las del servidor en `test/api/` y las de navegador en `test/browser/`, un archivo por tema.
- **Base de datos:** las migraciones van al final de `migrations` en `server/core/db.ts` y se numeran por posición. Antes de añadir una, mira si otra rama abierta también lo hace.
- **Rust:** [PLAN-RUST.md](PLAN-RUST.md) explica qué implica para las funciones nuevas mientras el plan siga.

## Interfaz

En todo cambio que se vea en pantalla, antes de darlo por terminado sigue `.claude/skills/revisar-ui/SKILL.md`. Es una guía en texto: aplícala aunque tu herramienta no cargue skills.

## Límites

- No hagas commit, push ni escribas en GitHub o Notion sin que te lo pidan.
- No borres ni modifiques `data/` o `.env`. Antes de arrancar una versión con migraciones nuevas, copia `data/`.
- No detengas servidores que no hayas iniciado, ni incluyas en tus commits trabajo de otra persona.

## Tareas e issues

1. El seguimiento está en la base «📋 Tareas» de la página useCord en Notion, y el detalle técnico en los issues de GitHub. No se sincronizan solos: actualiza los dos.
2. Antes de empezar, comprueba que nadie la tenga: responsable en Notion y en el issue, y PR abiertos. Márcala «In progress» y asígnatela.
3. Un issue sigue la plantilla de `.github/ISSUE_TEMPLATE/tarea.md`. Si al programar aparece un criterio o una decisión que falta, añádelo al issue.

## Ramas (Gitflow)

Por ahora, sin `develop`: la app aún no está en producción, así que todo sale de `main` y vuelve a `main`.

| Rama | Para qué |
| --- | --- |
| `feature/25-aviso-escribiendo` | Una función |
| `bugfix/31-nombre-corto` | Un fallo |

- Una rama por tarea, desde `main` actualizada. Nombre en español, en minúsculas y con guiones, con el número del issue si lo hay.
- No se sube nada directamente a `main`: todo entra por pull request.
- Se une con *merge commit*, sin *squash* ni *rebase*, y se borra la rama unida.
- Cuando se publique, se añadirán `develop`, `release/` y `hotfix/` y se actualizará esta sección.

## Commits

- Formato `tipo: descripción`, o `tipo(área): descripción`. La descripción va en español, en infinitivo, sin punto final y en 72 caracteres como mucho.
- Tipos: `feat` (función), `fix` (arreglo), `docs`, `style` (formato, sin cambiar lo que hace), `refactor`, `test` y `chore` (dependencias, configuración, versiones).
- Ejemplos: `feat(chat): avisar de quién está escribiendo`, `fix: no perder el borrador al cambiar de canal`.
- Un commit por cambio con sentido propio. El porqué va en el cuerpo.

## Pull requests

- El título usa el formato de los commits: `feat(chat): avisar de quién está escribiendo`.
- Va contra `main`.
- Antes de abrirlo: `npm run typecheck`, `npm test` y, si tocas la interfaz o las llamadas, `npm run build && npm run test:e2e`.
- Usa `.github/pull_request_template.md`. Con `Closes #N` el issue se cierra al unir.
- Di qué probaste y qué no, incluidos los fallos intermitentes.
- Si cambia cómo funciona algo, actualiza README.md en el mismo PR.
- Otra persona revisa antes de unir.
