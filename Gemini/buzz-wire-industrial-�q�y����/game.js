(() => {
  const STORAGE_KEY = 'volt_runner_records_v1';

  // DOM References
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const canvasStage = document.getElementById('canvasStage');
  const levelTabsEl = document.getElementById('levelTabs');

  const hardcoreToggle = document.getElementById('hardcoreToggle');
  const audioToggle = document.getElementById('audioToggle');
  const resetBtn = document.getElementById('resetBtn');

  const hudSectorName = document.getElementById('hudSectorName');
  const hudShields = document.getElementById('hudShields');
  const hudTimer = document.getElementById('hudTimer');
  const hudProgressText = document.getElementById('hudProgressText');
  const hudProgressFill = document.getElementById('hudProgressFill');
  const hudBestRecord = document.getElementById('hudBestRecord');
  const hudStatusPill = document.getElementById('hudStatusPill');
  const toastBanner = document.getElementById('toastBanner');

  const stageOverlay = document.getElementById('stageOverlay');
  const overlayCard = document.getElementById('overlayCard');
  const overlayTag = document.getElementById('overlayTag');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayDesc = document.getElementById('overlayDesc');
  const overlaySpecs = document.getElementById('overlaySpecs');
  const overlayStats = document.getElementById('overlayStats');
  const specDiff = document.getElementById('specDiff');
  const specWidth = document.getElementById('specWidth');
  const specTime = document.getElementById('specTime');
  const specThreat = document.getElementById('specThreat');
  const resTime = document.getElementById('resTime');
  const resHits = document.getElementById('resHits');
  const resRank = document.getElementById('resRank');
  const overlayPrimaryBtn = document.getElementById('overlayPrimaryBtn');
  const overlayNextBtn = document.getElementById('overlayNextBtn');

  const audio = new window.IndustrialAudio();

  // Viewport Transform State (maps 1200x640 logical space onto HiDPI canvas)
  const view = {
    width: 1200,
    height: 640,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  // Game State
  let records = loadRecords();
  let currentLevelIdx = 0;
  let hardcoreMode = false;
  let state = 'briefing'; // 'briefing' | 'standby' | 'playing' | 'failed' | 'cleared'

  let runTime = 0;
  let simTime = 0;
  let lastFrameTime = performance.now();
  let lastWarnSecond = -1;

  let shieldsRemaining = 3;
  let maxShields = 3;
  let hitsTaken = 0;
  let invulnTimer = 0;
  let progress = 0;
  let dangerRatio = 0;
  let nearestWallPoint = null;

  let probe = { x: 110, y: 320 };
  let prevProbe = null;
  let pointerInCanvas = false;
  let trail = [];
  let particles = [];
  let shockwaves = [];
  let shakeTime = 0;
  let shakeIntensity = 0;
  let flashAlpha = 0;
  let flashColor = '#ff2a6d';
  let toastTimer = null;

  function loadRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveRecords() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch (_) {}
  }

  function getLevel() {
    return window.LEVELS[currentLevelIdx];
  }

  // Geometry Helpers
  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1e-6) return { x: ax, y: ay, t: 0, distSq: distSq(px, py, ax, ay) };
    let t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * abx;
    const cy = ay + t * aby;
    return { x: cx, y: cy, t, distSq: distSq(px, py, cx, cy) };
  }

  function analyzePointOnPath(px, py, level) {
    const pts = level.path;
    let minD2 = Infinity;
    let bestPt = pts[0];
    let bestSegIdx = 0;
    let bestT = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const res = closestPointOnSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      if (res.distSq < minD2) {
        minD2 = res.distSq;
        bestPt = { x: res.x, y: res.y };
        bestSegIdx = i;
        bestT = res.t;
      }
    }

    const segLen = level.cumLengths[bestSegIdx + 1] - level.cumLengths[bestSegIdx];
    const along = level.cumLengths[bestSegIdx] + segLen * bestT;
    const pct = level.totalLength > 0 ? Math.max(0, Math.min(1, along / level.totalLength)) : 0;

    return {
      dist: Math.sqrt(minD2),
      closest: bestPt,
      progress: pct,
    };
  }

  function distanceToAABB(px, py, cx, cy, halfW, halfH) {
    const dx = Math.max(Math.abs(px - cx) - halfW, 0);
    const dy = Math.max(Math.abs(py - cy) - halfH, 0);
    return Math.hypot(dx, dy);
  }

  function evaluateObstacleState(obs, t) {
    if (obs.type === 'piston') {
      const s = Math.sin(t * obs.speed + obs.phase);
      return {
        x: obs.cx + obs.dx * s,
        y: obs.cy + obs.dy * s,
      };
    }
    if (obs.type === 'sweeper') {
      const s = Math.sin(t * obs.speed + obs.phase);
      return {
        x: obs.cx + obs.dx * s,
        y: obs.cy + obs.dy * s,
      };
    }
    if (obs.type === 'rotor') {
      const baseAngle = t * obs.speed + obs.phase;
      const blades = [];
      for (let i = 0; i < obs.blades; i++) {
        const a = baseAngle + (i * Math.PI * 2) / obs.blades;
        blades.push({
          x1: obs.cx,
          y1: obs.cy,
          x2: obs.cx + Math.cos(a) * obs.bladeLength,
          y2: obs.cy + Math.sin(a) * obs.bladeLength,
        });
      }
      return { blades };
    }
    if (obs.type === 'pulseGate') {
      const cycle = ((t + obs.phase) % obs.period + obs.period) % obs.period;
      let mode = 'idle';
      if (cycle >= obs.fireStart) mode = 'active';
      else if (cycle >= obs.warnStart) mode = 'warn';
      const chargeProgress =
        mode === 'warn' ? (cycle - obs.warnStart) / (obs.fireStart - obs.warnStart) : 0;
      return { mode, chargeProgress };
    }
    return {};
  }

  /**
   * Checks a single logical coordinate (px, py) against corridor walls & active obstacles.
   * Returns { hit, reason, dangerRatio, wallPoint }
   */
  function checkPointCollision(px, py, level, t) {
    const pathInfo = analyzePointOnPath(px, py, level);
    const dStart = Math.hypot(px - level.start.x, py - level.start.y);
    const dEnd = Math.hypot(px - level.end.x, py - level.end.y);

    const inStartPad = dStart <= level.start.radius - level.probeRadius;
    const inEndPad = dEnd <= level.end.radius - level.probeRadius;

    const maxSafeDist = level.halfWidth - level.probeRadius;
    const wallClearance = maxSafeDist - pathInfo.dist;

    let minObsClearance = Infinity;

    // Wall check (skip if cleanly inside start/end circular terminal pads)
    if (!inStartPad && !inEndPad && wallClearance < 0) {
      return {
        hit: true,
        reason: '高壓管壁短路',
        dangerRatio: 1,
        wallPoint: pathInfo.closest,
        progress: pathInfo.progress,
      };
    }

    // Dynamic obstacle check
    for (const obs of level.obstacles) {
      const st = evaluateObstacleState(obs, t);

      if (obs.type === 'piston') {
        const d = distanceToAABB(px, py, st.x, st.y, obs.width / 2, obs.height / 2);
        const clr = d - level.probeRadius;
        minObsClearance = Math.min(minObsClearance, clr);
        if (clr < 0) {
          return { hit: true, reason: '撞擊液壓活塞閘門', dangerRatio: 1, wallPoint: { x: st.x, y: st.y }, progress: pathInfo.progress };
        }
      } else if (obs.type === 'sweeper') {
        const d = Math.hypot(px - st.x, py - st.y);
        const clr = d - (obs.radius + level.probeRadius);
        minObsClearance = Math.min(minObsClearance, clr);
        if (clr < 0) {
          return { hit: true, reason: '觸及巡弋電漿球', dangerRatio: 1, wallPoint: { x: st.x, y: st.y }, progress: pathInfo.progress };
        }
      } else if (obs.type === 'rotor') {
        const hubClr = Math.hypot(px - obs.cx, py - obs.cy) - (7 + level.probeRadius);
        minObsClearance = Math.min(minObsClearance, hubClr);
        if (hubClr < 0) {
          return { hit: true, reason: '撞擊旋轉電弧軸心', dangerRatio: 1, wallPoint: { x: obs.cx, y: obs.cy }, progress: pathInfo.progress };
        }
        for (const b of st.blades) {
          const seg = closestPointOnSegment(px, py, b.x1, b.y1, b.x2, b.y2);
          const clr = Math.sqrt(seg.distSq) - (obs.radius + level.probeRadius);
          minObsClearance = Math.min(minObsClearance, clr);
          if (clr < 0) {
            return { hit: true, reason: '遭旋轉電弧扇葉擊中', dangerRatio: 1, wallPoint: { x: seg.x, y: seg.y }, progress: pathInfo.progress };
          }
        }
      } else if (obs.type === 'pulseGate' && st.mode === 'active') {
        const seg = closestPointOnSegment(px, py, obs.x1, obs.y1, obs.x2, obs.y2);
        const clr = Math.sqrt(seg.distSq) - (obs.radius + level.probeRadius);
        minObsClearance = Math.min(minObsClearance, clr);
        if (clr < 0) {
          return { hit: true, reason: '觸發高壓脈衝電閘', dangerRatio: 1, wallPoint: { x: seg.x, y: seg.y }, progress: pathInfo.progress };
        }
      }
    }

    // Compute normalized dangerRatio (0 = center, 1 = touching edge)
    const wallRatio = maxSafeDist > 0 ? Math.max(0, Math.min(1, pathInfo.dist / maxSafeDist)) : 0;
    const obsRatio = minObsClearance < 26 ? Math.max(0, Math.min(1, 1 - minObsClearance / 26)) : 0;
    const combinedDanger = Math.max(wallRatio, obsRatio);

    // Compute exact wall surface point toward probe for lightning arc visualization
    let wallPt = null;
    if (pathInfo.dist > 0.5) {
      const nx = (px - pathInfo.closest.x) / pathInfo.dist;
      const ny = (py - pathInfo.closest.y) / pathInfo.dist;
      wallPt = {
        x: pathInfo.closest.x + nx * level.halfWidth,
        y: pathInfo.closest.y + ny * level.halfWidth,
      };
    }

    return {
      hit: false,
      dangerRatio: combinedDanger,
      wallPoint: wallPt,
      progress: pathInfo.progress,
      reachedEnd: dEnd <= level.end.radius - level.probeRadius * 0.4,
    };
  }

  // VFX Helpers
  function spawnSparks(x, y, count, color, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (60 + Math.random() * 240) * speedScale;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.25 + Math.random() * 0.45,
        maxLife: 0.7,
        size: 1.8 + Math.random() * 2.8,
        color,
      });
    }
  }

  function spawnShockwave(x, y, color, maxR = 85) {
    shockwaves.push({ x, y, r: 8, maxR, color, life: 0.4, maxLife: 0.4 });
  }

  function triggerShake(intensity, duration, color = '#ff2a6d') {
    shakeIntensity = intensity;
    shakeTime = duration;
    flashAlpha = 0.34;
    flashColor = color;
  }

  function showToast(msg, type = 'warn') {
    toastBanner.textContent = msg;
    toastBanner.className = `toast-banner show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastBanner.classList.remove('show');
    }, 1800);
  }

  // UI & Level Management
  function buildLevelTabs() {
    levelTabsEl.innerHTML = '';
    window.LEVELS.forEach((lvl, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `level-tab ${idx === currentLevelIdx ? 'active' : ''}`;
      btn.style.setProperty('--tab-accent', lvl.accent);

      const rec = records[lvl.id];
      let badgeHtml = `<span class="tab-badge">${lvl.tierLabel}</span>`;
      if (rec && rec.rank === 'S') {
        badgeHtml = `<span class="tab-badge rank-s">S 級</span>`;
      } else if (rec) {
        badgeHtml = `<span class="tab-badge cleared">已通關</span>`;
      }

      btn.innerHTML = `
        <div class="level-tab-top">
          <span>${lvl.code}</span>
          ${badgeHtml}
        </div>
        <div class="level-tab-name">${lvl.name}</div>
      `;
      btn.addEventListener('click', () => {
        audio.playClick();
        selectLevel(idx, true);
      });
      levelTabsEl.appendChild(btn);
    });
  }

  function renderShieldMeter() {
    hudShields.innerHTML = '';
    for (let i = 0; i < maxShields; i++) {
      const cell = document.createElement('div');
      const filled = i < shieldsRemaining;
      cell.className = `shield-cell ${filled ? (shieldsRemaining === 1 ? 'crimson' : 'filled') : ''}`;
      hudShields.appendChild(cell);
    }
  }

  function setStatusPill(mode, label) {
    hudStatusPill.className = `status-pill ${mode}`;
    hudStatusPill.textContent = label;
  }

  function updateTelemetry() {
    const lvl = getLevel();
    hudSectorName.textContent = `${lvl.code} ${lvl.name}`;

    if (lvl.timeLimit > 0) {
      const rem = Math.max(0, lvl.timeLimit - runTime);
      hudTimer.textContent = `${rem.toFixed(2)}s`;
      hudTimer.style.color = rem <= 10 && state === 'playing' ? '#ff2a6d' : '#ffffff';
    } else {
      hudTimer.textContent = `${runTime.toFixed(2)}s`;
      hudTimer.style.color = '#ffffff';
    }

    const pct = Math.round(progress * 100);
    hudProgressText.textContent = `${pct}%`;
    hudProgressFill.style.width = `${pct}%`;

    const rec = records[lvl.id];
    hudBestRecord.textContent = rec ? `${rec.bestTime.toFixed(2)}s (${rec.rank})` : '--.--s';
  }

  function showBriefingOverlay() {
    const lvl = getLevel();
    state = 'briefing';
    canvasStage.classList.remove('active-run');
    audio.stopHum();

    overlayCard.className = 'overlay-card panel-bevel';
    overlayTag.textContent = `${lvl.code} // ${lvl.enName}`;
    overlayTitle.textContent = lvl.name;
    overlayDesc.textContent = lvl.brief;

    specDiff.textContent = lvl.stars;
    specWidth.textContent = `${lvl.corridorWidth} px`;
    specTime.textContent = lvl.timeLimit > 0 ? `${lvl.timeLimit} 秒倒數` : '無時限';
    specThreat.textContent = lvl.threat;

    overlaySpecs.classList.remove('hidden');
    overlayStats.classList.add('hidden');
    overlayPrimaryBtn.innerHTML = '<span>⚡ 進入戰備 (移入 START 啟動)</span>';
    overlayNextBtn.classList.add('hidden');

    stageOverlay.classList.add('visible');
    setStatusPill('standby', 'STANDBY 待命');
  }

  function enterStandby() {
    const lvl = getLevel();
    state = 'standby';
    stageOverlay.classList.remove('visible');
    canvasStage.classList.remove('active-run');
    audio.stopHum();

    maxShields = hardcoreMode ? 1 : lvl.shields;
    shieldsRemaining = maxShields;
    hitsTaken = 0;
    invulnTimer = 0;
    runTime = 0;
    lastWarnSecond = -1;
    progress = 0;
    dangerRatio = 0;
    nearestWallPoint = null;
    probe = { x: lvl.start.x, y: lvl.start.y };
    prevProbe = null;
    trail = [];

    renderShieldMeter();
    updateTelemetry();
    setStatusPill('standby', 'WAIT START 請觸碰起點');
    showToast('請將游標移入綠色 START 充電座開始計時', 'warn');
  }

  function selectLevel(idx, showBrief = true) {
    currentLevelIdx = idx;
    const lvl = getLevel();
    maxShields = hardcoreMode ? 1 : lvl.shields;
    shieldsRemaining = maxShields;
    hitsTaken = 0;
    runTime = 0;
    progress = 0;
    probe = { x: lvl.start.x, y: lvl.start.y };
    prevProbe = null;
    trail = [];

    buildLevelTabs();
    renderShieldMeter();
    updateTelemetry();

    if (showBrief) {
      showBriefingOverlay();
    } else {
      enterStandby();
    }
  }

  function handleCollision(hitReason, hitX, hitY) {
    if (invulnTimer > 0 && shieldsRemaining > 1 && !hardcoreMode) return;

    hitsTaken += 1;
    shieldsRemaining = Math.max(0, shieldsRemaining - 1);
    renderShieldMeter();

    if (hardcoreMode || shieldsRemaining <= 0) {
      // Fatal short-circuit
      state = 'failed';
      audio.stopHum();
      audio.playShortCircuit();
      canvasStage.classList.remove('active-run');
      spawnSparks(hitX, hitY, 44, '#ff2a6d', 1.35);
      spawnSparks(hitX, hitY, 20, '#ffb800', 1.1);
      spawnShockwave(hitX, hitY, '#ff2a6d', 120);
      triggerShake(13, 0.42, '#ff2a6d');

      setStatusPill('danger', 'SHORT CIRCUIT 短路');

      const lvl = getLevel();
      overlayCard.className = 'overlay-card panel-bevel danger-mode';
      overlayTag.textContent = `${lvl.code} // CIRCUIT OVERLOAD`;
      overlayTitle.textContent = '高壓短路失敗！';
      overlayDesc.textContent = `失敗原因：${hitReason}（推進進度 ${Math.round(progress * 100)}%）。穩住節奏，避開高壓電弧與動態機具！`;

      overlaySpecs.classList.add('hidden');
      overlayStats.classList.remove('hidden');
      resTime.textContent = `${runTime.toFixed(2)}s`;
      resHits.textContent = `${hitsTaken}`;
      resRank.textContent = 'FAIL';
      resRank.style.color = '#ff2a6d';

      overlayPrimaryBtn.innerHTML = '<span>↺ 立即重新挑戰 (R)</span>';
      overlayNextBtn.classList.add('hidden');
      stageOverlay.classList.add('visible');
    } else {
      // Non-fatal shield damage
      invulnTimer = 1.05;
      audio.playShieldHit();
      spawnSparks(hitX, hitY, 22, '#ffb800', 1.0);
      spawnShockwave(hitX, hitY, '#ffb800', 65);
      triggerShake(7, 0.22, '#ffb800');
      showToast(`⚡ ${hitReason}！剩餘護盾 ${shieldsRemaining} 格`, 'danger');
    }
  }

  function handleStageClear() {
    const lvl = getLevel();
    state = 'cleared';
    audio.stopHum();
    audio.playVictory();
    canvasStage.classList.remove('active-run');

    spawnSparks(lvl.end.x, lvl.end.y, 48, '#39ff14', 1.3);
    spawnSparks(lvl.end.x, lvl.end.y, 28, '#00f0ff', 1.1);
    spawnShockwave(lvl.end.x, lvl.end.y, '#39ff14', 135);
    triggerShake(5, 0.2, '#39ff14');

    let rank = 'B';
    if (hitsTaken === 0 && runTime <= lvl.parTime * 1.15) rank = 'S';
    else if (hitsTaken === 0 || (hitsTaken <= 1 && runTime <= lvl.parTime * 1.55)) rank = 'A';

    const prev = records[lvl.id];
    const rankOrder = { S: 3, A: 2, B: 1 };
    const isNewBest = !prev || runTime < prev.bestTime;
    const bestRank = prev && rankOrder[prev.rank] > rankOrder[rank] ? prev.rank : rank;
    records[lvl.id] = {
      bestTime: prev ? Math.min(prev.bestTime, runTime) : runTime,
      rank: bestRank,
    };
    saveRecords();
    buildLevelTabs();
    updateTelemetry();

    setStatusPill('cleared', 'CLEARED 安全通關');

    overlayCard.className = 'overlay-card panel-bevel success-mode';
    overlayTag.textContent = `${lvl.code} // ${isNewBest ? 'NEW RECORD 破紀錄通關' : 'CIRCUIT COMPLETE'}`;
    overlayTitle.textContent = `${lvl.name} 通關！`;
    overlayDesc.textContent =
      rank === 'S'
        ? '無傷且高速完成導軌穿越！精準操控堪比工業機械臂。'
        : '成功將電弧探針引導至終端底座，電力迴路穩定閉合！';

    overlaySpecs.classList.add('hidden');
    overlayStats.classList.remove('hidden');
    resTime.textContent = `${runTime.toFixed(2)}s`;
    resHits.textContent = `${hitsTaken}`;
    resRank.textContent = rank;
    resRank.style.color = rank === 'S' ? '#ffb800' : rank === 'A' ? '#00f0ff' : '#39ff14';

    overlayPrimaryBtn.innerHTML = '<span>↺ 再刷一次最佳紀錄</span>';
    if (currentLevelIdx < window.LEVELS.length - 1) {
      overlayNextBtn.classList.remove('hidden');
    } else {
      overlayNextBtn.classList.add('hidden');
    }
    stageOverlay.classList.add('visible');
  }

  // Pointer Mapping & Swept Movement
  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left - view.offsetX) / view.scale;
    const y = (clientY - rect.top - view.offsetY) / view.scale;
    return { x, y };
  }

  function processPointerMove(clientX, clientY) {
    const pt = clientToLogical(clientX, clientY);
    pointerInCanvas = true;
    const lvl = getLevel();

    if (state === 'standby') {
      probe = pt;
      const dStart = Math.hypot(pt.x - lvl.start.x, pt.y - lvl.start.y);
      if (dStart <= lvl.start.radius - 4) {
        state = 'playing';
        prevProbe = { x: pt.x, y: pt.y };
        runTime = 0;
        lastWarnSecond = -1;
        canvasStage.classList.add('active-run');
        audio.playEngage();
        audio.startHum();
        spawnSparks(lvl.start.x, lvl.start.y, 18, '#00f0ff', 0.9);
        spawnShockwave(lvl.start.x, lvl.start.y, '#00f0ff', 70);
        setStatusPill('live', 'LIVE 高壓導通中');
        showToast('⚡ 探針已導通！穩住前進至 GOAL', 'success');
      }
      return;
    }

    if (state !== 'playing') return;

    const startX = prevProbe ? prevProbe.x : probe.x;
    const startY = prevProbe ? prevProbe.y : probe.y;
    const dx = pt.x - startX;
    const dy = pt.y - startY;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 2.2));

    for (let s = 1; s <= steps; s++) {
      if (state !== 'playing') break;
      const ratio = s / steps;
      const sx = startX + dx * ratio;
      const sy = startY + dy * ratio;

      const res = checkPointCollision(sx, sy, lvl, simTime);
      probe = { x: sx, y: sy };
      progress = Math.max(progress, res.progress);
      dangerRatio = res.dangerRatio;
      nearestWallPoint = res.wallPoint;

      if (res.hit) {
        handleCollision(res.reason, sx, sy);
        if (state !== 'playing') break;
      } else if (res.reachedEnd) {
        handleStageClear();
        break;
      }
    }

    prevProbe = { x: probe.x, y: probe.y };
    if (state === 'playing') {
      trail.push({ x: probe.x, y: probe.y, life: 0.25 });
      if (trail.length > 26) trail.shift();
    }
  }

  // Canvas Resize & HiDPI
  function resizeCanvas() {
    const rect = canvasStage.getBoundingClientRect();
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.width = Math.max(320, rect.width);
    view.height = Math.max(240, rect.height);

    canvas.width = Math.round(view.width * view.dpr);
    canvas.height = Math.round(view.height * view.dpr);

    const sx = view.width / window.LOGICAL_WIDTH;
    const sy = view.height / window.LOGICAL_HEIGHT;
    view.scale = Math.min(sx, sy);
    view.offsetX = (view.width - window.LOGICAL_WIDTH * view.scale) * 0.5;
    view.offsetY = (view.height - window.LOGICAL_HEIGHT * view.scale) * 0.5;
  }

  // Rendering Functions
  function drawLightning(x1, y1, x2, y2, color, segments = 5, jitter = 6) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const mx = x1 + (x2 - x1) * t + (Math.random() - 0.5) * jitter * 2;
      const my = y1 + (y2 - y1) * t + (Math.random() - 0.5) * jitter * 2;
      ctx.lineTo(mx, my);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function drawChamberBackdrop(lvl) {
    // Sector blueprint watermark
    ctx.save();
    ctx.fillStyle = 'rgba(140, 175, 210, 0.045)';
    ctx.font = '800 54px "Chakra Petch", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(lvl.enName, window.LOGICAL_WIDTH - 36, window.LOGICAL_HEIGHT - 28);

    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 184, 0, 0.25)';
    ctx.fillText(`SECTOR ${lvl.code} // CORRIDOR ${lvl.corridorWidth}PX`, 28, 34);

    // Subtle sub-grid ticks inside logical stage
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let x = 100; x < window.LOGICAL_WIDTH; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, window.LOGICAL_HEIGHT);
      ctx.stroke();
    }
    for (let y = 100; y < window.LOGICAL_HEIGHT; y += 100) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(window.LOGICAL_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawConduitTrack(lvl) {
    const pts = lvl.path;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    };

    // 1. Heavy steel outer pipe shadow & casing
    tracePath();
    ctx.strokeStyle = '#070a0f';
    ctx.lineWidth = lvl.corridorWidth + 28;
    ctx.stroke();

    tracePath();
    ctx.strokeStyle = '#242e3d';
    ctx.lineWidth = lvl.corridorWidth + 20;
    ctx.stroke();

    // 2. Electrified neon wall rim
    const wallGlowColor =
      state === 'playing' && dangerRatio > 0.72 ? '#ff2a6d' : lvl.accent;
    tracePath();
    ctx.strokeStyle = wallGlowColor;
    ctx.shadowColor = wallGlowColor;
    ctx.shadowBlur = state === 'playing' ? 14 + dangerRatio * 14 : 10;
    ctx.lineWidth = lvl.corridorWidth + 6;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 3. Recessed safe inner conduit channel
    tracePath();
    ctx.strokeStyle = '#0c121a';
    ctx.lineWidth = lvl.corridorWidth;
    ctx.stroke();

    // 4. Inner floor subtle steel sheen
    tracePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = Math.max(4, lvl.corridorWidth - 14);
    ctx.stroke();

    // 5. Animated directional energy guide dashes
    tracePath();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 18]);
    ctx.lineDashOffset = -simTime * 55;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  function drawTerminalPads(lvl) {
    // START PAD
    const s = lvl.start;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 4.5);

    ctx.save();
    // Outer ring
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius + 6, 0, Math.PI * 2);
    ctx.fillStyle = '#18222e';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = state === 'standby' ? '#39ff14' : '#00f0ff';
    ctx.shadowColor = state === 'standby' ? '#39ff14' : '#00f0ff';
    ctx.shadowBlur = state === 'standby' ? 16 + pulse * 10 : 8;
    ctx.stroke();

    // Safe pad fill
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.fillStyle = state === 'standby' ? 'rgba(57, 255, 20, 0.22)' : 'rgba(0, 240, 255, 0.14)';
    ctx.fill();

    if (state === 'standby') {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius + 10 + pulse * 10, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(57, 255, 20, ${0.55 - pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', s.x, s.y);
    ctx.restore();

    // GOAL PAD
    const e = lvl.end;
    ctx.save();
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + 6, 0, Math.PI * 2);
    ctx.fillStyle = '#18222e';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffb800';
    ctx.shadowColor = '#ffb800';
    ctx.shadowBlur = 14 + pulse * 8;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 184, 0, 0.18)';
    ctx.fill();

    // Rotating dashed inner target ring
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(simTime * 1.4);
    ctx.beginPath();
    ctx.arc(0, 0, e.radius - 8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 220, 100, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#fff5d6';
    ctx.font = '800 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOAL', e.x, e.y);
    ctx.restore();
  }

  function drawObstacles(lvl) {
    for (const obs of lvl.obstacles) {
      const st = evaluateObstacleState(obs, simTime);

      if (obs.type === 'piston') {
        // Guide rail
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 184, 0, 0.25)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(obs.cx - obs.dx, obs.cy - obs.dy);
        ctx.lineTo(obs.cx + obs.dx, obs.cy + obs.dy);
        ctx.stroke();

        // Piston body
        const x = st.x - obs.width / 2;
        const y = st.y - obs.height / 2;
        ctx.fillStyle = '#262f3d';
        ctx.strokeStyle = '#ff2a6d';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#ff2a6d';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.roundRect(x, y, obs.width, obs.height, 4);
        ctx.fill();
        ctx.stroke();

        // Glowing hazard core strip
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ff2a6d';
        ctx.fillRect(st.x - obs.width * 0.28, st.y - obs.height * 0.22, obs.width * 0.56, obs.height * 0.44);
        ctx.restore();
      } else if (obs.type === 'sweeper') {
        ctx.save();
        // Rail
        ctx.strokeStyle = 'rgba(255, 42, 109, 0.22)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(obs.cx - obs.dx, obs.cy - obs.dy);
        ctx.lineTo(obs.cx + obs.dx, obs.cy + obs.dy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Plasma sphere
        ctx.beginPath();
        ctx.arc(st.x, st.y, obs.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#ff2a6d';
        ctx.shadowColor = '#ff2a6d';
        ctx.shadowBlur = 18;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(st.x, st.y, obs.radius * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe6ee';
        ctx.fill();
        ctx.restore();
      } else if (obs.type === 'rotor') {
        ctx.save();
        // Blades
        for (const b of st.blades) {
          ctx.strokeStyle = '#ff2a6d';
          ctx.lineWidth = obs.radius * 2;
          ctx.lineCap = 'round';
          ctx.shadowColor = '#ff2a6d';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.moveTo(b.x1, b.y1);
          ctx.lineTo(b.x2, b.y2);
          ctx.stroke();

          ctx.strokeStyle = '#ffd5e3';
          ctx.lineWidth = 2;
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.moveTo(b.x1, b.y1);
          ctx.lineTo(b.x2, b.y2);
          ctx.stroke();
        }

        // Hub
        ctx.beginPath();
        ctx.arc(obs.cx, obs.cy, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#252e3c';
        ctx.strokeStyle = '#ffb800';
        ctx.lineWidth = 2.5;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (obs.type === 'pulseGate') {
        ctx.save();
        // Emitters
        for (const pt of [{ x: obs.x1, y: obs.y1 }, { x: obs.x2, y: obs.y2 }]) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = st.mode === 'active' ? '#ff2a6d' : st.mode === 'warn' ? '#ffb800' : '#3a4a60';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#0e131b';
          ctx.stroke();
        }

        if (st.mode === 'warn') {
          ctx.strokeStyle = `rgba(255, 184, 0, ${0.4 + 0.5 * Math.sin(simTime * 28)})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(obs.x1, obs.y1);
          ctx.lineTo(obs.x2, obs.y2);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (st.mode === 'active') {
          drawLightning(obs.x1, obs.y1, obs.x2, obs.y2, '#ff2a6d', 6, 4);
          drawLightning(obs.x1, obs.y1, obs.x2, obs.y2, '#ffffff', 5, 2.5);
        }
        ctx.restore();
      }
    }
  }

  function drawProbeAndFX(lvl) {
    // Motion trail
    if (trail.length > 1) {
      ctx.save();
      for (let i = 1; i < trail.length; i++) {
        const p0 = trail[i - 1];
        const p1 = trail[i];
        const alpha = (i / trail.length) * 0.45;
        ctx.strokeStyle = `rgba(0, 240, 255, ${alpha})`;
        ctx.lineWidth = (i / trail.length) * (lvl.probeRadius * 1.4);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Proximity crackling arc when close to walls
    if (state === 'playing' && dangerRatio > 0.62 && nearestWallPoint) {
      const arcColor = dangerRatio > 0.82 ? '#ff2a6d' : '#ffb800';
      drawLightning(probe.x, probe.y, nearestWallPoint.x, nearestWallPoint.y, arcColor, 4, 4);
    }

    // Probe ring
    if (state === 'playing' || (state === 'standby' && pointerInCanvas)) {
      const flickerSkip = invulnTimer > 0 && Math.floor(simTime * 22) % 2 === 0;
      if (!flickerSkip) {
        ctx.save();
        const r = lvl.probeRadius;
        const probeColor =
          state !== 'playing'
            ? '#39ff14'
            : dangerRatio > 0.8
              ? '#ff2a6d'
              : dangerRatio > 0.58
                ? '#ffb800'
                : '#00f0ff';

        // Outer electric aura
        ctx.beginPath();
        ctx.arc(probe.x, probe.y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = probeColor;
        ctx.lineWidth = 2.5;
        ctx.shadowColor = probeColor;
        ctx.shadowBlur = 16;
        ctx.stroke();

        // Metallic buzz-wire ring body
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(probe.x, probe.y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#0d141c';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#e5f6ff';
        ctx.stroke();

        // Glowing center electrode
        ctx.beginPath();
        ctx.arc(probe.x, probe.y, r * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = probeColor;
        ctx.fill();
        ctx.restore();
      }
    }

    // Shockwaves
    for (const sw of shockwaves) {
      const t = 1 - sw.life / sw.maxLife;
      const r = 8 + (sw.maxR - 8) * t;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife);
      ctx.lineWidth = 3 * (1 - t) + 1;
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Main Animation Loop
  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    simTime += dt;

    const lvl = getLevel();

    if (state === 'playing') {
      runTime += dt;
      if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);

      // Re-evaluate stationary probe against moving obstacles!
      const check = checkPointCollision(probe.x, probe.y, lvl, simTime);
      dangerRatio = check.dangerRatio;
      nearestWallPoint = check.wallPoint;
      audio.updateHum(dangerRatio);

      if (check.hit) {
        handleCollision(check.reason, probe.x, probe.y);
      } else if (lvl.timeLimit > 0) {
        const rem = lvl.timeLimit - runTime;
        const sec = Math.ceil(rem);
        if (rem > 0 && sec <= 10 && sec !== lastWarnSecond) {
          lastWarnSecond = sec;
          audio.playTickWarning();
        }
        if (rem <= 0) {
          shieldsRemaining = 0;
          handleCollision('反應爐超時過載', probe.x, probe.y);
        }
      }
      updateTelemetry();
    }

    // Update particles & trail
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      shockwaves[i].life -= dt;
      if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 1.4);

    // Draw Frame
    ctx.save();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);

    const sx = shakeTime > 0 ? (Math.random() - 0.5) * shakeIntensity * 2 : 0;
    const sy = shakeTime > 0 ? (Math.random() - 0.5) * shakeIntensity * 2 : 0;

    ctx.translate(view.offsetX + sx, view.offsetY + sy);
    ctx.scale(view.scale, view.scale);

    drawChamberBackdrop(lvl);
    drawConduitTrack(lvl);
    drawTerminalPads(lvl);
    drawObstacles(lvl);
    drawProbeAndFX(lvl);

    ctx.restore();

    if (flashAlpha > 0) {
      ctx.save();
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.restore();
    }

    requestAnimationFrame(tick);
  }

  // Event Wiring
  canvas.addEventListener('pointermove', (e) => {
    processPointerMove(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerdown', (e) => {
    audio.ensureContext();
    processPointerMove(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerleave', () => {
    pointerInCanvas = false;
    if (state === 'playing') {
      shieldsRemaining = 0;
      handleCollision('探針移出高壓作業區', probe.x, probe.y);
    }
  });

  overlayPrimaryBtn.addEventListener('click', () => {
    audio.playClick();
    enterStandby();
  });

  overlayNextBtn.addEventListener('click', () => {
    audio.playClick();
    if (currentLevelIdx < window.LEVELS.length - 1) {
      selectLevel(currentLevelIdx + 1, true);
    }
  });

  hardcoreToggle.addEventListener('click', () => {
    hardcoreMode = !hardcoreMode;
    hardcoreToggle.classList.toggle('active', hardcoreMode);
    audio.playClick();
    showToast(
      hardcoreMode ? '☠️ 已開啟「一觸即爆」極限模式' : '🛡️ 已恢復標準護盾容錯模式',
      hardcoreMode ? 'danger' : 'success'
    );
    if (state !== 'playing') {
      selectLevel(currentLevelIdx, state === 'briefing');
    }
  });

  audioToggle.addEventListener('click', () => {
    const next = !audio.enabled;
    audio.setEnabled(next);
    audioToggle.classList.toggle('active', next);
    audioToggle.querySelector('.btn-label').textContent = next ? '音效 ON' : '音效 OFF';
    if (next) audio.playClick();
  });

  resetBtn.addEventListener('click', () => {
    audio.playClick();
    enterStandby();
  });

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (key === 'r') {
      audio.playClick();
      enterStandby();
    } else if (key === 'm') {
      audioToggle.click();
    } else if (['1', '2', '3', '4', '5'].includes(key)) {
      const idx = Number(key) - 1;
      if (idx < window.LEVELS.length) {
        audio.playClick();
        selectLevel(idx, true);
      }
    }
  });

  window.addEventListener('resize', resizeCanvas);

  // Initialize
  resizeCanvas();
  selectLevel(0, true);
  requestAnimationFrame(tick);
})();
