# CHANGELOG — kooki
> Formato Keep a Changelog. Lo actualiza `/cierre`.

## [Unreleased]
### Added
- Cambio de idioma en el pie de todas las páginas; kooki recuerda el último que se usó. El dictado dice en qué idioma escucha.
- `POST /api/push/problem`: por qué un dispositivo no pudo activar la tarjeta del día, solo paso y tipo de error.
- H5b: `scripts/usage-report.sh`: uso, turnos por día y costo, solo en totales.
- H5a: README completo en inglés con sección corta en español, capturas del demo en `docs/assets/` y diagrama.
- Kit del arquitecto: CLAUDE.md, docs, agentes, skills, hooks, CI y keep-alive.
- App Next.js 16.5 en Amplify Gen 3 (preview) con home estática y link "Source code" en el pie.
- `GET /api/health`: `select 1` a Postgres por `@aws-amplifygen3/db-js` (200/503).
- `amplify.jsonc` fullstack (1 BCU), `lib/log.ts`, vitest y knip.
- H1a: registro protegido (`POST /api/auth/sign-up` con Turnstile y tope por IP; registro del backend cerrado), inicio y cierre de sesión.
- H1a: migraciones `memory_docs` (RLS) y `signup_attempts`; suite de RLS (`npm run test:rls`) y e2e con Playwright (`npm run test:e2e`, flujo A2b de Lucía).
- H1a: i18n en/es static-first con next-intl (`app/[locale]`), headers de seguridad básicos.
- H1b: onboarding de 6 tarjetas (`/app/onboarding`); B2 (18+) y B6 (consentimiento) obligatorias; `/app` saluda por nombre y reintenta si falla la red.
- H1b: `POST /api/onboarding` (JSON same-origin, ≤ 2 KB, zod estricto); escribe `profile_rules` como el usuario con versión (`lib/memory/write.ts`).
- H1b: tabla `consents` (solo lectura para el dueño; la escribe el servidor con `now()`); se vuelve a pedir si cambia `PRIVACY_VERSION`.
- H1b: `lib/auth/server.ts` (`createServerAuth` + Data API con el JWT del usuario, sin `service_role`).
- H1b: aviso `/privacy` en/es (`2026-12-v1`, borrador en revisión legal, contacto hola@axxis4.dev) y link en el pie.
- H1b: pruebas de schema, escritura y ruta; RLS de `consents`; e2e A2b + B de Lucía.
- H1c: Mi memoria (`/app/memory`): ver cada doc, corregir textos, borrar con segundo toque, ver JSON y exportar (`GET /api/export`, docs + consentimiento).
- H1c: Ajustes (`/app/settings`): cambiar las respuestas del onboarding y borrar la cuenta escribiendo BORRAR/DELETE (`DELETE /api/account`, cascada).
- H1c: `PATCH|DELETE /api/memory/:doc/:id` y `PATCH /api/memory/profile_rules`; esquemas zod estrictos de los 9 docs (`DOC_SCHEMAS`) y campos editables (`EDITABLE`).
- H1c: `lib/http/json-request.ts` (same-origin JSON, tope en bytes, sesión, respuesta de escritura); e2e F de Lucía; prueba RLS del camino de escritura.
- H1d: demo de Alex en `/demo` sin backend (IndexedDB, seed es/en con fechas relativas, re-siembra diaria, "Empezar de nuevo"); "Probar la demo" en la landing; e2e A2a con el backend cortado.
- H1e: panel `/admin` (solo conteos por `admin_metrics()`, buscar por correo, bloquear, desbloquear y borrar con auditoría previa en `admin_audit`); migraciones `app_admins` y `admin_audit`; RLS, unitarias y e2e H.
- H2b·1: borrado blando: lo que archiva el asistente pasa a `archive_docs` (un item por fila, tope de 500 por cuenta) y se recupera o se borra para siempre desde Mi memoria → Archivado (`POST /api/memory/archive/:id/restore`, `DELETE /api/memory/archive/:id`); el export lo incluye.
- H2b·2: captura con foto (recodificada en el teléfono, sin EXIF/GPS) que va a Bedrock en el mismo `POST /api/turn`; la foto de una comida se guarda 30 días en S3 privado (tabla `photos`, tope de 20 al día) y se ve con "Ver foto" (`GET /api/photos/:id`, URL firmada de 5 min).
- Integración S3 `kooki-photos` (bucket privado en us-east-2, lifecycle de 30 días) conectada a preview y production.
- H2b·3: circulares por foto: evento escolar con qué llevar y pago (fecha límite relativa resuelta por código); la foto se guarda 30 días con su evento ("Ver foto"); pistas `payment_due` y `school_prep` con su "¿Por qué?"; la Now Card confirma lo anotado y para cuándo (`deadlines`) (PR #16).
- H2c·1: tope global de turnos de cuentas (`GLOBAL_DAILY_TURN_CAP` = 400, tabla `daily_usage`); `POST /api/demo/session` (cookie firmada, 24 h, tope por IP en `demo_sessions`) y `POST /api/demo/turn` (docs del navegador revalidados, mismas reglas en memoria, sin escribir en la base; `mode: "scripted"` ante cualquier falla).
- H2c·2: captura en el demo con Now Card, "¿Por qué?" y Archivado en IndexedDB; botones de circular (es/en) y plato de ejemplo; respuestas guionizadas (`public/demo/scripted.json`) aplicadas en el navegador con las mismas reglas cuando la IA o el backend no responden; e2e I4 (PR #18).
- H2c·3: `/admin` muestra las fotos guardadas y "Hoy (UTC)": turnos de IA de cuentas y del demo contra su tope, y sesiones del demo abiertas (`admin_metrics()` ampliada) (PR #19).
- H3a: los horarios semanales que propone la IA esperan un toque (Now Card "Confirmar"/"Quitar", o Mi memoria); `POST /api/memory/recurring/:id`.
- H3a: choques de agenda a 7 días (`lib/clashes.ts`, bloques estimados por tipo y traslado); pista `schedule_clash` con los dos bloques en "¿Por qué?" y aviso en la Now Card cuando el turno crea uno.
- H3a: "sal a las 13:40" en la Now Card (`agenda.leave`); `/api/turn` devuelve `agenda` (`agendaFor`), que el demo calcula en el navegador.
- H3a: demo con clase semanal (I2) y llamada que choca con la salida (I6); e2e `lucia-family.spec.ts` (I2, I3, I6).
- H3b: tabla `interaction_events` (solo tipo y hora; RLS de lectura propia, inserta solo el servidor) y `lib/events.ts` (una sentencia: consentimiento, tope de 300 al día, `app_open` 1 por hora, purga a 30 días).
- H3b: `/api/turn` registra `capture`, `hint_shown`, `hint_accepted` y `meal_logged`; `POST /api/events` recibe `app_open`, `hint_accepted` y `hint_dismissed`; el export incluye los eventos.
- H3b: "Ahora no" en la pregunta de la Now Card; capturar con la pregunta en pantalla cuenta como aceptada.
- H3b: tarjeta "Hoy" (I3, `lib/today.ts`) debajo de la caja de captura, en cuenta y demo, sin llamar al modelo.
- H3b: Mi memoria muestra la última vez y el ciclo de cada quehacer (I7); respuesta guionizada del demo para "lavé la ropa".
- H3c: "Hazlo más pequeño" (D3) bajo la acción de la Now Card: `POST /api/breakdown` (herramienta forzada `break_down`, 3 pasos topados a 5 min y recortados al tiempo libre con `fitSteps`; gasta un turno) y `POST /api/demo/breakdown` con pasos guionizados de respaldo (`public/demo/breakdown.json`). Cada paso con "Hecho"; eventos `breakdown_requested` y `breakdown_first_step_only` (lo manda la siguiente captura).
- H3c: modo niebla (I8): interruptor en la pantalla principal (cuenta y demo) que guarda `low_energy`; tarjeta "Hoy, lo mínimo:", solo la pista `meal_gap`, regla del prompt `2026-12-13.1` (1 tarea de cuidado ≤ 5 min) y ningún evento registrado mientras está activo.
- H3c: reinicio sin culpa (D6): tras 3 días sin cambios, `POST /api/restart` archiva (con copia) los seguimientos vencidos hace más de 3 días y la cuenta pregunta "¿Arrancamos hoy con una sola cosa?" una vez por ausencia; primer e2e de Mariana.
- H3d: "Lo que aprendí de ti" (`lib/learning.ts`): `push_hour`, `hint_weights`, `step_minutes`, `meal_times` y `followup_hours` con conteos y medianas; mínimo 5 eventos en 7 días; se recalcula con el `app_open`, una vez al día.
- H3d: tarjeta "Algo que noté" bajo la caja (una propuesta, Sí / Ahora no / ¿Por qué?; no sale en niebla ni tras una captura) y sección en Mi memoria con Olvidar y Reiniciar (`POST /api/learned/:id`).
- H3d: purga diaria `POST /api/cron/daily` con `CRON_TOKEN` (eventos, topes y fotos > 30 días de todas las cuentas; sesiones demo y registros > 24 h), llamada por `keepalive.yml`.
- H3e+f: PWA instalable (`app/manifest.ts`, íconos, `public/sw.js` con caché sin conexión) con entradas `/start` (atajo de captura) y `/share` (Web Share Target, I5: el texto compartido llega a la caja con `source: shared`).
- H3e+f: push diario opt-in: tabla `push_subscriptions` (RLS sin grants), `POST/DELETE /api/push/subscribe`, `POST /api/push/daily` con `CRON_TOKEN` y paso nuevo en `keepalive.yml`; oferta E3 tras responder una pregunta y sección en Ajustes; evento `push_opened`.
- H3e+f: pase de móvil: la caja de captura queda en la primera pantalla del iPhone SE en `/app` y en el demo (los botones del demo pasan debajo de la caja).
- H4: dictado en la caja de captura (cuenta y demo) con la Web Speech API, en el dispositivo cuando el navegador lo ofrece; `source: voice`.
- H4: capturas sin conexión: el texto espera en el teléfono por cuenta (`outbox.ts`) y sale solo al volver la red o la sesión, con `captured_at`; kooki abierto sin conexión conserva la caja; cerrar sesión avisa antes de borrar lo que espera.
- H4: tras la primera captura, kooki pide una vez los horarios de la escuela (I1) a quien eligió "Hijos y escuela".
- H4: interruptor de calorías aproximadas en Ajustes (apagado por defecto) y "Unas 640 kcal (estimación)" en Mi memoria.
- H4: Content-Security-Policy en todas las respuestas (`lib/csp.ts`).
- H4: `admin_audit.outcome` (migración `admin_audit_outcome`): cada acción de admin queda con su resultado.
- H4: e2e de Diego (Android), del juez con backend y modelo caídos, de I1 y de calorías; `.gitleaks.toml` excluye carpetas generadas.

### Changed
- El push diario lo dispara EventBridge a las 8:17 de Ciudad de México (`scripts/schedule-push.sh`), no GitHub Actions. Sale solo por la mañana y una vez al día.
- Aviso de privacidad `2026-12-v3`: dictado, notificaciones, Turnstile y capturas que esperan en el teléfono. Las cuentas existentes vuelven a ver B6.
- H4: `/api/breakdown` lee solo el perfil, la agenda y lo aprendido. Prompt `2026-12-13.2`.
- Tarjeta de consentimiento: menciona la agenda y que las fotos de comidas y circulares se borran a los 30 días. Prompt `2026-12-09.4`.
- Aviso de privacidad `2026-12-v2` (fotos de comidas o circulares; retención "Fotos: 30 días"): las cuentas existentes vuelven a ver B6.
- Borrar la cuenta (propia o desde admin) borra antes sus fotos de S3; `scripts/set-photo-retention.sh` cubre todo el bucket.
- Revisión del producto: Mi memoria, ¿Por qué?, nutrición sin calorías por defecto, desglose con contexto, push diario (extra) y nuevo pitch.
- Cuentas y admin, onboarding de 6 tarjetas, aprendizaje adaptativo ("Lo que aprendí de ti") y `docs/USER-FLOWS.md`.
- Persona prioritaria Lucía y flujo F5: casa, hijos y escuela.
- Licencia cambiada de MIT a AGPL-3.0-only.
- ARCHITECTURE: ids de usuario `text`, bloqueo con `banUser` (sin `account_flags`), `user_quota` pasa a H2.
- Esquema `profile_rules`: `focus` con las 6 opciones de B3; los consentimientos salen del documento y van a `consents`.
- `writeDoc` acepta cualquier doc y reporta `missing`/`invalid`; `/api/onboarding` usa los helpers compartidos.
- Landing: "Probar la demo" es el botón principal; "Iniciar sesión" pasa a enlace.
- Playwright corre con 2 workers (el auth local responde 502 con más inicios de sesión en paralelo).
- `Capture` recibe su forma de enviar (`send`); las funciones puras del turno pasan a `lib/turn-result.ts`.
- Los 5 topes diarios viven en la tabla `app_settings` (migración `create_app_settings`, RLS sin grants); `lib/quota.ts` los lee en la misma sentencia, así que un cambio aplica sin deploy.
- H3a: si la IA cambia el día, la hora o el traslado de un horario confirmado, vuelve a `proposed` hasta el toque de la persona.
- H3a: `lib/schedule.ts` expande la agenda de cualquier fecha (`eventsOn`); prompt `2026-12-10.1`.
- H3b: "Ver foto" solo aparece mientras la foto existe (`PHOTO_KEEP_DAYS` en `lib/photos/retention.ts`) y `/api/photos/:id` rechaza las de más de 30 días.
- H3b: `parseDocs` (`lib/memory/schema.ts`) valida la memoria para `/api/turn` y la tarjeta "Hoy"; las suites RLS corren en serie con `hookTimeout` de 30 s.
- H3d: las pistas de hora fija van primero y las demás siguen `hint_weights`; pasos de 3 min con `step_minutes` aceptado; `meal_gap` una hora después de la comida habitual; espera de seguimientos por contacto; `followups.done_at`.
- H3d: el demo calcula `learned` en el navegador desde 14 días de eventos del seed (ya no trae un `learned` fijo); esquema de `learned` tipado por clave; `HINT_TYPES` pasa a `lib/hint-types.ts`.
- H3d: `learned` no cuenta como uso para el reinicio sin culpa.

### Removed
- Variables de entorno de topes (`USER_DAILY_TURN_CAP`, `USER_DAILY_PHOTO_CAP`, `GLOBAL_DAILY_TURN_CAP`, `DEMO_SESSION_TURN_CAP`, `DEMO_DAILY_TURN_CAP`) y `intEnv` (ver REMOVED.md).
- H3d: paso "Send daily push" de `keepalive.yml` (llamaba a una ruta que aún no existía; volvió con H3e+f).
- Variable `NEXT_PUBLIC_APP_URL`, que ningún código usaba (ver REMOVED.md).

### Fixed
- El asistente distingue un encargo de algo ya hecho: "mándale la cotización" queda por mandar y "ya pagué la luz" no marca el pago del festival. Ver DECISIONS, 14 dic.
- Una junta o llamada con día y hora va al calendario y avisa del choque, aunque el modelo la mande como seguimiento.
- "Le mandé la propuesta a Carlos" ya no cierra otro seguimiento.
- Las capturas con varias cosas ya no pierden una; si nada se pudo guardar, el texto queda en ideas estacionadas.
- kooki no agrega una moneda que la persona no escribió.
- El dictado en español salía sin sentido con la app en inglés: no había cómo cambiar el idioma.
- Activar la tarjeta del día reintenta una vez si falla. Ajustes dice si el servidor ya no tiene el dispositivo.
- Fechas de eventos y pagos: el modelo nombra el día (`day`, `payment_due`) y `resolveDay` pone la fecha. Antes calculaba la fecha él mismo y fallaba en más de la mitad de los casos.
- La pregunta proactiva vuelve a aparecer: `hint_id` va siempre con su `question`. kooki ya no debería decir que mandó o compró algo.
- H5b: el consentimiento se registra solo para la versión del aviso que la persona vio (409 `notice_changed` si ya cambió).
- H5b: el agente `ship-gate` buscaba un `seed.json` que no existe.
- H5a: al cambiar el aviso de privacidad, quien ya tiene su perfil ve solo la tarjeta de consentimiento (`PATCH /api/onboarding`) y conserva nombre, foco, hora y agobio. Antes repetía las 6 tarjetas en blanco y lo que saltaba se borraba.
- El aviso, la spec y la arquitectura decían que la voz nunca sale del dispositivo: depende del navegador, y ahora lo dicen.
- Sin conexión, abrir kooki con la sesión iniciada mandaba al login; ahora deja la caja de captura.
- USER-FLOWS describía textos que la app no tiene (I4, I9, "cambiar tono", "No te entendí").
- Tope de registros por IP: usa la dirección del visitante (entrada `len − 4` de X-Forwarded-For) y no la salida de Amplify que todos comparten.
- Prueba RLS de `app_settings`: 15 s de margen para sus dos `docker exec`.
