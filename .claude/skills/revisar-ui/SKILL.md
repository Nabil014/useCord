---
name: revisar-ui
description: Revisar la interfaz y la experiencia de uso en useCord. Úsala en todo cambio que se vea en pantalla (componentes, estilos, textos, estados o animaciones), antes de darlo por terminado o al revisar un PR.
---

# Revisar la interfaz de useCord

Un cambio visible no está terminado porque las pruebas pasen. Míralo.

## Cómo

1. Compila y abre la pantalla cambiada con datos de prueba, nunca con `data/`. Haz una captura y mírala de cerca.
2. Recorre la lista de abajo. Para detalles y animaciones, aplica además `.claude/skills/emil-design-eng/SKILL.md`.
3. Corrige lo que falle sin esperar a que lo pidan.
4. Cuenta lo encontrado en una tabla «Antes | Después | Por qué», y di qué no probaste.

## Lista

- **Espacio:** nada toca ni se amontona con lo de al lado (avatares, cajas, bordes). Márgenes como los de su entorno.
- **Nada salta:** lo que aparece y desaparece (avisos, errores, barras) no mueve lo que se está leyendo.
- **Legibilidad:** letra de 12 px como mínimo, contraste de 4.5:1, colores de las variables del tema (`src/styles/themes.css`), sin colores sueltos.
- **Temas:** se ve bien en Oficina (claro) y en alguno oscuro.
- **Estados:** vacío, cargando, error, texto muy largo y muchos elementos.
- **Teléfono:** a 390 y 320 px, sin desbordes y con zonas táctiles de 44 px.
- **Teclado y lectores:** se llega con el teclado, el foco se ve, los botones tienen nombre y los avisos usan `role="status"` o `role="alert"`.
- **Movimiento:** sin animación en lo que se ve muchas veces al día; si la hay, corta y respetando `prefers-reduced-motion`.
- **Textos:** en español, breves y con las mismas palabras que el resto de la app.

`test/support/a11y.ts` (`problems(page)`) detecta contraste, nombres, tamaño táctil y desbordes. Llámalo en la prueba de navegador con lo nuevo a la vista. No detecta que algo se vea apretado.
