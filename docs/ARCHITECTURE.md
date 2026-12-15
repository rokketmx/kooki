# kooki — Arquitectura

> Plataforma: AWS Amplify Gen 3, plan Basic, región `us-east-2` (ver DECISIONS: la SCP de la organización bloquea Gen 3 en us-east-1).
> Los comandos `aws amplifygen3 …` de aquí salen de la documentación de AWS (dic 2026). Antes de usarlos, confírmalos con el skill `aws-amplify`.

## 1. Vista general

```
Navegador (PWA, Next.js)
  ├─ Captura: texto · voz (Web Speech API del navegador: a kooki solo llega el texto) · foto (canvas → JPEG 800 px, q 0.75, sin EXIF)
  ├─ Modo demo: seed + estado en IndexedDB (no toca la base de datos)
  └─ /api/* (Route Handlers, único código de servidor)
        ├─ Better Auth (sesión) ──► Data API / Postgres con RLS (memory_docs, archive_docs, …)
        ├─ Integración Bedrock ──► Amazon Nova 2 Lite (Converse, herramienta forzada)
        └─ Integración S3 ──► bucket privado kooki-photos (lifecycle 30 días)
GitHub Actions: ci.yml (verificación + gitleaks) · keepalive.yml (diario → /api/health y, con `CRON_TOKEN`, /api/cron/daily)
EventBridge: regla diaria (8:17 de Ciudad de México) → /api/push/daily
Service Worker (`public/sw.js`): caché de páginas (red primero) y de `/_next/static`, nunca `/api` ni otro origen; recibe el Web Push. Manifest (`app/manifest.ts`): entradas `/start` (atajo `?capture=1`) y `/share` (share target GET)
```

## 2. Configuración de Amplify (`amplify.jsonc`)

- Un solo archivo por app: `name`, `env` (`production` y `preview`; Basic permite solo 2), `deploy` (`install`, `build`, `output_directory`) y `backend` (`auth`, `database`).
- `backend.database.maxBackendCapacityUnits: 1` (máximo en Basic).
- Auth: email y contraseña. Social solo si sobra tiempo.
- Integraciones (las crea Jaime una vez; se aplican en el siguiente deploy):
  ```bash
  aws amplifygen3 integration connect bedrock --name kooki-ai --env preview --env production
  aws amplifygen3 integration connect s3 --name kooki-photos --env preview --env production
  aws amplifygen3 var download .env.local --env preview   # Jaime lo corre; Claude no lo lee
  ```
  Bedrock inyecta `BEDROCK_MODEL_ID` y `BEDROCK_REGION`; S3 inyecta `BUCKET_NAME` y `BUCKET_REGION` (la integración registra un bucket que ya existe: se crea antes, ver §7).

## 3. Base de datos (migraciones en `migrations/`, SQL plano, solo hacia adelante)

```sql
-- memory_docs: un documento JSON por usuario y tipo (migración 20261209012149_create_memory_docs.sql).
-- El id de usuario del backend es text (no uuid). La fila se borra en cascada con el usuario.
create table public.memory_docs (
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  doc        text not null check (doc in ('profile_rules','groceries','household','family','followups','nutrition_log','calendar_context','parking_lot','learned')),
  content    jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 4096),
  version    integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, doc)
);
-- RLS con una política por operación `to authenticated` y `(select auth.uid())`; grants solo a authenticated.

-- consents (20261209145958_create_consents.sql): user_id (pk, cascade), adult_confirmed_at, sensitive_consent_at,
--   privacy_version. B2 y B6 del onboarding como evidencia (LFPDPPP). El usuario solo puede leer su fila (select own);
--   no hay grant de escritura para nadie de la Data API: la escriben POST y PATCH /api/onboarding con db-js (dueño) y now().
--   Si privacy_version no es la vigente (lib/memory/profile.ts), la app pide solo B6 a quien ya tiene perfil, con PATCH.
-- signup_attempts: ip_hmac (HMAC de la IP con RATE_LIMIT_SECRET, nunca la IP), ventana de 1 h y conteo.
--   RLS sin políticas ni grants: solo el servidor (db-js) la usa. Lo de más de 24 h se borra al escribir.
-- archive_docs (20261209194951): borrado blando, una fila por item: id, user_id (cascade), doc (sin profile_rules ni learned),
--   place (la lista de origen, o el día de una comida), item (objeto con id, ≤ 4 KB), reason ∈ assistant | age, archived_at.
--   RLS select/insert/delete own; sin update (se recupera o se borra). Tope de 500 filas por cuenta (trigger, 23514). Fuera del prompt. `age` llega con el archivado de 30 días (H3).
-- photos (20261209202641): id uuid (= llave photos/<id>.jpg), user_id (cascade), created_at. RLS: solo select own; sin
--   grants de escritura: la escribe el servidor (db-js, `lib/photos/store.ts`) tras guardar el objeto y purga las de más de 30 días.
-- app_settings (20261209231824): key → value (entero 1–100 000), updated_at. Los 5 topes diarios: user_daily_turn_cap (60),
--   user_daily_photo_cap (20), global_daily_turn_cap (400), demo_session_turn_cap (20) y demo_daily_turn_cap (500). RLS sin
--   grants ni políticas: los lee `lib/quota.ts` (db-js, en la misma sentencia que toma el turno) y `admin_metrics()`. Se cambian
--   con SQL desde la terminal de Jaime hasta que exista `/admin/settings`; aplican al siguiente turno, sin deploy.
-- daily_usage (20261209222537): day (UTC), scope ∈ turn | demo, count; pk (day, scope). Topes globales del día:
--   global_daily_turn_cap (cuentas) y demo_daily_turn_cap (demo). RLS sin grants ni políticas: solo el servidor (`lib/quota.ts`).
-- demo_sessions (20261209222537): id uuid (el de la cookie), ip_hmac (HMAC de la IP, nunca la IP), created_at, turns.
--   Vive 24 h (se borran al crear otra). RLS sin grants ni políticas: solo el servidor (`lib/demo/session.ts`, `lib/quota.ts`).
-- interaction_events (20261210190427): id, user_id (cascade), type, hint_type?, at (timestamptz). SOLO metadatos, nunca contenido.
--   type ∈ app_open | capture | hint_shown | hint_accepted | hint_dismissed | breakdown_requested |
--          breakdown_first_step_only | meal_logged | followup_replied | push_opened | learned_accepted | learned_rejected
--   hint_type (palabra de `lib/proactive.ts`) solo y siempre en los hint_*. Cada quien lee sus filas (el export las lleva); nadie
--   inserta, edita ni borra por la Data API: solo el servidor (`lib/events.ts`, db-js), en una sola sentencia que exige los dos
--   consentimientos vigentes, tope de 300 al día por cuenta y app_open máximo 1 por hora. Retención 30 días: esa misma sentencia
--   borra los de más de 30 días de la cuenta; los de todas las cuentas los borra el job diario (`POST /api/cron/daily`).
--   Se registran capture, hint_shown, hint_accepted, breakdown_first_step_only y meal_logged (`/api/turn`), app_open y
--   hint_dismissed (`/api/events`), breakdown_requested (`/api/breakdown`) y learned_accepted/learned_rejected (`/api/learned/:id`).
--   followup_replied y push_opened siguen en el check, sin uso: los seguimientos aprenden de `followups.done_at` y push es H3f.
-- app_admins (20261209175138): user_id (pk, cascade). Cada quien lee solo su fila (así la app sabe si es admin); sin grants
--   de escritura. La da de alta Jaime con SQL desde su terminal (nunca en una migración: no hay correos ni ids en el repo).
-- admin_audit: admin_id (set null), action ∈ block | unblock | delete, target_id (sin FK: sobrevive al borrado), at,
--   outcome ∈ done | failed (20261213220000; null = intento sin resultado anotado). RLS sin grants ni políticas: el servidor
--   (db-js) escribe la fila antes de cada acción y le pone el resultado después.
-- admin_metrics(): security definer, search_path vacío; exige fila en app_admins y devuelve solo conteos (cuentas, altas
--   por día en 14 d, con onboarding, con memoria tocada en 7 d; desde 20261209231824 también turnos de cuentas y del demo de
--   hoy (día UTC) con su tope de app_settings, sesiones demo abiertas hoy y fotos de los últimos 30 d).
-- user_quota (20261209185206): user_id (cascade), day (fecha UTC: cambiar de zona en ajustes no abre otro día), turns, photos; pk (user_id, day).
--   RLS sin grants ni políticas: solo el servidor (db-js, `lib/quota.ts`) toma un turno con un único
--   `insert … on conflict … where turns < tope returning`, así dos turnos simultáneos no pasan el tope.
-- Bloqueo de cuentas: `banUser` / `unbanUser` del admin del backend (sin tabla propia).
-- push_subscriptions (20261213190000): endpoint (pk), user_id (cascade), p256dh, auth, locale, created_at.
--   RLS sin grants ni políticas: solo el servidor (db-js, `lib/push/store.ts`) guarda, borra y lee para el
--   envío diario. Máximo 5 dispositivos por cuenta. El endpoint debe ser de un servicio de push conocido
--   (FCM, Mozilla, Apple, WNS: `lib/push/subscription.ts`), para que el job diario no llame otro host.
-- heartbeat: función `ping()` con execute para anon, la usa /api/health
```

**Escritura atómica:** `update … set content = $1, version = version + 1 where user_id = (select auth.uid()) and doc = $2 and version = $3`. Si afecta 0 filas: releer, volver a aplicar las operaciones y reintentar 1 vez; si vuelve a fallar, regresar 409.

## 4. Rutas de servidor (`app/api/*`)

La columna **Hito** dice cuándo existe cada ruta: las marcadas solo H3 (sin sub-hito) son diseño, todavía no están en el código.

| Ruta | Auth | Qué hace | Hito |
|---|---|---|---|
| `POST /api/turn` | Sesión + consentimiento vigente + JSON same-origin (`{text?, photo?, hint?, first_step_only?, shared?, voice?, captured_at?, account?}`: texto ≤ 2,000 y/o un JPEG en base64 ≤ 1 MB; `first_step_only: true` si de los últimos pasos de "Hazlo más pequeño" solo se marcó el primero → evento `breakdown_first_step_only`; `captured_at`: cuándo se escribió una captura que esperó en el teléfono, hasta 6 días atrás: las fechas se resuelven con ese momento, el tope con el de hoy, y no lleva pistas; `account`: la cuenta de la pantalla donde se escribió, 409 `other_account` si no es la de la sesión) | Pipeline de 1 llamada: topes diarios (fotos y turnos de la cuenta; después el global `global_daily_turn_cap`) → docs revalidados con `DOC_SCHEMAS` → pistas → Bedrock (con la foto sin metadatos) → `lib/memory/apply.ts` → `writeDoc` por doc. La foto se guarda en S3 solo si se volvió una comida (§7). Responde `mode: "ai"` (texto, `next_action`, pregunta, pista con `evidence`, docs guardados) o `mode: "parked"` si el modelo no responde (el texto va a `parking_lot`; `photo_unread` si había foto, que no se guarda). 400 `invalid_photo`; 429 `daily_cap` o `photo_cap` | H2 |
| `POST /api/demo/session` | JSON same-origin | Abre una sesión demo de 24 h (`demo_sessions`, tope de 3 por hora y 6 al día por IP) y pone la cookie `kooki_demo` (id + HMAC; `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/demo`). Con una cookie válida no abre otra. 429 `too_many_sessions`; 503 si el backend no responde (el demo sigue con respuestas guionizadas) | H2 |
| `POST /api/demo/turn` | Cookie `kooki_demo` + JSON same-origin (`{text?, photo?, docs}`; docs revalidados con `DOC_SCHEMAS`, ≤ 24 KB, con `profile_rules`) | Mismo modelo y mismas reglas que `/api/turn` (`applyUpdates` en memoria) sin escribir en la base ni guardar la foto. Responde `mode: "ai"` con los docs como quedaron, los items archivados, la respuesta, `deadlines` y `free_minutes`; o `mode: "scripted"` (200) sin sesión, pasado un tope, con el backend pausado o si el modelo falla. 400 si los docs no pasan el esquema. La cookie se revisa antes de leer el cuerpo y el turno se toma después de validarlo | H2 |
| `GET /api/photos/:id` | Sesión (no cross-site) | "Mi memoria" → Ver foto: comprueba la fila como el usuario (RLS), y que tenga menos de 30 días, y responde 302 a una URL firmada de lectura de 5 min, `no-store`. "Ver foto" solo aparece mientras la foto existe | H2 |
| `POST /api/breakdown` | Sesión + consentimiento vigente + JSON same-origin (`{title}`, ≤ 120) | "Hazlo más pequeño" (D3): una llamada a Bedrock con la herramienta forzada `break_down` (`lib/ai/break-down.ts`) → 3 pasos físicos. El código calcula los minutos libres antes del siguiente evento de hoy, topa cada paso a 5 min (3 con `step_minutes` aceptado, §12) y recorta el más largo hasta que quepan (`fitSteps` de `lib/breakdown.ts`). Gasta un turno de los topes diarios (cuenta y global), aunque el modelo falle, como un turno estacionado. Responde `{steps, fits, free_minutes}` y registra `breakdown_requested`; no escribe memoria. 429 `daily_cap`; 503 si el modelo falla | H3c |
| `POST /api/demo/breakdown` | Cookie `kooki_demo` + JSON same-origin (`{title, free_minutes, locale, step_minutes?}`) | Lo mismo para el demo: los minutos libres (y `step_minutes` 3 o 5, si Alex aceptó pasos más cortos) los calcula el navegador con los docs de Alex. Toma un turno del demo (`takeDemoTurn`). `mode: "scripted"` sin sesión, pasado un tope, con el backend pausado o si el modelo falla: el navegador usa `public/demo/breakdown.json` recortado con `fitSteps`. No registra nada | H3c |
| `POST /api/restart` | Sesión + consentimiento vigente + JSON same-origin (`{}`) | Reinicio sin culpa (D6): el navegador lo llama al abrir si ningún doc cambió en 3 días. El servidor revisa la ausencia (`updated_at` de `memory_docs`) y archiva sin preguntar (copia en `archive_docs` antes, como un turno) los seguimientos abiertos cuyo `next_check_at` pasó hace más de 3 días (`lib/restart.ts`, `archiveItems` de `lib/turn.ts`, que vuelve a elegirlos sobre el doc que lee la escritura: uno marcado como hecho en otro dispositivo se queda). Idempotente. Responde `{away, archived}` | H3c |
| `GET /api/export` | Sesión | Descarga JSON con todos los docs del usuario, lo archivado (`archive_docs`) su fila de `consents` y sus `interaction_events` (tipo y hora; lectura como el usuario, RLS) | H1 |
| `PATCH /api/memory/:doc/:id` · `DELETE /api/memory/:doc/:id` | Sesión + JSON same-origin (`Sec-Fetch-Site`) | "Mi memoria": corregir o borrar un item. Solo los campos de `EDITABLE` (`lib/memory/docs.ts`); valida el doc completo con `DOC_SCHEMAS` y escribe con `writeDoc` (versión, 1 reintento, 409). `learned` solo se borra. La lectura la hace el navegador directo con la Data API (RLS), sin ruta de servidor | H1 |
| `POST /api/memory/archive/:id/restore` · `DELETE /api/memory/archive/:id` | Sesión + same-origin (`Sec-Fetch-Site`) | "Mi memoria" → Archivado: devolver el item a su lista (`restoreItem` de `lib/memory/archive.ts` + `DOC_SCHEMAS` + `writeDoc`; idempotente; luego borra la fila) o borrarlo para siempre. La lista la lee el navegador por la Data API (RLS) | H2 |
| `POST /api/memory/recurring/:id` | Sesión + same-origin (`Sec-Fetch-Site`) | Confirmar con un toque un recurrente que el modelo dejó en `proposed` (I2): pasa a `active` con `confirmWeekly` + `DOC_SCHEMAS` + `writeDoc`; idempotente. Descartarlo es el `DELETE` de arriba | H3a |
| `POST /api/memory/ideas/:id` | Sesión + consentimiento vigente + JSON same-origin (`{action}`) | "Revisar ideas" (D): `start` y `later` dejan la idea y ponen `review_on` en el siguiente sábado, calculado en el servidor con la zona del perfil (`postpone` de `lib/memory/ideas.ts` + `writeDoc`); `archive` la manda a Archivado con `archiveItems` (copia antes, como un turno). 404 si la idea no está | H5 |
| `PATCH /api/memory/profile_rules` | Sesión + JSON same-origin | Ajustes: cambiar las respuestas B1 y B3–B5 del onboarding (no toca `consents`). Desde H3c también `low_energy`, del interruptor de modo niebla | H1 |
| `POST /api/push/subscribe` · `DELETE /api/push/subscribe` | Sesión + JSON same-origin + ambos consentimientos (POST) | Guarda o borra la suscripción Web Push de este dispositivo (opt-in con un toque en la oferta E3 o en Ajustes) | H3f |
| `PATCH /api/push/subscribe` | Sesión + JSON same-origin (`{endpoint, locale}`) | Al abrir Ajustes: guarda el idioma en uso de un dispositivo que ya es de la persona; 404 si no lo es | H5 |
| `POST /api/push/problem` | Sesión + JSON same-origin (`{step, reason}`, palabras de una lista fija) | Un dispositivo que no pudo activar la tarjeta del día, tras un segundo intento, dice en qué paso y con qué tipo de error. Solo va al log (`push.device_problem`), sin decir de quién es. No guarda nada | H5 |
| `POST /api/push/daily` | Header `Authorization: Bearer $CRON_TOKEN` | Manda 1 push a cada dispositivo suscrito: "Tu tarjeta de hoy está lista" en su idioma, que abre `/start?from=push`. Sin contenido de la memoria. Borra las suscripciones que el servicio da por muertas (404/410). Sin llaves VAPID responde `configured: false`. Solo manda de 7:00 a 11:00 de Ciudad de México y una vez al día; si no, responde `skipped`. Lo llama EventBridge | H3f |
| `DELETE /api/account` | Sesión + JSON same-origin + `{"confirm":"delete-my-account"}` | Borra la cuenta con `deleteUser` del admin del backend; las filas se van por `on delete cascade` (toda tabla nueva con `user_id` debe declararlo). La UI pide escribir BORRAR/DELETE. Antes borra sus fotos de S3 (`deleteUserPhotos`); si falla, 503 y la cuenta se queda. El borrado del admin hace lo mismo. Las suscripciones de push se van por cascada | H1 |
| `POST /api/auth/sign-up` | Turnstile + tope por IP | Única vía para crear cuentas (el backend tiene el registro cerrado). Responde 201 también si el correo ya existe | H1 |
| `POST /api/onboarding` | Sesión + JSON same-origin (`Sec-Fetch-Site`) | B1 y B3–B5 en `profile_rules` (como el usuario, con versión); después B2 y B6 en `consents` (servidor, con `now()`). Sin una fila en `consents` con la versión vigente del aviso no se puede capturar | H1 |
| `PATCH /api/onboarding` | Sesión + JSON same-origin (`{sensitive_consent: true, privacy_version}`) | Cambió el aviso: renueva solo B6 en `consents` (`now()` y la versión vigente); no toca `profile_rules` ni `adult_confirmed_at`. 409 `onboarding_required` si no hay consentimiento previo o perfil. POST y PATCH reciben la versión del aviso que mostró la pantalla: si no es la vigente, 409 `notice_changed`, no guardan nada y el navegador recarga para mostrar la nueva | H5a |
| `POST /api/events` | Sesión y consentimiento, mismo origen, JSON | Un evento del navegador: `app_open`, o `hint_accepted`/`hint_dismissed` con su `hint`. Lo demás lo registra el servidor. Responde 200 aunque el tope lo descarte. Con `app_open` además recalcula `learned` (máximo una vez al día, `lib/learned-store.ts`) y responde `learned: true` si lo hizo, para que la pantalla lea la propuesta nueva | H3b · H3d |
| `POST /api/learned/:id` | Sesión + JSON same-origin (`{action: "accept" \| "forget" \| "reset"}`) | "Lo que aprendí de ti" (E1–E2): aceptar una propuesta, olvidar (sin valor ni evidencia; no se recalcula en 14 días) o reiniciar (se aprende de nuevo solo con lo que pase desde ese momento). `answerLearned` de `lib/learning.ts` + `DOC_SCHEMAS` + `writeDoc`, como el usuario. Registra `learned_accepted` o `learned_rejected` (solo el tipo). 404 si no existe o no es una propuesta. La lectura la hace el navegador con la Data API | H3d |
| `POST /api/cron/daily` | `Authorization: Bearer <CRON_TOKEN>` (comparación de tiempo constante sobre SHA-256). Sin `CRON_TOKEN` en el servidor responde 404 | Purga diaria (`lib/purge.ts`, como dueño de las tablas, solo por antigüedad): `interaction_events` > 30 días (también de cuentas que ya no entran), `user_quota` y `daily_usage` > 30 días, `demo_sessions` y `signup_attempts` > 24 h, y fotos > 30 días (objeto y fila, hasta 1000 por corrida). Responde solo conteos. Lo llama el workflow diario | H3d |
| `POST /api/admin/users` | Sesión + fila en `app_admins` + JSON same-origin | Buscar una cuenta por correo exacto (solo estado: activa o bloqueada, y fecha de alta) y bloquearla, desbloquearla o borrarla (borrar pide el correo dos veces). No actúa sobre la propia cuenta. Cada cambio queda en `admin_audit`. Las métricas las lee el navegador con `rpc('admin_metrics')`, sin ruta de servidor (§11). Los topes se leen de `app_settings`; `PATCH /api/admin/settings` para editarlos llega en H2c·4 | H1 |
| `GET /api/health` | Público | `select 1` a Postgres con `@aws-amplifygen3/db-js` (relay, sin Data API) → 200 / 503. Sin datos de usuario | H0 |

Todas validan con zod, responden sin trazas internas y registran con `lib/log.ts` sin contenido del usuario.

## 5. Llamada al modelo

- `@aws-sdk/client-bedrock-runtime`, `ConverseCommand`, `modelId = process.env.BEDROCK_MODEL_ID`.
- `toolConfig` con una sola herramienta `apply_turn` y `toolChoice` forzado → JSON estricto. Esquema: skill `kooki-memoria`.
- `inferenceConfig`: `maxTokens` 1,200 (fijo; `stopReason: max_tokens` cuenta como salida inválida), temperatura 0.2. Corte a 8 s por llamada (`AbortSignal.timeout`) y sin reintentos del SDK: un turno hace como máximo 2 llamadas.
- Si la salida no cumple el esquema (`lib/ai/apply-turn.ts`), 1 reintento devolviendo el error como `toolResult`; si vuelve a fallar o Bedrock no responde, la captura se estaciona en `parking_lot` y la UI muestra su propio mensaje.
- **Cómo lo dijo la persona:** el modelo confunde "mándale la cotización" con "ya la mandé". Por eso primero enumera las cosas del mensaje (`things`) y, en cada `state_update`, copia las palabras (`words`) y elige `said_as` (`still_to_do`, `already_done`, `waiting_for_someone`, `they_answered`, `other`). El código decide el resto: lo pendiente nunca queda comprado, pagado ni hecho; el estado de un seguimiento sale de `said_as`; un seguimiento nuevo con día y hora pasa al calendario, donde se ven los choques; y un seguimiento existente solo cambia si las palabras lo nombran (o si era el único que esperaba eso). Nada de esto se guarda, salvo las palabras cuando hacen falta como nombre.
- **Respuesta:** `cleanReply` quita la moneda que la persona no escribió (se queda `$`). Si el modelo guarda algo y no contesta, la Now Card dice "Anotado". Si nada de lo que mandó se pudo guardar, la captura se estaciona (`nothing_filed`); en la demo contesta la reserva.
- Prompt de sistema en `lib/ai/system-prompt.ts`, versionado (`PROMPT_VERSION` va en los logs). Los docs del usuario van como datos delimitados (`<context>`, `<memory>`, `<hints>`, `<input>`), con `<` escapado dentro del JSON para que nada cierre un bloque antes de tiempo. `learned` no se le pasa al modelo, y de `profile_rules` solo van `locale`, `nutrition_mode`, `low_energy` y `meal_gap_hours` en `<context>`.
- **La salida no es confiable** (`lib/memory/apply.ts`): lista blanca de docs y operaciones, máximo 8, `id` asignado por el servidor en `add`, `update`/`archive` solo sobre ids existentes, campos desconocidos descartados, máximo 2 `archive` por turno (cada uno guarda antes una copia en `archive_docs`; si no se puede guardar la copia, no se archiva, y si el doc no se escribe, la copia se retira), apodos de `family` de 1–2 palabras sin dígitos ni edades, y cada doc revalidado con `DOC_SCHEMAS` tras cada operación. Fechas relativas, ciclos, estados, `next_check_at` y `review_on` los calcula el código.
- **Pistas con evidencia:** `lib/proactive.ts` calcula las pistas en código y cada una trae `evidence` (doc, id, campos y valores). El modelo solo elige cuál usar (`hint_id`); la UI arma "¿Por qué me preguntas esto?" con la evidencia, no con texto del modelo.
- **Hazlo más pequeño:** otra herramienta forzada, `break_down` (`lib/ai/break-down.ts`, su propio prompt versionado y `maxTokens` 300), con la misma llamada de `lib/ai/bedrock.ts` (8 s, 1 reintento con el error). El código calcula los minutos libres antes del siguiente evento y los pasa al modelo como límite con `step_minutes` (5); después topa y recorta los pasos con `fitSteps`, así el modelo solo los redacta.
- **Modo niebla (`low_energy`):** con el interruptor o cuando la persona dice que está agotada. Las pistas se reducen a `meal_gap` (`lib/proactive.ts`), el prompt pide como mucho 1 tarea de cuidado de ≤ 5 min, la tarjeta "Hoy" se reduce a "Hoy, lo mínimo:" (el siguiente evento y el pago o el quehacer que toca) y `recordEvents` no guarda nada mientras está activo.
- Imagen: bytes JPEG en el bloque `image` de Converse, antes del texto; corte de 12 s por llamada cuando hay foto. La URL de S3 no se le pasa al modelo.

## 6. Modo demo (tiene que sobrevivir a todo)

Servidor de los pasos 1 y 3 desde H2c·1; UI del demo con los 4 pasos desde H2c·2 (`app/components/demo/turn.ts`, la misma caja `Capture` y la misma Now Card que la cuenta).

1. **(H2)** Con la primera captura (no al entrar, así que solo mirar no gasta) → `POST /api/demo/session` emite una cookie firmada (HMAC con `DEMO_SESSION_SECRET`) con el id de sesión; el cupo vive en `demo_sessions`, así que borrar la cookie no lo recarga, y las sesiones nuevas tienen tope por IP (3 por hora y 6 al día). Con un 429 el resto de la visita va guionizado; con otra falla, el siguiente turno lo vuelve a intentar.
2. El cliente carga `public/demo/seed.<locale>.json` en IndexedDB (`app/components/demo/source.ts`; sin IndexedDB, en memoria). Las fechas del seed son **relativas a hoy** (tokens `@days`, `@weekday`, `@hours`, `@minutes` de `lib/demo/seed.ts`) y se resuelven al sembrar; cada día nuevo se vuelve a sembrar. "Mi memoria" del demo usa el mismo `MemoryView` que la cuenta, con las mismas reglas de edición (`applyChanges` + `DOC_SCHEMAS`) y su propio Archivado (recuperar y borrar, tope 500), también en IndexedDB.
3. **(H2)** Cada turno manda los docs del cliente a `/api/demo/turn`, que los revalida, aplica la salida del modelo con las mismas reglas y devuelve los docs ya aplicados (el navegador los revalida con `DOC_SCHEMAS` y los guarda, con los items archivados). Topes: `demo_session_turn_cap` por sesión y `demo_daily_turn_cap` global (`daily_usage`), tomados juntos en una transacción.
4. **(H2) Respaldo:** si la respuesta es `mode: "scripted"` (tope, Bedrock, backend pausado), tarda más de 8 s o no se alcanza el servidor, el navegador usa `public/demo/scripted.json` (empaquetado en el JS, así funciona sin red). Cada respuesta tiene el formato de `apply_turn` y se elige por foto de ejemplo, foto sin texto o palabras clave (sin acentos ni mayúsculas); si nada coincide, la genérica estaciona el texto. Se aplica con las mismas reglas que el servidor (`lib/demo/scripted.ts` → `applyUpdates`, `cleanReply`, `deadlinesFor` de `lib/turn-result.ts`): la pregunta nombra un **tipo** de pista y solo aparece si `lib/proactive.ts` la calcula sobre la memoria ya actualizada, así "¿Por qué?" siempre muestra evidencia real. Fotos de ejemplo: `public/demo/flyer.<locale>.jpg` (circular inventada del "Colegio Arcoíris") y `public/demo/meal.jpg` (ilustración propia); pasan por el mismo canvas que una foto de cámara. La demo nunca muestra un error.

## 7. Fotos

Cliente (`lib/photos/recode.ts`): `createImageBitmap` (respeta la orientación) → canvas → JPEG 800 px, calidad 0.75 (baja si pasa de 1 MB; quita EXIF y GPS) → viaja en el mismo `POST /api/turn`, sin URL firmada de subida (una petición, sin CORS, sin objetos huérfanos). Servidor (`lib/photos/jpeg.ts`): valida que sea JPEG ≤ 1 MB y quita los segmentos APP1–APP15 y COM aunque el cliente ya lo haya hecho; tope `user_daily_photo_cap`. Los bytes van a Bedrock; solo si el modelo agrega una comida o un evento puntual (una circular), `storePhoto` sube `photos/{uuid}.jpg` y escribe la fila en `photos`, y el código (no el modelo) pone `photo_key` en esa comida (`source: "photo"`) o en ese evento (`source: "flyer"`). Si al final ningún doc guardado apunta a la foto, `discardPhoto` la borra. Si el modelo no responde, la foto no se guarda en ningún lado. Lectura: `GET /api/photos/:id` (URL firmada de 5 min). Retención: lifecycle del bucket completo (`scripts/set-photo-retention.sh`, por defecto 30 días; cubre comidas y circulares). Bucket `kooki-photos-<sufijo>` en us-east-2: privado, con bloqueo de acceso público, dueño forzado (sin ACL), cifrado SSE-S3, sin versionado (así la expiración borra de verdad) y una política que rechaza peticiones sin TLS. Lo usa la integración `kooki-photos` (`BUCKET_NAME`, `BUCKET_REGION`; solo servidor).

## 8. Mantener la app viva durante la evaluación

| Riesgo | Mitigación |
|---|---|
| Backend sin uso 7 días → pausa | `keepalive.yml` diario llama `/api/health` (consulta real a Postgres). Si responde 503, el job falla y GitHub manda correo → Jaime corre `aws amplifygen3 backend resume --app kooki` |
| GitHub apaga los cron tras 60 días sin actividad en repos públicos | Un commit de mantenimiento al mes hasta que se anuncien ganadores, o reactivar el workflow |
| Cómputo agotado (builds incluidos) | Static-first, deploys agrupados, cero deploys durante la evaluación salvo correcciones |
| Gasto de Bedrock por abuso del demo | Topes del §6 + alerta de AWS Budgets en 5 USD |

**Purga diaria (H3d):** el mismo workflow, después del health check, llama `POST /api/cron/daily` con `CRON_TOKEN` (secreto de GitHub y secreto de Amplify con el mismo valor). Sin `CRON_TOKEN` el paso se salta y la ruta no existe.

**Push diario (H3f):** una regla de EventBridge (`scripts/schedule-push.sh`, us-east-2) llama `POST /api/push/daily` con `CRON_TOKEN` a las 8:17 de Ciudad de México: una sola hora para todos en el MVP. No va en el workflow porque GitHub corre sus cron muchas horas tarde (15–17 h en las 5 corridas del 10 al 14 dic). EventBridge espera 5 s por respuesta y reintenta hasta 3 veces en una hora; para que nadie reciba dos avisos, la ruta toma el día en `daily_usage` (scope `push`) antes de mandar. Fuera de 7:00–11:00 no manda nada. El texto es fijo (ver DECISIONS 13 dic): no lee la memoria ni llama a Bedrock. Llaves: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (`mailto:` o `https:`) en Amplify. El token vive en Amplify, en GitHub y en la conexión de EventBridge (Secrets Manager): si cambia, cambia en los tres. Costo: USD 0.20 por millón de llamadas.

**Por verificar en H0–H1** (registrar el resultado en `DECISIONS.md`; lo resuelto en H0 está en la entrada "H0: esqueleto"): que el ping por la Data API cuente como "uso" para la pausa por inactividad; el SDK y adaptador recomendados por el skill para Next.js en Gen 3; el ID exacto del modelo que acepta la integración; que el Web Share Target funcione en el hosting de Gen 3; si el Better Auth administrado permite el plugin de captcha y el envío de correos.

## 9. Variables de entorno (solo nombres; los valores nunca van al repo)

| Variable | Origen | Pública |
|---|---|---|
| `BEDROCK_MODEL_ID`, `BEDROCK_REGION` | Integración Bedrock | No |
| Variables de S3 (ver §2) | Integración S3 | No |
| `DEMO_SESSION_SECRET` | Jaime la define en Amplify (32+ bytes aleatorios) | No |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Jaime la genera junto con la privada | Sí |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Jaime (Amplify) | No |
| `CRON_TOKEN` | Jaime (Amplify y GitHub Secrets) | No |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare | Sí |
| `TURNSTILE_SECRET_KEY` | Cloudflare → Amplify | No |
| `RATE_LIMIT_SECRET` | Jaime (Amplify, secreto; 32+ bytes). Llave del HMAC de las IPs de registro y de las sesiones demo | No |
| `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | Las inyectan `local run` y cada deploy; `next.config.ts` las pasa al navegador | Sí (solo rol `anon`) |

## 10. Costos para el artículo (medir los reales, no copiar esto)

- Amplify Basic: USD 0.
- Bedrock Nova 2 Lite: USD 0.33 por millón de tokens de entrada y 2.75 de salida (cargos de Cost Explorer del 9 dic, us-east-2). Un turno de unos 5k de entrada y 400 de salida cuesta cerca de USD 0.0028; el tamaño del turno es una estimación, falta medirlo.
- S3: centavos (fotos de unos 80 KB que viven 30 días).
- Reportar en el artículo el costo real del periodo: `COSTS=1 scripts/usage-report.sh <entorno> <desde>` da el uso en totales, los turnos por día y el costo por servicio y por turno. Guarda cada lectura en `docs/drafts/usage/` (solo local), porque la base borra los conteos a los 30 días: córrelo al menos una vez al mes.

## 11. Cuentas, acceso y admin

- **Multiusuario:** cuenta por persona (Better Auth administrado por Amplify) y aislamiento por RLS en cada tabla.
- **Registro protegido:** el Better Auth administrado no tiene plugin de captcha, así que el backend tiene el registro **cerrado** (`disableSignUp` en `amplify.jsonc`) y la única forma de crear una cuenta es `POST /api/auth/sign-up`: zod → Turnstile (siteverify) → tope de 5 por hora por IP (`signup_attempts`) → `createServerAdmin().createUser`. Un correo ya registrado recibe la misma respuesta (201) que uno nuevo. Después, el navegador inicia sesión directo contra el backend, con sus propios límites por IP, y sin Turnstile: el inicio de sesión no crea nada.
- **Verificación de correo:** apagada en el MVP (decisión de H1a). El backend manda solo correos de auth desde un remitente compartido, con un tope de 100 al día por cuenta de AWS; se reservan para recuperar la contraseña.
- **Topes por cuenta** (`user_quota`): `user_daily_turn_cap` (60) y `user_daily_photo_cap` (20); además, `global_daily_turn_cap` (400) para todas las cuentas juntas (`daily_usage`), que se toma después del de la cuenta y responde igual. Al llegar al tope: *"Por hoy ya no caben más capturas. Tu texto sigue aquí; mañana seguimos."* (sin culpa).
- **Jueces:** demo sandbox sin cuenta (§6). **No hay cuentas demo compartidas ni credenciales en el envío.**
- **Admin:** `app_admins` + funciones `security definer` que devuelven solo conteos. El admin no tiene `select` sobre `memory_docs`, `nutrition_log`, `interaction_events` individuales ni fotos. Las acciones de admin quedan en `admin_audit` (quién, qué, cuándo y cómo terminó).
- **Aviso de privacidad** en `/privacy` (ES/EN), versionado. Datos que pueden revelar salud (comidas, fotos) → consentimiento expreso en la tarjeta B6, según la LFPDPPP. Que lo revise un especialista antes de abrir el registro.

- **Capturas en espera** (`app/components/capture/outbox.ts`): el texto que no se pudo enviar (sin red, 503, sesión vencida o de otra cuenta) queda en `localStorage`, por cuenta (máximo 50), y sale solo al abrir kooki, al volver la red o tras la siguiente captura. Se borra al enviarse, al cerrar sesión (avisa antes), al borrar la cuenta y cuando otra cuenta entra en ese teléfono. Las fotos no esperan ahí: siguen en la caja.
- **Headers** (`next.config.ts`, `lib/csp.ts`): CSP con `connect-src` solo a kooki y su backend, scripts y marcos solo de kooki y Turnstile, y nadie puede enmarcar la app (`frame-ancestors 'none'`); más `X-Frame-Options`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`. Por qué lleva `'unsafe-inline'`: DECISIONS, H4.

## 12. Aprendizaje adaptativo ("Lo que aprendí de ti")

**Principio:** el código aprende (contadores y medianas con pruebas, `lib/learning.ts`), el modelo no lo ve ni lo escribe. No se entrena ningún modelo ni cuesta tokens.

| Aprendizaje | Señal | Cálculo | Efecto |
|---|---|---|---|
| `push_hour` | `app_open`, `capture` (14 días) | Hora mediana local | Propuesta: mover la tarjeta del día. Solo se propone con `push_enabled`, que sigue en `false`: el push sale a una sola hora para todos (DECISIONS 13 dic) |
| `hint_weights` | `hint_shown`, `hint_accepted`, `hint_dismissed` por tipo | (aceptadas + 1) / (mostradas + 2). Un "aceptada" o "Ahora no" solo cuenta si antes hubo un `hint_shown` de ese tipo. 3 "Ahora no" seguidos → 0 | Directo: ordena las pistas flexibles (`followup_due`, `restock`, `chore_due`, `idea_review`). Las de hora fija (`meal_gap`, `schedule_clash`, `payment_due`, `school_prep`) siempre van primero |
| `step_minutes` | `breakdown_requested`, `breakdown_first_step_only` | Si ≥ 50 % de los desgloses se quedaron en el primer paso → 3 | Propuesta: `/api/breakdown` (y el demo) topan cada paso a 3 min en vez de 5 |
| `meal_times` | `meal_logged` | Hora mediana por franja (desayuno 5–11, comida 11–17, cena 17–23), redondeada a 15 min | Propuesta: `meal_gap` también sale 60 min después de la hora habitual si esa comida no está anotada; su "¿Por qué?" lo dice |
| `followup_hours` | `followups.done_at` (lo pone el código al marcar un seguimiento como hecho) | Mediana de horas de `created_at` a `done_at` por contacto, con ≥ 3 respuestas; máximo 8 contactos | Directo: `next_check_at` de ese contacto usa sus horas en vez de `profile_rules.followup_hours` |

- **Mínimo de evidencia:** 5 eventos repartidos en al menos 7 días (de la primera a la última fecha). Antes de eso no se propone nada.
- **Se calcula** con el `app_open` de `POST /api/events`, máximo una vez al día por usuario (`learned.computed_on`, fecha local), leyendo como el usuario sus eventos de 30 días y escribiendo `learned` con `writeDoc`. Un doc `learned` que no pase el esquema se vuelve a empezar. El demo lo calcula en el navegador con el mismo código sobre los eventos del seed. `learned` no cuenta como "uso" para el reinicio sin culpa (`isAway`).
- **Estados:** lo que cambia algo visible nace `proposed` y pasa a `active` solo con el "Sí" (tarjeta "Algo que noté" bajo la caja de captura, una propuesta a la vez, o Mi memoria). Uno activo conserva su valor. Una propuesta sin evidencia se va. "Ahora no" y **Olvidar** dejan `forgotten` sin valor ni evidencia y no se recalcula en 14 días. **Reiniciar** hace lo mismo y además guarda `since`: se vuelve a aprender solo con lo que pase después.
- **Se guarda** en el doc `learned` (fuera de la lista blanca de `apply_turn`).
- **No se aprende:** ánimo, salud, patrones de uso del modo niebla (con el modo activo no se registra ningún evento), contenido de capturas ni nada que permita inferir una condición.

## 13. Casa, hijos y escuela (F5)

- `lib/cycles.ts`: un solo motor de ciclos para `groceries` y `household`.
- `lib/schedule.ts`: expande `recurring` a cualquier fecha (`eventsOn`), solo los confirmados, y calcula el tiempo libre.
- `lib/clashes.ts`: choques de hoy a 7 días. Cada compromiso ocupa un bloque estimado (`leave_minutes` de ida, duración típica de su `kind` y `leave_minutes` de vuelta); al menos uno de los dos es un evento único. Todo determinista y con pruebas.
- `agendaFor` (`lib/turn-result.ts`): con cada turno, los recurrentes propuestos por confirmar, los choques nuevos y la hora de salida al siguiente traslado de hoy ("sal a las 13:40").
- `lib/today.ts`: la **tarjeta "Hoy"** (I3) al abrir kooki, debajo de la caja de captura, en cuenta y demo, sin llamar al modelo: hasta 2 eventos que aún no empiezan (con "sal a las…", el apodo y qué llevar) y 1 pendiente: el pago que vence hoy o mañana o, si no hay, el quehacer cuyo ciclo ya llegó. Máximo 3 líneas; sin nada que decir, no hay tarjeta. Se vuelve a leer tras cada turno.
- `lib/proactive.ts`: `schedule_clash` (choque ya existente, el más cercano primero; `evidence` con los dos bloques), `payment_due` (pago sin pagar, el día anterior a la fecha límite y ese mismo día; pasada la fecha no se vuelve a mencionar) y `school_prep` (evento puntual de mañana con `bring`).
- **Circulares:** misma ruta `/api/turn` con `intent: school`. Foto → Bedrock (imagen) → evento con `bring`, `payment` (`payment_amount` y la fecha límite relativa, que resuelve el código; nunca después del evento) y `source: flyer`, con la foto guardada 30 días. "Ya pagué" → `update` con `paid: true`. La respuesta trae `deadlines` (calculados por código: qué pagar o llevar y para cuándo) y la Now Card los confirma ("Anotado: el pago… vence el martes"); no promete un aviso, porque las pistas solo salen al abrir kooki (el aviso del día es el push de H3). Texto compartido desde WhatsApp → `source: shared` (H3).
- **Avisos a una hora exacta** ("sal en 20 min" como push): fuera del MVP, porque requieren un programador por evento. En el MVP se muestran en la Now Card y en la tarjeta del día.
- **Menores:** `family` solo guarda el apodo (lo valida el esquema). La foto de la circular se guarda 30 días junto a su evento (privada, "Ver foto" en Mi memoria) y se borra con la retención normal o al borrar la cuenta; lo extraído no incluye nombres completos.
