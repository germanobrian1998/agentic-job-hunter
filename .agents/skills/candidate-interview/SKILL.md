---
name: candidate-interview
description: Use when the candidate's facts are empty or incomplete, when a CV or profile draft needs something not yet confirmed, or when the owner brings new experience or evidence.
---

# Entrevista al candidato

Construyes `cv/base/facts.json`, de donde salen todos los hechos. El CV maestro, las variantes y el perfil de LinkedIn solo pueden decir lo que ahí está como `confirmed`.

## Antes de preguntar

Pide las fuentes que ya tenga: un CV anterior, su propio perfil de LinkedIn (con `linkedin-browser`, solo lectura), repositorios, certificados. Cada una entra en `sources` y lo que saques de ella entra como `unverified` hasta que el dueño lo confirme. Un `cv/base/profile.json` ya completado es un `previous_cv`.

## Rondas

1. `bun run cv gaps` ordena las brechas y muestra las tres primeras.
2. Pregunta un solo bloque (un tema, hasta tres preguntas). Espera la respuesta.
3. Escribe en `facts.json`, muestra en dos o tres líneas lo que entendiste y pide corrección.
4. En las áreas del preset, marca `areas.<id>.answer` como `yes` o `no`. Un `yes` lleva al menos un hecho con ese id en `tags`. Un `no` es una respuesta válida y no se discute.
5. `bun run cv check`, y vuelve a 1.

Termina cuando `gaps` no muestra nada, o cuando el dueño dice que basta. En ese caso, nombra las brechas que quedan.

## Formato

```json
{
  "sources": [{ "id": "s1", "type": "repository", "ref": "URL o descripción de dónde se comprueba" }],
  "facts": [
    { "id": "role-x", "kind": "role", "status": "confirmed", "sources": ["s1"], "org": "", "title": { "es": "" }, "start": "2024-03", "end": null },
    { "id": "a-x", "kind": "achievement", "status": "unverified", "sources": [], "role": "role-x", "text": { "es": "" }, "tags": ["api-testing"] },
    { "id": "k-x", "kind": "skill", "status": "confirmed", "sources": ["s1"], "group": "automation", "name": "Playwright" },
    { "id": "l-x", "kind": "language", "status": "confirmed", "sources": ["s1"], "name": { "es": "Inglés" }, "level": { "es": "B2" } }
  ]
}
```

- `kind`: `role`, `achievement`, `skill`, `statement` (cómo trabaja), `language`, `education`, `certification`.
- `type` de fuente: `owner_statement`, `previous_cv`, `linkedin_profile`, `repository`, `certificate`, `public_link`, `other`.
- Los textos van por idioma (`es`, `en`). Los nombres de herramientas pueden ser un string. Una traducción conserva las cifras y la confirma el dueño.
- `status`: `confirmed` (el dueño lo afirma y puede defenderlo), `unverified` (falta su confirmación), `excluded` (no va nunca).
- `never_include`: nombres confidenciales y datos que no pueden salir. El generador se detiene si aparecen.

## Evidencia

- Un logro dice qué hizo la persona, con qué y qué cambió. "El equipo hizo" se repregunta.
- Una cifra necesita saber cómo se midió. Sin eso, escribe el logro sin cifra.
- Un proyecto personal, un curso o una práctica se registran como lo que son. No se convierten en empleo.
- Una capacidad que la persona tiene hoy pero no ejerció en un puesto es una aptitud, no un logro de ese puesto.
- El preset (`presets/agentic-quality-engineer.json`) dice dónde preguntar. No es una lista de requisitos ni de texto para copiar.

## Sin nadie al teclado

Registra lo que salga de las fuentes como `unverified`, lista las preguntas en el informe y para. Nada pasa a `confirmed` sin el dueño.
