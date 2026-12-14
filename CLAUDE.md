# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Tetris in vanilla JavaScript + HTML5 Canvas + CSS. No dependencies, no build step, no tests, no linter. The README is in Spanish, and so are user-facing strings in the game (e.g. "PAUSA", "Puntuación").

## Running

Open `index.html` directly in a browser, or serve it locally (`python3 -m http.server`) and visit `http://localhost:8000`.

## Architecture

All game logic lives in `game.js` (a single script loaded by `index.html`). It relies on DOM ids defined in `index.html` (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, plus the `pause-*` ids of the pause menu: `pause-menu`, `pause-resume`, `pause-restart`, `pause-controls-btn`, `pause-controls`, `pause-level`, and the records ids `start-screen`, `start-records`, `start-btn`, `records-reset-start`, `overlay-records`, `records-new`, `records-name`, `records-save`, `records-over`, `records-reset-over`, and `skin-select`), so renaming ids requires updating both files.

- **State** is a set of module-level `let` variables (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, ...), reset in `init()`. Restart calls `init()` again.
- **Board** is a `ROWS × COLS` (20 × 10) matrix of ints. `0` is empty, `1–7` index into both `COLORS` and `PIECES`, so the two arrays must stay aligned (index 0 is `null`). Pieces are `{type, shape, x, y}`, with the shape a matrix of its own color index.
- **Game loop**: `loop(ts)` is a `requestAnimationFrame` loop that accumulates `dropAccum` and does gravity once it passes `dropInterval`. Pause and game over stop it with `cancelAnimationFrame(animId)`, and `togglePause`/`init` restart it.
- **Piece lifecycle**: `lockPiece()` → `merge()` → `clearLines()` → `spawn()`. `spawn()` promotes `next` to `current` and ends the game if the new piece collides immediately. `clearLines()` also updates level and `dropInterval`.
- **Rotation** is clockwise only (`rotateCW`) with simple horizontal wall kicks (`[0, -1, 1, -2, 2]`); no SRS tables.
- **Input** is one `keydown` listener at the bottom of `game.js` (arrows, `X`, Space for hard drop, `P`/`Escape` for pause). While paused, game keys are ignored; after resuming, `ignoreRepeat` drops held-key `keydown` repeats until a fresh keydown.
- **Pause menu** lives in the `// ==== Menú de pausa ====` section of `game.js`: `setPauseMenu(on)` toggles the `is-paused` class on `#overlay`. `startLevel` (persisted in `localStorage['tetris.startLevel']`, 1–10) is used by `init()` and `clearLines()`; `intervalForLevel(level)` computes gravity.
- **Start flow and records** live in the `// ==== Records ====` section at the end of `game.js`. The game no longer auto-starts: the file ends with `showStartScreen()`, which sets `gameOver = true` (blocking game keys) and shows `#start-screen`; Jugar/Enter calls `startGame()` → `init()`. `endGame()` calls `showGameOverRecords()` and `init()` calls `hideGameOverRecords()`. Records are stored in `localStorage['tetris.records']` as `{scores: [{name, score, lines, level, date}], bestCombo, maxLines}` (Top 5, validated in `loadRecords()`); the last player name in `tetris.lastName`. `combo`/`maxCombo` are updated in `clearLines()`. The global `keydown` handler ignores events from `input`/`select`/`textarea`. Names are rendered with `textContent` only.
- **Rendering** is split into `draw()` (board, ghost piece, current piece) and `drawNext()` (preview canvas). The ghost piece is `ghostY()` drawn with alpha 0.2.
- **Skins** live in the `// ==== Skins ====` section of `game.js`: `SKINS = { retro, neon, pastel, pixel }`, each with `name`, `colors` (9 entries aligned with `PIECES`; retro reuses `COLORS`) and `drawBlock(context, px, py, size, color, alpha)`. `let skin` is the active one and the global `drawBlock()` delegates to it. `applySkin(name)` sets `data-skin` on `<html>`, saves `localStorage['tetris.skin']` and redraws manually (the loop is stopped when paused/game over). Skin `drawBlock`s must leave `shadowBlur = 0` and `globalAlpha = 1` when done. Neon forces a black board via CSS `:root[data-skin="neon"]`.
