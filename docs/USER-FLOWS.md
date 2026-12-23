# kooki — Flujos de usuario

> Fuente de verdad del recorrido de cada tipo de usuario. Cada pantalla, ruta y prueba e2e sale de aquí.
> **El flujo es idéntico para todas las personas.** Las dos personas de abajo difieren en contexto y uso, no en género: la app no cambia nada por el género ni lo pregunta.

## 1. Personas

| | **Lucía, 38** ⭐ prioritaria | **Mariana, 34** | **Diego, 41** |
|---|---|---|---|
| Vida | Mamá de Sofi (8) y Mateo (5). Lleva la casa y trabaja medio tiempo como contadora desde casa. Su pareja trabaja fuera todo el día. Puebla | Diseñadora freelance, vive sola, Guadalajara | Dueño de un taller mecánico, casado, 2 hijos, Querétaro |
| TDAH | Diagnosticada de adulta | Diagnosticada; toma estimulantes | Sin diagnóstico; "siempre he sido así" |
| Dolor principal | **Carga mental:** la ropa se acumula, olvida circulares y cuotas de la escuela, llega con el tiempo encima a la salida, y sus juntas de trabajo chocan con la escuela | Promete cotizaciones y se le olvida dar seguimiento. Con la medicina se le pasa la hora de comer | Él hace el súper y siempre se le olvida algo. Tiene ideas a media chamba que luego no recuerda |
| Teléfono | iPhone SE (pantalla chica) | iPhone, iOS reciente | Android de gama media |
| De dónde llega la información | **Grupo de WhatsApp de la escuela**, circulares en papel, la mochila | Correo y WhatsApp de clientes | En la cabeza, de camino |
| Lo que la haría abandonar | Otra app que le pide organizar todo; sentir que "falla como mamá" | Ver una lista de 20 pendientes en rojo | Llenar formularios o tener que "organizar" |
| Momento "aha" esperado | Toma foto de la circular y kooki le dice qué llevar, cuándo y cuánto pagar, y le avisa un día antes | *"¿Ya te respondió Carlos?"* sin que ella lo programara | *"Hace 16 días compraste café, ¿aún tienes?"* |

Lucía representa a **cualquier persona que cuida de una familia** (mamá, papá, abuela, tutor): el flujo no cambia por el género ni lo pregunta. Los textos de la app usan "tú" y no dan por hecho el rol de nadie.

Las pruebas e2e se escriben con las tres personas: `e2e/lucia.spec.ts` (viewport iPhone SE), `e2e/mariana.spec.ts` (iPhone) y `e2e/diego.spec.ts` (Android). El recorrido del juez (§9) va en `e2e/judge.spec.ts`.

## 2. Mapa de flujos

```
Landing ─┬─► Try the demo (sandbox, sin cuenta) ──► Now Card del demo
         └─► Crear cuenta (Turnstile) ─► Onboarding (6 tarjetas, ≤ 60 s) ─► Primera captura ─► Now Card
                                                                                  │
          Día 1 tarde ◄── Día 2: pregunta proactiva ◄── Día 3–5: no entra ──► Reinicio sin culpa
                                                                                  │
          Semana 1: "Lo que aprendí de ti" ──► push opt-in (en un momento de valor) ──► uso diario
```

## 3. Flujo A · Primera visita

| Paso | Pantalla | Qué ve | Qué hace el sistema | Aceptación |
|---|---|---|---|---|
| A1 | Landing | Pitch en 1 línea como título grande, **Try the demo** (botón verde, el más grande), **Crear cuenta** y el enlace "Iniciar sesión" con menos peso. Debajo, la frase desordenada de ejemplo y la imagen real de la Now Card que devuelve (toca la imagen → demo). Aviso "No es un dispositivo médico". Abajo, **Instalar kooki** (o **Cómo instalar kooki** en iPhone) si el navegador lo permite | Nada se guarda. Sin cookies de rastreo | Carga en < 2 s en 4G. Sin captcha en esta pantalla |
| A2a | Demo (`/demo`) | Aviso, "Empezar de nuevo", la misma caja de captura que la cuenta con 2 botones de ejemplo ("Usar la circular de ejemplo", "Usar el plato de ejemplo") → Now Card con 1 acción, máximo 1 pregunta y "¿Por qué?"; debajo, "Mi memoria" de Alex (editar, borrar, Archivado, exportar), que se vuelve a leer después de cada captura | Cookie firmada de sesión demo, abierta con la primera captura; seed, cambios y archivado en IndexedDB (ver skill `modo-demo`) | Funciona aunque el backend esté pausado: respuestas guionizadas, sin errores |
| A2b | Registro | Correo y contraseña. Turnstile casi siempre invisible | Turnstile + límite por IP. Sin verificación de correo si el backend no la soporta (ver ARCHITECTURE §11) | Un bot sin token Turnstile recibe 403 |

## 4. Flujo B · Onboarding (6 tarjetas, ≤ 60 s, una pregunta por tarjeta)

Reglas: barra de progreso, botón grande, **todas se pueden saltar excepto B2 y B6**, sin teclado salvo en B1. Lo que se responde se guarda en `profile_rules` y se puede cambiar después en ajustes.

| # | Tarjeta | Opciones | Para qué la usa kooki |
|---|---|---|---|
| B1 | **¿Cómo te llamo?** | Texto libre (nombre o apodo, ≤ 30 caracteres) | Saludar y personalizar el tono. Nunca se manda a terceros fuera de Bedrock |
| B2 | **Confirmo que tengo 18 años o más** | Casilla (obligatoria) | Requisito de uso. No se guarda la edad, solo `adult_confirmed_at` |
| B3 | **¿En qué te ayudo primero?** (varias) | Trabajo y lo que traigo en el aire · Súper · Casa y quehaceres · Hijos y escuela · Comer a mis horas · Ideas que se me escapan | Ordena qué pistas se priorizan al inicio. "Comer a mis horas" activa F3; "Hijos y escuela" activa F5 |
| B4 | **¿A qué hora arranca tu día?** | 6 · 7 · 8 · 9 · 10 · Varía | Hora tentativa de la tarjeta del día (luego la ajusta el aprendizaje) |
| B5 | **¿Qué te agobia más?** | Listas largas · Empezar tareas · Olvidar cosas · Todo eso | Ajusta el tono y los defaults (p. ej. "Empezar tareas" → ofrece "Hazlo más pequeño" con más frecuencia) |
| B6 | **Tu memoria, tus reglas** | Resumen de 4 líneas (qué guarda, qué no, fotos 30 días, puedes verlo y borrarlo) + link al aviso de privacidad + casilla **"Acepto que kooki guarde lo que capturo, incluidas comidas y fotos"** (sin marcar) | Consentimiento expreso para datos que pueden revelar salud. Se guarda `sensitive_consent_at` y la versión del aviso |

**Si cambia el aviso de privacidad:** quien ya pasó por el onboarding ve solo la tarjeta de consentimiento ("Cambió el aviso de privacidad"), con la casilla sin marcar. Sus respuestas (B1, B3–B5) y la fecha en que confirmó B2 se quedan como estaban.

Al terminar no hay tutorial: va directo a la primera captura con un placeholder de ejemplo según B3.
**No se pregunta:** edad exacta, sexo o género, peso, diagnóstico ni medicamentos.

## 5. Flujo C · Primera captura (el "aha" en menos de 2 min)

| Paso | Mariana | Diego |
|---|---|---|
| C1 | Dicta: *"Tengo que mandar la cotización a Clínica Sol mañana y comí a las 4 una torta"* | Escribe: *"se acabó el café y la leche, y se me ocurrió vender kits de afinación"* |
| C2 | Se actualizan `followups` y `nutrition_log` | Se actualizan `groceries` y `parking_lot` |
| C3 | Now Card: *"Mañana 9:00 · 10 min: enviar cotización a Clínica Sol"* | Now Card: *"Súper: café y leche anotados"* + *"Idea guardada para el sábado"* |
| C4 | Toca **"¿Por qué?"** en la tarjeta → ve el dato que la generó | Toca **"Mi memoria"** → ve sus documentos y el JSON |

**Con voz:** "Dictar" junto a Guardar, si el navegador lo ofrece. Lo que oye aparece en la caja, después de lo que ya había, y espera el **Guardar** de la persona; se detiene solo en una pausa o con "Detener". Escucha en el idioma de la pantalla y lo dice ("Te escucho en español…"). También dice que el navegador convierte la voz en texto y que kooki no recibe el audio. Se guarda con `source: voice`.

Junto a "¿Por qué?" está **"Ahora no"**: quita la pregunta con un toque, sin confirmar, y el foco pasa a la tarjeta. Si en cambio captura algo con la pregunta en pantalla, cuenta como aceptada. Ambas cosas solo se anotan como tipo y hora (`interaction_events`), para "Lo que aprendí de ti"; el demo no anota nada.

Aceptación: de la primera captura a la Now Card, < 8 s con Bedrock; si falla, respuesta segura y la captura queda guardada en `parking_lot`.

**Con foto (H2b):** "Añadir foto" junto a Guardar (cámara o galería). La foto se recodifica en el teléfono (sin EXIF ni GPS) y se ve en miniatura con "Quitar foto"; el texto es opcional. Si es un plato, se anota la comida y la foto queda 30 días ("Ver foto" en Mi memoria). Si el modelo no puede leerla: *"No pude leer la foto ahora. Sigue aquí para intentarlo otra vez."*, la foto se queda en la caja y no se guarda nada de ella; el texto, si había, se estaciona. Tope de 20 fotos al día, sin culpa.

## 6. Flujo D · Primeros días

| Día | Situación | Qué hace kooki | Mecánica |
|---|---|---|---|
| 1, tarde | Mariana lleva 5 h sin comer y tiene una junta en 40 min | *"Llevas 5 h sin comer y en 40 min tienes junta. ¿Algo rápido ahora?"* | `meal_gap` (modo `meals`) |
| 2 | Mariana envió la cotización ayer | *"Ayer le mandaste la cotización a Carlos. ¿Ya respondió o preparamos un seguimiento corto?"* | `followup_due` |
| 2 | Diego dicta su lista del súper | *"Compraste café hace 16 días y te dura 14. ¿Lo agrego?"* | `restock` |
| 3 | Diego tiene "arreglar la bodega" pendiente y 25 min libres | Botón **Hazlo más pequeño** debajo de la acción de la Now Card → bajo la línea *"Tienes 25 min libres antes de lo siguiente."* de la tarjeta, *"Estos 3 pasos caben en ese tiempo."* y 3 pasos (máximo 5 min cada uno), **uno a la vez** (*"Paso 1 de 3"*): **Hecho** sube el siguiente y los hechos quedan arriba con ✓ (se pueden desmarcar); al final, *"Listo: hiciste los 3 pasos."*. Los pasos siguen ahí si se recarga la pestaña. Gasta un turno del día. Si no hay evento próximo, sin la línea de tiempo; si el modelo falla, *"Ahora no pude dividirlo."* y la acción sigue ahí; en el demo, 3 pasos guionizados | Desglose con contexto |
| Cualquiera | Diego guardó varias ideas, o es sábado y hay ideas que tocaba revisar | En la Now Card, **Ver mis ideas, una a la vez** (con la pista `idea_review` es el "sí" a la pregunta). Abre ahí mismo una idea a la vez, grande, con *"Una idea a la vez"* y puntos de avance sin número arriba (el lector de pantalla dice "1 de 5") y tres botones: **Empezar con esta** (termina el recorrido: *"Empiezas con: …"* queda como siguiente acción, con su **Hazlo más pequeño**, y se cierra como un seguimiento: **Ya lo hice** la guarda en Archivado (*"Listo, la marqué como hecha. La encuentras en Archivado, en Mi memoria."*) y **Después** la deja para el sábado (*"Guardada. Vuelve el sábado."*); mientras quedan pasos solo se ve **Después** junto al **Hecho** del paso, y con los pasos terminados pregunta *"¿Ya quedó todo?"* y vuelve **Ya lo hice**, resaltado. Si recarga (o el teléfono cierra la app), la tarjeta **Ahora** vuelve a la idea y a su paso: esa pestaña guarda solo su id, nunca el texto. Al cerrarla, la tarjeta pasa a lo siguiente), **Después** (*"Guardada. Vuelve el sábado."*) y **Ya no** (*"Está en Archivado, en Mi memoria."*, se recupera). Máximo 5 por ronda: primero las que tocaba revisar, después las más nuevas. Si no elige ninguna: *"Listo, repasaste tus ideas."* Sin modelo y sin cambiar de pantalla; "Hazlo más pequeño" nunca manda a otra app | Revisar ideas |
| 3–5 | Mariana no abre la app | Nada (sin push si no lo activó) | — |
| 6 | Mariana vuelve (ningún doc cambió en 3 días) | Debajo de la caja de captura (aparece después de leer la memoria y no debe empujar la caja): *"¿Arrancamos hoy con una sola cosa?"* con **Sí, una cosa** (lleva a la caja) y **Ahora no**. Los seguimientos abiertos cuya revisión pasó hace más de 3 días ya se fueron a Archivado, sin preguntar: *"Guardé 1 seguimiento anterior en Archivado. Si lo quieres de vuelta, está en Mi memoria."* (se recupera con un toque). Nada en rojo ni días contados. Sale una vez por ausencia | Reinicio sin culpa |
| Cualquiera | Día pesado | Interruptor **Modo niebla** en la pantalla principal (ver I8) | Modo niebla |

## 7. Flujo E · Aprendizaje y push (semana 1 en adelante)

| Paso | Qué pasa | Regla |
|---|---|---|
| E1 | Con 5 o más eventos en al menos 7 días, al abrir kooki aparece bajo la caja de captura la tarjeta **"Algo que noté"** con una propuesta a la vez, p. ej. *"Noté que muchas veces te quedas en el primer paso de 'Hazlo más pequeño'. ¿Hago pasos de 3 minutos?"*, con **Sí**, **Ahora no** y **¿Por qué?** (la evidencia en números). "Ahora no" la olvida y no vuelve en 14 días. La de la hora de la tarjeta del día (*"¿Muevo tu tarjeta del día a las 21:00?"*) solo sale con push activo (H3f) | Nada visible cambia sin "Sí" |
| E2 | En **Mi memoria → Lo que aprendí de ti**: cada aprendizaje con lo que es, si está en uso y su evidencia; **Sí, úsalo** (propuestas), **Olvidar** (quita valor y evidencia) y **Reiniciar** (lo aprende de nuevo solo con lo que pase desde hoy) | Solo metadatos (tipo de evento y hora) y cuándo se cerró cada seguimiento, nunca contenido |
| E3 | El push se ofrece **después** de un momento de valor: justo tras responder una pregunta proactiva, si la nueva respuesta no trae otra pregunta: *"¿Quieres que te mande esta tarjeta cada mañana?"* (**Sí, cada mañana** / **Ahora no**). También se activa o apaga en Ajustes | En iPhone, solo si la PWA está instalada; si no, primero se muestra cómo instalarla. "Ahora no" o el permiso negado: no se vuelve a ofrecer en 14 días |
| E4 | 1 push al día (8:17, hora de Ciudad de México): *"Tu tarjeta de hoy está lista. Ábrela cuando puedas."* Al tocarlo abre kooki con la tarjeta Hoy | Sin push de culpa ("no has entrado en 3 días" está prohibido). El texto no lleva nada de la memoria: lo del día no aparece en la pantalla bloqueada |
| E5 | Después de una captura respondida, una tarjeta: *"Puedes tener kooki en tu pantalla de inicio…"*. **Instalar kooki** abre el diálogo del navegador; en iPhone, **Cómo instalar kooki** muestra 3 pasos (Compartir → “Agregar a pantalla de inicio” → abrir desde ahí). **Ahora no** la quita 14 días | No sale en modo niebla, si ya está instalada, si el navegador no da un diálogo, ni junto a otra pregunta (la de la respuesta, el push o la escuela). En la demo no sale: la app instalada abre la cuenta |

## 8. Flujo F · Control y salida

| Acción | Dónde | Resultado |
|---|---|---|
| Corregir un dato | Mi memoria → tarjeta → Editar (solo textos: nombre, tema, idea, hora…; lo calculado no se edita). Idea, tema y título se ven completos en varias líneas; Enter guarda. Una idea guarda hasta 400 caracteres (lo que kooki escribe solo llega a 350, para que siempre quede espacio para corregir). El campo nunca rechaza teclas: a 40 del tope dice *"Quedan 12 caracteres."* y, si se pasa, *"Sobran 8 caracteres: quita algunos para guardar."* y no guarda hasta que quepa | Se valida con el esquema; sube `version`. Si falla, el borrador se queda y el aviso sale junto a la fila |
| Corregir el perfil (nombre, foco, hora, qué agobia) | Mi memoria → Tu perfil → "Cambiar en Ajustes" | Mismas opciones que el onboarding; los consentimientos no se tocan |
| Borrar un dato o un aprendizaje | Mi memoria → Borrar → "¿Borrar «…»?" → Sí, borrar | Se borra; si era evidencia de una pista, la pista desaparece |
| Recuperar lo que archivó el asistente | Mi memoria → Archivado (plegado) → Recuperar · o Borrar para siempre → "¿Borrar «…» para siempre?" → Sí | Vuelve a su lista (si ya estaba, no se duplica; si el doc ya no tiene espacio, lo dice sin borrar nada). Tras un turno que archivó algo, la captura avisa en una línea dónde encontrarlo |
| Ver la foto de una comida | Mi memoria → Comidas → Ver foto | Se abre en otra pestaña con un enlace que dura 5 min; solo la dueña puede abrirla. Pasados 30 días la foto ya no existe y "Ver foto" no aparece |
| Exportar | Mi memoria → Exportar | JSON con todos sus docs, lo archivado y su registro de consentimiento |
| Cambiar hora de arranque, foco o qué agobia | Ajustes → Guardar cambios | Efecto en la siguiente captura |
| Activar calorías aproximadas (apagadas por defecto) o la tarjeta del día por notificación | Ajustes, un interruptor cada una | Efecto inmediato. Con calorías, cada comida nueva lleva *"Unas 640 kcal (estimación)"* en Mi memoria; al apagarlas dejan de verse |
| Instalar kooki | Ajustes → kooki en tu pantalla de inicio | Botón del navegador o pasos en iPhone; si el navegador no da botón, dice dónde buscarlo en su menú. Dentro de la app instalada no aparece |
| Cambiar el idioma | Pie de todas las páginas: "English" o "Español" | La misma pantalla en el otro idioma, también para el dictado. kooki abre así la próxima vez en ese navegador. El aviso de la tarjeta del día cambia de idioma al abrir Ajustes |
| Cerrar sesión | Pantalla principal | Si hay capturas en espera en el teléfono, avisa antes de borrarlas: **Quedarme** / **Cerrar sesión y borrarlas** |
| Borrar cuenta | Ajustes → Borrar cuenta → escribir BORRAR (DELETE en inglés) | Filas, eventos, fotos y suscripción de push eliminadas (cascada), también lo que esperaba en el teléfono; sesión cerrada y vuelta a la landing |

## 9. Flujo G · Juez del hackathon (y el sistema de evaluación por IA)

1. Llega a la landing desde el envío → **Try the demo** (sin captcha, sin cuenta).
2. Ve la Now Card de Alex con una pregunta proactiva → toca **¿Por qué?**
3. Captura algo desordenado (texto, la foto de comida o **la circular escolar de ejemplo**) → ve cómo cambian 2 o 3 docs.
4. **Hazlo más pequeño** → **Mi memoria** (JSON) → **Lo que aprendí de ti**.
5. Si quiere, crea una cuenta real y pasa por el onboarding.

Aceptación: el recorrido completo funciona con el backend pausado y con Bedrock agotado (respuestas guionizadas). **No se publican credenciales compartidas.**

## 10. Flujo H · Admin (Jaime)

| Ve | No ve |
|---|---|
| Usuarios totales, altas por día, activos 7 días, turnos de IA hoy, turnos de demo hoy contra el tope, fotos guardadas, uso del plan (link) | Contenido de `memory_docs`, `nutrition_log`, fotos, eventos individuales ni nombres de ítems |

| Puede | Cómo |
|---|---|
| Bloquear o desbloquear una cuenta (abuso) | `/admin` → Cuentas → buscar por correo exacto (H1e) |
| Borrar una cuenta a petición del titular (derechos ARCO) | Misma pantalla: escribir el correo otra vez (H1e). No puede hacerlo sobre su propia cuenta |
| Cambiar topes de demo y por usuario, y la retención de fotos | Los topes viven en `app_settings` y aplican al siguiente turno, sin deploy. Por ahora se cambian con SQL desde la terminal; `/admin/settings` para editarlos llega en H2c·4. La retención se aplica con `scripts/set-photo-retention.sh` |

Desde H1e, `/admin` muestra cuentas en total, altas por día (14 días), con onboarding y con memoria tocada en 7 días. Desde H2c·3 también muestra las fotos guardadas ahora (se borran a los 30 días) y "Hoy (UTC)", el día con el que se reinician los topes: turnos de IA de las cuentas y turnos del demo, cada uno contra su tope ("37 de 500"), y sesiones del demo abiertas. Quien no es admin ve "Esta página no está disponible para tu cuenta.".

## 11. Flujo I · Casa, hijos y escuela (Lucía) ⭐

| Paso | Qué hace Lucía | Qué hace kooki | Mecánica |
|---|---|---|---|
| I1 | En el onboarding marca "Hijos y escuela" y "Casa y quehaceres" | Tras la primera captura que no traiga otra pregunta, una sola vez: *"¿Me cuentas los horarios de la escuela?"* con un ejemplo, **Sí, te cuento** (lleva a la caja) y **Ahora no**. Si ya hay un horario semanal en la memoria, no pregunta | — |
| I2 | Dicta: *"Los dos entran a las 8 y salen a las 2, Sofi tiene natación martes y jueves a las 5 y Mateo sale a la 1 los viernes"* | Crea los apodos (Sofi, Mateo) y los eventos **recurrentes**, y los muestra para confirmar con un toque ("Confirmar" o "Quitar"; quitar no pide confirmación porque solo es una propuesta). No cuentan en la agenda ni en los choques hasta el "Confirmar". Si después cambia el día o la hora, vuelve a pedir el toque | `family` + `calendar_context.recurring` |
| I3 | Lunes 7:30: abre kooki (o le llega la tarjeta del día) | Debajo de la caja de captura (para que capturar siga a un toque), la tarjeta **Hoy**: *"Salida de la escuela a las 14:00 · sal a las 13:40 · Natación de Sofi a las 17:00 · sal a las 16:45 · lleva goggles, toalla · Ropa de color: la última vez fue el jueves, 10 de diciembre"*. Máximo 3 líneas (2 eventos y el pago o el quehacer que toca, sin contar días de atraso); si no hay nada, no aparece. En modo niebla se reduce (I8) | Tarjeta del día |
| I3b | Abre kooki y tiene seguimientos o ideas guardadas | Debajo de la caja de captura, la tarjeta **Ahora** con *una* acción sacada de su memoria, sin llamar al modelo: el seguimiento cuyo momento ya llegó (*"Revisa si Clínica Sol ya respondió: Cotización de redes"*), si no, las ideas que tocaba revisar (*"Tienes 4 ideas guardadas."* + **Ver mis ideas, una a la vez**), si no, un seguimiento por enviar que toca hoy, si no, cualquier idea. Debajo dice de dónde sale (*"De tus seguimientos · lo anotaste el lunes 14 de diciembre."*) y lleva **Hazlo más pequeño**, **Ya lo hice** (lo marca hecho, sin escribir) y **Mañana** (vuelve mañana a su hora de arranque). Tras un toque la tarjeta lo dice (*"Listo, lo quité de tus pendientes."* / *"Queda para mañana."*) y pasa a lo siguiente, o *"Nada pendiente por ahora."*. Los pasos hechos quedan arriba con su palomita en el verde de acento, en texto normal (no gris, que parece desactivado). Con los pasos terminados dice *"✓ Listo: hiciste los 3 pasos."*, pregunta *"¿Ya quedó todo?"* y resalta **Ya lo hice**. Se quita cuando una captura tiene su Now Card o sale el reinicio sin culpa; en modo niebla solo sale un seguimiento cuyo momento llegó. Sin nada que retomar, no aparece | Lo siguiente al abrir |
| I3c | Suelta algo en la caja (texto, voz o foto), pide **Hazlo más pequeño** o vuelve tras días sin entrar | El **compañero** (un destello con cara, sin nombre ni género) acompaña sin pedir nada: cuando lo que soltó quedó guardado completo (respuesta, idea estacionada o captura que espera en el teléfono) dice *"Ya lo tengo yo."* con los ojos sonrientes y un halo quieto; si solo se guardó una parte, sale el aviso de eso y no el compañero; en "Hazlo más pequeño" está en calma junto a los pasos; en el reinicio sin culpa está en calma junto a *"¿Arrancamos hoy con una sola cosa?"*. Si nada se guardó, no aparece. Nunca se ve triste ni cambia por rachas, pasos hechos o días sin entrar; no se mueve, y el lector de pantalla lee solo la frase | Compañero |
| I4 | Toma foto de la circular: *"Festival el viernes 13, disfraz de animal, cuota $150 antes del miércoles"* | Crea el evento con qué llevar (disfraz) y pago (fecha límite), y la Now Card lo confirma: *"Anotado: el pago de Festival ($150) vence el miércoles."* El día anterior a cada fecha, kooki lo trae a la conversación (`payment_due`, `school_prep`) y el pago sale en la tarjeta Hoy | Lectura de circular por foto |
| I5 | Comparte a kooki un mensaje del grupo de WhatsApp de la escuela | El texto aparece en la caja de captura (si no había sesión, espera al login); con **Guardar** se procesa igual que I4, con `source: shared` | Share target (PWA instalada) |
| I6 | Agenda una junta de trabajo a la 1:30 el viernes | *"Tu junta de la 1:30 choca con la salida de Mateo a la 1:00. ¿La movemos o pides apoyo?"* | Detección de choques |
| I7 | Mete la ropa a lavar y lo dice | Registra el lavado; con el tiempo aprende el ciclo. Mi memoria muestra *"Última vez: miércoles, 9 de diciembre. Sueles hacerlo cada 3 días."* y, cuando vuelve a tocar, sale en la tarjeta Hoy | `household` (ciclos, como el súper) |
| I8 | Día pesado: los niños enfermos. Activa **Modo niebla** (interruptor arriba de la tarjeta Hoy) o dice *"estoy agotada"* | Bajo el título de la caja, donde se ve al abrir, el compañero dice *"Hoy, lo mínimo está bien."* (la caja cede un renglón para que Guardar no se mueva) (una vez al día, sin pregunta; no se guarda ni se cuenta nada). La pantalla se encoge: quedan la caja, su respuesta, el interruptor y **"Hoy, lo mínimo:"** (sin "Algo que noté", ni instalar, ni el reinicio, ni la oferta del push, ni la pregunta de la escuela, ni "Ver mis ideas", ni semanales por confirmar), con el siguiente compromiso y una cosa por resolver (el pago o el quehacer que toca); si no hay nada, *"Nada urgente hoy."*. No hay más preguntas proactivas que "¿Ya comiste?"; la acción, si hay, es una tarea de cuidado de 5 min o menos. Nada se aprende ni se registra mientras está activo. Se apaga con el mismo interruptor (o al decir que se siente mejor). En el demo también funciona | Modo niebla |

**Límite honesto del MVP:** el aviso "sal en 20 min" aparece **dentro de la app** (Now Card) y en la tarjeta del día; un push exacto a la hora de salir requiere un programador por evento y queda para después del MVP. Compartir la cuenta con la pareja también queda fuera del MVP.

**Datos de menores:** solo el apodo y sus actividades. Nada de fecha de nacimiento, apellidos, fotos de los niños ni diagnósticos. Si la foto de una circular trae nombres, se extrae solo el evento; la foto se guarda privada junto al evento y se borra con la retención normal (30 días).

## 12. Casos borde (con prueba)

Navegador sin dictado → no aparece "Dictar"; sin permiso de micrófono → *"Aquí no puedo usar el micrófono. Puedes escribirlo."* · cámara negada → galería · sin conexión, backend sin responder o sesión vencida → el texto se guarda en el teléfono (*"Ahora no hay conexión. Lo guardé en este teléfono."*) y se envía solo al volver, con la fecha en que se escribió; la foto se queda en la caja · kooki abierto sin conexión → la caja funciona igual y lo demás aparece al volver · Bedrock tarda más de 8 s → respuesta segura · captura vacía → no se envía · entrada que el servidor rechaza → *"Eso no me quedó claro. Puedes escribirlo de otra forma."* · idioma mezclado → responde en el idioma del perfil · se rechaza el push → no se vuelve a pedir en 14 días · cuenta bloqueada → mensaje neutro, sin detalles.
