'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#b0bec5', // Tuerca - gris acero
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // Tuerca (3x3 con hueco)
];

// Cada skin define su paleta (alineada con PIECES, índice 0 = null) y su función de dibujo de bloque.
const SKINS = {
  retro: {
    colors: COLORS,
    draw(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = cssVar('--block-highlight');
      context.fillRect(px + 1, py + 1, size - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#00ff66', '#ff2255', '#2a6bff', '#ff8800', '#c8d6e5'],
    draw(context, px, py, size, color) {
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fillStyle = color + '33';
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.shadowBlur = 0;
      context.shadowColor = 'transparent';
    },
  },
  pastel: {
    colors: [null, '#a8e6ef', '#fff1b8', '#d9b8e6', '#bfe8c3', '#f4b8b8', '#bcd9f5', '#ffd9a8', '#d5dde2'],
    draw(context, px, py, size, color) {
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(px + 1, py + 1, size - 2, size - 2, 8);
      context.fill();
      context.fillStyle = 'rgba(255, 255, 255, 0.45)';
      context.beginPath();
      context.roundRect(px + 4, py + 4, size - 8, 5, 3);
      context.fill();
    },
  },
  pixel: {
    colors: COLORS,
    draw(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // textura: cuadrícula de "píxeles" alternando claro/oscuro
      const p = Math.max(2, Math.floor(size / 6));
      for (let yy = 0; yy < size - 2; yy += p) {
        for (let xx = 0; xx < size - 2; xx += p) {
          if (((xx + yy) / p) % 2 === 0) continue;
          context.fillStyle = 'rgba(0, 0, 0, 0.18)';
          context.fillRect(px + 1 + xx, py + 1 + yy, Math.min(p, size - 2 - xx), Math.min(p, size - 2 - yy));
        }
      }
      context.fillStyle = 'rgba(255, 255, 255, 0.35)';
      context.fillRect(px + 1, py + 1, size - 2, p);
      context.fillRect(px + 1, py + 1, p, size - 2);
      context.fillStyle = 'rgba(0, 0, 0, 0.45)';
      context.fillRect(px + 1, py + size - 1 - p, size - 2, p);
      context.fillRect(px + size - 1 - p, py + 1, p, size - 2);
    },
  },
};
let skinName = 'retro';

const NUT = 8;
const NUT_CHANCE = 0.1; // probabilidad de que salga la tuerca (reto)

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const pauseMenu = document.getElementById('pause-menu');
const pauseMain = document.getElementById('pause-main');
const pauseControls = document.getElementById('pause-controls');
const startLevelSel = document.getElementById('start-level');

const skinSelect = document.getElementById('skin-select');
const themeToggle = document.getElementById('theme-toggle');

let startLevel = 1;
const recordsList = document.getElementById('records-list');
const overlayRecords = document.getElementById('overlay-records');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordMsg = document.getElementById('record-msg');

const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;
let records = { top: [], bestCombo: 0, bestLines: 0 };
let combo, maxCombo, pendingIndex;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function loadRecords() {
  try {
    const d = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (d && Array.isArray(d.top)) {
      records = {
        top: d.top.filter(e => e && Number.isFinite(e.score)).slice(0, MAX_RECORDS),
        bestCombo: Number(d.bestCombo) || 0,
        bestLines: Number(d.bestLines) || 0,
      };
    }
  } catch (e) {}
}

function saveRecords() {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (e) {}
}

// Posición (0-based) que ocuparía la puntuación en el top, o -1 si no entra
function recordPosition(s) {
  if (s <= 0) return -1;
  const pos = records.top.findIndex(e => s > e.score);
  if (pos !== -1) return pos;
  return records.top.length < MAX_RECORDS ? records.top.length : -1;
}

function renderRecords(listEl, highlight) {
  listEl.replaceChildren();
  if (!records.top.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Sin records todavía';
    listEl.appendChild(li);
  }
  records.top.forEach((e, i) => {
    const li = document.createElement('li');
    if (i === highlight) li.className = 'highlight';
    const n = document.createElement('span');
    n.textContent = e.name;
    const s = document.createElement('span');
    s.textContent = e.score.toLocaleString();
    li.append(n, s);
    listEl.appendChild(li);
  });
  bestComboEl.textContent = records.bestCombo;
  bestLinesEl.textContent = records.bestLines;
}

function renderAllRecords(highlight = -1) {
  renderRecords(recordsList, highlight);
  renderRecords(overlayRecords, highlight);
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.random() < NUT_CHANCE ? NUT : Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + startLevel;
    dropInterval = intervalForLevel(level);
    updateHUD();
  } else {
    combo = 0;
  }
}

function intervalForLevel(lv) {
  return Math.max(100, 1000 - (lv - 1) * 90);
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  if (gameOver) return;
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const skin = SKINS[skinName];
  context.globalAlpha = alpha ?? 1;
  skin.draw(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = cssVar('--grid');
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function finishRecords() {
  let changed = false;
  const comboBeaten = maxCombo > records.bestCombo;
  const linesBeaten = lines > records.bestLines;
  if (comboBeaten) { records.bestCombo = maxCombo; changed = true; }
  if (linesBeaten) { records.bestLines = lines; changed = true; }
  if (changed) saveRecords();
  pendingIndex = recordPosition(score);
  if (pendingIndex !== -1) {
    recordMsg.textContent = `¡Nuevo record! Puesto ${pendingIndex + 1}`;
    nameForm.classList.remove('hidden');
    try { nameInput.value = localStorage.getItem('tetris-name') || ''; } catch (e) {}
    renderAllRecords();
    nameInput.focus();
  } else {
    nameForm.classList.add('hidden');
    renderAllRecords();
  }
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  pauseMenu.classList.add('hidden');
  restartBtn.classList.remove('hidden');
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  finishRecords();
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    pauseMenu.classList.add('hidden');
    if (document.activeElement) document.activeElement.blur(); // evita que Espacio active un botón
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    restartBtn.classList.add('hidden');
    showPauseView(false);
    startLevelSel.value = String(startLevel);
    pauseMenu.classList.remove('hidden');
    overlay.classList.remove('hidden');
  }
}

function showPauseView(controls) {
  pauseMain.classList.toggle('hidden', controls);
  pauseControls.classList.toggle('hidden', !controls);
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  // endGame() puede haberse llamado durante este frame (vía spawn):
  // no reprogramar el loop o el juego sigue generando piezas.
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  paused = false;
  gameOver = false;
  combo = 0;
  maxCombo = 0;
  nameForm.classList.add('hidden');
  dropInterval = intervalForLevel(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  restartBtn.classList.remove('hidden');
  if (document.activeElement) document.activeElement.blur();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return; // escribiendo el nombre
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
document.getElementById('resume-btn').addEventListener('click', togglePause);
document.getElementById('pause-restart-btn').addEventListener('click', init);
document.getElementById('controls-btn').addEventListener('click', () => showPauseView(true));
document.getElementById('controls-back-btn').addEventListener('click', () => showPauseView(false));
startLevelSel.addEventListener('change', () => { startLevel = parseInt(startLevelSel.value, 10) || 1; });

function applySkin(name) {
  if (!SKINS[name]) name = 'retro';
  skinName = name;
  document.documentElement.dataset.skin = name;
  skinSelect.value = name;
  try { localStorage.setItem('skin', name); } catch (e) {}
  // El loop se detiene en pausa/game over: redibujar manualmente
  if (current && next) { draw(); drawNext(); }
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // evita que las flechas cambien la skin mientras se juega
});

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!gameOver || pendingIndex === -1) return;
  const name = nameInput.value.trim().slice(0, 12) || 'Anónimo';
  try { localStorage.setItem('tetris-name', name); } catch (err) {}
  // recalcular posición por si cambió algo; insertar y recortar
  const pos = Math.max(0, recordPosition(score));
  records.top.splice(pos, 0, { name, score });
  records.top = records.top.slice(0, MAX_RECORDS);
  saveRecords();
  pendingIndex = -1;
  nameForm.classList.add('hidden');
  renderAllRecords(pos);
  restartBtn.focus();
});

document.getElementById('reset-records-btn').addEventListener('click', e => {
  e.currentTarget.blur();
  if (!confirm('¿Borrar todos los records?')) return;
  records = { top: [], bestCombo: 0, bestLines: 0 };
  try { localStorage.removeItem(RECORDS_KEY); } catch (err) {}
  renderAllRecords();
});

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeToggle.textContent = theme === 'light' ? '🌙 Oscuro' : '☀️ Claro';
  try { localStorage.setItem('theme', theme); } catch (e) {}
  // El loop se detiene en pausa/game over: redibujar manualmente
  if (current && next) { draw(); drawNext(); }
}

themeToggle.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  themeToggle.blur(); // evita que Espacio/flechas accionen el botón
});

let savedTheme = 'dark';
try { if (localStorage.getItem('theme') === 'light') savedTheme = 'light'; } catch (e) {}
document.documentElement.dataset.theme = savedTheme;
themeToggle.textContent = savedTheme === 'light' ? '🌙 Oscuro' : '☀️ Claro';

let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('skin') || 'retro'; } catch (e) {}
if (!SKINS[savedSkin]) savedSkin = 'retro';
skinName = savedSkin;
document.documentElement.dataset.skin = savedSkin;
skinSelect.value = savedSkin;

loadRecords();
renderAllRecords();
init();
