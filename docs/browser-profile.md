# Tu navegador para LinkedIn

El agente usa LinkedIn con la CLI [`playwright-cli`](https://www.npmjs.com/package/@playwright/cli), sin ningún MCP. Necesita un perfil de navegador propio: una carpeta donde queda tu sesión.

## Crearlo

1. Instala la CLI y Chrome: `npm install -g @playwright/cli@latest`.
2. Desde la raíz del repo: `scripts/browser.sh login`.
3. En la ventana que se abre, inicia sesión tú. El agente no ve ni escribe tu contraseña.
4. Pide al agente que abra tu perfil (`scripts/browser.sh open`) y confirma que es tu cuenta.
5. Cierra con `scripts/browser.sh close` cuando termines.

La carpeta es `~/.agentic-job-hunter/playwright-profiles/linkedin`. Para otra ruta, define `JOBHUNTER_PROFILE_DIR`; para otro nombre de sesión, `JOBHUNTER_SESSION`.

## Reglas

- Un perfil por persona. No copies la carpeta de otro ni compartas la tuya: contiene tu sesión abierta.
- No apuntes al perfil de tu Chrome de todos los días. `browser.sh` lo rechaza.
- Un solo proceso por perfil. Si "el perfil está en uso", cierra la sesión anterior; no abras una segunda.
- Ejecuta `playwright-cli` desde la raíz del repo, siempre. La sesión se busca por carpeta.
- Los snapshots quedan en `.playwright-cli/` (ignorada por git) y pueden contener datos de otras personas. Bórrala cuando no la necesites.
- LinkedIn prohíbe la automatización. El riesgo es de tu cuenta (ver el aviso del README).

## Problemas

| Síntoma | Qué hacer |
|---|---|
| Aparece el login | La sesión venció: `scripts/browser.sh login` |
| No abre porque el perfil está en uso | `scripts/browser.sh close` y reintenta una vez |
| Verificación o aviso de actividad inusual | Para. Resuélvelo tú y respeta la pausa de 7 días |
| Falta Chrome | Instálalo. `JOBHUNTER_CHROME` solo cambia el navegador que genera PDF |
