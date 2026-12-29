---
description: Probar la rama actual y abrir su pull request con el formato del equipo
---

Abre el pull request de la rama actual siguiendo AGENTS.md. $ARGUMENTS

1. Comprueba que no estás en `main` y que el nombre de la rama sigue AGENTS.md. Revisa `git status` y `git diff origin/main...HEAD`. Si hay cambios que no son de la tarea, pregunta.
2. Ejecuta `npm run typecheck` y `npm test`. Si cambió la interfaz o las llamadas, también `npm run build && npm run test:e2e`. Si algo falla, para y cuéntalo.
3. Si el cambio se ve en pantalla, revisa la interfaz con la skill `revisar-ui`.
4. Haz commit de lo que falte, con el formato `tipo: descripción`, y sube la rama.
5. Crea el PR contra `main`, con el título en el mismo formato, `.github/pull_request_template.md` y `Closes #N`.
6. Si el issue no recoge algo que se decidió al programar, añádelo.
