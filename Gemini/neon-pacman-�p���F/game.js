(() => {
  'use strict';

  // =========================================================================
  // 1. CONSTANTS & CLASSIC 28x31 MAZE DEFINITION
  // =========================================================================
  const COLS = 28;
  const ROWS = 31;
  const TILE_SIZE = 22; // 28 * 22 = 616, 31 * 22 = 682

  const MAZE_TEMPLATE = [
    '############################', // 00
    '#............##............#', // 01
    '#.####.#####.##.#####.####.#', // 02
    '#o####.#####.##.#####.####o#', // 03
    '#.####.#####.##.#####.####.#', // 04
    '#..........................#', // 05
    '#.####.##.########.##.####.#', // 06
    '#.####.##.########.##.####.#', // 07
    '#......##....##....##......#', // 08
    '######.##### ## #####.######', // 09
    '     #.##### ## #####.#     ', // 10
    '     #.##          ##.#     ', // 11
    '     #.## ###--### ##.#     ', // 12
    '######.## #      # ##.######', // 13
    '      .   #      #   .      ', // 14 (Tunnel)
    '######.## #      # ##.######', // 15
    '     #.## ######## ##.#     ', // 16
    '     #.##          ##.#     ', // 17
    '     #.## ######## ##.#     ', // 18
    '######.## ######## ##.######', // 19
    '#............##............#', // 20
    '#.####.#####.##.#####.####.#', // 21
    '#.####.#####.##.#####.####.#', // 22
    '#o..##.......  .......##..o#', // 23
    '###.##.##.########.##.##.###', // 24
    '###.##.##.########.##.##.###', // 25
    '#......##....##....##......#', // 26
    '#.##########.##.##########.#', // 27
    '#.##########.##.##########.#', // 28
    '#..........................#', // 29
    '############################', // 30
  ];

  const DIRS = {
    up:    { dx: 0, dy: -1, angle: -Math.PI / 2, name: 'up' },
    left:  { dx: -1, dy: 0, angle: Math.PI, name: 'left' },
    down:  { dx: 0, dy: 1, angle: Math.PI / 2, name: 'down' },
    right: { dx: 1, dy: 0, angle: 0, name: 'right' },
    none:  { dx: 0, dy: 0, angle: 0, name: 'none' },
  };

  // Classic ghost decision tie-breaker priority: UP, LEFT, DOWN, RIGHT
  const DIR_PRIORITY = [DIRS.up, DIRS.left, DIRS.down, DIRS.right];

  const THEMES = {
    cyber: {
      wallStroke: '#00f5ff',
      wallInner: 'rgba(0, 245, 255, 0.08)',
      wallGlow: 'rgba(0, 245, 255, 0.75)',
      gateColor: '#ff4dff',
      pelletColor: '#b5f8ff',
      pelletGlow: '#00f5ff',
      powerColor: '#ffe600',
      powerGlow: '#ff9900',
      frenzyWall: '#e879f9',
      bgTint: '#050714',
    },
    sunset: {
      wallStroke: '#ff5fd2',
      wallInner: 'rgba(255, 95, 210, 0.09)',
      wallGlow: 'rgba(255, 95, 210, 0.75)',
      gateColor: '#ffe600',
      pelletColor: '#ffd6f5',
      pelletGlow: '#ff5fd2',
      powerColor: '#ffae00',
      powerGlow: '#ff4d00',
      frenzyWall: '#00f5ff',
      bgTint: '#0e0516',
    },
    matrix: {
      wallStroke: '#00ff9d',
      wallInner: 'rgba(0, 255, 157, 0.08)',
      wallGlow: 'rgba(0, 255, 157, 0.75)',
      gateColor: '#00d9ff',
      pelletColor: '#c4ffe7',
      pelletGlow: '#00ff9d',
      powerColor: '#d9ff00',
      powerGlow: '#88ff00',
      frenzyWall: '#00d9ff',
      bgTint: '#030e09',
    },
  };

  const DIFFICULTIES = {
    chill:  { pacSpeed: 6.8, ghostSpeed: 5.5, frenzyDuration: 8.5, speedScale: 0.25 },
    arcade: { pacSpeed: 7.8, ghostSpeed: 6.8, frenzyDuration: 7.0, speedScale: 0.35 },
    hyper:  { pacSpeed: 9.0, ghostSpeed: 8.3, frenzyDuration: 5.2, speedScale: 0.45 },
  };

  const FRUIT_TABLE = [
    { name: 'CHERRY', pts: 100, color: '#ff2a6d', glow: '#ff2a6d' },
    { name: 'BERRY',  pts: 300, color: '#ff6be6', glow: '#ff6be6' },
    { name: 'CITRUS', pts: 500, color: '#ff9e00', glow: '#ffe600' },
    { name: 'MELON',  pts: 700, color: '#00ffa3', glow: '#00f5ff' },
    { name: 'GEM',    pts: 1000, color: '#00f5ff', glow: '#d946ef' },
  ];

  // Scatter/Chase waves in seconds
  const WAVE_SCHEDULE = [
    { mode: 'scatter', duration: 7 },
    { mode: 'chase',   duration: 20 },
    { mode: 'scatter', duration: 7 },
    { mode: 'chase',   duration: 20 },
    { mode: 'scatter', duration: 5 },
    { mode: 'chase',   duration: 20 },
    { mode: 'scatter', duration: 5 },
    { mode: 'chase',   duration: Infinity },
  ];

  // =========================================================================
  // 2. WEB AUDIO API PROCEDURAL SYNTHESIZER
  // =========================================================================
  class NeonAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.wakaToggle = false;
    }

    unlock() {
      if (!this.enabled) return;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    tone(freq, endFreq, duration, type = 'sine', volume = 0.08, delay = 0) {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playPellet() {
      this.wakaToggle = !this.wakaToggle;
      const f1 = this.wakaToggle ? 460 : 580;
      const f2 = this.wakaToggle ? 320 : 410;
      this.tone(f1, f2, 0.065, 'triangle', 0.055);
    }

    playPowerPellet() {
      this.tone(240, 760, 0.18, 'sawtooth', 0.07);
      this.tone(480, 960, 0.22, 'sine', 0.06, 0.07);
    }

    playEatGhost(comboStep) {
      const base = 360 + comboStep * 140;
      this.tone(base, base * 2.1, 0.18, 'square', 0.07);
      this.tone(base * 1.5, base * 2.6, 0.2, 'sine', 0.06, 0.06);
    }

    playFruit() {
      this.tone(523, 659, 0.08, 'triangle', 0.08, 0);
      this.tone(659, 784, 0.08, 'triangle', 0.08, 0.07);
      this.tone(784, 1046, 0.14, 'sine', 0.09, 0.14);
    }

    playStart() {
      const notes = [392, 523, 659, 784, 659, 1046];
      notes.forEach((n, i) => {
        this.tone(n, n, 0.1, 'triangle', 0.06, i * 0.075);
      });
    }

    playDeath() {
      this.tone(540, 110, 0.65, 'sawtooth', 0.085);
      this.tone(420, 80, 0.7, 'triangle', 0.07, 0.12);
    }

    playLevelClear() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((n, i) => {
        this.tone(n, n * 1.02, 0.14, 'sine', 0.075, i * 0.085);
      });
    }
  }

  // =========================================================================
  // 3. DOM REFERENCES & UI HELPERS
  // =========================================================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const arcadeBezel = document.getElementById('arcadeBezel');

  const ui = {
    score: document.getElementById('scoreValue'),
    highScore: document.getElementById('highScoreValue'),
    level: document.getElementById('levelValue'),
    lives: document.getElementById('livesDisplay'),
    mobileScore: document.getElementById('mobileScore'),
    mobileHighScore: document.getElementById('mobileHighScore'),
    mobileLevel: document.getElementById('mobileLevel'),
    mobileLives: document.getElementById('mobileLives'),
    readyBanner: document.getElementById('readyBanner'),
    startOverlay: document.getElementById('startOverlay'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    levelOverlay: document.getElementById('levelOverlay'),
    levelClearTitle: document.getElementById('levelClearTitle'),
    levelClearDesc: document.getElementById('levelClearDesc'),
    gameOverOverlay: document.getElementById('gameOverOverlay'),
    newRecordBadge: document.getElementById('newRecordBadge'),
    finalScore: document.getElementById('finalScore'),
    finalLevel: document.getElementById('finalLevel'),
    finalGhosts: document.getElementById('finalGhosts'),
    finalCombo: document.getElementById('finalCombo'),
    pelletProgressText: document.getElementById('pelletProgressText'),
    pelletProgressBar: document.getElementById('pelletProgressBar'),
    pelletsLeftText: document.getElementById('pelletsLeftText'),
    frenzyComboText: document.getElementById('frenzyComboText'),
    frenzyProgressBar: document.getElementById('frenzyProgressBar'),
    frenzySubText: document.getElementById('frenzySubText'),
    pauseBtn: document.getElementById('pauseBtn'),
    pauseBtnText: document.getElementById('pauseBtnText'),
    soundBtn: document.getElementById('soundBtn'),
    soundIcon: document.getElementById('soundIcon'),
    soundBtnText: document.getElementById('soundBtnText'),
    restartBtn: document.getElementById('restartBtn'),
    startGameBtn: document.getElementById('startGameBtn'),
    resumeBtn: document.getElementById('resumeBtn'),
    pauseRestartBtn: document.getElementById('pauseRestartBtn'),
    playAgainBtn: document.getElementById('playAgainBtn'),
  };

  // Setup crisp HiDPI canvas backing store
  function setupCanvasHiDPI() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = COLS * TILE_SIZE * dpr;
    canvas.height = ROWS * TILE_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvasHiDPI();

  // =========================================================================
  // 4. GAME STATE & ENTITIES
  // =========================================================================
  const HIGH_SCORE_KEY = 'neon_pacman_high_score_v1';
  const audio = new NeonAudio();

  const state = {
    phase: 'menu', // 'menu' | 'ready' | 'playing' | 'paused' | 'dying' | 'level_clear' | 'gameover'
    theme: 'cyber',
    difficulty: 'arcade',
    score: 0,
    highScore: Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0,
    level: 1,
    lives: 3,
    extraLifeAwarded: false,
    pelletsTotal: 0,
    pelletsRemaining: 0,
    pelletsEatenLevel: 0,
    ghostsEatenTotal: 0,
    maxCombo: 1,
    frenzyCombo: 0,
    frenzyTimer: 0,
    frenzyDuration: 7.0,
    waveIndex: 0,
    waveTimer: 0,
    phaseTimer: 0,
    elapsed: 0,
    shakeTimer: 0,
    shakeMagnitude: 0,
    grid: [],
    pacman: null,
    ghosts: [],
    particles: [],
    popups: [],
    shockwaves: [],
    fruit: null,
    fruitSpawned1: false,
    fruitSpawned2: false,
  };

  function wrapCol(c) {
    return ((c % COLS) + COLS) % COLS;
  }

  function isWall(c, r) {
    if (r < 0 || r >= ROWS) return true;
    const wc = wrapCol(c);
    const cell = state.grid[r][wc];
    return cell === '#';
  }

  function isBlockedForPacman(c, r) {
    if (r < 0 || r >= ROWS) return true;
    const wc = wrapCol(c);
    const cell = state.grid[r][wc];
    return cell === '#' || cell === '-';
  }

  function isBlockedForGhost(c, r) {
    if (r < 0 || r >= ROWS) return true;
    const wc = wrapCol(c);
    const cell = state.grid[r][wc];
    return cell === '#' || cell === '-';
  }

  function buildMazeGrid() {
    state.grid = MAZE_TEMPLATE.map((row) => row.split(''));
    let count = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] === '.' || state.grid[r][c] === 'o') {
          count++;
        }
      }
    }
    state.pelletsTotal = count;
    state.pelletsRemaining = count;
    state.pelletsEatenLevel = 0;
    state.fruitSpawned1 = false;
    state.fruitSpawned2 = false;
    state.fruit = null;
  }

  function createPacman() {
    return {
      x: 14,
      y: 23.5,
      dir: DIRS.left,
      nextDir: DIRS.left,
      mouthPhase: 0,
      moving: false,
      trail: [],
    };
  }

  function createGhosts() {
    return [
      {
        id: 'blinky',
        name: 'BLINKY',
        color: '#ff2a6d',
        x: 14,
        y: 11.5,
        dir: DIRS.left,
        mode: 'scatter',
        scatterTarget: { x: 25.5, y: -2.5 },
        releaseDots: 0,
        releaseDelay: 0,
        bobPhase: 0,
        lastTileKey: '',
      },
      {
        id: 'pinky',
        name: 'PINKY',
        color: '#ff6be6',
        x: 14,
        y: 14.5,
        dir: DIRS.down,
        mode: 'house',
        scatterTarget: { x: 2.5, y: -2.5 },
        releaseDots: 0,
        releaseDelay: 1.5,
        bobPhase: 1.1,
        lastTileKey: '',
      },
      {
        id: 'inky',
        name: 'INKY',
        color: '#00f0ff',
        x: 12.2,
        y: 14.5,
        dir: DIRS.up,
        mode: 'house',
        scatterTarget: { x: 27.5, y: 31.5 },
        releaseDots: 24,
        releaseDelay: 4.5,
        bobPhase: 2.2,
        lastTileKey: '',
      },
      {
        id: 'clyde',
        name: 'CLYDE',
        color: '#ff9e00',
        x: 15.8,
        y: 14.5,
        dir: DIRS.up,
        mode: 'house',
        scatterTarget: { x: 0.5, y: 31.5 },
        releaseDots: 54,
        releaseDelay: 8.0,
        bobPhase: 3.3,
        lastTileKey: '',
      },
    ];
  }

  function resetRoundPositions() {
    state.pacman = createPacman();
    state.ghosts = createGhosts();
    state.frenzyTimer = 0;
    state.frenzyCombo = 0;
    state.waveIndex = 0;
    state.waveTimer = 0;
    state.fruit = null;
    arcadeBezel.classList.remove('frenzy-active');
  }

  // =========================================================================
  // 5. VISUAL FX (PARTICLES, SHOCKWAVES, POPUPS)
  // =========================================================================
  function spawnParticles(tileX, tileY, color, count = 12, speed = 110) {
    const px = tileX * TILE_SIZE;
    const py = tileY * TILE_SIZE;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const vel = speed * (0.45 + Math.random() * 0.75);
      state.particles.push({
        x: px,
        y: py,
        vx: Math.cos(ang) * vel,
        vy: Math.sin(ang) * vel,
        radius: 1.8 + Math.random() * 2.5,
        color,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
      });
    }
  }

  function spawnShockwave(tileX, tileY, color, maxRadius = 64) {
    state.shockwaves.push({
      x: tileX * TILE_SIZE,
      y: tileY * TILE_SIZE,
      radius: 6,
      maxRadius,
      color,
      life: 0.45,
      maxLife: 0.45,
    });
  }

  function spawnPopup(tileX, tileY, text, color = '#ffe600') {
    state.popups.push({
      x: tileX * TILE_SIZE,
      y: tileY * TILE_SIZE,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  function triggerShake(magnitude = 6, duration = 0.22) {
    state.shakeMagnitude = Math.max(state.shakeMagnitude, magnitude);
    state.shakeTimer = Math.max(state.shakeTimer, duration);
  }

  function updateFX(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.life -= dt;
      const t = 1 - sw.life / sw.maxLife;
      sw.radius = 6 + (sw.maxRadius - 6) * t;
      if (sw.life <= 0) state.shockwaves.splice(i, 1);
    }

    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y -= 28 * dt;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - dt);
      if (state.shakeTimer === 0) state.shakeMagnitude = 0;
    }
  }

  // =========================================================================
  // 6. SCORE & HUD SYNCHRONIZATION
  // =========================================================================
  function addScore(points) {
    state.score += points;
    if (!state.extraLifeAwarded && state.score >= 10000) {
      state.extraLifeAwarded = true;
      state.lives = Math.min(state.lives + 1, 5);
      spawnPopup(state.pacman.x, state.pacman.y - 0.8, '1UP!', '#00ffa3');
      audio.playFruit();
    }
    if (state.score > state.highScore) {
      state.highScore = state.score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(state.highScore));
      } catch (_) {}
    }
    ui.score.classList.add('bump');
    setTimeout(() => ui.score.classList.remove('bump'), 120);
    syncHUD();
  }

  function renderLives(container, count) {
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const icon = document.createElement('span');
      icon.className = 'life-icon';
      container.appendChild(icon);
    }
  }

  function syncHUD() {
    const scoreStr = String(state.score).padStart(5, '0');
    const highStr = String(state.highScore).padStart(5, '0');
    ui.score.textContent = scoreStr;
    ui.highScore.textContent = highStr;
    ui.level.textContent = `LV.${String(state.level).padStart(2, '0')}`;

    ui.mobileScore.textContent = state.score;
    ui.mobileHighScore.textContent = state.highScore;
    ui.mobileLevel.textContent = state.level;

    renderLives(ui.lives, Math.max(0, state.lives - 1));
    renderLives(ui.mobileLives, Math.max(0, state.lives - 1));

    const eaten = state.pelletsTotal - state.pelletsRemaining;
    const pct = state.pelletsTotal > 0 ? Math.round((eaten / state.pelletsTotal) * 100) : 0;
    ui.pelletProgressText.textContent = `${pct}%`;
    ui.pelletProgressBar.style.width = `${pct}%`;
    ui.pelletsLeftText.textContent = state.pelletsRemaining;

    if (state.frenzyTimer > 0) {
      const frenzyPct = Math.max(0, Math.min(100, (state.frenzyTimer / state.frenzyDuration) * 100));
      ui.frenzyProgressBar.style.width = `${frenzyPct}%`;
      const mult = Math.pow(2, state.frenzyCombo);
      ui.frenzyComboText.textContent = state.frenzyCombo > 0 ? `COMBO x${mult}` : 'ACTIVE!';
      ui.frenzySubText.textContent = `剩餘 ${state.frenzyTimer.toFixed(1)} 秒 · 吞噬幽靈得分翻倍！`;
      arcadeBezel.classList.add('frenzy-active');
    } else {
      ui.frenzyProgressBar.style.width = '0%';
      ui.frenzyComboText.textContent = 'STANDBY';
      ui.frenzySubText.textContent = '吃下閃耀超能球即可反擊幽靈';
      arcadeBezel.classList.remove('frenzy-active');
    }

    // Update Ghost Squad AI badges
    state.ghosts.forEach((g) => {
      const el = document.querySelector(`.ghost-status-item[data-ghost="${g.id}"]`);
      if (!el) return;
      el.classList.remove('frightened', 'eaten');
      const modeSpan = el.querySelector('.status-mode');
      const labels = {
        house: 'STANDBY',
        exiting: 'DEPLOY',
        entering: 'REGEN',
        scatter: 'PATROL',
        chase: 'HUNTING',
        frightened: 'FRIGHTENED',
        eaten: 'RETURNING',
      };
      modeSpan.textContent = labels[g.mode] || g.mode.toUpperCase();
      if (g.mode === 'frightened') el.classList.add('frightened');
      if (g.mode === 'eaten' || g.mode === 'entering') el.classList.add('eaten');
    });
  }

  // =========================================================================
  // 7. PAC-MAN MOVEMENT & COLLECTION
  // =========================================================================
  function getEffectiveSpeeds() {
    const cfg = DIFFICULTIES[state.difficulty];
    const lvlBonus = Math.min(state.level - 1, 8) * cfg.speedScale;
    const pacSpeed = cfg.pacSpeed + lvlBonus * 0.85;
    const ghostBase = cfg.ghostSpeed + lvlBonus;
    const frenzyDuration = Math.max(2.6, cfg.frenzyDuration - (state.level - 1) * 0.4);
    return { pacSpeed, ghostBase, frenzyDuration };
  }

  function updatePacman(dt) {
    const pac = state.pacman;
    const { pacSpeed, frenzyDuration } = getEffectiveSpeeds();
    const step = pacSpeed * dt;

    // 1. Check queued direction turn
    if (pac.nextDir && pac.nextDir !== DIRS.none && pac.nextDir !== pac.dir) {
      const nd = pac.nextDir;
      const isOpposite = nd.dx === -pac.dir.dx && nd.dy === -pac.dir.dy;

      if (isOpposite && pac.dir !== DIRS.none) {
        pac.dir = nd;
        pac.nextDir = DIRS.none;
      } else {
        const col = Math.floor(pac.x);
        const row = Math.floor(pac.y);
        const cx = col + 0.5;
        const cy = row + 0.5;

        // If moving horizontally, check closeness to cx to turn vertically (and vice versa)
        const distToCenter = pac.dir.dx !== 0 ? Math.abs(pac.x - cx) : Math.abs(pac.y - cy);
        const canTurnHere = distToCenter <= Math.max(0.28, step + 0.14);

        if (canTurnHere && !isBlockedForPacman(col + nd.dx, row + nd.dy)) {
          pac.x = cx;
          pac.y = cy;
          pac.dir = nd;
          pac.nextDir = DIRS.none;
        }
      }
    }

    // 2. Move along current direction with wall clamping
    let moved = false;
    if (pac.dir !== DIRS.none) {
      const col = Math.floor(pac.x);
      const row = Math.floor(pac.y);
      const cx = col + 0.5;
      const cy = row + 0.5;

      // Ensure aligned on perpendicular axis
      if (pac.dir.dx !== 0) pac.y = cy;
      if (pac.dir.dy !== 0) pac.x = cx;

      const blockedAhead = isBlockedForPacman(col + pac.dir.dx, row + pac.dir.dy);

      if (pac.dir.dx !== 0) {
        const nextX = pac.x + pac.dir.dx * step;
        if (blockedAhead && ((pac.dir.dx > 0 && nextX >= cx) || (pac.dir.dx < 0 && nextX <= cx))) {
          pac.x = cx;
        } else {
          pac.x = nextX;
          moved = true;
        }
      } else if (pac.dir.dy !== 0) {
        const nextY = pac.y + pac.dir.dy * step;
        if (blockedAhead && ((pac.dir.dy > 0 && nextY >= cy) || (pac.dir.dy < 0 && nextY <= cy))) {
          pac.y = cy;
        } else {
          pac.y = nextY;
          moved = true;
        }
      }
    }

    // 3. Tunnel wrap-around
    if (pac.x < 0) pac.x += COLS;
    if (pac.x >= COLS) pac.x -= COLS;

    pac.moving = moved;
    if (moved) {
      pac.mouthPhase += dt * 15;
      pac.trail.push({ x: pac.x, y: pac.y, angle: pac.dir.angle, alpha: 0.42 });
      if (pac.trail.length > 6) pac.trail.shift();
    }
    pac.trail.forEach((t) => { t.alpha *= 0.84; });

    // 4. Collect pellets & power pellets at current tile
    const tileCol = wrapCol(Math.floor(pac.x));
    const tileRow = Math.floor(pac.y);
    if (tileRow >= 0 && tileRow < ROWS) {
      const cell = state.grid[tileRow][tileCol];
      const theme = THEMES[state.theme];

      if (cell === '.') {
        state.grid[tileRow][tileCol] = ' ';
        state.pelletsRemaining--;
        state.pelletsEatenLevel++;
        addScore(10);
        audio.playPellet();
        spawnParticles(tileCol + 0.5, tileRow + 0.5, theme.pelletColor, 4, 55);
        checkFruitAndClear();
      } else if (cell === 'o') {
        state.grid[tileRow][tileCol] = ' ';
        state.pelletsRemaining--;
        state.pelletsEatenLevel++;
        addScore(50);
        audio.playPowerPellet();
        spawnShockwave(tileCol + 0.5, tileRow + 0.5, theme.powerColor, 72);
        spawnParticles(tileCol + 0.5, tileRow + 0.5, theme.powerColor, 16, 130);
        triggerShake(4, 0.16);
        activateFrenzy(frenzyDuration);
        checkFruitAndClear();
      }
    }

    // 5. Collect bonus fruit
    if (state.fruit) {
      const dx = pac.x - state.fruit.x;
      const dy = pac.y - state.fruit.y;
      if (dx * dx + dy * dy < 0.65 * 0.65) {
        const f = state.fruit;
        addScore(f.pts);
        audio.playFruit();
        spawnShockwave(f.x, f.y, f.glow, 64);
        spawnParticles(f.x, f.y, f.color, 18, 130);
        spawnPopup(f.x, f.y - 0.3, `+${f.pts}`, f.glow);
        state.fruit = null;
      }
    }
  }

  function checkFruitAndClear() {
    if (!state.fruitSpawned1 && state.pelletsEatenLevel >= 70) {
      state.fruitSpawned1 = true;
      spawnFruit();
    } else if (!state.fruitSpawned2 && state.pelletsEatenLevel >= 170) {
      state.fruitSpawned2 = true;
      spawnFruit();
    }

    if (state.pelletsRemaining <= 0) {
      enterLevelClear();
    }
  }

  function spawnFruit() {
    const template = FRUIT_TABLE[Math.min(state.level - 1, FRUIT_TABLE.length - 1)];
    state.fruit = {
      ...template,
      x: 14,
      y: 17.5,
      timer: 9.5,
    };
  }

  function activateFrenzy(duration) {
    state.frenzyDuration = duration;
    state.frenzyTimer = duration;
    state.frenzyCombo = 0;

    state.ghosts.forEach((g) => {
      if (g.mode === 'chase' || g.mode === 'scatter') {
        g.mode = 'frightened';
        // Reverse direction immediately on entering frightened mode
        g.dir = reverseDir(g.dir);
        g.lastTileKey = '';
      }
    });
    syncHUD();
  }

  function reverseDir(d) {
    if (d === DIRS.up) return DIRS.down;
    if (d === DIRS.down) return DIRS.up;
    if (d === DIRS.left) return DIRS.right;
    if (d === DIRS.right) return DIRS.left;
    return DIRS.left;
  }

  // =========================================================================
  // 8. GHOST SQUAD AI & PATHFINDING
  // =========================================================================
  function getCurrentWaveMode() {
    return WAVE_SCHEDULE[Math.min(state.waveIndex, WAVE_SCHEDULE.length - 1)].mode;
  }

  function getGhostTarget(ghost) {
    if (ghost.mode === 'eaten') {
      return { x: 14, y: 11.5 };
    }
    if (ghost.mode === 'scatter') {
      return ghost.scatterTarget;
    }

    const pac = state.pacman;
    const pacTileX = Math.floor(pac.x) + 0.5;
    const pacTileY = Math.floor(pac.y) + 0.5;

    if (ghost.id === 'blinky') {
      return { x: pacTileX, y: pacTileY };
    }
    if (ghost.id === 'pinky') {
      return {
        x: pacTileX + pac.dir.dx * 4,
        y: pacTileY + pac.dir.dy * 4,
      };
    }
    if (ghost.id === 'inky') {
      const blinky = state.ghosts[0];
      const aheadX = pacTileX + pac.dir.dx * 2;
      const aheadY = pacTileY + pac.dir.dy * 2;
      return {
        x: aheadX + (aheadX - blinky.x),
        y: aheadY + (aheadY - blinky.y),
      };
    }
    // Clyde: chases when > 8 tiles away, otherwise retreats to bottom-left scatter corner
    const distSq = (ghost.x - pac.x) ** 2 + (ghost.y - pac.y) ** 2;
    if (distSq > 64) {
      return { x: pacTileX, y: pacTileY };
    }
    return ghost.scatterTarget;
  }

  function chooseGhostDirection(ghost, col, row) {
    const rev = reverseDir(ghost.dir);
    let candidates = DIR_PRIORITY.filter((d) => {
      if (d === rev) return false;
      return !isBlockedForGhost(col + d.dx, row + d.dy);
    });

    if (candidates.length === 0) {
      // Fallback if dead-end
      candidates = DIR_PRIORITY.filter((d) => !isBlockedForGhost(col + d.dx, row + d.dy));
    }
    if (candidates.length === 0) return ghost.dir;

    if (ghost.mode === 'frightened') {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    const target = getGhostTarget(ghost);
    let bestDir = candidates[0];
    let bestDist = Infinity;

    for (const d of candidates) {
      const nx = col + d.dx + 0.5;
      const ny = row + d.dy + 0.5;
      const dist = (nx - target.x) ** 2 + (ny - target.y) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        bestDir = d;
      }
    }
    return bestDir;
  }

  function updateGhosts(dt) {
    const { ghostBase } = getEffectiveSpeeds();
    const globalWave = getCurrentWaveMode();

    state.ghosts.forEach((g) => {
      // House idle bobbing & release check
      if (g.mode === 'house') {
        g.bobPhase += dt * 4.5;
        g.y = 14.5 + Math.sin(g.bobPhase) * 0.25;
        if (state.pelletsEatenLevel >= g.releaseDots || state.elapsed >= g.releaseDelay) {
          g.mode = 'exiting';
        }
        return;
      }

      // Deterministic exit from ghost house through gate
      if (g.mode === 'exiting') {
        const exitSpeed = ghostBase * 0.65 * dt;
        const targetX = 14;
        if (Math.abs(g.x - targetX) > 0.05) {
          const stepX = Math.sign(targetX - g.x) * Math.min(exitSpeed, Math.abs(targetX - g.x));
          g.x += stepX;
          g.dir = stepX > 0 ? DIRS.right : DIRS.left;
        } else {
          g.x = targetX;
          g.y -= exitSpeed;
          g.dir = DIRS.up;
          if (g.y <= 11.5) {
            g.y = 11.5;
            g.dir = Math.random() < 0.5 ? DIRS.left : DIRS.right;
            g.mode = state.frenzyTimer > 0 ? 'frightened' : globalWave;
            g.lastTileKey = '';
          }
        }
        return;
      }

      // Deterministic re-entry into ghost house after eyes reach gate entrance
      if (g.mode === 'entering') {
        const enterSpeed = ghostBase * 1.15 * dt;
        g.x = 14;
        g.y += enterSpeed;
        g.dir = DIRS.down;
        if (g.y >= 14.5) {
          g.y = 14.5;
          g.mode = 'exiting';
          g.lastTileKey = '';
        }
        return;
      }

      // Compute effective speed for current ghost mode
      let speed = ghostBase;
      const inTunnel = Math.floor(g.y) === 14 && (g.x < 5 || g.x > 23);
      if (g.mode === 'eaten') {
        speed = ghostBase * 1.9;
      } else if (g.mode === 'frightened') {
        speed = ghostBase * 0.58;
      } else if (inTunnel) {
        speed = ghostBase * 0.55;
      }

      // Check if eaten ghost reached the ghost house door (14, 11.5)
      if (g.mode === 'eaten') {
        const dxGate = g.x - 14;
        const dyGate = g.y - 11.5;
        if (dxGate * dxGate + dyGate * dyGate < 0.25 * 0.25) {
          g.x = 14;
          g.y = 11.5;
          g.mode = 'entering';
          return;
        }
      }

      let remaining = speed * dt;
      let safety = 0;

      while (remaining > 0 && safety < 4) {
        safety++;
        const col = wrapCol(Math.floor(g.x));
        const row = Math.floor(g.y);
        const cx = col + 0.5;
        const cy = row + 0.5;
        const tileKey = `${col},${row}`;

        // Distance to current tile center along movement direction
        let distToCenter = Infinity;
        if (g.dir.dx > 0 && g.x <= cx) distToCenter = cx - g.x;
        else if (g.dir.dx < 0 && g.x >= cx) distToCenter = g.x - cx;
        else if (g.dir.dy > 0 && g.y <= cy) distToCenter = cy - g.y;
        else if (g.dir.dy < 0 && g.y >= cy) distToCenter = g.y - cy;

        if (distToCenter <= remaining && g.lastTileKey !== tileKey) {
          // Move cleanly to tile center and make intersection decision
          g.x = cx;
          g.y = cy;
          remaining -= distToCenter;
          g.lastTileKey = tileKey;
          g.dir = chooseGhostDirection(g, col, row);
        } else {
          g.x += g.dir.dx * remaining;
          g.y += g.dir.dy * remaining;
          remaining = 0;
        }

        if (g.x < 0) g.x += COLS;
        if (g.x >= COLS) g.x -= COLS;
      }
    });
  }

  function checkPacGhostCollisions() {
    const pac = state.pacman;
    for (const g of state.ghosts) {
      if (g.mode === 'house' || g.mode === 'exiting' || g.mode === 'entering' || g.mode === 'eaten') {
        continue;
      }
      let dx = Math.abs(pac.x - g.x);
      if (dx > COLS / 2) dx = COLS - dx;
      const dy = pac.y - g.y;
      if (dx * dx + dy * dy < 0.62 * 0.62) {
        if (g.mode === 'frightened') {
          g.mode = 'eaten';
          state.frenzyCombo = Math.min(state.frenzyCombo + 1, 4);
          state.maxCombo = Math.max(state.maxCombo, Math.pow(2, state.frenzyCombo));
          state.ghostsEatenTotal++;
          const pts = 200 * Math.pow(2, state.frenzyCombo - 1);
          addScore(pts);
          audio.playEatGhost(state.frenzyCombo);
          spawnShockwave(g.x, g.y, '#00f5ff', 58);
          spawnParticles(g.x, g.y, g.color, 18, 150);
          spawnPopup(g.x, g.y - 0.35, `+${pts}`, '#00f5ff');
          triggerShake(6, 0.2);
          syncHUD();
        } else {
          handlePacmanDeath();
          return;
        }
      }
    }
  }

  // =========================================================================
  // 9. PHASE TRANSITIONS & MAIN LOOP
  // =========================================================================
  function startNewGame() {
    audio.unlock();
    state.score = 0;
    state.level = 1;
    state.lives = 3;
    state.extraLifeAwarded = false;
    state.ghostsEatenTotal = 0;
    state.maxCombo = 1;
    state.particles = [];
    state.popups = [];
    state.shockwaves = [];

    buildMazeGrid();
    resetRoundPositions();
    hideAllOverlays();
    ui.pauseBtnText.textContent = '暫停 (P)';
    enterReadyPhase();
    audio.playStart();
    syncHUD();
  }

  function hideAllOverlays() {
    ui.startOverlay.classList.add('hidden');
    ui.pauseOverlay.classList.add('hidden');
    ui.levelOverlay.classList.add('hidden');
    ui.gameOverOverlay.classList.add('hidden');
  }

  function enterReadyPhase() {
    state.phase = 'ready';
    state.phaseTimer = 1.45;
    state.elapsed = 0;
    ui.readyBanner.classList.remove('hidden');
  }

  function handlePacmanDeath() {
    state.phase = 'dying';
    state.phaseTimer = 1.35;
    state.lives--;
    audio.playDeath();
    triggerShake(9, 0.35);
    spawnShockwave(state.pacman.x, state.pacman.y, '#ff2a6d', 76);
    spawnParticles(state.pacman.x, state.pacman.y, '#ffe600', 26, 170);
    syncHUD();
  }

  function enterLevelClear() {
    state.phase = 'level_clear';
    state.phaseTimer = 2.4;
    audio.playLevelClear();
    ui.levelClearTitle.textContent = `STAGE ${String(state.level).padStart(2, '0')} COMPLETE`;
    ui.levelClearDesc.textContent = `速度提升！準備迎接第 ${state.level + 1} 關霓虹迷宮挑戰。`;
    ui.levelOverlay.classList.remove('hidden');
    syncHUD();
  }

  function enterGameOver() {
    state.phase = 'gameover';
    ui.finalScore.textContent = state.score;
    ui.finalLevel.textContent = state.level;
    ui.finalGhosts.textContent = state.ghostsEatenTotal;
    ui.finalCombo.textContent = `x${state.maxCombo}`;
    ui.newRecordBadge.classList.toggle('hidden', state.score === 0 || state.score < state.highScore);
    ui.gameOverOverlay.classList.remove('hidden');
    syncHUD();
  }

  function togglePause() {
    if (state.phase === 'playing') {
      state.phase = 'paused';
      ui.pauseOverlay.classList.remove('hidden');
      ui.pauseBtnText.textContent = '繼續 (P)';
    } else if (state.phase === 'paused') {
      state.phase = 'playing';
      ui.pauseOverlay.classList.add('hidden');
      ui.pauseBtnText.textContent = '暫停 (P)';
    }
  }

  function update(dt) {
    updateFX(dt);

    if (state.phase === 'ready') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        ui.readyBanner.classList.add('hidden');
        state.phase = 'playing';
      }
      return;
    }

    if (state.phase === 'dying') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        if (state.lives <= 0) {
          enterGameOver();
        } else {
          resetRoundPositions();
          enterReadyPhase();
          syncHUD();
        }
      }
      return;
    }

    if (state.phase === 'level_clear') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.level++;
        buildMazeGrid();
        resetRoundPositions();
        ui.levelOverlay.classList.add('hidden');
        enterReadyPhase();
        audio.playStart();
        syncHUD();
      }
      return;
    }

    if (state.phase !== 'playing') return;

    state.elapsed += dt;

    // Update bonus fruit lifetime
    if (state.fruit) {
      state.fruit.timer -= dt;
      if (state.fruit.timer <= 0) state.fruit = null;
    }

    // Update Frenzy or Global Wave Schedule
    if (state.frenzyTimer > 0) {
      state.frenzyTimer -= dt;
      if (state.frenzyTimer <= 0) {
        state.frenzyTimer = 0;
        const waveMode = getCurrentWaveMode();
        state.ghosts.forEach((g) => {
          if (g.mode === 'frightened') {
            g.mode = waveMode;
          }
        });
      }
      syncHUD();
    } else {
      const wave = WAVE_SCHEDULE[Math.min(state.waveIndex, WAVE_SCHEDULE.length - 1)];
      state.waveTimer += dt;
      if (state.waveTimer >= wave.duration) {
        state.waveTimer = 0;
        state.waveIndex = Math.min(state.waveIndex + 1, WAVE_SCHEDULE.length - 1);
        const nextMode = getCurrentWaveMode();
        state.ghosts.forEach((g) => {
          if (g.mode === 'scatter' || g.mode === 'chase') {
            g.mode = nextMode;
            g.dir = reverseDir(g.dir);
            g.lastTileKey = '';
          }
        });
        syncHUD();
      }
    }

    updatePacman(dt);
    if (state.phase !== 'playing') return;
    updateGhosts(dt);
    checkPacGhostCollisions();
  }

  // =========================================================================
  // 10. NEON ARCADE CANVAS RENDERER
  // =========================================================================
  function render(nowSec) {
    const theme = THEMES[state.theme];
    const width = COLS * TILE_SIZE;
    const height = ROWS * TILE_SIZE;

    ctx.save();

    // Subtle screen shake
    if (state.shakeTimer > 0) {
      const sx = (Math.random() - 0.5) * state.shakeMagnitude * 2;
      const sy = (Math.random() - 0.5) * state.shakeMagnitude * 2;
      ctx.translate(sx, sy);
    }

    // Deep cosmic backdrop
    ctx.fillStyle = theme.bgTint;
    ctx.fillRect(0, 0, width, height);

    // Faint tactical grid lines behind corridors
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c++) {
      ctx.moveTo(c * TILE_SIZE, 0);
      ctx.lineTo(c * TILE_SIZE, height);
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.moveTo(0, r * TILE_SIZE);
      ctx.lineTo(width, r * TILE_SIZE);
    }
    ctx.stroke();

    // Determine active wall color (flashes on Frenzy or Level Clear)
    let activeWallColor = theme.wallStroke;
    if (state.phase === 'level_clear') {
      activeWallColor = Math.floor(nowSec * 8) % 2 === 0 ? '#00ffa3' : '#ffffff';
    } else if (state.frenzyTimer > 0) {
      activeWallColor = theme.frenzyWall;
    }

    drawMazeWalls(activeWallColor, theme);
    drawPelletsAndPower(nowSec, theme);
    drawFruit(nowSec);
    drawShockwaves();
    drawParticles();

    if (state.pacman) {
      drawPacman(nowSec);
    }

    state.ghosts.forEach((g) => drawGhost(g, nowSec));
    drawPopups();

    ctx.restore();
  }

  function drawMazeWalls(wallColor, theme) {
    // 1. Soft translucent wall fill
    ctx.fillStyle = theme.wallInner;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] === '#') {
          ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // 2. Glowing neon perimeter tubes between # and non-# tiles
    ctx.save();
    ctx.strokeStyle = wallColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.shadowColor = wallColor;
    ctx.shadowBlur = 10;

    const inset = 2.5;
    ctx.beginPath();

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] !== '#') continue;

        const x0 = c * TILE_SIZE;
        const y0 = r * TILE_SIZE;
        const x1 = x0 + TILE_SIZE;
        const y1 = y0 + TILE_SIZE;

        const upWall = r > 0 && state.grid[r - 1][c] === '#';
        const downWall = r < ROWS - 1 && state.grid[r + 1][c] === '#';
        const leftWall = c > 0 && state.grid[r][c - 1] === '#';
        const rightWall = c < COLS - 1 && state.grid[r][c + 1] === '#';

        if (!upWall) {
          ctx.moveTo(leftWall ? x0 : x0 + inset, y0 + inset);
          ctx.lineTo(rightWall ? x1 : x1 - inset, y0 + inset);
        }
        if (!downWall) {
          ctx.moveTo(leftWall ? x0 : x0 + inset, y1 - inset);
          ctx.lineTo(rightWall ? x1 : x1 - inset, y1 - inset);
        }
        if (!leftWall) {
          ctx.moveTo(x0 + inset, upWall ? y0 : y0 + inset);
          ctx.lineTo(x0 + inset, downWall ? y1 : y1 - inset);
        }
        if (!rightWall) {
          ctx.moveTo(x1 - inset, upWall ? y0 : y0 + inset);
          ctx.lineTo(x1 - inset, downWall ? y1 : y1 - inset);
        }
      }
    }
    ctx.stroke();

    // 3. Draw Ghost House Laser Gate '-'
    ctx.strokeStyle = theme.gateColor;
    ctx.shadowColor = theme.gateColor;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] === '-') {
          const yMid = (r + 0.5) * TILE_SIZE;
          ctx.moveTo(c * TILE_SIZE, yMid);
          ctx.lineTo((c + 1) * TILE_SIZE, yMid);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPelletsAndPower(nowSec, theme) {
    const pulse = 0.78 + 0.25 * Math.sin(nowSec * 7.5);

    ctx.save();
    // Normal pellets
    ctx.fillStyle = theme.pelletColor;
    ctx.shadowColor = theme.pelletGlow;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] === '.') {
          const px = (c + 0.5) * TILE_SIZE;
          const py = (r + 0.5) * TILE_SIZE;
          ctx.moveTo(px + 2.4, py);
          ctx.arc(px, py, 2.4, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();

    // Power pellets (pulsing energy nodes)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.grid[r][c] === 'o') {
          const px = (c + 0.5) * TILE_SIZE;
          const py = (r + 0.5) * TILE_SIZE;

          // Outer aura ring
          ctx.strokeStyle = theme.powerGlow;
          ctx.lineWidth = 1.6;
          ctx.shadowColor = theme.powerGlow;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(px, py, 7.6 * pulse, 0, Math.PI * 2);
          ctx.stroke();

          // Bright core
          ctx.fillStyle = theme.powerColor;
          ctx.beginPath();
          ctx.arc(px, py, 4.8 * pulse, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function drawFruit(nowSec) {
    if (!state.fruit) return;
    const f = state.fruit;
    const cx = f.x * TILE_SIZE;
    const cy = f.y * TILE_SIZE + Math.sin(nowSec * 6) * 2.2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.shadowColor = f.glow;
    ctx.shadowBlur = 14;

    // Holographic diamond / cyber fruit shape
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(7.5, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-7.5, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawPacman(nowSec) {
    const pac = state.pacman;
    const px = pac.x * TILE_SIZE;
    const py = pac.y * TILE_SIZE;
    const radius = TILE_SIZE * 0.45;

    // Motion trail afterimages
    pac.trail.forEach((t) => {
      if (t.alpha < 0.04) return;
      ctx.save();
      ctx.globalAlpha = t.alpha * 0.35;
      ctx.fillStyle = '#ffe600';
      ctx.beginPath();
      ctx.arc(t.x * TILE_SIZE, t.y * TILE_SIZE, radius * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    ctx.save();
    ctx.translate(px, py);

    if (state.phase === 'dying') {
      const progress = Math.max(0, Math.min(1, 1 - state.phaseTimer / 1.35));
      const openAngle = Math.PI * progress;
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#ffe600';
      ctx.shadowColor = '#ff2a6d';
      ctx.shadowBlur = 16;
      if (progress < 0.95) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius * (1 - progress * 0.3), openAngle, Math.PI * 2 - openAngle);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.rotate(pac.dir.angle);

    // Chomp mouth angle
    const chomp = pac.moving ? (0.14 + 0.24 * Math.abs(Math.sin(pac.mouthPhase))) : 0.22;

    ctx.fillStyle = '#ffe600';
    ctx.shadowColor = state.frenzyTimer > 0 ? '#00f5ff' : '#ffb800';
    ctx.shadowBlur = state.frenzyTimer > 0 ? 20 : 14;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, chomp * Math.PI, (2 - chomp) * Math.PI);
    ctx.closePath();
    ctx.fill();

    // Inner cyber core highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(-radius * 0.15, -radius * 0.35, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawGhost(g, nowSec) {
    const gx = g.x * TILE_SIZE;
    const gy = g.y * TILE_SIZE;
    const r = TILE_SIZE * 0.44;

    ctx.save();
    ctx.translate(gx, gy);

    const isFrightened = g.mode === 'frightened';
    const isEaten = g.mode === 'eaten' || g.mode === 'entering';

    let bodyColor = g.color;
    if (isFrightened) {
      const blinking = state.frenzyTimer < 2.1 && Math.floor(nowSec * 10) % 2 === 0;
      bodyColor = blinking ? '#e2e8f0' : '#2563eb';
    }

    if (!isEaten) {
      ctx.fillStyle = bodyColor;
      ctx.shadowColor = bodyColor;
      ctx.shadowBlur = 14;

      const wave = Math.sin(nowSec * 14 + g.bobPhase) * 1.6;
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r, Math.PI, 0, false);
      ctx.lineTo(r, r * 0.9);
      // Wavy neon skirt
      ctx.lineTo(r * 0.5, r * 0.62 + wave);
      ctx.lineTo(0, r * 0.92 - wave);
      ctx.lineTo(-r * 0.5, r * 0.62 + wave);
      ctx.lineTo(-r, r * 0.9);
      ctx.closePath();
      ctx.fill();

      // Subtle holographic highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.35, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyes (always drawn unless frightened uses frightened face)
    if (isFrightened) {
      const eyeColor = bodyColor === '#e2e8f0' ? '#ff2a6d' : '#93c5fd';
      ctx.fillStyle = eyeColor;
      ctx.shadowBlur = 0;
      ctx.fillRect(-4.5, -3, 3, 3);
      ctx.fillRect(1.5, -3, 3, 3);

      // Zig-zag mouth
      ctx.strokeStyle = eyeColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-5, 3.5);
      ctx.lineTo(-2.5, 1.5);
      ctx.lineTo(0, 3.5);
      ctx.lineTo(2.5, 1.5);
      ctx.lineTo(5, 3.5);
      ctx.stroke();
    } else {
      const lookX = g.dir.dx * 1.8;
      const lookY = g.dir.dy * 1.8;
      ctx.shadowBlur = isEaten ? 10 : 0;
      ctx.shadowColor = '#00f5ff';

      [-3.8, 3.8].forEach((ex) => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(ex, -2, 3.2, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isEaten ? '#00f5ff' : '#090d24';
        ctx.beginPath();
        ctx.arc(ex + lookX, -2 + lookY, 1.7, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * alpha + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShockwaves() {
    ctx.save();
    for (const sw of state.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.globalAlpha = alpha * 0.8;
      ctx.strokeStyle = sw.color;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.5 * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPopups() {
    ctx.save();
    ctx.font = 'bold 13px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    for (const pop of state.popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pop.color;
      ctx.shadowColor = pop.color;
      ctx.shadowBlur = 10;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  // =========================================================================
  // 11. INPUT HANDLING (KEYBOARD, TOUCH SWIPE, D-PAD, UI BUTTONS)
  // =========================================================================
  function queueDirection(dirName) {
    audio.unlock();
    if (!state.pacman) return;
    const d = DIRS[dirName];
    if (d) {
      state.pacman.nextDir = d;
    }
  }

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      e.preventDefault();
    }

    if (key === 'enter' || key === ' ') {
      if (state.phase === 'menu' || state.phase === 'gameover') {
        startNewGame();
        return;
      }
      if (key === ' ') {
        togglePause();
        return;
      }
    }

    if (key === 'p') {
      togglePause();
      return;
    }
    if (key === 'r') {
      startNewGame();
      return;
    }
    if (key === 'm') {
      toggleSound();
      return;
    }

    if (key === 'arrowup' || key === 'w') queueDirection('up');
    else if (key === 'arrowdown' || key === 's') queueDirection('down');
    else if (key === 'arrowleft' || key === 'a') queueDirection('left');
    else if (key === 'arrowright' || key === 'd') queueDirection('right');
  });

  // Canvas swipe controls
  let touchStartX = 0;
  let touchStartY = 0;
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length > 0) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 0) return;
    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      queueDirection(dx > 0 ? 'right' : 'left');
    } else {
      queueDirection(dy > 0 ? 'down' : 'up');
    }
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  // Touch D-Pad buttons
  document.querySelectorAll('.dpad-btn').forEach((btn) => {
    const handler = (e) => {
      e.preventDefault();
      queueDirection(btn.dataset.dir);
    };
    btn.addEventListener('pointerdown', handler);
  });

  // Theme & Difficulty selectors
  document.querySelectorAll('#themeSelector .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#themeSelector .pill-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.theme = btn.dataset.theme;
      document.body.dataset.theme = state.theme;
    });
  });

  document.querySelectorAll('#difficultySelector .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#difficultySelector .pill-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.difficulty = btn.dataset.diff;
    });
  });

  function toggleSound() {
    audio.enabled = !audio.enabled;
    if (audio.enabled) audio.unlock();
    ui.soundIcon.textContent = audio.enabled ? '🔊' : '🔇';
    ui.soundBtnText.textContent = audio.enabled ? '音效 ON' : '音效 OFF';
  }

  ui.soundBtn.addEventListener('click', toggleSound);
  ui.pauseBtn.addEventListener('click', togglePause);
  ui.restartBtn.addEventListener('click', startNewGame);
  ui.startGameBtn.addEventListener('click', startNewGame);
  ui.resumeBtn.addEventListener('click', togglePause);
  ui.pauseRestartBtn.addEventListener('click', startNewGame);
  ui.playAgainBtn.addEventListener('click', startNewGame);

  // =========================================================================
  // 12. INITIALIZATION & ANIMATION LOOP
  // =========================================================================
  buildMazeGrid();
  resetRoundPositions();
  syncHUD();

  let lastTime = performance.now();
  function gameLoop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt);
    render(now / 1000);
    requestAnimationFrame(gameLoop);
  }
  requestAnimationFrame(gameLoop);
})();
