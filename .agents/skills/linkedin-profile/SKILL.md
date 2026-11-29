---
name: linkedin-profile
description: Use when the owner wants to review or improve their own LinkedIn profile, including headline, about, experience, education, skills, photo or banner.
---

# Optimizar el perfil propio

Un cambio a la vez: observar, redactar, mostrar, aprobar, aplicar, verificar. La aprobación por cambio vale con cualquier `autonomy`, incluida `full_auto`.

Requiere `cv/base/facts.json` (`candidate-interview`) y el navegador propio (`linkedin-browser`). Solo se abre el perfil del dueño.

## 1. Observar

Abre `https://www.linkedin.com/in/me/` y confirma con el dueño que es su cuenta. Lee, sin editar: titular, acerca de, experiencia, educación, aptitudes, foto y banner (de las imágenes, captura y describe). Registra cada una:

```bash
bun run profile record headline --file <texto observado>
bun run profile record experience:role-x --file <texto de esa entrada>
```

Si el dueño no quiere que abras su cuenta, pídele que pegue el texto actual y regístralo igual. Las secciones 4 y 5 las hace entonces él: le das el texto aprobado, y verificas con lo que pegue después de guardar.

Hecho cuando cada sección que se va a tocar tiene su registro. Lo que no pudiste leer se dice como no observado.

## 2. Revisar

| Sección | Qué mirar |
|---|---|
| Titular (220 caracteres) | El rol que busca primero, después las pocas herramientas que tienen hechos |
| Acerca de (2600) | Quién es en términos del rol, cómo trabaja, un contacto. Párrafos cortos |
| Experiencia | Cargos y fechas coinciden con `facts.json`; cada entrada dice qué hizo la persona |
| Educación | Verdadera: lo incompleto figura como incompleto |
| Aptitudes | Las primeras visibles son las del rol; ninguna sin hecho |
| Foto | La aporta el dueño. Rostro visible, fondo simple. No generes ni retoques su cara |
| Banner | Legible en móvil, sin texto bajo la foto. Sin marcas ni logos ajenos |

Las diferencias entre el perfil y el CV se muestran al dueño. Él decide cuál es la verdad y se corrige primero `facts.json`.

## 3. Redactar y mostrar

```bash
bun run profile draft headline --file <borrador> --facts role-x,k-x --why "<una línea>"
bun run profile draft banner --image <ruta.png> --why "<una línea>"
bun run profile preview c1
```

Pega el preview en el chat y pide `apruebo c1`. En aptitudes, un cambio es una lista completa; en experiencia y educación, una entrada.

- "No" o un ajuste: `bun run profile reject c1 --reason "..."` o un borrador nuevo, que reemplaza al anterior.
- Solo la respuesta del dueño que nombra ese cambio aprueba: `bun run profile approve c1 --token <código del preview>`. Un "dale" general sobre varios cambios se confirma uno por uno.

## 4. Aplicar

1. Vuelve a leer la sección y regístrala (`record`).
2. `bun run profile gate c1`. Si se niega, no toques nada.
3. Escribe exactamente el texto que imprime. Desactiva "notificar a la red" si el formulario lo ofrece. Guarda.
4. Nada más cambia en ese formulario: ni fechas, ni visibilidad, ni "Open to work".

## 5. Verificar

Recarga el perfil y lee la sección de nuevo:

```bash
bun run profile verify c1 --observed-file <texto leído>
bun run profile verify c2 --screenshot <captura.png> --owner-confirmed   # foto o banner
```

`--owner-confirmed` solo cuando el dueño miró la captura y dijo que está bien. Si no coincide, muestra la diferencia y para. Si LinkedIn avisa de una restricción, sigue la regla dura de pausa de 7 días.

El CLI registra y bloquea, no hace clic por ti ni puede probar que el dueño respondió: esa parte es tuya.

## Sin nadie al teclado

Observa y deja borradores en `draft`. No apruebes ni apliques.
