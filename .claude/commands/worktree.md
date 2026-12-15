---
description: Crea un worktree aislado en .trees/ y ejecuta ahí el requerimiento
argument-hint: <requerimiento a ejecutar en el worktree>
allowed-tools: Bash(git worktree:*), Bash(git branch:*), Bash(git status:*), Bash(git check-ignore:*)
---

Requerimiento del usuario: `$ARGUMENTS`

Debes ejecutar este requerimiento en un git worktree aislado, sin tocar el código del directorio principal.

## Pasos

1. **Determina el nombre** del worktree a partir del requerimiento: corto, en kebab-case, en minúsculas, sin espacios ni acentos (ej. `agregar-pieza-t`, `fix-colision-pared`). Si ya existe `.trees/<nombre>` o la rama `<nombre>`, añade un sufijo (`-2`, `-3`...).
2. **Crea el worktree** desde la raíz del repositorio:
   `git worktree add .trees/<nombre> -b <nombre>`
3. Verifica que `.trees/` esté ignorado (`git check-ignore .trees`). Si no lo está, añade `.trees/` al `.gitignore` y avísalo al usuario; no lo commitees sin que lo pida.
4. **Trabaja únicamente dentro de `.trees/<nombre>/`**: todas las lecturas, ediciones y comandos deben usar rutas dentro de ese directorio. No modifiques archivos fuera del worktree.
5. Ejecuta el requerimiento siguiendo las convenciones del `CLAUDE.md` del proyecto (también existe dentro del worktree).
6. **Al terminar**, informa: nombre del worktree, rama, ruta absoluta, resumen de cambios y cómo integrarlos (`git merge <nombre>` o abrir un PR) y limpiar (`git worktree remove .trees/<nombre>`).

## Reglas

- No hagas push, merge, ni elimines el worktree salvo que el usuario lo pida.
- No hagas commit salvo que el requerimiento lo pida; si no, deja los cambios sin commitear en el worktree.
- Si `$ARGUMENTS` está vacío, pregunta al usuario qué quiere ejecutar.
