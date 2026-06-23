/*
 * Pac-Man — web clone
 *
 * Ported from the original C++/OpenGL(GLUT) implementation (assign10.cpp by
 * Patricia Terol). The maze collision grid, the four ghost colours and their
 * start positions are taken directly from the original. Movement, rendering
 * and the power-pellet / frightened mechanics are re-implemented for the
 * browser using the Canvas 2D API and requestAnimationFrame.
 */

(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------
  const COLS = 15;
  const ROWS = 15;
  const TILE = 40;                 // pixels per grid square
  const WIDTH = COLS * TILE;       // 600
  const HEIGHT = ROWS * TILE;      // 600

  const PAC_SPEED = 4;             // px/frame (divides TILE so we land on centres)
  const GHOST_SPEED = 4;
  const GHOST_FRIGHT_SPEED = 2;

  const FRIGHT_MS = 7000;          // frightened duration after a power pellet
  const FRIGHT_BLINK_MS = 2000;    // start blinking this long before it ends
  const START_LIVES = 3;

  // Maze collision grid, exactly as in the C++ `bitmap` (1 = wall, 0 = open).
  // In the original, collision is indexed bitmap[x][y], so each inner array
  // below is a COLUMN. We transpose into walls[y][x] for natural rendering.
  const STORED = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,1,1,1,1,0,1,1,0,1,1,1,0,1],
    [1,0,0,0,0,1,0,1,0,0,0,0,1,0,1],
    [1,0,1,1,0,0,0,0,0,1,1,0,0,0,1],
    [1,0,0,1,1,0,1,1,1,1,0,0,1,0,1],
    [1,1,0,0,0,0,1,0,1,1,0,1,1,0,1],
    [1,1,1,1,1,0,0,0,1,0,0,0,0,0,1],
    [1,1,0,0,0,0,1,0,1,1,0,1,1,0,1],
    [1,0,0,1,1,0,1,1,1,1,0,0,1,0,1],
    [1,0,1,1,0,0,0,0,0,1,1,0,0,0,1],
    [1,0,0,0,0,1,0,1,0,0,0,0,1,0,1],
    [1,0,1,1,1,1,0,1,1,0,1,1,1,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  ];

  // walls[row][col]  (row = y, col = x)
  const walls = [];
  for (let y = 0; y < ROWS; y++) {
    const row = [];
    for (let x = 0; x < COLS; x++) row.push(STORED[x][y]);
    walls.push(row);
  }

  // Ghost colours + start tiles, straight from the original.
  const GHOST_DEFS = [
    { color: '#00ffff', col: 10, row: 8 },  // cyan
    { color: '#ff0000', col: 13, row: 1 },  // red
    { color: '#ff33b1', col: 4,  row: 6 },  // magenta
    { color: '#ff4d00', col: 2,  row: 13 }, // orange
  ];

  // Four power pellets (corners + centre); rest are normal pellets.
  const POWER_TILES = [[13, 1], [1, 13], [13, 13], [7, 7]];

  const DIRS = {
    left:  { x: -1, y: 0 },
    right: { x: 1,  y: 0 },
    up:    { x: 0,  y: -1 },
    down:  { x: 0,  y: 1 },
  };

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const isWall = (col, row) =>
    col < 0 || col >= COLS || row < 0 || row >= ROWS || walls[row][col] === 1;

  const centerOf = (n) => n * TILE + TILE / 2;
  const tileOf = (px) => Math.floor(px / TILE);

  // An entity sits on a tile centre when both axes align to the grid.
  const atCenter = (e) =>
    (e.x - TILE / 2) % TILE === 0 && (e.y - TILE / 2) % TILE === 0;

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const scoreEl = document.getElementById('score');
  const livesEl = document.getElementById('lives');

  let pellets;          // Map "col,row" -> 'dot' | 'power'
  let pelletCount;
  let pacman;
  let ghosts;
  let score;
  let lives;
  let state;            // 'start' | 'playing' | 'gameover' | 'win'
  let frightUntil = 0;  // timestamp; ghosts frightened while now < this
  let mouth = 0;        // pacman mouth animation phase

  function buildPellets() {
    pellets = new Map();
    pelletCount = 0;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (!isWall(col, row)) {
          pellets.set(`${col},${row}`, 'dot');
          pelletCount++;
        }
      }
    }
    for (const [c, r] of POWER_TILES) {
      if (pellets.has(`${c},${r}`)) pellets.set(`${c},${r}`, 'power');
    }
  }

  function makeEntity(col, row, speed) {
    return { x: centerOf(col), y: centerOf(row), dir: { x: 0, y: 0 }, speed };
  }

  function resetPositions() {
    pacman = makeEntity(1, 1, PAC_SPEED);
    pacman.dir = { ...DIRS.right };
    pacman.want = { ...DIRS.right };
    ghosts = GHOST_DEFS.map((g) => {
      const e = makeEntity(g.col, g.row, GHOST_SPEED);
      e.color = g.color;
      e.home = { col: g.col, row: g.row };
      e.dir = randomDir(e);
      return e;
    });
    // Pac-Man eats the pellet he starts on.
    eatPelletAt(1, 1);
  }

  function newGame() {
    buildPellets();
    score = 0;
    lives = START_LIVES;
    frightUntil = 0;
    resetPositions();
    state = 'playing';
    updateHud();
  }

  function updateHud() {
    scoreEl.textContent = `Score: ${score}`;
    livesEl.textContent = `Lives: ${'◉ '.repeat(Math.max(0, lives)).trim() || '0'}`;
  }

  function eatPelletAt(col, row) {
    const key = `${col},${row}`;
    const kind = pellets.get(key);
    if (!kind) return;
    pellets.delete(key);
    pelletCount--;
    if (kind === 'power') {
      score += 50;
      frightUntil = performance.now() + FRIGHT_MS;
    } else {
      score += 10;
    }
    if (pelletCount <= 0) state = 'win';
    updateHud();
  }

  const frightened = () => performance.now() < frightUntil;

  // ---------------------------------------------------------------------------
  // Movement
  // ---------------------------------------------------------------------------
  function canEnter(e, dir) {
    const col = tileOf(e.x);
    const row = tileOf(e.y);
    return !isWall(col + dir.x, row + dir.y);
  }

  function randomDir(e) {
    const opts = Object.values(DIRS).filter((d) => canEnter(e, d));
    if (opts.length === 0) return { x: 0, y: 0 };
    return { ...opts[Math.floor(Math.random() * opts.length)] };
  }

  function movePacman() {
    if (atCenter(pacman)) {
      if (canEnter(pacman, pacman.want)) pacman.dir = { ...pacman.want };
      if (!canEnter(pacman, pacman.dir)) pacman.dir = { x: 0, y: 0 };
      eatPelletAt(tileOf(pacman.x), tileOf(pacman.y));
    }
    pacman.x += pacman.dir.x * pacman.speed;
    pacman.y += pacman.dir.y * pacman.speed;
  }

  function moveGhost(g) {
    g.speed = frightened() ? GHOST_FRIGHT_SPEED : GHOST_SPEED;
    if (atCenter(g)) {
      // Choose a new direction at intersections; avoid reversing unless forced.
      const reverse = { x: -g.dir.x, y: -g.dir.y };
      let opts = Object.values(DIRS).filter(
        (d) => canEnter(g, d) && !(d.x === reverse.x && d.y === reverse.y)
      );
      if (opts.length === 0) opts = Object.values(DIRS).filter((d) => canEnter(g, d));
      // Keep going straight sometimes; otherwise pick randomly at the junction.
      const straightOk = canEnter(g, g.dir);
      if (!straightOk || opts.length > 1 || Math.random() < 0.25) {
        if (opts.length) g.dir = { ...opts[Math.floor(Math.random() * opts.length)] };
      }
      if (!canEnter(g, g.dir)) g.dir = { x: 0, y: 0 };
    }
    // GHOST_FRIGHT_SPEED is 2 which also divides TILE, so we stay grid-aligned.
    g.x += g.dir.x * g.speed;
    g.y += g.dir.y * g.speed;
  }

  function handleCollisions() {
    for (const g of ghosts) {
      if (Math.hypot(g.x - pacman.x, g.y - pacman.y) < TILE * 0.6) {
        if (frightened()) {
          score += 200;
          updateHud();
          // Send the ghost home.
          g.x = centerOf(g.home.col);
          g.y = centerOf(g.home.row);
          g.dir = randomDir(g);
        } else {
          lives--;
          updateHud();
          if (lives <= 0) {
            state = 'gameover';
          } else {
            frightUntil = 0;
            resetPositions();
          }
          return;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function drawMaze() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (walls[row][col] === 1) {
          const x = col * TILE;
          const y = row * TILE;
          ctx.fillStyle = '#1322a8';
          roundRect(x + 2, y + 2, TILE - 4, TILE - 4, 6);
          ctx.fill();
          ctx.strokeStyle = '#3a6bff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPellets() {
    for (const [key, kind] of pellets) {
      const [col, row] = key.split(',').map(Number);
      const x = centerOf(col);
      const y = centerOf(row);
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath();
      if (kind === 'power') {
        const blink = Math.floor(performance.now() / 250) % 2 === 0;
        if (blink) ctx.arc(x, y, 7, 0, Math.PI * 2);
      } else {
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  function drawPacman() {
    const angle = Math.atan2(pacman.dir.y, pacman.dir.x); // facing direction
    const open = (Math.sin(mouth) * 0.5 + 0.5) * 0.32 + 0.04; // mouth fraction
    ctx.save();
    ctx.translate(pacman.x, pacman.y);
    ctx.rotate(angle);
    ctx.fillStyle = '#ffe600';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, TILE / 2 - 3, open * Math.PI, (2 - open) * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawGhost(g) {
    const r = TILE / 2 - 3;
    const x = g.x;
    const y = g.y;
    const fright = frightened();
    let body = g.color;
    if (fright) {
      const ending = frightUntil - performance.now() < FRIGHT_BLINK_MS;
      const flash = ending && Math.floor(performance.now() / 200) % 2 === 0;
      body = flash ? '#ffffff' : '#2233ff';
    }

    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y - 2, r, Math.PI, 0); // dome
    ctx.lineTo(x + r, y + r - 2);
    // wavy skirt
    const feet = 4;
    for (let i = 0; i < feet; i++) {
      const fx = x + r - ((i + 0.5) * 2 * r) / feet;
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.lineTo(fx, y + r - 2 + 4 * dir);
    }
    ctx.lineTo(x - r, y + r - 2);
    ctx.closePath();
    ctx.fill();

    // eyes
    const ex = 4, ey = -3;
    if (fright) {
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath();
      ctx.arc(x - ex, y + ey, 2.5, 0, Math.PI * 2);
      ctx.arc(x + ex, y + ey, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (const sx of [-ex, ex]) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x + sx, y + ey, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0a1e6e';
        ctx.beginPath();
        ctx.arc(x + sx + g.dir.x * 2, y + ey + g.dir.y * 2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawOverlay(title, subtitle, color) {
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.font = 'bold 44px "Press Start 2P", monospace';
    ctx.fillText(title, WIDTH / 2, HEIGHT / 2 - 20);
    ctx.fillStyle = '#fff';
    ctx.font = '18px monospace';
    ctx.fillText(subtitle, WIDTH / 2, HEIGHT / 2 + 30);
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------
  function update() {
    if (state !== 'playing') return;
    movePacman();
    for (const g of ghosts) moveGhost(g);
    handleCollisions();
    mouth += 0.3;
  }

  function render() {
    drawMaze();
    drawPellets();
    for (const g of ghosts) drawGhost(g);
    drawPacman();

    if (state === 'start') {
      drawOverlay('PAC-MAN', 'Press SPACE to start', '#ffe600');
    } else if (state === 'gameover') {
      drawOverlay('GAME OVER', `Score ${score} — press SPACE`, '#ff3030');
    } else if (state === 'win') {
      drawOverlay('YOU WIN!', `Score ${score} — press SPACE`, '#00ff88');
    }
  }

  function loop() {
    update();
    render();
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  const KEYMAP = {
    ArrowLeft: 'left', a: 'left', A: 'left',
    ArrowRight: 'right', d: 'right', D: 'right',
    ArrowUp: 'up', w: 'up', W: 'up',
    ArrowDown: 'down', s: 'down', S: 'down',
  };

  window.addEventListener('keydown', (e) => {
    if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === ' ') {
      if (state === 'start' || state === 'gameover' || state === 'win') newGame();
      return;
    }
    const dir = KEYMAP[e.key];
    if (dir && pacman) pacman.want = { ...DIRS[dir] };
  });

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  buildPellets();
  resetPositions();
  score = 0;
  lives = START_LIVES;
  state = 'start';
  updateHud();
  requestAnimationFrame(loop);
})();
