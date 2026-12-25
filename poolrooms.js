/* ============================================================================
 * Backrooms Level 37 — The Poolrooms (window.BRPoolrooms)
 * Photorealistic ceramic-tiled flooded labyrinth featuring:
 *   - Real ceiling skylight cutouts + angled light-wells + glowing wall windows
 *   - Thick cylindrical tiled columns, rounded wall corners, barrel-vault arches
 *   - Raised dry tiled walkways with submerged steps & stainless pool handrails
 *   - Baked 2D Global Illumination / Irradiance + Contact AO (140x140)
 *   - Real 2D Wave Equation PDE (d2h/dt2 = c2*laplacian(h)) with Neumann
 *     reflective walls/pillars/ledges ("sóng truyền đi trả về")
 *   - Custom GLSL Water Shader: Snell refracted warped mosaic floor, dual
 *     animated caustics, Beer-Lambert emerald absorption, 512x512 Planar
 *     Reflections, Schlick Fresnel, dynamic Seeker glow shimmer & foam
 *   - Live "Chế độ mượt" (lowGraphics) quality scaling
 * Constraints:
 *   - ZERO THREE.PointLight created here (game.js owns all 10 fixed PointLights).
 *   - Deterministic Mulberry32 PRNG so Host & Guests build identical pools.
 *   - Full GPU resource disposal on map switch.
 * ========================================================================== */
(function (global) {
  'use strict';

  const TILE_WORLD = 4.0;
  const DEFAULT_TILE_SIZE = 64;
  const DEFAULT_MAP_SIZE = 35;
  const DEFAULT_CENTER_TILE = 17;

  const WATER_Y = 0.46;
  const DRY_DECK_Y = 0.56;
  const CEIL_H = 4.20;
  const ATRIUM_CEIL_H = 6.60;
  const PILLAR_VIS_R = 0.72;
  const PILLAR_HIT_SIZE = 1.22; // tight square collider inside cylinder for smooth passing
  const LM_SUB = 4; // 4x4 texels per 4m tile -> 1.0m per GI texel
  const LM_SIZE = DEFAULT_MAP_SIZE * LM_SUB; // 140

  const ARCH_WALL_PAD = 0.52;
  const REFL_RT_SIZE = 512;

  function getTileSize() {
    return (typeof global.TILE_SIZE === 'number' && global.TILE_SIZE > 0) ? global.TILE_SIZE : DEFAULT_TILE_SIZE;
  }

  function getMapSize() {
    return (typeof global.MAP_SIZE === 'number' && global.MAP_SIZE > 0) ? global.MAP_SIZE : DEFAULT_MAP_SIZE;
  }

  function getCenterTile() {
    return (typeof global.CENTER_TILE === 'number' && global.CENTER_TILE > 0) ? global.CENTER_TILE : DEFAULT_CENTER_TILE;
  }

  function normalizeSeed(seed) {
    const n = Number(seed);
    if (!Number.isFinite(n) || n === 0) return 37003701;
    return (Math.abs(Math.floor(n)) >>> 0) || 37003701;
  }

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

  function shuffle(rng, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  // ==========================================================================
  // 1. DETERMINISTIC LEVEL 37 LAYOUT GENERATOR
  // ==========================================================================

  function carveCenterJail(g, center) {
    for (let r = center - 3; r <= center + 3; r++) {
      for (let c = center - 3; c <= center + 3; c++) g[r][c] = 0;
    }
    for (let r = center - 2; r <= center + 2; r++) {
      for (let c = center - 2; c <= center + 2; c++) {
        const er = (r === center - 2 || r === center + 2);
        const ec = (c === center - 2 || c === center + 2);
        if (er && ec) g[r][c] = 1;
        else if (er || ec) g[r][c] = 3;
        else g[r][c] = 2;
      }
    }
  }

  function carveRect(g, N, r0, c0, r1, c1) {
    const rr0 = Math.max(1, r0), cc0 = Math.max(1, c0);
    const rr1 = Math.min(N - 2, r1), cc1 = Math.min(N - 2, c1);
    for (let r = rr0; r <= rr1; r++) {
      for (let c = cc0; c <= cc1; c++) {
        if (g[r][c] === 1) g[r][c] = 0;
      }
    }
  }

  function carveWideCorridor(g, N, r0, c0, r1, c1, halfWidth) {
    const hw = halfWidth || 0;
    let r = r0, c = c0;
    while (r !== r1) {
      carveRect(g, N, r - hw, c - hw, r + hw, c + hw);
      r += (r1 > r ? 1 : -1);
    }
    while (c !== c1) {
      carveRect(g, N, r - hw, c - hw, r + hw, c + hw);
      c += (c1 > c ? 1 : -1);
    }
    carveRect(g, N, r1 - hw, c1 - hw, r1 + hw, c1 + hw);
  }

  function enforcePoolConnectivity(g, N, center) {
    for (let i = 0; i < N; i++) {
      g[0][i] = 1; g[N - 1][i] = 1;
      g[i][0] = 1; g[i][N - 1] = 1;
    }
    const d4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let pass = 0; pass < 6; pass++) {
      const vis = Array.from({ length: N }, () => new Uint8Array(N));
      const q = [{ r: center, c: center }];
      vis[center][center] = 1;
      let head = 0;
      while (head < q.length) {
        const cur = q[head++];
        for (let i = 0; i < 4; i++) {
          const nr = cur.r + d4[i][0], nc = cur.c + d4[i][1];
          if (nr >= 0 && nr < N && nc >= 0 && nc < N && !vis[nr][nc] && g[nr][nc] !== 1) {
            vis[nr][nc] = 1;
            q.push({ r: nr, c: nc });
          }
        }
      }
      let unreach = null;
      for (let r = 1; r < N - 1 && !unreach; r++) {
        for (let c = 1; c < N - 1 && !unreach; c++) {
          if (g[r][c] !== 1 && !vis[r][c]) unreach = { r, c };
        }
      }
      if (!unreach) return;
      // Carve from unreached tile toward nearest visited tile
      let best = q[0], bestD = 1e9;
      for (let i = 0; i < q.length; i += 2) {
        const d = Math.abs(q[i].r - unreach.r) + Math.abs(q[i].c - unreach.c);
        if (d < bestD) { bestD = d; best = q[i]; }
      }
      carveWideCorridor(g, N, unreach.r, unreach.c, best.r, best.c, 0);
    }
    // Safety cleanup: seal any stubborn isolated pocket
    const vis = Array.from({ length: N }, () => new Uint8Array(N));
    const q = [{ r: center, c: center }];
    vis[center][center] = 1;
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      for (let i = 0; i < 4; i++) {
        const nr = cur.r + d4[i][0], nc = cur.c + d4[i][1];
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && !vis[nr][nc] && g[nr][nc] !== 1) {
          vis[nr][nc] = 1; q.push({ r: nr, c: nc });
        }
      }
    }
    for (let r = 1; r < N - 1; r++) {
      for (let c = 1; c < N - 1; c++) {
        if (g[r][c] !== 1 && !vis[r][c]) g[r][c] = 1;
      }
    }
  }

  function generateLevel37Data(seed) {
    const N = getMapSize(); // 35
    const center = getCenterTile(); // 17
    const tileSize = getTileSize(); // 64
    const s = normalizeSeed(seed);
    const rng = mulberry32(s ^ 0x37A0B5C1);

    const g = Array.from({ length: N }, () => Array(N).fill(1));
    const dryDecks = new Uint8Array(N * N); // 1 = raised dry tiled walkway
    const atriumMask = new Uint8Array(N * N); // 1 = double-height central atrium
    const skylightMap = new Map(); // "r,c" -> { r, c, kind }
    const wallWindows = [];
    const arches = [];
    const pillarMap = new Map(); // "r,c" -> pillar obj
    const handrails = [];
    const drains = [];
    const rooms = [];

    const key = (r, c) => `${r},${c}`;
    const inAtrium = (r, c) => (r >= center - 4 && r <= center + 4 && c >= center - 4 && c <= center + 4);
    const inJailKeepout = (r, c) => (r >= center - 3 && r <= center + 3 && c >= center - 3 && c <= center + 3);
    const addSkylight = (r, c, kind) => {
      if (r <= 0 || r >= N - 1 || c <= 0 || c >= N - 1) return;
      if (g[r][c] === 1) return;
      const k = key(r, c);
      if (!skylightMap.has(k)) skylightMap.set(k, { r, c, kind: kind || 'ceiling' });
    };

    // 1. Central Double-Height Skylight Pool Atrium (13..21)
    carveRect(g, N, center - 4, center - 4, center + 4, center + 4);
    for (let r = center - 4; r <= center + 4; r++) {
      for (let c = center - 4; c <= center + 4; c++) {
        atriumMask[r * N + c] = 1;
      }
    }
    carveCenterJail(g, center);
    rooms.push({ id: 'pool_atrium', type: 'atrium', name: 'GIẾNG TRỜI TRUNG TÂM · POOL ATRIUM', minR: center - 4, maxR: center + 4, minC: center - 4, maxC: center + 4, floor: 0 });
    // Skylight ring in atrium ceiling around the Seeker cage
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const ad = Math.max(Math.abs(dr), Math.abs(dc));
        if (ad === 3 || (ad === 0)) addSkylight(center + dr, center + dc, 'atrium');
      }
    }

    // 2. Define 4 Corner Sectors & randomly assign the 4 iconic Poolrooms archetypes
    const quadrants = [
      { id: 'nw', r0: 2, c0: 2, r1: 11, c1: 11, er: 7, ec: 12 },
      { id: 'ne', r0: 2, c0: 23, r1: 11, c1: 32, er: 7, ec: 22 },
      { id: 'sw', r0: 23, c0: 2, r1: 32, c1: 11, er: 27, ec: 12 },
      { id: 'se', r0: 23, c0: 23, r1: 32, c1: 32, er: 27, ec: 22 }
    ];
    const archetypes = shuffle(rng, ['hypostyle', 'catacombs', 'walkways', 'slanted_cistern']);

    quadrants.forEach((q, idx) => {
      const arch = archetypes[idx];
      const cr = Math.floor((q.r0 + q.r1) * 0.5);
      const cc = Math.floor((q.c0 + q.c1) * 0.5);

      if (arch === 'hypostyle') {
        // Grand Flooded Pillar Hall (Ref Images 1 & 5)
        carveRect(g, N, q.r0, q.c0, q.r1, q.c1);
        rooms.push({ id: `hypostyle_${q.id}`, type: 'pillar_hall', name: 'ĐẠI SẢNH CỘT TRÒN · HYPOSTYLE', minR: q.r0, maxR: q.r1, minC: q.c0, maxC: q.c1, floor: 0 });
        const shiftR = randInt(rng, 0, 1);
        const shiftC = randInt(rng, 0, 1);
        for (let r = q.r0 + 1 + shiftR; r <= q.r1 - 1; r += 3) {
          for (let c = q.c0 + 1 + shiftC; c <= q.c1 - 1; c += 3) {
            pillarMap.set(key(r, c), { r, c, radius: PILLAR_VIS_R });
          }
        }
        // Bright grid of ceiling skylights creating dramatic sunlit columns & deep shadows between
        for (let r = q.r0 + 1; r <= q.r1 - 1; r += 2) {
          for (let c = q.c0 + 1; c <= q.c1 - 1; c += 2) {
            if (!pillarMap.has(key(r, c)) && rng() < 0.72) {
              addSkylight(r, c, 'ceiling');
            }
          }
        }
        // Dark alcove along outer corner for spooky depth contrast
        const drR = (q.r0 < center) ? q.r0 : q.r1 - 2;
        const drC = (q.c0 < center) ? q.c0 : q.c1 - 2;
        for (let r = drR; r <= drR + 2; r++) {
          for (let c = drC; c <= drC + 2; c++) {
            skylightMap.delete(key(r, c));
          }
        }
      } else if (arch === 'catacombs') {
        // Vaulted Arch Catacombs & Dark Hiding Tunnels (Ref Images 6 & 8)
        // Deliberately mostly UNLIT for scary darkness!
        const rings = [0, 3, 6];
        for (let i = 0; i < rings.length; i++) {
          const rLine = Math.min(q.r1 - 1, q.r0 + 1 + rings[i]);
          carveWideCorridor(g, N, rLine, q.c0, rLine, q.c1, 0);
          const cLine = Math.min(q.c1 - 1, q.c0 + 1 + rings[i]);
          carveWideCorridor(g, N, q.r0, cLine, q.r1, cLine, 0);
        }
        // Add a small central vaulted basin
        carveRect(g, N, cr - 1, cc - 1, cr + 1, cc + 1);
        rooms.push({ id: `catacombs_${q.id}`, type: 'arch_catacombs', name: 'HẦM VÒM TỐI · ARCH CATACOMBS', minR: q.r0, maxR: q.r1, minC: q.c0, maxC: q.c1, floor: 0 });
        // Just 2-3 lonely skylights in the entire catacombs so dark tunnels feel terrifying!
        addSkylight(cr, cc, 'ceiling');
        addSkylight(q.r0 + 1, q.c0 + 4, 'ceiling');
      } else if (arch === 'walkways') {
        // Curved Dry-Ledge Channels & Handrail Corridors (Ref Images 3 & 7)
        carveRect(g, N, q.r0, q.c0, q.r1, q.c1);
        // Carve 2 interior tiled divider walls to form winding channels
        const flip = rng() < 0.5;
        if (flip) {
          for (let c = q.c0 + 2; c <= q.c1 - 2; c++) {
            if (Math.abs(c - cc) >= 1) g[cr - 2][c] = 1;
            if (Math.abs(c - cc) >= 2) g[cr + 2][c] = 1;
          }
          g[cr - 2][cc] = 0; g[cr - 2][cc + 1] = 0;
          g[cr + 2][cc - 1] = 0; g[cr + 2][cc] = 0;
        } else {
          for (let r = q.r0 + 2; r <= q.r1 - 2; r++) {
            if (Math.abs(r - cr) >= 1) g[r][cc - 2] = 1;
            if (Math.abs(r - cr) >= 2) g[r][cc + 2] = 1;
          }
          g[cr][cc - 2] = 0; g[cr + 1][cc - 2] = 0;
          g[cr - 1][cc + 2] = 0; g[cr][cc + 2] = 0;
        }
        // Raised dry tiled walkways along serpentine edges (Ref Image 3)
        for (let r = q.r0; r <= q.r1; r++) {
          for (let c = q.c0; c <= q.c1; c++) {
            if (g[r][c] !== 0) continue;
            const onOuterRim = (r === q.r0 || r === q.r1 || c === q.c0 || c === q.c1);
            const curvePat = ((r + c + (flip ? 0 : 1)) % 5 === 0);
            if (onOuterRim && !inAtrium(r, c) && (rng() < 0.72 || curvePat)) {
              dryDecks[r * N + c] = 1;
            }
          }
        }
        // Ensure a bold contiguous dry walkway strip with a clear view of the water channel
        const deckR = (q.r0 < center) ? q.r0 + 1 : q.r1 - 1;
        for (let c = q.c0; c <= q.c1 - 2; c++) {
          if (g[deckR][c] === 0) dryDecks[deckR * N + c] = 1;
        }
        // Add a few slender pillars on the dry deck
        for (let c = q.c0 + 2; c <= q.c1 - 3; c += 4) {
          if (g[deckR][c] === 0 && !pillarMap.has(key(deckR, c))) {
            pillarMap.set(key(deckR, c), { r: deckR, c, radius: PILLAR_VIS_R * 0.90 });
          }
        }
        rooms.push({ id: `walkways_${q.id}`, type: 'dry_walkway', name: 'HÀNH LANG GỜ KHÔ · POOL WALKWAY', minR: q.r0, maxR: q.r1, minC: q.c0, maxC: q.c1, floor: 0 });
        // Warm balanced skylights illuminating the dry walkway edge & water channel
        for (let r = q.r0 + 1; r <= q.r1 - 1; r += 3) {
          for (let c = q.c0 + 1; c <= q.c1 - 1; c += 2) {
            if (g[r][c] === 0 && !pillarMap.has(key(r, c)) && rng() < 0.60) {
              addSkylight(r, c, 'ceiling');
            }
          }
        }
      } else {
        // Slanted Skylight Gallery + Deep Shadow Cistern (Ref Images 2 & 4)
        carveRect(g, N, q.r0, q.c0, q.r1, q.c1);
        // Split half into bright slanted skylight pool and half into dark pillared cistern
        const midR = cr;
        for (let c = q.c0 + 1; c <= q.c1 - 1; c++) {
          if (c !== cc - 2 && c !== cc - 1 && c !== cc + 2) {
            g[midR][c] = 1;
          }
        }
        const brightTop = (q.r0 < center);
        const brightR0 = brightTop ? q.r0 : midR + 1;
        const brightR1 = brightTop ? midR - 1 : q.r1;
        const darkR0 = brightTop ? midR + 1 : q.r0;
        const darkR1 = brightTop ? q.r1 : midR - 1;

        // Slanted skylight windows along outer bright wall (Ref Image 4)
        for (let r = brightR0 + 1; r <= brightR1 - 1; r++) {
          for (let c = q.c0 + 1; c <= q.c1 - 1; c += 2) {
            if (g[r][c] === 0 && (r === brightR0 + 1 || r === brightR1 - 1)) {
              addSkylight(r, c, 'slanted');
            }
          }
        }
        // Dark cistern pillars with ZERO skylights
        for (let r = darkR0 + 1; r <= darkR1 - 1; r += 2) {
          for (let c = q.c0 + 2; c <= q.c1 - 2; c += 3) {
            if (g[r][c] === 0) pillarMap.set(key(r, c), { r, c, radius: PILLAR_VIS_R });
          }
        }
        rooms.push({ id: `slanted_${q.id}`, type: 'slanted_cistern', name: 'PHÒNG GIẾNG XIÊN & HẦM TỐI · CISTERN', minR: q.r0, maxR: q.r1, minC: q.c0, maxC: q.c1, floor: 0 });
      }
    });

    // 3. Organic Pool Channels connecting Atrium <-> All 4 Quadrants + Perimeter Loop
    // Wide N/S/E/W axial channels from the atrium
    carveWideCorridor(g, N, 3, center, center - 4, center, 1);
    carveWideCorridor(g, N, center + 4, center, N - 4, center, 1);
    carveWideCorridor(g, N, center, 3, center, center - 4, 1);
    carveWideCorridor(g, N, center, center + 4, center, N - 4, 1);

    // Connect outer cross channels to adjacent quadrants
    carveWideCorridor(g, N, 7, 11, 7, 23, 0);
    carveWideCorridor(g, N, 27, 11, 27, 23, 0);
    carveWideCorridor(g, N, 11, 7, 23, 7, 0);
    carveWideCorridor(g, N, 11, 27, 23, 27, 0);

    // Extra winding side alleys with random seed offsets for rich maze gameplay
    for (let i = 0; i < 6; i++) {
      const rA = randInt(rng, 2, N - 3);
      const cA = randInt(rng, 2, N - 3);
      const rB = Math.max(2, Math.min(N - 3, rA + randInt(rng, -6, 6)));
      const cB = Math.max(2, Math.min(N - 3, cA + randInt(rng, -6, 6)));
      if (!inJailKeepout(rA, cA) && !inJailKeepout(rB, cB)) {
        carveWideCorridor(g, N, rA, cA, rB, cB, 0);
      }
    }

    // Re-protect central jail pad & outer boundary, guarantee 100% BFS walkability
    carveCenterJail(g, center);
    enforcePoolConnectivity(g, N, center);

    // Ensure dryDecks & pillarMap stay strictly on open 0 tiles outside jail keepout
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (g[r][c] !== 0 || inJailKeepout(r, c)) {
          dryDecks[r * N + c] = 0;
          pillarMap.delete(key(r, c));
        }
      }
    }
    // Remove skylights sitting on walls
    for (const [k, sk] of Array.from(skylightMap.entries())) {
      if (g[sk.r][sk.c] === 1) skylightMap.delete(k);
    }

    // Sprinkle a few dramatic isolated skylights along axial corridors (leave half dark!)
    const axialSpots = [
      [5, center], [8, center], [N - 6, center], [N - 9, center],
      [center, 5], [center, 8], [center, N - 6], [center, N - 9]
    ];
    axialSpots.forEach(([r, c], i) => {
      if (g[r][c] === 0 && !pillarMap.has(key(r, c)) && (i % 2 === 0 || rng() < 0.45)) {
        addSkylight(r, c, 'ceiling');
      }
    });

    // Ensure pillars have wide pass-through clearances around walls (pillar_clear style)
    const pillars = [];
    const propColliders = [];
    for (const p of pillarMap.values()) {
      const r = p.r, c = p.c;
      // Do not block tight 1-tile doorway pinch points
      const wN = g[r - 1][c] === 1, wS = g[r + 1][c] === 1, wW = g[r][c - 1] === 1, wE = g[r][c + 1] === 1;
      if ((wN && wS) || (wW && wE)) continue;
      let wx = (c + 0.5) * TILE_WORLD;
      let wz = (r + 0.5) * TILE_WORLD;
      if (wW && !wE) wx += 0.32;
      else if (wE && !wW) wx -= 0.32;
      if (wN && !wS) wz += 0.32;
      else if (wS && !wN) wz -= 0.32;
      const rad = p.radius || PILLAR_VIS_R;
      const hSize = PILLAR_HIT_SIZE * (rad / PILLAR_VIS_R);
      const half = hSize * 0.5;
      const gx = wx * (tileSize / TILE_WORLD);
      const gy = wz * (tileSize / TILE_WORLD);
      const halfG = half * (tileSize / TILE_WORLD);
      pillars.push({
        id: `p37_${r}_${c}`,
        r, c, wx, wz, radius: rad, hitSize: hSize,
        dry: dryDecks[r * N + c] === 1
      });
      propColliders.push({
        id: `p37_${r}_${c}`,
        kind: 'pool_pillar',
        floor: 0,
        r, c,
        minX: gx - halfG,
        maxX: gx + halfG,
        minY: gy - halfG,
        maxY: gy + halfG,
        blocksLos: true,
        solid: true
      });
    }

    // 4. Detect authentic Poolrooms Barrel-Vault Archways across corridors & atrium exits
    const archUsed = new Set();
    const tryAddArch = (r, c, axis) => {
      if (inJailKeepout(r, c) || atriumMask[r * N + c]) return;
      if (g[r][c] !== 0 || pillarMap.has(key(r, c)) || skylightMap.has(key(r, c))) return;
      if (archUsed.has(key(r, c))) return;
      if (axis === 'x') {
        if (g[r][c - 1] !== 1 || g[r][c + 1] !== 1) return;
        if (g[r - 1][c] === 1 || g[r + 1][c] === 1) return;
      } else {
        if (g[r - 1][c] !== 1 || g[r + 1][c] !== 1) return;
        if (g[r][c - 1] === 1 || g[r][c + 1] === 1) return;
      }
      archUsed.add(key(r, c));
      arches.push({ r, c, axis });
    };

    // Guaranteed iconic archways framing all 4 approaches into the central atrium
    tryAddArch(center - 5, center, 'x');
    tryAddArch(center + 5, center, 'x');
    tryAddArch(center, center - 5, 'z');
    tryAddArch(center, center + 5, 'z');

    for (let r = 2; r < N - 2; r++) {
      for (let c = 2; c < N - 2; c++) {
        if (g[r][c] !== 0) continue;
        // Avoid stacking arches right next to each other
        if (archUsed.has(key(r - 1, c)) || archUsed.has(key(r + 1, c)) || archUsed.has(key(r, c - 1)) || archUsed.has(key(r, c + 1))) continue;
        const canX = (g[r][c - 1] === 1 && g[r][c + 1] === 1 && g[r - 1][c] === 0 && g[r + 1][c] === 0);
        const canZ = (g[r - 1][c] === 1 && g[r + 1][c] === 1 && g[r][c - 1] === 0 && g[r][c + 1] === 0);
        if (canX && rng() < 0.28) tryAddArch(r, c, 'x');
        else if (canZ && rng() < 0.28) tryAddArch(r, c, 'z');
      }
    }

    // 5. Recessed Glowing Square Wall Windows (Ref Image 8) on Atrium upper walls & select bright corridors
    for (let c = center - 3; c <= center + 3; c += 2) {
      if (g[center - 5][c] === 1) wallWindows.push({ r: center - 5, c, dir: 'S', y: 4.5, doubleTier: true });
      if (g[center + 5][c] === 1) wallWindows.push({ r: center + 5, c, dir: 'N', y: 4.5, doubleTier: true });
    }
    for (let r = center - 3; r <= center + 3; r += 2) {
      if (g[r][center - 5] === 1) wallWindows.push({ r, c: center - 5, dir: 'E', y: 4.5, doubleTier: true });
      if (g[r][center + 5] === 1) wallWindows.push({ r, c: center + 5, dir: 'W', y: 4.5, doubleTier: true });
    }
    // Lower glowing square windows along select corridor walls touching skylight tiles
    const dirs4 = [[0, -1, 'S'], [0, 1, 'N'], [-1, 0, 'E'], [1, 0, 'W']];
    for (const sk of skylightMap.values()) {
      if (atriumMask[sk.r * N + sk.c]) continue;
      if (rng() > 0.22) continue;
      for (let i = 0; i < 4; i++) {
        const wr = sk.r + dirs4[i][1];
        const wc = sk.c + dirs4[i][0];
        if (wr > 0 && wr < N - 1 && wc > 0 && wc < N - 1 && g[wr][wc] === 1) {
          wallWindows.push({ r: wr, c: wc, dir: dirs4[i][2], y: 2.15, doubleTier: false });
          break;
        }
      }
    }

    // 6. Stainless-steel Handrails along flooded walls (Ref Image 7) & Waterline Overflow Drains (Ref Images 1,2,7)
    for (let r = 2; r < N - 2; r++) {
      for (let c = 2; c < N - 2; c++) {
        if (g[r][c] !== 0 || dryDecks[r * N + c] || inJailKeepout(r, c)) continue;
        // East/West wall handrail
        if (g[r][c - 1] === 1 && g[r][c + 1] === 0 && rng() < 0.16) {
          handrails.push({ r, c, side: 'W' });
        } else if (g[r][c + 1] === 1 && g[r][c - 1] === 0 && rng() < 0.16) {
          handrails.push({ r, c, side: 'E' });
        } else if (g[r - 1][c] === 1 && g[r + 1][c] === 0 && rng() < 0.14) {
          handrails.push({ r, c, side: 'N' });
        } else if (g[r + 1][c] === 1 && g[r - 1][c] === 0 && rng() < 0.14) {
          handrails.push({ r, c, side: 'S' });
        }
        // Waterline overflow drains (dark recessed rectangular slots right at waterline)
        if (rng() < 0.085) {
          if (g[r - 1][c] === 1) drains.push({ r, c, side: 'N' });
          else if (g[r + 1][c] === 1) drains.push({ r, c, side: 'S' });
          else if (g[r][c - 1] === 1) drains.push({ r, c, side: 'W' });
          else if (g[r][c + 1] === 1) drains.push({ r, c, side: 'E' });
        }
      }
    }

    // 7. Rounded quarter-cylinder wall corners overlooking open water halls (Ref Images 2 & 7)
    const roundedCorners = [];
    for (let r = 1; r < N - 1; r++) {
      for (let c = 1; c < N - 1; c++) {
        if (g[r][c] !== 1 || inJailKeepout(r, c)) continue;
        // Convex corners where two orthogonal neighbors AND their diagonal are all open
        const cornerDefs = [
          { dr: -1, dc: -1, ox: -1, oz: -1 },
          { dr: -1, dc:  1, ox:  1, oz: -1 },
          { dr:  1, dc: -1, ox: -1, oz:  1 },
          { dr:  1, dc:  1, ox:  1, oz:  1 }
        ];
        for (let i = 0; i < 4; i++) {
          const cd = cornerDefs[i];
          if (g[r + cd.dr][c] !== 1 && g[r][c + cd.dc] !== 1 && g[r + cd.dr][c + cd.dc] !== 1) {
            roundedCorners.push({ r, c, ox: cd.ox, oz: cd.oz, atrium: atriumMask[(r + cd.dr) * N + (c + cd.dc)] === 1 });
          }
        }
      }
    }

    const skylights = Array.from(skylightMap.values());
    const layout = {
      N,
      center,
      dryDecks,
      atriumMask,
      skylights,
      wallWindows,
      arches,
      pillars,
      handrails,
      drains,
      roundedCorners
    };

    return {
      mapId: 'level37',
      seed: s,
      grid: g,
      gridUpper: null,
      stairs: [],
      rooms,
      propColliders,
      layout
    };
  }

  // ==========================================================================
  // 2. BAKED 2D GLOBAL ILLUMINATION / IRRADIANCE + CONTACT AO SOLVER (140x140)
  // ==========================================================================

  function bakePoolLightmap(grid, layout) {
    const N = layout.N; // 35
    const S = N * LM_SUB; // 140
    const solid = new Uint8Array(S * S);
    const emit = new Float32Array(S * S);
    const ao = new Float32Array(S * S);

    // Mark solid walls (4x4 subcells per tile)
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (grid[r][c] === 1) {
          for (let sr = 0; sr < LM_SUB; sr++) {
            for (let sc = 0; sc < LM_SUB; sc++) {
              solid[(r * LM_SUB + sr) * S + (c * LM_SUB + sc)] = 1;
            }
          }
        }
      }
    }
    // Mark cylindrical pillars softly into AO & occlusion
    const pillarMask = new Uint8Array(S * S);
    for (let i = 0; i < layout.pillars.length; i++) {
      const p = layout.pillars[i];
      const gx = p.wx; // world meters (0..140)
      const gz = p.wz;
      const r0 = Math.max(0, Math.floor(gz - p.radius - 0.5));
      const r1 = Math.min(S - 1, Math.ceil(gz + p.radius + 0.5));
      const c0 = Math.max(0, Math.floor(gx - p.radius - 0.5));
      const c1 = Math.min(S - 1, Math.ceil(gx + p.radius + 0.5));
      for (let rr = r0; rr <= r1; rr++) {
        for (let cc = c0; cc <= c1; cc++) {
          const dist = Math.hypot((cc + 0.5) - gx, (rr + 0.5) - gz);
          if (dist < p.radius) pillarMask[rr * S + cc] = 1;
        }
      }
    }

    // Seed skylight emitters (real shafts of sun / overcast bright sky)
    for (let i = 0; i < layout.skylights.length; i++) {
      const sk = layout.skylights[i];
      const str = (sk.kind === 'atrium') ? 1.0 : (sk.kind === 'slanted' ? 0.98 : 0.94);
      for (let sr = 0; sr < LM_SUB; sr++) {
        for (let sc = 0; sc < LM_SUB; sc++) {
          const idx = (sk.r * LM_SUB + sr) * S + (sk.c * LM_SUB + sc);
          if (!solid[idx]) emit[idx] = Math.max(emit[idx], str);
        }
      }
    }
    // Seed glowing wall windows
    const dirVec = { N: [-1, 0], S: [1, 0], W: [0, -1], E: [0, 1] };
    for (let i = 0; i < layout.wallWindows.length; i++) {
      const ww = layout.wallWindows[i];
      const dv = dirVec[ww.dir];
      if (!dv) continue;
      const tr = ww.r + dv[0], tc = ww.c + dv[1];
      if (tr < 0 || tr >= N || tc < 0 || tc >= N || grid[tr][tc] === 1) continue;
      const str = ww.doubleTier ? 0.85 : 0.72;
      for (let sr = 0; sr < LM_SUB; sr++) {
        for (let sc = 0; sc < LM_SUB; sc++) {
          const idx = (tr * LM_SUB + sr) * S + (tc * LM_SUB + sc);
          if (!solid[idx]) emit[idx] = Math.max(emit[idx], str);
        }
      }
    }

    // Iterative wall-blocked 2D radiosity propagation
    let cur = new Float32Array(emit);
    let nxt = new Float32Array(S * S);
    const decayOrtho = 0.855;
    const decayDiag = 0.765;
    const iters = 26;

    for (let it = 0; it < iters; it++) {
      for (let r = 1; r < S - 1; r++) {
        const row = r * S;
        for (let c = 1; c < S - 1; c++) {
          const idx = row + c;
          if (solid[idx]) { nxt[idx] = 0; continue; }
          const pilDamp = pillarMask[idx] ? 0.65 : 1.0;
          let v = Math.max(emit[idx], cur[idx]);
          // 4-neighbor propagation
          const n1 = cur[idx - 1];
          const n2 = cur[idx + 1];
          const n3 = cur[idx - S];
          const n4 = cur[idx + S];
          const oMax = Math.max(n1, n2, n3, n4) * decayOrtho * pilDamp;
          if (oMax > v) v = oMax;
          // diagonal only if corner isn't blocked by solid walls
          if (!solid[idx - 1] || !solid[idx - S]) {
            const d = cur[idx - S - 1] * decayDiag * pilDamp; if (d > v) v = d;
          }
          if (!solid[idx + 1] || !solid[idx - S]) {
            const d = cur[idx - S + 1] * decayDiag * pilDamp; if (d > v) v = d;
          }
          if (!solid[idx - 1] || !solid[idx + S]) {
            const d = cur[idx + S - 1] * decayDiag * pilDamp; if (d > v) v = d;
          }
          if (!solid[idx + 1] || !solid[idx + S]) {
            const d = cur[idx + S + 1] * decayDiag * pilDamp; if (d > v) v = d;
          }
          nxt[idx] = v;
        }
      }
      const tmp = cur; cur = nxt; nxt = tmp;
    }

    // Smooth pass on open cells + bleed 1-texel light onto adjacent wall faces so walls receive exact incident irradiance!
    const irr = new Float32Array(cur);
    for (let pass = 0; pass < 2; pass++) {
      const src = (pass === 0) ? cur : irr;
      const dst = new Float32Array(src);
      for (let r = 1; r < S - 1; r++) {
        const row = r * S;
        for (let c = 1; c < S - 1; c++) {
          const idx = row + c;
          if (solid[idx]) {
            // Pull brightest neighboring open subcell so wall surface matches the room facing it
            let sum = 0, cnt = 0;
            if (!solid[idx - 1]) { sum += src[idx - 1]; cnt++; }
            if (!solid[idx + 1]) { sum += src[idx + 1]; cnt++; }
            if (!solid[idx - S]) { sum += src[idx - S]; cnt++; }
            if (!solid[idx + S]) { sum += src[idx + S]; cnt++; }
            dst[idx] = cnt > 0 ? (sum / cnt) : 0;
          } else {
            let sum = src[idx] * 2.0, w = 2.0;
            const nb = [idx - 1, idx + 1, idx - S, idx + S];
            for (let k = 0; k < 4; k++) {
              if (!solid[nb[k]]) { sum += src[nb[k]]; w += 1.0; }
            }
            dst[idx] = Math.max(emit[idx] * 0.85, sum / w);
          }
        }
      }
      irr.set(dst);
    }

    // Compute smooth Contact AO (darkening corners, wall bases & pillar collars)
    for (let r = 1; r < S - 1; r++) {
      const row = r * S;
      for (let c = 1; c < S - 1; c++) {
        const idx = row + c;
        let occ = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nIdx = (r + dr) * S + (c + dc);
            if (solid[nIdx] || pillarMask[nIdx]) occ += (dr === 0 || dc === 0) ? 1.0 : 0.65;
          }
        }
        // Subtle crevice darkening without turning wall faces pitch black
        ao[idx] = Math.max(0.56, 1.0 - (occ / 9.5) * 0.42);
      }
    }

    // Pack RGBA: R = irradiance, G = direct skylight factor, B = AO, A = combined smooth AO (used by wall shader)
    const data = new Uint8Array(S * S * 4);
    let minOpen = 1.0, maxOpen = 0.0, darkCount = 0, brightCount = 0, openCount = 0;
    for (let r = 0; r < S; r++) {
      for (let c = 0; c < S; c++) {
        const idx = r * S + c;
        const p4 = idx * 4;
        const iv = Math.max(0, Math.min(1, irr[idx]));
        const dv = Math.max(0, Math.min(1, emit[idx]));
        const av = Math.max(0, Math.min(1, ao[idx]));
        data[p4 + 0] = Math.round(iv * 255);
        data[p4 + 1] = Math.round(dv * 255);
        data[p4 + 2] = Math.round(av * 255);
        data[p4 + 3] = Math.round(av * 255);
        if (!solid[idx]) {
          openCount++;
          if (iv < minOpen) minOpen = iv;
          if (iv > maxOpen) maxOpen = iv;
          if (iv <= 0.14) darkCount++;
          if (iv >= 0.72) brightCount++;
        }
      }
    }

    let tex = null;
    if (typeof THREE !== 'undefined') {
      tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.flipY = false;
      tex.needsUpdate = true;
    }

    return {
      tex,
      size: S,
      irradiance: irr,
      direct: emit,
      ao,
      solid,
      stats: { minOpen, maxOpen, darkCount, brightCount, openCount }
    };
  }

  // ==========================================================================
  // 3. REAL 2D WAVE EQUATION PDE WITH NEUMANN WALL REFLECTIONS
  //    d2h/dt2 = c^2 * laplacian(h), with dh/dn = 0 at walls, pillars & dry ledges
  // ==========================================================================

  function createPoolWaveSim(grid, layout, isLow) {
    let simN = isLow ? 80 : 160;
    let dx = isLow ? 0.35 : 0.20;
    let span = simN * dx;
    let hPrev = new Float32Array(simN * simN);
    let hCurr = new Float32Array(simN * simN);
    let hNext = new Float32Array(simN * simN);
    let solidMask = new Uint8Array(simN * simN);
    let texData = new Uint8Array(simN * simN * 4);
    let waveTex = null;

    const rebuildTexture = () => {
      if (waveTex) { try { waveTex.dispose(); } catch (e) {} waveTex = null; }
      if (typeof THREE !== 'undefined') {
        waveTex = new THREE.DataTexture(texData, simN, simN, THREE.RGBAFormat, THREE.UnsignedByteType);
        waveTex.magFilter = THREE.LinearFilter;
        waveTex.minFilter = THREE.LinearFilter;
        waveTex.wrapS = THREE.ClampToEdgeWrapping;
        waveTex.wrapT = THREE.ClampToEdgeWrapping;
        waveTex.flipY = false;
        waveTex.needsUpdate = true;
      }
    };
    rebuildTexture();

    const N = layout.N;
    let originCellX = Math.floor((layout.center * TILE_WORLD - span * 0.5) / dx);
    let originCellZ = Math.floor((layout.center * TILE_WORLD - span * 0.5) / dx);
    let stepCount = 0;
    let accumDt = 0;
    let frameSkip = 0;
    let maxAbsH = 0;
    let activeEnergy = 0;
    let reflectedMaskCells = 0;
    const playerStates = new Map();

    const isSolidWorld = (wx, wz) => {
      const c = Math.floor(wx / TILE_WORLD);
      const r = Math.floor(wz / TILE_WORLD);
      if (r < 0 || r >= N || c < 0 || c >= N) return true;
      if (grid[r][c] === 1) return true;
      if (layout.dryDecks[r * N + c] === 1) return true;
      // Exact cylinder reflection around tiled columns!
      for (let i = 0; i < layout.pillars.length; i++) {
        const p = layout.pillars[i];
        const ddx = wx - p.wx, ddz = wz - p.wz;
        if (ddx * ddx + ddz * ddz <= (p.radius + 0.08) * (p.radius + 0.08)) return true;
      }
      return false;
    };

    const rebuildSolidMask = () => {
      let cnt = 0;
      const baseX = originCellX * dx;
      const baseZ = originCellZ * dx;
      for (let iz = 0; iz < simN; iz++) {
        const wz = baseZ + (iz + 0.5) * dx;
        const row = iz * simN;
        for (let ix = 0; ix < simN; ix++) {
          const wx = baseX + (ix + 0.5) * dx;
          const s = isSolidWorld(wx, wz) ? 1 : 0;
          solidMask[row + ix] = s;
          if (s) {
            cnt++;
            hCurr[row + ix] = 0;
            hPrev[row + ix] = 0;
          }
        }
      }
      reflectedMaskCells = cnt;
    };
    rebuildSolidMask();

    const recenter = (focusX, focusZ) => {
      const wantX = Math.floor((focusX - span * 0.5) / dx);
      const wantZ = Math.floor((focusZ - span * 0.5) / dx);
      const shiftX = wantX - originCellX;
      const shiftZ = wantZ - originCellZ;
      if (Math.abs(shiftX) < 5 && Math.abs(shiftZ) < 5) return;

      if (Math.abs(shiftX) >= simN || Math.abs(shiftZ) >= simN) {
        hPrev.fill(0); hCurr.fill(0); hNext.fill(0);
      } else {
        const np = new Float32Array(simN * simN);
        const nc = new Float32Array(simN * simN);
        for (let iz = 0; iz < simN; iz++) {
          const sz = iz + shiftZ;
          if (sz < 0 || sz >= simN) continue;
          const dRow = iz * simN;
          const sRow = sz * simN;
          for (let ix = 0; ix < simN; ix++) {
            const sx = ix + shiftX;
            if (sx < 0 || sx >= simN) continue;
            np[dRow + ix] = hPrev[sRow + sx];
            nc[dRow + ix] = hCurr[sRow + sx];
          }
        }
        hPrev = np;
        hCurr = nc;
      }
      originCellX = wantX;
      originCellZ = wantZ;
      rebuildSolidMask();
    };

    const setQuality = (low) => {
      const targetN = low ? 80 : 160;
      const targetDx = low ? 0.35 : 0.20;
      if (targetN === simN && Math.abs(targetDx - dx) < 0.001) return;
      const centerX = originCellX * dx + span * 0.5;
      const centerZ = originCellZ * dx + span * 0.5;
      simN = targetN;
      dx = targetDx;
      span = simN * dx;
      hPrev = new Float32Array(simN * simN);
      hCurr = new Float32Array(simN * simN);
      hNext = new Float32Array(simN * simN);
      solidMask = new Uint8Array(simN * simN);
      texData = new Uint8Array(simN * simN * 4);
      originCellX = Math.floor((centerX - span * 0.5) / dx);
      originCellZ = Math.floor((centerZ - span * 0.5) / dx);
      rebuildTexture();
      rebuildSolidMask();
      playerStates.clear();
    };

    const injectRipple = (wx, wz, radiusM, strength) => {
      const baseX = originCellX * dx;
      const baseZ = originCellZ * dx;
      const rad = Math.max(0.25, Number(radiusM) || 0.65);
      const str = Math.max(-0.28, Math.min(0.28, Number(strength) || -0.10));
      const fcx = (wx - baseX) / dx - 0.5;
      const fcz = (wz - baseZ) / dx - 0.5;
      const radCells = Math.ceil(rad / dx) + 1;
      const x0 = Math.max(1, Math.floor(fcx - radCells));
      const x1 = Math.min(simN - 2, Math.ceil(fcx + radCells));
      const z0 = Math.max(1, Math.floor(fcz - radCells));
      const z1 = Math.min(simN - 2, Math.ceil(fcz + radCells));
      if (x0 > x1 || z0 > z1) return;
      const sigmaSq2 = 2 * (rad * 0.45) * (rad * 0.45);
      for (let iz = z0; iz <= z1; iz++) {
        const row = iz * simN;
        const cz = baseZ + (iz + 0.5) * dx;
        const dz = cz - wz;
        for (let ix = x0; ix <= x1; ix++) {
          const idx = row + ix;
          if (solidMask[idx]) continue;
          const cx = baseX + (ix + 0.5) * dx;
          const ddx = cx - wx;
          const d2 = ddx * ddx + dz * dz;
          if (d2 > rad * rad * 1.35) continue;
          const gVal = Math.exp(-d2 / sigmaSq2);
          let nv = hCurr[idx] + str * gVal;
          if (nv > 0.32) nv = 0.32;
          else if (nv < -0.32) nv = -0.32;
          hCurr[idx] = nv;
        }
      }
    };

    const sampleHeightAt = (wx, wz) => {
      const fx = (wx - originCellX * dx) / dx - 0.5;
      const fz = (wz - originCellZ * dx) / dx - 0.5;
      const ix = Math.floor(fx), iz = Math.floor(fz);
      if (ix < 0 || iz < 0 || ix >= simN - 1 || iz >= simN - 1) return 0;
      const tx = fx - ix, tz = fz - iz;
      const i00 = iz * simN + ix;
      const h00 = hCurr[i00], h10 = hCurr[i00 + 1], h01 = hCurr[i00 + simN], h11 = hCurr[i00 + simN + 1];
      return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
    };

    const packTexture = () => {
      let mx = 0, eng = 0;
      const S = simN;
      for (let iz = 0; iz < S; iz++) {
        const row = iz * S;
        const zm = iz > 0 ? iz - 1 : 0;
        const zp = iz < S - 1 ? iz + 1 : S - 1;
        for (let ix = 0; ix < S; ix++) {
          const idx = row + ix;
          const p4 = idx * 4;
          if (solidMask[idx]) {
            texData[p4] = 128; texData[p4 + 1] = 128; texData[p4 + 2] = 128; texData[p4 + 3] = 0;
            continue;
          }
          const hC = hCurr[idx];
          const ah = Math.abs(hC);
          if (ah > mx) mx = ah;
          eng += hC * hC;

          const xm = ix > 0 ? ix - 1 : 0;
          const xp = ix < S - 1 ? ix + 1 : S - 1;
          const hL = solidMask[row + xm] ? hC : hCurr[row + xm];
          const hR = solidMask[row + xp] ? hC : hCurr[row + xp];
          const hU = solidMask[zm * S + ix] ? hC : hCurr[zm * S + ix];
          const hD = solidMask[zp * S + ix] ? hC : hCurr[zp * S + ix];
          const gx = (hR - hL) / (2 * dx);
          const gz = (hD - hU) / (2 * dx);

          const nearSolid = (solidMask[row + xm] || solidMask[row + xp] || solidMask[zm * S + ix] || solidMask[zp * S + ix]);
          const foam = Math.min(1, ah * 4.2 + (nearSolid ? (0.14 + ah * 3.5) : 0));

          texData[p4 + 0] = Math.max(0, Math.min(255, Math.round(128 + hC * 360)));
          texData[p4 + 1] = Math.max(0, Math.min(255, Math.round(128 + gx * 195)));
          texData[p4 + 2] = Math.max(0, Math.min(255, Math.round(128 + gz * 195)));
          texData[p4 + 3] = Math.max(0, Math.min(255, Math.round(foam * 255)));
        }
      }
      maxAbsH = mx;
      activeEnergy = eng;
      if (waveTex) waveTex.needsUpdate = true;
    };

    const runSubstep = () => {
      const S = simN;
      // Courant-stable c2 (<= 0.25 for 2D explicit 5-point stencil!)
      const c2 = 0.215;
      const damp = 0.988;
      // Slight subtle edge absorption only at outer sim window border to prevent box echo
      for (let iz = 1; iz < S - 1; iz++) {
        const row = iz * S;
        const eZ = Math.min(iz, S - 1 - iz);
        for (let ix = 1; ix < S - 1; ix++) {
          const idx = row + ix;
          if (solidMask[idx]) { hNext[idx] = 0; continue; }
          const hC = hCurr[idx];
          const hP = hPrev[idx];
          // NEUMANN REFLECTIVE BOUNDARY (dh/dn = 0): solid wall/pillar/ledge mirrors hC!
          const hL = solidMask[idx - 1] ? hC : hCurr[idx - 1];
          const hR = solidMask[idx + 1] ? hC : hCurr[idx + 1];
          const hU = solidMask[idx - S] ? hC : hCurr[idx - S];
          const hD = solidMask[idx + S] ? hC : hCurr[idx + S];
          const edgeDist = Math.min(eZ, ix, S - 1 - ix);
          const localDamp = (edgeDist < 5) ? (0.86 + edgeDist * 0.025) : damp;
          let v = (2.0 * hC - hP + c2 * (hL + hR + hU + hD - 4.0 * hC)) * localDamp;
          if (!Number.isFinite(v)) v = 0;
          else if (v > 0.34) v = 0.34;
          else if (v < -0.34) v = -0.34;
          hNext[idx] = v;
        }
      }
      const tmp = hPrev; hPrev = hCurr; hCurr = hNext; hNext = tmp;
      stepCount++;
    };

    const step = (dt, t, focusX, focusZ, actors) => {
      recenter(focusX, focusZ);
      const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
      if (Array.isArray(actors)) {
        const seen = new Set();
        for (let i = 0; i < actors.length; i++) {
          const a = actors[i];
          if (!a || !a.id) continue;
          seen.add(a.id);
          const c = Math.floor(a.wx / TILE_WORLD);
          const r = Math.floor(a.wz / TILE_WORLD);
          const inWater = (r >= 0 && r < N && c >= 0 && c < N && grid[r][c] !== 1 && layout.dryDecks[r * N + c] === 0);
          const prev = playerStates.get(a.id);
          if (!prev) {
            playerStates.set(a.id, { wx: a.wx, wz: a.wz, inWater, phase: 0 });
            if (inWater) injectRipple(a.wx, a.wz, 0.70, -0.06);
            continue;
          }
          const ddx = a.wx - prev.wx;
          const ddz = a.wz - prev.wz;
          const dist = Math.hypot(ddx, ddz);
          const spd = dist / safeDt;

          if (inWater && !prev.inWater) {
            // Splash ring when stepping off dry deck into water!
            injectRipple(a.wx, a.wz, 0.90, -0.18);
          } else if (inWater && spd > 0.20 && dist < 3.5) {
            // Moving wade wake: bow wave crest in front, trough behind
            const nx = ddx / Math.max(0.001, dist);
            const nz = ddz / Math.max(0.001, dist);
            const power = Math.min(1.0, spd / 4.8);
            prev.phase += safeDt * (4.0 + power * 6.5);
            const sideBob = Math.sin(prev.phase) * 0.16;
            const px = -nz * sideBob;
            const pz = nx * sideBob;
            injectRipple(a.wx + nx * 0.36 + px, a.wz + nz * 0.36 + pz, 0.56, 0.048 * power);
            injectRipple(a.wx - nx * 0.22 - px, a.wz - nz * 0.22 - pz, 0.58, -0.055 * power);
          } else if (inWater && Math.sin(t * 2.1 + (a.id.charCodeAt(0) || 0)) > 0.94) {
            // Gentle idle breathing ripple in pool water
            injectRipple(a.wx, a.wz, 0.45, -0.008);
          }
          prev.wx = a.wx;
          prev.wz = a.wz;
          prev.inWater = inWater;
        }
        for (const k of Array.from(playerStates.keys())) {
          if (!seen.has(k)) playerStates.delete(k);
        }
      }

      // Throttle PDE updates to ~30Hz in Smooth Mode (still physically interactive & reflects off walls!)
      if (isLow && (++frameSkip & 1)) return;

      // Fixed 60Hz PDE substeps (max 2 per frame for crisp smooth performance)
      accumDt += safeDt;
      const subDt = 1 / 60;
      let ran = 0;
      while (accumDt >= subDt && ran < 2) {
        runSubstep();
        accumDt -= subDt;
        ran++;
      }
      if (ran === 0) { runSubstep(); accumDt = 0; }
      packTexture();
    };

    const forceStepOnce = () => { runSubstep(); packTexture(); };

    const getDebugStats = () => ({
      gridSize: simN,
      dx,
      span,
      originX: Number((originCellX * dx).toFixed(3)),
      originZ: Number((originCellZ * dx).toFixed(3)),
      maxAbsH: Number(maxAbsH.toFixed(5)),
      activeEnergy: Number(activeEnergy.toFixed(5)),
      stepCount,
      reflectedMaskCells
    });

    const dispose = () => {
      if (waveTex) { try { waveTex.dispose(); } catch (e) {} waveTex = null; }
      playerStates.clear();
    };

    return {
      getTexture: () => waveTex,
      getOriginX: () => originCellX * dx,
      getOriginZ: () => originCellZ * dx,
      getSpan: () => span,
      getGridSize: () => simN,
      step,
      forceStepOnce,
      injectRipple,
      sampleHeightAt,
      setQuality,
      getDebugStats,
      dispose
    };
  }

  // ==========================================================================
  // 4. PROCEDURAL PHOTOREALISTIC CERAMIC TILE PBR TEXTURES
  // ==========================================================================

  function createPoolCeramicTileTextures(trackTex) {
    const size = 512;
    const cells = 8; // 8x8 mosaic tiles per repeat (4m repeat = 0.5m crisp architectural squares -> tiled 2x = 0.25m!)
    const step = size / cells;

    const colCvs = document.createElement('canvas'); colCvs.width = size; colCvs.height = size;
    const cctx = colCvs.getContext('2d');
    const bmpCvs = document.createElement('canvas'); bmpCvs.width = size; bmpCvs.height = size;
    const bctx = bmpCvs.getContext('2d');
    const rghCvs = document.createElement('canvas'); rghCvs.width = size; rghCvs.height = size;
    const rctx = rghCvs.getContext('2d');

    // Deep slate-teal ceramic grout base (refined subtle architectural grout)
    cctx.fillStyle = '#5c6e6b';
    cctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#dcdcdc'; // matte grout
    rctx.fillRect(0, 0, size, size);

    const rng = mulberry32(373737);
    const grout = 2.2;

    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const x = c * step + grout * 0.5;
        const y = r * step + grout * 0.5;
        const w = step - grout;
        const h = step - grout;

        // Subtle organic ivory/warm-cream ceramic tile tint variation (matching Ref Images 1-3!)
        const v = (rng() - 0.5) * 12;
        const cool = (rng() - 0.5) * 6;
        const rr = Math.round(Math.max(204, Math.min(246, 234 + v)));
        const gg = Math.round(Math.max(206, Math.min(246, 233 + v + cool * 0.2)));
        const bb = Math.round(Math.max(192, Math.min(238, 220 + v + cool * 0.35)));

        const grad = cctx.createLinearGradient(x, y, x + w, y + h);
        grad.addColorStop(0, `rgb(${rr + 4},${gg + 4},${bb + 3})`);
        grad.addColorStop(0.55, `rgb(${rr},${gg},${bb})`);
        grad.addColorStop(1, `rgb(${rr - 6},${gg - 5},${bb - 5})`);
        cctx.fillStyle = grad;
        cctx.fillRect(x, y, w, h);

        // Micro glaze bevel highlight
        cctx.strokeStyle = 'rgba(255,255,255,0.22)';
        cctx.lineWidth = 1.2;
        cctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

        // Bump: raised smooth ceramic face with slight beveled edges
        bctx.fillStyle = '#d4d4d4';
        bctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
        bctx.strokeStyle = '#929292';
        bctx.lineWidth = 2.0;
        bctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

        // Roughness: semi-glossy glazed ceramic (slightly varied per tile, not mirror blinding!)
        const rgv = Math.round(52 + rng() * 32); // 0.20..0.33 glossy wet-ceramic feel
        rctx.fillStyle = `rgb(${rgv},${rgv},${rgv})`;
        rctx.fillRect(x, y, w, h);
      }
    }

    // Subtle limestone speckles for real-world texture depth
    for (let i = 0; i < 650; i++) {
      const sx = rng() * size, sy = rng() * size;
      cctx.fillStyle = rng() < 0.5 ? 'rgba(90,115,112,0.06)' : 'rgba(255,255,248,0.08)';
      cctx.fillRect(sx, sy, 2, 2);
    }

    const mkTex = (cvs, isSRGB) => {
      const t = new THREE.CanvasTexture(cvs);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      if (isSRGB && typeof THREE.sRGBEncoding !== 'undefined') {
        t.encoding = THREE.LinearEncoding;
      }
      trackTex(t);
      return t;
    };

    const map = mkTex(colCvs, false);
    const bumpMap = mkTex(bmpCvs, false);
    const roughnessMap = mkTex(rghCvs, false);
    return { map, bumpMap, roughnessMap };
  }

  // Clone-safe tiled UV wrapper for varied repeats (e.g. pillars, ceilings, slabs)
  function cloneTexRepeat(baseTex, rx, ry, trackTex) {
    const t = baseTex.clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    trackTex(t);
    return t;
  }

  // ==========================================================================
  // 5. CUSTOM GLSL POOLROOMS TILE GI + CAUSTICS + WETNESS INJECTION (r128)
  // ==========================================================================

  function applyPoolTileShader(mat, sharedUniforms, cacheTag) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPoolLightMap = sharedUniforms.uPoolLightMap;
      shader.uniforms.uPoolTime = sharedUniforms.uPoolTime;
      shader.uniforms.uPoolWorldSize = sharedUniforms.uPoolWorldSize;
      shader.uniforms.uPoolWaterY = sharedUniforms.uPoolWaterY;
      shader.uniforms.uPoolBlackout = sharedUniforms.uPoolBlackout;
      shader.uniforms.uPoolCaustics = sharedUniforms.uPoolCaustics;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPoolWorldPos;
           varying vec3 vPoolWorldNorm;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 poolWp = vec4(transformed, 1.0);
           vec3 poolWn = objectNormal;
           #ifdef USE_INSTANCING
             poolWp = instanceMatrix * poolWp;
             poolWn = mat3(instanceMatrix) * poolWn;
           #endif
           poolWp = modelMatrix * poolWp;
           vPoolWorldPos = poolWp.xyz;
           vPoolWorldNorm = normalize(mat3(modelMatrix) * poolWn);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uPoolLightMap;
           uniform float uPoolTime;
           uniform float uPoolWorldSize;
           uniform float uPoolWaterY;
           uniform float uPoolBlackout;
           uniform float uPoolCaustics;
           varying vec3 vPoolWorldPos;
           varying vec3 vPoolWorldNorm;

           float poolCausticWave(vec2 p, float t) {
             float a = sin(p.x * 1.45 + t * 1.15) * cos(p.y * 1.35 - t * 0.92);
             float b = sin((p.x * 0.85 - p.y * 1.25) * 1.95 + t * 1.45);
             float c = cos((p.x + p.y) * 1.60 - t * 1.05);
             float v = (a + b * 0.72 + c * 0.55) / 2.27;
             return pow(max(0.0, 1.0 - abs(v)), 4.6);
           }`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
           vec2 pLmUv = clamp(vPoolWorldPos.xz / uPoolWorldSize, 0.002, 0.998);
           vec4 pGi = texture2D(uPoolLightMap, pLmUv);
           // Unlit chambers drop deeply dark (0.05), sunlit rooms stay crisp for directional sun shadows!
           float giScale = mix(0.05, 1.18, pGi.r) * mix(0.62, 1.0, pGi.a);
           // Keep dynamic PointLights (flashlight, Seeker red/blue glow) unaffected!
           reflectedLight.indirectDiffuse *= giScale * uPoolBlackout;
           reflectedLight.indirectSpecular *= giScale * uPoolBlackout;
           // Slightly darken deep ceiling edges & brighten overhead skylight reveals
           float yTint = smoothstep(0.0, 4.4, vPoolWorldPos.y);
           reflectedLight.indirectDiffuse *= mix(0.88, 1.04, yTint);
           // Underwater turquoise depth absorption + wet meniscus waterline band
           float wetBand = smoothstep(uPoolWaterY + 0.28, uPoolWaterY, vPoolWorldPos.y);
           reflectedLight.indirectDiffuse *= mix(1.0, 0.68, wetBand * 0.55);
           reflectedLight.directDiffuse *= mix(1.0, 0.72, wetBand * 0.45);
           if (vPoolWorldPos.y < uPoolWaterY) {
             float subD = clamp((uPoolWaterY - vPoolWorldPos.y) * 1.6, 0.0, 1.0);
             vec3 underCol = mix(vec3(0.42, 0.88, 0.82), vec3(0.08, 0.42, 0.40), subD);
             reflectedLight.indirectDiffuse *= underCol;
             reflectedLight.directDiffuse *= underCol;
           }
           // Dancing upward-reflected water caustics onto sunlit walls, columns & ceilings!
           if (uPoolCaustics > 0.5 && pGi.r > 0.22 && vPoolWorldPos.y > uPoolWaterY - 0.15) {
             float hFade = smoothstep(4.4, 0.55, abs(vPoolWorldPos.y - uPoolWaterY));
             float cAmt = (poolCausticWave(vPoolWorldPos.xz * 0.85 + vec2(vPoolWorldPos.y * 0.45), uPoolTime)
                         + poolCausticWave(vPoolWorldPos.xy * 0.75 + vPoolWorldPos.zy * 0.75, uPoolTime * 0.82) * 0.75) * 0.55;
             vec3 causCol = vec3(0.66, 0.96, 0.90) * cAmt * hFade * pGi.r * uPoolBlackout * 0.34;
             reflectedLight.indirectDiffuse += causCol;
           }`
        );
    };
    mat.customProgramCacheKey = () => cacheTag || 'poolrooms_tile_v30';
  }

  // ==========================================================================
  // 6. CUSTOM GLSL PHOTOREALISTIC INTERACTIVE WATER SHADER
  // ==========================================================================

  function createPoolWaterMaterial(sharedUniforms, waveUniforms) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uWaveTex: waveUniforms.uWaveTex,
        uWaveOrigin: waveUniforms.uWaveOrigin,
        uWaveSpan: waveUniforms.uWaveSpan,
        uPoolLightMap: sharedUniforms.uPoolLightMap,
        uPoolWorldSize: sharedUniforms.uPoolWorldSize,
        uPoolWaterY: sharedUniforms.uPoolWaterY,
        uPoolTime: sharedUniforms.uPoolTime,
        uPoolBlackout: sharedUniforms.uPoolBlackout,
        uReflTex: waveUniforms.uReflTex,
        uReflMatrix: waveUniforms.uReflMatrix,
        uUsePlanarReflection: waveUniforms.uUsePlanarReflection,
        uLowWater: waveUniforms.uLowWater,
        uFogColor: waveUniforms.uFogColor,
        uFogDensity: waveUniforms.uFogDensity,
        uSunDir: waveUniforms.uSunDir,
        uSeekerPos0: waveUniforms.uSeekerPos0,
        uSeekerCol0: waveUniforms.uSeekerCol0,
        uSeekerPos1: waveUniforms.uSeekerPos1,
        uSeekerCol1: waveUniforms.uSeekerCol1
      },
      vertexShader: `
        uniform sampler2D uWaveTex;
        uniform vec2 uWaveOrigin;
        uniform float uWaveSpan;
        uniform float uPoolTime;
        uniform float uPoolWaterY;
        uniform mat4 uReflMatrix;
        varying vec3 vWorldPos;
        varying vec4 vReflPos;
        varying float vFogDepth;
        varying vec2 vWaveUv;
        varying float vWaveFade;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec2 wuv = (wp.xz - uWaveOrigin) / uWaveSpan;
          float inside = step(0.0, wuv.x) * step(wuv.x, 1.0) * step(0.0, wuv.y) * step(wuv.y, 1.0);
          float edge = min(min(wuv.x, 1.0 - wuv.x), min(wuv.y, 1.0 - wuv.y));
          float fade = smoothstep(0.0, 0.08, edge) * inside;
          vWaveUv = clamp(wuv, 0.002, 0.998);
          vWaveFade = fade;

          float pdeH = (texture2D(uWaveTex, vWaveUv).r - 0.50196) * 0.50 * fade;
          float swell = (sin(wp.x * 0.72 + uPoolTime * 0.95) * cos(wp.z * 0.65 - uPoolTime * 0.78)) * 0.008;
          wp.y += pdeH + swell;

          vWorldPos = wp.xyz;
          vReflPos = uReflMatrix * vec4(wp.x, uPoolWaterY, wp.z, 1.0);
          vec4 mv = viewMatrix * wp;
          vFogDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uWaveTex;
        uniform vec2 uWaveOrigin;
        uniform float uWaveSpan;
        uniform sampler2D uPoolLightMap;
        uniform float uPoolWorldSize;
        uniform float uPoolWaterY;
        uniform float uPoolTime;
        uniform float uPoolBlackout;
        uniform sampler2D uReflTex;
        uniform float uUsePlanarReflection;
        uniform float uLowWater;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSunDir;
        uniform vec3 uSeekerPos0;
        uniform vec3 uSeekerCol0;
        uniform vec3 uSeekerPos1;
        uniform vec3 uSeekerCol1;

        varying vec3 vWorldPos;
        varying vec4 vReflPos;
        varying float vFogDepth;
        varying vec2 vWaveUv;
        varying float vWaveFade;

        float capWave(vec2 p, float t) {
          float h = 0.0;
          h += sin(p.x * 2.1 + t * 1.45) * cos(p.y * 1.9 - t * 1.15) * 0.45;
          h += sin((p.x * 1.5 - p.y * 2.3) * 1.7 + t * 2.1) * 0.30;
          h += cos((p.x + p.y) * 4.4 - t * 2.65) * 0.16;
          return h;
        }

        float waterCaustic(vec2 p, float t) {
          float a = sin(p.x * 1.7 + t * 1.18) * cos(p.y * 1.5 - t * 0.94);
          float b = sin((p.x * 0.9 - p.y * 1.4) * 2.1 + t * 1.52);
          float c = cos((p.x + p.y) * 1.8 - t * 1.10);
          float v = (a + b * 0.72 + c * 0.56) / 2.28;
          return pow(max(0.0, 1.0 - abs(v)), 4.2);
        }

        vec3 sampleFloorMosaic(vec2 xz) {
          // Crisp delicate mosaic grid matching real Poolrooms wall tiles (4 tiles/m, thin teal grout!)
          vec2 uv = xz * 4.0;
          vec2 f = fract(uv);
          vec2 cid = floor(uv);
          float grout = 0.036;
          float gMask = smoothstep(grout - 0.012, grout + 0.012, f.x)
                      * smoothstep(grout - 0.012, grout + 0.012, 1.0 - f.x)
                      * smoothstep(grout - 0.012, grout + 0.012, f.y)
                      * smoothstep(grout - 0.012, grout + 0.012, 1.0 - f.y);
          float tint = fract(sin(dot(cid, vec2(127.1, 311.7))) * 43758.5453);
          vec3 tileCol = mix(vec3(0.76, 0.88, 0.82), vec3(0.90, 0.94, 0.88), tint);
          vec3 groutCol = vec3(0.11, 0.27, 0.25);
          return mix(groutCol, tileCol, gMask);
        }

        void main() {
          vec4 wDat = texture2D(uWaveTex, vWaveUv);
          float pdeGx = (wDat.g - 0.50196) * 2.35 * vWaveFade;
          float pdeGz = (wDat.b - 0.50196) * 2.35 * vWaveFade;
          float foam = wDat.a * vWaveFade;

          // Multi-octave fine capillary ripples for hyper-real glistening texture
          float e = 0.08;
          float c0 = capWave(vWorldPos.xz, uPoolTime);
          float cx = capWave(vWorldPos.xz + vec2(e, 0.0), uPoolTime);
          float cz = capWave(vWorldPos.xz + vec2(0.0, e), uPoolTime);
          float capAmp = 0.034;
          vec3 N = normalize(vec3(-(pdeGx + (cx - c0) / e * capAmp), 1.0, -(pdeGz + (cz - c0) / e * capAmp)));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float NdotV = max(0.001, dot(N, V));

          // Incident baked GI & direct skylight contrast at water pixel
          vec2 lmUv = clamp(vWorldPos.xz / uPoolWorldSize, 0.002, 0.998);
          vec4 gi = texture2D(uPoolLightMap, lmUv);
          float lightLvl = (mix(0.045, 1.05, gi.r) + gi.g * 0.55) * mix(0.62, 1.0, gi.a) * uPoolBlackout;

          // Ultra-fast fragment shader path for Smooth Mode (zero capWave trig, zero caustics, zero pow() specular!)
          if (uLowWater > 0.5) {
            vec3 lowN = normalize(vec3(-pdeGx, 1.0, -pdeGz));
            vec3 lowRefr = refract(-V, lowN, 1.0 / 1.333);
            float ltHit = clamp((0.0 - vWorldPos.y) / min(-0.12, lowRefr.y), 0.1, 6.0);
            vec2 lFloorXZ = vWorldPos.xz + lowRefr.xz * ltHit;
            vec3 lTile = sampleFloorMosaic(lFloorXZ);
            vec3 lAbsorb = exp(-vec3(0.95, 0.19, 0.25) * ltHit * 1.4);
            vec3 lCol = lTile * vec3(0.86, 0.98, 0.92) * (lightLvl * 1.15) * lAbsorb
                      + vec3(0.02, 0.30, 0.26) * (0.12 + lightLvl * 0.92) * (1.0 - lAbsorb);
            float lFres = clamp(0.10 + (1.0 - NdotV) * 0.48, 0.10, 0.62);
            vec3 lSky = mix(vec3(0.46, 0.60, 0.58), vec3(0.90, 0.96, 0.92), clamp(gi.r * 1.2, 0.0, 1.0)) * lightLvl;
            lCol = mix(lCol, lSky, lFres);
            if (uSeekerPos0.y > -50.0) {
              vec3 lv0 = uSeekerPos0 - vWorldPos;
              lCol += uSeekerCol0 * (0.35 / (1.0 + dot(lv0, lv0) * 0.055));
            }
            if (uSeekerPos1.y > -50.0) {
              vec3 lv1 = uSeekerPos1 - vWorldPos;
              lCol += uSeekerCol1 * (0.35 / (1.0 + dot(lv1, lv1) * 0.055));
            }
            float lFog = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            lCol = mix(lCol, uFogColor, clamp(lFog, 0.0, 1.0));
            gl_FragColor = vec4(lCol, 1.0);
            return;
          }

          // 1. SNELL'S LAW REFRACTED UNDERWATER FLOOR + DUAL CAUSTICS + BEER-LAMBERT ABSORPTION
          vec3 refrDir = refract(-V, N, 1.0 / 1.333);
          float tHit = (0.0 - vWorldPos.y) / min(-0.09, refrDir.y);
          tHit = clamp(tHit, 0.1, 7.5);
          vec2 floorXZ = vWorldPos.xz + refrDir.xz * tHit;
          vec3 floorTile = sampleFloorMosaic(floorXZ);

          float c1 = waterCaustic(floorXZ * 1.15, uPoolTime);
          float c2 = waterCaustic(floorXZ * 0.80 + vec2(1.7, -2.3), uPoolTime * 0.85);
          float caustic = (c1 + c2 * 0.72) * gi.r * uPoolBlackout;

          vec3 underwaterLight = vec3(0.86, 0.98, 0.92) * (lightLvl * 1.06 + caustic * 0.88);
          vec3 floorColor = floorTile * underwaterLight;

          // Richer Beer-Lambert emerald-turquoise water absorption (deeper path = authentic Poolrooms teal!)
          vec3 absorb = exp(-vec3(0.95, 0.19, 0.25) * tHit * 1.45);
          vec3 deepScatter = vec3(0.02, 0.30, 0.26) * (0.12 + lightLvl * 0.95);
          vec3 refracted = floorColor * absorb + deepScatter * (1.0 - absorb);

          // 2. PLANAR WATER REFLECTION (512x512 mirrored camera) or analytical fallback (Smooth Mode)
          vec3 reflected;
          if (uUsePlanarReflection > 0.5 && vReflPos.w > 0.001) {
            vec2 rUv = (vReflPos.xy / vReflPos.w) * 0.5 + 0.5;
            rUv += N.xz * 0.052;
            rUv = clamp(rUv, 0.003, 0.997);
            reflected = texture2D(uReflTex, rUv).rgb;
            reflected *= mix(vec3(0.82, 0.95, 0.92), vec3(1.0), NdotV * 0.25);
          } else {
            vec3 R = reflect(-V, N);
            float skyPatch = smoothstep(0.55, 0.96, gi.r) * max(0.0, R.y);
            vec3 wallRefl = vec3(0.54, 0.65, 0.61) * lightLvl;
            vec3 skyRefl = vec3(0.98, 1.00, 0.95) * (skyPatch * 1.15);
            reflected = mix(wallRefl, skyRefl, clamp(R.y * 1.25, 0.0, 1.0));
          }

          // 3. SCHLICK FRESNEL BLEND (enhanced glossy Poolrooms reflection across surface!)
          float fresnel = 0.065 + 0.935 * pow(1.0 - NdotV, 3.8);
          fresnel = clamp(fresnel * 1.05, 0.08, 0.90);
          vec3 col = mix(refracted, reflected, fresnel);

          // 4. CRISP SUN SPECULAR GLINT (only under sunlit skylight openings!)
          vec3 H = normalize(uSunDir + V);
          float sunSpec = pow(max(0.0, dot(N, H)), 160.0) * smoothstep(0.32, 0.88, gi.r) * uPoolBlackout;
          col += vec3(1.0, 0.96, 0.86) * sunSpec * 1.45;

          // 5. DYNAMIC SEEKER RED/BLUE GLOW SHIMMER ON WAVES (0 PointLights added!)
          if (uSeekerPos0.y > -50.0) {
            vec3 lv = uSeekerPos0 - vWorldPos;
            float d2 = dot(lv, lv);
            float att = 1.0 / (1.0 + d2 * 0.045);
            vec3 lh = normalize(normalize(lv) + V);
            float sp = pow(max(0.0, dot(N, lh)), 44.0) * 1.5 + 0.20;
            col += uSeekerCol0 * att * sp;
          }
          if (uSeekerPos1.y > -50.0) {
            vec3 lv = uSeekerPos1 - vWorldPos;
            float d2 = dot(lv, lv);
            float att = 1.0 / (1.0 + d2 * 0.045);
            vec3 lh = normalize(normalize(lv) + V);
            float sp = pow(max(0.0, dot(N, lh)), 44.0) * 1.5 + 0.20;
            col += uSeekerCol1 * att * sp;
          }

          // 6. ULTRA-SUBTLE BRIGHT PEAK GLINT ONLY (zero grey crest line artifacts!)
          float foamVis = smoothstep(0.68, 1.0, foam) * (0.25 + lightLvl * 0.45);
          col = mix(col, vec3(0.95, 1.00, 0.98) * max(0.22, lightLvl), foamVis * 0.12);

          // 7. MATCH THREE.JS FogExp2 EXACTLY
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      transparent: false,
      side: THREE.FrontSide
    });
  }

  // Build crisp semicircular barrel-vault archway spandrel using a SINGLE simple closed U-shape (ZERO holes -> never collapses in Earcut!)
  function createArchSpandrelGeo(trackGeo) {
    const hw = TILE_WORLD * 0.5;
    const archR = hw - 0.14;
    const springY = WATER_Y + 1.05; // authentic Poolrooms arch springing above water!
    const sh = new THREE.Shape();
    sh.moveTo(-hw, 0);
    sh.lineTo(-hw, CEIL_H);
    sh.lineTo(hw, CEIL_H);
    sh.lineTo(hw, 0);
    sh.lineTo(archR, 0);
    sh.lineTo(archR, springY);
    sh.absarc(0, springY, archR, 0, Math.PI, false);
    sh.lineTo(-archR, 0);
    sh.closePath();

    const geo = new THREE.ExtrudeGeometry(sh, { depth: ARCH_WALL_PAD, bevelEnabled: false, curveSegments: 24 });
    geo.translate(0, 0, -ARCH_WALL_PAD * 0.5);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.5, pos.getY(i) * 0.5);
    }
    uv.needsUpdate = true;
    return trackGeo(geo);
  }

  // Exact indexed semicircular barrel-vault underside aligned 100% flush with createArchSpandrelGeo
  function createArchVaultSoffitGeo(trackGeo) {
    const hw = TILE_WORLD * 0.5;
    const archR = hw - 0.14;
    const depth = TILE_WORLD - ARCH_WALL_PAD * 1.4;
    const segs = 24;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const theta = f * Math.PI;
      const cx = Math.cos(theta);
      const sy = Math.sin(theta);
      const x = archR * cx;
      const y = archR * sy;
      positions.push(x, y, -depth * 0.5);
      normals.push(-cx, -sy, 0);
      uvs.push(f * 3.0, 0);
      positions.push(x, y, depth * 0.5);
      normals.push(-cx, -sy, 0);
      uvs.push(f * 3.0, depth * 0.5);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return trackGeo(geo);
  }

  // ==========================================================================
  // 7. MAIN 3D POOLROOMS BUILDER
  // ==========================================================================

  function buildLevel373D(scene, grid, seed, opts) {
    const s = normalizeSeed(seed);
    const isLowStart = !!(opts && opts.lowGraphics);
    let isLow = isLowStart;

    const data = generateLevel37Data(s);
    // Ensure we use the passed grid if caller synchronized it
    const activeGrid = (Array.isArray(grid) && grid.length === data.layout.N) ? grid : data.grid;
    const layout = data.layout;
    const N = layout.N;
    const center = layout.center;
    const worldSize = N * TILE_WORLD; // 140m

    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    const trackGeo = (g) => { if (g) geometries.add(g); return g; };
    const trackMat = (m) => { if (m) materials.add(m); return m; };
    const trackTex = (t) => { if (t) textures.add(t); return t; };

    const group = new THREE.Group();
    group.name = 'BRMap_level37';
    scene.add(group);

    // 1. Bake 2D GI + AO lightmap
    const lm = bakePoolLightmap(activeGrid, layout);
    if (lm.tex) trackTex(lm.tex);

    // 2. Initialize real 2D Wave PDE simulation
    const waveSim = createPoolWaveSim(activeGrid, layout, isLow);

    // Shared uniforms for Poolrooms tiled GI/caustic shaders & water shader
    const sharedUniforms = {
      uPoolLightMap: { value: lm.tex },
      uPoolTime: { value: 0 },
      uPoolWorldSize: { value: worldSize },
      uPoolWaterY: { value: WATER_Y },
      uPoolBlackout: { value: 1.0 },
      uPoolCaustics: { value: isLow ? 0.0 : 1.0 }
    };

    const reflRT = new THREE.WebGLRenderTarget(REFL_RT_SIZE, REFL_RT_SIZE, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat
    });
    const reflCam = new THREE.PerspectiveCamera(75, 1, 0.1, 145);
    const reflClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y + 0.02);
    const biasMatrix = new THREE.Matrix4().set(
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    );
    const reflMatrix = new THREE.Matrix4();

    const waveUniforms = {
      uWaveTex: { value: waveSim.getTexture() },
      uWaveOrigin: { value: new THREE.Vector2(waveSim.getOriginX(), waveSim.getOriginZ()) },
      uWaveSpan: { value: waveSim.getSpan() },
      uReflTex: { value: reflRT.texture },
      uReflMatrix: { value: reflMatrix },
      uUsePlanarReflection: { value: isLow ? 0.0 : 1.0 },
      uLowWater: { value: isLow ? 1.0 : 0.0 },
      uFogColor: { value: new THREE.Color(0x081a1c) },
      uFogDensity: { value: 0.022 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.85, 0.30).normalize() },
      uSeekerPos0: { value: new THREE.Vector3(0, -100, 0) },
      uSeekerCol0: { value: new THREE.Vector3(1.0, 0.10, 0.14) },
      uSeekerPos1: { value: new THREE.Vector3(0, -100, 0) },
      uSeekerCol1: { value: new THREE.Vector3(1.0, 0.10, 0.14) }
    };

    // 3. Procedural Ceramic Tile PBR Materials
    const tileSet = createPoolCeramicTileTextures(trackTex);
    const wallMap = cloneTexRepeat(tileSet.map, 2, 2, trackTex);
    const wallBmp = cloneTexRepeat(tileSet.bumpMap, 2, 2, trackTex);
    const wallRgh = cloneTexRepeat(tileSet.roughnessMap, 2, 2, trackTex);

    const wallMat = trackMat(new THREE.MeshStandardMaterial({
      map: wallMap,
      bumpMap: wallBmp,
      bumpScale: 0.025,
      roughnessMap: wallRgh,
      roughness: 0.56,
      metalness: 0.04
    }));
    applyPoolTileShader(wallMat, sharedUniforms, 'poolrooms_wall_v30');

    const ceilMap = cloneTexRepeat(tileSet.map, 2, 2, trackTex);
    const ceilBmp = cloneTexRepeat(tileSet.bumpMap, 2, 2, trackTex);
    const ceilMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xeaf0ed,
      map: ceilMap,
      bumpMap: ceilBmp,
      bumpScale: 0.02,
      roughness: 0.62,
      metalness: 0.02
    }));
    applyPoolTileShader(ceilMat, sharedUniforms, 'poolrooms_ceil_v30');

    const pillarMap = cloneTexRepeat(tileSet.map, 2.2, 2.1, trackTex);
    const pillarBmp = cloneTexRepeat(tileSet.bumpMap, 2.2, 2.1, trackTex);
    const pillarRgh = cloneTexRepeat(tileSet.roughnessMap, 2.2, 2.1, trackTex);
    const pillarMat = trackMat(new THREE.MeshStandardMaterial({
      map: pillarMap,
      bumpMap: pillarBmp,
      bumpScale: 0.03,
      roughnessMap: pillarRgh,
      roughness: 0.36,
      metalness: 0.08
    }));
    applyPoolTileShader(pillarMat, sharedUniforms, 'poolrooms_pillar_v30');

    const archMat = trackMat(new THREE.MeshStandardMaterial({
      map: cloneTexRepeat(tileSet.map, 1, 1, trackTex),
      bumpMap: cloneTexRepeat(tileSet.bumpMap, 1, 1, trackTex),
      bumpScale: 0.03,
      roughness: 0.40,
      metalness: 0.06,
      side: THREE.DoubleSide
    }));
    applyPoolTileShader(archMat, sharedUniforms, 'poolrooms_arch_v30');

    const deckMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xeaf0ea,
      map: cloneTexRepeat(tileSet.map, 2, 2, trackTex),
      bumpMap: cloneTexRepeat(tileSet.bumpMap, 2, 2, trackTex),
      bumpScale: 0.025,
      roughness: 0.48,
      metalness: 0.04
    }));
    applyPoolTileShader(deckMat, sharedUniforms, 'poolrooms_deck_v30');

    const skylightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfffaf0 }));
    const wellMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xf4f6f0,
      map: cloneTexRepeat(tileSet.map, 2, 0.5, trackTex),
      bumpMap: cloneTexRepeat(tileSet.bumpMap, 2, 0.5, trackTex),
      bumpScale: 0.015,
      emissive: 0xfff8e6,
      emissiveIntensity: 0.38,
      roughness: 0.55,
      metalness: 0.02
    }));
    const winRecessMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0dad4, roughness: 0.65, metalness: 0.02 }));
    applyPoolTileShader(winRecessMat, sharedUniforms, 'poolrooms_winframe_v30');
    const drainMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0b1214, roughness: 0.85, metalness: 0.35 }));
    const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5dc, roughness: 0.24, metalness: 0.86 }));

    const _dObj = new THREE.Object3D();
    const makeM = (x, y, z, rx, ry, rz, sx, sy, sz) => {
      _dObj.position.set(x, y, z);
      _dObj.rotation.set(rx || 0, ry || 0, rz || 0);
      _dObj.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
      _dObj.updateMatrix();
      return _dObj.matrix.clone();
    };
    const addInst = (geo, mat, mats, castSh, recvSh) => {
      if (!mats || mats.length === 0) return null;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = !!castSh;
      inst.receiveShadow = !!recvSh;
      inst.frustumCulled = false; // Crucial so shadow map never drops batched walls/pillars!
      group.add(inst);
      return inst;
    };

    // 4. Build Solid Walls, Atrium Perimeter Walls & Ceilings with Real Skylight Cutouts
    const wallMats = [];
    const upperWallMats = [];
    const upperHeaderMats = [];
    const ceilMats = [];
    const wellMats = [];
    const skyGlassMats = [];
    const dryMats = [];
    const stepMats = [];

    const skyLookup = new Set(layout.skylights.map(sk => `${sk.r},${sk.c}`));

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const wx = (c + 0.5) * TILE_WORLD;
        const wz = (r + 0.5) * TILE_WORLD;
        if (activeGrid[r][c] === 1) {
          wallMats.push(makeM(wx, CEIL_H * 0.5, wz, 0, 0, 0, 1, 1, 1));
          // Raise walls touching the central double-height atrium up to ATRIUM_CEIL_H
          let touchesAtrium = false;
          if (r > 0 && layout.atriumMask[(r - 1) * N + c]) touchesAtrium = true;
          if (r < N - 1 && layout.atriumMask[(r + 1) * N + c]) touchesAtrium = true;
          if (c > 0 && layout.atriumMask[r * N + (c - 1)]) touchesAtrium = true;
          if (c < N - 1 && layout.atriumMask[r * N + (c + 1)]) touchesAtrium = true;
          if (touchesAtrium) {
            upperWallMats.push(makeM(wx, CEIL_H + (ATRIUM_CEIL_H - CEIL_H) * 0.5, wz, 0, 0, 0, 1, 1, 1));
          }
        } else {
          const isAtr = layout.atriumMask[r * N + c] === 1;
          const k = `${r},${c}`;
          const isSky = skyLookup.has(k);
          const cy = isAtr ? ATRIUM_CEIL_H : CEIL_H;
          if (!isSky) {
            ceilMats.push(makeM(wx, cy + 0.14, wz, 0, 0, 0, 1, 1, 1));
          } else {
            // Physical ceiling cutout framed by sunlit sky-bounced tiled light-well walls (shallower wellH=0.95m!)
            const wellH = 0.95;
            const wy = cy + wellH * 0.5;
            wellMats.push(makeM(wx, wy, wz - TILE_WORLD * 0.5 + 0.10, 0, 0, 0, TILE_WORLD, wellH, 0.20));
            wellMats.push(makeM(wx, wy, wz + TILE_WORLD * 0.5 - 0.10, 0, 0, 0, TILE_WORLD, wellH, 0.20));
            wellMats.push(makeM(wx - TILE_WORLD * 0.5 + 0.10, wy, wz, 0, 0, 0, 0.20, wellH, TILE_WORLD));
            wellMats.push(makeM(wx + TILE_WORLD * 0.5 - 0.10, wy, wz, 0, 0, 0, 0.20, wellH, TILE_WORLD));
            skyGlassMats.push(makeM(wx, cy + wellH - 0.05, wz, Math.PI * 0.5, 0, 0, 1, 1, 1));
          }

          // Close atrium-to-corridor ceiling height transitions (y = CEIL_H .. ATRIUM_CEIL_H) so ZERO black skybox void leaks!
          if (!isAtr) {
            const hdrH = ATRIUM_CEIL_H - CEIL_H + 0.30;
            const hdrY = CEIL_H + (ATRIUM_CEIL_H - CEIL_H) * 0.5;
            if (r > 0 && layout.atriumMask[(r - 1) * N + c]) {
              upperHeaderMats.push(makeM(wx, hdrY, wz - TILE_WORLD * 0.5 + 0.16, 0, 0, 0, TILE_WORLD, hdrH, 0.32));
            }
            if (r < N - 1 && layout.atriumMask[(r + 1) * N + c]) {
              upperHeaderMats.push(makeM(wx, hdrY, wz + TILE_WORLD * 0.5 - 0.16, 0, 0, 0, TILE_WORLD, hdrH, 0.32));
            }
            if (c > 0 && layout.atriumMask[r * N + (c - 1)]) {
              upperHeaderMats.push(makeM(wx - TILE_WORLD * 0.5 + 0.16, hdrY, wz, 0, 0, 0, 0.32, hdrH, TILE_WORLD));
            }
            if (c < N - 1 && layout.atriumMask[r * N + (c + 1)]) {
              upperHeaderMats.push(makeM(wx + TILE_WORLD * 0.5 - 0.16, hdrY, wz, 0, 0, 0, 0.32, hdrH, TILE_WORLD));
            }
          }

          // Raised Dry Tiled Walkways & submerged entry steps (Ref Image 3)
          if (layout.dryDecks[r * N + c] === 1) {
            dryMats.push(makeM(wx, DRY_DECK_Y * 0.5, wz, 0, 0, 0, 1, 1, 1));
            // Submerged ceramic steps along borders facing flooded tiles
            const stepDefs = [[0, -1, 0, -TILE_WORLD * 0.5 - 0.22, 0], [0, 1, 0, TILE_WORLD * 0.5 + 0.22, 0], [-1, 0, -TILE_WORLD * 0.5 - 0.22, 0, Math.PI * 0.5], [1, 0, TILE_WORLD * 0.5 + 0.22, 0, Math.PI * 0.5]];
            for (let i = 0; i < 4; i++) {
              const nr = r + stepDefs[i][1], nc = c + stepDefs[i][0];
              if (nr >= 0 && nr < N && nc >= 0 && nc < N && activeGrid[nr][nc] === 0 && layout.dryDecks[nr * N + nc] === 0) {
                stepMats.push(makeM(wx + stepDefs[i][2], 0.19, wz + stepDefs[i][3], 0, stepDefs[i][4], 0, 1, 1, 1));
              }
            }
          }
        }
      }
    }

    // Thick walls & atrium walls (overlap ceiling cleanly by +0.28m to prevent 1px light-leak seams!)
    addInst(trackGeo(new THREE.BoxGeometry(TILE_WORLD, CEIL_H + 0.28, TILE_WORLD)), wallMat, wallMats, true, true);
    addInst(trackGeo(new THREE.BoxGeometry(TILE_WORLD, ATRIUM_CEIL_H - CEIL_H + 0.30, TILE_WORLD)), wallMat, upperWallMats, true, true);
    addInst(trackGeo(new THREE.BoxGeometry(1, 1, 1)), wallMat, upperHeaderMats, true, true);
    // Ceiling slabs (real cutouts -> directional sunlight pours straight through skylight holes!)
    addInst(trackGeo(new THREE.BoxGeometry(TILE_WORLD + 0.06, 0.42, TILE_WORLD + 0.06)), ceilMat, ceilMats, true, true);
    // Bright sunlit sky-bounced light-well walls around ceiling skylights
    addInst(trackGeo(new THREE.BoxGeometry(1, 1, 1)), wellMat, wellMats, false, true);
    // Glowing flush skylight panes (NO floating tilted boards or hanging 2D shaft cards!)
    addInst(trackGeo(new THREE.PlaneGeometry(TILE_WORLD - 0.35, TILE_WORLD - 0.35)), skylightMat, skyGlassMats, false, false);
    // Raised dry walkways + submerged steps
    addInst(trackGeo(new THREE.BoxGeometry(TILE_WORLD, DRY_DECK_Y, TILE_WORLD)), deckMat, dryMats, true, true);
    addInst(trackGeo(new THREE.BoxGeometry(TILE_WORLD * 0.92, 0.38, 0.44)), deckMat, stepMats, false, true);

    // 5. Thick Cylindrical Tiled Pillars (Ref Images 1, 2, 5)
    const pilMats = [];
    for (let i = 0; i < layout.pillars.length; i++) {
      const p = layout.pillars[i];
      const sc = p.radius / PILLAR_VIS_R;
      pilMats.push(makeM(p.wx, CEIL_H * 0.5, p.wz, 0, 0, 0, sc, 1, sc));
    }
    addInst(trackGeo(new THREE.CylinderGeometry(PILLAR_VIS_R, PILLAR_VIS_R, CEIL_H + 0.1, 24)), pillarMat, pilMats, true, true);

    // 6. Rounded Quarter-Cylinder Wall Corners (strictly tangent inside solid wall box — never protrude!)
    const rcMats = [];
    for (let i = 0; i < layout.roundedCorners.length; i++) {
      const rc = layout.roundedCorners[i];
      const h = rc.atrium ? ATRIUM_CEIL_H : CEIL_H;
      const wx = (rc.c + 0.5) * TILE_WORLD + rc.ox * (TILE_WORLD * 0.5 - 0.36);
      const wz = (rc.r + 0.5) * TILE_WORLD + rc.oz * (TILE_WORLD * 0.5 - 0.36);
      rcMats.push(makeM(wx, h * 0.5, wz, 0, 0, 0, 1, h / CEIL_H, 1));
    }
    addInst(trackGeo(new THREE.CylinderGeometry(0.36, 0.36, CEIL_H + 0.04, 14)), pillarMat, rcMats, true, true);

    // 7. Semicircular Barrel-Vault Tiled Archways (grouped separately for strict arch-opening raycast audits!)
    const archGroup = new THREE.Group();
    archGroup.name = 'BRPool_arches';
    const spandrelGeo = createArchSpandrelGeo(trackGeo);
    const soffitGeo = createArchVaultSoffitGeo(trackGeo);
    const archSpandrelMats = [];
    const archSoffitMats = [];
    for (let i = 0; i < layout.arches.length; i++) {
      const a = layout.arches[i];
      const wx = (a.c + 0.5) * TILE_WORLD;
      const wz = (a.r + 0.5) * TILE_WORLD;
      const ry = (a.axis === 'z') ? Math.PI * 0.5 : 0;
      const halfSpan = TILE_WORLD * 0.5 - ARCH_WALL_PAD * 0.5;
      if (a.axis === 'x') {
        archSpandrelMats.push(makeM(wx, 0, wz - halfSpan, 0, ry, 0, 1, 1, 1));
        archSpandrelMats.push(makeM(wx, 0, wz + halfSpan, 0, ry, 0, 1, 1, 1));
      } else {
        archSpandrelMats.push(makeM(wx - halfSpan, 0, wz, 0, ry, 0, 1, 1, 1));
        archSpandrelMats.push(makeM(wx + halfSpan, 0, wz, 0, ry, 0, 1, 1, 1));
      }
      archSoffitMats.push(makeM(wx, WATER_Y + 1.05, wz, 0, ry, 0, 1, 1, 1));
    }
    if (archSpandrelMats.length > 0) {
      const sInst = new THREE.InstancedMesh(spandrelGeo, archMat, archSpandrelMats.length);
      for (let i = 0; i < archSpandrelMats.length; i++) sInst.setMatrixAt(i, archSpandrelMats[i]);
      sInst.instanceMatrix.needsUpdate = true;
      sInst.castShadow = true; sInst.receiveShadow = true; sInst.frustumCulled = false;
      archGroup.add(sInst);
    }
    if (archSoffitMats.length > 0) {
      const vInst = new THREE.InstancedMesh(soffitGeo, archMat, archSoffitMats.length);
      for (let i = 0; i < archSoffitMats.length; i++) vInst.setMatrixAt(i, archSoffitMats[i]);
      vInst.instanceMatrix.needsUpdate = true;
      vInst.castShadow = true; vInst.receiveShadow = true; vInst.frustumCulled = false;
      archGroup.add(vInst);
    }
    group.add(archGroup);

    // 8. Glowing Recessed Square Wall Windows (Ref Image 8)
    const winMats = [];
    const winFrameMats = [];
    for (let i = 0; i < layout.wallWindows.length; i++) {
      const ww = layout.wallWindows[i];
      const baseX = (ww.c + 0.5) * TILE_WORLD;
      const baseZ = (ww.r + 0.5) * TILE_WORLD;
      let dxN = 0, dzN = 0, ry = 0;
      if (ww.dir === 'S') { dzN = 1; ry = 0; }
      else if (ww.dir === 'N') { dzN = -1; ry = Math.PI; }
      else if (ww.dir === 'E') { dxN = 1; ry = Math.PI * 0.5; }
      else if (ww.dir === 'W') { dxN = -1; ry = -Math.PI * 0.5; }
      const offFrame = TILE_WORLD * 0.5 + 0.01;
      const offPane = TILE_WORLD * 0.5 + 0.04;
      const yList = ww.doubleTier ? [2.15, 4.95] : [ww.y];
      for (let yi = 0; yi < yList.length; yi++) {
        winFrameMats.push(makeM(baseX + dxN * offFrame, yList[yi], baseZ + dzN * offFrame, 0, ry, 0, 1, 1, 1));
        winMats.push(makeM(baseX + dxN * offPane, yList[yi], baseZ + dzN * offPane, 0, ry, 0, 1, 1, 1));
      }
    }
    addInst(trackGeo(new THREE.PlaneGeometry(1.15, 1.35)), skylightMat, winMats, false, false);
    addInst(trackGeo(new THREE.BoxGeometry(1.36, 1.56, 0.04)), winRecessMat, winFrameMats, false, true);

    // 9. Stainless-Steel Pool Handrails (Ref Image 7) & Waterline Overflow Drains (Ref Images 1,2,7)
    const railBarMats = [];
    const railPostMats = [];
    for (let i = 0; i < layout.handrails.length; i++) {
      const hr = layout.handrails[i];
      const wx = (hr.c + 0.5) * TILE_WORLD;
      const wz = (hr.r + 0.5) * TILE_WORLD;
      const inset = TILE_WORLD * 0.5 - 0.24;
      let px = wx, pz = wz, ry = 0;
      if (hr.side === 'W') { px = wx - inset; ry = Math.PI * 0.5; }
      else if (hr.side === 'E') { px = wx + inset; ry = Math.PI * 0.5; }
      else if (hr.side === 'N') { pz = wz - inset; ry = 0; }
      else if (hr.side === 'S') { pz = wz + inset; ry = 0; }
      railBarMats.push(makeM(px, WATER_Y + 0.72, pz, 0, ry, 0, 1, 1, 1));
      const ddx = (hr.side === 'W' || hr.side === 'E') ? 0 : 1.3;
      const ddz = (hr.side === 'W' || hr.side === 'E') ? 1.3 : 0;
      railPostMats.push(makeM(px - ddx, (WATER_Y + 0.72) * 0.5, pz - ddz, 0, 0, 0, 1, 1, 1));
      railPostMats.push(makeM(px + ddx, (WATER_Y + 0.72) * 0.5, pz + ddz, 0, 0, 0, 1, 1, 1));
    }
    addInst(trackGeo(new THREE.BoxGeometry(3.4, 0.055, 0.055)), steelMat, railBarMats, true, true);
    addInst(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, WATER_Y + 0.72, 8)), steelMat, railPostMats, false, true);

    const drainMats = [];
    for (let i = 0; i < layout.drains.length; i++) {
      const dr = layout.drains[i];
      let wx = (dr.c + 0.5) * TILE_WORLD;
      let wz = (dr.r + 0.5) * TILE_WORLD;
      const off = TILE_WORLD * 0.5 - 0.02;
      let ry = 0;
      if (dr.side === 'N') { wz -= off; ry = 0; }
      else if (dr.side === 'S') { wz += off; ry = Math.PI; }
      else if (dr.side === 'W') { wx -= off; ry = Math.PI * 0.5; }
      else if (dr.side === 'E') { wx += off; ry = -Math.PI * 0.5; }
      drainMats.push(makeM(wx, WATER_Y + 0.14, wz, 0, ry, 0, 1, 1, 1));
    }
    addInst(trackGeo(new THREE.BoxGeometry(0.95, 0.28, 0.06)), drainMat, drainMats, false, false);

    // 10. Seeker Center Cage (matches Level 0 / Level 36 prep mechanics!)
    const cageBarsGroup = new THREE.Group();
    const cageBarMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xbfe7e5,
      emissive: 0x164e52,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.85,
      transparent: true,
      opacity: 0.85
    }));
    const cageCenterX = (center + 0.5) * TILE_WORLD;
    const cageCenterZ = (center + 0.5) * TILE_WORLD;
    const cageHalf = 2.0 * TILE_WORLD;
    const barGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.06, CEIL_H, 10));
    const edges = [-cageHalf + 2.0, 0, cageHalf - 2.0];
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      for (let i = 0; i < edges.length; i++) {
        const b1 = new THREE.Mesh(barGeo, cageBarMat);
        b1.position.set(cageCenterX + edges[i], CEIL_H * 0.5, cageCenterZ + sgn * cageHalf);
        cageBarsGroup.add(b1);
        const b2 = new THREE.Mesh(barGeo, cageBarMat);
        b2.position.set(cageCenterX + sgn * cageHalf, CEIL_H * 0.5, cageCenterZ + edges[i]);
        cageBarsGroup.add(b2);
      }
    }
    group.add(cageBarsGroup);

    const jailRingGeo = trackGeo(new THREE.RingGeometry(4.4, 4.9, 48));
    jailRingGeo.rotateX(-Math.PI * 0.5);
    const jailRingMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide
    }));
    const jailRing = new THREE.Mesh(jailRingGeo, jailRingMat);
    jailRing.position.set(cageCenterX, WATER_Y + 0.03, cageCenterZ);
    group.add(jailRing);

    // 11. Interactive Water Surface (High-res 128x128 in Ultra Mode; lightweight 40x40 in Smooth Mode!)
    const waterMat = trackMat(createPoolWaterMaterial(sharedUniforms, waveUniforms));
    const waterGroup = new THREE.Group();
    const innerWaterHighGeo = trackGeo(new THREE.PlaneGeometry(34, 34, 128, 128));
    innerWaterHighGeo.rotateX(-Math.PI * 0.5);
    const innerWaterLowGeo = trackGeo(new THREE.PlaneGeometry(34, 34, 40, 40));
    innerWaterLowGeo.rotateX(-Math.PI * 0.5);
    const innerWaterMesh = new THREE.Mesh(isLow ? innerWaterLowGeo : innerWaterHighGeo, waterMat);
    innerWaterMesh.position.set(cageCenterX, WATER_Y, cageCenterZ);
    innerWaterMesh.frustumCulled = false;
    waterGroup.add(innerWaterMesh);

    const outerWaterGeo = trackGeo(new THREE.PlaneGeometry(worldSize, worldSize, 4, 4));
    outerWaterGeo.rotateX(-Math.PI * 0.5);
    const outerWaterMesh = new THREE.Mesh(outerWaterGeo, waterMat);
    outerWaterMesh.position.set(worldSize * 0.5, WATER_Y - 0.16, worldSize * 0.5);
    waterGroup.add(outerWaterMesh);
    group.add(waterGroup);

    // Subtle deep tile floor plane underneath water (fallback safety behind shader)
    const subFloorGeo = trackGeo(new THREE.PlaneGeometry(worldSize, worldSize));
    subFloorGeo.rotateX(-Math.PI * 0.5);
    const subFloorMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x062d2b }));
    const subFloor = new THREE.Mesh(subFloorGeo, subFloorMat);
    subFloor.position.set(worldSize * 0.5, -0.05, worldSize * 0.5);
    group.add(subFloor);

    // Track last quality & debug metrics
    let lastPlayerYPos = WATER_Y;

    const getSurfaceHeightAt = (wx, wz) => {
      const c = Math.floor(wx / TILE_WORLD);
      const r = Math.floor(wz / TILE_WORLD);
      if (r >= 0 && r < N && c >= 0 && c < N && layout.dryDecks[r * N + c] === 1) {
        return DRY_DECK_Y;
      }
      return 0.14; // players wade knee/thigh-deep in crystalline water!
    };

    const getItemHeightAt = (wx, wz) => {
      const c = Math.floor(wx / TILE_WORLD);
      const r = Math.floor(wz / TILE_WORLD);
      if (r >= 0 && r < N && c >= 0 && c < N && layout.dryDecks[r * N + c] === 1) {
        return DRY_DECK_Y;
      }
      return WATER_Y + 0.02; // pickups float right atop the water surface!
    };

    const getLightInfoAt = (wx, wz) => {
      const ix = Math.max(0, Math.min(lm.size - 1, Math.floor(wx)));
      const iz = Math.max(0, Math.min(lm.size - 1, Math.floor(wz)));
      const idx = iz * lm.size + ix;
      return {
        irradiance: lm.irradiance[idx],
        direct: lm.direct[idx],
        ao: lm.ao[idx]
      };
    };

    // Cache original PBR bump/roughness maps so Smooth Mode strips derivative math cleanly & Ultra restores 100%
    const pbrMats = [wallMat, ceilMat, pillarMat, archMat, deckMat].map(m => ({
      mat: m,
      bumpMap: m.bumpMap || null,
      roughnessMap: m.roughnessMap || null
    }));
    const applyPbrMaps = (low) => {
      for (let i = 0; i < pbrMats.length; i++) {
        const entry = pbrMats[i];
        const wantBump = low ? null : entry.bumpMap;
        const wantRough = low ? null : entry.roughnessMap;
        if (entry.mat.bumpMap !== wantBump || entry.mat.roughnessMap !== wantRough) {
          entry.mat.bumpMap = wantBump;
          entry.mat.roughnessMap = wantRough;
          entry.mat.needsUpdate = true;
        }
      }
    };
    if (isLow) applyPbrMaps(true);

    const setLowGraphics = (low) => {
      isLow = !!low;
      sharedUniforms.uPoolCaustics.value = isLow ? 0.0 : 1.0;
      waveUniforms.uUsePlanarReflection.value = isLow ? 0.0 : 1.0;
      waveUniforms.uLowWater.value = isLow ? 1.0 : 0.0;
      innerWaterMesh.geometry = isLow ? innerWaterLowGeo : innerWaterHighGeo;
      applyPbrMaps(isLow);
      waveSim.setQuality(isLow);
      waveUniforms.uWaveTex.value = waveSim.getTexture();
      waveUniforms.uWaveSpan.value = waveSim.getSpan();
    };

    const update = (dt, t, isBlackout, ctx) => {
      const blackout = !!isBlackout;
      sharedUniforms.uPoolTime.value = t;
      sharedUniforms.uPoolBlackout.value = blackout ? 0.11 : 1.0;
      skylightMat.color.setHex(blackout ? 0x0a1c1e : 0xfffaf0);
      wellMat.emissiveIntensity = blackout ? 0.02 : 0.38;

      const cam = ctx && ctx.camera;
      const fx = cam ? cam.position.x : cageCenterX;
      const fz = cam ? cam.position.z : cageCenterZ;

      // Snap inner high-density water mesh to player in 0.25m increments
      innerWaterMesh.position.x = Math.round(fx * 4) * 0.25;
      innerWaterMesh.position.z = Math.round(fz * 4) * 0.25;

      // Gather moving actors (local + remote + bots) for physically interactive wakes!
      const actors = [];
      const wScale = 4.0 / getTileSize();
      if (ctx && Array.isArray(ctx.players)) {
        for (let i = 0; i < ctx.players.length; i++) {
          const p = ctx.players[i];
          if (!p || p.status === 'eliminated' || p.inMysteryRoom) continue;
          const isMe = (ctx.myId && p.id === ctx.myId && ctx.localPlayer && ctx.localPlayer.initialized);
          const wx = (isMe ? ctx.localPlayer.x : p.x) * wScale;
          const wz = (isMe ? ctx.localPlayer.y : p.y) * wScale;
          actors.push({ id: p.id, wx, wz });
        }
      }

      waveSim.step(dt, t, fx, fz, actors);
      waveUniforms.uWaveTex.value = waveSim.getTexture();
      waveUniforms.uWaveOrigin.value.set(waveSim.getOriginX(), waveSim.getOriginZ());
      waveUniforms.uWaveSpan.value = waveSim.getSpan();

      if (ctx && ctx.fogColor) waveUniforms.uFogColor.value.copy(ctx.fogColor);
      if (ctx && typeof ctx.fogDensity === 'number') waveUniforms.uFogDensity.value = ctx.fogDensity;

      // Feed Seeker glowing lights into water wave specular shimmer (0 dynamic PointLights!)
      const sls = (ctx && Array.isArray(ctx.seekerLights)) ? ctx.seekerLights : [];
      if (sls[0] && sls[0].intensity > 0.05) {
        waveUniforms.uSeekerPos0.value.copy(sls[0].position);
        waveUniforms.uSeekerCol0.value.set(sls[0].color.r, sls[0].color.g, sls[0].color.b).multiplyScalar(sls[0].intensity * 0.35);
      } else {
        waveUniforms.uSeekerPos0.value.set(0, -100, 0);
      }
      if (sls[1] && sls[1].intensity > 0.05) {
        waveUniforms.uSeekerPos1.value.copy(sls[1].position);
        waveUniforms.uSeekerCol1.value.set(sls[1].color.r, sls[1].color.g, sls[1].color.b).multiplyScalar(sls[1].intensity * 0.35);
      } else {
        waveUniforms.uSeekerPos1.value.set(0, -100, 0);
      }

      // Snap directional sun shadow frustum smoothly around camera to maximize shadow texel sharpness!
      const sun = ctx && ctx.sunLight;
      if (sun && sun.target) {
        const sx = Math.round(fx / 2) * 2;
        const sz = Math.round(fz / 2) * 2;
        sun.target.position.set(sx, 0.5, sz);
        sun.position.set(sx + 16, 32, sz + 11.5);
        sun.target.updateMatrixWorld();
      }
      lastPlayerYPos = WATER_Y;
    };

    const _fwd = new THREE.Vector3();
    const renderPrePass = (renderer, scene, camera, fpFlashlight) => {
      if (isLow || !renderer || !scene || !camera) return;
      if (camera.position.y <= WATER_Y + 0.05) return;

      // Mirror camera across y = WATER_Y keeping right-handed UP (exact perspective projection!)
      reflCam.fov = camera.fov;
      reflCam.aspect = camera.aspect;
      reflCam.near = camera.near;
      reflCam.far = camera.far;
      reflCam.updateProjectionMatrix();

      camera.getWorldDirection(_fwd);
      reflCam.position.set(camera.position.x, 2 * WATER_Y - camera.position.y, camera.position.z);
      const tx = reflCam.position.x + _fwd.x * 10;
      const ty = reflCam.position.y - _fwd.y * 10;
      const tz = reflCam.position.z + _fwd.z * 10;
      reflCam.up.set(0, 1, 0);
      reflCam.lookAt(tx, ty, tz);
      reflCam.updateMatrixWorld();

      reflMatrix.copy(biasMatrix);
      reflMatrix.multiply(reflCam.projectionMatrix);
      reflMatrix.multiply(reflCam.matrixWorldInverse);

      const prevWaterVis = waterGroup.visible;
      const prevFpVis = fpFlashlight ? fpFlashlight.visible : false;
      const prevClip = renderer.clippingPlanes;
      const prevTarget = renderer.getRenderTarget();
      const prevAutoShadow = renderer.shadowMap.autoUpdate;

      waterGroup.visible = false;
      if (fpFlashlight) fpFlashlight.visible = false;
      renderer.clippingPlanes = [reflClipPlane];
      renderer.shadowMap.autoUpdate = false; // reuse main shadow map!

      try {
        renderer.setRenderTarget(reflRT);
        renderer.clear();
        renderer.render(scene, reflCam);
      } finally {
        renderer.setRenderTarget(prevTarget);
        renderer.clippingPlanes = prevClip;
        renderer.shadowMap.autoUpdate = prevAutoShadow;
        waterGroup.visible = prevWaterVis;
        if (fpFlashlight) fpFlashlight.visible = prevFpVis;
      }
    };

    const dispose = (sc) => {
      if (group.parent === sc) sc.remove(group);
      else if (group.parent) group.parent.remove(group);
      geometries.forEach(g => { try { g.dispose(); } catch (e) {} });
      materials.forEach(m => { try { m.dispose(); } catch (e) {} });
      textures.forEach(t => { try { t.dispose(); } catch (e) {} });
      geometries.clear(); materials.clear(); textures.clear();
      try { reflRT.dispose(); } catch (e) {}
      waveSim.dispose();
    };

    const stats = {
      mapId: 'level37',
      seed: s,
      workingLights: layout.skylights.length,
      deadLights: 0,
      flickeringLights: 0,
      propCount: layout.pillars.length + layout.arches.length + layout.handrails.length + layout.drains.length,
      stairCount: 0,
      roomCount: data.rooms.length,
      pillarCount: layout.pillars.length,
      archCount: layout.arches.length,
      skylightCount: layout.skylights.length,
      wallWindowCount: layout.wallWindows.length,
      slantedGlassCount: 0,
      shaftCount: 0,
      upperHeaderCount: upperHeaderMats.length,
      dryDeckCount: layout.dryDecks.reduce((acc, v) => acc + v, 0),
      waterY: WATER_Y,
      dryDeckY: DRY_DECK_Y,
      lightmapStats: lm.stats
    };

    const getDebugInfo = () => ({
      isLowGraphics: isLow,
      planarReflectionActive: !isLow,
      causticsActive: sharedUniforms.uPoolCaustics.value > 0.5,
      lowWaterShader: waveUniforms.uLowWater.value > 0.5,
      waterTris: innerWaterMesh.geometry && innerWaterMesh.geometry.index ? (innerWaterMesh.geometry.index.count / 3) : 0,
      worldBumpActive: !!wallMat.bumpMap,
      water: waveSim.getDebugStats(),
      lightmap: lm.stats,
      stats,
      lastPlayerYPos
    });

    return {
      stats,
      group,
      worldGroup: group,
      archGroup,
      cageBarsGroup,
      cageBarMat,
      jailRing,
      propColliders: data.propColliders,
      rooms: data.rooms,
      layout,
      update,
      renderPrePass,
      setLowGraphics,
      getSurfaceHeightAt,
      getItemHeightAt,
      getLightInfoAt,
      injectRipple: waveSim.injectRipple,
      sampleWaveHeightAt: waveSim.sampleHeightAt,
      forceWaveStep: waveSim.forceStepOnce,
      getWaterDebugInfo: waveSim.getDebugStats,
      getDebugInfo,
      dispose
    };
  }

  global.BRPoolrooms = {
    TILE_WORLD,
    WATER_Y,
    DRY_DECK_Y,
    CEIL_H,
    ATRIUM_CEIL_H,
    generateLevel37Data,
    buildLevel373D
  };
})(window);
