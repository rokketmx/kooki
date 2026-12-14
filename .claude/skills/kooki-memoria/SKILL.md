---
name: kooki-memoria
description: Contrato de la memoria de kooki - documentos JSON por usuario, operaciones permitidas, herramienta apply_turn de Bedrock y reglas de cálculo. Úsalo al tocar /api/turn, el prompt, la validación con zod, el seed o cualquier documento de memoria.
---
# Memoria de kooki

## Principio: la IA interpreta, el código calcula
- **Código (determinista, con pruebas):** fechas, ciclos de compra, horas sin comer, tiempo libre antes del siguiente evento, qué seguimiento ya venció, ids, archivado y la **evidencia** de cada pista.
- **Modelo:** clasificar la entrada, extraer datos, estimar kcal de un plato (solo en modo `calories`), redactar la respuesta y elegir **una** de las pistas proactivas (`hint_id`).
- **Aprendizaje adaptativo:** `lib/learning.ts` calcula el doc `learned` a partir de `interaction_events` (solo metadatos) y de `followups.done_at`, con el `app_open` (una vez al día, `lib/learned-store.ts`). Ver ARCHITECTURE §12.
- La pantalla "Mi memoria" usa los mismos esquemas para validar lo que el usuario corrige a mano.

## Flujo de `/api/turn`
1. Carga los docs activos del usuario (`memory_docs`).
2. `lib/proactive.ts` calcula las pistas (`hints`) con su `evidence`: artículos por acabarse, seguimientos vencidos, horas sin comer antes del próximo evento, choques de agenda, ideas para revisar (y margen de kcal solo en modo `calories`). También calcula `free_minutes_until_next_event`.
3. Llama a Converse con: prompt de sistema + docs (como datos delimitados) + hints + input. Herramienta forzada `apply_turn`.
4. Valida con zod (`lib/memory/schema.ts`). Si falla: 1 reintento con el error; si vuelve a fallar, guarda la entrada cruda en `parking_lot` y responde con un texto seguro.
5. Aplica las operaciones en memoria → escribe con control de versión → responde.

## Fotos y textos compartidos de la escuela
`intent: school`: el modelo extrae el día (`day`), qué llevar, monto y fecha límite (`payment_amount` + `payment_due`). Los dos días van **como se dijeron**, en inglés (`friday`, `tomorrow`, `in_2_days`, `friday_next_week`, `december_23`), y `resolveDay` (`lib/time.ts`) los convierte en fecha: el modelo nunca manda una fecha calculada, porque se equivoca. La foto de la circular se guarda 30 días con su evento (`photo_key`, lo pone el código). Nunca copia nombres completos de niños, maestros ni de la escuela a la memoria: usa el `member_id` del apodo o lo deja vacío.

## Horarios recurrentes y choques (F5)
- Un `add` con `repeat_days` crea un recurrente con `status: "proposed"` (lo pone el código, el modelo no puede activarlo). No cuenta en la agenda, el tiempo libre ni los choques hasta que la persona lo confirma con un toque: `POST /api/memory/recurring/[id]` (o "Quitar", que lo borra). La respuesta del turno trae `agenda.weekly` con los propuestos de ese turno; Mi memoria muestra los que siguen pendientes.
- `lib/clashes.ts` busca choques de hoy a 7 días. Cada compromiso ocupa un bloque estimado: `leave_minutes` antes, la duración típica de su `kind` (junta 60 min, escuela 30, actividad 60, comida 45, social 90, otro 30) y `leave_minutes` de regreso. Al menos uno de los dos tiene que ser un evento único: la rutina semanal ya confirmada no choca consigo misma.
- Los choques que ya existían salen como la pista `schedule_clash` (`evidence`: los dos eventos con sus bloques). Los que trae el turno van en `agenda.clashes`, como aviso sin pregunta. `agenda.leave` da la hora de salida al siguiente compromiso de hoy ("sal a las 13:40").

## Límites duros (los aplica el servidor, no el modelo)
- Máximo 8 `state_updates` por turno.
- `doc` ∈ lista blanca (`groceries`, `household`, `family`, `followups`, `nutrition_log`, `calendar_context`, `parking_lot` y solo `low_energy` de `profile_rules`). `learned` y los campos de identidad o consentimiento del perfil **no** se escriben desde el modelo. `op` ∈ `add | update | archive`.
- `add`: el servidor asigna `id` (UUID) y las marcas de tiempo; ignora cualquier `id` que mande el modelo.
- `update` y `archive`: el `id` debe existir en el doc cargado; si no, se descarta la operación.
- `data` se valida con el esquema parcial del doc; se descartan los campos desconocidos.
- `assistant_reply.text` ≤ 400 caracteres; como máximo 1 `question` y 1 `next_action`. La `question` solo se muestra con un `hint_id` válido (así "¿Por qué?" siempre tiene respuesta); se quitan `¡` y `!`.
- Máximo 2 `archive` por turno, y `archive` es borrado blando: el item pasa a `archive_docs` (con su lista de origen) y se recupera desde Mi memoria. `family.nickname`: 1–2 palabras, sin dígitos ni edades.
- Cada doc ≤ 4 KB; lo que pase de 30 días se mueve a `archive_docs`.

Esquemas completos y ejemplo: [references/schemas.md](references/schemas.md).
