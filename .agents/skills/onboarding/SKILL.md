---
name: onboarding
description: Use when the repo is freshly cloned, when config/preferences.json or the candidate data is missing, or when the owner asks to set up or start Job Hunter.
---

# Primer uso

El dueño pide una sola cosa en el chat. Tú haces el resto y solo le preguntas lo que nadie más puede saber. Habla en su idioma.

## Bucle

1. Ejecuta `bun run onboard`. Es idempotente: prepara compatibilidad, carpeta de estado y `cv/base/facts.json`, sin red ni navegador.
2. Toma el paso que marca `Siguiente` y resuélvelo según la tabla.
3. Vuelve a 1. Termina cuando no queda ningún paso `pendiente`.

Si el dueño habla en otro idioma que español, usa `bun run onboard --lang en` la primera vez.

| Paso | Qué haces |
|---|---|
| `chrome` | Pide instalar Chrome, o la ruta para `JOBHUNTER_CHROME` |
| `preferencias` | Pregunta en un bloque: autonomía, modalidad, países, moneda y mínimo, stack imprescindible y a evitar, canales de aviso. Ejecuta `bun run setup --yes` con sus respuestas (`--help` lista las opciones). Lo que no responda queda en su valor por defecto, y se lo dices |
| `entrevista` | Carga `candidate-interview` |
| `cv-maestro` | Carga `cv-tuning`, sección "CV maestro" |

Las dependencias que falten se instalan con permiso del dueño, mostrando antes el comando.

## Después de lo necesario

Ofrece, en este orden, y haz solo lo que acepte:

1. Una variante para una vacante concreta (`cv-tuning`).
2. Su navegador propio para LinkedIn: lee [docs/browser-profile.md](../../../docs/browser-profile.md), ejecuta `scripts/browser.sh login` y espera a que confirme que inició sesión.
3. Revisar su perfil (`linkedin-profile`).
4. Atender reclutadores (`recruiter-attention`). Antes hay que validar los selectores de la bandeja (`docs/selectors.md`).

Cierra con un resumen: qué quedó listo, dónde está el PDF, qué brechas siguen abiertas.

## Sin nadie al teclado

Ejecuta `bun run onboard`, anota las preguntas pendientes en el informe y para. No rellenes preferencias ni datos del candidato por tu cuenta.
