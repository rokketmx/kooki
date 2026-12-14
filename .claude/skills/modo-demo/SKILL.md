---
name: modo-demo
description: Reglas para el modo demo de kooki (seed de 15 días, respuestas guionizadas, topes de gasto). Úsalo al crear o cambiar public/demo/*, /api/demo/* o el botón Try the demo.
---
# Modo demo

Lo usan los jueces y el sistema de evaluación por IA. **Nunca debe mostrar un error ni pedir cuenta.** No existen cuentas demo compartidas: cada visitante tiene su propio sandbox.

## Seed (`public/demo/seed.<locale>.json`)
- Persona ficticia ("Alex"): cuida de 2 hijos (apodos "Sofi" y "Mateo") y trabaja. Sin datos de personas, empresas ni escuelas reales: usa nombres inventados (p. ej. "Clínica Sol", "Colegio Arcoíris").
- Fechas **relativas**: cada fecha es una cadena completa (también en llaves, como `nutrition_log.days`): `"@days:-16"` (fecha local), `"@weekday:5"` (el próximo viernes, hoy incluido), `"@hours:-26"` (instante ISO) o `"@minutes:25"` (HH:MM local). Las resuelve `lib/demo/seed.ts` al sembrar; la demo se vuelve a sembrar cada día nuevo para que se vea fresca en cualquier día de la evaluación (las ediciones del día anterior se pierden).
- `seed.es.json` y `seed.en.json` comparten ids y forma; `lib/demo/seed.test.ts` valida que cada doc pase `DOC_SCHEMAS` y quepa en 4 KB.
- Contenido mínimo: 15 días de súper con 5 artículos recurrentes (café a 16 días de un ciclo de 14), 2 cotizaciones (una con 26 h en `waiting_reply`), `nutrition_mode: "meals"`, última comida hace 5 h, la agenda de hoy con una junta en 25 min y una cena a las 20:00, 2 ideas en el estacionamiento, horarios escolares recurrentes (salida a las 14:00, natación martes y jueves), un historial de ropa lavada con ciclo de 3 días, una junta que choca con la salida del viernes y una circular de ejemplo lista para usar (`public/demo/flyer.<locale>.jpg`, hecha por nosotros, sin logos ni nombres reales: obra de teatro "este viernes", disfraz de pirata, cuota de $100 a más tardar el miércoles; sin fecha fija para que cuadre cualquier día).
- El seed no trae doc `learned`: trae `events` (14 días de eventos: tipo, `hint_type` y `@hours`, como `interaction_events`) y el navegador calcula `learned` al sembrar con `learn` de `lib/learning.ts`, con ids fijos por clave (varias pantallas siembran a la vez). Sale `step_minutes` propuesto (la tarjeta "Algo que noté") y `hint_weights` activo. El perfil de Alex ya tiene el onboarding completo. `lib/demo/seed.test.ts` comprueba ese resultado.
- Cada pista del seed tiene `evidence`, para que "¿Por qué me preguntas esto?" funcione desde el primer toque. "Mi memoria" muestra los docs del seed (lo que se edite vive solo en IndexedDB).
- Disponible en `en` y `es` (`seed.en.json` y `seed.es.json`).
- H1d: la demo vive en `/[locale]/demo` y guarda todo en IndexedDB (`kooki-demo`, con respaldo en memoria) mediante `app/components/demo/source.ts`. No llama al backend. `interaction_events`, las pistas con `evidence` y los turnos (`/api/demo/*`) llegan en H2/H3.

## Respuestas guionizadas (`public/demo/scripted.json`, H2c·2)
- `{es, en}` con las mismas entradas en el mismo orden: circular y plato de ejemplo, foto propia sin texto, súper (leche), seguimiento (cotización), comida por texto, clase semanal (I2: recurrente propuesto que se confirma con un toque), llamada que choca con la salida del jueves (I6: aviso de choque y pregunta `schedule_clash`), "Hazlo más pequeño", idea y la genérica (siempre al final; estaciona el texto). `lib/demo/scripted.test.ts` aplica cada una sobre los dos seeds.
- Se elige por foto de ejemplo, luego foto sin texto, luego `match` (palabras en minúsculas y sin acentos). Los `id` de `state_updates` son los del seed.
- Se usan cuando: `/api/demo/turn` responde `mode: "scripted"` (tope, Bedrock, backend pausado), tarda más de 8 s o no responde.
- Mismo formato que `apply_turn` y mismas reglas (`lib/demo/scripted.ts`), para que la UI no distinga. La `agenda` del turno (recurrentes por confirmar, choques nuevos, hora de salida) la calcula el navegador con `agendaFor`, conteste quien conteste. La pregunta usa `hint_type` en vez de `hint_id` y `{campo}` de la evidencia; si esa pista no existe en ese momento, no hay pregunta.
- Tono: máximo 1 pregunta y 1 acción; sin promesas de "te recuerdo" (llegan con el push).
- **Hazlo más pequeño (H3c):** el botón llama a `/api/demo/breakdown` con los minutos libres que calcula el navegador sobre los docs de Alex (la junta a 25 min). Si responde `mode: "scripted"`, tarda más de 8 s o no responde, se usan los 3 pasos de `public/demo/breakdown.json` (`{es, en}`, mismo orden), recortados con `fitSteps`. Gasta un turno del demo.
- **Modo niebla (H3c):** el interruptor cambia `low_energy` en el `profile_rules` de IndexedDB; la tarjeta Hoy y las pistas lo leen de ahí. El reinicio sin culpa no existe en el demo (se vuelve a sembrar cada día).

## Topes de gasto
- `demo_session_turn_cap` (20, en `app_settings`) por sesión (`demo_sessions`, 24 h, máximo 3 sesiones nuevas por hora y 6 al día por IP) y `demo_daily_turn_cap` (500) global en `daily_usage`.
- Si el backend no responde (pausado): falla cerrado → `/api/demo/turn` responde `mode: "scripted"` y el navegador usa las respuestas guionizadas.
- `/api/demo/turn` devuelve los docs ya aplicados (no `state_updates`): el navegador solo los guarda en IndexedDB.
- Fotos de demo: botones "Usar la circular de ejemplo" y "Usar el plato de ejemplo" (`public/demo/meal.jpg`, ilustración propia; se puede cambiar por una foto propia) para que el juez no necesite cámara.

## Guion del video (para que coincida con el seed)
1 captura desordenada ("se acabó la leche, recuérdame la cotización de Carlos y comí chilaquiles" + foto) → foto de la circular (disfraz + cuota) → aviso de choque con la junta → se actualizan 3 docs → Now Card con 1 acción + 1 pregunta proactiva (café) → toque en "¿Por qué?" (16 días, ciclo de 14) → "Hazlo más pequeño" con la junta en 25 min → "Mi memoria" con el JSON → "Lo que aprendí de ti" → aceptar la propuesta de hora.
