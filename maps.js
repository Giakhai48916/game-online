/* ============================================================================
 * Backrooms 3D — Procedural Map & Atmosphere Module (window.BRMaps)
 * Owns: Level 0 ("Mê Cung Đèn Vàng" horror lighting overhaul)
 *       Level 36 ("Sân Bay Bỏ Hoang" procedural abandoned liminal airport)
 * Constraints:
 *   - ZERO dynamic THREE.PointLight / SpotLight / RectAreaLight (game.js owns
 *     the 10 fixed PointLights to prevent mid-match shader recompilation).
 *   - Deterministic seeded PRNG so Host & Guests build 100% identical worlds.
 *   - InstancedMesh batching + full GPU disposal on map switch.
 * ========================================================================== */
(function (global) {
  'use strict';

  const TILE_WORLD = 4; // 64 game units * (4 / 64) = 4 meters per tile
  const FLOOR2_HEIGHT_3D = 4.4; // Floor 1: 0..4.4m, Floor 2: 4.4..9.2m
  const DEFAULT_TILE_SIZE = 64;
  const DEFAULT_MAP_SIZE = 35;
  const DEFAULT_CENTER_TILE = 17;
  const FLICKER_CHANNELS = 8;

  const MAPS = ['level0', 'level36', 'level37'];

  const MAP_META = {
    level0: {
      id: 'level0',
      name: 'Level 0: Mê Cung Đèn Vàng',
      shortName: 'Level 0',
      badgeText: '🟨 LEVEL 0 · Mê Cung',
      toastTitle: '🗺️ Bản đồ: LEVEL 0 — Mê Cung Đèn Vàng',
      floors: 1,
      ceilingHeight: 3.45,
      bgHex: 0x161206,
      fogHex: 0x181407,
      normalFogDensity: 0.038,
      blackoutBgHex: 0x060502,
      blackoutFogHex: 0x060502,
      blackoutFogDensity: 0.155,
      ambientColor: 0xe8d290,
      ambientIntensity: 0.62,
      hemiSky: 0xffe9a8,
      hemiGround: 0x32280e,
      hemiIntensity: 0.42,
      centerLightColor: 0xffdf6b,
      centerLightIntensity: 1.25,
      centerLightY: 2.85,
      minimapWallColor: '#5c5228',
      minimapFloorColor: '#1f1c0e',
      minimapJailColor: '#e3c852'
    },
    level36: {
      id: 'level36',
      name: 'Level 36: Sân Bay Bỏ Hoang (2 Tầng)',
      shortName: 'Level 36 · Sân Bay',
      badgeText: '✈️ LEVEL 36 · Sân Bay 2 Tầng',
      toastTitle: '✈️ Bản đồ: LEVEL 36 — Sân Bay Bỏ Hoang (2 Tầng)',
      floors: 2,
      floor2Height: FLOOR2_HEIGHT_3D,
      ceilingHeight: 9.2,
      bgHex: 0x0b1218,
      fogHex: 0x111e27,
      normalFogDensity: 0.015,
      blackoutBgHex: 0x04070a,
      blackoutFogHex: 0x04070a,
      blackoutFogDensity: 0.145,
      ambientColor: 0xdcebf5,
      ambientIntensity: 0.72,
      hemiSky: 0xeaf6ff,
      hemiGround: 0x2c3d4a,
      hemiIntensity: 0.54,
      centerLightColor: 0x99e6ff,
      centerLightIntensity: 1.35,
      centerLightY: 6.2,
      minimapWallColor: '#4c6578',
      minimapFloorColor: '#141f28',
      minimapJailColor: '#38bdf8'
    },
    level37: {
      id: 'level37',
      name: 'Level 37: Hồ Bơi Vô Tận (Poolrooms)',
      shortName: 'Level 37 · Hồ Bơi',
      badgeText: '🏊 LEVEL 37 · Hồ Bơi',
      toastTitle: '🏊 Bản đồ: LEVEL 37 — The Poolrooms (Hồ Bơi Thực Tế)',
      floors: 1,
      ceilingHeight: 4.2,
      bgHex: 0x051113,
      fogHex: 0x081a1c,
      normalFogDensity: 0.022,
      blackoutBgHex: 0x020708,
      blackoutFogHex: 0x020708,
      blackoutFogDensity: 0.150,
      ambientColor: 0xdff5f0,
      ambientIntensity: 0.32,
      hemiSky: 0xfff8eb,
      hemiGround: 0x0b3a38,
      hemiIntensity: 0.26,
      centerLightColor: 0x9ef0e6,
      centerLightIntensity: 0.85,
      centerLightY: 5.2,
      minimapWallColor: '#7ea8ab',
      minimapFloorColor: '#0e3638',
      minimapJailColor: '#2dd4bf'
    }
  };

  function getTileSize() {
    return (typeof global.TILE_SIZE === 'number' && global.TILE_SIZE > 0) ? global.TILE_SIZE : DEFAULT_TILE_SIZE;
  }

  function getMapSize() {
    return (typeof global.MAP_SIZE === 'number' && global.MAP_SIZE > 0) ? global.MAP_SIZE : DEFAULT_MAP_SIZE;
  }

  function getCenterTile() {
    return (typeof global.CENTER_TILE === 'number' && global.CENTER_TILE > 0) ? global.CENTER_TILE : DEFAULT_CENTER_TILE;
  }

  function normalizeMapId(mapId) {
    if (mapId === 'level36') return 'level36';
    if (mapId === 'level37') return 'level37';
    return 'level0';
  }

  function normalizeSeed(seed) {
    const n = Number(seed);
    if (!Number.isFinite(n) || n === 0) return 13374209;
    return (Math.abs(Math.floor(n)) >>> 0) || 13374209;
  }

  // Deterministic Mulberry32 PRNG
  function mulberry32(seed) {
    let a = normalizeSeed(seed);
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, min, max) {
    return min + Math.floor(rng() * (max - min + 1));
  }

  function shuffleInPlace(rng, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function hashCell(seed, r, c) {
    let h = (normalizeSeed(seed) ^ Math.imul(r + 31, 374761393) ^ Math.imul(c + 97, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function pickRandomMapId(rngFn) {
    const r = (typeof rngFn === 'function') ? rngFn() : Math.random();
    if (r < (1 / 3)) return 'level0';
    if (r < (2 / 3)) return 'level36';
    return 'level37';
  }

  // ==========================================================================
  // 1. DETERMINISTIC GRID GENERATION (LEVEL 0 & LEVEL 36)
  // ==========================================================================

  function carveCenterJail(g, center) {
    for (let r = center - 3; r <= center + 3; r++) {
      for (let c = center - 3; c <= center + 3; c++) {
        g[r][c] = 0;
      }
    }
    for (let r = center - 2; r <= center + 2; r++) {
      for (let c = center - 2; c <= center + 2; c++) {
        const isEdgeR = (r === center - 2 || r === center + 2);
        const isEdgeC = (c === center - 2 || c === center + 2);
        if (isEdgeR && isEdgeC) g[r][c] = 1;
        else if (isEdgeR || isEdgeC) g[r][c] = 3;
        else g[r][c] = 2;
      }
    }
  }

  function enforceOuterWallsAndConnectivity(g, N, center) {
    for (let i = 0; i < N; i++) {
      g[0][i] = 1;
      g[N - 1][i] = 1;
      g[i][0] = 1;
      g[i][N - 1] = 1;
    }

    const visited = Array.from({ length: N }, () => Array(N).fill(false));
    const q = [{ r: center, c: center }];
    visited[center][center] = true;
    const d4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      for (let i = 0; i < 4; i++) {
        const nr = cur.r + d4[i][0];
        const nc = cur.c + d4[i][1];
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && !visited[nr][nc] && g[nr][nc] !== 1) {
          visited[nr][nc] = true;
          q.push({ r: nr, c: nc });
        }
      }
    }
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (g[r][c] !== 1 && !visited[r][c]) g[r][c] = 1;
      }
    }
    return g;
  }

  function generateLevel0Grid(seed) {
    const N = getMapSize();
    const center = getCenterTile();
    const rng = mulberry32(seed);
    const g = Array.from({ length: N }, () => Array(N).fill(1));
    const dirs = [[-2, 0], [2, 0], [0, -2], [0, 2]];
    const stack = [{ r: 1, c: 1 }];
    g[1][1] = 0;

    while (stack.length > 0) {
      const cur = stack[stack.length - 1];
      const order = dirs.slice();
      shuffleInPlace(rng, order);
      let carved = false;
      for (let i = 0; i < order.length; i++) {
        const nr = cur.r + order[i][0];
        const nc = cur.c + order[i][1];
        if (nr > 0 && nr < N - 1 && nc > 0 && nc < N - 1 && g[nr][nc] === 1) {
          g[cur.r + order[i][0] / 2][cur.c + order[i][1] / 2] = 0;
          g[nr][nc] = 0;
          stack.push({ r: nr, c: nc });
          carved = true;
          break;
        }
      }
      if (!carved) stack.pop();
    }

    // Carve 9 eerie open Backrooms rooms (2x3, 3x3, 4x3) — some with a central pillar
    // matching the wide liminal pillar rooms in the Level 0 reference images!
    for (let k = 0; k < 9; k++) {
      const rh = randInt(rng, 2, 4);
      const rw = randInt(rng, 2, 4);
      const rr = randInt(rng, 2, N - 3 - rh);
      const cc = randInt(rng, 2, N - 3 - rw);
      if (Math.abs(rr + rh * 0.5 - center) < 5.5 && Math.abs(cc + rw * 0.5 - center) < 5.5) continue;
      for (let r = rr; r < rr + rh; r++) {
        for (let c = cc; c < cc + rw; c++) {
          g[r][c] = 0;
        }
      }
      // In larger 3x3+ rooms, optionally place 1 central structural pillar
      if (rh >= 3 && rw >= 3 && rng() < 0.55) {
        g[rr + 1][cc + 1] = 1;
      }
    }

    // Open loops for smooth chases (22% of thin separating walls)
    for (let r = 2; r < N - 2; r++) {
      for (let c = 2; c < N - 2; c++) {
        if (g[r][c] === 1) {
          const horiz = g[r][c - 1] === 0 && g[r][c + 1] === 0;
          const vert = g[r - 1][c] === 0 && g[r + 1][c] === 0;
          if ((horiz || vert) && rng() < 0.22) g[r][c] = 0;
        }
      }
    }

    carveCenterJail(g, center);
    return enforceOuterWallsAndConnectivity(g, N, center);
  }

  // ==========================================================================
  // 1B. TRUE 2-FLOOR PROCEDURAL AIRPORT LAYOUT (LEVEL 36 — 35x35 x 2 FLOORS)
  // ==========================================================================

  // 13x13 local quadrant blueprints (lr=0..12, lc=0..12):
  // lr=0 & lc=0 touch outer perimeter wall; lr=12 & lc=12 border central cross concourses.
  const F1_BLUEPRINTS = {
    checkin: {
      roomSpecs: [
        { type: 'maintenance', name: 'Hành Lang Kỹ Thuật', label: 'KỸ THUẬT · STAFF ONLY', minLr: 0, maxLr: 1, minLc: 0, maxLc: 12 },
        { type: 'checkin', name: 'Sảnh Làm Thủ Tục', label: 'CHECK-IN · QUẦY VÉ', minLr: 2, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'maintenance', minLr: 0, maxLr: 1, minLc: 0, maxLc: 12 },
        { zone: 'terrazzo', minLr: 2, maxLr: 12, minLc: 0, maxLc: 12 }
      ],
      rows: [
        '.R....R....R.',
        '.###.####.##.',
        '.#.........#.',
        '.#.CC.CC.C.#.',
        '...o.....o...',
        '.#.CC.I.CC.#.',
        '.............',
        '.#.CC.CC.C.#.',
        '...o.....o...',
        '.#.X..V..X.#.',
        '.###..##..##.',
        '............#',
        '....X....X...'
      ]
    },
    baggage_claim: {
      roomSpecs: [
        { type: 'baggage_claim', name: 'Khu Nhận Hành Lý', label: 'BAGGAGE CLAIM · BĂNG CHUYỀN', minLr: 1, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'terrazzo', minLr: 0, maxLr: 12, minLc: 0, maxLc: 12 }
      ],
      rows: [
        '.............',
        '.####.####.#.',
        '.#..C.#....#.',
        '.#....o.BB.#.',
        '.###.##.BB.#.',
        '.......o...#.',
        '.#.BB.#....#.',
        '.#.BB.#.BB.#.',
        '.#....o.BB.#.',
        '.#.X..#....#.',
        '.###..###..#.',
        '............#',
        '...I.....X...'
      ]
    },
    restroom_security: {
      roomSpecs: [
        { type: 'restroom', name: 'Phòng Vệ Sinh (Nam/Nữ)', label: 'WC · PHÒNG VỆ SINH', minLr: 0, maxLr: 5, minLc: 1, maxLc: 11 },
        { type: 'security_office', name: 'Phòng Bảo Vệ', label: 'PHÒNG BẢO VỆ · SECURITY', minLr: 7, maxLr: 11, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'restroom_tile', minLr: 0, maxLr: 5, minLc: 1, maxLc: 11 },
        { zone: 'security_floor', minLr: 7, maxLr: 11, minLc: 1, maxLc: 11 }
      ],
      rows: [
        '.WWWWWWWWWWW.',
        '.WT.T.W.T.TW.',
        '.W.........W.',
        '.W..KK.KK..W.',
        '.W..WW.WW..W.',
        '.WW.WWWWWW.W.',
        '.............',
        '.GGGG.GGGGG#.',
        '.G.MM...L..#.',
        '.G....X.L..#.',
        '.G.C..o.M..#.',
        '.GGGG..GGGGG#',
        '....V....X...'
      ]
    },
    rest_lounge: {
      roomSpecs: [
        { type: 'rest_lounge', name: 'Khu Vực Nghỉ & Chờ', label: 'KHU VỰC NGHỈ · WAITING LOUNGE', minLr: 1, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'lounge_carpet', minLr: 1, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      rows: [
        '.............',
        '.###..####.#.',
        '.#.HH.#.DD.#.',
        '.#....o....#.',
        '.#.HH.#.DD.#.',
        '.##..###..##.',
        '.............',
        '.##..###..##.',
        '.#.HH.#.HH.#.',
        '.#..V.o..I.#.',
        '.###..##..##.',
        '............#',
        '...H.....X...'
      ]
    }
  };

  const F2_BLUEPRINTS = {
    gates_north: {
      gateLabels: ['GATE A04', 'GATE B12'],
      roomSpecs: [
        { type: 'boarding_gates', name: 'Cổng Bay A04 – B12', label: 'CỔNG BAY · GATE A04 / B12', minLr: 0, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'gate_carpet', minLr: 0, maxLr: 6, minLc: 1, maxLc: 11 },
        { zone: 'lounge_carpet', minLr: 8, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      rows: [
        '..J.......J..',
        '....P...P....',
        '.#....#....#.',
        '.#.HH.#.HH.#.',
        '.#....o....#.',
        '.#.HH.#.HH.#.',
        '.###..#..###.',
        '....I...X....',
        '.##..###..##.',
        '.#..H.#...V#.',
        '.###..##..##.',
        '............#',
        '....X....X...'
      ]
    },
    gates_south: {
      gateLabels: ['GATE C32', 'GATE G36'],
      roomSpecs: [
        { type: 'boarding_gates', name: 'Cổng Bay C32 – G36', label: 'CỔNG BAY · GATE C32 / G36', minLr: 0, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'gate_carpet', minLr: 0, maxLr: 7, minLc: 1, maxLc: 11 }
      ],
      rows: [
        '..J.......J..',
        '...P.....P...',
        '.####.#.####.',
        '.#....#....#.',
        '.#.HH.o.HH.#.',
        '.#..X.#.X..#.',
        '.#.H..#..H.#.',
        '.##..###..##.',
        '.....I.......',
        '.###.o.####..',
        '.#.H...H..##.',
        '............#',
        '...X.....X...'
      ]
    },
    duty_free_cafe: {
      roomSpecs: [
        { type: 'duty_free_cafe', name: 'Khu Miễn Thuế & Café', label: 'DUTY FREE · CAFÉ TẦNG 2', minLr: 1, maxLr: 11, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'lounge_carpet', minLr: 7, maxLr: 11, minLc: 1, maxLc: 11 }
      ],
      rows: [
        '.............',
        '.SSSS.SSSSSS.',
        '.S.DD.o.DD.S.',
        '.S.........S.',
        '.S.DD.C.DD.S.',
        '.S...SSS...S.',
        '....X...V....',
        '.###..###..#.',
        '.#.F..#.H..#.',
        '.#....o....#.',
        '.#.H..#.H..#.',
        '.###..###..##',
        '....X....X...'
      ]
    },
    vip_medical_wc: {
      roomSpecs: [
        { type: 'restroom_upper', name: 'Phòng Vệ Sinh Tầng 2', label: 'WC TẦNG 2 · RESTROOMS', minLr: 0, maxLr: 4, minLc: 1, maxLc: 5 },
        { type: 'medical_info', name: 'Phòng Y Tế & Thông Tin', label: 'PHÒNG Y TẾ · FIRST AID', minLr: 0, maxLr: 4, minLc: 7, maxLc: 11 },
        { type: 'vip_rest_lounge', name: 'Phòng Chờ VIP Tầng 2', label: 'VIP LOUNGE · KHU NGHỈ T2', minLr: 6, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      floorZones: [
        { zone: 'restroom_tile', minLr: 0, maxLr: 4, minLc: 1, maxLc: 5 },
        { zone: 'medical_tile', minLr: 0, maxLr: 4, minLc: 7, maxLc: 11 },
        { zone: 'lounge_carpet', minLr: 6, maxLr: 10, minLc: 1, maxLc: 11 }
      ],
      rows: [
        '.WWWWW.#####.',
        '.WT.TW.#.EE#.',
        '.W...W.#...#.',
        '.W..KW.o..C#.',
        '.WW.WW.##.##.',
        '.............',
        '.####..#####.',
        '.#.HH.#.HH.#.',
        '.#..X.o..X.#.',
        '.#.HH.#.HH.#.',
        '.###..#..###.',
        '............#',
        '...I.....X...'
      ]
    }
  };

  const CHAR_TO_WALL_TYPE = {
    '#': 'interior_wall',
    'W': 'restroom_wall',
    'G': 'sec_window',
    'S': 'shop_wall',
    'J': 'jetbridge_door'
  };

  const CHAR_TO_PROP_TYPE = {
    'C': 'counter',
    'B': 'carousel',
    'T': 'wc_stall',
    'K': 'wc_sink',
    'M': 'cctv_desk',
    'L': 'locker',
    'H': 'seating',
    'D': 'shop_shelf',
    'F': 'cafe_counter',
    'P': 'gate_podium',
    'V': 'vending',
    'I': 'kiosk',
    'X': 'pillar',
    'E': 'medical_desk',
    'R': 'maint_prop'
  };

  // Single source of truth for exact 3D mesh footprint (meters) & tight AABB propColliders.
  // wallAlign:
  //   'flush' -> back cleanly against an adjacent solid wall, facing into the open room
  //   'away'  -> shift slightly away from an adjacent solid wall so wall-side clearance >= 2.40m (>= 38 game units)
  //   'none'  -> keep centered in tile
  const PROP_SPECS = {
    pillar:       { w: 0.90, d: 0.90, hitW: 0.78, hitD: 0.78, blocksLos: true,  wallAlign: 'pillar_clear' },
    counter:      { w: 3.40, d: 1.36, blocksLos: false, wallAlign: 'away' },
    carousel:     { w: 3.64, d: 3.64, blocksLos: false, wallAlign: 'none' },
    seating:      { w: 2.36, d: 0.72, blocksLos: false, wallAlign: 'away' },
    wc_stall:     { w: 2.56, d: 2.36, blocksLos: true,  wallAlign: 'flush', enterableStall: true },
    wc_sink:      { w: 3.10, d: 1.12, blocksLos: false, wallAlign: 'flush' },
    cctv_desk:    { w: 3.00, d: 1.32, blocksLos: true,  wallAlign: 'flush' },
    locker:       { w: 2.44, d: 1.12, blocksLos: true,  wallAlign: 'flush' },
    xray_scanner: { w: 3.50, d: 1.52, blocksLos: true,  wallAlign: 'none' },
    shop_shelf:   { w: 2.76, d: 0.80, blocksLos: true,  wallAlign: 'away' },
    cafe_counter: { w: 3.46, d: 1.36, blocksLos: false, wallAlign: 'away' },
    gate_podium:  { w: 2.44, d: 1.18, blocksLos: false, wallAlign: 'away' },
    vending:      { w: 1.56, d: 1.06, blocksLos: true,  wallAlign: 'flush' },
    kiosk:        { w: 2.56, d: 0.52, blocksLos: true,  wallAlign: 'away' },
    medical_desk: { w: 2.64, d: 1.24, blocksLos: true,  wallAlign: 'flush' },
    maint_prop:   { w: 2.20, d: 1.48, blocksLos: true,  wallAlign: 'flush' }
  };

  function isReservedElevatorCell(r, c) {
    return (r === 13 && (c === 21 || c === 22)) || (r === 21 && (c === 12 || c === 13));
  }

  function isReservedElevatorFront(r, c) {
    return (r === 14 && (c === 21 || c === 22)) || (r === 20 && (c === 12 || c === 13));
  }

  function computeAirportLayout(seed) {
    const N = getMapSize();
    const center = getCenterTile();
    const rng = mulberry32(seed);

    const g1 = Array.from({ length: N }, () => Array(N).fill(0));
    const g2 = Array.from({ length: N }, () => Array(N).fill(0));
    const wt1 = Array.from({ length: N }, () => Array(N).fill(null));
    const wt2 = Array.from({ length: N }, () => Array(N).fill(null));
    const fz1 = Array.from({ length: N }, () => Array(N).fill('terrazzo'));
    const fz2 = Array.from({ length: N }, () => Array(N).fill('terrazzo'));
    const meta1 = {};
    const meta2 = {};
    const propMap1 = {};
    const propMap2 = {};
    const rooms = [];
    const signAnchors = [];

    for (let i = 0; i < N; i++) {
      g1[0][i] = 1; wt1[0][i] = 'outer_wall';
      g1[N - 1][i] = 1; wt1[N - 1][i] = 'outer_wall';
      g1[i][0] = 1; wt1[i][0] = 'outer_wall';
      g1[i][N - 1] = 1; wt1[i][N - 1] = 'outer_wall';

      g2[0][i] = 1; wt2[0][i] = 'outer_wall';
      g2[N - 1][i] = 1; wt2[N - 1][i] = 'outer_wall';
      g2[i][0] = 1; wt2[i][0] = 'outer_wall';
      g2[i][N - 1] = 1; wt2[i][N - 1] = 'outer_wall';
    }

    const quadDefs = [
      { id: 'NW', r0: 1, c0: 1, rDir: 1, cDir: 1 },
      { id: 'NE', r0: 1, c0: N - 2, rDir: 1, cDir: -1 },
      { id: 'SW', r0: N - 2, c0: 1, rDir: -1, cDir: 1 },
      { id: 'SE', r0: N - 2, c0: N - 2, rDir: -1, cDir: -1 }
    ];

    function stampFloorQuadrants(grid, wt, fz, meta, propMap, floorIdx, blueprintMap, keysOrder) {
      for (let qIdx = 0; qIdx < 4; qIdx++) {
        const q = quadDefs[qIdx];
        const bpKey = keysOrder[qIdx];
        const bp = blueprintMap[bpKey];
        const transpose = rng() < 0.45;
        const mapLocal = (lr, lc) => {
          const ar = transpose ? lc : lr;
          const ac = transpose ? lr : lc;
          return {
            r: q.r0 + q.rDir * ar,
            c: q.c0 + q.cDir * ac
          };
        };

        if (bp.floorZones) {
          for (let zi = 0; zi < bp.floorZones.length; zi++) {
            const z = bp.floorZones[zi];
            for (let lr = z.minLr; lr <= z.maxLr; lr++) {
              for (let lc = z.minLc; lc <= z.maxLc; lc++) {
                const pt = mapLocal(lr, lc);
                if (pt.r > 0 && pt.r < N - 1 && pt.c > 0 && pt.c < N - 1) {
                  fz[pt.r][pt.c] = z.zone;
                }
              }
            }
          }
        }

        let carouselNum = 1;
        let gateIdx = 0;
        for (let lr = 0; lr < 13; lr++) {
          const rowStr = bp.rows[lr];
          for (let lc = 0; lc < 13; lc++) {
            const ch = rowStr[lc];
            const pt = mapLocal(lr, lc);
            if (pt.r <= 0 || pt.r >= N - 1 || pt.c <= 0 || pt.c >= N - 1) continue;
            if (isReservedElevatorCell(pt.r, pt.c) || isReservedElevatorFront(pt.r, pt.c)) continue;

            if (ch === '.') continue;
            if (ch === 'o') {
              if (rng() < 0.38) {
                grid[pt.r][pt.c] = 1;
                wt[pt.r][pt.c] = (bpKey === 'restroom_security' && lr <= 5) ? 'restroom_wall' : 'interior_wall';
              }
              continue;
            }
            const rotY = transpose ? Math.PI * 0.5 : 0;
            const wType = CHAR_TO_WALL_TYPE[ch];
            if (wType) {
              grid[pt.r][pt.c] = 1;
              wt[pt.r][pt.c] = wType;
              meta[`${pt.r},${pt.c}`] = { rotY, bpKey, lr, lc, qId: q.id, floor: floorIdx };
              continue;
            }
            const pType = CHAR_TO_PROP_TYPE[ch];
            if (pType) {
              // Sub-tile props sit on walkable tile 0 with exact tight AABB propColliders!
              const m = { type: pType, r: pt.r, c: pt.c, rotY, bpKey, lr, lc, qId: q.id, floor: floorIdx };
              if (pType === 'carousel') m.carouselNum = carouselNum++;
              if (pType === 'gate_podium' && bp.gateLabels) {
                m.gateLabel = bp.gateLabels[gateIdx % bp.gateLabels.length];
                gateIdx++;
              }
              propMap[`${pt.r},${pt.c}`] = m;
            }
          }
        }

        for (let tries = 0; tries < 5; tries++) {
          const lr = randInt(rng, 2, 10);
          const lc = randInt(rng, 2, 10);
          const pt = mapLocal(lr, lc);
          if (grid[pt.r][pt.c] !== 0 || propMap[`${pt.r},${pt.c}`]) continue;
          if (isReservedElevatorCell(pt.r, pt.c) || isReservedElevatorFront(pt.r, pt.c)) continue;
          if (grid[pt.r - 1][pt.c] === 0 && grid[pt.r + 1][pt.c] === 0 &&
              grid[pt.r][pt.c - 1] === 0 && grid[pt.r][pt.c + 1] === 0 &&
              !propMap[`${pt.r - 1},${pt.c}`] && !propMap[`${pt.r + 1},${pt.c}`] &&
              !propMap[`${pt.r},${pt.c - 1}`] && !propMap[`${pt.r},${pt.c + 1}`]) {
            const pType = (rng() < 0.55) ? 'pillar' : 'seating';
            propMap[`${pt.r},${pt.c}`] = {
              type: pType, r: pt.r, c: pt.c,
              rotY: rng() < 0.5 ? 0 : Math.PI * 0.5,
              procedural: true, floor: floorIdx
            };
          }
        }

        for (let ri = 0; ri < bp.roomSpecs.length; ri++) {
          const rs = bp.roomSpecs[ri];
          const pA = mapLocal(rs.minLr, rs.minLc);
          const pB = mapLocal(rs.maxLr, rs.maxLc);
          const minR = Math.min(pA.r, pB.r);
          const maxR = Math.max(pA.r, pB.r);
          const minC = Math.min(pA.c, pB.c);
          const maxC = Math.max(pA.c, pB.c);
          const centerR = Math.round((minR + maxR) * 0.5);
          const centerC = Math.round((minC + maxC) * 0.5);
          rooms.push({
            id: `f${floorIdx + 1}_${rs.type}_${q.id.toLowerCase()}`,
            name: rs.name,
            label: rs.label,
            floor: floorIdx,
            type: rs.type,
            minR, maxR, minC, maxC, centerR, centerC
          });

          const signPt = mapLocal(Math.min(11, rs.maxLr), Math.round((rs.minLc + rs.maxLc) * 0.5));
          signAnchors.push({
            r: signPt.r,
            c: signPt.c,
            floor: floorIdx,
            text: rs.label,
            type: rs.type,
            rotY: transpose ? Math.PI * 0.5 : 0
          });
        }
      }
    }

    const f1Keys = shuffleInPlace(rng, ['checkin', 'baggage_claim', 'restroom_security', 'rest_lounge']);
    const f2Keys = shuffleInPlace(rng, ['gates_north', 'gates_south', 'duty_free_cafe', 'vip_medical_wc']);

    stampFloorQuadrants(g1, wt1, fz1, meta1, propMap1, 0, F1_BLUEPRINTS, f1Keys);
    stampFloorQuadrants(g2, wt2, fz2, meta2, propMap2, 1, F2_BLUEPRINTS, f2Keys);

    // Central Security Checkpoint Atrium (Floor 1) + Mezzanine Glass Balcony Ring (Floor 2)
    carveCenterJail(g1, center);
    for (let r = center - 3; r <= center + 3; r++) {
      for (let c = center - 3; c <= center + 3; c++) {
        delete propMap1[`${r},${c}`];
        delete propMap2[`${r},${c}`];
      }
    }
    for (let r = center - 2; r <= center + 2; r++) {
      for (let c = center - 2; c <= center + 2; c++) {
        if (g1[r][c] === 1) wt1[r][c] = 'cage_corner';
      }
    }
    const xraySpots = [
      [center - 5, center - 1, 0], [center - 5, center + 1, 0],
      [center + 5, center - 1, 0], [center + 5, center + 1, 0],
      [center - 1, center - 5, Math.PI * 0.5], [center + 1, center - 5, Math.PI * 0.5],
      [center - 1, center + 5, Math.PI * 0.5], [center + 1, center + 5, Math.PI * 0.5]
    ];
    for (let i = 0; i < xraySpots.length; i++) {
      const xr = xraySpots[i][0], xc = xraySpots[i][1], rotY = xraySpots[i][2];
      g1[xr][xc] = 0;
      wt1[xr][xc] = null;
      propMap1[`${xr},${xc}`] = { type: 'xray_scanner', r: xr, c: xc, rotY, floor: 0 };
    }

    // Floor 2 Central Open Atrium Void (15..19 x 15..19) surrounded by Mezzanine Balcony Ring
    for (let r = center - 3; r <= center + 3; r++) {
      for (let c = center - 3; c <= center + 3; c++) {
        g2[r][c] = 0;
        wt2[r][c] = null;
      }
    }
    for (let r = center - 2; r <= center + 2; r++) {
      for (let c = center - 2; c <= center + 2; c++) {
        const isEdge = (r === center - 2 || r === center + 2 || c === center - 2 || c === center + 2);
        g2[r][c] = 1;
        wt2[r][c] = isEdge ? 'balcony_rail' : 'atrium_void';
      }
    }
    const f2ConcourseProps = [
      [center - 5, center - 1, 'pillar'], [center - 5, center + 1, 'kiosk'],
      [center + 5, center - 1, 'kiosk'], [center + 5, center + 1, 'pillar'],
      [center - 1, center - 5, 'pillar'], [center + 1, center - 5, 'pillar'],
      [center - 1, center + 5, 'pillar'], [center + 1, center + 5, 'pillar']
    ];
    for (let i = 0; i < f2ConcourseProps.length; i++) {
      const pr = f2ConcourseProps[i][0], pc = f2ConcourseProps[i][1], pType = f2ConcourseProps[i][2];
      g2[pr][pc] = 0;
      wt2[pr][pc] = null;
      propMap2[`${pr},${pc}`] = { type: pType, r: pr, c: pc, rotY: (i >= 4 ? Math.PI * 0.5 : 0), floor: 1 };
    }

    rooms.push({
      id: 'f1_security_atrium',
      name: 'Trạm Kiểm Soát An Ninh & Lồng Giam',
      label: 'AN NINH · LỒNG GIAM',
      floor: 0,
      type: 'security_atrium',
      minR: center - 3, maxR: center + 3, minC: center - 3, maxC: center + 3,
      centerR: center, centerC: center
    });
    rooms.push({
      id: 'f2_mezzanine_balcony',
      name: 'Hành Lang Ban Công Tầng 2',
      label: 'BAN CÔNG TẦNG 2 · MEZZANINE',
      floor: 1,
      type: 'mezzanine_balcony',
      minR: center - 3, maxR: center + 3, minC: center - 3, maxC: center + 3,
      centerR: center, centerC: center
    });

    // Vertically-Aligned Broken / Abandoned Elevator Banks (BOTH Floor 1 & Floor 2!)
    const elevatorBanks = [
      {
        id: 'elev_ne',
        faceDir: 'S',
        rotY: 0,
        cells: [
          { r: 13, c: 21, kind: 'elevator_broken' },
          { r: 13, c: 22, kind: 'elevator_open' }
        ],
        frontCells: [[14, 21], [14, 22]]
      },
      {
        id: 'elev_sw',
        faceDir: 'N',
        rotY: Math.PI,
        cells: [
          { r: 21, c: 12, kind: 'elevator_open' },
          { r: 21, c: 13, kind: 'elevator_broken' }
        ],
        frontCells: [[20, 12], [20, 13]]
      }
    ];
    for (let bi = 0; bi < elevatorBanks.length; bi++) {
      const bank = elevatorBanks[bi];
      for (let ci = 0; ci < bank.cells.length; ci++) {
        const ec = bank.cells[ci];
        delete propMap1[`${ec.r},${ec.c}`];
        delete propMap2[`${ec.r},${ec.c}`];
        g1[ec.r][ec.c] = 1; wt1[ec.r][ec.c] = ec.kind;
        meta1[`${ec.r},${ec.c}`] = { rotY: bank.rotY, faceDir: bank.faceDir, floor: 0 };
        g2[ec.r][ec.c] = 1; wt2[ec.r][ec.c] = ec.kind;
        meta2[`${ec.r},${ec.c}`] = { rotY: bank.rotY, faceDir: bank.faceDir, floor: 1 };
      }
      for (let fi = 0; fi < bank.frontCells.length; fi++) {
        const fr = bank.frontCells[fi][0], fc = bank.frontCells[fi][1];
        delete propMap1[`${fr},${fc}`];
        delete propMap2[`${fr},${fc}`];
        g1[fr][fc] = 0; wt1[fr][fc] = null;
        g2[fr][fc] = 0; wt2[fr][fc] = null;
      }
      rooms.push({
        id: `f1_${bank.id}`,
        name: 'Thang Máy Bỏ Hoang / Bị Hư (T1)',
        label: '⚠️ THANG MÁY HƯ · OUT OF ORDER',
        floor: 0,
        type: 'elevators',
        minR: bank.cells[0].r, maxR: bank.cells[1].r,
        minC: bank.cells[0].c, maxC: bank.cells[1].c,
        centerR: bank.cells[0].r, centerC: bank.cells[0].c
      });
      rooms.push({
        id: `f2_${bank.id}`,
        name: 'Thang Máy Bỏ Hoang / Bị Hư (T2)',
        label: '⚠️ THANG MÁY HƯ · OUT OF ORDER',
        floor: 1,
        type: 'elevators_upper',
        minR: bank.cells[0].r, maxR: bank.cells[1].r,
        minC: bank.cells[0].c, maxC: bank.cells[1].c,
        centerR: bank.cells[0].r, centerC: bank.cells[0].c
      });
    }

    // 4 Walkable 3D Staircases connecting Floor 1 <-> Floor 2
    const flipN = rng() < 0.45;
    const flipS = rng() < 0.45;
    const flipW = rng() < 0.45;
    const flipE = rng() < 0.45;

    const stairs = [
      {
        id: 'stair_n',
        label: 'Cầu Thang Bắc',
        dir: flipN ? 'S' : 'N',
        minR: 5, maxR: 7, minC: center, maxC: center,
        bottomR: flipN ? 4 : 8, bottomC: center,
        topR: flipN ? 8 : 4, topC: center
      },
      {
        id: 'stair_s',
        label: 'Cầu Thang Nam',
        dir: flipS ? 'N' : 'S',
        minR: N - 8, maxR: N - 6, minC: center, maxC: center,
        bottomR: flipS ? (N - 5) : (N - 9), bottomC: center,
        topR: flipS ? (N - 9) : (N - 5), topC: center
      },
      {
        id: 'stair_w',
        label: 'Cầu Thang Tây',
        dir: flipW ? 'E' : 'W',
        minR: center, maxR: center, minC: 5, maxC: 7,
        bottomR: center, bottomC: flipW ? 4 : 8,
        topR: center, topC: flipW ? 8 : 4
      },
      {
        id: 'stair_e',
        label: 'Cầu Thang Đông',
        dir: flipE ? 'W' : 'E',
        minR: center, maxR: center, minC: N - 8, maxC: N - 6,
        bottomR: center, bottomC: flipE ? (N - 5) : (N - 9),
        topR: center, topC: flipE ? (N - 9) : (N - 5)
      }
    ];

    for (let si = 0; si < stairs.length; si++) {
      const st = stairs[si];
      const isNS = (st.dir === 'N' || st.dir === 'S');

      if (isNS) {
        for (let r = st.minR - 2; r <= st.maxR + 2; r++) {
          if (r > 0 && r < N - 1) {
            for (let c = st.minC - 2; c <= st.maxC + 2; c++) {
              delete propMap1[`${r},${c}`];
              delete propMap2[`${r},${c}`];
            }
            g1[r][st.minC - 2] = 0; wt1[r][st.minC - 2] = null;
            g1[r][st.maxC + 2] = 0; wt1[r][st.maxC + 2] = null;
            g2[r][st.minC - 2] = 0; wt2[r][st.minC - 2] = null;
            g2[r][st.maxC + 2] = 0; wt2[r][st.maxC + 2] = null;
          }
        }
        for (let r = st.minR; r <= st.maxR; r++) {
          g1[r][st.minC] = 4; wt1[r][st.minC] = 'stair';
          g2[r][st.minC] = 4; wt2[r][st.minC] = 'stair';
          g1[r][st.minC - 1] = 1; wt1[r][st.minC - 1] = 'stair_wall';
          g1[r][st.maxC + 1] = 1; wt1[r][st.maxC + 1] = 'stair_wall';
          g2[r][st.minC - 1] = 1; wt2[r][st.minC - 1] = 'stair_wall';
          g2[r][st.maxC + 1] = 1; wt2[r][st.maxC + 1] = 'stair_wall';
        }
        const approachCols = [st.minC - 1, st.minC, st.maxC + 1];
        for (let k = 0; k < approachCols.length; k++) {
          const ac = approachCols[k];
          g1[st.bottomR][ac] = 0; wt1[st.bottomR][ac] = null;
          g2[st.topR][ac] = 0; wt2[st.topR][ac] = null;
          if (ac !== st.minC) {
            g2[st.bottomR][ac] = 0; wt2[st.bottomR][ac] = null;
          }
        }
      } else {
        for (let c = st.minC - 2; c <= st.maxC + 2; c++) {
          if (c > 0 && c < N - 1) {
            for (let r = st.minR - 2; r <= st.maxR + 2; r++) {
              delete propMap1[`${r},${c}`];
              delete propMap2[`${r},${c}`];
            }
            g1[st.minR - 2][c] = 0; wt1[st.minR - 2][c] = null;
            g1[st.maxR + 2][c] = 0; wt1[st.maxR + 2][c] = null;
            g2[st.minR - 2][c] = 0; wt2[st.minR - 2][c] = null;
            g2[st.maxR + 2][c] = 0; wt2[st.maxR + 2][c] = null;
          }
        }
        for (let c = st.minC; c <= st.maxC; c++) {
          g1[st.minR][c] = 4; wt1[st.minR][c] = 'stair';
          g2[st.minR][c] = 4; wt2[st.minR][c] = 'stair';
          g1[st.minR - 1][c] = 1; wt1[st.minR - 1][c] = 'stair_wall';
          g1[st.maxR + 1][c] = 1; wt1[st.maxR + 1][c] = 'stair_wall';
          g2[st.minR - 1][c] = 1; wt2[st.minR - 1][c] = 'stair_wall';
          g2[st.maxR + 1][c] = 1; wt2[st.maxR + 1][c] = 'stair_wall';
        }
        const approachRows = [st.minR - 1, st.minR, st.maxR + 1];
        for (let k = 0; k < approachRows.length; k++) {
          const ar = approachRows[k];
          g1[ar][st.bottomC] = 0; wt1[ar][st.bottomC] = null;
          g2[ar][st.topC] = 0; wt2[ar][st.topC] = null;
          if (ar !== st.minR) {
            g2[ar][st.bottomC] = 0; wt2[ar][st.bottomC] = null;
          }
        }
      }

      g1[st.bottomR][st.bottomC] = 0; wt1[st.bottomR][st.bottomC] = null;
      // Open Floor 2 stairwell drop-off void over bottom entry (NO slab here; flush perimeter glass balustrade on walkable edges!)
      g2[st.bottomR][st.bottomC] = 1; wt2[st.bottomR][st.bottomC] = 'stair_void_rail';

      g2[st.topR][st.topC] = 0; wt2[st.topR][st.topC] = null;
      g1[st.topR][st.topC] = 1; wt1[st.topR][st.topC] = 'stair_back_wall';
    }

    // Strict 2-Floor BFS Connectivity Enforcement from Floor 1 Center (0, center, center)
    const vis = [
      Array.from({ length: N }, () => Array(N).fill(false)),
      Array.from({ length: N }, () => Array(N).fill(false))
    ];
    const grids = [g1, g2];
    const q = [{ f: 0, r: center, c: center }];
    vis[0][center][center] = true;
    const d4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      const curTile = grids[cur.f][cur.r][cur.c];
      for (let i = 0; i < 4; i++) {
        const nr = cur.r + d4[i][0];
        const nc = cur.c + d4[i][1];
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && !vis[cur.f][nr][nc] && grids[cur.f][nr][nc] !== 1) {
          vis[cur.f][nr][nc] = true;
          q.push({ f: cur.f, r: nr, c: nc });
        }
      }
      if (curTile === 4) {
        const nf = 1 - cur.f;
        if (!vis[nf][cur.r][cur.c] && grids[nf][cur.r][cur.c] === 4) {
          vis[nf][cur.r][cur.c] = true;
          q.push({ f: nf, r: cur.r, c: cur.c });
        }
      }
    }

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (g1[r][c] !== 1 && !vis[0][r][c]) {
          g1[r][c] = 1;
          wt1[r][c] = 'interior_wall';
        }
        if (g2[r][c] !== 1 && !vis[1][r][c]) {
          g2[r][c] = 1;
          wt2[r][c] = 'interior_wall';
        }
        if (g1[r][c] === 1 && !wt1[r][c]) wt1[r][c] = 'interior_wall';
        if (g2[r][c] === 1 && !wt2[r][c]) wt2[r][c] = 'interior_wall';
      }
    }

    // Finalize all sub-tile props & compute pixel-exact tight world/game-unit propColliders!
    const props = [];
    const propColliders = [];
    const invScale = getTileSize() / TILE_WORLD; // 64 / 4 = 16 game units per meter

    function finalizeFloorProps(g, propMap, floorIdx) {
      const keys = Object.keys(propMap);
      for (let i = 0; i < keys.length; i++) {
        const p = propMap[keys[i]];
        const r = p.r, c = p.c;
        if (r <= 0 || r >= N - 1 || c <= 0 || c >= N - 1) continue;
        if (g[r][c] !== 0) continue; // never place prop inside a wall, stair, or jail tile!

        const spec = PROP_SPECS[p.type];
        if (!spec) continue;

        let rotY = p.rotY || 0;
        let wx = (c + 0.5) * TILE_WORLD;
        let wz = (r + 0.5) * TILE_WORLD;

        // Depth axis unit vector along local +Z for rotY = 0 (rows) vs Math.PI/2 (cols)
        const isRot90 = Math.abs(Math.sin(rotY)) > 0.707;
        const dr = isRot90 ? 0 : 1;
        const dc = isRot90 ? 1 : 0;

        const wallNeg = (r - dr >= 0 && c - dc >= 0 && g[r - dr][c - dc] === 1);
        const wallPos = (r + dr < N && c + dc < N && g[r + dr][c + dc] === 1);
        const propNeg = !!propMap[`${r - dr},${c - dc}`];
        const propPos = !!propMap[`${r + dr},${c + dc}`];

        if (spec.wallAlign === 'flush') {
          const flushShift = Math.max(0, TILE_WORLD * 0.5 - spec.d * 0.5 - 0.08);
          if (wallNeg && !wallPos) {
            // Back cleanly against '-' wall, front faces '+'
            wx -= dc * flushShift;
            wz -= dr * flushShift;
            rotY = isRot90 ? Math.PI * 0.5 : 0;
          } else if (wallPos && !wallNeg) {
            // Back cleanly against '+' wall, front faces '-'
            wx += dc * flushShift;
            wz += dr * flushShift;
            rotY = isRot90 ? -Math.PI * 0.5 : Math.PI;
          }
        } else if (spec.wallAlign === 'away') {
          // Ensure clean walkable passage (>= 2.40m = 38.4 game units) between adjacent wall & prop
          const targetClear = 2.40;
          const desiredShift = Math.max(0, targetClear + spec.d * 0.5 - TILE_WORLD * 0.5);
          const maxSafeShift = Math.max(0, TILE_WORLD * 0.5 - spec.d * 0.5 - 0.10);
          const shift = Math.min(desiredShift, maxSafeShift);
          if (wallNeg && !wallPos) {
            if (shift > 0.01 && !propPos) {
              wx += dc * shift;
              wz += dr * shift;
            }
            rotY = isRot90 ? Math.PI * 0.5 : 0;
          } else if (wallPos && !wallNeg) {
            if (shift > 0.01 && !propNeg) {
              wx -= dc * shift;
              wz -= dr * shift;
            }
            rotY = isRot90 ? -Math.PI * 0.5 : Math.PI;
          }
          // Also keep comfortable width-axis clearance from adjacent walls/corners (prevents bench-to-wall pinches)
          const wDr = isRot90 ? 1 : 0;
          const wDc = isRot90 ? 0 : 1;
          const wWallNeg = (r - wDr >= 0 && c - wDc >= 0 && g[r - wDr][c - wDc] === 1);
          const wWallPos = (r + wDr < N && c + wDc < N && g[r + wDr][c + wDc] === 1);
          const wPropNeg = !!propMap[`${r - wDr},${c - wDc}`];
          const wPropPos = !!propMap[`${r + wDr},${c + wDc}`];
          const wShift = Math.min(0.45, Math.max(0, TILE_WORLD * 0.5 - spec.w * 0.5 - 0.12));
          if (wShift > 0.01) {
            if (wWallNeg && !wWallPos && !wPropPos) {
              wx += wDc * wShift;
              wz += wDr * wShift;
            } else if (wWallPos && !wWallNeg && !wPropNeg) {
              wx -= wDc * wShift;
              wz -= wDr * wShift;
            }
          }
        } else if (spec.wallAlign === 'pillar_clear') {
          // Shift slender pillars away from any single adjacent wall on X/Z so players can run cleanly through the gap
          const wNegX = (c - 1 >= 0 && g[r][c - 1] === 1);
          const wPosX = (c + 1 < N && g[r][c + 1] === 1);
          const wNegZ = (r - 1 >= 0 && g[r - 1][c] === 1);
          const wPosZ = (r + 1 < N && g[r + 1][c] === 1);
          const pNegX = !!propMap[`${r},${c - 1}`];
          const pPosX = !!propMap[`${r},${c + 1}`];
          const pNegZ = !!propMap[`${r - 1},${c}`];
          const pPosZ = !!propMap[`${r + 1},${c}`];
          if (wNegX && !wPosX) wx += 0.36;
          else if (wPosX && !wNegX) wx -= 0.36;
          if (wNegZ && !wPosZ) wz += 0.36;
          else if (wPosZ && !wNegZ) wz -= 0.36;
        }

        const cw = spec.hitW || spec.w;
        const cd = spec.hitD || spec.d;
        const worldHalfX = (isRot90 ? cd : cw) * 0.5;
        const worldHalfZ = (isRot90 ? cw : cd) * 0.5;
        const id = `f${floorIdx}_${p.type}_${r}_${c}`;

        props.push({
          id,
          type: p.type,
          floor: floorIdx,
          r,
          c,
          wx,
          wz,
          rotY,
          worldHalfX,
          worldHalfZ,
          blocksLos: !!spec.blocksLos,
          meta: p
        });

        if (p.type === 'wc_stall') {
          // Enclosed hiding stall: 3 solid outer walls + walk-through closed front door (blocksLos only) + spawn blocker
          const pushLocalBoxCollider = (suffix, lx, lz, bw, bd, solid, blocksLos, noSpawn) => {
            const cosR = Math.cos(rotY || 0);
            const sinR = Math.sin(rotY || 0);
            const cx = wx + lx * cosR + lz * sinR;
            const cz = wz - lx * sinR + lz * cosR;
            const r90 = Math.abs(sinR) > 0.707;
            const hx = (r90 ? bd : bw) * 0.5;
            const hz = (r90 ? bw : bd) * 0.5;
            propColliders.push({
              id: id + suffix,
              kind: 'wc_stall',
              floor: floorIdx,
              r,
              c,
              minX: Number(((cx - hx) * invScale).toFixed(2)),
              maxX: Number(((cx + hx) * invScale).toFixed(2)),
              minY: Number(((cz - hz) * invScale).toFixed(2)),
              maxY: Number(((cz + hz) * invScale).toFixed(2)),
              solid: !!solid,
              blocksLos: !!blocksLos,
              noSpawn: !!noSpawn
            });
          };
          pushLocalBoxCollider('_L', -1.23,  0.00, 0.10, 2.36, true,  true,  false);
          pushLocalBoxCollider('_R',  1.23,  0.00, 0.10, 2.36, true,  true,  false);
          pushLocalBoxCollider('_B',  0.00, -1.13, 2.56, 0.10, true,  true,  false);
          pushLocalBoxCollider('_D',  0.00,  1.13, 2.36, 0.08, false, true,  false);
          pushLocalBoxCollider('_S',  0.00,  0.00, 2.40, 2.20, false, false, true);
        } else {
          propColliders.push({
            id,
            kind: p.type,
            floor: floorIdx,
            r,
            c,
            minX: Number(((wx - worldHalfX) * invScale).toFixed(2)),
            maxX: Number(((wx + worldHalfX) * invScale).toFixed(2)),
            minY: Number(((wz - worldHalfZ) * invScale).toFixed(2)),
            maxY: Number(((wz + worldHalfZ) * invScale).toFixed(2)),
            solid: true,
            blocksLos: !!spec.blocksLos
          });
        }
      }
    }

    finalizeFloorProps(g1, propMap1, 0);
    finalizeFloorProps(g2, propMap2, 1);

    return {
      grid: g1,
      gridUpper: g2,
      wallType: wt1,
      wallTypeUpper: wt2,
      floorZone: fz1,
      floorZoneUpper: fz2,
      wallMeta: meta1,
      wallMetaUpper: meta2,
      props,
      propColliders,
      stairs,
      rooms,
      signAnchors,
      elevatorBanks
    };
  }

  function generateMapData(mapId, seed) {
    const id = normalizeMapId(mapId);
    const s = normalizeSeed(seed);
    if (id === 'level37' && typeof global.BRPoolrooms !== 'undefined' && typeof global.BRPoolrooms.generateLevel37Data === 'function') {
      return global.BRPoolrooms.generateLevel37Data(s);
    }
    if (id === 'level36') {
      const layout = computeAirportLayout(s);
      return {
        mapId: 'level36',
        seed: s,
        grid: layout.grid,
        gridUpper: layout.gridUpper,
        stairs: layout.stairs,
        rooms: layout.rooms,
        propColliders: layout.propColliders
      };
    }
    return {
      mapId: 'level0',
      seed: s,
      grid: generateLevel0Grid(s),
      gridUpper: null,
      stairs: [],
      rooms: [],
      propColliders: []
    };
  }

  function generateMapGrid(mapId, seed) {
    return generateMapData(mapId, seed).grid;
  }

  // Exact Circle-vs-AABB collision test against sub-tile propColliders on floorIdx (0 | 1)
  function collidesWithProps(x, y, radius, floorIdx, propColliders, opts) {
    const list = Array.isArray(propColliders)
      ? propColliders
      : (activeMapData && Array.isArray(activeMapData.propColliders) ? activeMapData.propColliders : null);
    if (!list || list.length === 0) return false;
    const forSpawn = !!(opts && opts.forSpawn);
    const rawR = Math.max(0, Number(radius) || 0);
    // Forgiving effective clearance for live movement around sub-tile props (keeps full radius for walls & spawns)
    const r = forSpawn ? rawR : Math.max(2, rawR - 5.5);
    const rSq = r * r;
    const fIdx = (floorIdx === 1) ? 1 : 0;
    for (let i = 0; i < list.length; i++) {
      const col = list[i];
      if (col.floor !== fIdx) continue;
      if (forSpawn) {
        if (col.solid === false && !col.noSpawn) continue;
      } else {
        if (col.solid === false) continue;
      }
      if (x + r < col.minX || x - r > col.maxX || y + r < col.minY || y - r > col.maxY) continue;
      if (r <= 0) return true;
      const cx = Math.max(col.minX, Math.min(x, col.maxX));
      const cy = Math.max(col.minY, Math.min(y, col.maxY));
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy < rSq) return true;
    }
    return false;
  }

  // Exact 2D slab segment/ray vs AABB intersection; returns entry parameter t in [0, tMaxLimit] or null
  function intersectRayAABB2D(x1, y1, dx, dy, minX, maxX, minY, maxY, tMaxLimit) {
    let tmin = 0;
    let tmax = tMaxLimit;
    if (Math.abs(dx) < 1e-8) {
      if (x1 < minX || x1 > maxX) return null;
    } else {
      let tx1 = (minX - x1) / dx;
      let tx2 = (maxX - x1) / dx;
      if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
      if (tx1 > tmin) tmin = tx1;
      if (tx2 < tmax) tmax = tx2;
      if (tmin > tmax) return null;
    }
    if (Math.abs(dy) < 1e-8) {
      if (y1 < minY || y1 > maxY) return null;
    } else {
      let ty1 = (minY - y1) / dy;
      let ty2 = (maxY - y1) / dy;
      if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
      if (ty1 > tmin) tmin = ty1;
      if (ty2 < tmax) tmax = ty2;
      if (tmin > tmax) return null;
    }
    return tmin;
  }

  // Exact Liang-Barsky / slab segment-vs-AABB sightline test against tall (blocksLos === true) props
  function rayBlockedByProps(x1, y1, x2, y2, floorIdx, propColliders) {
    const list = Array.isArray(propColliders)
      ? propColliders
      : (activeMapData && Array.isArray(activeMapData.propColliders) ? activeMapData.propColliders : null);
    if (!list || list.length === 0) return false;
    const fIdx = (floorIdx === 1) ? 1 : 0;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segMinX = Math.min(x1, x2), segMaxX = Math.max(x1, x2);
    const segMinY = Math.min(y1, y2), segMaxY = Math.max(y1, y2);
    for (let i = 0; i < list.length; i++) {
      const col = list[i];
      if (col.floor !== fIdx || !col.blocksLos) continue;
      if (segMaxX < col.minX || segMinX > col.maxX || segMaxY < col.minY || segMinY > col.maxY) continue;
      const hitT = intersectRayAABB2D(x1, y1, dx, dy, col.minX, col.maxX, col.minY, col.maxY, 1.0);
      if (hitT !== null) return true;
    }
    return false;
  }

  // Exact distance along ray (fx = -sin(yaw), fy = -cos(yaw)) to nearest blocksLos === true prop on floorIdx
  function castRayToProps(x, y, yaw, maxDist, floorIdx, propColliders) {
    const limit = Math.max(0, Number(maxDist) || 0);
    const list = Array.isArray(propColliders)
      ? propColliders
      : (activeMapData && Array.isArray(activeMapData.propColliders) ? activeMapData.propColliders : null);
    if (!list || list.length === 0 || limit <= 0) return limit;
    const fIdx = (floorIdx === 1) ? 1 : 0;
    const fx = -Math.sin(yaw);
    const fy = -Math.cos(yaw);
    let best = limit;
    for (let i = 0; i < list.length; i++) {
      const col = list[i];
      if (col.floor !== fIdx || !col.blocksLos) continue;
      const hitD = intersectRayAABB2D(x, y, fx, fy, col.minX, col.maxX, col.minY, col.maxY, best);
      if (hitD !== null && hitD < best) best = hitD;
    }
    return best;
  }

  function isOnStair(x, y, stairs) {
    const list = Array.isArray(stairs) ? stairs : (activeMapData && activeMapData.stairs ? activeMapData.stairs : []);
    if (!list || list.length === 0) return null;
    const ts = getTileSize();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (x >= s.minC * ts && x < (s.maxC + 1) * ts && y >= s.minR * ts && y < (s.maxR + 1) * ts) {
        return s;
      }
    }
    return null;
  }

  function getStairElevation(x, y, stairs) {
    const s = isOnStair(x, y, stairs);
    if (!s) return null;
    const ts = getTileSize();
    let t = 0;
    if (s.dir === 'N') {
      const yBot = (s.maxR + 1) * ts;
      const yTop = s.minR * ts;
      t = (yBot - y) / Math.max(1, yBot - yTop);
    } else if (s.dir === 'S') {
      const yBot = s.minR * ts;
      const yTop = (s.maxR + 1) * ts;
      t = (y - yBot) / Math.max(1, yTop - yBot);
    } else if (s.dir === 'E') {
      const xBot = s.minC * ts;
      const xTop = (s.maxC + 1) * ts;
      t = (x - xBot) / Math.max(1, xTop - xBot);
    } else {
      const xBot = (s.maxC + 1) * ts;
      const xTop = s.minC * ts;
      t = (xBot - x) / Math.max(1, xBot - xTop);
    }
    return Math.max(0, Math.min(1, t));
  }

  function getFloorHeight3D(z, mapId) {
    const id = mapId ? normalizeMapId(mapId) : (activeMapData ? activeMapData.mapId : 'level0');
    if (id !== 'level36') return 0;
    const nz = Number(z);
    if (!Number.isFinite(nz)) return 0;
    return nz * FLOOR2_HEIGHT_3D;
  }

  // ==========================================================================
  // 2. PROCEDURAL HIGH-CRAFT CANVAS TEXTURES (512px)
  // ==========================================================================

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // --- Level 0 Textures (matching Reference Images 1 & 2) ---
  function createLevel0WallTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(9001);

    // Moody damp ochre-mustard base
    const baseGrad = g.createLinearGradient(0, 0, 0, 512);
    baseGrad.addColorStop(0.0, '#786728');
    baseGrad.addColorStop(0.08, '#9b8637');
    baseGrad.addColorStop(0.55, '#968133');
    baseGrad.addColorStop(0.84, '#7d6a27');
    baseGrad.addColorStop(0.92, '#62521d');
    baseGrad.addColorStop(1.0, '#3a2f12');
    g.fillStyle = baseGrad;
    g.fillRect(0, 0, 512, 512);

    // Classic Backrooms vertical wallpaper stripes + faint arrow/diamond motif
    for (let x = 0; x < 512; x += 32) {
      g.fillStyle = 'rgba(66, 54, 16, 0.22)';
      g.fillRect(x, 0, 10, 470);
      g.fillStyle = 'rgba(182, 160, 74, 0.14)';
      g.fillRect(x + 12, 0, 4, 470);
      // Subtle repeating geometric damask motif
      g.strokeStyle = 'rgba(78, 65, 20, 0.24)';
      g.lineWidth = 1.5;
      for (let y = 24; y < 464; y += 44) {
        g.beginPath();
        g.moveTo(x + 21, y - 10);
        g.lineTo(x + 26, y);
        g.lineTo(x + 21, y + 10);
        g.lineTo(x + 16, y);
        g.closePath();
        g.stroke();
        // Tiny center arrow dot
        g.fillStyle = 'rgba(72, 59, 18, 0.22)';
        g.fillRect(x + 20, y - 2, 2, 4);
      }
    }

    // Damp mottling & subtle aged water stains
    for (let i = 0; i < 65; i++) {
      const mx = rng() * 512;
      const my = rng() * 465;
      const rad = 18 + rng() * 52;
      const mg = g.createRadialGradient(mx, my, 2, mx, my, rad);
      const dark = rng() < 0.68;
      mg.addColorStop(0, dark ? 'rgba(54, 44, 14, 0.14)' : 'rgba(195, 174, 86, 0.09)');
      mg.addColorStop(1, 'rgba(54, 44, 14, 0)');
      g.fillStyle = mg;
      g.fillRect(mx - rad, my - rad, rad * 2, rad * 2);
    }

    // Lower damp mold/water wicking near baseboard
    for (let x = 0; x < 512; x += 14) {
      const h = 34 + rng() * 58;
      const wg = g.createLinearGradient(0, 472 - h, 0, 472);
      wg.addColorStop(0, 'rgba(42, 34, 11, 0)');
      wg.addColorStop(1, 'rgba(42, 34, 11, 0.34)');
      g.fillStyle = wg;
      g.fillRect(x, 472 - h, 16, h);
    }

    // Fine wallpaper grain
    for (let i = 0; i < 2400; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(45, 37, 12, 0.12)' : 'rgba(212, 192, 102, 0.08)';
      g.fillRect(rng() * 512, rng() * 470, 2, 2);
    }

    // Top ceiling-seam ambient occlusion shadow
    const topAO = g.createLinearGradient(0, 0, 0, 28);
    topAO.addColorStop(0, 'rgba(24, 19, 6, 0.72)');
    topAO.addColorStop(1, 'rgba(24, 19, 6, 0)');
    g.fillStyle = topAO;
    g.fillRect(0, 0, 512, 28);

    // Painted warm-dark baseboard strip at bottom edge
    g.fillStyle = '#3d3113';
    g.fillRect(0, 472, 512, 40);
    g.fillStyle = '#53431c';
    g.fillRect(0, 472, 512, 5);
    g.fillStyle = '#261e0b';
    g.fillRect(0, 506, 512, 6);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createLevel0CarpetTexture(trackTex, repeatN) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(9002);

    g.fillStyle = '#79682a';
    g.fillRect(0, 0, 512, 512);

    // Subtle damp darker patches
    for (let i = 0; i < 36; i++) {
      const px = rng() * 512, py = rng() * 512, rad = 28 + rng() * 72;
      const pg = g.createRadialGradient(px, py, 4, px, py, rad);
      pg.addColorStop(0, rng() < 0.65 ? 'rgba(44, 37, 13, 0.22)' : 'rgba(155, 136, 58, 0.14)');
      pg.addColorStop(1, 'rgba(44, 37, 13, 0)');
      g.fillStyle = pg;
      g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // Dense commercial carpet weave fibers
    for (let y = 0; y < 512; y += 4) {
      g.fillStyle = (y % 8 === 0) ? 'rgba(48, 40, 14, 0.11)' : 'rgba(170, 150, 68, 0.08)';
      g.fillRect(0, y, 512, 2);
    }
    for (let i = 0; i < 6500; i++) {
      g.fillStyle = rng() < 0.55 ? 'rgba(46, 38, 12, 0.24)' : 'rgba(176, 156, 74, 0.15)';
      g.fillRect(rng() * 512, rng() * 512, 2, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatN * 0.75, repeatN * 0.75);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createLevel0CeilingTexture(trackTex, repeatN) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(9003);

    g.fillStyle = '#8b7b40';
    g.fillRect(0, 0, 512, 512);

    // Subtle water stains on some tiles
    for (let i = 0; i < 14; i++) {
      const sx = rng() * 512, sy = rng() * 512, rad = 20 + rng() * 50;
      const sg = g.createRadialGradient(sx, sy, 2, sx, sy, rad);
      sg.addColorStop(0, 'rgba(66, 54, 22, 0.22)');
      sg.addColorStop(1, 'rgba(66, 54, 22, 0)');
      g.fillStyle = sg;
      g.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
    }

    // Acoustic tile speckle pinholes
    for (let i = 0; i < 3600; i++) {
      g.fillStyle = rng() < 0.65 ? 'rgba(54, 46, 20, 0.24)' : 'rgba(182, 168, 102, 0.12)';
      g.fillRect(rng() * 512, rng() * 512, 2, 2);
    }

    // Crisp recessed drop-ceiling T-bar grid (4x4 tiles per 512px)
    const step = 128;
    for (let i = 0; i <= 512; i += step) {
      g.fillStyle = '#403618';
      g.fillRect(i - 3, 0, 6, 512);
      g.fillRect(0, i - 3, 512, 6);
      g.fillStyle = '#a69658';
      g.fillRect(i + 3, 0, 2, 512);
      g.fillRect(0, i + 3, 512, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatN, repeatN);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Soft radial light pool texture (used for floor light pools & upper wall spill wash — 0 PointLights!)
  function createRadialGlowTexture(trackTex, r, gr, b, coreAlpha) {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
    grad.addColorStop(0.0, `rgba(${r},${gr},${b},${coreAlpha})`);
    grad.addColorStop(0.38, `rgba(${r},${gr},${b},${(coreAlpha * 0.52).toFixed(3)})`);
    grad.addColorStop(0.75, `rgba(${r},${gr},${b},${(coreAlpha * 0.14).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${r},${gr},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    return trackTex(tex);
  }

  // Soft vertical volumetric light-cone alpha texture (top bright -> bottom fades cleanly to 0)
  function createConeHazeTexture(trackTex, r, gr, b) {
    const c = makeCanvas(64, 256);
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, `rgba(${r},${gr},${b},0.65)`);
    grad.addColorStop(0.28, `rgba(${r},${gr},${b},0.28)`);
    grad.addColorStop(0.70, `rgba(${r},${gr},${b},0.07)`);
    grad.addColorStop(1.0, `rgba(${r},${gr},${b},0.0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c);
    return trackTex(tex);
  }

  // Wall light-wash downward triangle texture (just like the bright wall light pools in Images 1 & 2!)
  function createWallSpillTexture(trackTex, r, gr, b) {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(128, 10, 8, 128, 36, 175);
    grad.addColorStop(0.0, `rgba(${r},${gr},${b},0.72)`);
    grad.addColorStop(0.40, `rgba(${r},${gr},${b},0.28)`);
    grad.addColorStop(0.78, `rgba(${r},${gr},${b},0.05)`);
    grad.addColorStop(1.0, `rgba(${r},${gr},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    return trackTex(tex);
  }

  // --- Level 36 Airport Textures (matching Reference Images 3–7) ---

  // Glossy checkerboard / terrazzo concourse floor (Images 4 & 7)
  function createAirportTerrazzoTexture(trackTex, repeatN) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3601);

    const tile = 128;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const isLight = (row + col) % 2 === 0;
        const x = col * tile, y = row * tile;
        // Polished slate vs pearl-ivory terrazzo gradient sheen
        const grad = g.createLinearGradient(x, y, x + tile, y + tile);
        if (isLight) {
          grad.addColorStop(0, '#cfd8de');
          grad.addColorStop(0.5, '#bcc7cf');
          grad.addColorStop(1, '#c6d1d8');
        } else {
          grad.addColorStop(0, '#2a3640');
          grad.addColorStop(0.5, '#202b34');
          grad.addColorStop(1, '#26333d');
        }
        g.fillStyle = grad;
        g.fillRect(x, y, tile, tile);

        // Subtle terrazzo mineral flecks
        for (let k = 0; k < 55; k++) {
          g.fillStyle = isLight
            ? (rng() < 0.5 ? 'rgba(90,108,122,0.16)' : 'rgba(255,255,255,0.22)')
            : (rng() < 0.5 ? 'rgba(180,205,220,0.12)' : 'rgba(10,16,22,0.20)');
          g.fillRect(x + 4 + rng() * (tile - 8), y + 4 + rng() * (tile - 8), 2 + rng() * 2, 2);
        }

        // Crisp reflective grout line
        g.strokeStyle = 'rgba(15, 22, 28, 0.45)';
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatN * 0.72, repeatN * 0.72);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Dark geometric airport lounge carpet (Image 7 left side)
  function createAirportLoungeCarpetTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3602);

    g.fillStyle = '#1f2832';
    g.fillRect(0, 0, 512, 512);

    // Repeating geometric diamond & parallelogram airport carpet pattern
    const step = 64;
    const palette = ['#2d5a66', '#6e363a', '#7c6533', '#274352'];
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        const col = palette[((x / step) + (y / step)) % palette.length];
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x + step * 0.5, y + 10);
        g.lineTo(x + step - 10, y + step * 0.5);
        g.lineTo(x + step * 0.5, y + step - 10);
        g.lineTo(x + 10, y + step * 0.5);
        g.closePath();
        g.fill();

        g.strokeStyle = 'rgba(205, 185, 130, 0.25)';
        g.lineWidth = 2;
        g.strokeRect(x + 4, y + 4, step - 8, step - 8);
      }
    }

    // Carpet fiber texture
    for (let i = 0; i < 2800; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(220,235,245,0.08)';
      g.fillRect(rng() * 512, rng() * 512, 2, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Olive-tan triangular geometric Gate carpet (Image 5!)
  function createAirportGateCarpetTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3603);

    g.fillStyle = '#5e5b3e';
    g.fillRect(0, 0, 512, 512);

    const step = 64;
    const shades = ['#6e6a48', '#4c4a32', '#7a7450', '#545136'];
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        g.fillStyle = shades[Math.floor(rng() * shades.length)];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + step, y);
        g.lineTo(x + step * 0.5, y + step);
        g.closePath();
        g.fill();

        g.fillStyle = shades[Math.floor(rng() * shades.length)];
        g.beginPath();
        g.moveTo(x, y + step);
        g.lineTo(x + step, y + step);
        g.lineTo(x + step * 0.5, y);
        g.closePath();
        g.fill();
      }
    }

    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(20,20,10,0.18)' : 'rgba(220,215,175,0.10)';
      g.fillRect(rng() * 512, rng() * 512, 2, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Ribbed linear metallic airport ceiling (Images 6 & 7)
  function createAirportCeilingTexture(trackTex, repeatN) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');

    g.fillStyle = '#4f6470';
    g.fillRect(0, 0, 512, 512);

    // Parallel metallic linear ceiling slats
    for (let x = 0; x < 512; x += 12) {
      g.fillStyle = '#6d828f';
      g.fillRect(x, 0, 6, 512);
      g.fillStyle = '#2d3b44';
      g.fillRect(x + 6, 0, 4, 512);
      g.fillStyle = '#899fab';
      g.fillRect(x + 1, 0, 2, 512);
    }
    // Cross structural ribs
    for (let y = 0; y < 512; y += 128) {
      g.fillStyle = '#31404a';
      g.fillRect(0, y, 512, 10);
      g.fillStyle = '#7e96a3';
      g.fillRect(0, y + 10, 512, 3);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatN * 0.6, repeatN * 0.6);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Exterior Night Tarmac Window Wall (dark mullions + misty midnight sky + distant runway beacons!)
  function createAirportTarmacWindowTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3605);

    // Midnight tarmac sky -> misty dark horizon
    const sky = g.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0.0, '#070e15');
    sky.addColorStop(0.45, '#0b1621');
    sky.addColorStop(0.68, '#132433');
    sky.addColorStop(0.78, '#0c141c');
    sky.addColorStop(1.0, '#1d2730');
    g.fillStyle = sky;
    g.fillRect(0, 0, 512, 512);

    // Faint misty horizon glow on tarmac
    const glow = g.createLinearGradient(0, 290, 0, 380);
    glow.addColorStop(0, 'rgba(56, 145, 195, 0)');
    glow.addColorStop(0.5, 'rgba(65, 155, 200, 0.16)');
    glow.addColorStop(1, 'rgba(56, 145, 195, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 290, 512, 90);

    // Distant glowing runway & taxiway beacon dots (amber, cyan-blue, red)
    const beaconCols = ['#fbbf24', '#38bdf8', '#f87171', '#fef08a'];
    for (let i = 0; i < 24; i++) {
      const bx = 20 + rng() * 472;
      const by = 325 + rng() * 58;
      const col = beaconCols[i % beaconCols.length];
      const halo = g.createRadialGradient(bx, by, 1, bx, by, 10);
      halo.addColorStop(0, col);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = halo;
      g.fillRect(bx - 10, by - 10, 20, 20);
      g.fillStyle = '#ffffff';
      g.fillRect(bx - 1.5, by - 1.5, 3, 3);
    }

    // Subtle interior cyan glass reflection streak
    g.fillStyle = 'rgba(165, 225, 255, 0.06)';
    g.beginPath();
    g.moveTo(40, 0); g.lineTo(140, 0); g.lineTo(60, 400); g.lineTo(0, 400);
    g.closePath();
    g.fill();

    // Lower solid architectural wall wainscot (bottom 18%)
    g.fillStyle = '#475764';
    g.fillRect(0, 416, 512, 96);
    g.fillStyle = '#2b3640';
    g.fillRect(0, 496, 512, 16);
    g.fillStyle = '#7b90a0';
    g.fillRect(0, 412, 512, 6);

    // Architectural dark aluminum window mullions (vertical & horizontal bars)
    g.fillStyle = '#25313b';
    for (let x = 0; x <= 512; x += 128) g.fillRect(x - 7, 0, 14, 416);
    for (let y = 0; y <= 416; y += 104) g.fillRect(0, y - 5, 512, 10);

    // Upper cyan architectural cove trim
    g.fillStyle = '#a5f3fc';
    g.fillRect(0, 6, 512, 4);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Glass-fronted Airport Storefront texture (DUTY FREE / CAFE / LOUNGE — Image 7 left wall)
  function createAirportShopWallTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');

    // Upper metallic fascia panel
    g.fillStyle = '#33424d';
    g.fillRect(0, 0, 512, 512);

    // Top backlit cyan cornice strip
    g.fillStyle = '#bff6ff';
    g.fillRect(0, 10, 512, 8);
    g.fillStyle = 'rgba(130, 235, 255, 0.25)';
    g.fillRect(0, 18, 512, 22);

    // Dark signage banner band
    g.fillStyle = '#141d24';
    g.fillRect(24, 62, 464, 72);
    g.strokeStyle = '#9db4c4';
    g.lineWidth = 3;
    g.strokeRect(24, 62, 464, 72);

    g.fillStyle = '#e6f4ff';
    g.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('DUTY FREE · TERMINAL 36', 256, 98);

    // Tinted dark storefront glass bay with subtle shelves inside
    g.fillStyle = '#13222b';
    g.fillRect(28, 152, 456, 300);

    // Interior dim backlit shelves & bottles silhouettes
    for (let sy = 210; sy <= 390; sy += 60) {
      g.fillStyle = 'rgba(130, 210, 235, 0.16)';
      g.fillRect(46, sy, 420, 6);
      for (let bx = 60; bx < 445; bx += 28) {
        g.fillStyle = (bx % 56 === 0) ? 'rgba(95, 195, 220, 0.22)' : 'rgba(235, 200, 110, 0.18)';
        g.fillRect(bx, sy - 24, 14, 24);
      }
    }

    // Diagonal glass reflection
    g.fillStyle = 'rgba(210, 240, 255, 0.08)';
    g.beginPath();
    g.moveTo(80, 152); g.lineTo(175, 152); g.lineTo(95, 452); g.lineTo(28, 452);
    g.closePath();
    g.fill();

    // Aluminum storefront mullions & metallic kickplate
    g.fillStyle = '#4e606e';
    g.fillRect(248, 152, 16, 300);
    g.fillRect(24, 152, 12, 300);
    g.fillRect(476, 152, 12, 300);
    g.fillStyle = '#697b8a';
    g.fillRect(0, 452, 512, 60);
    g.fillStyle = '#25313a';
    g.fillRect(0, 498, 512, 14);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // "The Meeting Place" Panoramic Mural Wall texture (Image 6!)
  function createAirportMuralWallTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3609);

    // Clean modern terminal beige-grey wall
    g.fillStyle = '#a9b0b4';
    g.fillRect(0, 0, 512, 512);

    // Dark architectural upper frieze & brushed steel baseboard
    g.fillStyle = '#2d363e';
    g.fillRect(0, 0, 512, 84);
    g.fillStyle = '#6f7c85';
    g.fillRect(0, 430, 512, 82);
    g.fillStyle = '#2c353d';
    g.fillRect(0, 496, 512, 16);

    // Framed panoramic travel/aviation mural panel (colorful abstract retro airport art!)
    g.fillStyle = '#222b32';
    g.fillRect(16, 102, 480, 304);
    g.save();
    g.beginPath();
    g.rect(26, 112, 460, 284);
    g.clip();

    const mGrad = g.createLinearGradient(26, 112, 486, 396);
    mGrad.addColorStop(0, '#3b6a8a');
    mGrad.addColorStop(0.45, '#d4b47c');
    mGrad.addColorStop(0.75, '#4b7a72');
    mGrad.addColorStop(1, '#2f4961');
    g.fillStyle = mGrad;
    g.fillRect(26, 112, 460, 284);

    // Stylized painted clouds, globe arcs, vintage aircraft silhouette & city blocks
    const muralCols = ['rgba(244,234,210,0.48)', 'rgba(204,132,74,0.42)', 'rgba(54,104,138,0.45)', 'rgba(65,126,112,0.42)', 'rgba(176,78,66,0.35)'];
    for (let i = 0; i < 42; i++) {
      g.fillStyle = muralCols[i % muralCols.length];
      if (i % 3 === 0) {
        g.beginPath();
        g.arc(40 + rng() * 430, 125 + rng() * 250, 18 + rng() * 44, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillRect(30 + rng() * 410, 120 + rng() * 240, 25 + rng() * 68, 16 + rng() * 48);
      }
    }
    // Stylized jet airplane silhouette across mural
    g.fillStyle = 'rgba(245, 248, 252, 0.78)';
    g.beginPath();
    g.moveTo(120, 210); g.lineTo(340, 182); g.lineTo(368, 192); g.lineTo(340, 206);
    g.lineTo(255, 214); g.lineTo(215, 268); g.lineTo(192, 268); g.lineTo(215, 218);
    g.lineTo(148, 224); g.lineTo(118, 242); g.lineTo(108, 236);
    g.closePath();
    g.fill();
    g.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Backlit Airport Departure Flight Information Board (Images 3 & 4!)
  function createDepartureBoardTexture(trackTex) {
    const c = makeCanvas(512, 320);
    const g = c.getContext('2d');

    g.fillStyle = '#0c1622';
    g.fillRect(0, 0, 512, 320);

    // Classic yellow airport Departures header bar (Image 3!)
    g.fillStyle = '#facc15';
    g.fillRect(0, 0, 512, 46);
    g.fillStyle = '#111827';
    g.font = 'bold 26px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('✈  DEPARTURES · LEVEL 36', 18, 24);
    g.font = 'bold 18px monospace';
    g.textAlign = 'right';
    g.fillText('03:36', 494, 24);

    // Column headers
    g.fillStyle = '#17283c';
    g.fillRect(0, 46, 512, 26);
    g.fillStyle = '#93c5fd';
    g.font = 'bold 13px monospace';
    g.textAlign = 'left';
    g.fillText('FLIGHT', 16, 62);
    g.fillText('DESTINATION', 112, 62);
    g.fillText('GATE', 302, 62);
    g.fillText('STATUS', 376, 62);

    const rows = [
      ['BR 036', 'LEVEL 0', 'C32', 'DELAYED', '#fbbf24'],
      ['TX 404', 'HOUSTON', 'A12', 'CANCELLED', '#f87171'],
      ['LM 703', 'LEVEL 703', 'G36', 'BOARDING', '#4ade80'],
      ['BK 009', 'UNKNOWN', 'B08', 'NO SIGNAL', '#f87171'],
      ['AR 114', 'TERMINAL ??', 'C32', 'ON TIME', '#38bdf8'],
      ['EX 999', 'EXIT DOOR', '---', 'DO NOT GO', '#fb7185'],
      ['BR 011', 'THE HUB', 'A12', 'WAITING', '#fde047']
    ];

    for (let i = 0; i < rows.length; i++) {
      const y = 76 + i * 33;
      g.fillStyle = (i % 2 === 0) ? '#0f1e30' : '#13253b';
      g.fillRect(0, y, 512, 31);
      g.font = 'bold 16px monospace';
      g.fillStyle = '#e0f2fe';
      g.fillText(rows[i][0], 16, y + 20);
      g.fillStyle = '#f8fafc';
      g.fillText(rows[i][1], 112, y + 20);
      g.fillStyle = '#fde047';
      g.fillText(rows[i][2], 302, y + 20);
      g.fillStyle = rows[i][4];
      g.fillText(rows[i][3], 376, y + 20);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Almond Water Vending Machine Front Texture (Image 3 Lore!)
  function createAlmondVendingTexture(trackTex) {
    const c = makeCanvas(256, 384);
    const g = c.getContext('2d');

    g.fillStyle = '#1e293b';
    g.fillRect(0, 0, 256, 384);

    // Top glowing banner
    g.fillStyle = '#0ea5e9';
    g.fillRect(14, 14, 228, 48);
    g.fillStyle = '#ffffff';
    g.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ALMOND WATER', 128, 38);

    // Illuminated glass display with bottles
    g.fillStyle = '#0f2438';
    g.fillRect(18, 74, 168, 218);
    for (let row = 0; row < 4; row++) {
      const sy = 120 + row * 50;
      g.fillStyle = '#38bdf8';
      g.fillRect(22, sy, 160, 4);
      for (let col = 0; col < 5; col++) {
        g.fillStyle = (row % 2 === 0) ? '#7dd3fc' : '#bae6fd';
        g.fillRect(30 + col * 30, sy - 32, 16, 30);
        g.fillStyle = '#f8fafc';
        g.fillRect(34 + col * 30, sy - 36, 8, 5);
      }
    }

    // Keypad & coin slot
    g.fillStyle = '#334155';
    g.fillRect(194, 78, 46, 120);
    g.fillStyle = '#4ade80';
    g.fillRect(202, 90, 30, 14);
    g.fillStyle = '#cbd5e1';
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 3; col++) {
        g.fillRect(202 + col * 11, 114 + r * 12, 7, 7);
      }
    }

    // Dispense flap
    g.fillStyle = '#090f17';
    g.fillRect(24, 312, 208, 48);
    g.strokeStyle = '#64748b';
    g.lineWidth = 3;
    g.strokeRect(24, 312, 208, 48);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Hanging Airport Directional Signboard Texture (Images 5, 6, 7!)
  function createAirportSignTexture(trackTex, text, opts) {
    const o = opts || {};
    const w = o.w || 1024;
    const h = o.h || 144;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');

    g.fillStyle = o.bg || '#111a21';
    g.fillRect(0, 0, w, h);

    if (o.border !== false) {
      g.strokeStyle = o.borderColor || '#d7e8f2';
      g.lineWidth = 7;
      g.strokeRect(8, 8, w - 16, h - 16);
    }

    g.fillStyle = o.fg || '#eef8ff';
    g.font = o.font || 'bold 34px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2, w - 64);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // --- New Real-Life 2-Floor Airport Textures (v26) ---

  function createAirportInteriorWallTexture(trackTex, isUpper) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(isUpper ? 3622 : 3621);

    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, isUpper ? '#6f808c' : '#657885');
    grad.addColorStop(0.12, isUpper ? '#b2bfc7' : '#a7b6c0');
    grad.addColorStop(0.75, isUpper ? '#9aa9b3' : '#90a0ab');
    grad.addColorStop(1, '#4c5b66');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);

    for (let x = 0; x <= 512; x += 128) {
      g.fillStyle = '#3b4a54';
      g.fillRect(x - 2, 0, 4, 448);
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(x + 2, 0, 2, 448);
    }
    g.fillStyle = isUpper ? '#d9a441' : '#26a9bd';
    g.fillRect(0, 146, 512, 18);
    g.fillStyle = isUpper ? '#f5d27a' : '#7ae6f5';
    g.fillRect(0, 142, 512, 4);

    for (let i = 0; i < 1400; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(20,30,38,0.08)' : 'rgba(240,248,255,0.07)';
      g.fillRect(rng() * 512, rng() * 440, 2, 2);
    }

    g.fillStyle = '#536470';
    g.fillRect(0, 430, 512, 82);
    g.fillStyle = '#8fa3b0';
    g.fillRect(0, 426, 512, 6);
    g.fillStyle = '#25313a';
    g.fillRect(0, 494, 512, 18);
    g.fillStyle = '#2b3842';
    g.fillRect(0, 0, 512, 20);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createRestroomTileTexture(trackTex, isFloor) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(isFloor ? 3632 : 3631);

    g.fillStyle = isFloor ? '#9eaeb8' : '#bccad4';
    g.fillRect(0, 0, 512, 512);

    const rowH = isFloor ? 64 : 42;
    const colW = isFloor ? 64 : 85;
    for (let y = 0; y < 512; y += rowH) {
      const offset = (!isFloor && Math.floor(y / rowH) % 2 === 1) ? colW * 0.5 : 0;
      for (let x = -colW; x < 512 + colW; x += colW) {
        const shade = (rng() - 0.5) * 14;
        const base = isFloor ? 162 : 190;
        const v = Math.max(132, Math.min(212, Math.round(base + shade)));
        g.fillStyle = `rgb(${v - 8},${v},${v + 8})`;
        g.fillRect(x + offset + 2, y + 2, colW - 4, rowH - 4);
      }
    }
    g.strokeStyle = isFloor ? 'rgba(42, 56, 68, 0.50)' : 'rgba(110, 128, 142, 0.55)';
    g.lineWidth = 2;
    for (let y = 0; y <= 512; y += rowH) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
    }
    if (isFloor) {
      for (let x = 0; x <= 512; x += colW) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke();
      }
    } else {
      // Rich teal + navy dado stripe & slate lower kickplate (zero blinding glare)
      g.fillStyle = '#143140';
      g.fillRect(0, 206, 512, 34);
      g.fillStyle = '#1f7a8c';
      g.fillRect(0, 212, 512, 18);
      g.fillStyle = '#5bbad0';
      g.fillRect(0, 217, 512, 7);
      g.fillStyle = '#334552';
      g.fillRect(0, 466, 512, 46);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (isFloor) tex.repeat.set(2, 2);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createBrokenElevatorTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3641);

    g.fillStyle = '#2d3740';
    g.fillRect(0, 0, 512, 512);

    g.fillStyle = '#11161c';
    g.fillRect(156, 20, 200, 56);
    g.strokeStyle = '#5c6e7c';
    g.lineWidth = 4;
    g.strokeRect(156, 20, 200, 56);
    g.fillStyle = '#ff3b3b';
    g.font = 'bold 34px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ERR · --', 256, 48);

    const doorGrad = g.createLinearGradient(64, 96, 448, 504);
    doorGrad.addColorStop(0, '#6c7c88');
    doorGrad.addColorStop(0.5, '#899aa6');
    doorGrad.addColorStop(1, '#586773');
    g.fillStyle = doorGrad;
    g.fillRect(68, 96, 376, 408);

    for (let i = 0; i < 160; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(20,28,34,0.16)' : 'rgba(220,235,245,0.12)';
      g.fillRect(70 + rng() * 370, 98 + rng() * 400, 2, 18 + rng() * 65);
    }

    g.fillStyle = '#192128';
    g.fillRect(252, 96, 8, 408);
    g.strokeStyle = '#1e2730';
    g.lineWidth = 8;
    g.strokeRect(68, 96, 376, 408);

    const drawHazardTape = (x1, y1, x2, y2) => {
      g.save();
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const len = Math.hypot(x2 - x1, y2 - y1);
      g.translate(x1, y1);
      g.rotate(angle);
      g.fillStyle = '#facc15';
      g.fillRect(0, -18, len, 36);
      g.fillStyle = '#111827';
      for (let s = 0; s < len; s += 44) {
        g.beginPath();
        g.moveTo(s, -18); g.lineTo(s + 22, -18); g.lineTo(s + 8, 18); g.lineTo(s - 14, 18);
        g.closePath();
        g.fill();
      }
      g.restore();
    };
    drawHazardTape(54, 185, 458, 395);
    drawHazardTape(54, 395, 458, 185);

    g.fillStyle = '#fef08a';
    g.fillRect(114, 240, 284, 96);
    g.strokeStyle = '#dc2626';
    g.lineWidth = 6;
    g.strokeRect(114, 240, 284, 96);
    g.fillStyle = '#b91c1c';
    g.font = 'bold 26px "Segoe UI", Arial, sans-serif';
    g.fillText('⚠ THANG MÁY HƯ', 256, 274);
    g.fillStyle = '#111827';
    g.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    g.fillText('OUT OF ORDER', 256, 308);

    g.fillStyle = '#1d262e';
    g.fillRect(460, 290, 34, 72);
    g.fillStyle = '#475569';
    g.beginPath(); g.arc(477, 314, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ef4444';
    g.beginPath(); g.arc(477, 340, 7, 0, Math.PI * 2); g.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createJammedElevatorTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');

    g.fillStyle = '#28323b';
    g.fillRect(0, 0, 512, 512);

    g.fillStyle = '#10151b';
    g.fillRect(156, 20, 200, 56);
    g.strokeStyle = '#526270';
    g.lineWidth = 4;
    g.strokeRect(156, 20, 200, 56);
    g.fillStyle = '#ef4444';
    g.font = 'bold 24px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('NO POWER', 256, 48);

    const shaftGrad = g.createLinearGradient(150, 96, 360, 504);
    shaftGrad.addColorStop(0, '#04070a');
    shaftGrad.addColorStop(0.5, '#0b1218');
    shaftGrad.addColorStop(1, '#020406');
    g.fillStyle = shaftGrad;
    g.fillRect(68, 96, 376, 408);

    g.strokeStyle = 'rgba(72, 92, 108, 0.35)';
    g.lineWidth = 4;
    for (let y = 140; y < 490; y += 64) {
      g.beginPath(); g.moveTo(150, y); g.lineTo(362, y); g.stroke();
    }
    g.strokeStyle = '#64748b';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(222, 96); g.quadraticCurveTo(212, 260, 240, 440); g.stroke();
    g.beginPath(); g.moveTo(254, 96); g.quadraticCurveTo(268, 220, 248, 390); g.stroke();
    g.beginPath(); g.moveTo(290, 96); g.quadraticCurveTo(278, 300, 306, 470); g.stroke();

    const emGlow = g.createRadialGradient(256, 290, 4, 256, 290, 75);
    emGlow.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
    emGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    g.fillStyle = emGlow;
    g.fillRect(160, 200, 192, 180);

    const doorGrad = g.createLinearGradient(0, 96, 0, 504);
    doorGrad.addColorStop(0, '#728390');
    doorGrad.addColorStop(1, '#4f5d68');
    g.fillStyle = doorGrad;
    g.fillRect(68, 96, 98, 408);
    g.fillRect(346, 96, 98, 408);
    g.fillStyle = '#1e2730';
    g.fillRect(164, 96, 8, 408);
    g.fillRect(340, 96, 8, 408);

    g.fillStyle = '#facc15';
    g.fillRect(68, 480, 376, 24);
    g.fillStyle = '#111827';
    for (let x = 68; x < 444; x += 36) {
      g.fillRect(x, 480, 18, 24);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createCCTVWallTexture(trackTex) {
    const c = makeCanvas(512, 320);
    const g = c.getContext('2d');
    const rng = mulberry32(3651);

    g.fillStyle = '#121921';
    g.fillRect(0, 0, 512, 320);

    g.fillStyle = '#0f293d';
    g.fillRect(0, 0, 512, 34);
    g.fillStyle = '#38bdf8';
    g.font = 'bold 18px monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('SECURITY CCTV · LEVEL 36 TERMINAL', 14, 17);
    g.fillStyle = '#ef4444';
    g.textAlign = 'right';
    g.fillText('● REC LIVE', 498, 17);

    const cams = ['CAM 01 ATRIUM', 'CAM 02 GATE C32', 'CAM 03 STAIR N', 'CAM 04 BAGGAGE', 'CAM 05 WC HALL', 'CAM 06 NO SIGNAL'];
    for (let i = 0; i < 6; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 12 + col * 166;
      const y = 46 + row * 132;
      const w = 154, h = 118;

      g.fillStyle = (i === 5) ? '#1a1215' : '#0b2220';
      g.fillRect(x, y, w, h);

      if (i !== 5) {
        g.strokeStyle = 'rgba(74, 222, 128, 0.35)';
        g.lineWidth = 1.5;
        g.strokeRect(x + 38, y + 28, w - 76, h - 56);
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + 38, y + 28);
        g.moveTo(x + w, y); g.lineTo(x + w - 38, y + 28);
        g.moveTo(x, y + h); g.lineTo(x + 38, y + h - 28);
        g.moveTo(x + w, y + h); g.lineTo(x + w - 38, y + h - 28);
        g.stroke();
        g.fillStyle = 'rgba(0, 0, 0, 0.25)';
        for (let sy = y; sy < y + h; sy += 4) g.fillRect(x, sy, w, 1);
      } else {
        for (let k = 0; k < 240; k++) {
          g.fillStyle = rng() < 0.5 ? 'rgba(248,113,113,0.45)' : 'rgba(220,220,220,0.35)';
          g.fillRect(x + rng() * w, y + rng() * h, 4, 2);
        }
      }

      g.strokeStyle = '#334155';
      g.lineWidth = 3;
      g.strokeRect(x, y, w, h);
      g.fillStyle = (i === 5) ? '#f87171' : '#86efac';
      g.font = 'bold 11px monospace';
      g.textAlign = 'left';
      g.fillText(cams[i], x + 6, y + 14);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createSecurityGlassWallTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');

    g.fillStyle = '#2d3a45';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#1d4ed8';
    g.fillRect(0, 326, 512, 22);
    g.fillStyle = '#60a5fa';
    g.fillRect(0, 322, 512, 4);
    g.fillStyle = '#3b4a56';
    g.fillRect(0, 348, 512, 164);

    const glass = g.createLinearGradient(28, 72, 484, 310);
    glass.addColorStop(0, '#132a3a');
    glass.addColorStop(0.5, '#1e3e52');
    glass.addColorStop(1, '#0e202c');
    g.fillStyle = glass;
    g.fillRect(28, 72, 456, 238);
    g.fillStyle = 'rgba(186, 230, 253, 0.14)';
    g.beginPath();
    g.moveTo(64, 72); g.lineTo(148, 72); g.lineTo(94, 310); g.lineTo(28, 310);
    g.closePath();
    g.fill();
    g.fillStyle = '#1e293b';
    g.fillRect(248, 72, 16, 238);
    g.fillStyle = '#93c5fd';
    g.font = 'bold 28px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SECURITY · PHÒNG BẢO VỆ', 256, 38);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createJetbridgeDoorTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');

    g.fillStyle = '#31404c';
    g.fillRect(0, 0, 512, 512);

    g.fillStyle = '#7f1d1d';
    g.fillRect(110, 26, 292, 56);
    g.strokeStyle = '#ef4444';
    g.lineWidth = 4;
    g.strokeRect(110, 26, 292, 56);
    g.fillStyle = '#fecaca';
    g.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('JETBRIDGE · LOCKED', 256, 54);

    g.fillStyle = '#526575';
    g.fillRect(88, 108, 162, 396);
    g.fillRect(262, 108, 162, 396);
    g.fillStyle = '#0d1d29';
    g.fillRect(132, 152, 74, 156);
    g.fillRect(306, 152, 74, 156);
    g.fillStyle = '#cbd5e1';
    g.fillRect(102, 344, 134, 18);
    g.fillRect(276, 344, 134, 18);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createDutyFreeShelfTexture(trackTex) {
    const c = makeCanvas(512, 512);
    const g = c.getContext('2d');
    const rng = mulberry32(3661);

    g.fillStyle = '#1c2732';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#d97706';
    g.fillRect(0, 0, 512, 48);
    g.fillStyle = '#fffbeb';
    g.font = 'bold 28px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('DUTY FREE · SHOP', 256, 24);

    const bottleColors = ['#38bdf8', '#fbbf24', '#f472b6', '#a78bfa', '#34d399', '#e2e8f0'];
    for (let sy = 128; sy <= 440; sy += 80) {
      g.fillStyle = '#93c5fd';
      g.fillRect(18, sy, 476, 8);
      for (let bx = 28; bx < 470; bx += 26) {
        const bh = 28 + Math.floor(rng() * 28);
        g.fillStyle = bottleColors[Math.floor(rng() * bottleColors.length)];
        g.fillRect(bx, sy - bh, 16, bh);
        g.fillStyle = 'rgba(255,255,255,0.45)';
        g.fillRect(bx + 3, sy - bh + 4, 4, bh - 8);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Floor 1 Crisp Airport Acoustic Drop-Ceiling Soffit Tile Texture
  function createAirportSoffitTexture(trackTex) {
    const c = makeCanvas(256, 256);
    const g = c.getContext('2d');
    g.fillStyle = '#5c6e7b';
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) {
      for (let x = 0; x < 256; x += 64) {
        g.fillStyle = ((x + y) % 128 === 0) ? '#687b89' : '#617482';
        g.fillRect(x + 2, y + 2, 60, 60);
      }
    }
    g.strokeStyle = '#384652';
    g.lineWidth = 3;
    for (let i = 0; i <= 256; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  // Fallback overhead floating sign sprite if createNameTagSprite is absent
  function createFloatingSignSprite(trackTex, trackMat, text, colorHexStr, scaleW, scaleH) {
    const c = makeCanvas(512, 128);
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(10, 14, 22, 0.78)';
    g.fillRect(8, 16, 496, 96);
    g.strokeStyle = colorHexStr || '#f0da75';
    g.lineWidth = 5;
    g.strokeRect(10, 18, 492, 92);
    g.fillStyle = colorHexStr || '#f0da75';
    g.font = 'bold 42px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 66);
    const tex = trackTex(new THREE.CanvasTexture(c));
    const mat = trackMat(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    const sp = new THREE.Sprite(mat);
    sp.scale.set(scaleW || 3.4, scaleH || 0.85, 1);
    return sp;
  }

  // ==========================================================================
  // 3. FLICKERING FLUORESCENT CURVE ENGINE (REALISTIC HORROR BALLAST FAILURE)
  // ==========================================================================

  function createFlickerChannelConfigs(seed) {
    const rng = mulberry32(seed ^ 0x51a9f3c1);
    const channels = [];
    for (let i = 0; i < FLICKER_CHANNELS; i++) {
      channels.push({
        phase: (i * 0.47) + rng() * 1.8,
        cycleLen: 1.7 + rng() * 2.2,        // brisk horror burst period (1.7..3.9s)
        blackoutStart: 0.38 + rng() * 0.28, // fraction of cycle where lamp cuts out
        blackoutDur: 0.14 + rng() * 0.22,   // duration fraction of blackout trough
        stutterFreq: 20 + rng() * 18,       // rapid electrical buzz Hz
        dimBase: 0.05 + rng() * 0.07,
        surgeBias: 0.90 + rng() * 0.18,
        level: 1.0
      });
    }
    return channels;
  }

  function evaluateFlickerChannel(ch, elapsedSec) {
    const t = elapsedSec + ch.phase;
    const u = ((t % ch.cycleLen) + ch.cycleLen) % ch.cycleLen / ch.cycleLen; // 0..1

    // Sudden electrical blackout trough
    if (u >= ch.blackoutStart && u < ch.blackoutStart + ch.blackoutDur) {
      // Micro-spark inside the dark trough
      const spark = Math.sin(t * ch.stutterFreq * 2.1) > 0.92 ? 0.55 : 0.0;
      return Math.min(1.0, ch.dimBase + spark);
    }

    // Stutter zone right before & after blackout (classic faulty fluorescent tube!)
    const preStutter = (u >= ch.blackoutStart - 0.14 && u < ch.blackoutStart);
    const postStutter = (u >= ch.blackoutStart + ch.blackoutDur && u < ch.blackoutStart + ch.blackoutDur + 0.15);
    if (preStutter || postStutter) {
      const wave = Math.sin(t * ch.stutterFreq) * 0.5 + Math.sin(t * ch.stutterFreq * 1.73 + 1.1) * 0.5;
      return wave > 0.05 ? (0.72 + 0.28 * wave) : (0.10 + 0.16 * (wave + 1.0));
    }

    // Unstable hum when mostly lit
    const hum = 0.90 + 0.08 * Math.sin(t * 9.5) + 0.04 * Math.sin(t * 23.0);
    return Math.max(0.05, Math.min(1.08, hum * ch.surgeBias));
  }

  // ==========================================================================
  // 4. ACTIVE MAP STATE & RESOURCE MANAGEMENT
  // ==========================================================================

  let activeState = null;
  let activeMapData = null;
  let lastBuildStats = null;

  function getActiveMapData() {
    return activeMapData ? Object.assign({}, activeMapData) : null;
  }

  function createTracker() {
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    return {
      geometries,
      materials,
      textures,
      trackGeo(g) { if (g) geometries.add(g); return g; },
      trackMat(m) { if (m) materials.add(m); return m; },
      trackTex(t) { if (t) textures.add(t); return t; }
    };
  }

  function disposeMap3D(scene) {
    activeMapData = null;
    if (!activeState) return;
    const st = activeState;
    activeState = null;

    if (st.poolrooms && typeof st.poolrooms.dispose === 'function') {
      st.poolrooms.dispose(scene);
      return;
    }

    if (st.group) {
      if (scene && st.group.parent === scene) scene.remove(st.group);
      else if (st.group.parent) st.group.parent.remove(st.group);
    }

    st.tracker.geometries.forEach(g => { try { g.dispose(); } catch (e) {} });
    st.tracker.materials.forEach(m => { try { m.dispose(); } catch (e) {} });
    st.tracker.textures.forEach(t => { try { t.dispose(); } catch (e) {} });
    st.tracker.geometries.clear();
    st.tracker.materials.clear();
    st.tracker.textures.clear();
  }

  function buildInstancedBoxes(tracker, parent, geo, mat, matrices) {
    if (!matrices || matrices.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  function makeMat4(x, y, z, rx, ry, rz, sx, sy, sz) {
    const dummy = makeMat4._d || (makeMat4._d = new THREE.Object3D());
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx || 0, ry || 0, rz || 0);
    dummy.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  }

  // ==========================================================================
  // 5. BUILDER: UPGRADED LEVEL 0 ("MÊ CUNG ĐÈN VÀNG")
  // ==========================================================================

  function buildLevel03D(scene, grid, seed) {
    const N = grid.length;
    const center = getCenterTile();
    const worldW = N * TILE_WORLD;
    const wallH = MAP_META.level0.ceilingHeight; // 3.45m low oppressive Backrooms ceiling
    const rng = mulberry32(seed ^ 0x10a001);
    const tracker = createTracker();
    const { trackGeo, trackMat, trackTex } = tracker;

    const group = new THREE.Group();
    group.name = 'BRMap_level0';

    // Core high-craft materials
    const wallTex = createLevel0WallTexture(trackTex);
    const carpetTex = createLevel0CarpetTexture(trackTex, N);
    const ceilTex = createLevel0CeilingTexture(trackTex, N);

    const wallMat = trackMat(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.88, metalness: 0.02 }));
    const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.94, metalness: 0.0 }));
    const ceilMat = trackMat(new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.86, metalness: 0.02 }));
    const baseboardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x32270f, roughness: 0.78 }));
    const trimFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x453b1b, roughness: 0.75 }));
    const deadPanelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x352e19, roughness: 0.82 }));
    const ventMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2414, roughness: 0.7, metalness: 0.35 }));
    const elecBoxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4f4936, roughness: 0.6, metalness: 0.4 }));

    // Floor & Ceiling planes
    const floorGeo = trackGeo(new THREE.PlaneGeometry(worldW, worldW));
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(worldW / 2, 0, worldW / 2);
    group.add(floorMesh);

    const ceilGeo = trackGeo(new THREE.PlaneGeometry(worldW, worldW));
    const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
    ceilMesh.rotation.x = Math.PI / 2;
    ceilMesh.position.set(worldW / 2, wallH, worldW / 2);
    group.add(ceilMesh);

    // Collect walls, baseboards, vents, ceiling lamps (3 states), wall-spill washes, tilted tiles
    const wallMatrices = [];
    const baseboardMatrices = [];
    const ventMatrices = [];
    const elecBoxMatrices = [];
    const gatePositions = [];

    const workingLampCoords = [];
    const deadLampCoords = [];
    const flickeringBuckets = Array.from({ length: FLICKER_CHANNELS }, () => []);
    const allLampFrameMatrices = [];
    const tiltedTileMatrices = [];

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const t = grid[r][c];
        const wx = (c + 0.5) * TILE_WORLD;
        const wz = (r + 0.5) * TILE_WORLD;

        if (t === 1) {
          wallMatrices.push(makeMat4(wx, wallH / 2, wz));

          // Only add protruding 3D baseboards on walls adjacent to walkable space (saves instances!)
          const adjFloor =
            (r > 0 && grid[r - 1][c] !== 1) ||
            (r < N - 1 && grid[r + 1][c] !== 1) ||
            (c > 0 && grid[r][c - 1] !== 1) ||
            (c < N - 1 && grid[r][c + 1] !== 1);
          if (adjFloor) {
            baseboardMatrices.push(makeMat4(wx, 0.13, wz));

            // Occasional subtle wall air-vent or breaker box mounted flush on an exposed face
            const h = hashCell(seed + 71, r, c);
            if (h < 0.085 && r > 1 && r < N - 2 && c > 1 && c < N - 2) {
              const dirs = [
                { dr: -1, dc: 0, ox: 0, oz: -2.02, ry: 0 },
                { dr: 1, dc: 0, ox: 0, oz: 2.02, ry: Math.PI },
                { dr: 0, dc: -1, ox: -2.02, oz: 0, ry: Math.PI / 2 },
                { dr: 0, dc: 1, ox: 2.02, oz: 0, ry: -Math.PI / 2 }
              ];
              for (let di = 0; di < 4; di++) {
                const d = dirs[di];
                if (grid[r + d.dr] && grid[r + d.dr][c + d.dc] === 0) {
                  if (h < 0.055) {
                    ventMatrices.push(makeMat4(wx + d.ox, wallH - 0.52, wz + d.oz, 0, d.ry, 0));
                  } else {
                    elecBoxMatrices.push(makeMat4(wx + d.ox, 1.55, wz + d.oz, 0, d.ry, 0));
                  }
                  break;
                }
              }
            }
          }
        } else {
          if (t === 3) gatePositions.push([wx, wz]);

          // Place recessed ceiling lamps on regular architectural grid (every 2 tiles, plus open rooms)
          const onGrid = (r % 2 === 1 && c % 2 === 1);
          const isCenterRoom = (Math.abs(r - center) <= 1 && Math.abs(c - center) <= 1 && r === center && c === center);
          if (onGrid || isCenterRoom) {
            // Deterministic 3-state lighting: ~52% working, ~26% dead/broken, ~22% flickering
            // Center jail ceiling lamp always works so center cage stays readable
            const roll = hashCell(seed + 409, r, c);
            if (isCenterRoom || roll < 0.52) {
              workingLampCoords.push({ r, c, wx, wz });
              allLampFrameMatrices.push(makeMat4(wx, wallH - 0.025, wz));
            } else if (roll < 0.78) {
              const askew = hashCell(seed + 811, r, c) < 0.35;
              deadLampCoords.push({ r, c, wx, wz, askew });
              allLampFrameMatrices.push(makeMat4(wx, wallH - 0.025, wz));
              if (askew) {
                tiltedTileMatrices.push(makeMat4(wx + 0.55, wallH - 0.14, wz - 0.45, 0.24, 0.35, -0.18));
              }
            } else {
              const chIdx = ((r * 3 + c * 5 + Math.floor(roll * 97)) % FLICKER_CHANNELS + FLICKER_CHANNELS) % FLICKER_CHANNELS;
              flickeringBuckets[chIdx].push({ r, c, wx, wz });
              allLampFrameMatrices.push(makeMat4(wx, wallH - 0.025, wz));
            }
          }
        }
      }
    }

    // Build instanced walls, baseboards & wall props
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, wallH, TILE_WORLD)), wallMat, wallMatrices);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD + 0.12, 0.26, TILE_WORLD + 0.12)), baseboardMat, baseboardMatrices);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.68, 0.34, 0.06)), ventMat, ventMatrices);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.42, 0.58, 0.12)), elecBoxMat, elecBoxMatrices);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.15, 0.05, 1.15)), ceilMat, tiltedTileMatrices);

    // Lamp frame bezels
    const bezelGeo = trackGeo(new THREE.BoxGeometry(1.58, 0.05, 1.18));
    buildInstancedBoxes(tracker, group, bezelGeo, trimFrameMat, allLampFrameMatrices);

    // Shared lamp diffuser, cone haze, floor glow pool & upper wall light-spill geometries/textures
    const panelGeo = trackGeo(new THREE.BoxGeometry(1.42, 0.04, 1.02));
    const coneH = wallH - 0.18;
    const coneGeo = trackGeo(new THREE.CylinderGeometry(0.62, 2.05, coneH, 12, 1, true));
    const floorPoolGeo = trackGeo(new THREE.PlaneGeometry(4.5, 4.5));
    const wallSpillGeo = trackGeo(new THREE.PlaneGeometry(3.5, 2.1));

    const coneTex = createConeHazeTexture(trackTex, 255, 238, 165);
    const poolTex = createRadialGlowTexture(trackTex, 255, 232, 140, 0.58);
    const wallSpillTex = createWallSpillTexture(trackTex, 255, 232, 142);

    // Helper: compute adjacent wall-spill matrices for a list of lamp coords
    const collectWallSpills = (coords) => {
      const mats = [];
      for (let i = 0; i < coords.length; i++) {
        const { r, c, wx, wz } = coords[i];
        const sy = wallH - 1.08;
        if (r > 0 && grid[r - 1][c] === 1) mats.push(makeMat4(wx, sy, wz - 1.97, 0, 0, 0));
        if (r < N - 1 && grid[r + 1][c] === 1) mats.push(makeMat4(wx, sy, wz + 1.97, 0, Math.PI, 0));
        if (c > 0 && grid[r][c - 1] === 1) mats.push(makeMat4(wx - 1.97, sy, wz, 0, Math.PI / 2, 0));
        if (c < N - 1 && grid[r][c + 1] === 1) mats.push(makeMat4(wx + 1.97, sy, wz, 0, -Math.PI / 2, 0));
      }
      return mats;
    };

    // 1. Working Lamps (steady bright warm fluorescent + soft haze + rich floor pool + upper wall wash!)
    const workingPanelMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8d6 }));
    const workingConeMat = trackMat(new THREE.MeshBasicMaterial({
      map: coneTex, transparent: true, opacity: 0.065, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }));
    const workingPoolMat = trackMat(new THREE.MeshBasicMaterial({
      map: poolTex, transparent: true, opacity: 0.44, depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    const workingSpillMat = trackMat(new THREE.MeshBasicMaterial({
      map: wallSpillTex, transparent: true, opacity: 0.42, depthWrite: false,
      blending: THREE.AdditiveBlending
    }));

    const workPanels = [], workCones = [], workPools = [];
    for (let i = 0; i < workingLampCoords.length; i++) {
      const { wx, wz } = workingLampCoords[i];
      workPanels.push(makeMat4(wx, wallH - 0.04, wz));
      workCones.push(makeMat4(wx, wallH - 0.06 - coneH / 2, wz));
      workPools.push(makeMat4(wx, 0.018, wz, -Math.PI / 2, 0, 0));
    }
    buildInstancedBoxes(tracker, group, panelGeo, workingPanelMat, workPanels);
    buildInstancedBoxes(tracker, group, coneGeo, workingConeMat, workCones);
    buildInstancedBoxes(tracker, group, floorPoolGeo, workingPoolMat, workPools);
    buildInstancedBoxes(tracker, group, wallSpillGeo, workingSpillMat, collectWallSpills(workingLampCoords));

    // 2. Dead / Broken Lamps (unlit dark dusty panels, some visibly askew — NO glow pool!)
    const deadPanels = [];
    for (let i = 0; i < deadLampCoords.length; i++) {
      const d = deadLampCoords[i];
      deadPanels.push(makeMat4(d.wx, wallH - (d.askew ? 0.07 : 0.04), d.wz, d.askew ? 0.09 : 0, d.askew ? 0.14 : 0, d.askew ? -0.11 : 0));
    }
    buildInstancedBoxes(tracker, group, panelGeo, deadPanelMat, deadPanels);

    // 3. Flickering Faulty Lamps (8 independent flicker channels, each modulating panel + cone + floor pool + wall spill!)
    const channelConfigs = createFlickerChannelConfigs(seed);
    const flickerRenderChannels = [];
    let flickeringCount = 0;

    for (let ch = 0; ch < FLICKER_CHANNELS; ch++) {
      const coords = flickeringBuckets[ch];
      flickeringCount += coords.length;
      const pMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff4c2 }));
      const cMat = trackMat(new THREE.MeshBasicMaterial({
        map: coneTex, transparent: true, opacity: 0.06, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide
      }));
      const fMat = trackMat(new THREE.MeshBasicMaterial({
        map: poolTex, transparent: true, opacity: 0.40, depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      const wMat = trackMat(new THREE.MeshBasicMaterial({
        map: wallSpillTex, transparent: true, opacity: 0.38, depthWrite: false,
        blending: THREE.AdditiveBlending
      }));

      if (coords.length > 0) {
        const pMats = [], cMats = [], fMats = [];
        for (let i = 0; i < coords.length; i++) {
          const { wx, wz } = coords[i];
          pMats.push(makeMat4(wx, wallH - 0.04, wz));
          cMats.push(makeMat4(wx, wallH - 0.06 - coneH / 2, wz));
          fMats.push(makeMat4(wx, 0.020, wz, -Math.PI / 2, 0, 0));
        }
        buildInstancedBoxes(tracker, group, panelGeo, pMat, pMats);
        buildInstancedBoxes(tracker, group, coneGeo, cMat, cMats);
        buildInstancedBoxes(tracker, group, floorPoolGeo, fMat, fMats);
        buildInstancedBoxes(tracker, group, wallSpillGeo, wMat, collectWallSpills(coords));
      }

      flickerRenderChannels.push({
        cfg: channelConfigs[ch],
        count: coords.length,
        panelMat: pMat,
        coneMat: cMat,
        poolMat: fMat,
        spillMat: wMat,
        litHex: 0xfff6cf,
        dimHex: 0x262010,
        baseConeOp: 0.06,
        basePoolOp: 0.40,
        baseSpillOp: 0.38
      });
    }

    // 4. Themed Center Jail Cage (rusty industrial floor pad, hazard trim, steel cage bars, sign)
    const cx = (center + 0.5) * TILE_WORLD;
    const jailPadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x28251c, roughness: 0.82 }));
    const jailPad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(12, 12)), jailPadMat);
    jailPad.rotation.x = -Math.PI / 2;
    jailPad.position.set(cx, 0.024, cx);
    group.add(jailPad);

    const jailBorderMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xd4b23c, side: THREE.DoubleSide }));
    const jailBorder = new THREE.Mesh(trackGeo(new THREE.RingGeometry(5.5, 5.85, 4)), jailBorderMat);
    jailBorder.rotation.x = -Math.PI / 2;
    jailBorder.rotation.z = Math.PI / 4;
    jailBorder.position.set(cx, 0.032, cx);
    group.add(jailBorder);

    const jailRingMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf0da75, side: THREE.DoubleSide }));
    const jailRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.8, 2.3, 32)), jailRingMat);
    jailRing.rotation.x = -Math.PI / 2;
    jailRing.position.set(cx, 0.042, cx);
    group.add(jailRing);

    const jailSign = createFloatingSignSprite(trackTex, trackMat, '⛓️ LỒNG GIAM ⛓️', '#f0da75', 3.1, 0.76);
    jailSign.position.set(cx, 2.55, cx);
    group.add(jailSign);

    const cageBarsGroup = new THREE.Group();
    const barGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, wallH, 8));
    const cageBarMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff4757, transparent: true, opacity: 0.82 }));
    for (let i = 0; i < gatePositions.length; i++) {
      const wx = gatePositions[i][0], wz = gatePositions[i][1];
      for (let offset = -1.2; offset <= 1.2; offset += 1.2) {
        const b1 = new THREE.Mesh(barGeo, cageBarMat);
        b1.position.set(wx + offset, wallH / 2, wz);
        cageBarsGroup.add(b1);
        const b2 = new THREE.Mesh(barGeo, cageBarMat);
        b2.position.set(wx, wallH / 2, wz + offset);
        cageBarsGroup.add(b2);
      }
    }
    group.add(cageBarsGroup);

    scene.add(group);

    const propCount = baseboardMatrices.length + ventMatrices.length + elecBoxMatrices.length + tiltedTileMatrices.length;
    const stats = {
      mapId: 'level0',
      seed,
      workingLights: workingLampCoords.length,
      deadLights: deadLampCoords.length,
      flickeringLights: flickeringCount,
      propCount,
      stairCount: 0,
      roomCount: 0
    };

    activeMapData = {
      mapId: 'level0',
      seed,
      grid,
      gridUpper: null,
      stairs: [],
      rooms: [],
      propColliders: []
    };

    activeState = {
      mapId: 'level0',
      seed,
      group,
      tracker,
      cageBarsGroup,
      cageBarMat,
      jailRing,
      workingMaterials: {
        panelMat: workingPanelMat,
        coneMat: workingConeMat,
        poolMat: workingPoolMat,
        spillMat: workingSpillMat,
        litHex: 0xfff8d6,
        blackoutHex: 0x262010,
        baseConeOp: 0.065,
        basePoolOp: 0.44,
        baseSpillOp: 0.42
      },
      flickerRenderChannels,
      accentPulseMats: [],
      stats
    };

    lastBuildStats = stats;
    return Object.assign({}, stats, {
      gridUpper: null,
      stairs: [],
      rooms: [],
      propColliders: [],
      worldGroup: group,
      cageBarsGroup,
      cageBarMat,
      jailRing
    });
  }

  // ==========================================================================
  // 6. BUILDER: TRUE 2-FLOOR LEVEL 36 ("SÂN BAY BỎ HOANG" — REAL-LIFE AIRPORT)
  // ==========================================================================

  function buildLevel363D(scene, grid, seed) {
    const N = grid.length;
    const center = getCenterTile();
    const worldW = N * TILE_WORLD;
    const f2Y = FLOOR2_HEIGHT_3D; // 4.4m
    const f1ClearH = f2Y - 0.14;  // 4.26m Floor 1 room ceiling beneath Floor 2 slab
    const ceilH = MAP_META.level36.ceilingHeight; // 9.2m soaring vaulted roof
    const f2WallH = ceilH - f2Y - 0.45; // 4.35m upper room partitions beneath trusses
    const rng = mulberry32(seed ^ 0x36a1b9);
    const tracker = createTracker();
    const { trackGeo, trackMat, trackTex } = tracker;

    const layout = computeAirportLayout(seed);
    const g1 = layout.grid;
    const g2 = layout.gridUpper;
    const wt1 = layout.wallType;
    const wt2 = layout.wallTypeUpper;
    const fz1 = layout.floorZone;
    const fz2 = layout.floorZoneUpper;
    const meta1 = layout.wallMeta;
    const meta2 = layout.wallMetaUpper;

    const group = new THREE.Group();
    group.name = 'BRMap_level36';

    // --- High-Craft Procedural Canvas Textures (0 external assets, 0 PointLights!) ---
    const terrazzoTex = createAirportTerrazzoTexture(trackTex, N);
    const terrazzoTileTex = createAirportTerrazzoTexture(trackTex, 1.45);
    const loungeCarpetTex = createAirportLoungeCarpetTexture(trackTex);
    const gateCarpetTex = createAirportGateCarpetTexture(trackTex);
    const ceilTex = createAirportCeilingTexture(trackTex, N);
    const tarmacTex = createAirportTarmacWindowTexture(trackTex);
    const shopTex = createAirportShopWallTexture(trackTex);
    const depBoardTex = createDepartureBoardTexture(trackTex);
    const vendingTex = createAlmondVendingTexture(trackTex);
    const f1WallTex = createAirportInteriorWallTexture(trackTex, false);
    const f2WallTex = createAirportInteriorWallTexture(trackTex, true);
    const wcWallTex = createRestroomTileTexture(trackTex, false);
    const wcFloorTex = createRestroomTileTexture(trackTex, true);
    const brokenElevTex = createBrokenElevatorTexture(trackTex);
    const jammedElevTex = createJammedElevatorTexture(trackTex);
    const cctvTex = createCCTVWallTexture(trackTex);
    const secGlassTex = createSecurityGlassWallTexture(trackTex);
    const jetbridgeTex = createJetbridgeDoorTexture(trackTex);
    const dutyShelfTex = createDutyFreeShelfTexture(trackTex);
    const f1SoffitTex = createAirportSoffitTexture(trackTex);

    // --- Shared Materials ---
    const floor1Mat = trackMat(new THREE.MeshStandardMaterial({ map: terrazzoTex, roughness: 0.60, metalness: 0.04 }));
    const f2TerrazzoMat = trackMat(new THREE.MeshStandardMaterial({ map: terrazzoTileTex, roughness: 0.60, metalness: 0.04 }));
    const f1SoffitMat = trackMat(new THREE.MeshStandardMaterial({ map: f1SoffitTex, roughness: 0.72, metalness: 0.18 }));
    const slabEdgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4d5a, roughness: 0.45, metalness: 0.35 }));
    const loungeCarpetMat = trackMat(new THREE.MeshStandardMaterial({ map: loungeCarpetTex, roughness: 0.92, metalness: 0.0 }));
    const gateCarpetMat = trackMat(new THREE.MeshStandardMaterial({ map: gateCarpetTex, roughness: 0.90, metalness: 0.0 }));
    const wcFloorMat = trackMat(new THREE.MeshStandardMaterial({ map: wcFloorTex, roughness: 0.72, metalness: 0.02 }));
    const secFloorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26333e, roughness: 0.55, metalness: 0.15 }));
    const maintFloorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x323a40, roughness: 0.88, metalness: 0.05 }));
    const medFloorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9fb8c0, roughness: 0.65, metalness: 0.02 }));

    const ceilMat = trackMat(new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.52, metalness: 0.38 }));
    const tarmacWallMat = trackMat(new THREE.MeshStandardMaterial({ map: tarmacTex, roughness: 0.38, metalness: 0.22 }));
    const f1WallMat = trackMat(new THREE.MeshStandardMaterial({ map: f1WallTex, roughness: 0.76, metalness: 0.04 }));
    const f2WallMat = trackMat(new THREE.MeshStandardMaterial({ map: f2WallTex, roughness: 0.76, metalness: 0.04 }));
    const wcWallMat = trackMat(new THREE.MeshStandardMaterial({ map: wcWallTex, roughness: 0.78, metalness: 0.02 }));
    const secWindowMat = trackMat(new THREE.MeshStandardMaterial({ map: secGlassTex, roughness: 0.30, metalness: 0.28 }));
    const shopWallMat = trackMat(new THREE.MeshStandardMaterial({ map: shopTex, roughness: 0.35, metalness: 0.28 }));
    const jetbridgeMat = trackMat(new THREE.MeshStandardMaterial({ map: jetbridgeTex, roughness: 0.45, metalness: 0.32 }));
    const dutyShelfMat = trackMat(new THREE.MeshStandardMaterial({ map: dutyShelfTex, roughness: 0.42, metalness: 0.22 }));
    const brokenElevMat = trackMat(new THREE.MeshStandardMaterial({ map: brokenElevTex, roughness: 0.42, metalness: 0.48 }));
    const jammedElevMat = trackMat(new THREE.MeshStandardMaterial({ map: jammedElevTex, roughness: 0.45, metalness: 0.42 }));
    const cctvScreenMat = trackMat(new THREE.MeshBasicMaterial({ map: cctvTex }));
    const depBoardMat = trackMat(new THREE.MeshBasicMaterial({ map: depBoardTex }));
    const vendingMat = trackMat(new THREE.MeshBasicMaterial({ map: vendingTex }));

    const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c8e9c, roughness: 0.35, metalness: 0.62 }));
    const darkSteelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26323c, roughness: 0.48, metalness: 0.48 }));
    const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0dfe8, roughness: 0.20, metalness: 0.84 }));
    const pillarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x93a5b3, roughness: 0.38, metalness: 0.45 }));
    const counterBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x30414f, roughness: 0.48, metalness: 0.28 }));
    const counterTopMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbfc9d2, roughness: 0.58, metalness: 0.05 }));
    const cafeWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b442a, roughness: 0.65, metalness: 0.08 }));
    const rubberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x192026, roughness: 0.84, metalness: 0.08 }));
    const seatDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x202a33, roughness: 0.65, metalness: 0.12 }));
    const seatTealMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f566e, roughness: 0.62, metalness: 0.10 }));
    const porcelainMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5de, roughness: 0.62, metalness: 0.02 }));
    const stallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f5463, roughness: 0.50, metalness: 0.22 }));
    const stallDoorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2e6475, roughness: 0.44, metalness: 0.18 }));
    const mirrorTexCvs = makeCanvas(256, 128);
    const mg = mirrorTexCvs.getContext('2d');
    const mGrad = mg.createLinearGradient(0, 0, 256, 128);
    mGrad.addColorStop(0, '#88bdd6');
    mGrad.addColorStop(0.45, '#bfe6f5');
    mGrad.addColorStop(0.55, '#eaf8ff');
    mGrad.addColorStop(1, '#79afc9');
    mg.fillStyle = mGrad;
    mg.fillRect(0, 0, 256, 128);
    mg.fillStyle = 'rgba(255,255,255,0.38)';
    mg.beginPath(); mg.moveTo(40, 0); mg.lineTo(74, 0); mg.lineTo(36, 128); mg.lineTo(2, 128); mg.closePath(); mg.fill();
    mg.beginPath(); mg.moveTo(152, 0); mg.lineTo(170, 0); mg.lineTo(132, 128); mg.lineTo(114, 128); mg.closePath(); mg.fill();
    mg.strokeStyle = 'rgba(40,68,86,0.45)'; mg.lineWidth = 4; mg.strokeRect(2, 2, 252, 124);
    const mirrorTex = trackTex(new THREE.CanvasTexture(mirrorTexCvs));
    const mirrorMat = trackMat(new THREE.MeshBasicMaterial({ map: mirrorTex }));
    const cautionYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.1 }));
    const stairTreadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x313e48, roughness: 0.72, metalness: 0.22 }));
    const crateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6c5a42, roughness: 0.85, metalness: 0.05 }));
    const plantLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x226644, roughness: 0.78 }));
    const glassRailMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x8be2ff, transparent: true, opacity: 0.34, roughness: 0.12, metalness: 0.25, side: THREE.DoubleSide
    }));

    // Emissive accents (0 PointLights!)
    const cyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
    const goldGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    const carouselGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x7ceeff }));
    const monitorScreenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xcff3ff }));
    const redAlertMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b4e }));
    const greenMedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x34d399 }));
    const nosingMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfde047 }));

    const suitcaseMats = [
      trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4d6b, roughness: 0.52 })),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x7c2d35, roughness: 0.55 })),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.58 })),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.50 }))
    ];

    // 1. Floor 1 Ground Plane & Floor 2 Soaring Vaulted Roof
    const floor1Mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(worldW, worldW)), floor1Mat);
    floor1Mesh.rotation.x = -Math.PI / 2;
    floor1Mesh.position.set(worldW / 2, 0, worldW / 2);
    group.add(floor1Mesh);

    const roofMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(worldW, worldW)), ceilMat);
    roofMesh.rotation.x = Math.PI / 2;
    roofMesh.position.set(worldW / 2, ceilH, worldW / 2);
    group.add(roofMesh);

    // 2. Floor 2 Structural Slab + Floor 1 Drop-Ceiling Soffit (skips Central Atrium Void & 4 Stairwells!)
    const slabMats = [];
    const f1Zones = { restroom_tile: [], lounge_carpet: [], security_floor: [], maintenance: [] };
    const f2Zones = { gate_carpet: [], lounge_carpet: [], restroom_tile: [], medical_tile: [] };

    for (let r = 1; r < N - 1; r++) {
      for (let c = 1; c < N - 1; c++) {
        const wx = (c + 0.5) * TILE_WORLD;
        const wz = (r + 0.5) * TILE_WORLD;

        // Floor 1 zone overlays
        const z1 = fz1[r][c];
        if (f1Zones[z1]) f1Zones[z1].push(makeMat4(wx, 0.015, wz, -Math.PI / 2, 0, 0));

        // Central Atrium Void (15..19 x 15..19), Staircase Shafts (tile === 4), and Stair Bottom Void Openings stay OPEN vertically!
        const inAtriumVoid = (r >= center - 2 && r <= center + 2 && c >= center - 2 && c <= center + 2);
        const isStairShaft = (g1[r][c] === 4 || g2[r][c] === 4);
        const isStairVoidRail = (wt2[r][c] === 'stair_void_rail');
        if (!inAtriumVoid && !isStairShaft && !isStairVoidRail) {
          slabMats.push(makeMat4(wx, f2Y - 0.07, wz));
          const z2 = fz2[r][c];
          if (f2Zones[z2]) f2Zones[z2].push(makeMat4(wx, f2Y + 0.016, wz, -Math.PI / 2, 0, 0));
        }
      }
    }

    const slabGeo = trackGeo(new THREE.BoxGeometry(TILE_WORLD, 0.14, TILE_WORLD));
    buildInstancedBoxes(tracker, group, slabGeo, [slabEdgeMat, slabEdgeMat, f2TerrazzoMat, f1SoffitMat, slabEdgeMat, slabEdgeMat], slabMats);

    const tilePlaneGeo = trackGeo(new THREE.PlaneGeometry(TILE_WORLD, TILE_WORLD));
    buildInstancedBoxes(tracker, group, tilePlaneGeo, wcFloorMat, f1Zones.restroom_tile.concat(f2Zones.restroom_tile));
    buildInstancedBoxes(tracker, group, tilePlaneGeo, loungeCarpetMat, f1Zones.lounge_carpet.concat(f2Zones.lounge_carpet));
    buildInstancedBoxes(tracker, group, tilePlaneGeo, secFloorMat, f1Zones.security_floor);
    buildInstancedBoxes(tracker, group, tilePlaneGeo, maintFloorMat, f1Zones.maintenance);
    buildInstancedBoxes(tracker, group, tilePlaneGeo, gateCarpetMat, f2Zones.gate_carpet);
    buildInstancedBoxes(tracker, group, tilePlaneGeo, medFloorMat, f2Zones.medical_tile);

    // 3. Collect ALL Instanced Geometry across BOTH Floor 1 & Floor 2!
    const outerWallMats = [];
    const f1IntWallMats = [];
    const f2IntWallMats = [];
    const wcWallF1Mats = [];
    const wcWallF2Mats = [];
    const secWinF1Mats = [];
    const shopWallF2Mats = [];
    const jetbridgeF2Mats = [];
    const elevCoreF1Mats = [];
    const elevCoreF2Mats = [];
    const brokenElevFaceMats = [];
    const jammedElevFaceMats = [];
    const errLedMats = [];

    const pillarBodyF1 = [], pillarBodyF2 = [], pillarCollarF1 = [], pillarCollarF2 = [];
    const cageCornerBody = [], cageCornerCollar = [];
    const counterBodyMats = [], counterTopMats = [], monitorMats = [], monitorStandMats = [];
    const carouselBaseMats = [], carouselGlowMats = [];
    const suitcaseBuckets = [[], [], [], []];
    const seatBeamMats = [], seatLegMats = [], seatDarkMats = [], seatTealMats = [], seatBackDarkMats = [], seatBackTealMats = [];
    const stallSideMats = [], stallBackMats = [], stallRoofMats = [], stallTrimMats = [], stallHeaderMats = [];
    const stallDoorMats = [], stallHandleMats = [], stallLatchMats = [], stallPostMats = [];
    const toiletBaseMats = [], toiletSeatMats = [], toiletTankMats = [], toiletFlushMats = [], tpDispMats = [];
    const sinkVanityMats = [], sinkTopMats = [], sinkBasinMats = [], sinkFaucetBaseMats = [], sinkFaucetSpoutMats = [];
    const sinkSoapMats = [], sinkMirrorFrameMats = [], sinkLightMats = [], handDryerMats = [], trashBinMats = [], wetFloorMats = [];
    const cctvDeskMats = [], cctvMonitorMats = [], cctvStandMats = [], alertBeaconMats = [];
    const lockerMats = [];
    const xrayBeltMats = [], xrayTunnelMats = [], xrayLightMats = [];
    const shelfMats = [];
    const cafeBaseMats = [], cafeTopMats = [], cafeSignMats = [], cafePoleMats = [];
    const gatePodiumMats = [], gateTopMats = [], gateTrimMats = [], gateStandMats = [], gateScreenMats = [];
    const vendingBodyMats = [];
    const kioskScreenMats = [], kioskLegMats = [], kioskFootMats = [];
    const medCabMats = [], medCrossH = [], medCrossV = [];
    const maintCrateMats = [], maintBoxMats = [];
    const railGlassMats = [], railPostMats = [], railTopMats = [], railGlowMats = [];
    const gatePositions = [];

    const gatePodiumSigns = [];
    const carouselSigns = [];

    // Local-to-world transform around prop center (wx, wz) rotated by rotY (Three.js +Y convention)
    function makeLocalMat4(wx, wz, baseY, rotY, lx, ly, lz, extraRy) {
      const cosR = Math.cos(rotY || 0);
      const sinR = Math.sin(rotY || 0);
      const px = wx + lx * cosR + lz * sinR;
      const pz = wz - lx * sinR + lz * cosR;
      return makeMat4(px, baseY + ly, pz, 0, (rotY || 0) + (extraRy || 0), 0);
    }

    // Helper: process one floor's full-tile architectural walls & Floor 2 open-void glass railings
    function collectFloorWalls(g, wt, meta, floorIdx, baseY, wH) {
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const t = g[r][c];
          const wx = (c + 0.5) * TILE_WORLD;
          const wz = (r + 0.5) * TILE_WORLD;

          if (floorIdx === 0 && t === 3) gatePositions.push([wx, wz]);
          if (t !== 1) continue;

          const type = wt[r][c] || 'interior_wall';
          const m = meta[`${r},${c}`] || {};

          if (type === 'outer_wall') {
            if (floorIdx === 0) outerWallMats.push(makeMat4(wx, ceilH / 2, wz));
            continue;
          }
          if (type === 'atrium_void') continue;

          // Glass railings ONLY on edges separating an open Floor 2 void (atrium or stairwell drop-off)
          // from an adjacent walkable Floor 2 tile (g[nr][nc] === 0) — NEVER on solid tiles, NEVER a '+' cross!
          if (type === 'balcony_rail' || type === 'stair_void_rail') {
            if (floorIdx !== 1) continue;
            const edges = [];
            if (r > 0 && g[r - 1][c] === 0) edges.push({ ox: 0, oz: -1.92, ry: 0 });
            if (r < N - 1 && g[r + 1][c] === 0) edges.push({ ox: 0, oz: 1.92, ry: 0 });
            if (c > 0 && g[r][c - 1] === 0) edges.push({ ox: -1.92, oz: 0, ry: Math.PI / 2 });
            if (c < N - 1 && g[r][c + 1] === 0) edges.push({ ox: 1.92, oz: 0, ry: Math.PI / 2 });
            for (let ei = 0; ei < edges.length; ei++) {
              const ed = edges[ei];
              railGlassMats.push(makeMat4(wx + ed.ox, baseY + 0.60, wz + ed.oz, 0, ed.ry, 0));
              railTopMats.push(makeMat4(wx + ed.ox, baseY + 1.15, wz + ed.oz, 0, ed.ry, 0));
              railGlowMats.push(makeMat4(wx + ed.ox, baseY + 0.05, wz + ed.oz, 0, ed.ry, 0));
              const pxOff = (ed.ry === 0) ? 1.90 : 0;
              const pzOff = (ed.ry === 0) ? 0 : 1.90;
              railPostMats.push(makeMat4(wx + ed.ox - pxOff, baseY + 0.58, wz + ed.oz - pzOff));
              railPostMats.push(makeMat4(wx + ed.ox + pxOff, baseY + 0.58, wz + ed.oz + pzOff));
            }
            continue;
          }

          if (type === 'cage_corner') {
            // Solid architectural security corner pier matching its full 4m tile hitbox cleanly
            cageCornerBody.push(makeMat4(wx, baseY + wH / 2, wz));
            cageCornerCollar.push(makeMat4(wx, baseY + wH - 0.34, wz));
          } else if (type === 'interior_wall' || type === 'stair_wall' || type === 'stair_back_wall') {
            if (floorIdx === 0) f1IntWallMats.push(makeMat4(wx, baseY + wH / 2, wz));
            else f2IntWallMats.push(makeMat4(wx, baseY + wH / 2, wz));
          } else if (type === 'restroom_wall') {
            if (floorIdx === 0) wcWallF1Mats.push(makeMat4(wx, baseY + wH / 2, wz));
            else wcWallF2Mats.push(makeMat4(wx, baseY + wH / 2, wz));
          } else if (type === 'sec_window') {
            secWinF1Mats.push(makeMat4(wx, baseY + wH / 2, wz));
          } else if (type === 'shop_wall') {
            shopWallF2Mats.push(makeMat4(wx, baseY + wH / 2, wz));
          } else if (type === 'jetbridge_door') {
            jetbridgeF2Mats.push(makeMat4(wx, baseY + wH / 2, wz));
          } else if (type === 'elevator_broken' || type === 'elevator_open') {
            if (floorIdx === 0) elevCoreF1Mats.push(makeMat4(wx, baseY + wH / 2, wz));
            else elevCoreF2Mats.push(makeMat4(wx, baseY + wH / 2, wz));

            const fzOff = (m.faceDir === 'N') ? -2.02 : 2.02;
            const faceRotY = (m.faceDir === 'N') ? Math.PI : 0;
            const faceMat = makeMat4(wx, baseY + 1.84, wz + fzOff, 0, faceRotY, 0);
            if (type === 'elevator_broken') {
              brokenElevFaceMats.push(faceMat);
              errLedMats.push(makeMat4(wx + (m.faceDir === 'N' ? -1.72 : 1.72), baseY + 1.38, wz + fzOff + (m.faceDir === 'N' ? -0.04 : 0.04), 0, faceRotY, 0));
            } else {
              jammedElevFaceMats.push(faceMat);
            }
          }
        }
      }
    }

    collectFloorWalls(g1, wt1, meta1, 0, 0, f1ClearH);
    collectFloorWalls(g2, wt2, meta2, 1, f2Y, f2WallH);

    // Collect ALL sub-tile props directly from layout.props (100% pixel-aligned with propColliders!)
    for (let pi = 0; pi < layout.props.length; pi++) {
      const p = layout.props[pi];
      const floorIdx = p.floor;
      const baseY = (floorIdx === 1) ? f2Y : 0;
      const wH = (floorIdx === 1) ? f2WallH : f1ClearH;
      const wx = p.wx, wz = p.wz, rotY = p.rotY || 0;
      const type = p.type;
      const m = p.meta || {};

      if (type === 'pillar') {
        if (floorIdx === 0) {
          pillarBodyF1.push(makeMat4(wx, baseY + wH / 2, wz));
          pillarCollarF1.push(makeMat4(wx, baseY + wH - 0.34, wz));
        } else {
          pillarBodyF2.push(makeMat4(wx, baseY + wH / 2, wz));
          pillarCollarF2.push(makeMat4(wx, baseY + wH - 0.34, wz));
        }
      } else if (type === 'counter') {
        counterBodyMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.54, 0));
        counterTopMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.12, 0));
        monitorStandMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.78, 1.24, 0));
        monitorStandMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.78, 1.24, 0));
        monitorMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.78, 1.50, 0));
        monitorMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.78, 1.50, 0));
      } else if (type === 'carousel') {
        carouselBaseMats.push(makeMat4(wx, baseY + 0.42, wz, 0, rotY, 0));
        carouselGlowMats.push(makeMat4(wx, baseY + 0.08, wz, 0, rotY, 0));
        const hBag = hashCell(seed + 91 + floorIdx * 13, p.r, p.c);
        if (hBag < 0.72) {
          const bIdx = Math.floor(hBag * 100) % suitcaseMats.length;
          suitcaseBuckets[bIdx].push(makeMat4(wx + (hBag - 0.35) * 1.15, baseY + 1.06, wz + (0.35 - hBag) * 1.0, 0, hBag * Math.PI * 2, 0));
        }
        if (m.carouselNum && m.carouselNum <= 3) {
          carouselSigns.push({ wx, wy: baseY + 3.15, wz, rotY, num: `0${m.carouselNum}` });
        }
      } else if (type === 'seating') {
        // Sleek grounded airport tandem bench (2.36m x 0.72m — extra wide gaps past walls & corners!)
        seatBeamMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.36, 0));
        seatLegMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.88, 0.18, 0));
        seatLegMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.88, 0.18, 0));
        const useTeal = ((p.r + p.c + floorIdx) % 2 === 0);
        const seatArr = useTeal ? seatTealMats : seatDarkMats;
        const backArr = useTeal ? seatBackTealMats : seatBackDarkMats;
        for (let s = -1; s <= 1; s++) {
          seatArr.push(makeLocalMat4(wx, wz, baseY, rotY, s * 0.72, 0.48, 0.04));
          backArr.push(makeLocalMat4(wx, wz, baseY, rotY, s * 0.72, 0.76, -0.26));
        }
      } else if (type === 'wc_stall') {
        // Enclosed hiding restroom stall (2.56m x 2.65m x 2.36m) with full roof & CLOSED walk-through front door!
        stallSideMats.push(makeLocalMat4(wx, wz, baseY, rotY, -1.23, 1.325, 0));
        stallSideMats.push(makeLocalMat4(wx, wz, baseY, rotY,  1.23, 1.325, 0));
        stallBackMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,     1.325, -1.13));
        stallRoofMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,     2.62,   0));
        stallHeaderMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0,    2.58,   1.13));
        stallTrimMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,     2.65,   1.14));
        stallPostMats.push(makeLocalMat4(wx, wz, baseY, rotY, -1.22,  1.325,  1.13));
        stallPostMats.push(makeLocalMat4(wx, wz, baseY, rotY,  1.22,  1.325,  1.13));
        // Fully closed front door (walk-through hitbox: solid=false, blocksLos=true)
        stallDoorMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,     1.30,   1.13));
        stallHandleMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.90, 1.12,   1.18));
        stallHandleMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.90, 1.12,   1.08));
        stallLatchMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0.90, 1.38,   1.18));
        // Detailed interior: porcelain toilet + seat ring + tank + chrome flush button + TP dispenser
        toiletBaseMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,    0.22,  -0.68));
        toiletSeatMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,    0.45,  -0.66));
        toiletTankMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0,    0.68,  -0.96));
        toiletFlushMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0,    0.96,  -0.96));
        tpDispMats.push(makeLocalMat4(wx, wz, baseY, rotY,      1.12, 0.78,  -0.35));
      } else if (type === 'wc_sink') {
        // Decorated vanity counter + slate overhang + dual basins + chrome faucets + soap dispensers + lit mirror + hand dryer + trash bin + wet-floor cone
        sinkVanityMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.43, 0));
        sinkTopMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.89, 0));
        sinkBasinMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.78, 0.94, 0.06));
        sinkBasinMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0.78, 0.94, 0.06));
        sinkFaucetBaseMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.78, 1.04, -0.26));
        sinkFaucetBaseMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0.78, 1.04, -0.26));
        sinkFaucetSpoutMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.78, 1.15, -0.14));
        sinkFaucetSpoutMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0.78, 1.15, -0.14));
        sinkSoapMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.32, 1.32, -0.40));
        sinkSoapMats.push(makeLocalMat4(wx, wz, baseY, rotY,  0.32, 1.32, -0.40));
        sinkMirrorFrameMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.72, -0.45));
        sinkLightMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 2.48, -0.43));
        handDryerMats.push(makeLocalMat4(wx, wz, baseY, rotY, 1.78, 1.36, -0.42));
        trashBinMats.push(makeLocalMat4(wx, wz, baseY, rotY, -1.82, 0.34, 0.10));
        wetFloorMats.push(makeLocalMat4(wx, wz, baseY, rotY, 1.72, 0.30, 0.86));
      } else if (type === 'cctv_desk') {
        // Security CCTV desk + grounded monitor support + front-only CCTV multi-cam screen
        cctvDeskMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.48, 0));
        cctvStandMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.90, 1.04, -0.36));
        cctvStandMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.90, 1.04, -0.36));
        cctvMonitorMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.78, -0.36));
        alertBeaconMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 2.62, -0.36));
      } else if (type === 'locker') {
        // Two side-by-side steel lockers rotated cleanly around prop center
        lockerMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.60, 1.18, 0));
        lockerMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.60, 1.18, 0));
      } else if (type === 'xray_scanner') {
        xrayBeltMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.43, 0));
        xrayTunnelMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.32, 0));
        xrayLightMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.92, 0));
      } else if (type === 'shop_shelf') {
        // Duty Free retail gondola (3.10m x 2.48m x 0.84m, front & back shelves only, dark metallic sides/top!)
        shelfMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.24, 0));
      } else if (type === 'cafe_counter') {
        cafeBaseMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.55, 0));
        cafeTopMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.14, 0));
        cafePoleMats.push(makeLocalMat4(wx, wz, baseY, rotY, -1.18, 1.74, -0.44));
        cafePoleMats.push(makeLocalMat4(wx, wz, baseY, rotY, 1.18, 1.74, -0.44));
        cafeSignMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 2.38, -0.44));
      } else if (type === 'gate_podium') {
        // Polished Boarding Gate Podium: two-tone base + overhang top + gold trim + grounded stand + front-only screen!
        gatePodiumMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.53, 0));
        gateTopMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.11, 0));
        gateTrimMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.92, 0.55));
        gateStandMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.25, -0.10));
        gateScreenMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.66, -0.10));
        if (m.gateLabel) gatePodiumSigns.push({ wx, wy: baseY + 3.45, wz, rotY, label: m.gateLabel });
      } else if (type === 'vending') {
        // Single unified vending cabinet with Almond Water display on front/back (+Z/-Z) only (never detaches!)
        vendingBodyMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.24, 0));
      } else if (type === 'kiosk') {
        // Clean grounded Departure Board frame (2.52m x 1.50m x 0.18m) on twin left/right steel legs & base feet!
        // ZERO central slab cutting through the screen; screen texture ONLY on front/back faces!
        kioskScreenMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 2.00, 0));
        kioskLegMats.push(makeLocalMat4(wx, wz, baseY, rotY, -1.06, 0.66, 0));
        kioskLegMats.push(makeLocalMat4(wx, wz, baseY, rotY, 1.06, 0.66, 0));
        kioskFootMats.push(makeLocalMat4(wx, wz, baseY, rotY, -1.06, 0.04, 0));
        kioskFootMats.push(makeLocalMat4(wx, wz, baseY, rotY, 1.06, 0.04, 0));
      } else if (type === 'medical_desk') {
        medCabMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 0.95, 0));
        // Mount green first-aid cross cleanly on front cabinet face (never floating in mid-air!)
        medCrossH.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.26, 0.63));
        medCrossV.push(makeLocalMat4(wx, wz, baseY, rotY, 0, 1.26, 0.63));
      } else if (type === 'maint_prop') {
        // Grounded maintenance crates + stacked electrical box (zero floating!)
        maintCrateMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.52, 0.52, 0.10, 0.12));
        maintCrateMats.push(makeLocalMat4(wx, wz, baseY, rotY, 0.56, 0.52, -0.14, -0.10));
        maintBoxMats.push(makeLocalMat4(wx, wz, baseY, rotY, -0.48, 1.49, 0.08, 0.04));
      }
    }

    // Build all instanced architectural walls & props
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, ceilH, TILE_WORLD)), tarmacWallMat, outerWallMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f1ClearH, TILE_WORLD)), f1WallMat, f1IntWallMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f2WallH, TILE_WORLD)), f2WallMat, f2IntWallMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f1ClearH, TILE_WORLD)), wcWallMat, wcWallF1Mats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f2WallH, TILE_WORLD)), wcWallMat, wcWallF2Mats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f1ClearH, TILE_WORLD)), secWindowMat, secWinF1Mats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f2WallH, TILE_WORLD)), shopWallMat, shopWallF2Mats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD, f2WallH, TILE_WORLD)), jetbridgeMat, jetbridgeF2Mats);

    // Jail Security Corner Piers (matching full-tile cage_corner hitbox cleanly)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.84, f1ClearH, 3.84)), pillarMat, cageCornerBody);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.92, 0.16, 3.92)), cyanGlowMat, cageCornerCollar);

    // Broken / Abandoned Elevators (aligned on Floor 1 & Floor 2!)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD - 0.04, f1ClearH, TILE_WORLD - 0.04)), darkSteelMat, elevCoreF1Mats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(TILE_WORLD - 0.04, f2WallH, TILE_WORLD - 0.04)), darkSteelMat, elevCoreF2Mats);
    const elevFaceGeo = trackGeo(new THREE.PlaneGeometry(3.92, 3.62));
    buildInstancedBoxes(tracker, group, elevFaceGeo, brokenElevMat, brokenElevFaceMats);
    buildInstancedBoxes(tracker, group, elevFaceGeo, jammedElevMat, jammedElevFaceMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.14, 0.14, 0.08)), redAlertMat, errLedMats);

    // Structural Sub-Tile Columns (sleek 0.90m x 0.90m visual, 0.78m x 0.78m collider with wall-clear shift!)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.90, f1ClearH, 0.90)), pillarMat, pillarBodyF1);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.90, f2WallH, 0.90)), pillarMat, pillarBodyF2);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.98, 0.14, 0.98)), cyanGlowMat, pillarCollarF1);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.98, 0.14, 0.98)), goldGlowMat, pillarCollarF2);

    // Check-in Counters & Grounded Monitors (front-only screen material array!)
    const monitorBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, monitorScreenMat, darkSteelMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.26, 1.08, 1.24)), counterBodyMat, counterBodyMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.40, 0.08, 1.36)), counterTopMat, counterTopMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.12)), darkSteelMat, monitorStandMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.58, 0.40, 0.09)), monitorBoxMats, monitorMats);

    // Baggage Carousels + Abandoned Suitcases (exact 3.64m x 3.64m footprint!)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.56, 0.84, 3.56)), rubberMat, carouselBaseMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.64, 0.12, 3.64)), carouselGlowMat, carouselGlowMats);
    const suitcaseGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.44, 0.50));
    for (let i = 0; i < suitcaseMats.length; i++) {
      buildInstancedBoxes(tracker, group, suitcaseGeo, suitcaseMats[i], suitcaseBuckets[i]);
    }

    // Waiting Lounge & Gate Benches (grounded legs + seat cushions + backrests; sleek 2.36m x 0.72m!)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.30, 0.12, 0.32)), chromeMat, seatBeamMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.10, 0.36, 0.56)), chromeMat, seatLegMats);
    const seatCushionGeo = trackGeo(new THREE.BoxGeometry(0.66, 0.14, 0.60));
    const seatBackGeo = trackGeo(new THREE.BoxGeometry(0.66, 0.50, 0.12));
    buildInstancedBoxes(tracker, group, seatCushionGeo, seatDarkMat, seatDarkMats);
    buildInstancedBoxes(tracker, group, seatCushionGeo, seatTealMat, seatTealMats);
    buildInstancedBoxes(tracker, group, seatBackGeo, seatDarkMat, seatBackDarkMats);
    buildInstancedBoxes(tracker, group, seatBackGeo, seatTealMat, seatBackTealMats);

    // Enclosed Walk-Through Restroom Stalls (full roof + closed door concealing hiding players) & Decorated Sinks
    const mirrorBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, mirrorMat, darkSteelMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.10, 2.65, 2.36)), stallMat, stallSideMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.56, 2.65, 0.10)), stallMat, stallBackMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.56, 0.08, 2.36)), stallMat, stallRoofMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.56, 0.14, 0.10)), darkSteelMat, stallHeaderMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.60, 0.08, 0.14)), darkSteelMat, stallTrimMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.10, 2.65, 0.12)), darkSteelMat, stallPostMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.36, 2.54, 0.08)), stallDoorMat, stallDoorMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.06, 0.28, 0.06)), counterTopMat, stallHandleMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.12, 0.09, 0.04)), greenMedMat, stallLatchMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.44, 12)), porcelainMat, toiletBaseMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.CylinderGeometry(0.30, 0.30, 0.06, 12)), counterTopMat, toiletSeatMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.52, 0.56, 0.28)), porcelainMat, toiletTankMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.14, 0.05, 0.08)), chromeMat, toiletFlushMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.14, 0.24, 0.22)), porcelainMat, tpDispMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.04, 0.86, 1.06)), counterBodyMat, sinkVanityMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.16, 0.08, 1.16)), darkSteelMat, sinkTopMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.86, 0.10, 0.62)), porcelainMat, sinkBasinMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.24, 8)), pillarMat, sinkFaucetBaseMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.06, 0.05, 0.24)), pillarMat, sinkFaucetSpoutMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.14, 0.22, 0.10)), porcelainMat, sinkSoapMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.90, 1.32, 0.14)), mirrorBoxMats, sinkMirrorFrameMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.80, 0.10, 0.16)), monitorScreenMat, sinkLightMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.32, 0.38, 0.22)), porcelainMat, handDryerMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.CylinderGeometry(0.24, 0.20, 0.68, 10)), pillarMat, trashBinMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.ConeGeometry(0.22, 0.60, 4)), cautionYellowMat, wetFloorMats);

    // Security Office CCTV Consoles (front-only CCTV screen + grounded stands!), Alert Beacons & Steel Lockers
    const cctvBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, cctvScreenMat, darkSteelMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.00, 0.96, 1.32)), darkSteelMat, cctvDeskMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.14, 0.20, 0.14)), chromeMat, cctvStandMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.74, 1.44, 0.18)), cctvBoxMats, cctvMonitorMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.SphereGeometry(0.18, 10, 8)), redAlertMat, alertBeaconMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.16, 2.36, 1.12)), steelMat, lockerMats);

    // Security Checkpoint X-Ray Scanners (exact 3.50m x 1.52m!)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.50, 0.86, 1.36)), rubberMat, xrayBeltMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.80, 1.12, 1.52)), counterBodyMat, xrayTunnelMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.72, 0.08, 1.54)), cyanGlowMat, xrayLightMats);

    // Duty-Free Display Shelves (front/back retail texture ONLY, sleek dark metallic sides/top; 2.76m x 0.80m!)
    const dutyShelfBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, dutyShelfMat, dutyShelfMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.76, 2.48, 0.80)), dutyShelfBoxMats, shelfMats);

    // Café Counter (grounded counter + support poles + overhead menu bar)
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.34, 1.10, 1.24)), cafeWoodMat, cafeBaseMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.46, 0.08, 1.36)), counterTopMat, cafeTopMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.09, 1.24, 0.09)), darkSteelMat, cafePoleMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.54, 0.64, 0.12)), [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, goldGlowMat, goldGlowMat], cafeSignMats);

    // Boarding Gate Podiums (two-tone counter + gold trim + grounded stand + front-only screen — NEVER stretched on sides!)
    const gateScreenBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, depBoardMat, darkSteelMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.32, 1.06, 1.06)), counterBodyMat, gatePodiumMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.44, 0.10, 1.18)), counterTopMat, gateTopMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.34, 0.10, 0.04)), goldGlowMat, gateTrimMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.18, 0.22, 0.14)), darkSteelMat, gateStandMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.48, 0.72, 0.10)), gateScreenBoxMats, gateScreenMats);

    // Almond Water Vending Machines (single oriented box with front/back display — never detaches when rotated!)
    const vendingBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, vendingMat, vendingMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.56, 2.48, 1.06)), vendingBoxMats, vendingBodyMats);

    // Departure Flight Information Boards (clean horizontal frame + twin grounded edge legs + base feet — 2.52m x 1.50m!)
    const depBoardBoxMats = [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, depBoardMat, depBoardMat];
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.52, 1.50, 0.18)), depBoardBoxMats, kioskScreenMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.12, 1.32, 0.14)), darkSteelMat, kioskLegMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.26, 0.08, 0.56)), darkSteelMat, kioskFootMats);

    // Medical Cabinet (front-mounted green cross, never floating) & Grounded Maintenance Crates
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(2.64, 1.90, 1.24)), porcelainMat, medCabMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.84, 0.22, 0.04)), greenMedMat, medCrossH);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.22, 0.84, 0.04)), greenMedMat, medCrossV);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(1.04, 1.04, 1.04)), crateMat, maintCrateMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.82, 0.90, 0.68)), steelMat, maintBoxMats);

    // Floor 2 Mezzanine Glass Balcony Railings & Open Stairwell Drop-off Balustrades
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.86, 1.04, 0.08)), glassRailMat, railGlassMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.96, 0.09, 0.14)), chromeMat, railTopMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.14, 8)), chromeMat, railPostMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.92, 0.10, 0.18)), darkSteelMat, railGlowMats);

    // 4. REAL 3D STEPPED STAIRCASES (4 staircases connecting Floor 1 <-> Floor 2!)
    const STAIR_STEPS = 22;
    const stairRunTotal = 3 * TILE_WORLD; // 12.0m
    const stepRun = stairRunTotal / STAIR_STEPS;
    const stepRise = f2Y / STAIR_STEPS;
    const treadMats = [];
    const nosingMats = [];
    const stringerMats = [];
    const handrailMats = [];

    const addHangingSign = (wx, wy, wz, text, rotY, opts) => {
      const o = opts || {};
      const sw = o.width || 4.8;
      const sh = o.height || 0.78;
      const sTex = createAirportSignTexture(trackTex, text, {
        bg: o.bg || '#101b24',
        fg: o.fg || '#eef9ff',
        borderColor: o.borderColor || '#7dd3fc',
        font: o.font || 'bold 34px "Segoe UI", Arial, sans-serif'
      });
      const signMat = trackMat(new THREE.MeshBasicMaterial({ map: sTex }));
      const box = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(sw, sh, 0.14)),
        [darkSteelMat, darkSteelMat, darkSteelMat, darkSteelMat, signMat, signMat]
      );
      box.position.set(wx, wy, wz);
      box.rotation.y = rotY || 0;
      group.add(box);
    };

    for (let si = 0; si < layout.stairs.length; si++) {
      const st = layout.stairs[si];
      let sx0 = 0, sz0 = 0, dx = 0, dz = 0, rotY = 0;
      if (st.dir === 'N') {
        sx0 = (st.minC + 0.5) * TILE_WORLD;
        sz0 = (st.maxR + 1) * TILE_WORLD;
        dx = 0; dz = -1; rotY = 0;
      } else if (st.dir === 'S') {
        sx0 = (st.minC + 0.5) * TILE_WORLD;
        sz0 = st.minR * TILE_WORLD;
        dx = 0; dz = 1; rotY = Math.PI;
      } else if (st.dir === 'E') {
        sx0 = st.minC * TILE_WORLD;
        sz0 = (st.minR + 0.5) * TILE_WORLD;
        dx = 1; dz = 0; rotY = -Math.PI / 2;
      } else {
        sx0 = (st.maxC + 1) * TILE_WORLD;
        sz0 = (st.minR + 0.5) * TILE_WORLD;
        dx = -1; dz = 0; rotY = Math.PI / 2;
      }

      for (let i = 0; i < STAIR_STEPS; i++) {
        const d = (i + 0.5) * stepRun;
        const h = (i + 1) * stepRise;
        const px = sx0 + dx * d;
        const pz = sz0 + dz * d;
        // Solid architectural step tread & riser block
        treadMats.push(makeMat4(px, h - stepRise * 0.65, pz, 0, rotY, 0));
        // High-visibility yellow safety nosing on front edge of every step!
        const nx = sx0 + dx * (i * stepRun + 0.05);
        const nz = sz0 + dz * (i * stepRun + 0.05);
        nosingMats.push(makeMat4(nx, h + 0.015, nz, 0, rotY, 0));
      }

      // Twin sloped chrome handrails & steel side stringers along both stair walls
      const midX = sx0 + dx * (stairRunTotal * 0.5);
      const midZ = sz0 + dz * (stairRunTotal * 0.5);
      const midY = f2Y * 0.5;
      const slopeAngle = Math.atan2(f2Y, stairRunTotal); // ~0.35 rad
      const sidePerpX = -dz;
      const sidePerpZ = dx;

      for (let side = -1; side <= 1; side += 2) {
        const ox = sidePerpX * side * 1.76;
        const oz = sidePerpZ * side * 1.76;
        // Note: rotating around local X tilts -Z upward when pitch > 0
        const railObj = new THREE.Object3D();
        railObj.position.set(midX + ox, midY + 1.02, midZ + oz);
        railObj.rotation.order = 'YXZ';
        railObj.rotation.y = rotY;
        railObj.rotation.x = slopeAngle;
        railObj.updateMatrix();
        handrailMats.push(railObj.matrix.clone());

        const strObj = new THREE.Object3D();
        strObj.position.set(midX + ox, midY - 0.15, midZ + oz);
        strObj.rotation.order = 'YXZ';
        strObj.rotation.y = rotY;
        strObj.rotation.x = slopeAngle;
        strObj.updateMatrix();
        stringerMats.push(strObj.matrix.clone());
      }

      // Bright overhead directional signs at Floor 1 Bottom Entry & Floor 2 Top Exit!
      const botX = (st.bottomC + 0.5) * TILE_WORLD;
      const botZ = (st.bottomR + 0.5) * TILE_WORLD;
      const topX = (st.topC + 0.5) * TILE_WORLD;
      const topZ = (st.topR + 0.5) * TILE_WORLD;
      addHangingSign(botX, 3.58, botZ, '▲ CẦU THANG BỘ · LÊN TẦNG 2', rotY, {
        width: 3.8, height: 0.72, bg: '#0c2924', fg: '#6ee7b7', borderColor: '#34d399',
        font: 'bold 34px "Segoe UI", Arial, sans-serif'
      });
      addHangingSign(topX, f2Y + 3.45, topZ, '▼ CẦU THANG BỘ · XUỐNG TẦNG 1', rotY, {
        width: 3.8, height: 0.72, bg: '#261d0b', fg: '#fde68a', borderColor: '#f59e0b',
        font: 'bold 34px "Segoe UI", Arial, sans-serif'
      });
    }

    const stairSlopeLen = Math.hypot(stairRunTotal, f2Y);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.84, stepRise * 1.35, stepRun + 0.08)), stairTreadMat, treadMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(3.80, 0.036, 0.08)), nosingMat, nosingMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.09, 0.09, stairSlopeLen)), chromeMat, handrailMats);
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(0.18, 0.42, stairSlopeLen)), darkSteelMat, stringerMats);

    // 5. Structural Vaulted Steel Roof Trusses (spanning Floor 2 ceiling at y = 8.85m!)
    const trussMats = [];
    for (let i = 4; i < N - 3; i += 5) {
      const coord = (i + 0.5) * TILE_WORLD;
      trussMats.push(makeMat4(worldW / 2, ceilH - 0.34, coord, 0, 0, 0));
      trussMats.push(makeMat4(coord, ceilH - 0.34, worldW / 2, 0, Math.PI / 2, 0));
    }
    buildInstancedBoxes(tracker, group, trackGeo(new THREE.BoxGeometry(worldW - 8, 0.30, 0.44)), darkSteelMat, trussMats);

    // 6. Airport Wayfinding Signage across BOTH Floors!
    const cx = (center + 0.5) * TILE_WORLD;
    // Floor 1 & Floor 2 broken elevator warning headers
    for (let bi = 0; bi < layout.elevatorBanks.length; bi++) {
      const bank = layout.elevatorBanks[bi];
      const ex = ((bank.cells[0].c + bank.cells[1].c) * 0.5 + 0.5) * TILE_WORLD;
      const ez = (bank.cells[0].r + 0.5) * TILE_WORLD + (bank.faceDir === 'N' ? -2.25 : 2.25);
      addHangingSign(ex, 3.92, ez, '⚠ THANG MÁY HƯ · DÙNG THANG BỘ', bank.rotY, {
        width: 5.4, height: 0.54, bg: '#2a1215', fg: '#fde047', borderColor: '#ef4444'
      });
      addHangingSign(ex, f2Y + 3.92, ez, '⚠ THANG MÁY HƯ · DÙNG THANG BỘ', bank.rotY, {
        width: 5.4, height: 0.54, bg: '#2a1215', fg: '#fde047', borderColor: '#ef4444'
      });
    }

    // Room entrance wayfinding signs (WC, Security Office, Check-in, Baggage, Rest Lounge, Gates, Duty-Free, VIP, Medical!)
    for (let i = 0; i < layout.signAnchors.length; i++) {
      const sa = layout.signAnchors[i];
      const wx = (sa.c + 0.5) * TILE_WORLD;
      const wz = (sa.r + 0.5) * TILE_WORLD;
      const wy = sa.floor === 0 ? 3.56 : (f2Y + 3.65);
      const isWC = (sa.type === 'restroom' || sa.type === 'restroom_upper');
      const isSec = (sa.type === 'security_office');
      const isMed = (sa.type === 'medical_info');
      addHangingSign(wx, wy, wz, sa.text, sa.rotY, {
        width: 4.4,
        height: 0.68,
        bg: isWC ? '#0c2a30' : (isSec ? '#172554' : (isMed ? '#064e3b' : '#101b24')),
        fg: isWC ? '#a5f3fc' : (isSec ? '#93c5fd' : (isMed ? '#a7f3d0' : '#f8fafc')),
        borderColor: isWC ? '#22d3ee' : (isSec ? '#3b82f6' : (isMed ? '#34d399' : '#94a3b8'))
      });
    }

    // Gate & Carousel local signs (aligned with prop rotY!)
    for (let i = 0; i < gatePodiumSigns.length; i++) {
      const gs = gatePodiumSigns[i];
      addHangingSign(gs.wx, gs.wy, gs.wz, `✈ ${gs.label} · BOARDING`, gs.rotY || 0, {
        width: 3.4, height: 0.64, bg: '#1e1b0a', fg: '#fde047', borderColor: '#facc15'
      });
    }
    for (let i = 0; i < carouselSigns.length; i++) {
      const cs = carouselSigns[i];
      addHangingSign(cs.wx, cs.wy, cs.wz, `BĂNG CHUYỀN ${cs.num}`, cs.rotY || 0, {
        width: 3.1, height: 0.58, bg: '#0c1f2b', fg: '#7dd3fc', borderColor: '#38bdf8'
      });
    }

    // 7. 3-STATE FLUORESCENT LIGHTING ON BOTH FLOORS (Working / Dead / Flickering — 0 PointLights!)
    const workingStrips = [];
    const deadStrips = [];
    const flickeringBuckets = Array.from({ length: FLICKER_CHANNELS }, () => []);

    const collectFloorLights = (g, fz, floorIdx) => {
      const lampY = (floorIdx === 0) ? (f1ClearH - 0.05) : (ceilH - 0.14);
      const floorBaseY = (floorIdx === 0) ? 0.024 : (f2Y + 0.026);
      const coneH = (floorIdx === 0) ? (f1ClearH - 0.25) : (ceilH - f2Y - 0.35);

      for (let r = 1; r < N - 1; r++) {
        for (let c = 1; c < N - 1; c++) {
          if (g[r][c] === 1) continue;
          const inAtrium = (r >= center - 2 && r <= center + 2 && c >= center - 2 && c <= center + 2);
          if (floorIdx === 0 && (inAtrium || wt2[r][c] === 'stair_void_rail')) continue; // Open vertical void above!
          const isStair = (g[r][c] === 4);

          const onGrid = (r % 3 === 1 && c % 3 === 1);
          const onStairMid = (isStair && floorIdx === 1 && ((r === 6 || r === N - 7) || (c === 6 || c === N - 7)));
          if (!onGrid && !onStairMid) continue;

          const wx = (c + 0.5) * TILE_WORLD;
          const wz = (r + 0.5) * TILE_WORLD;
          const horiz = ((r + c) % 2 === 0);
          const zone = fz[r][c];
          const creepyZone = (zone === 'restroom_tile' || zone === 'maintenance');
          const roll = hashCell(seed + 733 + floorIdx * 503, r, c);

          const entry = { wx, wz, lampY, floorBaseY, coneH, horiz, floorIdx };
          if (onStairMid || roll < (creepyZone ? 0.44 : 0.66)) {
            workingStrips.push(entry);
          } else if (roll < (creepyZone ? 0.68 : 0.82)) {
            deadStrips.push(entry);
          } else {
            const chIdx = ((r * 3 + c * 7 + floorIdx * 5) % FLICKER_CHANNELS + FLICKER_CHANNELS) % FLICKER_CHANNELS;
            flickeringBuckets[chIdx].push(entry);
          }
        }
      }
    };

    collectFloorLights(g1, fz1, 0);
    collectFloorLights(g2, fz2, 1);
    // Bright atrium skylight strips directly over Central Security Atrium at y = 9.05m
    workingStrips.push({ wx: cx, wz: cx, lampY: ceilH - 0.14, floorBaseY: 0.026, coneH: ceilH - 0.4, horiz: true, floorIdx: 1 });
    workingStrips.push({ wx: cx - 5, wz: cx, lampY: ceilH - 0.14, floorBaseY: 0.026, coneH: ceilH - 0.4, horiz: false, floorIdx: 1 });
    workingStrips.push({ wx: cx + 5, wz: cx, lampY: ceilH - 0.14, floorBaseY: 0.026, coneH: ceilH - 0.4, horiz: false, floorIdx: 1 });

    const stripGeo = trackGeo(new THREE.BoxGeometry(2.85, 0.07, 0.36));
    const coneGeoUnit = trackGeo(new THREE.CylinderGeometry(0.45, 2.45, 1.0, 10, 1, true));
    const floorPoolGeo = trackGeo(new THREE.PlaneGeometry(5.6, 5.6));

    const coolConeTex = createConeHazeTexture(trackTex, 196, 238, 255);
    const coolPoolTex = createRadialGlowTexture(trackTex, 188, 236, 255, 0.44);

    const workStripMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xeefbff }));
    const deadStripMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26343e, roughness: 0.78 }));
    const workConeMat = trackMat(new THREE.MeshBasicMaterial({
      map: coolConeTex, transparent: true, opacity: 0.055, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }));
    const workPoolMat = trackMat(new THREE.MeshBasicMaterial({
      map: coolPoolTex, transparent: true, opacity: 0.28, depthWrite: false,
      blending: THREE.AdditiveBlending
    }));

    const wsMats = [], wcMats = [], wpMats = [];
    for (let i = 0; i < workingStrips.length; i++) {
      const s = workingStrips[i];
      wsMats.push(makeMat4(s.wx, s.lampY, s.wz, 0, s.horiz ? 0 : Math.PI / 2, 0));
      wcMats.push(makeMat4(s.wx, s.lampY - s.coneH * 0.5, s.wz, 0, 0, 0, 1, s.coneH, 1));
      wpMats.push(makeMat4(s.wx, s.floorBaseY, s.wz, -Math.PI / 2, 0, 0));
    }
    buildInstancedBoxes(tracker, group, stripGeo, workStripMat, wsMats);
    buildInstancedBoxes(tracker, group, coneGeoUnit, workConeMat, wcMats);
    buildInstancedBoxes(tracker, group, floorPoolGeo, workPoolMat, wpMats);

    const dsMats = [];
    for (let i = 0; i < deadStrips.length; i++) {
      const s = deadStrips[i];
      dsMats.push(makeMat4(s.wx, s.lampY, s.wz, 0, s.horiz ? 0 : Math.PI / 2, 0));
    }
    buildInstancedBoxes(tracker, group, stripGeo, deadStripMat, dsMats);

    const channelConfigs = createFlickerChannelConfigs(seed ^ 0x3636);
    const flickerRenderChannels = [];
    let flickeringCount = 0;

    for (let ch = 0; ch < FLICKER_CHANNELS; ch++) {
      const list = flickeringBuckets[ch];
      flickeringCount += list.length;
      const pMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xdff8ff }));
      const cMat = trackMat(new THREE.MeshBasicMaterial({
        map: coolConeTex, transparent: true, opacity: 0.052, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide
      }));
      const fMat = trackMat(new THREE.MeshBasicMaterial({
        map: coolPoolTex, transparent: true, opacity: 0.25, depthWrite: false,
        blending: THREE.AdditiveBlending
      }));

      if (list.length > 0) {
        const pm = [], cm = [], fm = [];
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          pm.push(makeMat4(s.wx, s.lampY, s.wz, 0, s.horiz ? 0 : Math.PI / 2, 0));
          cm.push(makeMat4(s.wx, s.lampY - s.coneH * 0.5, s.wz, 0, 0, 0, 1, s.coneH, 1));
          fm.push(makeMat4(s.wx, s.floorBaseY, s.wz, -Math.PI / 2, 0, 0));
        }
        buildInstancedBoxes(tracker, group, stripGeo, pMat, pm);
        buildInstancedBoxes(tracker, group, coneGeoUnit, cMat, cm);
        buildInstancedBoxes(tracker, group, floorPoolGeo, fMat, fm);
      }

      flickerRenderChannels.push({
        cfg: channelConfigs[ch],
        count: list.length,
        panelMat: pMat,
        coneMat: cMat,
        poolMat: fMat,
        spillMat: null,
        litHex: 0xe6faff,
        dimHex: 0x18252e,
        baseConeOp: 0.052,
        basePoolOp: 0.25,
        baseSpillOp: 0
      });
    }

    // 8. Central Security Checkpoint Atrium & Jail Cage (Floor 1, CENTER_TILE = 17)
    const secPadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b2936, roughness: 0.35, metalness: 0.25 }));
    const secPad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(12, 12)), secPadMat);
    secPad.rotation.x = -Math.PI / 2;
    secPad.position.set(cx, 0.025, cx);
    group.add(secPad);

    const secBorderMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }));
    const secBorder = new THREE.Mesh(trackGeo(new THREE.RingGeometry(5.5, 5.85, 4)), secBorderMat);
    secBorder.rotation.x = -Math.PI / 2;
    secBorder.rotation.z = Math.PI / 4;
    secBorder.position.set(cx, 0.034, cx);
    group.add(secBorder);

    const jailRingMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }));
    const jailRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.8, 2.3, 32)), jailRingMat);
    jailRing.rotation.x = -Math.PI / 2;
    jailRing.position.set(cx, 0.044, cx);
    group.add(jailRing);

    const jailSign = createFloatingSignSprite(trackTex, trackMat, '✈️ AN NINH · LỒNG GIAM ✈️', '#7dd3fc', 3.6, 0.85);
    jailSign.position.set(cx, 3.35, cx);
    group.add(jailSign);

    const cageBarsGroup = new THREE.Group();
    const barH = 4.2;
    const barGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, barH, 8));
    const cageBarMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff4757, transparent: true, opacity: 0.82 }));
    for (let i = 0; i < gatePositions.length; i++) {
      const wx = gatePositions[i][0], wz = gatePositions[i][1];
      for (let offset = -1.2; offset <= 1.2; offset += 1.2) {
        const b1 = new THREE.Mesh(barGeo, cageBarMat);
        b1.position.set(wx + offset, barH / 2, wz);
        cageBarsGroup.add(b1);
        const b2 = new THREE.Mesh(barGeo, cageBarMat);
        b2.position.set(wx, barH / 2, wz + offset);
        cageBarsGroup.add(b2);
      }
    }
    group.add(cageBarsGroup);

    scene.add(group);

    const propCount =
      pillarBodyF1.length + pillarBodyF2.length +
      counterBodyMats.length + carouselBaseMats.length +
      seatDarkMats.length + seatTealMats.length +
      stallDoorMats.length + sinkVanityMats.length +
      cctvMonitorMats.length + lockerMats.length +
      xrayTunnelMats.length + shelfMats.length +
      cafeBaseMats.length + gatePodiumMats.length +
      vendingBodyMats.length + kioskScreenMats.length +
      brokenElevFaceMats.length + jammedElevFaceMats.length +
      treadMats.length + railGlassMats.length;

    const stats = {
      mapId: 'level36',
      seed,
      workingLights: workingStrips.length,
      deadLights: deadStrips.length,
      flickeringLights: flickeringCount,
      propCount,
      propColliderCount: layout.propColliders.length,
      stairCount: layout.stairs.length,
      roomCount: layout.rooms.length
    };

    activeMapData = {
      mapId: 'level36',
      seed,
      grid: g1,
      gridUpper: g2,
      stairs: layout.stairs,
      rooms: layout.rooms,
      propColliders: layout.propColliders
    };

    activeState = {
      mapId: 'level36',
      seed,
      group,
      tracker,
      cageBarsGroup,
      cageBarMat,
      jailRing,
      workingMaterials: {
        panelMat: workStripMat,
        coneMat: workConeMat,
        poolMat: workPoolMat,
        spillMat: null,
        litHex: 0xeefbff,
        blackoutHex: 0x16222b,
        baseConeOp: 0.055,
        basePoolOp: 0.28,
        baseSpillOp: 0
      },
      flickerRenderChannels,
      accentPulseMats: [
        { mat: carouselGlowMat, baseHex: 0x7ceeff, blackoutHex: 0x14262e, speed: 1.8 },
        { mat: cyanGlowMat, baseHex: 0x67e8f9, blackoutHex: 0x13242b, speed: 1.2 },
        { mat: goldGlowMat, baseHex: 0xfbbf24, blackoutHex: 0x241a08, speed: 1.1 },
        { mat: monitorScreenMat, baseHex: 0xcff3ff, blackoutHex: 0x1c2a33, speed: 0.9 },
        { mat: redAlertMat, baseHex: 0xff3b4e, blackoutHex: 0x2a080d, speed: 3.4 }
      ],
      stats
    };

    lastBuildStats = stats;
    return Object.assign({}, stats, {
      gridUpper: g2,
      stairs: layout.stairs,
      rooms: layout.rooms,
      propColliders: layout.propColliders,
      worldGroup: group,
      cageBarsGroup,
      cageBarMat,
      jailRing
    });
  }

  // ==========================================================================
  // 7. PUBLIC BUILD & PER-FRAME VISUAL UPDATE API
  // ==========================================================================

  const _tmpColA = (typeof THREE !== 'undefined') ? new THREE.Color() : null;
  const _tmpColB = (typeof THREE !== 'undefined') ? new THREE.Color() : null;

  function lerpColorHex(targetColor, dimHex, litHex, t) {
    const cA = _tmpColA || new THREE.Color();
    const cB = _tmpColB || new THREE.Color();
    cA.setHex(dimHex);
    cB.setHex(litHex);
    targetColor.copy(cA).lerp(cB, Math.max(0, Math.min(1, t)));
  }

  function buildMap3D(scene, grid, mapId, seed, opts) {
    disposeMap3D(scene);
    const id = normalizeMapId(mapId);
    const s = normalizeSeed(seed);
    if (id === 'level37' && typeof global.BRPoolrooms !== 'undefined' && typeof global.BRPoolrooms.buildLevel373D === 'function') {
      const pool = global.BRPoolrooms.buildLevel373D(scene, grid, s, opts);
      activeMapData = {
        mapId: 'level37',
        seed: s,
        grid,
        gridUpper: null,
        stairs: [],
        rooms: pool.rooms || [],
        propColliders: pool.propColliders || []
      };
      activeState = {
        mapId: 'level37',
        seed: s,
        group: pool.group,
        poolrooms: pool,
        tracker: { geometries: new Set(), materials: new Set(), textures: new Set() },
        cageBarsGroup: pool.cageBarsGroup,
        cageBarMat: pool.cageBarMat,
        jailRing: pool.jailRing,
        workingMaterials: null,
        flickerRenderChannels: [],
        accentPulseMats: [],
        stats: pool.stats
      };
      lastBuildStats = pool.stats;
      return Object.assign({}, pool.stats, {
        gridUpper: null,
        stairs: [],
        rooms: pool.rooms || [],
        propColliders: pool.propColliders || [],
        worldGroup: pool.group,
        cageBarsGroup: pool.cageBarsGroup,
        cageBarMat: pool.cageBarMat,
        jailRing: pool.jailRing
      });
    }
    if (id === 'level36') {
      const built36 = buildLevel363D(scene, grid, s);
      if (currentLowGraphics) applyWorldLowGraphics(true);
      return built36;
    }
    const built0 = buildLevel03D(scene, grid, s);
    if (currentLowGraphics) applyWorldLowGraphics(true);
    return built0;
  }

  let currentLowGraphics = false;

  function applyWorldLowGraphics(isLow) {
    if (!activeState || activeState.poolrooms || !activeState.group) return;
    activeState.group.traverse(o => {
      if (!o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i];
        if (!m || !m.isMeshStandardMaterial) continue;
        if (!m.userData._brMapsSaved) {
          m.userData._brMapsSaved = true;
          m.userData._origBumpMap = m.bumpMap || null;
          m.userData._origRoughMap = m.roughnessMap || null;
        }
        const wb = isLow ? null : m.userData._origBumpMap;
        const wr = isLow ? null : m.userData._origRoughMap;
        if (m.bumpMap !== wb || m.roughnessMap !== wr) {
          m.bumpMap = wb;
          m.roughnessMap = wr;
          m.needsUpdate = true;
        }
      }
    });
    const wm = activeState.workingMaterials;
    if (wm) {
      if (wm.coneMat) wm.coneMat.visible = !isLow;
      if (wm.spillMat) wm.spillMat.visible = !isLow;
    }
    const chs = activeState.flickerRenderChannels || [];
    for (let i = 0; i < chs.length; i++) {
      if (chs[i].coneMat) chs[i].coneMat.visible = !isLow;
      if (chs[i].spillMat) chs[i].spillMat.visible = !isLow;
    }
  }

  function getSurfaceHeightAt(wx, wz, mapId) {
    const id = mapId ? normalizeMapId(mapId) : (activeState ? activeState.mapId : 'level0');
    if (id === 'level37' && activeState && activeState.poolrooms) {
      return activeState.poolrooms.getSurfaceHeightAt(wx, wz);
    }
    return 0;
  }

  function getItemHeightAt(wx, wz, mapId) {
    const id = mapId ? normalizeMapId(mapId) : (activeState ? activeState.mapId : 'level0');
    if (id === 'level37' && activeState && activeState.poolrooms) {
      return activeState.poolrooms.getItemHeightAt(wx, wz);
    }
    return 0;
  }

  function setGraphicsMode(isLowLatency) {
    currentLowGraphics = !!isLowLatency;
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.setLowGraphics === 'function') {
      activeState.poolrooms.setLowGraphics(currentLowGraphics);
      return;
    }
    applyWorldLowGraphics(currentLowGraphics);
  }

  function renderMapPrePass(renderer, scene, camera, fpFlashlight) {
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.renderPrePass === 'function') {
      activeState.poolrooms.renderPrePass(renderer, scene, camera, fpFlashlight);
    }
  }

  function getWaterDebugInfo() {
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.getDebugInfo === 'function') {
      return activeState.poolrooms.getDebugInfo();
    }
    return null;
  }

  function injectWaterRipple(wx, wz, radius, strength) {
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.injectRipple === 'function') {
      activeState.poolrooms.injectRipple(wx, wz, radius, strength);
      return true;
    }
    return false;
  }

  function sampleWaterHeightAt(wx, wz) {
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.sampleWaveHeightAt === 'function') {
      return activeState.poolrooms.sampleWaveHeightAt(wx, wz);
    }
    return 0;
  }

  function forceWaterWaveStep() {
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.forceWaveStep === 'function') {
      activeState.poolrooms.forceWaveStep();
      return true;
    }
    return false;
  }

  function getLightInfoAt(wx, wz) {
    if (activeState && activeState.poolrooms && typeof activeState.poolrooms.getLightInfoAt === 'function') {
      return activeState.poolrooms.getLightInfoAt(wx, wz);
    }
    return null;
  }

  function updateMapVisuals(dt, elapsedSec, isBlackoutForMe, ctx) {
    if (!activeState) {
      return { mapId: null, isBlackout: !!isBlackoutForMe, activeFlickerCount: 0, avgFlickerIntensity: 0, flickerLevels: [] };
    }

    const st = activeState;
    const blackout = !!isBlackoutForMe;
    const t = (typeof elapsedSec === 'number' && Number.isFinite(elapsedSec)) ? elapsedSec : (performance.now() * 0.001);

    if (st.poolrooms && typeof st.poolrooms.update === 'function') {
      st.poolrooms.update(dt, t, blackout, ctx);
      return {
        mapId: 'level37',
        isBlackout: blackout,
        activeFlickerCount: 0,
        avgFlickerIntensity: blackout ? 0.1 : 1.0,
        flickerLevels: [],
        water: st.poolrooms.getWaterDebugInfo ? st.poolrooms.getWaterDebugInfo() : null
      };
    }

    // 1. Working fixtures & light pools react cleanly to Blackout event (both floors!)
    const wm = st.workingMaterials;
    if (wm) {
      if (blackout) {
        wm.panelMat.color.setHex(wm.blackoutHex);
        if (wm.coneMat) wm.coneMat.opacity = wm.baseConeOp * 0.06;
        if (wm.poolMat) wm.poolMat.opacity = wm.basePoolOp * 0.06;
        if (wm.spillMat) wm.spillMat.opacity = wm.baseSpillOp * 0.06;
      } else {
        wm.panelMat.color.setHex(wm.litHex);
        if (wm.coneMat) wm.coneMat.opacity = wm.baseConeOp;
        if (wm.poolMat) wm.poolMat.opacity = wm.basePoolOp;
        if (wm.spillMat) wm.spillMat.opacity = wm.baseSpillOp;
      }
    }

    // 2. Flickering fluorescent channels (stutter, electrical dips, brief blackouts!)
    const blackoutScale = blackout ? 0.07 : 1.0;
    const flickerLevels = [];
    let sumLevel = 0;
    let activeFlickerCount = 0;

    for (let i = 0; i < st.flickerRenderChannels.length; i++) {
      const ch = st.flickerRenderChannels[i];
      const raw = evaluateFlickerChannel(ch.cfg, t);
      const eff = Math.max(0.02, Math.min(1.0, raw * blackoutScale));
      ch.cfg.level = eff;
      flickerLevels.push(Number(eff.toFixed(4)));
      sumLevel += eff;
      activeFlickerCount += ch.count;

      lerpColorHex(ch.panelMat.color, ch.dimHex, ch.litHex, eff);
      if (ch.coneMat) ch.coneMat.opacity = ch.baseConeOp * eff;
      if (ch.poolMat) ch.poolMat.opacity = ch.basePoolOp * eff;
      if (ch.spillMat) ch.spillMat.opacity = ch.baseSpillOp * eff;
    }

    // 3. Subtle Airport ambient glow pulse (carousels, column uplights, monitors, security beacon)
    for (let i = 0; i < st.accentPulseMats.length; i++) {
      const ap = st.accentPulseMats[i];
      if (blackout) {
        ap.mat.color.setHex(ap.blackoutHex);
      } else {
        const pulse = (ap.speed > 2.5)
          ? (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * ap.speed)))
          : (0.86 + 0.14 * Math.sin(t * ap.speed + i * 1.4));
        lerpColorHex(ap.mat.color, ap.blackoutHex, ap.baseHex, pulse);
      }
    }

    return {
      mapId: st.mapId,
      isBlackout: blackout,
      activeFlickerCount,
      avgFlickerIntensity: flickerLevels.length > 0 ? Number((sumLevel / flickerLevels.length).toFixed(4)) : 0,
      flickerLevels
    };
  }

  function getLastBuildStats() {
    return lastBuildStats ? Object.assign({}, lastBuildStats) : null;
  }

  global.BRMaps = {
    MAPS,
    MAP_META,
    FLOOR2_HEIGHT_3D,
    TILE_SIZE: DEFAULT_TILE_SIZE,
    normalizeMapId,
    pickRandomMapId,
    generateMapData,
    generateMapGrid,
    collidesWithProps,
    rayBlockedByProps,
    castRayToProps,
    isOnStair,
    getStairElevation,
    getFloorHeight3D,
    getSurfaceHeightAt,
    getItemHeightAt,
    setGraphicsMode,
    renderMapPrePass,
    getWaterDebugInfo,
    injectWaterRipple,
    sampleWaterHeightAt,
    forceWaterWaveStep,
    getLightInfoAt,
    getActiveMapData,
    buildMap3D,
    updateMapVisuals,
    disposeMap3D,
    getLastBuildStats
  };
})(window);
