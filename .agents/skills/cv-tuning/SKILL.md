---
name: cv-tuning
description: Use when a CV must be built, adapted to a specific job offer, checked or sent.
---

# CV maestro y variantes

Tres capas, y los hechos solo viven en la primera:

| Capa | Archivo | Qué contiene |
|---|---|---|
| Fuente factual | `cv/base/facts.json` | Hechos con evidencia y estado (`candidate-interview`) |
| CV maestro | `cv/base/master.<es\|en>.json` | Qué hechos van, en qué orden; titular y resumen que los citan |
| Variante | `cv/applications/<vacante>/` | Oferta, ajustes de orden e idioma, PDF |

Todo está ignorado por git. El formato y el porqué de cada bloque: [references/structure.md](references/structure.md).

## CV maestro

1. `bun run cv master --lang <es|en>` crea el borrador con la experiencia confirmada. Activa `include.education` o `include.certifications` solo si aportan.
2. Escribe `headline` y `summary`. Cada texto lleva en `facts` los ids que lo respaldan.
3. Elige viñetas (de dos a seis por rol, más en el rol principal) y pasa a `earlier` lo antiguo. Un puesto con dos líneas de trabajo usa `blocks`: `[{"title": {"text": "", "facts": []}, "bullets": []}]`.
4. `bun run cv build --lang <idioma>`. PDF en `cv/base/out/`.
5. `build` ya comprueba páginas, A4 y texto, y deja una imagen por página en `source/` junto al PDF. Abre esas imágenes: nada cortado, ningún título solo al pie.

Hecho cuando el PDF pasa la verificación, lo miraste y el dueño aprobó el texto.

## Variante para una vacante

1. Con la herramienta de escritura de archivos, guarda la oferta en `cv/applications/_entrada/<empresa>.json`: `{"company": "", "role": "", "language": "en", "text": "<descripción completa>"}`. El comando crea la carpeta de la variante; no la crees tú.
2. `bun run cv variant --offer <oferta.json>`. La tabla separa lo que consta de lo que no.
3. Lo que "no consta" se le pregunta al dueño. Si lo tiene, entra primero en `facts.json` con su evidencia. Si no, queda fuera: tampoco como "familiar con".
4. El idioma es el de la oferta (`--lang` lo cambia). Sin `master.<idioma>.json`, créalo traduciendo; el dueño confirma la traducción de cada hecho.
5. Ajusta `variant.json` si hace falta. Admite `headline` (`{"text", "facts"}`), `summary` (lista de lo mismo), `skill_groups`, `experience` (como en el maestro), `earlier`, `include` y `max_bullets` (4 por rol si no se indica). El orden por temas de la oferta es automático.
6. `bun run cv build --variant <carpeta>`, y mira el PDF como en el maestro.
7. Mueve la tarjeta a `cv_enviado` solo cuando el CV se envió de verdad, y registra `bun run jobs log <id> "CV enviado: <ruta>"`.

`bun run cv status` avisa qué variantes quedaron atrás respecto de la fuente o del maestro. Antes de reutilizar un PDF, reconstrúyelo.

## Word

`--docx` añade un `.docx` (necesita `python3 -m venv .venv && .venv/bin/pip install -r .agents/skills/cv-tuning/scripts/requirements.txt`). El PDF no lo necesita.

El generador anterior sigue disponible para quien ya usa `cv/base/profile.json`: `.venv/bin/python .agents/skills/cv-tuning/scripts/build_cv.py --profile cv/base/profile.json --offer <oferta.json> --out cv/applications/<slug>/cv`.

## Sin inventar

- No cambies fechas, cargos ni cifras para encajar, ni subas el nivel de seniority.
- El generador bloquea cifras y herramientas sin hecho confirmado. No es una revisión completa: relee cada frase contra los hechos.

## Privacidad

Lee [references/privacy-rules.md](references/privacy-rules.md) antes de enviar el primer CV a un contacto nuevo. Los nombres confidenciales van en `never_include`.
