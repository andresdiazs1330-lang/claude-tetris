# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Tetris en JavaScript vanilla (HTML5 Canvas + CSS). No hay `package.json`, build, linter ni tests: son tres archivos estáticos (`index.html`, `style.css`, `game.js`). El README y la UI están en español.

## Ejecutar

- Abrir `index.html` directamente en el navegador, o servir la carpeta con cualquier servidor estático (`python -m http.server 8000`, `npx serve .`) y abrir `http://localhost:8000`.
- No existe forma automatizada de probar: verificar los cambios jugando en el navegador.

## Arquitectura (`game.js`)

Todo el juego vive en un único script con estado global mutable (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, `animId`...), declarado en una sola línea y asignado en `init()`.

- **Tablero**: matriz `ROWS × COLS`; `0` = vacía, `1–7` = índice en `COLORS`/`PIECES` (el índice 0 de ambos arrays es `null` a propósito). La forma de cada pieza usa su propio índice como valor de celda.
- **Ciclo de una pieza**: `spawn()` (promueve `next` a `current` y detecta game over si colisiona al aparecer) → movimiento/rotación vía `collide()` → `lockPiece()` = `merge()` + `clearLines()` + `spawn()`. `hardDrop`, `softDrop` y el tick de `loop` terminan todos en `lockPiece()`.
- **Bucle**: `loop(ts)` con `requestAnimationFrame`, acumula `dropAccum` y baja una fila al superar `dropInterval`. Pausa y game over detienen el bucle con `cancelAnimationFrame(animId)`; al reanudar, `togglePause` reinicia `lastTime` y llama a `loop` manualmente. `init()` sirve también como reinicio (botón `#restart-btn`).
- **Puntuación/nivel** se actualizan en `clearLines()` (`LINE_SCORES[n] * level`; nivel = `floor(lines/10)+1`; `dropInterval = max(100, 1000 - (level-1)*90)`). Soft drop suma 1 punto por fila y hard drop 2 por celda.
- **Rotación**: `rotateCW` + "wall kicks" simples horizontales (`[0,-1,1,-2,2]`) en `tryRotate`; no hay kicks verticales ni SRS.
- **Render**: `draw()` pinta cuadrícula, tablero, pieza fantasma (`alpha 0.2`, posición de `ghostY()`) y pieza actual; `drawNext()` usa el canvas secundario `#next-canvas`.
- **Acoplamiento con el DOM**: `game.js` obtiene elementos por `id` (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`); renombrar un `id` en `index.html` rompe el script. El script se carga al final del `<body>`.
- **Tamaño del canvas**: `index.html` fija `width="300" height="600"` en `#board`; si cambias `COLS`, `ROWS` o `BLOCK`, ajusta esos atributos (`COLS × BLOCK`, `ROWS × BLOCK`).
