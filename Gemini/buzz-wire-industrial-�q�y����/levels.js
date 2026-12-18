/**
 * Level definitions & smooth industrial conduit geometry builder for VOLT-RUNNER.
 * Logical coordinate space: 1200 x 640
 */

const LOGICAL_WIDTH = 1200;
const LOGICAL_HEIGHT = 640;

/**
 * Rounds corners of a polyline using quadratic Bezier sampling so industrial pipes
 * have smooth bends rather than harsh pixel corners.
 */
function buildSmoothPolyline(rawPoints, cornerRadius = 26, stepsPerCorner = 10) {
  if (rawPoints.length <= 2) return rawPoints.map((p) => ({ ...p }));

  const result = [{ ...rawPoints[0] }];

  for (let i = 1; i < rawPoints.length - 1; i++) {
    const prev = rawPoints[i - 1];
    const curr = rawPoints[i];
    const next = rawPoints[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    const r = Math.min(cornerRadius, len1 * 0.42, len2 * 0.42);
    if (r < 2) {
      result.push({ ...curr });
      continue;
    }

    const pStart = {
      x: curr.x + (v1x / len1) * r,
      y: curr.y + (v1y / len1) * r,
    };
    const pEnd = {
      x: curr.x + (v2x / len2) * r,
      y: curr.y + (v2y / len2) * r,
    };

    for (let s = 0; s <= stepsPerCorner; s++) {
      const t = s / stepsPerCorner;
      const omt = 1 - t;
      result.push({
        x: omt * omt * pStart.x + 2 * omt * t * curr.x + t * t * pEnd.x,
        y: omt * omt * pStart.y + 2 * omt * t * curr.y + t * t * pEnd.y,
      });
    }
  }

  result.push({ ...rawPoints[rawPoints.length - 1] });
  return result;
}

/**
 * Precomputes cumulative distances along the polyline for fast progress % lookup.
 */
function computePathMetrics(points) {
  const cumLengths = [0];
  let totalLength = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    totalLength += d;
    cumLengths.push(totalLength);
  }
  return { cumLengths, totalLength };
}

const RAW_LEVELS = [
  {
    id: 1,
    code: 'LV.01',
    name: '試運轉車間',
    enName: 'CALIBRATION BAY',
    tierLabel: '入門',
    stars: '★☆☆☆☆ 入門',
    accent: '#00f0ff',
    corridorWidth: 56,
    probeRadius: 8,
    cornerRadius: 34,
    shields: 3,
    timeLimit: 0,
    parTime: 14,
    threat: '基礎寬幅導軌',
    brief: '將滑鼠（或手指）移入綠色 START 充電座啟動電弧探針，沿發光導軌穩定抵達 GOAL 終端即可過關。',
    waypoints: [
      { x: 110, y: 320 },
      { x: 250, y: 320 },
      { x: 250, y: 150 },
      { x: 500, y: 150 },
      { x: 500, y: 490 },
      { x: 760, y: 490 },
      { x: 760, y: 180 },
      { x: 950, y: 180 },
      { x: 950, y: 340 },
      { x: 1090, y: 340 },
    ],
    obstacles: [],
  },
  {
    id: 2,
    code: 'LV.02',
    name: '液壓管道區',
    enName: 'HYDRAULIC CONDUIT',
    tierLabel: '標準',
    stars: '★★☆☆☆ 標準',
    accent: '#39ff14',
    corridorWidth: 44,
    probeRadius: 8,
    cornerRadius: 28,
    shields: 3,
    timeLimit: 0,
    parTime: 20,
    threat: '往復液壓閘門',
    brief: '導軌寬度縮減並啟用液壓活塞閘門，請觀察活塞往復週期，抓準空檔快速通過！',
    waypoints: [
      { x: 100, y: 500 },
      { x: 230, y: 500 },
      { x: 230, y: 140 },
      { x: 440, y: 140 },
      { x: 440, y: 480 },
      { x: 620, y: 480 },
      { x: 620, y: 260 },
      { x: 780, y: 260 },
      { x: 780, y: 130 },
      { x: 970, y: 130 },
      { x: 970, y: 480 },
      { x: 1100, y: 480 },
    ],
    obstacles: [
      { type: 'piston', cx: 335, cy: 140, dx: 0, dy: 48, width: 22, height: 34, speed: 2.0, phase: 0 },
      { type: 'piston', cx: 620, cy: 370, dx: 44, dy: 0, width: 34, height: 22, speed: 2.2, phase: 1.4 },
      { type: 'piston', cx: 970, cy: 305, dx: 44, dy: 0, width: 34, height: 22, speed: 2.4, phase: 2.6 },
    ],
  },
  {
    id: 3,
    code: 'LV.03',
    name: '高壓變電站',
    enName: 'TESLA SUBSTATION',
    tierLabel: '進階',
    stars: '★★★☆☆ 進階',
    accent: '#ffb800',
    corridorWidth: 36,
    probeRadius: 7.5,
    cornerRadius: 24,
    shields: 3,
    timeLimit: 65,
    parTime: 24,
    threat: '脈衝電閘 + 旋轉電弧',
    brief: '變電站含 65 秒過載倒數！脈衝電閘在琥珀色充能閃爍後將釋放高壓電弧，旋轉電弧扇葉亦會定期掃過導軌。',
    waypoints: [
      { x: 95, y: 140 },
      { x: 320, y: 140 },
      { x: 200, y: 330 },
      { x: 360, y: 510 },
      { x: 530, y: 510 },
      { x: 530, y: 140 },
      { x: 720, y: 140 },
      { x: 720, y: 490 },
      { x: 920, y: 490 },
      { x: 920, y: 210 },
      { x: 1100, y: 210 },
    ],
    obstacles: [
      { type: 'pulseGate', x1: 500, y1: 330, x2: 560, y2: 330, period: 2.6, warnStart: 1.35, fireStart: 1.9, phase: 0.2, radius: 5 },
      { type: 'rotor', cx: 625, cy: 92, blades: 2, bladeLength: 66, speed: 2.05, phase: 0, radius: 4.5 },
      { type: 'pulseGate', x1: 690, y1: 320, x2: 750, y2: 320, period: 2.6, warnStart: 1.35, fireStart: 1.9, phase: 1.4, radius: 5 },
      { type: 'piston', cx: 920, cy: 350, dx: 42, dy: 0, width: 30, height: 20, speed: 2.5, phase: 0.5 },
    ],
  },
  {
    id: 4,
    code: 'LV.04',
    name: '磁浮熔爐心',
    enName: 'MAG-LEV FURNACE',
    tierLabel: '專家',
    stars: '★★★★☆ 專家',
    accent: '#ff7a00',
    corridorWidth: 30,
    probeRadius: 7,
    cornerRadius: 20,
    shields: 2,
    timeLimit: 55,
    parTime: 28,
    threat: '窄管髮夾彎 + 巡弋電漿球',
    brief: '護盾降至 2 格且限時 55 秒！高密度髮夾彎道搭配橫向巡弋電漿球與電弧轉子，考驗極限手眼穩定度。',
    waypoints: [
      { x: 95, y: 320 },
      { x: 195, y: 320 },
      { x: 195, y: 115 },
      { x: 350, y: 115 },
      { x: 350, y: 525 },
      { x: 505, y: 525 },
      { x: 505, y: 220 },
      { x: 660, y: 220 },
      { x: 660, y: 525 },
      { x: 825, y: 525 },
      { x: 825, y: 120 },
      { x: 995, y: 120 },
      { x: 995, y: 440 },
      { x: 1105, y: 440 },
    ],
    obstacles: [
      { type: 'piston', cx: 350, cy: 320, dx: 38, dy: 0, width: 28, height: 18, speed: 2.6, phase: 0 },
      { type: 'pulseGate', x1: 480, y1: 375, x2: 530, y2: 375, period: 2.2, warnStart: 1.1, fireStart: 1.6, phase: 0.4, radius: 4.5 },
      { type: 'rotor', cx: 582, cy: 174, blades: 2, bladeLength: 62, speed: 2.45, phase: 0.3, radius: 4.5 },
      { type: 'pulseGate', x1: 635, y1: 380, x2: 685, y2: 380, period: 2.2, warnStart: 1.1, fireStart: 1.6, phase: 1.5, radius: 4.5 },
      { type: 'sweeper', cx: 825, cy: 310, dx: 42, dy: 0, radius: 10.5, speed: 2.6, phase: 0 },
      { type: 'sweeper', cx: 995, cy: 270, dx: 42, dy: 0, radius: 10.5, speed: 2.8, phase: 3.14 },
    ],
  },
  {
    id: 5,
    code: 'LV.05',
    name: '核心反應爐',
    enName: 'OVERDRIVE REACTOR',
    tierLabel: '地獄',
    stars: '★★★★★ 地獄',
    accent: '#ff2a6d',
    corridorWidth: 25,
    probeRadius: 6.5,
    cornerRadius: 17,
    shields: 2,
    timeLimit: 48,
    parTime: 32,
    threat: '極窄導軌 + 全機具複合陣列',
    brief: '終極 25px 極窄高壓導軌與 48 秒反應爐臨界倒數！全系統工業機具同步運轉，唯有最精準的操控能安全脫出。',
    waypoints: [
      { x: 90, y: 520 },
      { x: 185, y: 520 },
      { x: 185, y: 115 },
      { x: 315, y: 115 },
      { x: 315, y: 525 },
      { x: 445, y: 525 },
      { x: 445, y: 180 },
      { x: 585, y: 180 },
      { x: 585, y: 480 },
      { x: 725, y: 480 },
      { x: 725, y: 125 },
      { x: 875, y: 125 },
      { x: 875, y: 520 },
      { x: 1015, y: 520 },
      { x: 1015, y: 170 },
      { x: 1110, y: 170 },
    ],
    obstacles: [
      { type: 'piston', cx: 185, cy: 320, dx: 36, dy: 0, width: 26, height: 17, speed: 3.0, phase: 0 },
      { type: 'pulseGate', x1: 293, y1: 320, x2: 337, y2: 320, period: 2.0, warnStart: 1.0, fireStart: 1.45, phase: 0.1, radius: 4.5 },
      { type: 'rotor', cx: 515, cy: 136, blades: 2, bladeLength: 59, speed: 2.75, phase: 0, radius: 4 },
      { type: 'sweeper', cx: 585, cy: 330, dx: 38, dy: 0, radius: 10, speed: 2.9, phase: 0.5 },
      { type: 'pulseGate', x1: 703, y1: 300, x2: 747, y2: 300, period: 2.0, warnStart: 1.0, fireStart: 1.45, phase: 1.05, radius: 4.5 },
      { type: 'rotor', cx: 800, cy: 82, blades: 2, bladeLength: 58, speed: -2.95, phase: 1.2, radius: 4 },
      { type: 'piston', cx: 875, cy: 325, dx: 36, dy: 0, width: 26, height: 17, speed: 3.15, phase: 1.6 },
      { type: 'sweeper', cx: 1015, cy: 345, dx: 38, dy: 0, radius: 10, speed: 3.3, phase: 2.2 },
    ],
  },
];

const LEVELS = RAW_LEVELS.map((lvl) => {
  const path = buildSmoothPolyline(lvl.waypoints, lvl.cornerRadius, 10);
  const { cumLengths, totalLength } = computePathMetrics(path);
  return {
    ...lvl,
    halfWidth: lvl.corridorWidth / 2,
    path,
    cumLengths,
    totalLength,
    start: { ...path[0], radius: Math.max(36, lvl.corridorWidth * 0.72) },
    end: { ...path[path.length - 1], radius: Math.max(36, lvl.corridorWidth * 0.72) },
  };
});

window.LOGICAL_WIDTH = LOGICAL_WIDTH;
window.LOGICAL_HEIGHT = LOGICAL_HEIGHT;
window.LEVELS = LEVELS;
