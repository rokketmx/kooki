# Esquemas de memoria (fuente de verdad: `DOC_SCHEMAS` en `lib/memory/schema.ts`, más `lib/memory/profile.ts` y `lib/memory/docs.ts`)

Fechas: ISO 8601 con zona del usuario (`profile_rules.tz`). Los ids son UUID. Todos los esquemas son estrictos: un campo desconocido se rechaza.
Dónde vive cada lista de items y qué campos puede corregir el usuario en "Mi memoria" (`EDITABLE`): `lib/memory/docs.ts`. Si agregas un campo aquí, agrégalo también en `DOC_SCHEMAS`.

## profile_rules
```json
{ "display_name": "Mariana", "focus": ["work", "meals"], "day_start_hour": 8, "overwhelm": "starting",
  "nutrition_mode": "meals", "kcal_goal": null, "meal_gap_hours": 5, "followup_hours": 36,
  "locale": "es", "tz": "America/Mexico_City", "push_enabled": false, "push_hour": 8,
  "low_energy": false, "last_seen_at": "2026-12-08T09:10:00-06:00" }
```
Lo llena el onboarding (ver `docs/USER-FLOWS.md` §4) con `POST /api/onboarding`. `focus` ⊂ `work | groceries | home | kids_school | meals | ideas` (las 6 opciones de B3); `day_start_hour` ∈ 6–10 o `null` (Varía o saltada); `overwhelm` ∈ `long_lists | starting | forgetting | all` o `null`; `display_name` ≤ 30 o `null`. Los consentimientos (B2 y B6) **no** viven aquí: están en la tabla `consents`, que solo escribe el servidor; si su `privacy_version` no es la vigente, la app pide solo el consentimiento (`PATCH /api/onboarding`, que no toca este documento). El modelo **no** puede escribir `display_name`, `push_*` ni `kcal_goal`.
`nutrition_mode`: `meals` (por defecto: regularidad, sin calorías) o `calories` (opt-in). `kcal_goal` solo existe en modo `calories`, y solo lo cambia el usuario desde ajustes, nunca el modelo.

## groceries
```json
{ "items": [ { "id": "…", "name": "Café en grano", "purchases": ["2026-11-08","2026-11-22"],
  "avg_cycle_days": 14, "status": "due_soon" } ] }
```
`avg_cycle_days` y `status` (`ok | due_soon | on_list`) los calcula el código a partir de `purchases`.

## followups
```json
{ "items": [ { "id": "…", "topic": "Cotización de redes", "contact": "Clínica Norte",
  "status": "waiting_reply", "created_at": "…", "next_check_at": "…" } ] }
```
`status`: `pending_send | waiting_reply | done`. `next_check_at` = `created_at` + `followup_hours` (código). `done_at` (opcional, código): cuándo se marcó como hecho.

## nutrition_log
```json
{ "days": { "2026-12-08": { "meals": [ { "id": "…", "time": "14:10", "label": "Chilaquiles con pollo",
  "source": "photo", "photo_key": "photos/<uuid>.jpg" } ] } } }
```
Solo hoy y los 6 días anteriores; lo demás se archiva. `source` y `photo_key` los pone el código cuando la comida sale de una foto guardada; el modelo nunca los manda. En modo `calories` cada comida agrega `kcal_est` (estimación del modelo, redondeada a decenas por el código). En modo `meals` el servidor descarta `kcal_est` aunque el modelo lo mande.

## calendar_context
```json
{ "events": [
    { "id": "…", "date": "2026-12-13", "start": "09:00", "title": "Festival escolar", "kind": "school",
      "member_id": "…", "bring": ["Disfraz de animal"], "payment": { "amount": 150, "due": "2026-12-10", "paid": false },
      "source": "flyer", "photo_key": "photos/….jpg" } ],
  "recurring": [
    { "id": "…", "title": "Salida escuela", "days": [1,2,3,4], "start": "14:00", "kind": "school",
      "member_id": "…", "leave_minutes": 20, "bring": [] },
    { "id": "…", "title": "Natación", "days": [2,4], "start": "17:00", "kind": "activity",
      "member_id": "…", "leave_minutes": 15, "bring": ["Goggles", "Toalla"] } ] }
```
`kind`: `meal | meeting | social | school | activity | other`. `days`: 1 = lunes … 7 = domingo. `source`: `text | voice | flyer | shared`. `photo_key` solo en un evento puntual leído de una foto guardada (lo pone el código). `payment.due` nunca cae después de `date`. Los recurrentes nuevos llegan con `status: "proposed"` y el usuario los confirma con un toque. El código expande los recurrentes del día (`lib/schedule.ts`), calcula "sal a las…" y detecta choques.

## household
```json
{ "chores": [ { "id": "…", "name": "Ropa de color", "history": ["2026-12-01","2026-12-04"],
  "avg_cycle_days": 3, "status": "due_soon" } ] }
```
Mismo motor que `groceries` (`lib/cycles.ts`).

## family
```json
{ "members": [ { "id": "…", "nickname": "Sofi" }, { "id": "…", "nickname": "Mateo" } ] }
```
**Solo apodo.** El servidor rechaza campos de edad, fecha de nacimiento, apellidos, escuela con nombre propio, salud o fotos.

## parking_lot
```json
{ "ideas": [ { "id": "…", "text": "App para …", "created_at": "…", "review_on": "2026-12-13" } ] }
```
`review_on` = siguiente sábado (código).

## learned (solo lo escribe el servidor; fuera de la lista blanca de `apply_turn`)
```json
{ "items": [
  { "id": "…", "key": "step_minutes", "value": 3, "status": "proposed",
    "evidence": { "requested": 6, "first_step_only": 4, "days": 6 }, "updated_at": "…" },
  { "id": "…", "key": "hint_weights", "value": { "followup_due": 0.8, "restock": 0.5, "chore_due": 0 },
    "status": "active", "evidence": { "shown": 9, "accepted": 5, "dismissed": 4 } },
  { "id": "…", "key": "meal_times", "value": null, "status": "forgotten", "evidence": {},
    "updated_at": "…", "since": "…" }
], "computed_on": "2026-12-13" }
```
`value` según `key` (esquema por clave en `lib/memory/schema.ts`): `push_hour` 0–23 · `hint_weights` `{tipo de pista: 0–1}` · `step_minutes` 1–5 · `meal_times` `{breakfast|lunch|dinner: "HH:MM"}` · `followup_hours` `{contacto: 1–336}`. `status`: `proposed | active | forgotten`; `forgotten` siempre con `value: null` y `evidence: {}`. `push_hour`, `step_minutes` y `meal_times` nacen como `proposed` y solo pasan a `active` con el "Sí" del usuario. `hint_weights` y `followup_hours` se aplican directo, pero se ven y se pueden olvidar. `since` (tras "Reiniciar"): solo se aprende de lo posterior. `computed_on`: fecha local del último cálculo (uno al día). Máximo 10 items. Reglas de cálculo: `docs/ARCHITECTURE.md` §12.

## Pistas proactivas (las calcula `lib/proactive.ts`, no el modelo)
```json
{ "hints": [
  { "id": "h1", "type": "restock", "text": "Café: ¿queda o se agrega?",
    "evidence": [ { "doc": "groceries", "id": "…", "fields": { "last_purchase_days_ago": 16, "avg_cycle_days": 14 } } ] },
  { "id": "h2", "type": "meal_gap",
    "evidence": [ { "doc": "nutrition_log", "fields": { "hours_since_last_meal": 5 } },
                  { "doc": "calendar_context", "id": "…", "fields": { "title": "Cena del partido", "start": "20:00" } } ] }
], "free_minutes_until_next_event": 25 }
```
Tipos (`lib/hint-types.ts`): `restock | followup_due | meal_gap | idea_review | chore_due | school_prep | payment_due | schedule_clash`. `leave_by` y `kcal_budget` no son pistas: la hora de salida va en `agenda.leave` y las kcal no se proponen. `school_prep` es un evento puntual de mañana con `bring` y `payment_due` (pago sin pagar que vence mañana u hoy; pasada la fecha no se menciona); el texto de cada pista lo arma la UI con i18n a partir de `evidence` (las pistas no llevan `text`). Orden: primero las de hora fija (`meal_gap`, `schedule_clash`, `payment_due`, `school_prep`); luego `followup_due`, `restock`, `chore_due`, `idea_review`, reordenadas por `learned.hint_weights` si está activo; máximo 2 por tipo y 6 en total. `meal_gap` solo entre `day_start_hour` y las 22:00, con alguna comida anotada hoy o ayer, y también se activa si el próximo evento (≤ 2 h) estiraría el hueco o, con `learned.meal_times` activo, 60 min después de la hora habitual de esa comida si no está anotada (evidencia `{doc: "learned", fields: {usual_meal}}`). `leave_by` solo se muestra en la app y en la tarjeta del día (este último solo en modo `calories`). La UI arma "¿Por qué me preguntas esto?" con `evidence`, no con texto del modelo.

## Herramienta `apply_turn` (entrada que devuelve el modelo)
```json
{
  "intent": "groceries | household | school | followup | nutrition | idea | calendar | breakdown | chat",
  "things": ["falta café", "comí chilaquiles"],
  "state_updates": [
    { "words": "falta café", "said_as": "still_to_do", "doc": "groceries", "op": "update", "id": "…", "data": { "on_list": true } },
    { "words": "comí chilaquiles", "said_as": "already_done", "doc": "nutrition_log", "op": "add", "id": "new", "data": { "label": "Chilaquiles con pollo" } }
  ],
  "assistant_reply": {
    "text": "Anotado: chilaquiles a las 2:10. Hoy a las 8 tienes cena.",
    "hint_id": "h1",
    "question": "¿Aún te queda café o lo agregamos?",
    "next_action": { "title": "Enviar cotización a Carlos", "minutes": 2 }
  }
}
```
`hint_id` debe existir en las pistas del turno; si no existe, el servidor quita `question` y `hint_id`.

**`things`, `words` y `said_as`** hacen que el modelo lea antes de decidir. `things` no se usa después. `said_as` ∈ `still_to_do | already_done | waiting_for_someone | they_answered | other`; `settle` (`lib/ai/apply-turn.ts`) decide con él:
- `still_to_do` quita `done_today`, `bought_today` y `paid`; `already_done` en `household` pone `done_today`.
- Estado de un seguimiento: `still_to_do` → `pending_send`; `waiting_for_someone` → `waiting_reply`; `they_answered` → `done`; `already_done` → `waiting_reply`, salvo que venga `done`. Unas palabras que empiezan con "esperando" o "waiting for" valen como `waiting_for_someone`.
- Un seguimiento nuevo con `day` y `start` se vuelve evento de `calendar_context`.
- Si las palabras traen un solo número de día ("el 30", o "30" al inicio) y ningún otro día, y el modelo puso un día de la semana, vale el número (`day_30`).
- Un `add` de `groceries` sin nombre toma las palabras de la persona.

Sin `assistant_reply` pero con algo en `state_updates`, el turno vale y la UI dice "Anotado". Si nada se pudo guardar, la captura se estaciona.

**Campos de `data` por doc** (los demás se descartan; `lib/memory/apply.ts`):
- `groceries`: `name`, `on_list`, `bought_today` (el servidor agrega hoy a `purchases` y recalcula ciclo y estado). Un `add` con un nombre que ya existe actualiza ese artículo.
- `household`: `name`, `done_today` (agrega hoy a `history`).
- `family`: `nickname`.
- `followups`: `topic`, `contact`, `status`. El servidor pone `created_at` y `next_check_at` = ahora + `followup_hours` (o las horas aprendidas de ese contacto, `learned.followup_hours` activo); al pasar a `waiting_reply` reinicia `next_check_at`. Al pasar a `done` pone `done_at` (y lo quita si se reabre): de ahí aprende `followup_hours`. Un `update` solo cambia el seguimiento si las palabras nombran su tema o contacto, o si no nombran ninguno y era el único en ese estado; si no, se crea uno nuevo. Nunca regresa a `pending_send` uno ya enviado o cerrado: eso también crea otro.
- `nutrition_log`: `label`, `time` (si falta o es futura, la hora actual), `kcal_est` (solo en modo `calories`, redondeado a decenas). Va al día de hoy; se guardan 7 días.
- `calendar_context`: `title`, `kind`, `start`, `bring`, `member_id` (solo si existe en `family`), y el día como se dijo en `day` (lo resuelve `resolveDay`). Con `repeat_days` + `start` es un recurrente nuevo con `status: "proposed"`. Pago (solo eventos puntuales): `payment_amount` y la fecha límite en `payment_due`, escrita igual que `day` (si falta, la del evento); `paid: true` solo en `update` (en un `add` nace sin pagar) y nunca en un turno con foto. `payment_amount` ≤ 20 000; una fecha límite pasada se vuelve hoy.
- `parking_lot`: `text`. `review_on` = el siguiente sábado (nunca hoy).
- `profile_rules`: solo `low_energy`, con `op: update`.
- `archive` quita el item del doc y guarda una copia en `archive_docs` (`doc`, `place`, `item`); "Mi memoria" → Archivado lo recupera o lo borra para siempre.

**"Hazlo más pequeño":** `intent: breakdown`, y en `next_action` van 3 pasos (`steps: [{ title, minutes }]`). La suma de minutos debe ser ≤ `free_minutes_until_next_event`; si no cabe, el servidor recorta y la UI ofrece "hacer solo el primero".

## Pruebas obligatorias
Familia y escuela: expansión de recurrentes por día de la semana · choque junta vs salida · `school_prep` y `payment_due` un día antes · circular con fecha relativa ("el viernes") resuelta en la zona del usuario · `family` con campo de edad → rechazado ·
Aprendizaje: sin evidencia mínima no se propone nada · `hint_weights` con 0 y con 20 eventos · `forgotten` no se recalcula en 14 días · el modelo intenta escribir `learned` o `display_name` → rechazado ·
Ciclo de compra (1, 2 y 5 compras) · seguimiento vencido vs no vencido · `meal_gap` con y sin evento próximo · `kcal_est` descartado en modo `meals` · `hint_id` inexistente → sin pregunta · desglose que no cabe en el tiempo libre → recortado · `id` inventado → descartado · doc fuera de la lista blanca → rechazado · más de 8 operaciones → recortado · conflicto de versión → reintento.
