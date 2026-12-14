# kooki — Especificación de producto

> Fuente: spec original de Jaime (dic 2026), ajustada a Amplify Gen 3 y a la revisión del 8 dic. Lo técnico está en `ARCHITECTURE.md`.

## 1. Problema

Las personas con TDAH y con alta carga mental abandonan las apps de tareas, notas y hábitos en pocos días por tres barreras:

1. **Fricción de captura:** abrir la app, navegar, llenar formularios, etiquetas y fechas antes de guardar un pensamiento.
2. **Parálisis por análisis:** ver 15 o 20 pendientes acumulados bloquea y provoca evasión.
3. **Ceguera temporal y culpa:** notificaciones rígidas y contadores en rojo castigan el olvido en vez de ayudar a recalibrar el día.

## 2. Posicionamiento

> **Las demás apps convierten lo que dices en una lista de pendientes. kooki lo convierte en una memoria que recuerda por ti, y que puedes ver, corregir y llevarte.**

| Diferencial | Qué lo demuestra en el producto |
|---|---|
| **Un solo cerebro para la vida diaria** | Una nota de voz con súper, trabajo, comida, casa o escuela actualiza todos esos dominios a la vez. Los competidores directos (Saner.AI, Todoist Ramble) se enfocan en trabajo: notas, correo, tareas |
| **Proactividad por ciclos y contexto** | Deduce ciclos de consumo (café cada 14 días), detecta seguimientos sin respuesta y nota cuántas horas lleva sin comer antes de un evento. 1 push diario lleva esa tarjeta al usuario aunque no abra la app |
| **Memoria transparente** | Pantalla "Mi memoria" (ver, corregir, borrar, exportar JSON) y "¿Por qué me preguntas esto?" en cada sugerencia |
| **Se adapta a ti y te dice qué aprendió** | "Lo que aprendí de ti": ajustes propuestos con evidencia que el usuario acepta u olvida |

No afirmes en ningún material que "nadie más" hace algo: di lo que kooki hace y muéstralo.

## 3. Flujos estrella (demo de menos de 3 min)

### F1 · Súper y reabasto (`groceries`)
- **Uso:** el usuario dicta o escribe lo que va a comprar o lo que se acabó.
- **Funciona así:** al detectar una nueva lista del súper, revisa compras anteriores (fechas y ciclo promedio) y pregunta: *"Compraste café hace 16 días y normalmente te dura 2 semanas. ¿Aún te queda o lo agregamos?"*

### F2 · Seguimientos de trabajo (`followups`)
- **Uso:** *"Recuérdame mandar la cotización de redes a Clínica Sol"* o *"Anota que hoy le envié la propuesta a Carlos"*.
- **Funciona así:** guarda el compromiso con fecha y estado (`pending_send` o `waiting_reply`). Pasado un umbral configurable (24–48 h), pregunta: *"Ayer le mandaste la cotización a Carlos. ¿Ya te respondió o preparamos un mensaje corto de seguimiento?"*

### F3 · "¿Ya comiste?": energía y regularidad (`nutrition_log` + `calendar_context`)
- **Por qué así y no con calorías:** el TDAH se asocia con más riesgo de trastornos alimentarios, y las apps de conteo de calorías se han relacionado con conductas alimentarias de riesgo. Lo más común en TDAH es otra cosa: olvidarse de comer (sobre todo con estimulantes, que quitan el apetito).
- **Uso:** foto del plato o "comí chilaquiles con pollo".
- **Funciona así:** registra qué comió y a qué hora. Cruza las horas sin comer con la agenda: *"Llevas 5 horas sin comer y a las 8 tienes cena. Algo ligero ahora y llegas con energía."*
- **Calorías: apagadas por defecto.** El usuario puede activarlas en Ajustes (`nutrition_mode: calories`) y cada comida nueva lleva una estimación. Siempre se muestran como estimación aproximada, no hay metas ni límites y nunca se sugiere saltarse comidas ni compensar.
- No es consejo médico ni nutricional.

### F4 · Estacionamiento de ideas (`parking_lot`)
- **Uso:** a mitad de una tarea: *"Oye, se me ocurrió una app para…"*.
- **Funciona así:** guarda la idea al instante, la etiqueta para la revisión semanal y regresa al usuario a su foco sin perder el hilo.

### F5 · Casa, hijos y escuela (`household` + `family` + `calendar_context`) ⭐ perfil prioritario
- **Para quién:** quien cuida de una familia y además trabaja (persona Lucía en `USER-FLOWS.md` §1 y §11). Es el perfil con más carga mental.
- **Horarios recurrentes:** *"Los dos entran a las 8 y salen a las 2; Sofi tiene natación martes y jueves a las 5"* → eventos semanales por hijo, que se confirman con un toque.
- **Circulares:** foto de la circular o mensaje compartido del grupo de WhatsApp → evento con qué llevar, cuánto pagar y fecha límite, y avisos el día anterior.
- **Choques:** *"Tu junta de la 1:30 choca con la salida de Mateo a la 1:00."*
- **Quehaceres con ciclo:** la ropa, el cambio de sábanas, etc., con el mismo motor de ciclos que el súper.
- **Tarjeta del día familiar:** salidas con hora para irse ("sal 1:40"), qué llevar y el quehacer que toca.
- **Límites del MVP:** el "sal en 20 min" se ve en la app y en la tarjeta del día, no como push exacto. Sin cuenta compartida con la pareja.
- **Menores:** solo apodo y actividades. Nada de apellidos, fechas de nacimiento, fotos de los niños ni diagnósticos.

## 4. Mecánicas para TDAH (alcance del MVP)

| Función | Problema que resuelve | Cómo funciona |
|---|---|---|
| **Now Card** ("Solo lo de ahora") | Parálisis ante listas largas y ceguera temporal | La pantalla principal muestra **una** tarjeta con duración estimada ("2 min: enviar cotización") y **una barra de tiempo libre** antes del siguiente compromiso |
| **Hazlo más pequeño, con contexto** | Tareas ambiguas o grandes | Divide el pendiente en 3 pasos físicos que **caben en el tiempo libre real**: *"Tienes 25 min antes de la junta. Estos 3 pasos caben."* |
| **Captura en 1 toque** | Se olvida la idea mientras busca dónde escribir | Atajo del ícono de la PWA que abre la caja lista para escribir, dictado o foto a un toque, y Web Share Target para el texto de WhatsApp. Sin conexión, el texto espera en el teléfono y se envía solo |
| **Modo niebla** | Días de fatiga ejecutiva | Un interruptor: interfaz mínima ("Hoy, lo mínimo:"), pausa lo no crítico (solo queda "¿Ya comiste?") y sugiere 1 tarea de mantenimiento (agua, comer, cerrar 1 pendiente trivial). Mientras está activo, kooki no aprende nada |
| **Reinicio sin culpa** | Abandono tras fallar 2 o 3 días | Al volver tras 3 días sin cambios: nada en rojo ni atrasos. Los seguimientos que vencieron hace más de 3 días pasan al archivo (se recuperan con un toque) y pregunta: *"¿Arrancamos hoy con una sola cosa?"* |
| **Mi memoria** | Desconfianza en la IA y datos encerrados | Cada documento en tarjetas legibles, con botón "Ver JSON", y opciones para corregir o borrar cualquier dato y exportar todo |
| **¿Por qué me preguntas esto?** | Sugerencias que parecen arbitrarias | Cada pregunta proactiva enlaza los datos que la dispararon ("Café: última compra hace 16 días · ciclo de 14") |
| **Lo que aprendí de ti** | Apps que tratan igual a todos y cansan | Con el uso, kooki aprende la hora real del usuario, qué preguntas le sirven, su tamaño de paso, su ritmo de comidas y cuánto tardan sus contactos. Propone el ajuste (*"¿Muevo tu tarjeta a las 21:00?"*) y solo lo aplica si el usuario acepta. Todo se ve y se puede olvidar en Mi memoria |
| **Tarjeta del día (push)** *(extra de H3)* | Proactividad que solo existe si abres la app | 1 notificación diaria cerca de las 8:00 (hora de Ciudad de México) que avisa que la tarjeta Hoy está lista, sin nada de la memoria en el texto. Opt-in, se pide con un toque. En iPhone requiere la PWA instalada (iOS 16.4 o más reciente) |

## 5. Documentos de memoria por usuario

| Documento | Contenido |
|---|---|
| `profile_rules` | Nombre o apodo, foco inicial, hora de arranque, qué lo agobia, consentimientos (del onboarding). Modo de nutrición (`meals` por defecto o `calories`), umbrales de seguimiento, idioma, zona horaria, hora del push |
| `groceries` | Historial de compras y ciclo estimado por artículo |
| `followups` | Compromisos con estado y siguiente revisión |
| `nutrition_log` | Comidas del día con hora (kcal solo en modo `calories`) |
| `calendar_context` | Eventos del día y **recurrentes** (escuela, clases), con qué llevar, pagos y fecha límite |
| `parking_lot` | Ideas capturadas y fecha de revisión |
| `household` | Quehaceres con su historial y ciclo estimado (ropa, sábanas, basura…) |
| `family` | Apodos de los hijos o dependientes y sus actividades (sin datos que los identifiquen) |
| `learned` | Lo que kooki aprendió del uso (lo escribe solo el servidor; el usuario lo ve y lo puede olvidar) |

Lo de más de 30 días se mueve a `archive_docs` y no entra al prompt. Esquemas exactos: skill `kooki-memoria`.

## 6. Cuentas y onboarding

- Multiusuario: una cuenta por persona; los datos de cada una están aislados.
- Registro protegido contra bots (Turnstile, límites por IP, tope diario por cuenta).
- Onboarding de 6 tarjetas (≤ 60 s): nombre, mayoría de edad, en qué ayudar primero, hora de arranque, qué agobia y consentimiento. **No se pide** edad exacta, sexo, peso, diagnóstico ni medicamentos.
- Panel de admin con métricas agregadas y gestión de cuentas; el admin **no** ve la memoria de nadie.
- Recorrido completo por persona y por pantalla: **`docs/USER-FLOWS.md`**.

## 7. Modo demo (requisito de los jueces)

Botón **"Try the demo"** en la entrada, sin crear cuenta. Carga un perfil ficticio con 15 días de historial de súper, 2 cotizaciones pendientes, la agenda del día y una comida hace 5 horas, para que se vea la proactividad al instante. Incluye "Mi memoria", "¿Por qué?" y "Lo que aprendí de ti". Cada visitante tiene su propio sandbox: **no hay cuentas demo compartidas**. Detalle: skill `modo-demo`.

## 8. Privacidad del usuario

- **Aviso de privacidad** en `/privacy` y consentimiento expreso para lo que puede revelar salud (comidas y fotos).
- **Mi memoria:** ve, corrige, borra o exporta como JSON todo lo que kooki recuerda, incluido lo que aprendió del uso.
- **Borrar mi cuenta:** elimina sus filas, sus eventos, sus fotos y su suscripción de push.
- Las fotos se borran a los 30 días (el admin puede cambiar el plazo).
- Voz: la transcribe el navegador y kooki solo recibe el texto, nunca el audio. Según el navegador, eso pasa en el dispositivo (kooki lo pide cuando está disponible) o en el servicio de su fabricante, como Google o Apple; el aviso de privacidad lo dice.

## 9. Uso real y validación

- **Base (obligatorio):** Jaime usa kooki a diario desde H2 (23 dic) con su cuenta real. Su uso no entra al demo. Al congelar el código (10 ene) se sacan métricas agregadas: días activos, capturas por día y preguntas proactivas aceptadas.
- **Extra (si se consiguen):** de 1 a 5 testers con TDAH durante 7 días, con permiso por escrito para citar sus frases. No es requisito para entregar.

## 10. Fuera del alcance del MVP

Integración real con Google Calendar (la agenda se captura por texto), app nativa, pagos, login social, varias notificaciones al día.
