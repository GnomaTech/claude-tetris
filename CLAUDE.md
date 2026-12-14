# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Tetris in vanilla JavaScript + HTML5 Canvas + CSS. No dependencies, no build step, no tests, no linter. The README is in Spanish, and so are user-facing strings in the game (e.g. "PAUSA", "Puntuación").

## Running

Open `index.html` directly in a browser, or serve it locally (`python3 -m http.server`) and visit `http://localhost:8000`.

## Architecture

All game logic lives in `game.js` (a single script loaded by `index.html`). It relies on DOM ids defined in `index.html` (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, `skin-select`), so renaming ids requires updating both files.

- **State** is a set of module-level `let` variables (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, ...), reset in `init()`. Restart calls `init()` again.
- **Board** is a `ROWS × COLS` (20 × 10) matrix of ints. `0` is empty, `1–7` index into both `COLORS` and `PIECES`, so the two arrays must stay aligned (index 0 is `null`). Pieces are `{type, shape, x, y}`, with the shape a matrix of its own color index.
- **Game loop**: `loop(ts)` is a `requestAnimationFrame` loop that accumulates `dropAccum` and does gravity once it passes `dropInterval`. Pause and game over stop it with `cancelAnimationFrame(animId)`, and `togglePause`/`init` restart it.
- **Piece lifecycle**: `lockPiece()` → `merge()` → `clearLines()` → `spawn()`. `spawn()` promotes `next` to `current` and ends the game if the new piece collides immediately. `clearLines()` also updates level and `dropInterval`.
- **Rotation** is clockwise only (`rotateCW`) with simple horizontal wall kicks (`[0, -1, 1, -2, 2]`); no SRS tables.
- **Input** is one `keydown` listener at the bottom of `game.js` (arrows, `X`, Space for hard drop, `P` for pause).
- **Rendering** is split into `draw()` (board, ghost piece, current piece) and `drawNext()` (preview canvas). The ghost piece is `ghostY()` drawn with alpha 0.2.
- **Skins** live in the `// ==== Skins ====` section of `game.js`: `SKINS = { retro, neon, pastel, pixel }`, each with `name`, `colors` (9 entries aligned with `PIECES`; retro reuses `COLORS`) and `drawBlock(context, px, py, size, color, alpha)`. `let skin` is the active one and the global `drawBlock()` delegates to it. `applySkin(name)` sets `data-skin` on `<html>`, saves `localStorage['tetris.skin']` and redraws manually (the loop is stopped when paused/game over). Skin `drawBlock`s must leave `shadowBlur = 0` and `globalAlpha = 1` when done. Neon forces a black board via CSS `:root[data-skin="neon"]`.
