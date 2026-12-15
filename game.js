'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Skins: cada una define su paleta (índices alineados con PIECES; 0 = null)
// y su función de dibujo de un bloque.
const SKINS = {
  retro: {
    name: 'Retro',
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#90caf9', '#ffb74d', '#b0bec5'],
    draw: drawRetro,
  },
  neon: {
    name: 'Neon',
    colors: [null, '#00f5ff', '#fff700', '#d400ff', '#39ff14', '#ff073a', '#2979ff', '#ff9100', '#e0e0ff'],
    draw: drawNeon,
  },
  pastel: {
    name: 'Pastel',
    colors: [null, '#a8e6ef', '#fff1b8', '#d9b8f0', '#b9e8c0', '#f7b9bd', '#b8d4f5', '#fcd5a5', '#cfd8dc'],
    draw: drawPastel,
  },
  pixel: {
    name: 'Pixel art',
    colors: [null, '#29b6f6', '#fdd835', '#ab47bc', '#66bb6a', '#ef5350', '#3f51b5', '#fb8c00', '#90a4ae'],
    draw: drawPixel,
  },
};

let skinName = 'retro';
let COLORS = SKINS[skinName].colors;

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
const themeToggle = document.getElementById('theme-toggle');
const pauseMenu = document.getElementById('pause-menu');
const resumeBtn = document.getElementById('resume-btn');
const menuRestartBtn = document.getElementById('menu-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const menuControls = document.getElementById('menu-controls');
const startLevelSel = document.getElementById('start-level');

const MAX_START_LEVEL = 10;
let startLevel = 1; // nivel con el que empieza la próxima partida

const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordsBox = document.getElementById('records');
const recordsList = document.getElementById('records-list');
const recordsExtra = document.getElementById('records-extra');
const resetRecordsBtn = document.getElementById('reset-records-btn');

const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;

const skinSelect = document.getElementById('skin-select');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let started = false, combo = 0, bestComboGame = 0, pendingEntry = null;

function intervalFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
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
    bestComboGame = Math.max(bestComboGame, combo);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + startLevel;
    dropInterval = intervalFor(level);
    updateHUD();
  } else {
    combo = 0;
  }
}

// ---- Records (localStorage) ----
function loadRecords() {
  const empty = { scores: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (!data || !Array.isArray(data.scores)) return empty;
    return {
      scores: data.scores
        .filter(s => s && Number.isFinite(s.score))
        .slice(0, MAX_RECORDS),
      bestCombo: Number(data.bestCombo) || 0,
      maxLines: Number(data.maxLines) || 0,
    };
  } catch (e) { return empty; }
}

function saveRecords(rec) {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(rec)); } catch (e) {}
}

function qualifies(rec, s) {
  return s > 0 && (rec.scores.length < MAX_RECORDS || s > rec.scores[rec.scores.length - 1].score);
}

function renderRecords(rec, highlightIdx = -1, newCombo = false, newLines = false) {
  recordsList.replaceChildren();
  for (let i = 0; i < MAX_RECORDS; i++) {
    const li = document.createElement('li');
    const entry = rec.scores[i];
    const left = document.createElement('span');
    const right = document.createElement('span');
    left.textContent = `${i + 1}. ${entry ? entry.name : '---'}`;
    right.textContent = entry ? entry.score.toLocaleString() : '';
    li.append(left, right);
    if (!entry) li.className = 'empty';
    if (i === highlightIdx) li.className = 'highlight';
    recordsList.appendChild(li);
  }
  recordsExtra.replaceChildren();
  const extras = [
    ['Mejor combo', `x${rec.bestCombo}`, newCombo],
    ['Líneas máx.', rec.maxLines, newLines],
  ];
  for (const [label, value, isNew] of extras) {
    const li = document.createElement('li');
    const a = document.createElement('span');
    const b = document.createElement('span');
    a.textContent = isNew ? `${label} ★ nuevo` : label;
    b.textContent = value;
    li.append(a, b);
    if (isNew) li.className = 'highlight';
    recordsExtra.appendChild(li);
  }
}

function showStart() {
  overlayTitle.textContent = 'TETRIS';
  overlayTitle.style.color = 'var(--accent)';
  overlayScore.textContent = '';
  nameForm.classList.add('hidden');
  recordsBox.classList.remove('hidden');
  restartBtn.textContent = 'Jugar';
  renderRecords(loadRecords());
  overlay.classList.remove('hidden');
}

function submitName(e) {
  e.preventDefault();
  if (!pendingEntry) return;
  const rec = loadRecords();
  const name = nameInput.value.trim().slice(0, 12) || 'Jugador';
  const entry = { name, score: pendingEntry.score, lines: pendingEntry.lines };
  // Inserta tras las puntuaciones iguales o mayores
  let idx = rec.scores.findIndex(s => s.score < entry.score);
  if (idx === -1) idx = rec.scores.length;
  rec.scores.splice(idx, 0, entry);
  rec.scores.length = Math.min(rec.scores.length, MAX_RECORDS);
  saveRecords(rec);
  pendingEntry = null;
  nameForm.classList.add('hidden');
  renderRecords(rec, idx, lastNewCombo, lastNewLines);
  restartBtn.focus();
}

let lastNewCombo = false, lastNewLines = false;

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
  context.save();
  context.globalAlpha = alpha ?? 1;
  SKINS[skinName].draw(context, x * size, y * size, size, COLORS[colorIndex]);
  context.restore();
}

function drawRetro(context, px, py, size, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  context.fillStyle = cssVar('--block-highlight');
  context.fillRect(px + 1, py + 1, size - 2, 4);
}

function drawNeon(context, px, py, size, color) {
  const m = 3; // margen para que el glow no se solape tanto
  context.shadowColor = color;
  context.shadowBlur = 12;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px + m, py + m, size - 2 * m, size - 2 * m);
  context.shadowBlur = 6;
  context.globalAlpha *= 0.35;
  context.fillStyle = color;
  context.fillRect(px + m, py + m, size - 2 * m, size - 2 * m);
}

function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawPastel(context, px, py, size, color) {
  roundRectPath(context, px + 1.5, py + 1.5, size - 3, size - 3, size * 0.28);
  context.fillStyle = color;
  context.fill();
  // brillo suave arriba-izquierda
  roundRectPath(context, px + 5, py + 5, size * 0.4, size * 0.16, size * 0.08);
  context.fillStyle = 'rgba(255, 255, 255, 0.55)';
  context.fill();
}

function drawPixel(context, px, py, size, color) {
  const u = size / 6; // "píxel" del bloque
  context.fillStyle = color;
  context.fillRect(px, py, size, size);
  // bisel: claro arriba/izquierda, oscuro abajo/derecha
  context.fillStyle = 'rgba(255, 255, 255, 0.35)';
  context.fillRect(px, py, size, u);
  context.fillRect(px, py, u, size);
  context.fillStyle = 'rgba(0, 0, 0, 0.35)';
  context.fillRect(px, py + size - u, size, u);
  context.fillRect(px + size - u, py, u, size);
  // textura de tablero de ajedrez en el interior
  context.fillStyle = 'rgba(0, 0, 0, 0.15)';
  for (let i = 1; i < 5; i++)
    for (let j = 1; j < 5; j++)
      if ((i + j) % 2 === 0) context.fillRect(px + i * u, py + j * u, u, u);
  // contorno
  context.strokeStyle = 'rgba(0, 0, 0, 0.6)';
  context.lineWidth = 1;
  context.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);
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

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  pauseMenu.classList.add('hidden');
  restartBtn.classList.remove('hidden');
  overlayTitle.textContent = 'GAME OVER';
  overlayTitle.style.color = '';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  restartBtn.textContent = 'Reiniciar';

  const rec = loadRecords();
  lastNewCombo = bestComboGame > rec.bestCombo;
  lastNewLines = lines > rec.maxLines;
  if (lastNewCombo) rec.bestCombo = bestComboGame;
  if (lastNewLines) rec.maxLines = lines;
  saveRecords(rec);

  recordsBox.classList.remove('hidden');
  if (qualifies(rec, score)) {
    pendingEntry = { score, lines };
    // Vista previa: hueco resaltado donde entrará la puntuación
    let idx = rec.scores.findIndex(s => s.score < score);
    if (idx === -1) idx = rec.scores.length;
    const preview = { ...rec, scores: [...rec.scores] };
    preview.scores.splice(idx, 0, { name: '???', score });
    preview.scores.length = Math.min(preview.scores.length, MAX_RECORDS);
    renderRecords(preview, idx, lastNewCombo, lastNewLines);
    nameInput.value = '';
    nameForm.classList.remove('hidden');
    overlay.classList.remove('hidden');
    nameInput.focus();
  } else {
    pendingEntry = null;
    nameForm.classList.add('hidden');
    renderRecords(rec, -1, lastNewCombo, lastNewLines);
    overlay.classList.remove('hidden');
  }
}

function togglePause() {
  if (gameOver || !started) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    pauseMenu.classList.add('hidden');
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayTitle.style.color = '';
    overlayScore.textContent = '';
    restartBtn.classList.add('hidden');
    pauseMenu.classList.remove('hidden');
    controlsBtn.setAttribute('aria-expanded', 'false');
    menuControls.classList.add('hidden');
    startLevelSel.value = String(startLevel);
    resumeBtn.focus();
    nameForm.classList.add('hidden');
    recordsBox.classList.add('hidden');
    overlay.classList.remove('hidden');
  }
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
  started = true;
  combo = 0;
  bestComboGame = 0;
  pendingEntry = null;
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  paused = false;
  gameOver = false;
  dropInterval = intervalFor(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  restartBtn.classList.remove('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target === nameInput) return; // escribiendo el nombre
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  // Con el menú abierto (o fin de partida) el juego ignora todo input
  if (!started || paused || gameOver) return;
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

function restartGame() {
  // Si hay puntuación sin guardar, se guarda con nombre por defecto
  if (pendingEntry) submitName(new Event('submit'));
  init();
}
restartBtn.addEventListener('click', () => {
  restartGame();
  restartBtn.blur();
});
menuRestartBtn.addEventListener('click', restartGame);
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => {
  const open = menuControls.classList.toggle('hidden') === false;
  controlsBtn.setAttribute('aria-expanded', String(open));
});

for (let i = 1; i <= MAX_START_LEVEL; i++) {
  startLevelSel.add(new Option(String(i), String(i)));
}
startLevelSel.addEventListener('change', () => {
  startLevel = Number(startLevelSel.value);
});
nameForm.addEventListener('submit', submitName);
resetRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los records?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch (err) {}
  lastNewCombo = lastNewLines = false;
  renderRecords(loadRecords());
  resetRecordsBtn.blur();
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

function applySkin(name) {
  if (!SKINS[name]) name = 'retro';
  skinName = name;
  COLORS = SKINS[name].colors;
  document.documentElement.dataset.skin = name;
  skinSelect.value = name;
  try { localStorage.setItem('skin', name); } catch (e) {}
  // El loop se detiene en pausa/game over: redibujar manualmente
  if (current && next) { draw(); drawNext(); }
}

for (const [key, s] of Object.entries(SKINS)) {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = s.name;
  skinSelect.appendChild(opt);
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // evita que las flechas cambien la skin mientras se juega
});

let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('skin') || 'retro'; } catch (e) {}
applySkin(savedSkin);

// Pantalla de inicio: prepara el tablero pero no arranca el loop
init();
cancelAnimationFrame(animId);
started = false;
draw();
showStart();
