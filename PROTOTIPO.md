# Prototipo del rediseño

Qué tiene el prototipo del nuevo diseño y cómo funciona cada parte. Estado al 1 de enero de 2027.

- **Prototipo:** https://claude.ai/artifact/Xef3SNBs9nbWPqEHpDSTXZ (ahora es público: lo ve cualquiera que tenga el enlace)
- **Para entrar:** «Entrar» → «Continuar con Google». Es simulado: no abre ninguna cuenta.
- **No es la app real.** Es una página de demostración, sin servidor. No cambia nada del código de useCord.
- **No guarda nada.** Al recargar vuelve a los datos de ejemplo.

## Objetivo del producto

Que lo hablado en una reunión termine en trabajo hecho:

> Se reúnen → la transcripción se resume → salen decisiones y pendientes → se vuelven tareas → en la próxima reunión aparece lo que falta.

Nadie tiene que tomar notas.

Y que durante el día nadie se quede esperando una respuesta: cada persona ve qué tiene pendiente y quién la necesita.

Está pensado para empresas organizadas en equipos, donde cada equipo tiene sus salas.

## Qué hay en el menú

1. **Pedir ayuda o revisión:** botón siempre visible.
2. **Buscar.**
3. **Mi día:** es lo primero que se ve al entrar. Tiene dos vistas: «Lo mío» y «Mi equipo».
4. **Personas:** con quién se puede hablar ahora.
5. **Mensajes:** conversaciones privadas.
6. **Documentos:** decisiones y notas.
7. **Agenda.**
8. **Integraciones.**
9. **Canales:** para escribir.
10. **Salas, por equipo:** para hablar.

## Conceptos

| Concepto | Qué es |
|---|---|
| **Sala** | Lugar permanente de un equipo. Puede ser para toda la empresa o solo para ese equipo |
| **Reunión** | Lo que pasa en una sala desde que entra la primera persona hasta que sale la última |
| **Ficha** | Lo que queda de una reunión: resumen, pendientes, decisiones, notas, pizarra y transcripción |
| **Pendiente** | Lo que alguien tiene que hacer. Sale del resumen, o se añade a mano en «Mi día» |
| **Canal** | Lugar para escribir. Para hablar se usa una sala |
| **Comunicado** | Mensaje que llega a todos y muestra cuántos lo vieron |
| **Pedido** | Lo que alguien necesita de otra persona: revisión de un PR, una duda o un bloqueo |
| **Reporte** | Qué hizo una persona en el día, qué sigue y qué le bloquea |
| **Decisión** | Lo que se eligió, por qué y qué se descartó |

## Cómo leer el estado

- **Funciona:** se puede usar dentro del prototipo.
- **Simulado:** se ve el resultado, pero no ocurre de verdad.

## 1. Landing y acceso

| Función | Cómo funciona | Estado |
|---|---|---|
| Landing | Presenta salas, resumen de reunión, día de trabajo, canales, herramientas, integraciones y dudas | Funciona |
| Iniciar sesión | Con Google o con correo y contraseña. Acepta datos cualesquiera | Simulado |
| Recuperar contraseña | Pide el correo y confirma el envío | Simulado |
| Crear oficina | Cinco pasos: cuenta, código, empresa, equipos e invitar. Se abre una oficina con ese nombre, una sala por equipo y los canales Anuncios y General | Funciona; los correos y el código son simulados |
| Llegar con invitación | Muestra quién invita y a qué empresa, y entra directo | Simulado |

## 2. El día de trabajo

Al entrar se abre «Mi día», fuera de las llamadas.

| Función | Cómo funciona | Estado |
|---|---|---|
| Mi día | Quién te espera, lo que pediste, comunicados sin leer, tus pendientes por fecha, reuniones de hoy y reuniones sin ti | Funciona |
| Pedir | Siempre a mano: en el menú, en un botón flotante en el teléfono y en «Herramientas» durante una llamada. Revisión de PR (con su enlace), duda o bloqueo. Se envía o se llama en el momento | Funciona; la otra persona responde de forma simulada |
| Atender un pedido | Responder, hablar ahora o en 15 minutos. Un PR se empieza a revisar y se aprueba o se piden cambios | Funciona; no cambia nada en GitHub |
| Llamada con motivo | Aparece quién llama y para qué, con tres respuestas: hablar ahora, en 15 min o por texto | Simulada: Elena llama a los 9 segundos de entrar |
| No interrumpir | En una llamada, el aviso es discreto. En concentración, espera en «Mi día»; solo un bloqueo suena una vez | Funciona |
| Concentrarme 1 hora | Los demás te ven ocupado. Hay que terminarla a mano | Funciona |
| Reporte del día | Lo ve todo el equipo. Se arma con lo que hiciste; quitas lo que sobre y añades qué sigue y qué te bloquea. Un aviso lo recuerda si falta | Funciona; no se envía a nadie, y el aviso sale al minuto de entrar |
| Mi equipo | Visible para todos: quién espera, qué vence hoy y los reportes | Funciona, con ejemplos |
| Personas | Quién está disponible, en una sala, en concentración o fuera. Enviar mensaje, saludar, hablar o dejar aviso | Funciona; las demás personas son simuladas |

### Qué pasa al pulsar «Hablar»

Se puede pulsar la foto de una persona en el chat o en una sala, su nombre en un pendiente, o «Hablar» en «Personas». Siempre se escribe el motivo.

| Tú | La otra persona | Qué pasa |
|---|---|---|
| En una sala | En la misma sala | No hay llamada: se activa tu micrófono |
| Sin sala | Disponible | Le suena. Si acepta, se abre una sala para los dos |
| Sin sala | En una sala abierta | Entrar a su sala, dejar aviso o hablar en 15 minutos |
| Sin sala | En una sala privada de otro equipo | Tocar la puerta, dejar aviso o hablar en 15 minutos |
| En una sala | Disponible | Invitarle a tu sala, hablar aparte o dejar aviso |
| En una sala | En otra sala | Dejar aviso o hablar en 15 minutos |
| Cualquiera | En concentración | Dejar aviso. Un bloqueo puede sonar una vez |
| Cualquiera | Fuera | Dejar aviso |

- Si no contesta, el pedido queda en su «Mi día». En el prototipo, Marta nunca contesta y la espera dura 8 segundos; en la app serían 30.
- Al entrar a una sala con gente, el micrófono empieza apagado. Al aceptar una llamada, encendido.
- Al salir se pregunta «¿Quedó resuelto?». Solo con un sí se cierra el pedido.
- Después de hablar aparte, un botón devuelve a la sala anterior.
- Si entran dos llamadas, la segunda espera.

De Gather se tomó ver quién está y si es buen momento para hablarle, sin mapa ni avatares. No se muestran horas conectadas.

## 3. Salas

| Función | Cómo funciona | Estado |
|---|---|---|
| Lista de salas | Agrupadas por equipo. Las ocupadas muestran caras, cantidad de personas y tiempo | Funciona |
| Buscar | Filtra por canal, sala, equipo o persona. No busca en mensajes, notas ni transcripciones | Funciona |
| Asomarse | Al pulsar una sala se ve quién está y de qué hablan, sin entrar | Funciona |
| Entrar o cambiar de sala | Un clic desde la vista de la sala | Funciona |
| Sala privada | Si es de otro equipo, hay que tocar la puerta y que abran desde dentro | Funciona; siempre abren |
| Crear sala | Nombre, equipo y quién puede entrar | Funciona; los permisos no se comprueban en un servidor |
| Llamada en curso | Al mirar otra cosa, queda abajo a la izquierda para volver, silenciarse o salir | Funciona |

## 4. Canales y mensajes

| Función | Cómo funciona | Estado |
|---|---|---|
| Canales | En el menú, encima de las salas, con aviso de mensajes sin leer | Funciona, con ejemplos |
| Crear canal | Nombre, para qué sirve, quién puede verlo, quién puede escribir y si es de comunicados. Se cambia en sus ajustes; no se puede borrar | Funciona; los permisos no se comprueban en un servidor |
| Anuncios | Canal de comunicados: escriben solo líderes. Cada mensaje muestra «Visto por 8 de 11» y un botón «Enterado» | Funciona; las lecturas ajenas son simuladas |
| Mencionar | Al escribir `@` aparecen `@todos` y las personas. Antes de enviar se ve a cuántas personas avisará | Funciona; los avisos son simulados |
| Llamar a todos | Desde un canal o desde «Personas», con motivo. Suena a quien está disponible y avisa a quien está en otra sala. «Es urgente» suena también en concentración | Simulado |
| Unirse a la llamada | La llamada queda en el canal con un botón «Unirme» mientras dura | Funciona |
| Mensajes privados | Conversación con una persona, desde «Mensajes» o «Personas» | Funciona; la respuesta es simulada |

## 5. Durante la reunión

| Función | Cómo funciona | Estado |
|---|---|---|
| Micrófono y cámara | Cambian el estado y la imagen | Simulado: no usan el equipo |
| Compartir pantalla | Muestra una pantalla de ejemplo. No aparece en el teléfono | Simulado |
| Chat | Enviar mensajes, añadir emojis y reaccionar a cada mensaje | Funciona, sin otras personas |
| Reacciones | 16 emojis que flotan con el nombre de quien los envía | Funciona; la respuesta de otra persona es simulada |
| Sonidos | Aplausos, ta-da, redoble, campana, fallo e idea. Los genera el navegador; no son de Discord. Se apagan desde tu foto | Funciona |
| Pizarra | Lápiz en tres colores, notas que se mueven y deshacer | Funciona, sin otras personas |
| Tablero | Tarjetas en Por hacer, En curso y Hecho. Se añaden ahí mismo y se arrastran o se mueven con flechas | Funciona |
| Votación | Pregunta con dos o tres opciones. La ganadora se guarda como decisión | Funciona; los votos ajenos son simulados |
| Temporizador | 1, 5 o 10 minutos, con aviso sonoro al terminar | Funciona |
| Transcribir | Se activa sola con una plantilla o en una llamada de canal; en las demás, desde «Herramientas». Siempre se ve el aviso | Simulado: el texto es de ejemplo |

Todo se abre desde dos botones, «Reaccionar» y «Herramientas», para no llenar la barra. Lo que se abre queda como pestaña arriba.

## 6. Plantillas de reunión

Preparan los temas con su tiempo y abren las herramientas. Una franja muestra el tema, el tiempo que queda y «Siguiente tema».

| Plantilla | Duración | Temas | Se abre con |
|---|---|---|---|
| Diaria | 15 min | Qué hice y qué haré · Qué me bloquea · Quién ayuda a quién | Notas |
| Revisión técnica | 30 min | El problema · Opciones · Decisión | Notas y pizarra |
| Planificación | 45 min | Lo que quedó pendiente · Elegir qué hacemos · Quién y para cuándo | Tablero y notas |
| Retrospectiva | 30 min | Cada quien escribe · Lo comentamos · Qué cambiamos | Pizarra con tres notas |
| Reunión con cliente | 30 min | Qué necesita · Nuestra propuesta · Próximos pasos | Notas y enlace de invitado (simulado) |

Se eligen desde una sala vacía, desde «Herramientas» o al agendar una reunión.

## 7. Después de la reunión

| Función | Cómo funciona | Estado |
|---|---|---|
| Terminar | Desde «Herramientas» → «Terminar reunión», o al salir la última persona | Funciona |
| Ficha | Resumen, pendientes, decisiones, notas, pizarra y transcripción. Un pendiente equivocado se quita | Funciona; el resumen es de ejemplo |
| Enviar resumen | Avisa a los asistentes, por Telegram si está conectado | Simulado |
| Pendientes | Al volver a una sala aparecen los pendientes de antes | Funciona |
| Qué me perdí | Está dentro de «Mi día». Reuniones en las que no estuviste, con «Te toca» en lo tuyo | Funciona, con ejemplos |

El dibujo y las notas siguen en la sala. La ficha guarda una copia de cómo quedaron.

## 8. Documentos

| Función | Cómo funciona | Estado |
|---|---|---|
| Notas de la sala | Texto con títulos y listas. `# ` crea un título y `- ` una lista | Funciona, sin otras personas |
| Registro de decisiones | Se llena con el resumen de las reuniones y con las votaciones. Qué se decidió, por qué y qué se descartó. Se filtra por equipo | Funciona |

## 9. Agenda e integraciones

| Función | Cómo funciona | Estado |
|---|---|---|
| GitHub | Identifica el PR por su enlace y muestra su estado | Simulado |
| Google Calendar | Agenda de hoy y mañana, agendar en una sala y ver la próxima reunión bajo la sala | Simulado |
| OpenProject | Convierte un pendiente en tarea con número. Su estado sigue al del pendiente | Simulado |
| Telegram | Elegir avisos y enviar uno de prueba | Simulado |

Cada integración se conecta y desconecta en «Integraciones». La app funciona sin ellas.

## 10. Diseño

- **Estructura:** menú a la izquierda, reunión en el centro, y el chat de la sala a la derecha.
- **Colores:** verde petróleo `#0b2b2b`, menta `#5ee6a8` para lo activo y la acción principal, blanco para el contenido y rojo `#d2343f` para salir.
- **Letra:** Onest, la misma que usa la app.
- **Teléfono:** el menú se abre con un botón, y el chat ocupa toda la pantalla.
- **Movimiento:** se reduce si la persona lo pide en su sistema.

## Comparado con la app real

| Parte | En la app real |
|---|---|
| Llamadas, cámara, pantalla compartida, chat y permisos | Ya existen |
| Pizarra | Ya existe, con Excalidraw, y es más completa que la del prototipo |
| Reacciones en el chat y panel de sonidos | Ya existen |
| Inicio de sesión, invitaciones y verificación en dos pasos | Ya existen, pero solo se entra con invitación |
| Transcripción | Ya existe |
| Canales de texto, mensajes privados y `@todos` | Ya existen |
| Comunicados con «Enterado» y llamar a todos | Ya existen |
| Personas, hablar con motivo, asomarse a una sala y tocar la puerta | Ya existen. Una sala privada de otro equipo no sale en la lista: se llega a ella por la persona |
| Plantillas, notas, tablero, votación, temporizador, emojis flotantes, ficha, decisiones y «Qué me perdí» | Ya existen. El resumen lo escribe Chrome en el computador de alguien; sin él, decisiones y pendientes se anotan a mano |
| Mi día, pedidos, pendientes, reporte del día, concentración y vista de equipo | Ya existen |
| Agenda e integraciones | Por construir |
| Portada, invitación con el nombre de la oficina y primeros pasos (nombre, equipos y enlace) | Ya existen. Sin código por correo, que necesita un servicio de envío |
| Registro abierto con varias empresas | Por construir; hoy cada instalación sirve a una sola |

### Lo que la app real tiene y el prototipo no muestra

No debe perderse al llevar el diseño a la app:

- **Chat:** archivos, respuestas, editar y borrar, reenviar, fijar, formato, borradores, aviso de quién escribe y búsqueda de mensajes.
- **Privados:** conversaciones, grupos y llamadas privadas.
- **Llamadas:** elegir dispositivos, vista previa de la cámara, desenfoque, volumen por persona, pulsar para hablar y moderación.
- **Personas:** perfil, estados, «No molestar» y avisos con la app cerrada.
- **Administración:** equipos, roles, categorías, límites por sala, salas temporales y registro de acciones.

## Más adelante: roles y permisos

El prototipo no tiene roles: quien lo usa puede hacer todo. La idea inicial es empezar simple, con dos roles, y dejar estas acciones **solo para administradores**. Falta confirmarlo.

- Llamar a toda la empresa.
- Publicar en Anuncios. Hoy dice «Solo líderes».
- Crear canales y cambiar sus permisos.
- Terminar una reunión para todos.

`@todos` podría quedar abierto a quien pueda escribir en el canal. La app real ya tiene roles y comprueba los permisos en el servidor, así que se usarían esos.

## Pendiente de decidir o diseñar

- Nombre del producto; «useCord» es provisional.
- Precios y página de cobro.
- Pantalla de verificación en dos pasos y prueba de cámara antes de entrar.
- Borrar un canal.
- Recordatorios de los pendientes que vencen.
- Quién hace el resumen: el navegador de cada persona o un servicio externo.
- Qué personas forman cada equipo: define quién ve los reportes y «Mi equipo».
- Cuánto tiempo se guardan las transcripciones.
- La landing del prototipo anuncia integraciones que aún no existen. La de la app no las menciona.

## Qué se probó

Se recorrieron las funciones principales de forma automática en Chrome, a 1440 × 900 y 390 × 844, sin errores de código. No se probó en otros navegadores ni en teléfonos reales, tampoco con lectores de pantalla, y falta escuchar los sonidos.
