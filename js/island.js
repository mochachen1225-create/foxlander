// 隨機圓弧孤島地形與四季植物／自然資源產生器（支援種子重現與存檔）
window.IslandGenerator = (function () {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  const CONCRETE_SHAPES = ['round', 'crescent', 'twin', 'archipelago', 'fjord', 'star'];

  function generate(sizeKey, seedInput, shapeInput) {
    const cfg = window.GAME_CONFIG.ISLAND_SIZES[sizeKey] || window.GAME_CONFIG.ISLAND_SIZES.medium;
    const seed = seedInput || Math.floor(Math.random() * 999999) + 1;
    const rand = mulberry32(seed);

    const requestedShape = shapeInput || 'random';
    const isVersusTwin = requestedShape === 'versus_twin';
    const shapeKey = isVersusTwin
      ? 'versus_twin'
      : requestedShape === 'random' || !CONCRETE_SHAPES.includes(requestedShape)
      ? CONCRETE_SHAPES[Math.floor(rand() * CONCRETE_SHAPES.length)]
      : requestedShape;
    const shapeMeta = (window.GAME_CONFIG.ISLAND_SHAPES && window.GAME_CONFIG.ISLAND_SHAPES[shapeKey]) || {
      id: shapeKey,
      label: '🏝️ 經典圓島'
    };

    const gridSize = isVersusTwin ? Math.max(cfg.grid, 54) : cfg.grid;
    const half = gridSize / 2;
    const baseRadius = isVersusTwin ? Math.max(cfg.radius, 22.5) : cfg.radius;
    const versusSep = baseRadius * 0.58; // 約 13.05 格，左右兩島中央留出寬闊海峽
    const versusLobeR = baseRadius * 0.43; // 每座獨立島半徑約 9.7 格

    // 隨機旋轉與諧波參數（讓同種形狀每局角度、比例也各自不同）
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    const p3 = rand() * Math.PI * 2;
    const rotAngle = rand() * Math.PI * 2;
    const cosRot = Math.cos(rotAngle);
    const sinRot = Math.sin(rotAngle);
    const stretchX = 0.88 + rand() * 0.24;
    const stretchZ = 0.88 + rand() * 0.24;

    // 群島模式的衛星島參數
    const satellites = [];
    if (shapeKey === 'archipelago') {
      const satCount = sizeKey === 'small' ? 2 : 3;
      for (let i = 0; i < satCount; i++) {
        const ang = rotAngle + (i / satCount) * Math.PI * 2 + (rand() - 0.5) * 0.4;
        const dist = baseRadius * (0.64 + rand() * 0.14);
        satellites.push({
          x: Math.cos(ang) * dist,
          z: Math.sin(ang) * dist,
          r: baseRadius * (0.34 + rand() * 0.08)
        });
      }
    }

    // 隨機河川曲線參數（隨 3 倍面積島嶼比例調整）
    const riverAngle = rand() * Math.PI;
    const riverOffset = (rand() - 0.5) * (baseRadius * 0.28);
    const riverWaveFreq = 0.14 + rand() * 0.12;
    const riverWaveAmp = 1.6 + rand() * 1.8;
    const cosR = Math.cos(riverAngle);
    const sinR = Math.sin(riverAngle);

    // 圓潤的懸崖高地（2~4 座小山丘，配合 3 倍面積；雙島競賽則兩島各配 2 座公平高地）
    const cliffCenters = [];
    if (isVersusTwin) {
      for (const side of [-1, 1]) {
        const cxBase = side * versusSep;
        for (let i = 0; i < 2; i++) {
          const ang = (i === 0 ? 0.85 : -2.2) + p3 * 0.25;
          const dist = versusLobeR * 0.56;
          cliffCenters.push({
            x: cxBase + Math.cos(ang) * dist,
            z: Math.sin(ang) * dist,
            r: 2.35
          });
        }
      }
    } else {
      const cliffCount = sizeKey === 'small' ? 2 : sizeKey === 'medium' ? 3 : 4;
      for (let i = 0; i < cliffCount; i++) {
        const ang = (i / cliffCount) * Math.PI * 2 + rand() * 0.9;
        const dist = baseRadius * (0.36 + rand() * 0.24);
        cliffCenters.push({
          x: Math.cos(ang) * dist,
          z: Math.sin(ang) * dist,
          r: 2.8 + rand() * 1.6
        });
      }
    }

    // 依形狀計算海岸距離 edgeDist（>0 在島內，<0 在海中）
    function computeEdgeDist(wx, wz) {
      // 旋轉後的局部座標
      const lx = wx * cosRot - wz * sinRot;
      const lz = wx * sinRot + wz * cosRot;
      const angle = Math.atan2(lz, lx);

      if (shapeKey === 'versus_twin') {
        // 雙人領地競賽專用：左右兩座完全獨立的孤島，中間以深海海峽隔開（不可架橋互通）
        if (Math.abs(wx) < 2.2) return -3.5;
        const side = wx < 0 ? -1 : 1;
        const localX = wx - side * versusSep;
        const localZ = wz;
        const localAng = Math.atan2(localZ, localX * side); // 對稱海岸線確保公平
        const rLocal =
          versusLobeR *
          (1 +
            0.09 * Math.sin(localAng * 2 + p1) +
            0.06 * Math.cos(localAng * 3 + p2) +
            0.03 * Math.sin(localAng * 5 + p3));
        const islandDist = rLocal - Math.hypot(localX, localZ);
        const straitWall = Math.abs(wx) - 2.6;
        return Math.min(islandDist, straitWall);
      }

      if (shapeKey === 'crescent') {
        // 月牙海灣：外大圓減去偏心內灣圓
        const outerR = baseRadius * (1.06 + 0.07 * Math.sin(angle * 3 + p1));
        const outerEdge = outerR - Math.hypot(lx, lz);
        const bayCx = baseRadius * 0.42;
        const bayCz = 0;
        const bayR = baseRadius * 0.52;
        const bayDist = Math.hypot(lx - bayCx, lz - bayCz) - bayR;
        return Math.min(outerEdge, bayDist);
      }

      if (shapeKey === 'twin') {
        // 雙子連島：左右兩座圓島 + 中央地峽沙洲相連
        const sep = baseRadius * 0.48;
        const lobeR = baseRadius * 0.68;
        const d1 = lobeR - Math.hypot(lx - sep, lz * 1.05);
        const d2 = lobeR - Math.hypot(lx + sep, lz * 1.05);
        const bridgeNeck = Math.min(baseRadius * 0.56 - Math.abs(lx), baseRadius * 0.28 - Math.abs(lz));
        const wave = 0.45 * Math.sin(angle * 4 + p2);
        return Math.max(d1, d2, bridgeNeck) + wave;
      }

      if (shapeKey === 'archipelago') {
        // 群島星羅：主島 + 2~3 座以淺沙橋相連或鄰近的衛星小島
        const mainR = baseRadius * (0.72 + 0.08 * Math.sin(angle * 3 + p1));
        let best = mainR - Math.hypot(wx, wz);
        for (const s of satellites) {
          const sd = s.r - Math.hypot(wx - s.x, wz - s.z);
          if (sd > best) best = sd;
          // 細長沙洲連接主島與衛星島，確保狐狸走得到
          const segLen = Math.hypot(s.x, s.z);
          if (segLen > 0.01) {
            const t = Math.max(0, Math.min(1, (wx * s.x + wz * s.z) / (segLen * segLen)));
            const px = s.x * t;
            const pz = s.z * t;
            const causeway = 1.85 - Math.hypot(wx - px, wz - pz);
            if (causeway > best) best = causeway;
          }
        }
        return best;
      }

      if (shapeKey === 'fjord') {
        // 峽灣長島：狹長橢圓 + 兩側深凹峽灣
        const ex = lx / 1.24;
        const ez = lz / 0.78;
        const dist = Math.hypot(ex, ez);
        const fjordCarve =
          0.18 * Math.sin(angle * 2 + p1) -
          0.16 * Math.abs(Math.sin(angle * 3 + p2)) +
          0.07 * Math.cos(angle * 5 + p3);
        const r = baseRadius * (1.02 + fjordCarve);
        return r - dist;
      }

      if (shapeKey === 'star') {
        // 海星岬角：5 條向外延伸的半島
        const lobes = 5;
        const r =
          baseRadius *
          (0.84 +
            0.26 * Math.cos(angle * lobes + p1) +
            0.06 * Math.sin(angle * 3 + p2));
        return r - Math.hypot(lx, lz);
      }

      // 預設：round 經典圓島
      const ex = wx / stretchX;
      const ez = wz / stretchZ;
      const dist = Math.hypot(ex, ez);
      const shapeRadius =
        baseRadius *
        (1 +
          0.14 * Math.sin(angle * 2 + p1) +
          0.09 * Math.cos(angle * 3 + p2) +
          0.05 * Math.sin(angle * 5 + p3));
      return shapeRadius - dist;
    }

    // 連續平滑地形取樣函式（同時供給圓弧 3D 地形網格與邏輯格子使用）
    function sampleTerrain(wx, wz) {
      const edgeDist = computeEdgeDist(wx, wz); // >0 在島內，<0 在海中
      if (edgeDist <= -1.2) {
        return { terrain: 'ocean', height: -0.9 };
      }

      // 柔和的海岸圓弧坡度
      let height = -0.85 + smoothstep(-1.1, 0.45, edgeDist) * 1.15 + smoothstep(0.45, 2.0, edgeDist) * 0.34;
      let terrain = 'ocean';

      if (edgeDist > 0.05) {
        terrain = edgeDist < 1.35 ? 'sand' : 'grass';
      }

      // 蜿蜒河川平滑下凹（貫穿全島，需要蓋橋才能過河！）
      let riverDist = 999;
      if (isVersusTwin) {
        const side = wx < 0 ? -1 : 1;
        const localX = wx - side * versusSep;
        const localZ = wz;
        const rx = localX * cosR - localZ * sinR;
        const rz = localX * sinR + localZ * cosR;
        riverDist = Math.abs(rz - 1.6 - Math.sin(rx * 0.22) * 1.2);
      } else {
        const rx = wx * cosR - wz * sinR;
        const rz = wx * sinR + wz * cosR;
        riverDist = Math.abs(rz - riverOffset - Math.sin(rx * riverWaveFreq) * riverWaveAmp);
      }
      if (edgeDist > 0.15 && riverDist < 1.38) {
        const carve = 1 - smoothstep(0.38, 1.38, riverDist);
        height -= carve * 0.78;
        if (riverDist < 0.78) {
          terrain = 'river';
        }
      }

      // 陡峭懸崖高地（不可直接通過，需要繞過！）
      const distFromOwnCenter = isVersusTwin
        ? Math.hypot(wx - (wx < 0 ? -versusSep : versusSep), wz)
        : Math.hypot(wx, wz);
      if (terrain === 'grass' && distFromOwnCenter > 2.6) {
        for (const c of cliffCenters) {
          const cd = Math.hypot(wx - c.x, wz - c.z);
          if (cd < c.r) {
            const lift = 1 - smoothstep(0.35, c.r, cd);
            height += lift * 1.65;
            if (cd < c.r * 0.82) terrain = 'cliff';
          }
        }
      }

      // 細微起伏讓草地更自然
      if (terrain === 'grass') {
        height += Math.sin(wx * 0.6 + p1) * Math.cos(wz * 0.6 + p2) * 0.04;
      }

      return { terrain, height };
    }

    const tiles = [];
    const tileMap = new Map();
    const resources = [];
    let resIdCounter = 1;

    for (let gx = 0; gx < gridSize; gx++) {
      for (let gz = 0; gz < gridSize; gz++) {
        const wx = (gx - half + 0.5) * 1.0;
        const wz = (gz - half + 0.5) * 1.0;
        const sampled = sampleTerrain(wx, wz);
        if (sampled.terrain === 'ocean') continue;

        const key = `${gx},${gz}`;
        const tile = {
          gx,
          gz,
          key,
          wx,
          wz,
          terrain: sampled.terrain,
          height: sampled.height,
          islandId: isVersusTwin ? (wx < 0 ? 1 : 2) : 0,
          buildable: sampled.terrain === 'grass' || sampled.terrain === 'sand',
          buildingId: null,
          resourceId: null
        };
        tiles.push(tile);
        tileMap.set(key, tile);
      }
    }

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    for (const tile of tiles) {
      let nearWater = false;
      for (const [dx, dz] of dirs) {
        const nb = tileMap.get(`${tile.gx + dx},${tile.gz + dz}`);
        if (!nb || nb.terrain === 'river') {
          nearWater = true;
          break;
        }
      }
      tile.nearWater = nearWater;
    }

    let hubTile;
    let houseTile;
    let p2HubTile;

    if (isVersusTwin) {
      const p1Candidates = tiles
        .filter((t) => t.islandId === 1 && t.terrain === 'grass' && t.buildable)
        .sort((a, b) => Math.hypot(a.wx + versusSep, a.wz) - Math.hypot(b.wx + versusSep, b.wz));
      const p2Candidates = tiles
        .filter((t) => t.islandId === 2 && t.terrain === 'grass' && t.buildable)
        .sort((a, b) => Math.hypot(a.wx - versusSep, a.wz) - Math.hypot(b.wx - versusSep, b.wz));
      hubTile = p1Candidates[0] || tiles.find((t) => t.islandId === 1 && t.buildable) || tiles[0];
      houseTile =
        p1Candidates.find((t) => t !== hubTile && Math.hypot(t.wx - hubTile.wx, t.wz - hubTile.wz) >= 1.8) ||
        p1Candidates[1] ||
        hubTile;
      p2HubTile = p2Candidates[0] || tiles.find((t) => t.islandId === 2 && t.buildable) || houseTile;
    } else {
      const centerCandidates = tiles
        .filter((t) => t.terrain === 'grass' && Math.hypot(t.wx, t.wz) < baseRadius * 0.65)
        .sort((a, b) => Math.hypot(a.wx, a.wz) - Math.hypot(b.wx, b.wz));

      hubTile = centerCandidates[0] || tiles.find((t) => t.terrain === 'grass') || tiles.find((t) => t.buildable);
      houseTile =
        centerCandidates.find((t) => t !== hubTile && Math.hypot(t.wx - hubTile.wx, t.wz - hubTile.wz) >= 1.8) ||
        tiles.find((t) => t.buildable && t !== hubTile);

      // 雙人合作模式 P2 降落點（盡量選在距離 P1 較遠的草地）
      const p2MinDist = Math.max(8.0, baseRadius * 0.6);
      p2HubTile =
        tiles
          .filter((t) => t.terrain === 'grass' && t.buildable && Math.hypot(t.wx - hubTile.wx, t.wz - hubTile.wz) >= p2MinDist)
          .sort((a, b) => Math.hypot(b.wx - hubTile.wx, b.wz - hubTile.wz) - Math.hypot(a.wx - hubTile.wx, a.wz - hubTile.wz))[0] ||
        houseTile;
    }

    const springPlants = window.GAME_CONFIG.SEASONAL_PLANTS.spring;
    const springBushes = springPlants.filter((p) => p.shape !== 'fruit_tree');
    const springFruitTrees = springPlants.filter((p) => p.shape === 'fruit_tree');

    // 生成自然資源（森林、果樹、果叢、礦脈、黏土）
    for (const tile of tiles) {
      if (tile === hubTile || tile === houseTile || tile === p2HubTile) continue;
      const distHub = Math.hypot(tile.wx - hubTile.wx, tile.wz - hubTile.wz);
      const distP2 = Math.hypot(tile.wx - p2HubTile.wx, tile.wz - p2HubTile.wz);
      if (distHub < 2.2 || distP2 < 1.8) continue;

      const r = rand();

      if (tile.terrain === 'cliff' && r < 0.42) {
        const oreRoll = rand();
        const subtype = oreRoll < 0.5 ? 'stone' : oreRoll < 0.78 ? 'iron' : 'copper';
        const res = {
          id: resIdCounter++,
          type: 'ore',
          subtype,
          gx: tile.gx,
          gz: tile.gz,
          wx: tile.wx,
          wz: tile.wz,
          height: tile.height,
          amount: subtype === 'stone' ? 32 : 24,
          maxAmount: subtype === 'stone' ? 32 : 24,
          scale: 0.85 + rand() * 0.35
        };
        tile.resourceId = res.id;
        tile.buildable = false;
        resources.push(res);
        continue;
      }

      if ((tile.terrain === 'sand' || (tile.terrain === 'grass' && tile.nearWater)) && r < 0.15) {
        const res = {
          id: resIdCounter++,
          type: 'clay',
          subtype: 'clay',
          gx: tile.gx,
          gz: tile.gz,
          wx: tile.wx,
          wz: tile.wz,
          height: tile.height,
          amount: 26,
          maxAmount: 26,
          scale: 0.9 + rand() * 0.25
        };
        tile.resourceId = res.id;
        tile.buildable = false;
        resources.push(res);
        continue;
      }

      if (tile.terrain === 'grass') {
        if (r < 0.22) {
          const res = {
            id: resIdCounter++,
            type: 'tree',
            subtype: rand() < 0.55 ? 'pine' : 'oak',
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 24,
            maxAmount: 24,
            scale: 0.82 + rand() * 0.42,
            rot: rand() * Math.PI * 2
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        } else if (r < 0.295) {
          // 野生果樹（可採集食物）
          const ft = springFruitTrees[Math.floor(rand() * springFruitTrees.length)] || springPlants[0];
          const res = {
            id: resIdCounter++,
            type: 'fruit_tree',
            subtype: ft.id,
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 30,
            maxAmount: 30,
            scale: 0.88 + rand() * 0.28,
            rot: rand() * Math.PI * 2
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        } else if (r < 0.37) {
          // 野生果叢（可採集食物）
          const plant = springBushes[Math.floor(rand() * springBushes.length)] || springPlants[0];
          const res = {
            id: resIdCounter++,
            type: 'berry',
            subtype: plant.id,
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 24,
            maxAmount: 24,
            scale: 0.9 + rand() * 0.25
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        } else if (r < 0.405) {
          const oreRoll = rand();
          const subtype = oreRoll < 0.55 ? 'stone' : oreRoll < 0.8 ? 'iron' : 'copper';
          const res = {
            id: resIdCounter++,
            type: 'ore',
            subtype,
            gx: tile.gx,
            gz: tile.gz,
            wx: tile.wx,
            wz: tile.wz,
            height: tile.height,
            amount: 26,
            maxAmount: 26,
            scale: 0.85 + rand() * 0.3
          };
          tile.resourceId = res.id;
          tile.buildable = false;
          resources.push(res);
        }
      }
    }

    return {
      seed,
      sizeKey,
      shapeKey,
      shapeLabel: shapeMeta.label,
      gridSize,
      tiles,
      tileMap,
      resources,
      hubTile,
      houseTile,
      p2HubTile,
      sampleTerrain,
      nextResourceId: () => resIdCounter++
    };
  }

  return { generate };
})();
