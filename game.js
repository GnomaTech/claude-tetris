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

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let combo = 0, maxCombo = 0;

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
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.max(gameStartLevel, Math.floor(lines / 10) + 1);
    dropInterval = intervalForLevel(level);
    updateHUD();
    combo++;
    if (combo > maxCombo) maxCombo = combo;
  } else {
    combo = 0;
  }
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

// ==== Skins ====
// Cada skin: name, colors (alineado con PIECES, índice 0 = null) y drawBlock(context, px, py, size, color, alpha)

// Aclara (amt > 0) u oscurece (amt < 0) un color #rrggbb
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const ch = v => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

// Rectángulo redondeado con arcTo
function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

const SKINS = {
  retro: {
    name: 'Retro',
    colors: COLORS,
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // highlight
      context.fillStyle = cssVar('--block-highlight');
      context.fillRect(px + 1, py + 1, size - 2, 4);
      context.globalAlpha = 1;
    },
  },
  neon: {
    name: 'Neon',
    colors: [
      null,
      '#00f0ff', // I
      '#ffee00', // O
      '#d500f9', // T
      '#39ff14', // S
      '#ff1744', // Z
      '#2979ff', // J
      '#ff9100', // L
      '#e0e0e0', // Tuerca
    ],
    drawBlock(context, px, py, size, color, alpha) {
      context.save();
      context.globalAlpha = alpha;
      context.shadowColor = color;
      context.shadowBlur = 14;
      context.fillStyle = color;
      context.globalAlpha = alpha * 0.25; // relleno tenue
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.globalAlpha = alpha;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.restore();
    },
  },
  pastel: {
    name: 'Pastel',
    colors: [
      null,
      '#a8e6ef', // I
      '#fff1b8', // O
      '#d7b8f0', // T
      '#b8e6c1', // S
      '#f5b5b5', // Z
      '#b5d3f5', // J
      '#fcd4a8', // L
      '#cfd8dc', // Tuerca
    ],
    drawBlock(context, px, py, size, color, alpha) {
      const r = size / 5;
      context.globalAlpha = alpha;
      roundRectPath(context, px + 1.5, py + 1.5, size - 3, size - 3, r);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = shade(color, -0.15);
      context.lineWidth = 1.5;
      context.stroke();
      context.globalAlpha = 1;
    },
  },
  pixel: {
    name: 'Pixel art',
    colors: [
      null,
      '#29b6f6', // I
      '#fdd835', // O
      '#ab47bc', // T
      '#66bb6a', // S
      '#ef5350', // Z
      '#5c6bc0', // J
      '#ff9800', // L
      '#90a4ae', // Tuerca
    ],
    drawBlock(context, px, py, size, color, alpha) {
      const x = px + 1, y = py + 1, s = size - 2;
      const b = Math.max(2, Math.round(size / 12)); // grosor del bisel
      const u = Math.max(2, Math.round(size / 10)); // tamaño del "píxel" de textura
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(x, y, s, s);
      // bisel oscuro abajo/derecha
      context.fillStyle = shade(color, -0.35);
      context.fillRect(x, y + s - b, s, b);
      context.fillRect(x + s - b, y, b, s);
      // bisel claro arriba/izquierda
      context.fillStyle = shade(color, 0.5);
      context.fillRect(x, y, s - b, b);
      context.fillRect(x, y, b, s - b);
      // damero de píxeles claros en el interior
      context.fillStyle = shade(color, 0.25);
      const lo = b + u, hi = s - b - u;
      for (let j = lo, row = 0; j < hi; j += u, row++)
        for (let i = lo + (row % 2) * u; i < hi; i += u * 2)
          context.fillRect(x + i, y + j, Math.min(u, hi - i), Math.min(u, hi - j));
      context.globalAlpha = 1;
    },
  },
};

let skin = SKINS.retro;
const skinSelect = document.getElementById('skin-select');

function applySkin(name) {
  if (!Object.hasOwn(SKINS, name)) name = 'retro';
  skin = SKINS[name];
  document.documentElement.dataset.skin = name;
  skinSelect.value = name;
  try { localStorage.setItem('tetris.skin', name); } catch (e) {}
  // El loop se detiene en pausa/game over: redibujar manualmente
  if (current && next) { draw(); drawNext(); }
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // evita que flechas/Espacio cambien el selector
});

// Si el select conserva el foco (p. ej. tras Esc), soltarlo antes de que las teclas de juego lo cambien
document.addEventListener('keydown', e => {
  if (document.activeElement === skinSelect && e.code !== 'Tab') skinSelect.blur();
});

let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('tetris.skin') || 'retro'; } catch (e) {}
applySkin(savedSkin);
// ==== Fin Skins ====

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex], alpha ?? 1);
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
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  setPauseMenu(false);
  overlay.classList.remove('hidden');
  showGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
  setPauseMenu(paused);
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
  if (pendingRecord) saveNewRecord(); // no perder un récord al reiniciar sin guardar
  board = createBoard();
  score = 0;
  lines = 0;
  gameStartLevel = startLevel; // el ajuste del menú no afecta a la partida en curso
  level = gameStartLevel;
  paused = false;
  gameOver = false;
  dropInterval = intervalForLevel(level);
  combo = 0;
  maxCombo = 0;
  hideGameOverRecords();
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  setPauseMenu(false);
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  // Tras reanudar, ignorar repeticiones de una tecla mantenida
  if (e.repeat && ignoreRepeat) return;
  if (!e.repeat) ignoreRepeat = false;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat && e.target.tagName !== 'SELECT') togglePause();
    return;
  }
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

// ==== Menú de pausa ====
const pauseMenu = document.getElementById('pause-menu');
const pauseResumeBtn = document.getElementById('pause-resume');
const pauseRestartBtn = document.getElementById('pause-restart');
const pauseControlsBtn = document.getElementById('pause-controls-btn');
const pauseControls = document.getElementById('pause-controls');
const pauseLevelSel = document.getElementById('pause-level');

function intervalForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

let ignoreRepeat = false;
let gameStartLevel = 1;
let startLevel = 1;
try {
  const saved = parseInt(localStorage.getItem('tetris.startLevel'), 10);
  if (saved >= 1 && saved <= 10) startLevel = saved;
} catch (e) {}
pauseLevelSel.value = String(startLevel);

// Muestra u oculta el menú de pausa dentro del overlay
function setPauseMenu(on) {
  const wasOn = overlay.classList.contains('is-paused');
  overlay.classList.toggle('is-paused', on);
  if (on) {
    pauseLevelSel.value = String(startLevel);
    pauseResumeBtn.focus();
  } else {
    pauseControls.classList.add('hidden');
    pauseControlsBtn.setAttribute('aria-expanded', 'false');
    if (wasOn) {
      if (document.activeElement) document.activeElement.blur();
      ignoreRepeat = true;
    }
  }
}

pauseResumeBtn.addEventListener('click', togglePause);
pauseRestartBtn.addEventListener('click', init);
pauseControlsBtn.addEventListener('click', () => {
  const hidden = pauseControls.classList.toggle('hidden');
  pauseControlsBtn.setAttribute('aria-expanded', String(!hidden));
});
pauseLevelSel.addEventListener('change', () => {
  startLevel = parseInt(pauseLevelSel.value, 10) || 1;
  try { localStorage.setItem('tetris.startLevel', String(startLevel)); } catch (e) {}
});


// ==== Records ====
const RECORDS_KEY = 'tetris.records';
const NAME_KEY = 'tetris.lastName';
const MAX_RECORDS = 5;

const startScreen = document.getElementById('start-screen');
const startRecords = document.getElementById('start-records');
const startBtn = document.getElementById('start-btn');
const startResetBtn = document.getElementById('records-reset-start');
const overRecordsBox = document.getElementById('overlay-records');
const recordsNewBox = document.getElementById('records-new');
const recordsName = document.getElementById('records-name');
const recordsSaveBtn = document.getElementById('records-save');
const overRecords = document.getElementById('records-over');
const overResetBtn = document.getElementById('records-reset-over');

let started = false;
let pendingRecord = false; // hay un récord por guardar en el game over

function loadRecords() {
  const rec = { scores: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (data && typeof data === 'object') {
      if (Array.isArray(data.scores)) {
        rec.scores = data.scores
          .filter(s => s && typeof s.score === 'number' && isFinite(s.score))
          .map(s => ({
            name: String(s.name || 'Jugador').slice(0, 12),
            score: s.score,
            lines: Number(s.lines) || 0,
            level: Number(s.level) || 1,
            date: String(s.date || ''),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_RECORDS);
      }
      rec.bestCombo = Number(data.bestCombo) || 0;
      rec.maxLines = Number(data.maxLines) || 0;
    }
  } catch (e) {}
  return rec;
}

function saveRecords(rec) {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(rec)); } catch (e) {}
}

function renderRecords(container, rec, highlight) {
  container.textContent = '';
  if (!rec.scores.length) {
    const p = document.createElement('p');
    p.className = 'records-empty';
    p.textContent = 'Aún no hay récords';
    container.appendChild(p);
  } else {
    const table = document.createElement('table');
    table.className = 'records-table';
    rec.scores.forEach((s, i) => {
      const tr = document.createElement('tr');
      if (highlight && s.date === highlight.date && s.score === highlight.score && s.name === highlight.name) {
        tr.className = 'records-highlight';
      }
      [`${i + 1}.`, s.name, s.score.toLocaleString(), `${s.lines} L`].forEach(t => {
        const td = document.createElement('td');
        td.textContent = t;
        tr.appendChild(td);
      });
      table.appendChild(tr);
    });
    container.appendChild(table);
  }
  const stats = document.createElement('p');
  stats.className = 'records-stats';
  stats.textContent = `Mejor combo: ${rec.bestCombo} · Líneas máx: ${rec.maxLines}`;
  container.appendChild(stats);
}

function startGame() {
  started = true;
  startScreen.classList.add('hidden');
  init();
}

function showStartScreen() {
  started = false;
  gameOver = true; // bloquea las teclas de juego hasta pulsar Jugar
  renderRecords(startRecords, loadRecords());
  startScreen.classList.remove('hidden');
}

function showGameOverRecords() {
  const rec = loadRecords();
  rec.bestCombo = Math.max(rec.bestCombo, maxCombo);
  rec.maxLines = Math.max(rec.maxLines, lines);
  const last = rec.scores[MAX_RECORDS - 1];
  pendingRecord = score > 0 && (rec.scores.length < MAX_RECORDS || score > last.score);
  saveRecords(rec);
  renderRecords(overRecords, rec);
  overRecordsBox.classList.remove('hidden');
  recordsNewBox.classList.toggle('hidden', !pendingRecord);
  if (pendingRecord) {
    let name = 'Jugador';
    try { name = localStorage.getItem(NAME_KEY) || name; } catch (e) {}
    recordsName.value = name.slice(0, 12);
    recordsName.focus();
    recordsName.select();
  }
}

function hideGameOverRecords() {
  pendingRecord = false;
  overRecordsBox.classList.add('hidden');
  recordsNewBox.classList.add('hidden');
}

function saveNewRecord() {
  if (!pendingRecord) return;
  pendingRecord = false;
  const name = recordsName.value.trim().slice(0, 12) || 'Jugador';
  try { localStorage.setItem(NAME_KEY, name); } catch (e) {}
  const rec = loadRecords();
  const entry = { name, score, lines, level, date: new Date().toISOString() };
  rec.scores.push(entry);
  rec.scores.sort((a, b) => b.score - a.score); // estable: empates quedan detrás
  rec.scores = rec.scores.slice(0, MAX_RECORDS);
  rec.bestCombo = Math.max(rec.bestCombo, maxCombo);
  rec.maxLines = Math.max(rec.maxLines, lines);
  saveRecords(rec);
  recordsNewBox.classList.add('hidden');
  renderRecords(overRecords, rec, entry);
  renderRecords(startRecords, rec);
  restartBtn.focus();
}

function resetRecords() {
  if (!confirm('¿Borrar todos los récords?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch (e) {}
  const rec = loadRecords();
  renderRecords(startRecords, rec);
  renderRecords(overRecords, rec);
}

startBtn.addEventListener('click', startGame);
recordsSaveBtn.addEventListener('click', saveNewRecord);
recordsName.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); saveNewRecord(); }
});
[startResetBtn, overResetBtn].forEach(b => b.addEventListener('click', () => {
  resetRecords();
  b.blur();
}));

document.addEventListener('keydown', e => {
  if (e.code === 'Enter' && !started && !e.repeat && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    startGame();
  }
});

showStartScreen();
