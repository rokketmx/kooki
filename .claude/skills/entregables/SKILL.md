---
name: entregables
description: Prepara los entregables del hackathon de kooki (README, artículo de Builder Center, guion de video y reporte de costos) según las reglas. Úsalo en H5 o cuando Jaime pida cualquiera de ellos.
---
# /entregables [readme|articulo|video|costos]

Fuente de verdad de los requisitos: `docs/HACKATHON.md` *(solo local)*. Marca ahí cada casilla cuando quede lista.

## README.md (inglés, con sección corta en español)
Qué es (2 líneas) · GIF o captura · link a la app y al video · cómo probar el demo · arquitectura (diagrama + `docs/ARCHITECTURE.md`) · stack · seguridad y privacidad (RLS, sin llaves, fotos que se borran solas) · desarrollo local · variables (solo nombres, ver `.env.example`) · despliegue con Amplify Gen 3 + Agent Toolkit · **cómo se construyó** (Claude Code + Agent Toolkit: links a `CLAUDE.md`, `.claude/` y `docs/evidence/AGENT-TOOLKIT.md`) · costos · licencia AGPL-3.0-only, marca no incluida en la licencia · aviso: "No es un dispositivo médico".

## Pitch (primeros 20 s del video y primer párrafo del artículo)
> EN: "Most ADHD apps turn your rambling into a to-do list. kooki turns it into a memory that remembers for you. One messy voice note about coffee, a client quote and lunch, and tomorrow it asks the right question before you forget. And you can see, edit and export everything it remembers."

Reglas de narrativa: nunca "nadie más hace X"; menciona a los competidores con respeto si hace falta (Saner.AI, Todoist Ramble, Goblin Tools) y di en qué es distinto kooki. Cifras de prevalencia de TDAH solo con su fuente (Song et al., 2021, *Journal of Global Health*).

## Historia de uso real
- Base: "Lo construí para mí". Jaime usa kooki desde el 23 dic; muestra métricas agregadas de su uso (días activos, capturas por día, preguntas proactivas aceptadas) sin contenido personal.
- Si hay testers: citas solo con permiso por escrito y sin datos que los identifiquen.

## Artículo de Builder Center (≥ 500 palabras; meta 900–1,200)
Secciones en este orden, cubriendo (a)–(g):
1. El problema (TDAH y carga mental) y por qué importa → (a)
2. Qué construí y cómo se usa (los 4 flujos)
3. Arquitectura: Gen 3 + memoria JSON + pipeline de 1 llamada → (a)
4. El momento "aha" → (b)
5. Tip para builders (p. ej., keep-alive del plan Basic, o "la IA interpreta, el código calcula") → (c)
6. Qué aprendí y qué haría diferente → (d)
7. Costo real de operar, de Cost Explorer, con tabla → (e)
8. Categoría: Daily Life Enhancement → (f)
9. Links: app, repo, video → (g)
Sin datos de la cuenta AWS (IDs, ARNs, correos). Jaime revisa y publica.

## Video (< 3 min) — guion
0:00 mención verbal: "This is kooki, built for the AWS Amplify your Ideas Competition" + pitch · 0:20 "lo construí para mí" y el problema · 0:35 demo: captura desordenada → 3 docs actualizados → pregunta proactiva → "¿Por qué?" → foto de la circular escolar → choque con la junta · 1:30 "Hazlo más pequeño" con contexto, modo niebla, tarjeta del día · 2:00 "Mi memoria" con el JSON · 2:15 arquitectura en 1 diagrama · 2:40 cierre con métricas de uso real.
Descripción que **empieza** con `#AWSAmplifyCompetition`. Música libre o ninguna. Sin logos de terceros.

## Costos
Toma de Cost Explorer el periodo del build y el de la evaluación, por servicio (Amplify, Bedrock, S3, CloudWatch). Reporta el costo por turno = costo de Bedrock ÷ turnos registrados.
