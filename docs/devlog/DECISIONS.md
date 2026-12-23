# DECISIONS — kooki
> Una entrada por decisión. Formato: fecha · decisión · motivo · alternativas descartadas.

## 2026-12-08 · Amplify Gen 3 completo (no Gen 2, no S3-JSON puro)
- **Motivo:** las reglas piden el front en el free tier de Amplify; Gen 3 (lanzado el 30 nov 2026) trae hosting, Postgres, auth y Data API en el plan Basic de $0. Es lo que AWS promueve con el concurso.
- **Riesgo aceptado:** en Basic el backend se pausa tras 7 días sin uso y una visita no lo despierta → keep-alive diario + modo demo que no depende del backend.
- **Descartado:** Gen 2 (Cognito + S3 + Lambda): más piezas y se cobra contra créditos, no contra el plan. JSON en S3 sin Postgres: no trae auth gestionada.

## 2026-12-08 · Memoria como JSONB en Postgres
- **Motivo:** conserva la idea de "archivos JSON transparentes" (exportables) y suma RLS y escritura atómica por versión.

## 2026-12-08 · Bedrock con Amazon Nova 2 Lite
- **Motivo:** multimodal (texto + imagen), barato, y la integración de Amplify da permisos acotados sin llaves. Los modelos de Anthropic necesitan una suscripción de Marketplace que el rol acotado no tiene.

## 2026-12-08 · Fotos en S3 privado, 30 días
- **Motivo:** Jaime lo pidió; las reglas no lo prohíben. Costo de centavos, fuera del plan. El admin ajusta el plazo con `scripts/set-photo-retention.sh`.

## 2026-12-08 · Memoria del proyecto = devlog + skill `/cierre` (no un subagente)
- **Motivo:** el contexto principal ya sabe qué pasó; un subagente tendría que reconstruirlo y gastaría más tokens.

## 2026-12-08 · Revisión del producto (6 ajustes aprobados por Jaime)
1. **"Mi memoria" + "¿Por qué me preguntas esto?"** reemplazan el argumento de "JSON en S3". **Motivo:** la memoria vive en Postgres, y el jurado solo puede valorar lo que ve en la UI.
2. **Nutrición = "¿Ya comiste?"**, con calorías apagadas por defecto (opt-in). **Motivo:** el TDAH se asocia con más riesgo de trastornos alimentarios y las apps de conteo se han relacionado con conductas de riesgo; además, olvidar comer es común con estimulantes. **Descartado:** conteo de calorías como flujo principal.
3. **"Hazlo más pequeño" con el tiempo libre real.** **Motivo:** el desglose de tareas por sí solo ya existe (Goblin Tools Magic ToDo).
4. **Recorte de alcance:** el horizonte de tiempo se fusiona con la Now Card; login social y varias notificaciones al día quedan fuera.
5. **Push diario como extra de H3**, disparado por el workflow diario de GitHub con `CRON_TOKEN`. **Motivo:** sin push, la proactividad solo existe si el usuario abre la app. **Descartado:** cron cada hora (gastaría BCU-h).
6. **Pitch sin "nadie más"** y **validación = uso real de Jaime desde el 23 dic**; los testers con TDAH son opcionales. **Motivo:** existen competidores (Saner.AI, Todoist Ramble); una afirmación no es validación.

## 2026-12-08 · Cuentas, onboarding, admin y aprendizaje adaptativo
- **Sin cuentas demo compartidas:** los jueces usan el sandbox sin cuenta. **Motivo:** las credenciales publicadas se filtran, los jueces se pisarían los datos y el sistema de evaluación por IA quizá no pueda iniciar sesión.
- **Registro abierto con Turnstile, límites por IP y tope diario por cuenta.** **Motivo:** el plan Basic no incluye reglas de WAF propias (el rate limiting es de Pro).
- **Onboarding mínimo:** sin edad exacta ni sexo. **Motivo:** no se usan (las calorías vienen apagadas) y la LFPDPPP exige consentimiento expreso para datos que revelen salud.
- **Admin solo con agregados.** **Motivo:** son datos de salud; el admin no los necesita para operar.
- **Aprendizaje adaptativo determinista y con confirmación** (concepto JITAI). **Descartado:** fine-tuning o perfiles inferidos por el LLM (caros, opacos y con riesgo de inferencias sensibles).

## 2026-12-08 · Perfil prioritario: quien cuida una familia y trabaja (Lucía) → flujo F5
- **Qué entra:** horarios escolares recurrentes, circulares por foto o WhatsApp compartido, detección de choques, quehaceres con ciclo y tarjeta del día familiar.
- **Motivo:** Jaime lo marcó como uno de los perfiles más importantes; además es el que muestra mejor el "un solo cerebro" (casa + hijos + trabajo).
- **Límites:** sin push a hora exacta (solo en la app y en la tarjeta del día) y sin cuenta compartida con la pareja en el MVP. De los menores, solo el apodo.
- **Demo:** Alex (persona neutral en género) ahora cuida de 2 hijos, para que el jurado vea F5. **Si H3 se atrasa, el primer recorte es el push.**

## 2026-12-08 · Qué docs suben a GitHub
- **Las reglas solo exigen** código, README y licencia OSI en un repo público; ningún .md más es obligatorio, y tampoco el formato de la evidencia del toolkit.
- **Suben:** CLAUDE.md, `.claude/`, SPEC, ARCHITECTURE, USER-FLOWS, evidence, DECISIONS, CHANGELOG y REMOVED. **Motivo:** muestran el proceso con agentes (innovación técnica y ejecución) y no contienen secretos.
- **Solo locales:** SETUP, HACKATHON, STATUS, BLOCKED y el skill de AWS instalado. **Motivo:** son notas de trabajo o material de terceros.

## 2026-12-08 · Licencia AGPL-3.0-only (en lugar de MIT)
- **Motivo:** cumple la regla de licencia aprobada por OSI y evita que alguien tome kooki, lo modifique y lo ofrezca como SaaS cerrado (la sección 13 obliga a publicar el código de versiones modificadas que se ofrecen por red). Con MIT eso sí se puede.
- **Lo que no cambia:** Jaime conserva la propiedad (las reglas lo dicen) y, como único titular, puede vender versiones futuras con licencia comercial desde un repo privado. Lo ya publicado queda bajo AGPL para siempre.
- **Medidas:** sin contribuciones externas (o con CLA) · link "Source code" en la app · marca "kooki" fuera de la licencia, registrarla en el IMPI · revisar licencias de dependencias.
- **Descartado:** MIT (permite copias cerradas); Business Source License (no está aprobada por OSI, no cumple las reglas).

## 2026-12-08 · H0: esqueleto en Amplify Gen 3 (verificaciones de ARCHITECTURE §8)
- **Adaptador y SDK (resuelto):** Next.js 16.5 + `npx @aws-amplifygen3/adapter-nextjs` como build (no se instala; exige Next ≥ 16.2), salida `.amplify`, sin `cacheComponents` para que las páginas sigan estáticas (static-first). Postgres desde el servidor con `@aws-amplifygen3/db-js` + `pg`. Los SDK de cliente (`backend-client-js`, `auth-js`, `postgrest-js`) se agregan en H1, cuando haya login.
- **`/api/health` con `select 1` por `db-js`, no por la Data API.** **Motivo:** es una consulta real a Postgres sin tablas ni políticas que mantener, y entra por el relay con token de AWS (modo `scoped`), sin `DATABASE_URL`. Probado en local y en preview (200). **Descartado:** ping por la Data API (pediría una tabla o función expuesta a `anon`).
- **¿El ping cuenta como "uso" para la pausa de 7 días? (pendiente de confirmar):** el skill define la pausa como "ninguna rama usada en 7 días" y `app get` muestra `Last used` con ~1 h de retraso. Se confirma cuando corra el keep-alive: `Last used` debe moverse con el ping.
- **Deploys por CLI (`/deploy`), sin conectar el repo de git todavía.** **Motivo:** conectado, cada push a `main` despliega a producción y cada rama a preview, y todo eso gasta builds del tope de cómputo.
- **Producción y `KOOKI_APP_URL` se posponen (decisión de Jaime).** **Motivo:** todavía no hay producto que publicar. **Riesgo aceptado:** el backend ya existe por el deploy de preview; si pasa 7 días sin uso se pausa, y se recupera con `aws amplifygen3 backend resume --app kooki`. Los topes del plan Basic son mensuales (se reinician el día 1), así que empezar antes no los adelanta.
- **Pendiente para H1–H3:** captcha y correo de Better Auth (H1: por defecto el correo sale de un no-reply compartido; un remitente propio va por `platform.customEmail.smtp`); id del modelo (H2: la integración pide el id del *inference profile* `us.…`, se confirma con `integration get`); Web Share Target en el hosting (H3).

## 2026-12-08 · H1a: registro cerrado en el backend + ruta propia con Turnstile
- **Hallazgo:** el Better Auth administrado de Gen 3 no tiene plugin de captcha. Con el registro abierto, un bot llama `/auth/sign-up/email` con la publishable key (es pública) y se salta Turnstile.
- **Decisión (Jaime):** `disableSignUp: true` en `amplify.jsonc`. La única forma de crear una cuenta es `POST /api/auth/sign-up`: zod → Turnstile → 5 por hora por IP (HMAC, sin guardar la IP) → `createServerAdmin().createUser`. Un correo ya registrado recibe la misma respuesta (201), así que no se puede sondear quién tiene cuenta. El navegador inicia sesión después, directo contra el backend.
- **Inicio de sesión sin Turnstile:** va directo al backend (no se puede interceptar sin hacer proxy de cada login con cómputo) y ya trae límites por IP. No crea nada.
- **Verificación de correo apagada (Jaime):** el remitente compartido da 100 correos al día por cuenta de AWS; se guardan para recuperar la contraseña.
- **Ids de usuario `text`, no `uuid`** (así son en el backend). ARCHITECTURE §3 corregido.
- **Bloqueo de cuentas con `banUser`** del backend: no hace falta la tabla `account_flags`. `user_quota` se mueve a H2, junto con `/api/turn`, que es quien la usa.
- **i18n static-first:** `app/[locale]` (en, es) prerenderizado y sin middleware; `/` elige el idioma en el navegador. **Motivo:** el middleware corre en cada petición y gasta cómputo.
- **Riesgo aceptado (revisión de `seguridad`):** sin verificación de correo, registrar un correo y luego iniciar sesión revela si ya existía, y alguien puede registrar un correo ajeno. Lo limitan Turnstile y el tope de 5 por hora por IP. Se cierra del todo solo con verificación de correo (posible después del MVP, con SMTP propio).
- **Por verificar en preview:** cuántas entradas trae `X-Forwarded-For` (lo registra `signup.forwarded_entries`, sin la IP). Si la última es la del borde y no la del visitante, todos caen en una sola cubeta y hay que cambiar `clientIp`.
- **Headers básicos** (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`) desde `next.config.ts`; la CSP completa en H4.
- **Descartado:** Turnstile solo en la UI (se salta); proxy de todo el auth por `/api` (cómputo en cada login).

## 2026-12-08 · Cuenta de AWS nueva y región us-east-2
- **Qué pasó:** la app de H0 se había creado en una cuenta equivocada. Se borró con el "sí" de Jaime (solo tenía datos de prueba) y se volvió a crear en la cuenta correcta.
- **Hallazgo:** la cuenta correcta pertenece a una AWS Organization con una SCP que deniega Amplify Gen 3 (y Amplify clásico) en us-east-1, us-west-2 y eu-west-1. Lo único que se puede hacer desde la cuenta es usar otra región.
- **Decisión (Jaime):** región **us-east-2**. Ahí `create`, el deploy, las migraciones y el backend funcionan, y Bedrock tiene Nova 2 Lite por el perfil de inferencia `us.amazon.nova-2-lite-v1:0`.
- **Riesgo aceptado:** la SCP la controla la organización. Si cambia durante la evaluación, la app podría dejar de desplegarse; `ship-gate` debe revisarlo cada semana.
- **Descartado:** pedir que se quite el deny en us-east-1 (depende de terceros); otra cuenta fuera de la organización.

## 2026-12-09 · IP del tope de registros: la entrada `len − 4` de X-Forwarded-For
- **Medido en preview:** con un navegador normal, XFF trae 4 entradas. Por posición: `public, public, private, public` (log temporal sin direcciones, ya quitado). La última es una salida pública de Amplify que comparten todos los visitantes, así que el tope de 5/h por IP era en la práctica un tope global.
- **Decisión:** `clientIp` toma la entrada a 4 posiciones del final (`AMPLIFY_PROXY_HOPS = 4`). La escribe el primer proxy de Amplify, así que lo que el cliente agregue a la izquierda no la mueve. Con menos de 4 entradas (local) se toma la primera.
- **Riesgo aceptado:** si Amplify cambia el número de saltos, la cubeta vuelve a ser equivocada. Si hay más saltos, se toma la IP de un proxy y todos vuelven a compartir la cubeta (síntoma: 429 para todos). Si hay menos, la entrada elegida es una que el cliente puede escribir, así que el tope se puede saltar (no se ve como síntoma). Para volver a medir basta con un log temporal del conteo, sin direcciones.
- **Descartado:** la primera entrada (el cliente la puede falsificar). `x-real-ip` no se midió en Amplify y solo queda como respaldo cuando no hay XFF.

## 2026-12-09 · Consentimientos en una tabla aparte (`consents`), escrita solo por el servidor
- **Motivo:** la RLS de `memory_docs` deja que cada usuario escriba su propio `profile_rules` por la Data API, así que las fechas de B2 y B6 guardadas ahí podían ponerse a mano y no servían como evidencia ante la LFPDPPP (hallazgo medio de `seguridad`). En `consents` el usuario solo lee; escribe `POST /api/onboarding` como dueño de la tabla, con la hora de la base. Jaime eligió esta opción.
- **También:** la ruta acepta solo JSON same-origin (`Sec-Fetch-Site`) y cuerpos ≤ 2 KB, porque registra un consentimiento legal y no conviene depender solo de `SameSite=Lax`.
- **Descartado:** aceptar el riesgo hasta H4; un trigger en `memory_docs` que bloquee las llaves de consentimiento (lógica escondida en un trigger sobre un documento JSON).

## 2026-12-09 · Borrar la cuenta sin reautenticación (por ahora)
- **Decisión:** `DELETE /api/account` pide sesión viva, JSON same-origin y que la persona escriba BORRAR/DELETE. No pide contraseña ni un inicio de sesión reciente.
- **Motivo:** el SDK de auth no expone la antigüedad de la sesión ni una verificación de contraseña sin crear otra sesión. Un paso más en una acción que ya pide escribir una palabra es fricción para el público TDAH.
- **Riesgo aceptado** (hallazgo medio de `seguridad`, H1c): con una sesión ajena abierta (equipo compartido, cookie robada) se puede borrar todo, y el plan Basic no restaura backups. Se revisa en H4; si el backend expone `freshAge` o una verificación de contraseña, se agrega.
- **Descartado:** pedir contraseña con un inicio de sesión desde el servidor (crea una sesión de más y duplica la lógica de login).

## 2026-12-09 · Demo de H1 solo de cliente, re-sembrada cada día
- **Decisión:** `/demo` guarda la memoria de Alex en IndexedDB y no llama al backend. Las fechas del seed son tokens relativos y se resuelven al sembrar; cada día nuevo se vuelve a sembrar y se pierde lo editado el día anterior.
- **Motivo:** el demo tiene que funcionar con el backend pausado y verse fresco cualquier día de la evaluación; las ediciones de un juez no necesitan durar más de un día.
- **Descartado:** tokens como objetos (`{ "daysAgo": 16 }`), porque las llaves de `nutrition_log.days` no pueden serlo; guardar el demo en el backend (gasta BCU-h y se cae con la pausa).

## 2026-12-09 · Admin: auditoría antes de la acción y sin acciones entre admins
- **Decisión:** `POST /api/admin/users` escribe `admin_audit` antes de bloquear, desbloquear o borrar; si no puede, no actúa. Un admin no puede actuar sobre sí ni sobre otro admin desde el panel (eso queda como SQL deliberado). Las métricas salen de `admin_metrics()` (`security definer`, solo conteos).
- **Motivo:** un borrado no se puede deshacer (el plan Basic no restaura backups) y no debe quedar sin registro.
- **Riesgo aceptado:** una fila de auditoría puede registrar un intento cuya acción falló (el log lo dice). `signups_by_day` con conteos de 1 es un agregado mínimo; se acepta mientras solo Jaime ve el panel.

## 2026-12-09 · Cierre de H1: buscar una cuenta no se audita; la memoria leída se revalida
- **Decisión:** `find` del admin no deja fila en `admin_audit` (solo ve el estado: activa o bloqueada, y la fecha de alta); bloquear, desbloquear y borrar sí. Como `authenticated` puede escribir sus propios `memory_docs` directo por la Data API, todo lo que lee el servidor (orquestador de H2 incluido) se revalida con `DOC_SCHEMAS` antes de usarse y lo que no pase se ignora.
- **Motivo:** la búsqueda no cambia nada ni expone contenido; quitar la escritura directa obligaría a pasar toda edición por el servidor sin ganar aislamiento (la RLS ya lo da).
- **Descartado:** trigger de validación en Postgres (duplicaría el esquema zod en SQL).

## 2026-12-09 · H2a: topes del orquestador y borrado blando
- **Decisión:** tope global de `/api/turn` de **400 turnos al día** (`GLOBAL_DAILY_TURN_CAP`, llega en H2c junto con los topes del demo), además del tope por cuenta (60, fecha UTC) y la alerta de AWS Budgets de 5 USD. Al llegar a cualquiera de los dos topes, la captura se estaciona con un mensaje tranquilo, sin error. Antes de H2b, lo que el modelo archive se mueve a `archive_docs` (borrado blando, recuperable desde Mi memoria); mientras tanto, máximo 2 `archive` por turno. Las filas viejas de `user_quota` se purgan en H3 con el archivado de 30 días.
- **Motivo:** el tope global solo debe frenar un abuso, no a los jueces ni el uso diario de Jaime (≈ USD 1/día en el peor caso). Con H2b entra texto ajeno (circulares por foto o WhatsApp) que podría pedir borrar cosas.
- **Descartado:** tope global de 100 al día (3 o 4 jueces el mismo día lo agotan); borrado duro sin límite.

## 2026-12-09 · H2b·1: borrado blando por item, copia antes de quitar
- **Decisión:** `archive_docs` guarda **un item por fila** con su lista de origen (`place`), no docs enteros. En un turno, la copia se inserta **antes** de escribir el doc; si no se puede insertar, ese `archive` no corre; si el doc no se escribe (o el `archive` no aplicó), la copia se retira. Recuperar es idempotente (si el id ya está en el doc, solo se borra la fila). Lo que la persona borra a mano en Mi memoria sigue siendo borrado definitivo. Si el write termina en `failed` (no se sabe si llegó), la copia se queda. Tope de **500 filas por cuenta** con un trigger (al llegar, el turno simplemente no archiva). Se mantiene el máximo de 2 `archive` por turno. El demo no tiene archivo hasta H2c.
- **Motivo:** sin transacción entre dos tablas por la Data API, el peor caso aceptable es un item en los dos lados (se arregla solo al recuperar), nunca un item perdido. Un item por fila permite recuperarlo sin tocar el resto del doc. Sin tope, una cuenta podría llenar el 1 GB del plan por la Data API (auditoría `seguridad`). La copia sale de los docs leídos al inicio del turno: si el item cambió en otro dispositivo justo antes, se recupera la versión anterior (riesgo aceptado).
- **Descartado:** función SQL que haga las dos escrituras en una transacción (otro camino de escritura que mantener fuera de `writeDoc`); archivar el doc completo (recuperar un item pisaría cambios posteriores); mandar al archivo también los borrados manuales (la persona ya confirmó que lo quiere fuera).

## 2026-12-09 · H2b·2: la foto viaja en el turno y solo se guarda si es una comida
- **Decisión:** la foto (JPEG recodificado en el teléfono, ≤ 1 MB) va en base64 dentro de `POST /api/turn`; no hay URL firmada de subida. El servidor vuelve a quitar metadatos (APP1–APP15, COM). Se guarda en S3 **solo** si el modelo respondió y agregó una comida; si no, sus bytes solo se usan en esa llamada. Tabla `photos` escrita solo por el servidor; "Ver foto" con URL firmada de 5 min. Borrar la cuenta borra sus fotos antes (si S3 falla, la cuenta se queda). Aviso de privacidad `2026-12-v2` (fotos de comidas o circulares; retención "Fotos: 30 días"). El selector de archivo no usa `capture`, para que se pueda elegir de la galería (capturas de WhatsApp).
- **Motivo:** con fotos chicas, una sola petición evita CORS, objetos huérfanos y un segundo camino que validar; guardar lo mínimo cuida datos de salud y de menores (una circular no se guarda en H2b·2; eso se decide con H2b·3).
- **Descartado:** URL firmada PUT desde el navegador (requiere CORS en el bucket y deja objetos si el turno falla); guardar toda foto "por si acaso"; recodificar en el servidor (dependencia nativa como `sharp` para algo que el canvas ya hace).
- **Riesgos aceptados (auditoría `seguridad`):** si un turno guarda una foto justo mientras se borra la cuenta, ese objeto queda hasta que lo borre el lifecycle (30 días; la regla se verificó al crear el bucket). En el admin, `admin_audit` registra el intento de borrado antes de borrar las fotos; si S3 falla, queda una fila de un borrado que no se completó (el log lo dice). Un cuerpo sin `content-length` se lee completo antes de medirlo (patrón previo, acotado por la plataforma).

## 2026-12-09 · H2b·3: la foto de la circular se guarda 30 días con su evento
- **Decisión (Jaime):** la foto de una circular se guarda en S3 privado 30 días, igual que la de una comida, con `photo_key` en el evento puntual (lo pone el código). Se descarta si ningún doc guardado la referencia, también ante un error. El pago lo marca como pagado solo la persona (nunca un turno con foto); `payment_amount` ≤ 20 000; la fecha límite nunca cae después del evento ni en el pasado. La Now Card confirma lo anotado ("vence el martes") en vez de prometer "te recuerdo", porque sin push las pistas solo salen al abrir kooki.
- **Motivo:** ver el original sirve para revisar lo que el modelo pudo leer mal; la retención corta y el bucket privado acotan el riesgo de nombres de menores. Una promesa de aviso sin push podría no cumplirse.
- **Descartado:** extraer y descartar la foto (menos datos, pero sin forma de revisar el original); "te recuerdo el martes" antes de que exista el push (H3).
- **Riesgo aceptado:** pasados 30 días el evento conserva `photo_key` y "Ver foto" da 404 (pendiente: ocultarlo o limpiar la llave al purgar).

## 2026-12-09 · H2c·1: topes globales y API del demo
- **Decisión:** una sola tabla `daily_usage (day, scope)` lleva los topes globales del día: `turn` (`GLOBAL_DAILY_TURN_CAP` = 400, cuentas) y `demo` (`DEMO_DAILY_TURN_CAP` = 500). En `/api/turn` el global se toma **después** del de la cuenta y responde el mismo `429 daily_cap`. El demo cuenta contra `demo_sessions` (24 h; cookie con id + HMAC de `DEMO_SESSION_SECRET`; 3 sesiones nuevas por hora y 6 al día por IP, con la IP como HMAC; la cookie se revisa antes de leer el cuerpo). Sesión y tope global del demo se toman en una transacción. `/api/demo/turn` devuelve los **docs ya aplicados** (con `applyUpdates`, las mismas reglas que una cuenta) y los items archivados, no `state_updates`. Cualquier falla (sin sesión, tope, backend pausado, modelo) responde `200 mode: "scripted"`.
- **Motivo:** tomar primero el tope de la cuenta evita que una cuenta ya topada gaste cupo de todos. El conteo en la base (no en la cookie) impide recargar el cupo borrando la cookie. Devolver los docs aplicados deja la validación solo en el servidor; el navegador no repite `applyToDoc`.
- **Riesgo aceptado (auditoría `seguridad`):** si el tope global de cuentas ya se llenó, el turno que la cuenta tomó no se devuelve (un turno perdido en un día que ya está topado). Unas cuentas que pasen Turnstile podrían llenar los 400 (≈ 7 cuentas a 60); lo vigila `turn.global_cap` en el log. Una sola IP puede gastar hasta 120 turnos del demo al día; después solo ve respuestas guionizadas.
- **Descartado:** la tabla `demo_usage` sola (habría que repetirla para el tope de cuentas); contar turnos dentro de la cookie firmada (se reinicia al borrarla); Turnstile en el demo (los jueces no deben ver captcha).

## 2026-12-09 · H2c·2: UI del demo y respuestas guionizadas en el navegador
- **Decisión:** el demo usa la misma caja `Capture` y la misma Now Card que la cuenta (cada una con su `send`). La sesión demo se abre con la **primera captura**, no al entrar. Si `/api/demo/turn` responde `scripted`, tarda más de 8 s, no se alcanza o su respuesta no pasa el esquema, el navegador aplica una respuesta de `public/demo/scripted.json` (empaquetada en el JS) con las mismas funciones puras que el servidor (`lib/turn-result.ts`). La pregunta guionizada nombra un **tipo** de pista y solo sale si `lib/proactive.ts` la calcula en ese momento. Circular de ejemplo por idioma (`flyer.<locale>.jpg`, "este viernes", sin fecha fija); `meal.jpg` es una ilustración propia. Las dos se hicieron con HTML/SVG renderizado en Playwright; el único glifo ajeno es el emoji ⛵ de Noto Color Emoji (OFL/Apache, compatible con AGPL).
- **Motivo:** el juez ve una Now Card real con "¿Por qué?" aunque Bedrock o el backend fallen, y la memoria se actualiza de verdad. Aplicar en el navegador las mismas reglas evita textos guionizados que no cuadren con la memoria. La H2c·1 decía que el navegador no repite `applyToDoc`; eso sigue siendo cierto para las respuestas de la IA, y el respaldo guionizado solo toca la memoria de ese navegador.
- **Descartado:** cargar `scripted.json` con `fetch` (falla sin red); una sola circular en español (el jurado lee inglés); una foto con licencia libre para el plato (pendiente: Jaime puede cambiarla por una foto propia).
- **Riesgo aceptado (auditoría `seguridad`):** dos pestañas del mismo demo pueden pisarse en IndexedDB (solo afecta a ese navegador); una excepción inesperada al guionizar se ve como "No pude conectar ahora", con el texto todavía en la caja.

## 2026-12-09 · H2c·3: los topes diarios pasan a `app_settings`
- **Decisión (Jaime, opción A):** los 5 topes diarios (`user_daily_turn_cap` 60, `user_daily_photo_cap` 20, `global_daily_turn_cap` 400, `demo_session_turn_cap` 20 y `demo_daily_turn_cap` 500) viven en la tabla `app_settings` (RLS sin grants), ya no en variables de entorno. `lib/quota.ts` los lee en la misma sentencia que toma el turno (sin viaje extra; un default en código solo si falta la fila) y `admin_metrics()` los devuelve junto a los conteos de hoy (día UTC). Hasta `/admin/settings` (H2c·4) se cambian con SQL.
- **Motivo:** cambiar un tope ya no cuesta un deploy (máximo 2 al día en el plan Basic), y el panel de admin sigue leyendo con `rpc`, sin ruta de servidor, mostrando cada conteo contra su tope real.
- **Descartado:** una ruta `GET /api/admin/metrics` que sumara los topes del entorno (rompe "métricas sin ruta de servidor" y deja el deploy por cada cambio); mostrar solo los conteos.
- **Riesgo aceptado (auditoría `seguridad`):** si faltara la fila de un tope, el panel mostraría solo el conteo, mientras `lib/quota.ts` aplica su default (con la PK y el seed, casi imposible). La prueba `app-settings.rls` deja los topes locales en sus defaults al terminar. Los comentarios de la migración `create_usage_counters` aún nombran las variables viejas (las migraciones aplicadas no se editan).

## 2026-12-10 · H3a: horarios semanales con confirmación y choques estimados
- **Decisión:** un recurrente que crea la IA queda en `proposed` y no cuenta (agenda, tiempo libre, choques) hasta el toque de la persona; si después la IA cambia su día, hora o traslado, vuelve a `proposed`. Los choques usan bloques **estimados**: `leave_minutes` de ida + duración típica por `kind` (junta 60, escuela 30, actividad 60, comida 45, social 90, otro 30) + `leave_minutes` de vuelta, de hoy a 7 días, y al menos uno de los dos tiene que ser un evento único. El choque que crea un turno sale en la Now Card como aviso (sin pregunta); los que ya existían, como la pista `schedule_clash`.
- **Motivo:** la memoria solo guarda hora de inicio; un bloque estimado y mostrado en "¿Por qué?" es honesto y explicable. La rutina semanal ya confirmada no choca consigo misma (dos hijos que salen a la misma hora son un solo viaje). Con el aviso sin pregunta se respeta "máximo 1 pregunta" aunque el modelo ya pregunte algo. Volver a `proposed` evita que el modelo o el texto de una foto muevan un horario confirmado (hallazgo medio de `seguridad`).
- **Descartado:** campo de duración o de fin en los eventos (más carga para la persona y para el modelo); choques entre dos recurrentes; mostrar todos los choques nuevos en la tarjeta (`ux-tdah`: uno solo).
- **Riesgo aceptado:** la duración típica puede no cuadrar con un caso real (una junta de 30 min avisa de más); la evidencia muestra el bloque para que la persona lo juzgue.

## 2026-12-10 · H3b: eventos de interacción solo por el servidor y tarjeta "Hoy" sin modelo
- **Decisión:** `interaction_events` se lee como el usuario, pero solo lo escribe el servidor como dueño, en una sentencia que exige los dos consentimientos, tiene tope de 300 al día y purga lo de más de 30 días. "Aceptar" una pista es capturar algo con la pregunta en pantalla, y "Ahora no" la descarta. La tarjeta "Hoy" se calcula en el navegador desde la memoria, debajo de la caja de captura. La línea del quehacer dice cuándo fue la última vez, no cuántos días van.
- **Motivo:** con insert por la Data API, cualquiera podría llenar la tabla (1 GB por rama) o saltarse el tope. Con una sola sentencia, una ráfaga cuesta una consulta corta por petición. Así no hace falta otro botón para aceptar. La tarjeta no cuesta Bedrock. Va debajo de la caja para que capturar siga a un toque en iPhone SE. Contar días de atraso choca con el tono sin culpa (`ux-tdah`).
- **Descartado:** botón "Sí" para aceptar pistas; tope de peticiones aparte para `/api/events` (la Data API ya permite lecturas sin tope a cualquier sesión); tarjeta arriba de la caja; "van N días" en la tarjeta.
- **Riesgo aceptado:** `hint_accepted` y `hint_dismissed` los declara el navegador. En H3d solo cuentan si antes hubo un `hint_shown` del mismo tipo. Las cuentas que dejan de usar kooki conservan eventos de más de 30 días hasta que el job diario de H3d las purgue.

## 2026-12-13 · H3c: el código recorta los pasos, la niebla no aprende y el reinicio solo archiva seguimientos
- **Decisión:** "Hazlo más pequeño" usa una segunda herramienta forzada (`break_down`) con la misma llamada de Bedrock; el modelo redacta 3 pasos y el código los topa a 5 min y los recorta al tiempo libre. Los pasos viven solo en pantalla. Gasta un turno del tope diario, también si el modelo falla. El modo niebla deja solo `meal_gap`, reduce la tarjeta Hoy y no registra eventos. El reinicio archiva, sin preguntar, solo los seguimientos abiertos vencidos hace más de 3 días, revisando la condición otra vez dentro de la escritura; la pregunta sale una vez por ausencia (el navegador recuerda el último `updated_at`) y debajo de la caja de captura.
- **Motivo:** el tiempo libre real es lo que distingue el desglose (DECISIONS 2026-12-08 §3) y no se le confía al modelo. Aprender de un día pesado sería inferir sobre la persona (ARCHITECTURE §12). Archivar más que seguimientos (súper, ideas) borraría cosas que siguen vigentes. Una tarjeta que aparece tras leer la memoria no debe empujar la caja mientras se escribe (`ux-tdah`).
- **Descartado:** guardar los pasos en memoria; devolver el turno si el modelo falla (no hay compensación en `lib/quota.ts`; es raro y acotado); mostrar un paso a la vez (se queda en 3 visibles, como la spec); reinicio también en el demo (se vuelve a sembrar cada día).
- **Riesgo aceptado:** `first_step_only` lo declara el navegador y solo puede sesgar el aprendizaje de la propia cuenta.

## 2026-12-13 · H3d: lo que aprendí de ti, purga diaria y sin `revoke` de más
- **Decisión:** `lib/learning.ts` calcula los 5 aprendizajes con contadores y medianas (ARCHITECTURE §12). Se recalcula con el `app_open`, una vez al día y como el usuario. Las pistas de hora fija (`meal_gap`, choques, pagos, escuela) siempre van primero; `hint_weights` solo reordena las flexibles. `followup_hours` aprende de `followups.done_at` (lo pone el código), por contacto, y no de `followup_replied`. `push_hour` no se propone mientras no haya push (H3f). Las propuestas salen una a la vez en la tarjeta "Algo que noté", bajo la caja de captura; "Ahora no" equivale a Olvidar (14 días). Reiniciar guarda `since` y solo aprende de lo posterior. `learned` no cuenta para el reinicio sin culpa. El demo calcula `learned` en el navegador a partir de 14 días de eventos del seed, con ids fijos. Purga diaria en `POST /api/cron/daily` con `CRON_TOKEN`, llamada por `keepalive.yml`.
- **Motivo:** un evento solo guarda tipo y hora, así que no puede llevar la duración ni el contacto de una respuesta sin guardar contenido; `done_at` vive en la memoria del propio usuario, que él ve y exporta. Una pista que depende de la hora no puede quedar abajo porque se rechazó otra cosa. Sin push, proponer la hora de la tarjeta no cambiaría nada. Si `learned` contara como "uso", recalcularlo al abrir escondería el reinicio.
- **Descartado:** la migración `revoke all` sobre `user_quota` y las otras tablas del servidor: en local y en preview, `anon` y `authenticated` no tienen ningún grant sobre ellas (consulta a `information_schema.role_table_grants`) y la prueba RLS de `user_quota` ya exige 42501; sería una migración sin efecto. Limpiar `photo_key` de los docs al purgar fotos: el cron tendría que reescribir la memoria de todos como dueño; "Ver foto" ya se oculta cuando la foto no existe. El paso del push del workflow, que llamaba a una ruta que aún no existe (REMOVED).
- **Riesgo aceptado:** `meal_times` aprende de la hora en que se anota la comida, no de la hora en que se comió. El cálculo lee hasta 3,000 eventos en una consulta corta, una vez al día por cuenta.

## 2026-12-13 · H3e+f en un solo PR: PWA, share target y push diario
- **Decisión (Jaime):** H3e y H3f van juntos en una rama, un PR y un deploy, para avanzar más rápido.
- **Push con texto fijo:** el push diario dice "Tu tarjeta de hoy está lista" en el idioma del dispositivo y abre kooki; la tarjeta Hoy se arma en la app como siempre. **Motivo:** lo del día (pagos, horarios de los hijos) no aparece en la pantalla bloqueada ni pasa por el servicio de push, y el servidor no lee la memoria de nadie con su rol de dueño (`lib/db/client.ts` lo prohíbe). **Descartado:** armar la Now Card de cada suscriptor en el servidor (lee datos de salud con el rol que no filtra RLS y cuesta más BCU-h).
- **`push_subscriptions` solo del servidor:** RLS sin grants, como `photos` y `usage_counters`. El navegador sabe si está suscrito con `pushManager.getSubscription()`. El endpoint solo se acepta si es de FCM, Mozilla, Apple o WNS, para que el job diario no pueda llamar otro host (SSRF).
- **`push_hour` sigue apagado:** el job corre una vez al día para todos, así que mover la hora sería una promesa falsa. `profile_rules.push_enabled` se queda en `false` y el aprendizaje no la propone. **Descartado:** un cron por hora (despierta el backend 24 veces al día).
- **Share target por GET a `/share`:** página estática que guarda el texto en `sessionStorage` y pasa a `/<idioma>/app`; sobrevive al login en la misma pestaña. La persona confirma con "Guardar" (no se procesa solo). **Descartado:** POST con `multipart` (pide una ruta de servidor y cómputo).
- **Service worker a mano** (`public/sw.js`, sin dependencias): red primero para páginas y caché para `/_next/static`; nunca `/api` ni el backend. En `localhost` no guarda nada en caché.

## 2026-12-13 · H4: voz, capturas sin conexión, CSP y calorías
- **Voz con la Web Speech API, sin prometer que el audio se queda en el dispositivo:** Chrome la procesa en un servidor salvo que se le pida el modo local (`processLocally`, MDN), y Safari parece mandarla a Apple. kooki pide el modo local cuando el navegador lo tiene, y el aviso (`2026-12-v3`, que también suma notificaciones, Turnstile y el texto que espera en el teléfono), la spec y la pantalla dicen lo que sí es cierto: a kooki solo llega el texto. La pregunta por el modo local se hace al tocar "Dictar" y nunca en un navegador automatizado, porque tumba la página en el `headless-shell` de Chromium (comprobado con 159.0.8154.6) y eso dejaría sin demo a una evaluación automática. **Descartado:** transcribir en el servidor (costo, y kooki sí recibiría el audio).
- **Capturas sin conexión en `localStorage`, por cuenta:** esperan ahí con la hora en que se escribieron; el servidor resuelve "hoy" y "mañana" con esa hora (hasta 6 días atrás, lo que guardan las comidas) y cobra el turno hoy. Sin pistas ni `meal_logged`, porque nadie mira la respuesta y la hora de llegada enseñaría mal. También esperan las que reciben 401 o 503. Cerrar sesión las borra, con aviso; también se borran si otra cuenta entra en ese teléfono. Cada captura dice de qué cuenta es y el servidor la rechaza (409) si la sesión es de otra: con dos pestañas, lo que esperaba de una cuenta podía acabar en la otra (hallazgo alto de `seguridad`). **Descartado:** Background Sync (no existe en iOS) y guardar fotos (pesan y son datos de salud). **Riesgo aceptado:** si la red se corta después de que el servidor guardó, la captura se envía otra vez y puede quedar duplicada; el texto en espera no va cifrado en el teléfono.
- **CSP con `'unsafe-inline'` en scripts:** las páginas son estáticas para cuidar el cómputo del plan Basic, y un nonce por petición obliga a SSR. La política sí acota a dónde pueden ir los datos (`connect-src`), qué scripts externos corren (solo Turnstile), y bloquea marcos, plugins y `<base>`. **Riesgo aceptado:** no frena un script en línea inyectado; React escapa todo el texto y no hay `dangerouslySetInnerHTML`.
- **Calorías con un interruptor, sin meta:** `nutrition_mode` se cambia en Ajustes; `kcal_goal` no tiene pantalla ni entra por la API. La estimación se borra si la persona corrige el nombre de la comida. **Motivo:** una meta empuja al déficit, y CLAUDE §7 la prohíbe.
- **I1 recordado por navegador:** preguntar por los horarios una vez no amerita otro campo en la memoria; si ya hay un horario semanal, no pregunta en ningún dispositivo.
- **I9 fuera de los flujos:** "lavas lunes y jueves, ¿te recuerdo?" nunca se programó. El ciclo del quehacer (I7) cubre la necesidad.
- **`admin_audit.outcome`:** la fila se escribe antes de actuar y recibe `done` o `failed` después. Si anotar el resultado falla, la acción no se deshace y queda en el log.

## 2026-12-13 · H5a y H5b: consentimiento renovado y reporte de uso
- **Aviso nuevo, una sola tarjeta:** quien ya pasó por el onboarding confirma solo B6 (`PATCH /api/onboarding`). Sus respuestas y la fecha de B2 no cambian. **Descartado:** reenviar el onboarding completo con las respuestas de antes, porque volvería a sellar los 18+ sin preguntarlos.
- **La versión del aviso viaja en la petición:** el consentimiento vale para el texto que la persona vio. Si salió otro con la pantalla abierta, no se guarda nada y la página recarga. **Riesgo aceptado:** quien estaba a media tarjeta del onboarding en ese momento las repite; pasa solo si el aviso cambia en esos segundos.
- **Reporte de uso en totales:** `scripts/usage-report.sh` lee conteos como dueño de la base y no imprime correos, ids ni contenido. "admins" es el uso propio de Jaime. Guarda cada lectura en local porque la base borra los conteos a los 30 días, y ese plazo (aviso de privacidad) no se alarga por el concurso. Compara costos y turnos hasta anteayer, porque la factura llega con cerca de un día de retraso.

## 2026-12-14 · El modelo nombra el día y el código pone la fecha
- **Problema:** en el smoke de preview, la circular "this Friday · due by Wednesday" quedó para mañana, aunque la respuesta decía bien los días. El modelo llenaba `date` con una fecha calculada por él. Medido con Nova 2 Lite y los datos del demo: 15 de 39 fechas correctas.
- **Decisión:** dos campos de texto, `day` y `payment_due`, con el día como se dijo (`friday`, `in_2_days`, `friday_next_week`, `december_23`), y `resolveDay` hace la cuenta. Sustituyen a `date`, `in_days`, `weekday` y `payment_due_*`. Si el modelo aun así escribe una fecha con números, solo se usan el mes y el día: el año lo pone el código.
- **Resultado:** 203 de 210 (35 frases y circulares, en/es, 3 corridas cada una, dos veces). **Falla conocida:** "el martes de la próxima semana … a más tardar este viernes" sale con otro día; las otras formas de decir "la próxima semana" sí salen.
- **Si el código no entiende el día:** no se guarda con la fecha de hoy ni se descarta en silencio. La respuesta cuenta como inválida: un reintento y, si vuelve a fallar, el texto original queda en `parking_lot`.
- **También:** `hint_id` va siempre con su `question`. El modelo elegía pista, pero sin pregunta, y kooki la descartaba.
- **Aprendizaje:** el demo guionizado no prueba el prompt. Todo cambio de prompt se mide con el modelo real antes de fusionar.

## 2026-12-14 · El push sale por EventBridge, no por GitHub Actions
- **Problema:** las 5 corridas automáticas de `keepalive.yml` (10 al 14 dic) empezaron entre las 23:04 y la 1:09 de Ciudad de México, no a las 8:17. Para el keep-alive y la purga da igual; una tarjeta de la mañana no puede llegar de noche.
- **Decisión (Jaime):** una regla de EventBridge en la misma cuenta llama a `/api/push/daily`. `scripts/schedule-push.sh` la crea y la quita; Jaime lo corre y escribe el token, que no pasa por argumentos, archivos ni salida.
- **Protección en la app:** solo manda de 7:00 a 11:00 de Ciudad de México y una vez al día (`daily_usage`, scope `push`). Así, un reintento o una corrida tardía no molesta a nadie.
- **Riesgo aceptado:** si el envío se corta a la mitad, ese día algunos no reciben la tarjeta. Es mejor que recibirla dos veces.
- **Descartado:** Lambda con EventBridge Scheduler (más piezas para una sola llamada) y un servicio de cron externo (otro tercero con el token).

## 2026-12-14 · Idioma a la vista, dictado y alta del push
- **Problema:** Jaime usó kooki en Android y en PC y todo le salió en inglés, sin forma de cambiarlo: el idioma salía del navegador o de la URL. El dictado escucha en el idioma de la pantalla, así que su español se transcribió como si fuera inglés.
- **Decisión:** el otro idioma está en el pie de todas las páginas, con su nombre en su propio idioma. Lo último que se usó en ese navegador manda sobre el idioma del navegador, también en `/`. El dictado dice en qué idioma escucha. **Descartado:** un selector aparte para el dictado (otra decisión para la persona) y detectar el idioma de la voz (la Web Speech API no lo hace).
- **Lo escrito no se pierde:** cambiar de idioma abre la página de nuevo, así que el texto de la caja y las respuestas del onboarding pasan a la otra en memoria (`carried.ts`), sin guardarse. El consentimiento no pasa: se da otra vez, para el texto que se leyó. Una foto sin enviar sí se pierde.
- **Push:** al abrir Ajustes, el navegador pregunta si el servidor tiene ese dispositivo en esa cuenta (`PATCH /api/push/subscribe`) y guarda el idioma en uso. Si no lo tiene, la pantalla dice "Apagada" y por qué; sin conexión vale lo que sabe el navegador. **Descartado:** volver a registrarlo en silencio, porque en un navegador con dos cuentas pasaba el aviso de una a otra sin un toque (hallazgo de `seguridad`).
- **Primer intento de activar:** a Jaime le falló una vez y no quedó rastro en los logs. Ahora reintenta una vez desde cero; si vuelve a fallar, el navegador manda solo el paso y el tipo de error, de una lista fija. **Causa sin confirmar.**

## 2026-12-14 · El modelo dice cómo lo dijo la persona y el código decide qué quedó hecho
- **Problema:** con el modelo real, "mándale la cotización" quedaba como enviada, "ya pagué la luz" marcaba pagado el festival, aparecían euros que nadie escribió y una llamada con hora se guardaba como seguimiento, sin aviso de choque. Al medir salieron dos más: una captura con varias cosas perdía alguna, y "le mandé la propuesta a Carlos" cerraba otro seguimiento.
- **Decisión:** el modelo enumera lo que oyó, copia las palabras y elige `said_as` de una lista corta; el código saca de ahí el estado. **Descartado:** un sí o no ("¿ya pasó?"), porque "sigo esperando" no es ninguno de los dos, y solo más reglas en el prompt, porque no bastaron.
- **Un seguimiento solo cambia si la persona lo nombra.** Si hay duda se crea otro: un duplicado se borra con un toque, uno cerrado por error se pierde de vista.
- **"El 30":** el modelo a veces lo cambia por un día de la semana que nadie dijo. Si las palabras traen ese número y ningún otro día, manda el número.
- **Nunca decir "anotado" sin nada guardado:** si todo se descarta, la captura se estaciona.
- **Costo de medir:** las mediciones de esta tarde fueron 4,286 llamadas, cerca de USD 9.85, contra 1 aprobado. **Regla:** antes de cada corrida, llamadas × USD 0.0023, sumado a lo ya gastado ese día; si pasa de lo aprobado, se pregunta.
- **Medición final (304 llamadas, USD 0.77 aprobados y sin rebasar):** encargos 39 de 42, choque 17 de 18, y 129 de 129 en lo demás. Fechas: 66 de 70; después de corregir "el 19" y "en una semana", 22 de 24 en las frases afectadas. **Fallas conocidas:** "lava la ropa" queda como hecha, y con una idea suelta el modelo pregunta si ya comiste.

## 2026-12-14 · Instalar kooki se ofrece, no se adivina
- **Problema:** kooki ya era instalable, pero nada se lo decía a la persona.
- **Decisión:** se guarda la oferta del navegador (`beforeinstallprompt`) y se abre con un toque. iPhone no da ese botón, así que ahí van los pasos. "Ahora no" vale 14 días, como el push; Ajustes siempre lo tiene.
- **No sale en la demo:** la app instalada abre `/app`, que pide una cuenta. Quien venga de la demo terminaría en el inicio de sesión.
- **Límite:** en Android, una pestaña del navegador no sabe si kooki ya está instalado. Por eso, sin oferta del navegador, solo Ajustes explica dónde buscarla.

## 2026-12-15 · Una captura nunca se pierde por su forma ni por memoria llena
- **Problema (Jaime, en producción):** una idea larga en varios renglones respondió "No pude conectar ahora". Ningún campo de texto acepta saltos de línea, así que fallaron la idea del modelo y también el respaldo de guardarla en ideas estacionadas, que además cortaba a 280 caracteres.
- **Decisión:** los saltos de línea se vuelven espacios antes de validar, y el respaldo guarda el texto completo en varias ideas, cortado entre oraciones.
- **Mismo riesgo, otra causa:** cada documento cabe en 4 KB (unas 10 ideas largas) y nada lo vigilaba. Antes de escribir, si no cabe, lo más viejo pasa a Archivado (primero lo cerrado o pasado), con el aviso de siempre en la respuesta. **Descartado:** subir el tope, porque el turno manda toda la memoria al modelo (≤ 15 KB) y crecería el costo por turno.
- **Límites de lo que se archiva solo:** máximo 8 por turno, solo ideas, seguimientos (primero los cerrados) y eventos ya pasados; un evento por venir nunca. **Riesgo aceptado:** si aun así no cabe (texto con muchos emoji o acentos y la memoria llena de lo que no se archiva), la captura se queda en la caja. El comentario del trigger de `archive_docs` ("a turn archives at most 2") ya no es exacto; la migración no se edita.
- **Bajas de `seguridad` aceptadas:** si otro dispositivo cambia el documento a la vez, puede archivarse algo sin que entre lo nuevo (se recupera desde Archivado); `storedBytes` no cuenta números con decimales como Postgres, y hoy ningún documento los tiene.

## 2026-12-15 · Revisar ideas sin salir de kooki
- **Problema (Jaime, en producción):** después de guardar varias ideas, "Hazlo más pequeño" dio "1. Abre la app de notas, 2. Busca las ideas guardadas, 3. Revisa cada idea". Lo mandaba a otra app que no existe, y no le ayudaba a decidir con cuál empezar.
- **Decisión:** el prompt de pasos dice que la memoria de la persona está en kooki y que nunca la mande a otra app. Y revisar ideas es un recorrido propio, sin modelo: una idea a la vez en la misma tarjeta, "Idea 1 de 5", con **Empezar con esta** (termina el recorrido y queda como siguiente acción, con su "Hazlo más pequeño"), **Después** (vuelve el sábado) y **Ya no** (a Archivado, se recupera).
- **Reglas:** máximo 5 por ronda; primero las que ya tocaba revisar (las más viejas), después las más nuevas, para que justo después de una captura salga lo que se acaba de guardar. Empezar con una también la manda al sábado, para que la pista no la vuelva a sacar mañana. El servidor calcula el sábado con la zona horaria del perfil; el navegador solo manda la acción.
- **Descartado:** un paso nuevo del modelo para elegir la idea (gasta Bedrock y decide por la persona) y llevar la revisión a Mi memoria (cambia de pantalla, que era la queja).
- **Medición con el modelo (15 dic, 20 llamadas por versión, ~USD 0.013 cada una):** con `2026-12-15.1`, 0 de 20 mandan a una app de notas. Pero 2 de 20 tratan una idea como app ya hecha ("Open the carpool app") y 10 de 20 empiezan navegando dentro de kooki ("Abre la lista de ideas", "Open kooki app"). Con `2026-12-15.2` (ningún paso abre kooki, una lista o una sección; una idea se empieza): la idea sale bien en 2 de 2 ("Sketch the app idea on paper") y el súper en 1 de 2. Pero "Abre la lista de ideas" (6 de 6) y "Open the follow-ups section" (2 de 2) siguen. **Riesgo aceptado:** ese primer paso estorba, pero no saca a la persona de kooki. Para las ideas, el botón "Revisar mis ideas" ya está en la misma tarjeta. No se filtra en código, porque quitar un paso rompería "3 pasos".

## 2026-12-15 · Imagen: calma con un solo acento
- **Contexto:** un experto en TDAH y diseño revisó kooki. Hasta hoy era blanco y negro con Arial: tranquila, pero sin identidad.
- **Decisión (prioridad 1, aprobada por Jaime):**
  - Un acento verde salvia, nunca rojo: `#1E6B52` en claro y `#6EC4A7` en oscuro.
  - En oscuro, el texto sobre el botón es casi negro: con blanco quedaba en 2.1:1 y no pasaba AA.
  - La siguiente acción va en su propia caja verde suave, a 24 px; lo que kooki entendió, pequeño y en gris.
  - Tipografía Atkinson Hyperlegible (OFL), servida desde la app.
  - La portada muestra la Now Card real del demo.
- **Contraste:** todos los pares de texto pasan AA en claro y oscuro (6.3 a 16:1). Los bordes verdes solo enmarcan cajas; ningún control depende de ellos.
- **Pendiente (prioridades 2 y 3, antes del 10 ene):**
  - Ordenar la pantalla principal.
  - "Revisar ideas" sin el "Idea 1 de 5" (Jaime lo había aprobado: se pregunta aparte).
  - Que el modo niebla encoja la pantalla.
  - Ícono y textos.
  - Las capturas del README siguen con el diseño anterior.
- **Prioridad 2 (decisiones de Jaime, 15 dic):** en "Revisar ideas", puntos sin número (el lector de pantalla sí dice "2 de 5"). En modo niebla quedan la caja, su respuesta, el interruptor y lo mínimo de hoy: olvidar la salida de la escuela cuesta más que verla. "Hoy" queda abierto y compacto. Debajo de la caja sale una sola tarjeta a la vez, en este orden: reinicio, "Algo que noté" e instalar. El modo niebla oculta además la revisión de ideas, los semanales por confirmar, la oferta del push y la pregunta de la escuela.
- **Prioridad 3 (15 dic):**
  - Ícono: la misma "k" con su punto, sobre verde salvia (decisión de Jaime). Trazos redondeados, la pierna curva y el punto en menta. Todo cabe en el círculo seguro de los íconos con máscara.
  - Textos: "pendientes" y "revisar" cambian donde sonaban a deuda. Las confirmaciones de seguridad (borrar cuenta) se quedan como están.
  - Los íconos y las imágenes de la portada conservan su nombre, así que la caché del service worker sube de versión (`kooki-v2`) para que los teléfonos que ya instalaron kooki tomen los nuevos.

## 2026-12-15 · Editar en Mi memoria: el campo dice cuánto cabe
- **Contexto:** Jaime editó en Android una idea de 280 letras. El campo, de una sola línea, ya estaba lleno: el teclado no metía el espacio y parecía que el cursor saltaba.
- **Decisión (aprobada por Jaime):**
  - Los campos de 80 letras o más (idea, tema, título) se editan en un cuadro que crece de 2 a 8 líneas.
  - La memoria guarda una línea: un salto pegado se vuelve espacio y Enter guarda, como en un campo normal.
  - Cada campo para en el tope que acepta su esquema (`EDIT_MAX` en `lib/memory/docs.ts`, con una prueba que lo compara). Al llegar, una nota tranquila debajo: *"Aquí caben hasta 280 caracteres. Si borras algo, puedes agregar más."* Sin contador ni rojo.
- **Descartado:** subir el tope de las ideas. 280 mantiene los documentos chicos (≤ 15 KB por turno).
- **Dictado con palabras en inglés** ("Gemini" salió "jimmny"): el reconocedor del navegador usa un solo idioma por sesión. Por ahora se corrige en la caja antes de enviar o en Mi memoria. Lo de darle al reconocedor una lista de palabras queda para investigar, no antes del 10 ene.

## 2026-12-19 · Lo que se compra va al súper, y un quehacer nunca se pierde por no traer nombre
- **Contexto:** "se acabó el jabón de trastes" contestó el guion en el demo de producción (`nothing_filed`). Con 64 respuestas reales de Nova 2 Lite y el código de ese día, solo 22 quedaban bien: los productos que no son comida se guardaban como quehacer, los quehaceres sin nombre se descartaban ("ya pagué la luz") y "ya compré jabón" marcaba "Ropa de color" como lavada.
- **Decisión:** el prompt `2026-12-19.1` dice que todo lo que se compra para la casa va al súper y que todo alta lleva nombre. El código cubre lo que el modelo deja: un quehacer sin nombre toma las palabras de la persona; lo que falta o se pide queda en la lista aunque no venga marcado; lo que empieza con "ya compré" se anota como compra.
- **Un quehacer solo cambia si la persona lo nombra,** como los seguimientos (14 dic). Con "ya lo hice" se acepta el que eligió el modelo. Basta con que coincidan 3 letras al inicio de una palabra ("lavé los platos" es "Lavar trastes"). Si nada coincide (otro idioma, un sinónimo completo) se crea otro: un duplicado se borra con un toque.
- **Medición:** 128 llamadas, USD 0.29 con la regla de 0.0023 (aprobados 0.30). Con el prompt y el código nuevos, 52 de 52 en 20 frases de súper y quehaceres (es y en) y 12 de 12 de otros temas. Las reglas de código se ajustaron con esas mismas respuestas, así que el dato es optimista.
- **Logs:** `turn.nothing_filed` y `demo.nothing_filed` anotan documento y operación de las listas conocidas, nunca lo que escribió la persona.
- **Descartado:** tratar un "actualizar" con id que no existe como "agregar" en todos los documentos. La medición no lo pidió fuera de las compras.

## 2026-12-22 · El adaptador de Next.js queda fijo en 1.1.0
- **Contexto:** el build corre `npx @aws-amplifygen3/adapter-nextjs` sin versión, así que toma la última. La 1.1.1 salió el 21 dic y junta los archivos prerenderizados en una sola ruta de 3,962 caracteres. El deploy a producción del 22 dic (`hrdhmpizt1`) falló con `OUTPUT_DIRECTORY_NOT_FOUND`: "Routing rules contain 1 rule(s) the edge would not serve: routingRules.routes[74].path". Producción siguió sirviendo `8trt9nwxan`.
- **Decisión:** `npx @aws-amplifygen3/adapter-nextjs@1.1.0` en `amplify.jsonc`. Con el mismo build local, la 1.1.0 da 128 rutas y la más larga mide 96 caracteres.
- **Para subir de versión:** probar la nueva primero con un deploy a preview.
