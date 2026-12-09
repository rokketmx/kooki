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
- Contenido mínimo: 15 días de súper con 5 artículos recurrentes (café a 16 días de un ciclo de 14), 2 cotizaciones (una con 26 h en `waiting_reply`), `nutrition_mode: "meals"`, última comida hace 5 h, la agenda de hoy con una junta en 25 min y una cena a las 20:00, 2 ideas en el estacionamiento, horarios escolares recurrentes (salida a las 14:00, natación martes y jueves), un historial de ropa lavada con ciclo de 3 días, una junta que choca con la salida del viernes y una circular de ejemplo lista para fotografiar (`public/demo/flyer.jpg`, hecha por nosotros, sin logos ni nombres reales; llega en H2b).
- El seed trae 14 días de `interaction_events` y un doc `learned` con 1 propuesta (`push_hour` a las 21:00) y `hint_weights` activos, para que "Lo que aprendí de ti" se vea desde el inicio. El perfil de Alex ya tiene el onboarding completo.
- Cada pista del seed tiene `evidence`, para que "¿Por qué me preguntas esto?" funcione desde el primer toque. "Mi memoria" muestra los docs del seed (lo que se edite vive solo en IndexedDB).
- Disponible en `en` y `es` (`seed.en.json` y `seed.es.json`).
- H1d: la demo vive en `/[locale]/demo` y guarda todo en IndexedDB (`kooki-demo`, con respaldo en memoria) mediante `app/components/demo/source.ts`. No llama al backend. `interaction_events`, las pistas con `evidence` y los turnos (`/api/demo/*`) llegan en H2/H3.

## Respuestas guionizadas (`public/demo/scripted.json`, H2c)
- Una respuesta por flujo estrella (súper, seguimiento, foto de comida, idea), más "Hazlo más pequeño" y una genérica.
- Se usan cuando: se llegó al tope, Bedrock falla o tarda más de 8 s, o el backend está pausado.
- Mismo formato que `apply_turn`, para que la UI no distinga.

## Topes de gasto
- `DEMO_SESSION_TURN_CAP` (20) por sesión (`demo_sessions`, 24 h, máximo 3 sesiones nuevas por hora y 6 al día por IP) y `DEMO_DAILY_TURN_CAP` (500) global en `daily_usage`.
- Si el backend no responde (pausado): falla cerrado → `/api/demo/turn` responde `mode: "scripted"` y el navegador usa las respuestas guionizadas.
- `/api/demo/turn` devuelve los docs ya aplicados (no `state_updates`): el navegador solo los guarda en IndexedDB.
- Foto de demo (H2b): un plato de ejemplo incluido (`public/demo/meal.jpg`, imagen propia o con licencia libre) para que el juez no necesite cámara.

## Guion del video (para que coincida con el seed)
1 captura desordenada ("se acabó la leche, recuérdame la cotización de Carlos y comí chilaquiles" + foto) → foto de la circular (disfraz + cuota) → aviso de choque con la junta → se actualizan 3 docs → Now Card con 1 acción + 1 pregunta proactiva (café) → toque en "¿Por qué?" (16 días, ciclo de 14) → "Hazlo más pequeño" con la junta en 25 min → "Mi memoria" con el JSON → "Lo que aprendí de ti" → aceptar la propuesta de hora.
