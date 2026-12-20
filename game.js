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
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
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
];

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
const comboEl = document.getElementById('combo');
const startScreen = document.getElementById('start-screen');
const startList = document.getElementById('start-list');
const startStats = document.getElementById('start-stats');
const playBtn = document.getElementById('play-btn');
const startResetBtn = document.getElementById('start-reset-btn');
const goRecords = document.getElementById('go-records');
const goMessage = document.getElementById('go-message');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const nameSaveBtn = document.getElementById('name-save-btn');
const goList = document.getElementById('go-list');
const goStats = document.getElementById('go-stats');
const goResetBtn = document.getElementById('go-reset-btn');

let combo = 0, maxCombo = 0; // racha actual y mejor racha de la partida (records)
let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

// Menú de pausa
const pauseMenu = document.getElementById('pause-menu');
const startLevelSel = document.getElementById('start-level');
const controlsList = document.getElementById('controls-list');
let startLevel = 1;        // nivel con el que empieza la próxima partida
const keysDown = new Set(); // teclas físicamente pulsadas ahora mismo
let blockedKeys = new Set(); // teclas ya pulsadas al reanudar: se ignoran sus repeticiones

function levelDropInterval(lv) {
  return Math.max(100, 1000 - (lv - 1) * 90);
}

function themeVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const themeToggle = document.getElementById('theme-toggle');
const themeText = document.getElementById('theme-text');

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('theme', theme); } catch (_) {}
  const isLight = theme === 'light';
  themeToggle.setAttribute('aria-checked', String(isLight));
  themeText.textContent = isLight ? 'Claro' : 'Oscuro';
  // repintar (el bucle no corre en pausa / game over)
  if (board && current && next) { draw(); drawNext(); }
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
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
  // Wall kicks: primero desplazamientos horizontales en la misma fila,
  // luego los mismos con la pieza subida 1 o 2 filas (bloques apilados al lado).
  const dxs = [0, -1, 1, -2, 2];
  const dys = [0, -1, -2];
  for (const dy of dys) {
    for (const dx of dxs) {
      if (!collide(rotated, current.x + dx, current.y + dy)) {
        current.shape = rotated;
        current.x += dx;
        current.y += dy;
        return;
      }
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
    level = startLevel + Math.floor(lines / 10);
    dropInterval = levelDropInterval(level);
    updateHUD();
  }
  return cleared;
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
  merge();
  // combo: bloqueos consecutivos que limpian líneas
  combo = clearLines() ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
  updateHUD();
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
  comboEl.textContent = combo;
}

// ---- Skins / temas visuales ----
const SETTINGS_KEY = 'tetris.settings.v1';

function roundedRectPath(context, x, y, w, h, r) {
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
    get background() { return themeVar('--board-bg'); }, // Retro sigue el tema claro/oscuro
    get grid() { return themeVar('--grid'); },
    palette: COLORS,
    drawBlock(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = themeVar('--block-highlight');
      context.fillRect(px + 1, py + 1, size - 2, 4);
    },
  },
  neon: {
    name: 'Neon',
    background: '#000000',
    grid: '#12121c',
    palette: [null, '#00f0ff', '#fff700', '#d400ff', '#39ff14', '#ff073a', '#4d6bff', '#ff9500', '#ff4fd8'],
    drawBlock(context, px, py, size, color) {
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fillStyle = 'rgba(0,0,0,0.85)';
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.shadowBlur = 0; // evita que el glow contamine lo siguiente
      context.shadowColor = 'transparent';
    },
  },
  pastel: {
    name: 'Pastel',
    background: '#fdf6f0',
    grid: '#efe3da',
    palette: [null, '#a8e6f0', '#fff1a8', '#d9b8f0', '#b8f0c4', '#f7b6bd', '#b5c0f2', '#fcd3a6', '#f7c1dc'],
    drawBlock(context, px, py, size, color) {
      roundedRectPath(context, px + 2, py + 2, size - 4, size - 4, 7);
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.7)';
      context.lineWidth = 1.5;
      context.stroke();
    },
  },
  pixel: {
    name: 'Pixel art',
    background: '#101820',
    grid: '#1a2430',
    palette: [null, '#41c7e8', '#f2d338', '#a050c8', '#58b848', '#d84040', '#4868d8', '#e88830', '#d84a8c'],
    drawBlock(context, px, py, size, color) {
      const u = Math.max(2, Math.floor(size / 6)); // "pixel" del patrón
      context.fillStyle = color;
      context.fillRect(px, py, size, size);
      // textura: damero de píxeles oscuros
      context.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 1; i < 5; i++)
        for (let j = 1; j < 5; j++)
          if ((i + j) % 2 === 0) context.fillRect(px + i * u, py + j * u, u, u);
      // luz arriba/izquierda y sombra abajo/derecha
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.fillRect(px, py, size, u);
      context.fillRect(px, py, u, size);
      context.fillStyle = 'rgba(0,0,0,0.45)';
      context.fillRect(px, py + size - u, size, u);
      context.fillRect(px + size - u, py, u, size);
    },
  },
};

function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; }
  catch (e) { return {}; }
}

function saveSettings(patch) {
  // lee-y-fusiona para no pisar claves de otras funciones
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), ...patch })); }
  catch (e) { /* almacenamiento no disponible */ }
}

let currentSkin = SKINS[loadSettings().skin] ? loadSettings().skin : 'retro';

function applySkin(name) {
  if (!SKINS[name]) return;
  currentSkin = name;
  document.body.dataset.skin = name;
  saveSettings({ skin: name });
  if (current && next) { draw(); drawNext(); } // redibuja sin esperar al bucle (útil en pausa)
}

const skinSelect = document.getElementById('skin-select');
if (skinSelect) {
  skinSelect.value = currentSkin;
  document.body.dataset.skin = currentSkin;
  skinSelect.addEventListener('change', () => {
    applySkin(skinSelect.value);
    skinSelect.blur(); // que las flechas/espacio vuelvan al juego
  });
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const skin = SKINS[currentSkin];
  context.globalAlpha = alpha ?? 1;
  skin.drawBlock(context, x * size, y * size, size, skin.palette[colorIndex]);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = SKINS[currentSkin].grid;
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
  ctx.fillStyle = SKINS[currentSkin].background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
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
  nextCtx.fillStyle = SKINS[currentSkin].background;
  nextCtx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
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
  overlay.classList.remove('hidden');
  showGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    overlay.classList.remove('is-pause');
    if (document.activeElement) document.activeElement.blur();
    blockedKeys = new Set(keysDown);
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    controlsList.classList.add('hidden');
    startLevelSel.value = startLevel;
    overlay.classList.add('is-pause');
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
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
  if (!gameOver && !paused) animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  combo = 0;
  maxCombo = 0;
  goRecords.classList.add('hidden');
  paused = false;
  gameOver = false;
  dropInterval = levelDropInterval(level);
  blockedKeys = new Set(keysDown);
  overlay.classList.remove('is-pause');
  if (document.activeElement) document.activeElement.blur();
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  keysDown.add(e.code);
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  if (paused || gameOver) return;
  if (e.repeat && blockedKeys.has(e.code)) return;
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

document.addEventListener('keyup', e => {
  keysDown.delete(e.code);
  blockedKeys.delete(e.code);
});

// ---- Records (localStorage) ----
const RECORDS_KEY = 'tetris.records.v1';
const MAX_RECORDS = 5;
const MAX_NAME = 12;
let records = loadRecords();
let lastEntry = null; // entrada de la partida actual en el top (para editar su nombre)

function defaultRecords() {
  return { scores: [], bestCombo: 0, maxLines: 0 };
}

function loadRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (!data || typeof data !== 'object') return defaultRecords();
    const scores = (Array.isArray(data.scores) ? data.scores : [])
      .filter(e => e && Number.isFinite(e.score))
      .map(e => ({ name: String(e.name || 'Anónimo').slice(0, MAX_NAME), score: e.score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RECORDS);
    return {
      scores,
      bestCombo: Number.isFinite(data.bestCombo) ? data.bestCombo : 0,
      maxLines: Number.isFinite(data.maxLines) ? data.maxLines : 0,
    };
  } catch (e) {
    return defaultRecords();
  }
}

function saveRecords() {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch (e) { /* almacenamiento no disponible: se ignora */ }
}

function renderRecordList(listEl, highlight) {
  listEl.textContent = '';
  if (!records.scores.length) {
    const empty = document.createElement('p');
    empty.className = 'rec-empty';
    empty.textContent = 'Aún no hay records';
    listEl.appendChild(empty);
    return;
  }
  records.scores.forEach((entry, i) => {
    const row = document.createElement('div');
    row.className = 'rec-row' + (entry === highlight ? ' highlight' : '');
    const pos = document.createElement('span');
    pos.className = 'rec-pos';
    pos.textContent = `${i + 1}.`;
    const name = document.createElement('span');
    name.className = 'rec-name';
    name.textContent = entry.name;
    const pts = document.createElement('span');
    pts.className = 'rec-score';
    pts.textContent = entry.score.toLocaleString();
    row.append(pos, name, pts);
    listEl.appendChild(row);
  });
}

function renderRecordStats(el, newCombo, newLines) {
  el.textContent = '';
  const items = [
    [`Mejor combo: ${records.bestCombo}`, newCombo],
    [`Máx. líneas en una partida: ${records.maxLines}`, newLines],
  ];
  for (const [text, isNew] of items) {
    const p = document.createElement('p');
    p.textContent = text;
    if (isNew) {
      const tag = document.createElement('span');
      tag.className = 'rec-new';
      tag.textContent = ' ¡nuevo!';
      p.appendChild(tag);
    }
    el.appendChild(p);
  }
}

function showStartScreen() {
  gameOver = true; // bloquea teclado y pausa hasta pulsar "Jugar"
  paused = false;
  renderRecordList(startList, null);
  renderRecordStats(startStats, false, false);
  startScreen.classList.remove('hidden');
}

function showGameOverRecords() {
  const newCombo = maxCombo > records.bestCombo;
  const newLines = lines > records.maxLines;
  if (newCombo) records.bestCombo = maxCombo;
  if (newLines) records.maxLines = lines;

  // posición: los empates quedan por detrás de la puntuación ya guardada
  const rank = records.scores.filter(e => e.score >= score).length;
  lastEntry = null;
  if (score > 0 && rank < MAX_RECORDS) {
    lastEntry = { name: 'Anónimo', score };
    records.scores.splice(rank, 0, lastEntry);
    records.scores.length = Math.min(records.scores.length, MAX_RECORDS);
    goMessage.textContent = `¡Entras en el Top 5! Puesto #${rank + 1}`;
    nameInput.value = '';
    nameForm.classList.remove('hidden');
  } else {
    goMessage.textContent = '';
    nameForm.classList.add('hidden');
  }
  saveRecords();
  renderRecordList(goList, lastEntry);
  renderRecordStats(goStats, newCombo, newLines);
  goRecords.classList.remove('hidden');
  if (lastEntry) nameInput.focus();
}

function updateEntryName() {
  if (!lastEntry) return;
  lastEntry.name = nameInput.value.trim().slice(0, MAX_NAME) || 'Anónimo';
  saveRecords();
  renderRecordList(goList, lastEntry);
}

function resetRecords() {
  if (!confirm('¿Seguro que quieres borrar todos los records?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch (e) { /* ignorar */ }
  records = defaultRecords();
  lastEntry = null;
  nameForm.classList.add('hidden');
  goMessage.textContent = '';
  renderRecordList(startList, null);
  renderRecordList(goList, null);
  renderRecordStats(startStats, false, false);
  renderRecordStats(goStats, false, false);
}

nameInput.addEventListener('input', updateEntryName);
nameInput.addEventListener('keydown', e => {
  e.stopPropagation(); // que las teclas del juego no actúen mientras se escribe
  if (e.key === 'Enter') nameSaveBtn.click();
});
nameSaveBtn.addEventListener('click', () => {
  updateEntryName();
  nameForm.classList.add('hidden');
  restartBtn.focus();
});
playBtn.addEventListener('click', () => {
  startScreen.classList.add('hidden');
  init();
});
startResetBtn.addEventListener('click', resetRecords);
goResetBtn.addEventListener('click', resetRecords);

restartBtn.addEventListener('click', init);
document.getElementById('resume-btn').addEventListener('click', togglePause);
document.getElementById('pause-restart-btn').addEventListener('click', init);
document.getElementById('controls-btn').addEventListener('click', () => {
  controlsList.classList.toggle('hidden');
});
startLevelSel.addEventListener('change', () => {
  startLevel = parseInt(startLevelSel.value, 10) || 1;
});

themeToggle.addEventListener('click', () => {
  setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  themeToggle.blur(); // evitar que Space/Enter vuelvan a activar el botón
});

let savedTheme = null;
try { savedTheme = localStorage.getItem('theme'); } catch (_) {}
setTheme(savedTheme === 'light' ? 'light' : 'dark');


showStartScreen();
